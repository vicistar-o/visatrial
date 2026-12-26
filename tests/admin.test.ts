import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { RuntimeEnv } from '../worker/lib/prompts';
import { adminRoutes, escapeCsvCell } from '../worker/routes/admin';

const TEST_ADMIN_SECRET = 'unit-test-admin-secret-value';

interface MockDbState {
  users: Array<{
    id: string;
    email: string;
    credits_remaining: number;
    tier: string;
    referral_code: string;
    referred_by: string | null;
    magic_token: string | null;
    magic_token_expires_at: string | null;
    created_at: string;
    updated_at: string;
  }>;
  sessions: Array<{
    id: string;
    anonymous_session_id: string;
    user_id: string | null;
    intake_json: string;
    risk_flag: string | null;
    officer_mode: string;
    input_mode: string;
    stage: string;
    status: string;
    current_turn: number;
    turns_json: string;
    verdict_json: string | null;
    readiness_score: number | null;
    created_at: string;
    updated_at: string;
  }>;
  payments: Array<{
    id: string;
    reference: string;
    provider: string;
    email: string;
    user_id: string | null;
    session_id: string | null;
    plan: string;
    amount: number;
    currency: string;
    credits_granted: number;
    status: string;
    raw_payload: string | null;
    created_at: string;
  }>;
  email_leads: Array<{
    id: string;
    email: string;
    anonymous_session_id: string | null;
    intake_json: string | null;
    risk_flag: string | null;
    appointment_window: string | null;
    created_at: string;
  }>;
  referrals: Array<{
    id: string;
    referrer_user_id: string;
    referred_email: string;
    payment_id: string;
    commission_amount: number;
    currency: string;
    status: string;
    created_at: string;
  }>;
  app_settings: Record<string, { value: string; updated_at: string }>;
}

