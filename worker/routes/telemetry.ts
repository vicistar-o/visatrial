import { Hono } from 'hono';
import { inferStageFromEvent } from '../lib/funnel';
import type { RuntimeEnv } from '../lib/prompts';

const MAX_BATCH_SIZE = 50;
const MAX_META_LEN = 2000;

interface IncomingEvent {
  eventId?: unknown;
  visitorId?: unknown;
  sessionId?: unknown;
  anonymousSessionId?: unknown;
  eventName?: unknown;
  screen?: unknown;
  clientSeq?: unknown;
  clientTs?: unknown;
  meta?: unknown;
  deviceSummary?: unknown;
  referrerSource?: unknown;
}

interface TelemetryBatchBody {
  visitorId?: unknown;
  sessionId?: unknown;
  anonymousSessionId?: unknown;
  events?: unknown;
}

function cleanStr(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function isPendingId(val: string | null): boolean {
  return Boolean(val && val.toLowerCase().startsWith('pending_'));
}

function cleanNonPendingId(val: unknown): string | null {
  const s = cleanStr(val, 128);
  if (!s || isPendingId(s)) return null;
  return s;
}

function cleanCountry(val: unknown): string | null {
  const raw = cleanStr(val, 8)?.toUpperCase() ?? null;
  if (!raw || raw === 'XX') return null;
  return raw;
}

function cleanMetaJson(meta: unknown): string | null {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  try {
    const serialized = JSON.stringify(meta);
    if (serialized.length <= MAX_META_LEN) return serialized;
    return JSON.stringify({ truncated: true, preview: serialized.slice(0, 500) });
  } catch {
    return null;
  }
}

export const telemetryRoutes = new Hono<{ Bindings: RuntimeEnv }>();

telemetryRoutes.post('/', async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON payload.' }, 400);
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return c.json({ error: 'Expected a JSON object payload.' }, 400);
  }

  const body = raw as TelemetryBatchBody;
  if (!Array.isArray(body.events)) {
    return c.json({ error: 'events must be an array.' }, 400);
  }

  const fallbackVisitorId = cleanStr(body.visitorId, 128);
  const fallbackSessionId = cleanNonPendingId(body.sessionId);
  const fallbackAnonId = cleanNonPendingId(body.anonymousSessionId);
  const country = cleanCountry(c.req.header('cf-ipcountry'));
  const nowIso = new Date().toISOString();

  const db = c.env.DB;
  const eventsToProcess = body.events.slice(0, MAX_BATCH_SIZE) as IncomingEvent[];

  const acceptedVisitors = new Set<string>();
  let accepted = 0;
  let skipped = 0;
  const sessionLinksByVisitor = new Map<string, string>();
  const anonLinksByVisitor = new Map<string, string>();

  const insertStatements: D1PreparedStatement[] = [];
  const profileUpdates = new Map<
    string,
    {
      visitorId: string;
      anonId: string | null;
      device: string | null;
      source: string | null;
      country: string | null;
      lastEventName: string;
      lastEventAt: string;
      lastEventTs: number;
      lastEventSeq: number;
      stage: string | null;
      rank: number;
      email: string | null;
    }
  >();

  for (const item of eventsToProcess) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skipped++;
      continue;
    }

    const eventId = cleanStr(item.eventId, 128);
    const visitorId = cleanStr(item.visitorId, 128) ?? fallbackVisitorId;
    const eventName = cleanStr(item.eventName, 80);

    if (!eventId || !visitorId || !eventName) {
      skipped++;
      continue;
    }

    const sessionId = cleanNonPendingId(item.sessionId) ?? fallbackSessionId;
    const anonId = cleanNonPendingId(item.anonymousSessionId) ?? fallbackAnonId;
    const screen = cleanStr(item.screen, 48);
    const clientSeq =
      typeof item.clientSeq === 'number' && Number.isFinite(item.clientSeq)
        ? Math.max(0, Math.round(item.clientSeq))
        : 0;
    const clientTs =
      typeof item.clientTs === 'number' && Number.isFinite(item.clientTs) && item.clientTs > 0
        ? Math.round(item.clientTs)
        : Date.now();
    const metaJson = cleanMetaJson(item.meta);
    const deviceSummary = cleanStr(item.deviceSummary, 140);
    const referrerSource = cleanStr(item.referrerSource, 80);

    let eventEmail: string | null = null;
    if (item.meta && typeof item.meta === 'object' && !Array.isArray(item.meta)) {
      const m = item.meta as Record<string, unknown>;
      const rawEmail = cleanStr(m.email, 160);
      if (rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        eventEmail = rawEmail.toLowerCase();
      }
    }

    insertStatements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO telemetry_events (
             event_id, visitor_id, session_id, anonymous_session_id,
             event_name, screen, client_seq, client_ts, meta_json,
             country, device_summary, referrer_source, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          eventId,
          visitorId,
          sessionId,
          anonId,
          eventName,
          screen,
          clientSeq,
          clientTs,
          metaJson,
          country,
          deviceSummary,
          referrerSource,
          nowIso,
        )
    );

    accepted++;
    acceptedVisitors.add(visitorId);

    if (sessionId) {
      sessionLinksByVisitor.set(visitorId, sessionId);
    }
    if (anonId) {
      anonLinksByVisitor.set(visitorId, anonId);
    }

    const inferred = inferStageFromEvent(eventName, screen);
    const prev = profileUpdates.get(visitorId);
    const nextRank = inferred?.rank ?? 0;
    const isNewerEvent =
      !prev ||
      clientTs > prev.lastEventTs ||
      (clientTs === prev.lastEventTs && clientSeq >= prev.lastEventSeq);
    profileUpdates.set(visitorId, {
      visitorId,
      anonId: anonId ?? prev?.anonId ?? null,
      device: deviceSummary ?? prev?.device ?? null,
      source: referrerSource ?? prev?.source ?? null,
      country: country ?? prev?.country ?? null,
      lastEventName: isNewerEvent ? eventName : prev.lastEventName,
      lastEventAt: nowIso,
      lastEventTs: isNewerEvent ? clientTs : prev.lastEventTs,
      lastEventSeq: isNewerEvent ? clientSeq : prev.lastEventSeq,
      stage: !prev || nextRank > prev.rank ? (inferred?.stage ?? prev?.stage ?? null) : prev.stage,
      rank: Math.max(prev?.rank ?? 0, nextRank),
      email: eventEmail ?? prev?.email ?? null,
    });
  }

  if (insertStatements.length > 0) {
    await db.batch(insertStatements);
  }

  // Server-side orphan linking: backfill session_id on earlier pre-session events per visitor
  for (const [visitorId, sessionId] of sessionLinksByVisitor.entries()) {
    await db
      .prepare(
        `UPDATE telemetry_events
         SET session_id = ?
         WHERE visitor_id = ? AND (session_id IS NULL OR session_id = '')`
      )
      .bind(sessionId, visitorId)
      .run();
  }

  for (const [visitorId, anonId] of anonLinksByVisitor.entries()) {
    await db
      .prepare(
        `UPDATE telemetry_events
         SET anonymous_session_id = ?
         WHERE visitor_id = ? AND (anonymous_session_id IS NULL OR anonymous_session_id = '')`
      )
      .bind(anonId, visitorId)
      .run();
  }

  // Upsert visitor_profiles with accurate recomputed event counts, latest event & furthest stage
  for (const update of profileUpdates.values()) {
    const [countRow, latestRow] = await Promise.all([
      db
        .prepare(`SELECT COUNT(*) AS count FROM telemetry_events WHERE visitor_id = ?`)
        .bind(update.visitorId)
        .first<{ count: number | null }>(),
      db
        .prepare(
          `SELECT event_name, created_at
           FROM telemetry_events
           WHERE visitor_id = ?
           ORDER BY client_ts DESC, client_seq DESC
           LIMIT 1`
        )
        .bind(update.visitorId)
        .first<{ event_name: string; created_at: string }>(),
    ]);
    const eventCount = Number(countRow?.count ?? 0);
    const resolvedLastEventName = latestRow?.event_name ?? update.lastEventName;
    const resolvedLastEventAt = latestRow?.created_at ?? update.lastEventAt;

    await db
      .prepare(
        `INSERT INTO visitor_profiles (
           visitor_id, anonymous_session_id, email, tag, admin_note,
           country, device_summary, referrer_source,
           event_count, last_event_name, last_event_at,
           furthest_stage, furthest_stage_rank, first_seen_at, updated_at
         ) VALUES (?, ?, ?, 'none', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(visitor_id) DO UPDATE SET
           anonymous_session_id = COALESCE(excluded.anonymous_session_id, visitor_profiles.anonymous_session_id),
           email = COALESCE(excluded.email, visitor_profiles.email),
           country = COALESCE(excluded.country, visitor_profiles.country),
           device_summary = COALESCE(excluded.device_summary, visitor_profiles.device_summary),
           referrer_source = COALESCE(excluded.referrer_source, visitor_profiles.referrer_source),
           event_count = excluded.event_count,
           last_event_name = excluded.last_event_name,
           last_event_at = excluded.last_event_at,
           furthest_stage = CASE
             WHEN excluded.furthest_stage_rank > visitor_profiles.furthest_stage_rank THEN excluded.furthest_stage
             ELSE visitor_profiles.furthest_stage
           END,
           furthest_stage_rank = CASE
             WHEN excluded.furthest_stage_rank > visitor_profiles.furthest_stage_rank THEN excluded.furthest_stage_rank
             ELSE visitor_profiles.furthest_stage_rank
           END,
           updated_at = excluded.updated_at`
      )
      .bind(
        update.visitorId,
        update.anonId,
        update.email,
        update.country,
        update.device,
        update.source,
        eventCount,
        resolvedLastEventName,
        resolvedLastEventAt,
        update.stage ?? 'landing',
        update.rank,
        nowIso,
        nowIso,
      )
      .run();
  }

  return c.json({ ok: true, accepted, skipped, visitors: acceptedVisitors.size });
});
