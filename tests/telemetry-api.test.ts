import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { RuntimeEnv } from '../worker/lib/prompts';
import { adminRoutes } from '../worker/routes/admin';
import { telemetryRoutes } from '../worker/routes/telemetry';

const TEST_ADMIN_SECRET = 'integration-test-secret-only';

type SqlParam = string | number | null | bigint | Uint8Array;

interface SqliteD1Statement {
  bind: (...params: unknown[]) => SqliteD1Statement;
  first: <T = unknown>() => Promise<T | null>;
  all: <T = unknown>() => Promise<{ results: T[] }>;
  run: () => Promise<{ meta: { changes: number } }>;
  __exec: () => { changes: number };
}

function normalizeParam(val: unknown): SqlParam {
  if (val === undefined || val === null) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (
    typeof val === 'string' ||
    typeof val === 'number' ||
    typeof val === 'bigint' ||
    val instanceof Uint8Array
  ) {
    return val;
  }
  return String(val);
}

function createRealSqliteD1(): { db: RuntimeEnv['DB']; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  const migrationsDir = fileURLToPath(new URL('../migrations', import.meta.url));
  for (const file of [
    '0001_init.sql',
    '0002_ai_settings.sql',
    '0003_telemetry_and_admin_crm.sql',
  ]) {
    sqlite.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }

  const makeStatement = (sql: string, params: SqlParam[] = []): SqliteD1Statement => {
    const execRun = () => {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...params);
      return { changes: Number(info.changes ?? 0) };
    };

    return {
      bind: (...nextParams: unknown[]) =>
        makeStatement(sql, nextParams.map(normalizeParam)),
      first: async <T = unknown>() => {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...params);
        return (row ?? null) as T | null;
      },
      all: async <T = unknown>() => {
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...params);
        return { results: rows as T[] };
      },
      run: async () => ({ meta: execRun() }),
      __exec: execRun,
    };
  };

  const d1 = {
    prepare: (sql: string) => makeStatement(sql, []),
    batch: async (stmts: unknown[]) => {
      sqlite.exec('BEGIN');
      try {
        const out = (stmts as SqliteD1Statement[]).map((s) => ({ meta: s.__exec() }));
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };

  return { db: d1 as unknown as RuntimeEnv['DB'], sqlite };
}

function createApp() {
  const app = new Hono<{ Bindings: RuntimeEnv }>();
  app.route('/api/telemetry', telemetryRoutes);
  app.route('/api/admin', adminRoutes);
  return app;
}

function createEnv(db: RuntimeEnv['DB']): RuntimeEnv {
  return {
    DB: db,
    ASSETS: {} as RuntimeEnv['ASSETS'],
    AI: {} as RuntimeEnv['AI'],
    PAYMENT_MODE: 'sandbox',
    DEEPGRAM_API_KEY: 'dg-test',
    OPENROUTER_API_KEY: 'or-test',
    KORAPAY_SECRET_KEY: 'kp-test',
    ADMIN_PASSWORD: TEST_ADMIN_SECRET,
  } as RuntimeEnv;
}

function authHeaders(extra?: Record<string, string>) {
  return {
    'X-Admin-Password': TEST_ADMIN_SECRET,
    ...extra,
  };
}

describe('telemetry & admin CRM real SQLite integration', () => {
  it('rejects null, array, primitive, and malformed payloads with HTTP 400', async () => {
    const { db, sqlite } = createRealSqliteD1();
    const app = createApp();
    const env = createEnv(db);

    for (const rawBody of ['null', '[]', '"hello"', '42', '{bad-json', '{}', '{"events":"nope"}']) {
      const res = await app.request(
        '/api/telemetry',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: rawBody,
        },
        env
      );
      expect(res.status, `body=${rawBody}`).toBe(400);
    }

    sqlite.close();
  });

  it('skips malformed items, ignores pending_* IDs, stays idempotent, normalizes XX country, and links orphans per visitor', async () => {
    const { db, sqlite } = createRealSqliteD1();
    const app = createApp();
    const env = createEnv(db);
    const t0 = Date.UTC(2026, 11, 24, 12, 0, 0);

    // Batch 1: valid pre-session event + malformed item + pending_* sessionId + country=XX
    const res1 = await app.request(
      '/api/telemetry',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-ipcountry': 'XX',
        },
        body: JSON.stringify({
          visitorId: 'v_alpha',
          sessionId: 'pending_temp_123',
          anonymousSessionId: 'pending_anon_999',
          events: [
            null,
            'bad',
            { eventId: 'missing-name' },
            {
              eventId: 'ev_1',
              eventName: 'viewed_landing',
              screen: 'landing',
              clientSeq: 1,
              clientTs: t0,
              deviceSummary: 'Android Instagram IAB · 390x844',
              referrerSource: 'meta_ad',
            },
            {
              eventId: 'ev_2',
              eventName: 'intake_completed',
              screen: 'dread',
              clientSeq: 2,
              clientTs: t0 + 15_000,
              sessionId: 'pending_inner_456',
              meta: { visaType: 'f1', sponsor: 'parents', priorRefusal: true },
            },
          ],
        }),
      },
      env
    );
    expect(res1.status).toBe(200);
    expect(await res1.json()).toEqual({ ok: true, accepted: 2, skipped: 3, visitors: 1 });

    // Confirm pending_* was stripped and XX became null
    const orphanRows = sqlite
      .prepare('SELECT event_id, session_id, anonymous_session_id, country FROM telemetry_events ORDER BY client_seq')
      .all() as Array<{
      event_id: string;
      session_id: string | null;
      anonymous_session_id: string | null;
      country: string | null;
    }>;
    expect(orphanRows).toEqual([
      { event_id: 'ev_1', session_id: null, anonymous_session_id: null, country: null },
      { event_id: 'ev_2', session_id: null, anonymous_session_id: null, country: null },
    ]);

    // Batch 2: multi-visitor orphan linking + duplicate ev_1 retry + real session_id + NG country
    const res2 = await app.request(
      '/api/telemetry',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-ipcountry': 'ng',
        },
        body: JSON.stringify({
          events: [
            {
              eventId: 'ev_1', // duplicate retry!
              visitorId: 'v_alpha',
              eventName: 'viewed_landing',
              screen: 'landing',
              clientSeq: 1,
              clientTs: t0,
            },
            {
              eventId: 'ev_3',
              visitorId: 'v_alpha',
              sessionId: 'ses_real_alpha',
              anonymousSessionId: 'anon_real_alpha',
              eventName: 'opened_checkout',
              screen: 'checkout',
              clientSeq: 3,
              clientTs: t0 + 60_000,
              meta: { currency: 'NGN' },
            },
            {
              eventId: 'ev_b1',
              visitorId: 'v_beta',
              eventName: 'viewed_landing',
              screen: 'landing',
              clientSeq: 1,
              clientTs: t0 + 1_000,
            },
            {
              eventId: 'ev_b2',
              visitorId: 'v_beta',
              sessionId: 'ses_real_beta',
              anonymousSessionId: 'anon_real_beta',
              eventName: 'entered_interview',
              screen: 'window_free',
              clientSeq: 2,
              clientTs: t0 + 5_000,
            },
          ],
        }),
      },
      env
    );
    expect(res2.status).toBe(200);
    expect(await res2.json()).toEqual({ ok: true, accepted: 4, skipped: 0, visitors: 2 });

    // Every visitor's orphans should be linked to their OWN session_id & anon_id
    const alphaEvents = sqlite
      .prepare('SELECT event_id, session_id, anonymous_session_id FROM telemetry_events WHERE visitor_id = ? ORDER BY client_seq')
      .all('v_alpha') as Array<{ event_id: string; session_id: string; anonymous_session_id: string }>;
    expect(alphaEvents).toHaveLength(3);
    expect(alphaEvents.every((e) => e.session_id === 'ses_real_alpha')).toBe(true);
    expect(alphaEvents.every((e) => e.anonymous_session_id === 'anon_real_alpha')).toBe(true);

    const betaEvents = sqlite
      .prepare('SELECT event_id, session_id, anonymous_session_id FROM telemetry_events WHERE visitor_id = ? ORDER BY client_seq')
      .all('v_beta') as Array<{ event_id: string; session_id: string; anonymous_session_id: string }>;
    expect(betaEvents).toHaveLength(2);
    expect(betaEvents.every((e) => e.session_id === 'ses_real_beta')).toBe(true);

    // Out-of-order retry of ev_1 must NOT regress last_event_name or event_count
    await app.request(
      '/api/telemetry',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitorId: 'v_alpha',
          events: [
            {
              eventId: 'ev_1',
              eventName: 'viewed_landing',
              screen: 'landing',
              clientSeq: 1,
              clientTs: t0,
            },
          ],
        }),
      },
      env
    );

    const alphaProfile = sqlite
      .prepare('SELECT event_count, last_event_name, furthest_stage, furthest_stage_rank, country FROM visitor_profiles WHERE visitor_id = ?')
      .get('v_alpha') as {
      event_count: number;
      last_event_name: string;
      furthest_stage: string;
      furthest_stage_rank: number;
      country: string;
    };
    expect(alphaProfile).toEqual({
      event_count: 3,
      last_event_name: 'opened_checkout',
      furthest_stage: 'checkout',
      furthest_stage_rank: 6,
      country: 'NG',
    });

    sqlite.close();
  });

  it('serves accurate overview funnel, pending_payment honesty, people inspector, tag/note validation, CSV export, cascade delete, and DELETE reset preserving app_settings', async () => {
    const { db, sqlite } = createRealSqliteD1();
    const app = createApp();
    const env = createEnv(db);
    const t0 = Date.UTC(2026, 11, 24, 14, 0, 0);
    const nowIso = new Date(t0).toISOString();

    // Configure app_settings to 'paid' so we prove reset preserves it
    sqlite
      .prepare(`INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('ai_model_tier', 'paid', ?)`)
      .run(nowIso);

    // Seed an unpaid full_training session (must NOT show as Paid!)
    sqlite
      .prepare(
        `INSERT INTO users (id, email, credits_remaining, tier, referral_code, referred_by, created_at, updated_at)
         VALUES ('usr_unpaid', 'stuck@example.com', 0, 'free', 'STUCK123', NULL, ?, ?)`
      )
      .run(nowIso, nowIso);
    sqlite
      .prepare(
        `INSERT INTO sessions (id, anonymous_session_id, user_id, intake_json, risk_flag, officer_mode, input_mode, stage, status, current_turn, turns_json, created_at, updated_at)
         VALUES ('ses_stuck', 'anon_stuck', 'usr_unpaid', '{"visaType":"b1b2","sponsor":"relative"}', 'sponsor', 'standard', 'voice', 'full_training', 'pending_payment', 0, '[]', ?, ?)`
      )
      .run(nowIso, nowIso);
    sqlite
      .prepare(
        `INSERT INTO payments (id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, created_at)
         VALUES ('pay_pending', 'vt_pending_1', 'korapay', 'stuck@example.com', 'usr_unpaid', 'ses_stuck', 'step2_full_training', 1490000, 'NGN', 0, 'pending', ?)`
      )
      .run(nowIso);

    // Seed a paid user whose telemetry stopped at checkout (webhook verified without telemetry)
    sqlite
      .prepare(
        `INSERT INTO users (id, email, credits_remaining, tier, referral_code, referred_by, created_at, updated_at)
         VALUES ('usr_paid', 'buyer@example.com', 8, 'full_training', 'BUYER123', NULL, ?, ?)`
      )
      .run(nowIso, nowIso);
    sqlite
      .prepare(
        `INSERT INTO payments (id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, created_at)
         VALUES ('pay_ok', 'vt_ok_1', 'korapay', 'buyer@example.com', 'usr_paid', NULL, 'step2_full_training', 1499, 'USD', 8, 'paid', ?)`
      )
      .run(nowIso);
    sqlite
      .prepare(
        `INSERT INTO referrals (id, referrer_user_id, referred_email, payment_id, commission_amount, currency, status, created_at)
         VALUES ('ref_buyer', 'usr_unpaid', 'buyer@example.com', 'pay_ok', 375, 'USD', 'pending', ?)`
      )
      .run(nowIso);
    sqlite
      .prepare(
        `INSERT INTO email_leads (id, email, anonymous_session_id, intake_json, risk_flag, appointment_window, created_at)
         VALUES ('lead_stuck', 'stuck@example.com', 'anon_stuck', '{"visaType":"b1b2"}', 'sponsor', 'within_7_days', ?)`
      )
      .run(nowIso);

    // Send telemetry for both + one formula-injection meta value
    await app.request(
      '/api/telemetry',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-ipcountry': 'NG' },
        body: JSON.stringify({
          visitorId: 'v_stuck',
          anonymousSessionId: 'anon_stuck',
          events: [
            { eventId: 's1', eventName: 'viewed_landing', screen: 'landing', clientSeq: 1, clientTs: t0 },
            { eventId: 's2', eventName: 'opened_checkout', screen: 'checkout', clientSeq: 2, clientTs: t0 + 10_000, meta: { note: '=HYPERLINK("x")' } },
            { eventId: 's3', eventName: 'submitted_checkout_email', screen: 'checkout', clientSeq: 3, clientTs: t0 + 20_000, meta: { email: 'stuck@example.com' } },
            { eventId: 's4', eventName: 'checkout_error', screen: 'checkout', clientSeq: 4, clientTs: t0 + 30_000, deviceSummary: '=CMD("calc")', meta: { message: '{"raw":"secret_json"}' } },
          ],
        }),
      },
      env
    );

    await app.request(
      '/api/telemetry',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-ipcountry': 'US' },
        body: JSON.stringify({
          visitorId: 'v_paid',
          events: [
            { eventId: 'p1', eventName: 'viewed_landing', screen: 'landing', clientSeq: 1, clientTs: t0 },
            { eventId: 'p2', eventName: 'submitted_checkout_email', screen: 'checkout', clientSeq: 2, clientTs: t0 + 15_000, meta: { email: 'buyer@example.com' } },
          ],
        }),
      },
      env
    );

    // Orphan telemetry linked only by session_id (different visitor_id) to prove cascade delete cleans it
    sqlite
      .prepare(
        `INSERT INTO telemetry_events (event_id, visitor_id, session_id, anonymous_session_id, event_name, screen, client_seq, client_ts, created_at)
         VALUES ('ev_orphan_sess', 'v_orphan_other', 'ses_stuck', NULL, 'entered_interview', 'window_free', 1, ?, ?)`
      )
      .run(t0 + 5_000, nowIso);

    // 1. Overview accuracy
    const overviewRes = await app.request('/api/admin/overview', { headers: authHeaders() }, env);
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as {
      stats: Record<string, number>;
      funnel: Array<{ key: string; count: number; isBiggestDrop: boolean }>;
      biggestDrop: { fromLabel: string; toLabel: string; dropCount: number } | null;
      recentPeople: Array<{ key: string; status: { label: string } }>;
    };
    expect(overview.stats.paidSessions).toBe(0); // pending_payment is NOT a paid session!
    expect(overview.stats.pendingPayments).toBe(1);
    expect(overview.stats.stuckCheckouts).toBe(1); // buyer@example.com paid -> NOT stuck!
    expect(overview.stats.revenueUsd).toBe(14.99);
    const stuckRecent = overview.recentPeople.find((p) => p.key === 'v_stuck');
    const paidRecent = overview.recentPeople.find((p) => p.key === 'v_paid');
    expect(stuckRecent?.status.label).toBe('Payment Pending');
    expect(paidRecent?.status.label).toBe('Paid');

    // Funnel stays monotonic
    for (let i = 1; i < overview.funnel.length; i++) {
      expect(overview.funnel[i].count).toBeLessThanOrEqual(overview.funnel[i - 1].count);
    }

    // 2. People listing shows accurate status (unpaid full_training is Payment Pending, not Paid)
    const peopleRes = await app.request('/api/admin/people', { headers: authHeaders() }, env);
    expect(peopleRes.status).toBe(200);
    const peopleBody = (await peopleRes.json()) as {
      people: Array<{ key: string; hasPaid: boolean; hasPendingPayment: boolean; status: { label: string } }>;
    };
    const stuckPerson = peopleBody.people.find((p) => p.key === 'v_stuck');
    expect(stuckPerson?.hasPaid).toBe(false);
    expect(stuckPerson?.hasPendingPayment).toBe(true);
    expect(stuckPerson?.status.label).toBe('Payment Pending');

    // 3. Person inspector masks raw JSON in checkout_error story line
    const inspRes = await app.request('/api/admin/people/v_stuck', { headers: authHeaders() }, env);
    expect(inspRes.status).toBe(200);
    const inspBody = (await inspRes.json()) as {
      storyEvents: Array<{ title: string; detail: string | null }>;
    };
    const errEvent = inspBody.storyEvents.find((e) => e.title === 'Checkout ran into an error');
    expect(errEvent?.detail).toBe('Payment service returned an unexpected response');

    // 4. PATCH /people/:key validates tag & adminNote strictly and persists values
    const badPatch = await app.request(
      '/api/admin/people/v_stuck',
      {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ adminNote: 12345 }),
      },
      env
    );
    expect(badPatch.status).toBe(400);

    const emptyPatch = await app.request(
      '/api/admin/people/v_stuck',
      {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      },
      env
    );
    expect(emptyPatch.status).toBe(400);

    const notePatch = await app.request(
      '/api/admin/people/v_stuck',
      {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ tag: 'follow_up', adminNote: '  Call back tomorrow  ' }),
      },
      env
    );
    expect(notePatch.status).toBe(200);
    expect(await notePatch.json()).toEqual({
      ok: true,
      key: 'v_stuck',
      tag: 'follow_up',
      adminNote: 'Call back tomorrow',
    });

    // Updating only tag must preserve and return existing adminNote
    const tagOnlyPatch = await app.request(
      '/api/admin/people/v_stuck',
      {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ tag: 'vip' }),
      },
      env
    );
    expect(await tagOnlyPatch.json()).toEqual({
      ok: true,
      key: 'v_stuck',
      tag: 'vip',
      adminNote: 'Call back tomorrow',
    });

    // 5. Telemetry CSV export neutralizes formulas
    const csvRes = await app.request('/api/admin/export/telemetry', { headers: authHeaders() }, env);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-disposition')).toBe(
      'attachment; filename="visatrial-telemetry.csv"'
    );
    expect(csvRes.headers.get('cache-control')).toBe('no-store');
    const csvText = await csvRes.text();
    expect(csvText).toContain("'=CMD(\"\"calc\"\")");

    // 6. Single-person DELETE cascades visitor_id, anon_id, session_id orphans, payments, leads, users
    const delRes = await app.request(
      '/api/admin/people/v_stuck',
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(delRes.status).toBe(200);
    expect(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM telemetry_events WHERE session_id = ?').get('ses_stuck') as { c: number }).c
    ).toBe(0);
    expect(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM telemetry_events WHERE visitor_id = ?').get('v_stuck') as { c: number }).c
    ).toBe(0);
    expect(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM sessions WHERE id = ?').get('ses_stuck') as { c: number }).c
    ).toBe(0);
    expect(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM users WHERE id = ?').get('usr_unpaid') as { c: number }).c
    ).toBe(0);
    // Other visitor (v_paid) remains untouched!
    expect(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM visitor_profiles WHERE visitor_id = ?').get('v_paid') as { c: number }).c
    ).toBe(1);

    // 7. Reset requires exact 'DELETE' and strictly preserves app_settings
    const badReset = await app.request(
      '/api/admin/reset-test-data',
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ confirmation: 'delete' }),
      },
      env
    );
    expect(badReset.status).toBe(400);

    const okReset = await app.request(
      '/api/admin/reset-test-data',
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ confirmation: 'DELETE' }),
      },
      env
    );
    expect(okReset.status).toBe(200);

    for (const table of [
      'telemetry_events',
      'visitor_profiles',
      'email_leads',
      'referrals',
      'payments',
      'sessions',
      'users',
    ]) {
      expect((sqlite.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c).toBe(0);
    }

    const settingRow = sqlite
      .prepare(`SELECT value FROM app_settings WHERE key = 'ai_model_tier'`)
      .get() as { value: string };
    expect(settingRow.value).toBe('paid');

    // Also confirm admin auth still works after reset
    const settingsRes = await app.request('/api/admin/settings', { headers: authHeaders() }, env);
    expect(settingsRes.status).toBe(200);
    expect(((await settingsRes.json()) as { ai_model_tier: string }).ai_model_tier).toBe('paid');

    sqlite.close();
  });
});