function createSeedState(): MockDbState {
  return {
    users: [
      {
        id: 'usr_1',
        email: 'alice@example.com',
        credits_remaining: 5,
        tier: 'full_training',
        referral_code: 'ALICE123',
        referred_by: null,
        magic_token: 'secret-magic-token-alice',
        magic_token_expires_at: '2099-01-01T00:00:00Z',
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
      {
        id: 'usr_2',
        email: 'bob@example.com',
        credits_remaining: 1,
        tier: 'free',
        referral_code: 'BOB45678',
        referred_by: 'usr_1',
        magic_token: 'secret-magic-token-bob',
        magic_token_expires_at: '2099-01-01T00:00:00Z',
        created_at: '2026-12-02T10:00:00Z',
        updated_at: '2026-12-02T10:00:00Z',
      },
    ],
    sessions: [
      {
        id: 'ses_1',
        anonymous_session_id: 'anon_1',
        user_id: 'usr_1',
        intake_json: '{"visaType":"f1"}',
        risk_flag: 'sponsor',
        officer_mode: 'strict',
        input_mode: 'voice',
        stage: 'paid_q4_q6',
        status: 'completed',
        current_turn: 6,
        turns_json: '[{"turnNumber":1,"role":"officer","text":"Why this school?","timestamp":"2026-12-01T10:01:00Z"}]',
        verdict_json: '{"readiness_score":72,"verdict_status":"BORDERLINE_HIGH_RISK"}',
        readiness_score: 72,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:15:00Z',
      },
      {
        id: 'ses_2',
        anonymous_session_id: 'anon_2',
        user_id: null,
        intake_json: '{bad-json',
        risk_flag: 'return_ties',
        officer_mode: 'standard',
        input_mode: 'silent',
        stage: 'free_q1_q3',
        status: 'active',
        current_turn: 2,
        turns_json: 'not-json',
        verdict_json: null,
        readiness_score: null,
        created_at: '2026-12-02T11:00:00Z',
        updated_at: '2026-12-02T11:05:00Z',
      },
    ],
    payments: [
      {
        id: 'pay_1',
        reference: 'vt_s1_usd',
        provider: 'korapay',
        email: 'alice@example.com',
        user_id: 'usr_1',
        session_id: 'ses_1',
        plan: 'step1_continue',
        amount: 499,
        currency: 'USD',
        credits_granted: 0,
        status: 'paid',
        raw_payload: '{"secret":"do-not-expose"}',
        created_at: '2026-12-01T09:50:00Z',
      },
      {
        id: 'pay_2',
        reference: 'vt_s2_ngn',
        provider: 'korapay',
        email: 'alice@example.com',
        user_id: 'usr_1',
        session_id: 'ses_1',
        plan: 'step2_full_training',
        amount: 1490000,
        currency: 'NGN',
        credits_granted: 8,
        status: 'success',
        raw_payload: '{"secret":"do-not-expose-2"}',
        created_at: '2026-12-02T09:50:00Z',
      },
      {
        id: 'pay_3',
        reference: 'vt_s1_pending',
        provider: 'korapay',
        email: 'bob@example.com',
        user_id: 'usr_2',
        session_id: null,
        plan: 'step1_continue',
        amount: 490000,
        currency: 'NGN',
        credits_granted: 0,
        status: 'pending',
        raw_payload: null,
        created_at: '2026-12-03T09:50:00Z',
      },
    ],
    email_leads: [
      {
        id: 'lead_1',
        email: '=HYPERLINK("https://evil.test")@example.com',
        anonymous_session_id: 'anon_9',
        intake_json: '{"visaType":"b1b2"}',
        risk_flag: '+cmd|calc',
        appointment_window: '-within_7_days',
        created_at: '2026-12-03T12:00:00Z',
      },
      {
        id: 'lead_2',
        email: 'safe@example.com',
        anonymous_session_id: 'anon_10',
        intake_json: '{"visaType":"j1"}',
        risk_flag: '@mention_risk',
        appointment_window: '\tthis_month',
        created_at: '2026-12-04T12:00:00Z',
      },
    ],
    referrals: [
      {
        id: 'ref_1',
        referrer_user_id: 'usr_1',
        referred_email: 'bob@example.com',
        payment_id: 'pay_1',
        commission_amount: 125,
        currency: 'USD',
        status: 'pending',
        created_at: '2026-12-02T12:00:00Z',
      },
      {
        id: 'ref_2',
        referrer_user_id: 'usr_1',
        referred_email: 'carol@example.com',
        payment_id: 'pay_2',
        commission_amount: 372500,
        currency: 'NGN',
        status: 'paid',
        created_at: '2026-12-03T12:00:00Z',
      },
    ],
    app_settings: {
      ai_model_tier: { value: 'free', updated_at: '2026-12-01T00:00:00Z' },
    },
  };
}

function createMockD1(state: MockDbState): RuntimeEnv['DB'] {
  const isPaidStatus = (s: string) =>
    ['paid', 'success', 'completed'].includes(s.toLowerCase());

  const makeStatement = (sql: string, params: unknown[] = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    const executeFirst = async (): Promise<unknown> => {
      if (normalized.includes('FROM app_settings')) {
        const entry = state.app_settings.ai_model_tier;
        return entry ? { value: entry.value, updated_at: entry.updated_at } : null;
      }

      if (normalized.includes('total_users')) {
        return {
          total_users: state.users.length,
          paid_users: state.users.filter((u) => u.tier !== 'free').length,
          total_credits_remaining: state.users.reduce((acc, u) => acc + u.credits_remaining, 0),
        };
      }

      if (normalized.includes('total_sessions')) {
        return {
          total_sessions: state.sessions.length,
          active_sessions: state.sessions.filter((s) => s.status === 'active').length,
          completed_sessions: state.sessions.filter((s) => s.status === 'completed').length,
          free_sessions: state.sessions.filter((s) => s.stage === 'free_q1_q3').length,
          paid_sessions: state.sessions.filter((s) => s.stage !== 'free_q1_q3').length,
        };
      }

      if (normalized.includes('FROM email_leads') && normalized.includes('COUNT(*)')) {
        return { count: state.email_leads.length };
      }

      if (normalized.includes('pending_referrals')) {
        return {
          pending_referrals: state.referrals.filter((r) => r.status === 'pending').length,
          paid_referrals: state.referrals.filter((r) => r.status === 'paid').length,
        };
      }

      if (normalized.includes('revenue_usd_minor')) {
        const paid = state.payments.filter((p) => isPaidStatus(p.status));
        return {
          payments_count: paid.length,
          revenue_usd_minor: paid
            .filter((p) => p.currency.toUpperCase() === 'USD')
            .reduce((acc, p) => acc + p.amount, 0),
          revenue_ngn_minor: paid
            .filter((p) => p.currency.toUpperCase() === 'NGN')
            .reduce((acc, p) => acc + p.amount, 0),
        };
      }

      if (normalized.startsWith('SELECT COUNT(*) AS count FROM payments')) {
        let rows = [...state.payments];
        if (normalized.includes("IN ('paid', 'success', 'completed')")) {
          rows = rows.filter((p) => isPaidStatus(p.status));
        } else if (normalized.includes("lower(status) = 'pending'")) {
          rows = rows.filter((p) => p.status.toLowerCase() === 'pending');
        }
        return { count: rows.length };
      }

      if (normalized.startsWith('SELECT COUNT(*) AS count FROM sessions')) {
        let rows = [...state.sessions];
        if (normalized.includes("s.stage = 'free_q1_q3'")) {
          rows = rows.filter((s) => s.stage === 'free_q1_q3');
        } else if (normalized.includes("s.stage != 'free_q1_q3'")) {
          rows = rows.filter((s) => s.stage !== 'free_q1_q3');
        }
        return { count: rows.length };
      }

      if (normalized.startsWith('SELECT COUNT(*) AS count FROM users')) {
        return { count: state.users.length };
      }

      if (normalized.startsWith('SELECT COUNT(*) AS count FROM referrals')) {
        return { count: state.referrals.length };
      }

      if (
        normalized.includes('FROM users') &&
        (normalized.includes('WHERE id = ?') || normalized.includes('WHERE u.id = ?'))
      ) {
        const id = params[0] as string;
        const user = state.users.find((u) => u.id === id);
        if (!user) return null;
        return {
          id: user.id,
          email: user.email,
          credits_remaining: user.credits_remaining,
          tier: user.tier,
          referral_code: user.referral_code,
          referred_by: user.referred_by,
          created_at: user.created_at,
          updated_at: user.updated_at,
          sessions_count: state.sessions.filter((s) => s.user_id === user.id).length,
          referrals_count: state.referrals.filter((r) => r.referrer_user_id === user.id).length,
        };
      }

      if (normalized.includes('FROM referrals r') && normalized.includes('WHERE r.id = ?')) {
        const id = params[0] as string;
        const ref = state.referrals.find((r) => r.id === id);
        if (!ref) return null;
        const user = state.users.find((u) => u.id === ref.referrer_user_id);
        return {
          ...ref,
          referrer_email: user?.email ?? null,
          referrer_code: user?.referral_code ?? null,
        };
      }

      return null;
    };

    const executeAll = async (): Promise<{ results: unknown[] }> => {
      if (normalized.includes('FROM payments')) {
        let rows = [...state.payments];
        if (normalized.includes("IN ('paid', 'success', 'completed')")) {
          rows = rows.filter((p) => isPaidStatus(p.status));
        } else if (normalized.includes("lower(status) = 'pending'")) {
          rows = rows.filter((p) => p.status.toLowerCase() === 'pending');
        }
        rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
        const limit = normalized.includes('LIMIT 5') ? 5 : Number(params[params.length - 2] ?? 50);
        return {
          results: rows.slice(0, limit).map(({ raw_payload: _omitted, ...rest }) => rest),
        };
      }

      if (normalized.includes('FROM users u')) {
        return {
          results: state.users.map((u) => ({
            id: u.id,
            email: u.email,
            credits_remaining: u.credits_remaining,
            tier: u.tier,
            referral_code: u.referral_code,
            referred_by: u.referred_by,
            created_at: u.created_at,
            updated_at: u.updated_at,
            sessions_count: state.sessions.filter((s) => s.user_id === u.id).length,
            referrals_count: state.referrals.filter((r) => r.referrer_user_id === u.id).length,
          })),
        };
      }

      if (normalized.includes('FROM sessions s')) {
        let rows = [...state.sessions];
        if (normalized.includes("s.stage = 'free_q1_q3'")) {
          rows = rows.filter((s) => s.stage === 'free_q1_q3');
        } else if (normalized.includes("s.stage != 'free_q1_q3'")) {
          rows = rows.filter((s) => s.stage !== 'free_q1_q3');
        } else if (normalized.includes("s.status = 'active'")) {
          rows = rows.filter((s) => s.status === 'active');
        } else if (normalized.includes("s.status = 'completed'")) {
          rows = rows.filter((s) => s.status === 'completed');
        }
        rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        const limit = normalized.includes('LIMIT 5') ? 5 : 50;
        return {
          results: rows.slice(0, limit).map((s) => ({
            ...s,
            user_email: state.users.find((u) => u.id === s.user_id)?.email ?? null,
          })),
        };
      }

      if (normalized.includes('FROM email_leads')) {
        return { results: state.email_leads };
      }

      if (normalized.includes('FROM referrals r')) {
        return {
          results: state.referrals.map((r) => {
            const user = state.users.find((u) => u.id === r.referrer_user_id);
            return {
              ...r,
              referrer_email: user?.email ?? null,
              referrer_code: user?.referral_code ?? null,
            };
          }),
        };
      }

      return { results: [] };
    };

    const executeRun = async (): Promise<{ meta: { changes: number } }> => {
      if (normalized.startsWith('UPDATE users SET credits_remaining = ?, tier = ?, updated_at = ?')) {
        const [credits, tier, updatedAt, id] = params as [number, string, string, string];
        const user = state.users.find((u) => u.id === id);
        if (!user) return { meta: { changes: 0 } };
        user.credits_remaining = credits;
        user.tier = tier;
        user.updated_at = updatedAt;
        return { meta: { changes: 1 } };
      }

      if (normalized.startsWith('UPDATE referrals SET status = ? WHERE id = ?')) {
        const [status, id] = params as [string, string];
        const ref = state.referrals.find((r) => r.id === id);
        if (!ref) return { meta: { changes: 0 } };
        ref.status = status;
        return { meta: { changes: 1 } };
      }

      if (normalized.startsWith('INSERT INTO app_settings')) {
        const [value, updatedAt] = params as [string, string];
        state.app_settings.ai_model_tier = { value, updated_at: updatedAt };
        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    };

    return {
      bind: (...nextParams: unknown[]) => makeStatement(sql, nextParams),
      first: executeFirst,
      all: executeAll,
      run: executeRun,
    };
  };

  return {
    prepare: (sql: string) => makeStatement(sql, []),
  } as unknown as RuntimeEnv['DB'];
}

function createTestApp() {
  const app = new Hono<{ Bindings: RuntimeEnv }>();
  app.route('/api/admin', adminRoutes);
  return app;
}

function createEnv(state: MockDbState, adminPassword?: string): RuntimeEnv {
  return {
    DB: createMockD1(state),
    ASSETS: {} as RuntimeEnv['ASSETS'],
    AI: {} as RuntimeEnv['AI'],
    PAYMENT_MODE: 'sandbox',
    DEEPGRAM_API_KEY: 'dg-test',
    OPENROUTER_API_KEY: 'or-test',
    KORAPAY_SECRET_KEY: 'kp-test',
    ADMIN_PASSWORD: adminPassword,
  } as RuntimeEnv;
}

describe('adminRoutes', () => {
  it('fails closed with 503 when ADMIN_PASSWORD is missing or empty', async () => {
    const app = createTestApp();
    const state = createSeedState();

    const loginRes = await app.request(
      '/api/admin/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: TEST_ADMIN_SECRET }),
      },
      createEnv(state, undefined)
    );
    expect(loginRes.status).toBe(503);
    expect(loginRes.headers.get('cache-control')).toBe('no-store');
    expect(await loginRes.json()).toEqual({ error: 'ADMIN_PASSWORD secret is not configured.' });

    const overviewRes = await app.request(
      '/api/admin/overview',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      createEnv(state, '   ')
    );
    expect(overviewRes.status).toBe(503);
    expect(overviewRes.headers.get('cache-control')).toBe('no-store');
  });

  it('rejects missing or invalid passwords with 401 and accepts valid login and headers', async () => {
    const app = createTestApp();
    const env = createEnv(createSeedState(), TEST_ADMIN_SECRET);

    const badLogin = await app.request(
      '/api/admin/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong-password' }),
      },
      env
    );
    expect(badLogin.status).toBe(401);
    expect(badLogin.headers.get('cache-control')).toBe('no-store');
    expect(await badLogin.json()).toEqual({ error: 'Invalid admin password.' });

    const goodLogin = await app.request(
      '/api/admin/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: TEST_ADMIN_SECRET }),
      },
      env
    );
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.headers.get('cache-control')).toBe('no-store');
    expect(await goodLogin.json()).toEqual({ ok: true });

    const unauth = await app.request('/api/admin/overview', {}, env);
    expect(unauth.status).toBe(401);

    const wrongHeader = await app.request(
      '/api/admin/overview',
      { headers: { 'X-Admin-Password': 'wrong' } },
      env
    );
    expect(wrongHeader.status).toBe(401);

    const bearerRes = await app.request(
      '/api/admin/settings',
      { headers: { Authorization: `Bearer ${TEST_ADMIN_SECRET}` } },
      env
    );
    expect(bearerRes.status).toBe(200);
  });

  it('computes overview revenue accurately from minor units and returns health + recent lists', async () => {
    const app = createTestApp();
    const env = createEnv(createSeedState(), TEST_ADMIN_SECRET);

    const res = await app.request(
      '/api/admin/overview',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      env
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');

    const body = (await res.json()) as {
      stats: Record<string, number>;
      health: Record<string, unknown>;
      recentPayments: Array<Record<string, unknown>>;
      recentSessions: Array<Record<string, unknown>>;
    };

    expect(body.stats).toEqual({
      totalUsers: 2,
      paidUsers: 1,
      totalVisitors: 2,
      stuckCheckouts: 0,
      pendingPayments: 1,
      totalCreditsRemaining: 6,
      totalSessions: 2,
      activeSessions: 1,
      completedSessions: 1,
      freeSessions: 1,
      paidSessions: 1,
      totalLeads: 2,
      pendingReferrals: 1,
      paidReferrals: 1,
      revenueUsd: 4.99,
      revenueNgn: 14900,
      paymentsCount: 2,
      conversionRatePct: 50,
    });
    expect(body.health.hasDeepgram).toBe(true);
    expect(body.health.hasOpenRouter).toBe(true);
    expect(body.health.hasPaystack).toBe(false);
    expect(body.health.hasKorapay).toBe(true);
    expect(body.health.hasAI).toBe(true);
    expect(body.health.activeGateway).toBe('sandbox');
    expect(body.health.paymentMode).toBe('sandbox');
    expect(body.health.aiModelTier).toBe('free');
    expect(body.recentPayments).toHaveLength(3);
    expect(body.recentPayments[0]).not.toHaveProperty('raw_payload');
    expect(body.recentSessions[0]?.user_email).toBeNull();
    expect(body.recentSessions[1]?.user_email).toBe('alice@example.com');
  });

  it('manages users without exposing magic_token and clamps credit updates', async () => {
    const app = createTestApp();
    const env = createEnv(createSeedState(), TEST_ADMIN_SECRET);

    const listRes = await app.request(
      '/api/admin/users',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      env
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { users: Array<Record<string, unknown>>; total: number };
    expect(listBody.total).toBe(2);
    expect(listBody.users[0]).not.toHaveProperty('magic_token');
    expect(listBody.users[0]).not.toHaveProperty('magic_token_expires_at');
    expect(listBody.users[0]?.sessions_count).toBe(1);
    expect(listBody.users[0]?.referrals_count).toBe(2);

    const clampRes = await app.request(
      '/api/admin/users/usr_2/credits',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Password': TEST_ADMIN_SECRET,
        },
        body: JSON.stringify({ delta: -10, tier: 'step1' }),
      },
      env
    );
    expect(clampRes.status).toBe(200);
    const clampBody = (await clampRes.json()) as { ok: boolean; user: Record<string, unknown> };
    expect(clampBody.ok).toBe(true);
    expect(clampBody.user.credits_remaining).toBe(0);
    expect(clampBody.user.tier).toBe('step1');
    expect(clampBody.user).not.toHaveProperty('magic_token');

    const missingRes = await app.request(
      '/api/admin/users/usr_missing/credits',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Password': TEST_ADMIN_SECRET,
        },
        body: JSON.stringify({ credits: 3 }),
      },
      env
    );
    expect(missingRes.status).toBe(404);
  });

  it('normalizes payment status filters, parses sessions safely, updates referrals and settings', async () => {
    const app = createTestApp();
    const env = createEnv(createSeedState(), TEST_ADMIN_SECRET);

    const paidRes = await app.request(
      '/api/admin/payments?status=paid',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      env
    );
    expect(paidRes.status).toBe(200);
    const paidBody = (await paidRes.json()) as {
      payments: Array<{ status: string; amount_major: number }>;
      total: number;
    };
    expect(paidBody.total).toBe(2);
    expect(paidBody.payments.every((p) => ['paid', 'success'].includes(p.status))).toBe(true);
    expect(paidBody.payments[0]).not.toHaveProperty('raw_payload');

    const sessionsRes = await app.request(
      '/api/admin/sessions?filter=free',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      env
    );
    const sessionsBody = (await sessionsRes.json()) as {
      sessions: Array<{ intake: unknown; turns: unknown[]; verdict: unknown }>;
    };
    expect(sessionsBody.sessions).toHaveLength(1);
    expect(sessionsBody.sessions[0]?.intake).toBeNull();
    expect(sessionsBody.sessions[0]?.turns).toEqual([]);

    const refRes = await app.request(
      '/api/admin/referrals/ref_1/status',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Password': TEST_ADMIN_SECRET,
        },
        body: JSON.stringify({ status: 'paid' }),
      },
      env
    );
    expect(refRes.status).toBe(200);
    const refBody = (await refRes.json()) as { ok: boolean; referral: { status: string; referrer_email: string } };
    expect(refBody.ok).toBe(true);
    expect(refBody.referral.status).toBe('paid');
    expect(refBody.referral.referrer_email).toBe('alice@example.com');

    const missingRef = await app.request(
      '/api/admin/referrals/ref_missing/status',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Password': TEST_ADMIN_SECRET,
        },
        body: JSON.stringify({ status: 'paid' }),
      },
      env
    );
    expect(missingRef.status).toBe(404);

    const setRes = await app.request(
      '/api/admin/settings',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Password': TEST_ADMIN_SECRET,
        },
        body: JSON.stringify({ ai_model_tier: 'paid' }),
      },
      env
    );
    expect(setRes.status).toBe(200);
    const setBody = (await setRes.json()) as { ok: boolean; ai_model_tier: string };
    expect(setBody.ok).toBe(true);
    expect(setBody.ai_model_tier).toBe('paid');

    const getRes = await app.request(
      '/api/admin/settings',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      env
    );
    const getBody = (await getRes.json()) as { ai_model_tier: string };
    expect(getBody.ai_model_tier).toBe('paid');
  });

  it('exports CSV with formula-injection neutralization and no secrets', async () => {
    expect(escapeCsvCell('=1+1')).toBe("'=1+1");
    expect(escapeCsvCell('+cmd')).toBe("'+cmd");
    expect(escapeCsvCell('-10')).toBe("'-10");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvCell('\tleading')).toBe("'\tleading");
    expect(escapeCsvCell('\rleading')).toBe("\"'\\rleading\"".replace('\\r', '\r'));

    const app = createTestApp();
    const env = createEnv(createSeedState(), TEST_ADMIN_SECRET);

    const leadsCsvRes = await app.request(
      '/api/admin/export/leads',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      env
    );
    expect(leadsCsvRes.status).toBe(200);
    expect(leadsCsvRes.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(leadsCsvRes.headers.get('content-disposition')).toBe(
      'attachment; filename="visatrial-leads.csv"'
    );
    expect(leadsCsvRes.headers.get('cache-control')).toBe('no-store');
    const leadsCsv = await leadsCsvRes.text();
    expect(leadsCsv).toContain("'=HYPERLINK(");
    expect(leadsCsv).toContain("'+cmd|calc");
    expect(leadsCsv).toContain("'-within_7_days");
    expect(leadsCsv).toContain("'@mention_risk");
    expect(leadsCsv).toContain("'\tthis_month");

    const usersCsvRes = await app.request(
      '/api/admin/export/users',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      env
    );
    const usersCsv = await usersCsvRes.text();
    expect(usersCsv).not.toContain('magic_token');
    expect(usersCsv).not.toContain('secret-magic-token');

    const badExport = await app.request(
      '/api/admin/export/unknown',
      { headers: { 'X-Admin-Password': TEST_ADMIN_SECRET } },
      env
    );
    expect(badExport.status).toBe(400);
  });

  it('requires DELETE confirmation before wiping test data', async () => {
    const app = createTestApp();
    const env = createEnv(createSeedState(), TEST_ADMIN_SECRET);

    const rejected = await app.request(
      '/api/admin/reset-test-data',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Password': TEST_ADMIN_SECRET,
        },
        body: JSON.stringify({ confirmation: 'wipe' }),
      },
      env
    );
    expect(rejected.status).toBe(400);
  });
});
