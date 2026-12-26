import { Hono, type Context } from 'hono';
import {
  ALLOWED_TAGS,
  buildFunnelBars,
  buildPersonSummaryText,
  buildStoryJourney,
  getPlainStatusForStage,
  type AdminTag,
  type TelemetryEventRow,
  type VisitorProfileRow,
} from '../lib/adminPeople';
import { timingSafeEqual } from '../lib/crypto';
import { FUNNEL_STEPS, getStageRank } from '../lib/funnel';
import { resolveActiveGateway, resolvePaymentMode } from '../lib/paystackChannels';
import type { RuntimeEnv } from '../lib/prompts';

type AiModelTier = 'free' | 'paid';
type ExportType = 'users' | 'payments' | 'leads' | 'referrals' | 'sessions' | 'telemetry';

interface CountRow {
  count: number | null;
}

interface UserStatsRow {
  total_users: number | null;
  paid_users: number | null;
  total_credits_remaining: number | null;
}

interface SessionStatsRow {
  total_sessions: number | null;
  active_sessions: number | null;
  completed_sessions: number | null;
  free_sessions: number | null;
  paid_sessions: number | null;
}

interface ReferralStatsRow {
  pending_referrals: number | null;
  paid_referrals: number | null;
}

interface PaymentStatsRow {
  payments_count: number | null;
  revenue_usd_minor: number | null;
  revenue_ngn_minor: number | null;
}

interface AdminUserRow {
  id: string;
  email: string;
  credits_remaining: number;
  tier: string;
  referral_code: string;
  referred_by: string | null;
  created_at: string;
  updated_at: string;
  sessions_count: number;
  referrals_count: number;
}

interface AdminSessionDbRow {
  id: string;
  anonymous_session_id: string;
  user_id: string | null;
  user_email: string | null;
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
}

interface AdminPaymentRow {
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
  created_at: string;
}

interface AdminLeadDbRow {
  id: string;
  email: string;
  anonymous_session_id: string | null;
  intake_json: string | null;
  risk_flag: string | null;
  appointment_window: string | null;
  created_at: string;
}

interface AdminReferralRow {
  id: string;
  referrer_user_id: string;
  referrer_email: string | null;
  referrer_code: string | null;
  referred_email: string;
  payment_id: string;
  commission_amount: number;
  currency: string;
  status: string;
  created_at: string;
}

interface AppSettingRow {
  value: string;
  updated_at: string;
}

const ALLOWED_TIERS = new Set(['free', 'step1', 'full_training']);
const ALLOWED_EXPORT_TYPES = new Set<ExportType>([
  'users',
  'payments',
  'leads',
  'referrals',
  'sessions',
  'telemetry',
]);
const FORMULA_INJECTION_RE = /^[=+\-@\t\r]/;
const CSV_EXPORT_LIMIT = 10000;

function getConfiguredAdminPassword(env: RuntimeEnv): string | null {
  const value = env.ADMIN_PASSWORD;
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  return value;
}

function extractRequestPassword(c: Context<{ Bindings: RuntimeEnv }>): string | null {
  const headerPassword = c.req.header('x-admin-password');
  if (typeof headerPassword === 'string' && headerPassword.length > 0) {
    return headerPassword;
  }

  const authHeader = c.req.header('authorization');
  if (typeof authHeader === 'string' && /^bearer\s+/i.test(authHeader)) {
    const token = authHeader.replace(/^bearer\s+/i, '');
    if (token.length > 0) {
      return token;
    }
  }

  return null;
}

function parseLimit(raw: string | undefined, defaultLimit = 50): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return defaultLimit;
  return Math.max(1, Math.min(200, parsed));
}

function parseOffset(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

function minorToMajor(minor: number | null | undefined): number {
  const value = typeof minor === 'number' && Number.isFinite(minor) ? minor : 0;
  return Number((value / 100).toFixed(2));
}

function safeJsonParse<T>(raw: string | null | undefined): T | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function escapeCsvCell(value: unknown): string {
  let str: string;
  if (value === null || value === undefined) {
    str = '';
  } else if (typeof value === 'object') {
    str = JSON.stringify(value);
  } else {
    str = String(value);
  }

  if (FORMULA_INJECTION_RE.test(str)) {
    str = `'${str}`;
  }

  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replaceAll('"', '""')}"`;
  }

  return str;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

function mapSessionRow(row: AdminSessionDbRow) {
  return {
    id: row.id,
    anonymous_session_id: row.anonymous_session_id,
    user_id: row.user_id,
    user_email: row.user_email,
    intake: safeJsonParse<Record<string, unknown>>(row.intake_json),
    risk_flag: row.risk_flag,
    officer_mode: row.officer_mode,
    input_mode: row.input_mode,
    stage: row.stage,
    status: row.status,
    current_turn: row.current_turn,
    turns: safeJsonParse<unknown[]>(row.turns_json) ?? [],
    verdict: safeJsonParse<Record<string, unknown>>(row.verdict_json),
    readiness_score: row.readiness_score,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapPaymentRow(row: AdminPaymentRow) {
  return {
    ...row,
    amount_major: minorToMajor(row.amount),
  };
}

function mapReferralRow(row: AdminReferralRow) {
  return {
    ...row,
    commission_amount_major: minorToMajor(row.commission_amount),
  };
}

function mapLeadRow(row: AdminLeadDbRow) {
  return {
    id: row.id,
    email: row.email,
    anonymous_session_id: row.anonymous_session_id,
    intake: safeJsonParse<Record<string, unknown>>(row.intake_json),
    risk_flag: row.risk_flag,
    appointment_window: row.appointment_window,
    created_at: row.created_at,
  };
}

async function readAiModelTierSetting(
  db: D1Database
): Promise<{ ai_model_tier: AiModelTier; updated_at: string | null }> {
  try {
    const row = await db
      .prepare(`SELECT value, updated_at FROM app_settings WHERE key = 'ai_model_tier' LIMIT 1`)
      .first<AppSettingRow>();
    const tier: AiModelTier = row?.value?.trim().toLowerCase() === 'paid' ? 'paid' : 'free';
    return {
      ai_model_tier: tier,
      updated_at: row?.updated_at ?? null,
    };
  } catch {
    return { ai_model_tier: 'free', updated_at: null };
  }
}

export const adminRoutes = new Hono<{ Bindings: RuntimeEnv }>();

// Enforce no-store on every /api/admin/* response.
adminRoutes.use('*', async (c, next) => {
  await next();
  c.res.headers.set('Cache-Control', 'no-store');
});

adminRoutes.post('/login', async (c) => {
  const configuredPassword = getConfiguredAdminPassword(c.env);
  if (!configuredPassword) {
    return c.json({ error: 'ADMIN_PASSWORD secret is not configured.' }, 503);
  }

  let body: { password?: unknown };
  try {
    body = (await c.req.json()) as { password?: unknown };
  } catch {
    return c.json({ error: 'Invalid admin password.' }, 401);
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || !timingSafeEqual(password, configuredPassword)) {
    return c.json({ error: 'Invalid admin password.' }, 401);
  }

  return c.json({ ok: true });
});

// Authenticate all remaining /api/admin/* endpoints.
adminRoutes.use('*', async (c, next) => {
  const configuredPassword = getConfiguredAdminPassword(c.env);
  if (!configuredPassword) {
    return c.json({ error: 'ADMIN_PASSWORD secret is not configured.' }, 503);
  }

  const provided = extractRequestPassword(c);
  if (!provided || !timingSafeEqual(provided, configuredPassword)) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  await next();
});

adminRoutes.get('/overview', async (c) => {
  const db = c.env.DB;

  const [
    userStats,
    sessionStats,
    leadsCount,
    referralStats,
    paymentStats,
    aiSetting,
    recentPaymentsRes,
    recentSessionsRes,
    visitorStats,
    pendingPaymentsRow,
    recentVisitorsRes,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT
           COUNT(*) AS total_users,
           SUM(CASE WHEN tier != 'free' THEN 1 ELSE 0 END) AS paid_users,
           COALESCE(SUM(credits_remaining), 0) AS total_credits_remaining
         FROM users`
      )
      .first<UserStatsRow>(),
    db
      .prepare(
        `SELECT
           COUNT(*) AS total_sessions,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_sessions,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_sessions,
           SUM(CASE WHEN stage = 'free_q1_q3' THEN 1 ELSE 0 END) AS free_sessions,
           SUM(CASE WHEN stage != 'free_q1_q3' AND status != 'pending_payment' THEN 1 ELSE 0 END) AS paid_sessions
         FROM sessions`
      )
      .first<SessionStatsRow>(),
    db.prepare(`SELECT COUNT(*) AS count FROM email_leads`).first<CountRow>(),
    db
      .prepare(
        `SELECT
           SUM(CASE WHEN lower(status) = 'pending' THEN 1 ELSE 0 END) AS pending_referrals,
           SUM(CASE WHEN lower(status) = 'paid' THEN 1 ELSE 0 END) AS paid_referrals
         FROM referrals`
      )
      .first<ReferralStatsRow>(),
    db
      .prepare(
        `SELECT
           SUM(CASE WHEN lower(status) IN ('paid', 'success', 'completed') THEN 1 ELSE 0 END) AS payments_count,
           COALESCE(SUM(CASE WHEN lower(status) IN ('paid', 'success', 'completed') AND upper(currency) = 'USD' THEN amount ELSE 0 END), 0) AS revenue_usd_minor,
           COALESCE(SUM(CASE WHEN lower(status) IN ('paid', 'success', 'completed') AND upper(currency) = 'NGN' THEN amount ELSE 0 END), 0) AS revenue_ngn_minor
         FROM payments`
      )
      .first<PaymentStatsRow>(),
    readAiModelTierSetting(db),
    db
      .prepare(
        `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, created_at
         FROM payments
         ORDER BY created_at DESC
         LIMIT 5`
      )
      .all<AdminPaymentRow>(),
    db
      .prepare(
        `SELECT
           s.id, s.anonymous_session_id, s.user_id, u.email AS user_email,
           s.intake_json, s.risk_flag, s.officer_mode, s.input_mode,
           s.stage, s.status, s.current_turn, s.turns_json, s.verdict_json,
           s.readiness_score, s.created_at, s.updated_at
         FROM sessions s
         LEFT JOIN users u ON u.id = s.user_id
         ORDER BY s.updated_at DESC
         LIMIT 5`
      )
      .all<AdminSessionDbRow>(),
    db
      .prepare(
        `SELECT
           COUNT(*) AS total_visitors,
           SUM(CASE WHEN vp.furthest_stage_rank >= 2 THEN 1 ELSE 0 END) AS started_count,
           SUM(CASE WHEN vp.furthest_stage_rank >= 3 THEN 1 ELSE 0 END) AS review_count,
           SUM(CASE WHEN vp.furthest_stage_rank >= 4 THEN 1 ELSE 0 END) AS interview_count,
           SUM(CASE WHEN vp.furthest_stage_rank >= 5 THEN 1 ELSE 0 END) AS verdict_count,
           SUM(CASE WHEN vp.furthest_stage_rank >= 6 THEN 1 ELSE 0 END) AS checkout_count,
           SUM(CASE WHEN vp.furthest_stage_rank >= 7 THEN 1 ELSE 0 END) AS contact_count,
           SUM(CASE WHEN vp.furthest_stage_rank >= 8 THEN 1 ELSE 0 END) AS paid_count,
           SUM(
             CASE WHEN vp.furthest_stage_rank IN (6, 7)
               AND NOT EXISTS (
                 SELECT 1 FROM payments p
                 WHERE p.email IS NOT NULL AND vp.email IS NOT NULL
                   AND lower(p.email) = lower(vp.email)
                   AND lower(p.status) IN ('paid', 'success', 'completed')
               )
             THEN 1 ELSE 0 END
           ) AS stuck_checkouts
         FROM visitor_profiles vp
         WHERE vp.visitor_id NOT LIKE 'sess:%'
           AND vp.visitor_id NOT LIKE 'lead:%'
           AND vp.visitor_id NOT LIKE 'pay:%'`
      )
      .first<{
        total_visitors: number | null;
        started_count: number | null;
        review_count: number | null;
        interview_count: number | null;
        verdict_count: number | null;
        checkout_count: number | null;
        contact_count: number | null;
        paid_count: number | null;
        stuck_checkouts: number | null;
      }>()
      .catch(() => null),
    db
      .prepare(`SELECT COUNT(*) AS count FROM payments WHERE lower(status) = 'pending'`)
      .first<CountRow>(),
    db
      .prepare(
        `SELECT vp.visitor_id, vp.anonymous_session_id, vp.email, vp.tag, vp.admin_note, vp.country,
                vp.device_summary, vp.referrer_source, vp.event_count, vp.last_event_name,
                vp.last_event_at, vp.furthest_stage, vp.furthest_stage_rank, vp.first_seen_at, vp.updated_at,
                CASE WHEN vp.email IS NOT NULL AND EXISTS (
                  SELECT 1 FROM payments p WHERE lower(p.email) = lower(vp.email) AND lower(p.status) IN ('paid', 'success', 'completed')
                ) THEN 1 ELSE 0 END AS has_paid,
                CASE WHEN vp.email IS NOT NULL AND EXISTS (
                  SELECT 1 FROM payments p WHERE lower(p.email) = lower(vp.email) AND lower(p.status) = 'pending'
                ) THEN 1 ELSE 0 END AS has_pending_payment,
                CASE WHEN vp.email IS NOT NULL AND EXISTS (
                  SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
                  WHERE lower(u.email) = lower(vp.email) AND s.stage != 'free_q1_q3' AND s.status = 'completed'
                ) THEN 1 ELSE 0 END AS has_completed_paid
         FROM visitor_profiles vp
         WHERE vp.visitor_id NOT LIKE 'sess:%'
           AND vp.visitor_id NOT LIKE 'lead:%'
           AND vp.visitor_id NOT LIKE 'pay:%'
         ORDER BY vp.updated_at DESC
         LIMIT 5`
      )
      .all<VisitorProfileRow & { has_paid?: number; has_pending_payment?: number; has_completed_paid?: number }>()
      .catch(() => ({
        results: [] as Array<
          VisitorProfileRow & { has_paid?: number; has_pending_payment?: number; has_completed_paid?: number }
        >,
      })),
  ]);

  const totalUsers = Number(userStats?.total_users ?? 0);
  const paidUsers = Number(userStats?.paid_users ?? 0);
  const pendingPayments = Number(pendingPaymentsRow?.count ?? 0);
  const paidPaymentsCount = Number(paymentStats?.payments_count ?? 0);
  const totalVisitors = Math.max(
    Number(visitorStats?.total_visitors ?? 0),
    Number(sessionStats?.total_sessions ?? 0),
    totalUsers,
  );
  const paidStageCount = Math.max(Number(visitorStats?.paid_count ?? 0), paidUsers);
  const contactStageCount = Math.max(
    Number(visitorStats?.contact_count ?? 0),
    Number(leadsCount?.count ?? 0),
    paidStageCount,
  );
  const checkoutStageCount = Math.max(
    Number(visitorStats?.checkout_count ?? 0),
    paidPaymentsCount + pendingPayments,
    contactStageCount,
  );
  const verdictStageCount = Math.max(
    Number(visitorStats?.verdict_count ?? 0),
    Number(sessionStats?.paid_sessions ?? 0),
    checkoutStageCount,
  );
  const interviewStageCount = Math.max(
    Number(visitorStats?.interview_count ?? 0),
    Number(sessionStats?.total_sessions ?? 0),
    verdictStageCount,
  );
  const reviewStageCount = Math.max(Number(visitorStats?.review_count ?? 0), interviewStageCount);
  const intakeStageCount = Math.max(Number(visitorStats?.started_count ?? 0), reviewStageCount);
  const landingStageCount = Math.max(totalVisitors, intakeStageCount);
  const stageCounts = new Map<string, number>([
    ['landing', landingStageCount],
    ['intake', intakeStageCount],
    ['review', reviewStageCount],
    ['interview', interviewStageCount],
    ['verdict', verdictStageCount],
    ['checkout', checkoutStageCount],
    ['contact', contactStageCount],
    ['paid', paidStageCount],
  ]);
  const { funnel, biggestDrop } = buildFunnelBars(stageCounts);

  const conversionRatePct =
    totalVisitors > 0
      ? Number(((paidUsers / totalVisitors) * 100).toFixed(1))
      : totalUsers > 0
        ? Number(((paidUsers / totalUsers) * 100).toFixed(1))
        : 0;

  const activeGateway = resolveActiveGateway(c.env);
  const paymentMode = resolvePaymentMode(c.env);

  const recentPeople = (recentVisitorsRes.results ?? []).map((vp) => {
    const hasPaid = Number(vp.has_paid ?? 0) === 1 || vp.furthest_stage_rank >= 8;
    const hasPending = Number(vp.has_pending_payment ?? 0) === 1;
    const hasCompletedPaid = Number(vp.has_completed_paid ?? 0) === 1;
    return {
      key: vp.visitor_id,
      displayName: vp.email || `Visitor ${vp.visitor_id.slice(-4).toUpperCase()}`,
      email: vp.email,
      country: vp.country,
      deviceSummary: vp.device_summary,
      referrerSource: vp.referrer_source,
      furthestStage: hasPaid ? 'paid' : vp.furthest_stage,
      tag: vp.tag,
      status: getPlainStatusForStage(
        hasPaid ? 'paid' : vp.furthest_stage,
        hasPaid,
        hasPending,
        hasCompletedPaid,
        Boolean(vp.email),
      ),
      updatedAt: vp.updated_at,
    };
  });

  return c.json({
    stats: {
      totalUsers,
      paidUsers,
      totalVisitors,
      stuckCheckouts: Number(visitorStats?.stuck_checkouts ?? 0),
      pendingPayments,
      totalCreditsRemaining: Number(userStats?.total_credits_remaining ?? 0),
      totalSessions: Number(sessionStats?.total_sessions ?? 0),
      activeSessions: Number(sessionStats?.active_sessions ?? 0),
      completedSessions: Number(sessionStats?.completed_sessions ?? 0),
      freeSessions: Number(sessionStats?.free_sessions ?? 0),
      paidSessions: Number(sessionStats?.paid_sessions ?? 0),
      totalLeads: Number(leadsCount?.count ?? 0),
      pendingReferrals: Number(referralStats?.pending_referrals ?? 0),
      paidReferrals: Number(referralStats?.paid_referrals ?? 0),
      revenueUsd: minorToMajor(paymentStats?.revenue_usd_minor),
      revenueNgn: minorToMajor(paymentStats?.revenue_ngn_minor),
      paymentsCount: Number(paymentStats?.payments_count ?? 0),
      conversionRatePct,
    },
    funnel,
    biggestDrop,
    recentPeople,
    health: {
      hasDeepgram: Boolean(c.env.DEEPGRAM_API_KEY),
      hasOpenRouter: Boolean(c.env.OPENROUTER_API_KEY),
      hasPaystack: Boolean(c.env.PAYSTACK_SECRET_KEY),
      hasKorapay: Boolean(c.env.KORAPAY_SECRET_KEY),
      hasAI: Boolean(c.env.AI),
      activeGateway,
      paymentMode,
      aiModelTier: aiSetting.ai_model_tier,
      timestamp: new Date().toISOString(),
    },
    recentPayments: (recentPaymentsRes.results ?? []).map(mapPaymentRow),
    recentSessions: (recentSessionsRes.results ?? []).map(mapSessionRow),
  });
});

adminRoutes.get('/sessions', async (c) => {
  const filter = (c.req.query('filter') ?? 'all').trim().toLowerCase();
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const limit = parseLimit(c.req.query('limit'), 50);
  const offset = parseOffset(c.req.query('offset'));

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter === 'free') {
    conditions.push(`s.stage = 'free_q1_q3'`);
  } else if (filter === 'paid') {
    conditions.push(`s.stage != 'free_q1_q3'`);
  } else if (filter === 'active') {
    conditions.push(`s.status = 'active'`);
  } else if (filter === 'completed') {
    conditions.push(`s.status = 'completed'`);
  }

  if (q.length > 0) {
    const pattern = `%${q}%`;
    conditions.push(
      `(lower(s.id) LIKE ? OR lower(s.anonymous_session_id) LIKE ? OR lower(COALESCE(u.email, '')) LIKE ? OR lower(COALESCE(s.risk_flag, '')) LIKE ? OR lower(s.intake_json) LIKE ?)`
    );
    params.push(pattern, pattern, pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRow, rowsRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COUNT(*) AS count
       FROM sessions s
       LEFT JOIN users u ON u.id = s.user_id
       ${whereClause}`
    )
      .bind(...params)
      .first<CountRow>(),
    c.env.DB.prepare(
      `SELECT
         s.id, s.anonymous_session_id, s.user_id, u.email AS user_email,
         s.intake_json, s.risk_flag, s.officer_mode, s.input_mode,
         s.stage, s.status, s.current_turn, s.turns_json, s.verdict_json,
         s.readiness_score, s.created_at, s.updated_at
       FROM sessions s
       LEFT JOIN users u ON u.id = s.user_id
       ${whereClause}
       ORDER BY s.updated_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...params, limit, offset)
      .all<AdminSessionDbRow>(),
  ]);

  return c.json({
    sessions: (rowsRes.results ?? []).map(mapSessionRow),
    total: Number(countRow?.count ?? 0),
  });
});

adminRoutes.get('/users', async (c) => {
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const limit = parseLimit(c.req.query('limit'), 50);
  const offset = parseOffset(c.req.query('offset'));

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q.length > 0) {
    const pattern = `%${q}%`;
    conditions.push(`(lower(u.email) LIKE ? OR lower(u.referral_code) LIKE ? OR lower(u.id) LIKE ?)`);
    params.push(pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRow, rowsRes] = await Promise.all([
    c.env.DB.prepare(`SELECT COUNT(*) AS count FROM users u ${whereClause}`)
      .bind(...params)
      .first<CountRow>(),
    c.env.DB.prepare(
      `SELECT
         u.id, u.email, u.credits_remaining, u.tier, u.referral_code, u.referred_by,
         u.created_at, u.updated_at,
         (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS sessions_count,
         (SELECT COUNT(*) FROM referrals r WHERE r.referrer_user_id = u.id) AS referrals_count
       FROM users u
       ${whereClause}
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...params, limit, offset)
      .all<AdminUserRow>(),
  ]);

  return c.json({
    users: rowsRes.results ?? [],
    total: Number(countRow?.count ?? 0),
  });
});

adminRoutes.post('/users/:id/credits', async (c) => {
  const userId = c.req.param('id').trim();
  if (!userId) {
    return c.json({ error: 'User ID is required.' }, 400);
  }

  let body: { delta?: unknown; credits?: unknown; tier?: unknown };
  try {
    body = (await c.req.json()) as { delta?: unknown; credits?: unknown; tier?: unknown };
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  const hasCredits = typeof body.credits === 'number' && Number.isFinite(body.credits);
  const hasDelta = typeof body.delta === 'number' && Number.isFinite(body.delta);
  const hasTier = body.tier !== undefined;

  if (!hasCredits && !hasDelta && !hasTier) {
    return c.json({ error: 'Provide credits, delta, or tier to update.' }, 400);
  }

  let nextTier: string | undefined;
  if (hasTier) {
    if (typeof body.tier !== 'string' || !ALLOWED_TIERS.has(body.tier.trim())) {
      return c.json({ error: "tier must be 'free', 'step1', or 'full_training'." }, 400);
    }
    nextTier = body.tier.trim();
  }

  const existing = await c.env.DB.prepare(
    `SELECT id, email, credits_remaining, tier, referral_code, referred_by, created_at, updated_at
     FROM users WHERE id = ?`
  )
    .bind(userId)
    .first<Omit<AdminUserRow, 'sessions_count' | 'referrals_count'>>();

  if (!existing) {
    return c.json({ error: 'User not found.' }, 404);
  }

  let nextCredits = existing.credits_remaining;
  if (hasCredits) {
    nextCredits = Math.max(0, Math.round(body.credits as number));
  } else if (hasDelta) {
    nextCredits = Math.max(0, Math.round(existing.credits_remaining + (body.delta as number)));
  }

  const finalTier = nextTier ?? existing.tier;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE users SET credits_remaining = ?, tier = ?, updated_at = ? WHERE id = ?`
  )
    .bind(nextCredits, finalTier, now, userId)
    .run();

  const updated = await c.env.DB.prepare(
    `SELECT
       u.id, u.email, u.credits_remaining, u.tier, u.referral_code, u.referred_by,
       u.created_at, u.updated_at,
       (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS sessions_count,
       (SELECT COUNT(*) FROM referrals r WHERE r.referrer_user_id = u.id) AS referrals_count
     FROM users u
     WHERE u.id = ?`
  )
    .bind(userId)
    .first<AdminUserRow>();

  return c.json({ ok: true, user: updated });
});

adminRoutes.get('/payments', async (c) => {
  const status = (c.req.query('status') ?? 'all').trim().toLowerCase();
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const limit = parseLimit(c.req.query('limit'), 50);
  const offset = parseOffset(c.req.query('offset'));

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status === 'paid' || status === 'success') {
    conditions.push(`lower(status) IN ('paid', 'success', 'completed')`);
  } else if (status === 'pending') {
    conditions.push(`lower(status) = 'pending'`);
  } else if (status === 'failed') {
    conditions.push(`lower(status) IN ('failed', 'cancelled', 'expired')`);
  }

  if (q.length > 0) {
    const pattern = `%${q}%`;
    conditions.push(
      `(lower(email) LIKE ? OR lower(reference) LIKE ? OR lower(provider) LIKE ? OR lower(plan) LIKE ?)`
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRow, rowsRes] = await Promise.all([
    c.env.DB.prepare(`SELECT COUNT(*) AS count FROM payments ${whereClause}`)
      .bind(...params)
      .first<CountRow>(),
    c.env.DB.prepare(
      `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, created_at
       FROM payments
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...params, limit, offset)
      .all<AdminPaymentRow>(),
  ]);

  return c.json({
    payments: (rowsRes.results ?? []).map(mapPaymentRow),
    total: Number(countRow?.count ?? 0),
  });
});

adminRoutes.get('/leads', async (c) => {
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const limit = parseLimit(c.req.query('limit'), 100);
  const offset = parseOffset(c.req.query('offset'));

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q.length > 0) {
    const pattern = `%${q}%`;
    conditions.push(
      `(lower(email) LIKE ? OR lower(COALESCE(risk_flag, '')) LIKE ? OR lower(COALESCE(appointment_window, '')) LIKE ? OR lower(COALESCE(anonymous_session_id, '')) LIKE ?)`
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRow, rowsRes] = await Promise.all([
    c.env.DB.prepare(`SELECT COUNT(*) AS count FROM email_leads ${whereClause}`)
      .bind(...params)
      .first<CountRow>(),
    c.env.DB.prepare(
      `SELECT id, email, anonymous_session_id, intake_json, risk_flag, appointment_window, created_at
       FROM email_leads
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...params, limit, offset)
      .all<AdminLeadDbRow>(),
  ]);

  return c.json({
    leads: (rowsRes.results ?? []).map(mapLeadRow),
    total: Number(countRow?.count ?? 0),
  });
});

adminRoutes.get('/referrals', async (c) => {
  const status = (c.req.query('status') ?? 'all').trim().toLowerCase();
  const limit = parseLimit(c.req.query('limit'), 50);
  const offset = parseOffset(c.req.query('offset'));

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status === 'pending') {
    conditions.push(`lower(r.status) = 'pending'`);
  } else if (status === 'paid') {
    conditions.push(`lower(r.status) = 'paid'`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRow, rowsRes] = await Promise.all([
    c.env.DB.prepare(`SELECT COUNT(*) AS count FROM referrals r ${whereClause}`)
      .bind(...params)
      .first<CountRow>(),
    c.env.DB.prepare(
      `SELECT
         r.id, r.referrer_user_id, u.email AS referrer_email, u.referral_code AS referrer_code,
         r.referred_email, r.payment_id, r.commission_amount, r.currency, r.status, r.created_at
       FROM referrals r
       LEFT JOIN users u ON u.id = r.referrer_user_id
       ${whereClause}
       ORDER BY r.created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...params, limit, offset)
      .all<AdminReferralRow>(),
  ]);

  return c.json({
    referrals: (rowsRes.results ?? []).map(mapReferralRow),
    total: Number(countRow?.count ?? 0),
  });
});

adminRoutes.post('/referrals/:id/status', async (c) => {
  const referralId = c.req.param('id').trim();
  if (!referralId) {
    return c.json({ error: 'Referral ID is required.' }, 400);
  }

  let body: { status?: unknown };
  try {
    body = (await c.req.json()) as { status?: unknown };
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (body.status !== 'pending' && body.status !== 'paid') {
    return c.json({ error: "status must be 'pending' or 'paid'." }, 400);
  }

  const updateRes = await c.env.DB.prepare(`UPDATE referrals SET status = ? WHERE id = ?`)
    .bind(body.status, referralId)
    .run();

  if (updateRes.meta.changes === 0) {
    return c.json({ error: 'Referral not found.' }, 404);
  }

  const updated = await c.env.DB.prepare(
    `SELECT
       r.id, r.referrer_user_id, u.email AS referrer_email, u.referral_code AS referrer_code,
       r.referred_email, r.payment_id, r.commission_amount, r.currency, r.status, r.created_at
     FROM referrals r
     LEFT JOIN users u ON u.id = r.referrer_user_id
     WHERE r.id = ?`
  )
    .bind(referralId)
    .first<AdminReferralRow>();

  if (!updated) {
    return c.json({ error: 'Referral not found.' }, 404);
  }

  return c.json({ ok: true, referral: mapReferralRow(updated) });
});

adminRoutes.get('/settings', async (c) => {
  const setting = await readAiModelTierSetting(c.env.DB);
  return c.json(setting);
});

adminRoutes.post('/settings', async (c) => {
  let body: { ai_model_tier?: unknown };
  try {
    body = (await c.req.json()) as { ai_model_tier?: unknown };
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (body.ai_model_tier !== 'free' && body.ai_model_tier !== 'paid') {
    return c.json({ error: "ai_model_tier must be 'free' or 'paid'." }, 400);
  }

  const updatedAt = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ('ai_model_tier', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
    .bind(body.ai_model_tier, updatedAt)
    .run();

  return c.json({
    ok: true,
    ai_model_tier: body.ai_model_tier,
    updated_at: updatedAt,
  });
});

// Unified plain-English People directory for founder mobile inspection
adminRoutes.get('/people', async (c) => {
  const db = c.env.DB;
  const filter = (c.req.query('filter') ?? 'all').trim().toLowerCase();
  const sort = (c.req.query('sort') ?? 'newest').trim().toLowerCase();
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const limit = parseLimit(c.req.query('limit'), 60);
  const offset = parseOffset(c.req.query('offset'));

  const [profilesRes, sessionsRes, leadsRes, paymentsRes, usersRes] = await Promise.all([
    db
      .prepare(
        `SELECT visitor_id, anonymous_session_id, email, tag, admin_note, country,
                device_summary, referrer_source, event_count, last_event_name,
                last_event_at, furthest_stage, furthest_stage_rank, first_seen_at, updated_at
         FROM visitor_profiles
         ORDER BY updated_at DESC
         LIMIT 500`
      )
      .all<VisitorProfileRow>()
      .catch(() => ({ results: [] as VisitorProfileRow[] })),
    db
      .prepare(
        `SELECT s.id, s.anonymous_session_id, s.user_id, u.email AS user_email,
                s.intake_json, s.risk_flag, s.officer_mode, s.input_mode,
                s.stage, s.status, s.current_turn, s.turns_json, s.verdict_json,
                s.readiness_score, s.created_at, s.updated_at
         FROM sessions s
         LEFT JOIN users u ON u.id = s.user_id
         ORDER BY s.updated_at DESC
         LIMIT 500`
      )
      .all<AdminSessionDbRow>(),
    db
      .prepare(
        `SELECT id, email, anonymous_session_id, intake_json, risk_flag, appointment_window, created_at
         FROM email_leads
         ORDER BY created_at DESC
         LIMIT 500`
      )
      .all<AdminLeadDbRow>(),
    db
      .prepare(
        `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, created_at
         FROM payments
         ORDER BY created_at DESC
         LIMIT 500`
      )
      .all<AdminPaymentRow>(),
    db
      .prepare(
        `SELECT id, email, credits_remaining, tier, referral_code, referred_by, created_at, updated_at
         FROM users
         LIMIT 500`
      )
      .all<Omit<AdminUserRow, 'sessions_count' | 'referrals_count'>>(),
  ]);

  const userByEmail = new Map<string, Omit<AdminUserRow, 'sessions_count' | 'referrals_count'>>();
  for (const u of usersRes.results ?? []) {
    userByEmail.set(u.email.toLowerCase(), u);
  }

  interface AggPerson {
    key: string;
    visitorId: string | null;
    anonymousSessionId: string | null;
    email: string | null;
    tag: string;
    adminNote: string | null;
    country: string | null;
    deviceSummary: string | null;
    referrerSource: string | null;
    furthestStage: string;
    furthestRank: number;
    intake: Record<string, unknown> | null;
    riskFlag: string | null;
    score: number | null;
    paidMinorUsd: number;
    paidMinorNgn: number;
    hasPaid: boolean;
    hasPendingPayment: boolean;
    hasCompletedPaid: boolean;
    hasLeadEmail: boolean;
    creditsRemaining: number;
    sessionsCount: number;
    updatedAt: string;
    createdAt: string;
  }

  const byKey = new Map<string, AggPerson>();
  const keyByAnon = new Map<string, string>();
  const keyByEmail = new Map<string, string>();

  const registerKey = (p: AggPerson) => {
    byKey.set(p.key, p);
    if (p.anonymousSessionId) keyByAnon.set(p.anonymousSessionId, p.key);
    if (p.email) keyByEmail.set(p.email.toLowerCase(), p.key);
  };

  for (const vp of profilesRes.results ?? []) {
    const email = vp.email?.toLowerCase() ?? null;
    registerKey({
      key: vp.visitor_id,
      visitorId: vp.visitor_id,
      anonymousSessionId: vp.anonymous_session_id,
      email,
      tag: vp.tag || 'none',
      adminNote: vp.admin_note,
      country: vp.country,
      deviceSummary: vp.device_summary,
      referrerSource: vp.referrer_source,
      furthestStage: vp.furthest_stage || 'landing',
      furthestRank: Number(vp.furthest_stage_rank ?? 0),
      intake: null,
      riskFlag: null,
      score: null,
      paidMinorUsd: 0,
      paidMinorNgn: 0,
      hasPaid: false,
      hasPendingPayment: false,
      hasCompletedPaid: false,
      hasLeadEmail: Boolean(email),
      creditsRemaining: email ? (userByEmail.get(email)?.credits_remaining ?? 0) : 0,
      sessionsCount: 0,
      updatedAt: vp.updated_at,
      createdAt: vp.first_seen_at,
    });
  }

  for (const s of sessionsRes.results ?? []) {
    const email = s.user_email?.toLowerCase() ?? null;
    const matchKey =
      (s.anonymous_session_id && keyByAnon.get(s.anonymous_session_id)) ||
      (email && keyByEmail.get(email)) ||
      `sess:${s.id}`;
    const existing = byKey.get(matchKey);
    const intake = safeJsonParse<Record<string, unknown>>(s.intake_json);
    const isRealPaidSession = s.stage !== 'free_q1_q3' && s.status !== 'pending_payment';
    const stageRank = isRealPaidSession ? 8 : s.status === 'pending_payment' ? 7 : 4;
    const stageLabel = isRealPaidSession ? 'paid' : s.status === 'pending_payment' ? 'contact' : 'interview';
    if (existing) {
      existing.sessionsCount += 1;
      existing.intake = existing.intake ?? intake;
      existing.riskFlag = existing.riskFlag ?? s.risk_flag;
      existing.email = existing.email ?? email;
      if (typeof s.readiness_score === 'number') {
        existing.score = existing.score === null ? s.readiness_score : Math.max(existing.score, s.readiness_score);
      }
      if (s.status === 'completed' && isRealPaidSession) existing.hasCompletedPaid = true;
      if (stageRank > existing.furthestRank) {
        existing.furthestRank = stageRank;
        existing.furthestStage = stageLabel;
      }
      if (s.updated_at > existing.updatedAt) existing.updatedAt = s.updated_at;
      if (email) {
        keyByEmail.set(email, existing.key);
        existing.creditsRemaining = userByEmail.get(email)?.credits_remaining ?? existing.creditsRemaining;
      }
    } else {
      registerKey({
        key: matchKey,
        visitorId: null,
        anonymousSessionId: s.anonymous_session_id,
        email,
        tag: 'none',
        adminNote: null,
        country: typeof intake?.country === 'string' ? intake.country : null,
        deviceSummary: null,
        referrerSource: null,
        furthestStage: stageLabel,
        furthestRank: stageRank,
        intake,
        riskFlag: s.risk_flag,
        score: s.readiness_score,
        paidMinorUsd: 0,
        paidMinorNgn: 0,
        hasPaid: false,
        hasPendingPayment: s.status === 'pending_payment',
        hasCompletedPaid: s.status === 'completed' && isRealPaidSession,
        hasLeadEmail: Boolean(email),
        creditsRemaining: email ? (userByEmail.get(email)?.credits_remaining ?? 0) : 0,
        sessionsCount: 1,
        updatedAt: s.updated_at,
        createdAt: s.created_at,
      });
    }
  }

  for (const lead of leadsRes.results ?? []) {
    const email = lead.email.toLowerCase();
    const matchKey =
      (lead.anonymous_session_id && keyByAnon.get(lead.anonymous_session_id)) ||
      keyByEmail.get(email) ||
      `lead:${lead.id}`;
    const existing = byKey.get(matchKey);
    const intake = safeJsonParse<Record<string, unknown>>(lead.intake_json);
    if (existing) {
      existing.email = existing.email ?? email;
      existing.hasLeadEmail = true;
      existing.intake = existing.intake ?? intake;
      existing.riskFlag = existing.riskFlag ?? lead.risk_flag;
      if (7 > existing.furthestRank) {
        existing.furthestRank = 7;
        existing.furthestStage = 'contact';
      }
      if (lead.created_at > existing.updatedAt) existing.updatedAt = lead.created_at;
      keyByEmail.set(email, existing.key);
    } else {
      registerKey({
        key: matchKey,
        visitorId: null,
        anonymousSessionId: lead.anonymous_session_id,
        email,
        tag: 'none',
        adminNote: null,
        country: typeof intake?.country === 'string' ? intake.country : null,
        deviceSummary: null,
        referrerSource: null,
        furthestStage: 'contact',
        furthestRank: 7,
        intake,
        riskFlag: lead.risk_flag,
        score: null,
        paidMinorUsd: 0,
        paidMinorNgn: 0,
        hasPaid: false,
        hasPendingPayment: false,
        hasCompletedPaid: false,
        hasLeadEmail: true,
        creditsRemaining: userByEmail.get(email)?.credits_remaining ?? 0,
        sessionsCount: 0,
        updatedAt: lead.created_at,
        createdAt: lead.created_at,
      });
    }
  }

  for (const p of paymentsRes.results ?? []) {
    const email = p.email.toLowerCase();
    const matchKey = keyByEmail.get(email) ?? `pay:${email}`;
    const existing = byKey.get(matchKey);
    const isPaid = ['paid', 'success', 'completed'].includes(p.status.toLowerCase());
    const isPending = p.status.toLowerCase() === 'pending';

    if (existing) {
      existing.email = existing.email ?? email;
      existing.hasLeadEmail = true;
      if (isPaid) {
        existing.hasPaid = true;
        existing.furthestRank = 8;
        existing.furthestStage = 'paid';
        if (p.currency.toUpperCase() === 'NGN') existing.paidMinorNgn += p.amount;
        else existing.paidMinorUsd += p.amount;
      } else if (isPending) {
        existing.hasPendingPayment = true;
      }
      if (p.created_at > existing.updatedAt) existing.updatedAt = p.created_at;
      existing.creditsRemaining = userByEmail.get(email)?.credits_remaining ?? existing.creditsRemaining;
    } else {
      registerKey({
        key: matchKey,
        visitorId: null,
        anonymousSessionId: null,
        email,
        tag: 'none',
        adminNote: null,
        country: null,
        deviceSummary: null,
        referrerSource: null,
        furthestStage: isPaid ? 'paid' : 'checkout',
        furthestRank: isPaid ? 8 : 6,
        intake: null,
        riskFlag: null,
        score: null,
        paidMinorUsd: isPaid && p.currency.toUpperCase() !== 'NGN' ? p.amount : 0,
        paidMinorNgn: isPaid && p.currency.toUpperCase() === 'NGN' ? p.amount : 0,
        hasPaid: isPaid,
        hasPendingPayment: isPending,
        hasCompletedPaid: false,
        hasLeadEmail: true,
        creditsRemaining: userByEmail.get(email)?.credits_remaining ?? 0,
        sessionsCount: 0,
        updatedAt: p.created_at,
        createdAt: p.created_at,
      });
    }
  }

  let list = [...byKey.values()].map((p) => {
    const shortId = p.key.replace(/^(v_|sess:|lead:|pay:)/, '').slice(-4).toUpperCase();
    const displayName = p.email || `Visitor #${shortId}`;
    const status = getPlainStatusForStage(
      p.furthestStage,
      p.hasPaid,
      p.hasPendingPayment,
      p.hasCompletedPaid,
      p.hasLeadEmail,
    );
    const visaRaw = typeof p.intake?.visaType === 'string' ? p.intake.visaType.toLowerCase() : '';
    const visaBadge =
      visaRaw === 'f1' ? 'F-1' : visaRaw === 'b1b2' ? 'B1/B2' : visaRaw === 'j1' ? 'J-1' : null;
    return {
      key: p.key,
      shortRef: `#${shortId}`,
      displayName,
      email: p.email,
      tag: p.tag,
      adminNote: p.adminNote,
      country: p.country,
      deviceSummary: p.deviceSummary,
      referrerSource: p.referrerSource,
      furthestStage: p.furthestStage,
      furthestRank: p.furthestRank,
      visaBadge,
      riskFlag: p.riskFlag,
      score: p.score,
      hasPaid: p.hasPaid,
      hasPendingPayment: p.hasPendingPayment,
      hasLeadEmail: p.hasLeadEmail,
      paidUsd: minorToMajor(p.paidMinorUsd),
      paidNgn: minorToMajor(p.paidMinorNgn),
      creditsRemaining: p.creditsRemaining,
      sessionsCount: p.sessionsCount,
      status,
      summary: buildPersonSummaryText(p.intake, p.score, p.furthestStage, p.hasPaid),
      updatedAt: p.updatedAt,
      createdAt: p.createdAt,
    };
  });

  if (filter === 'paid') list = list.filter((p) => p.hasPaid);
  else if (filter === 'leads') list = list.filter((p) => p.hasLeadEmail && !p.hasPaid);
  else if (filter === 'reached_checkout') list = list.filter((p) => p.furthestRank >= 6 && !p.hasPaid);
  else if (filter === 'flagged') list = list.filter((p) => p.tag === 'flagged' || p.furthestStage === 'verdict');
  else if (filter === 'incomplete') list = list.filter((p) => p.furthestRank < 5 && !p.hasPaid);

  if (q.length > 0) {
    list = list.filter((p) =>
      [p.displayName, p.shortRef, p.email, p.country, p.referrerSource, p.riskFlag, p.summary, p.adminNote, p.tag]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }

  if (sort === 'furthest') {
    list.sort((a, b) => b.furthestRank - a.furthestRank || b.updatedAt.localeCompare(a.updatedAt));
  } else if (sort === 'highest_score') {
    list.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.updatedAt.localeCompare(a.updatedAt));
  } else if (sort === 'highest_paid') {
    list.sort(
      (a, b) =>
        b.paidUsd * 1500 + b.paidNgn - (a.paidUsd * 1500 + a.paidNgn) ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
  } else {
    list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  return c.json({
    people: list.slice(offset, offset + limit),
    total: list.length,
    funnelSteps: FUNNEL_STEPS,
  });
});

// Single Person Inspector payload (Summary + Plain-English Journey)
adminRoutes.get('/people/:key', async (c) => {
  const key = decodeURIComponent(c.req.param('key') ?? '').trim();
  if (!key) return c.json({ error: 'Person key is required.' }, 400);

  const db = c.env.DB;
  let profile: VisitorProfileRow | null = null;
  let anonId: string | null = null;
  let email: string | null = null;
  let directSessionId: string | null = null;

  if (key.startsWith('sess:')) {
    directSessionId = key.slice(5);
    profile = await db
      .prepare(
        `SELECT visitor_id, anonymous_session_id, email, tag, admin_note, country,
                device_summary, referrer_source, event_count, last_event_name,
                last_event_at, furthest_stage, furthest_stage_rank, first_seen_at, updated_at
         FROM visitor_profiles WHERE visitor_id = ? LIMIT 1`
      )
      .bind(key)
      .first<VisitorProfileRow>()
      .catch(() => null);
  } else if (key.startsWith('lead:')) {
    const leadRow = await db
      .prepare(`SELECT email, anonymous_session_id FROM email_leads WHERE id = ? LIMIT 1`)
      .bind(key.slice(5))
      .first<{ email: string; anonymous_session_id: string | null }>();
    email = leadRow?.email?.toLowerCase() ?? null;
    anonId = leadRow?.anonymous_session_id ?? null;
    profile = await db
      .prepare(
        `SELECT visitor_id, anonymous_session_id, email, tag, admin_note, country,
                device_summary, referrer_source, event_count, last_event_name,
                last_event_at, furthest_stage, furthest_stage_rank, first_seen_at, updated_at
         FROM visitor_profiles WHERE visitor_id = ? LIMIT 1`
      )
      .bind(key)
      .first<VisitorProfileRow>()
      .catch(() => null);
  } else if (key.startsWith('pay:')) {
    email = key.slice(4).toLowerCase();
    profile = await db
      .prepare(
        `SELECT visitor_id, anonymous_session_id, email, tag, admin_note, country,
                device_summary, referrer_source, event_count, last_event_name,
                last_event_at, furthest_stage, furthest_stage_rank, first_seen_at, updated_at
         FROM visitor_profiles WHERE visitor_id = ? LIMIT 1`
      )
      .bind(key)
      .first<VisitorProfileRow>()
      .catch(() => null);
  } else {
    profile = await db
      .prepare(
        `SELECT visitor_id, anonymous_session_id, email, tag, admin_note, country,
                device_summary, referrer_source, event_count, last_event_name,
                last_event_at, furthest_stage, furthest_stage_rank, first_seen_at, updated_at
         FROM visitor_profiles WHERE visitor_id = ? LIMIT 1`
      )
      .bind(key)
      .first<VisitorProfileRow>()
      .catch(() => null);
    anonId = profile?.anonymous_session_id ?? null;
    email = profile?.email?.toLowerCase() ?? null;
  }

  const isSyntheticProfile =
    key.startsWith('sess:') || key.startsWith('lead:') || key.startsWith('pay:');

  let events: TelemetryEventRow[] = [];
  if (profile && !isSyntheticProfile) {
    const evRes = await db
      .prepare(
        `SELECT event_id, visitor_id, session_id, anonymous_session_id, event_name,
                screen, client_seq, client_ts, meta_json, country, device_summary,
                referrer_source, created_at
         FROM telemetry_events
         WHERE visitor_id = ?
         ORDER BY client_ts ASC, client_seq ASC
         LIMIT 250`
      )
      .bind(profile.visitor_id)
      .all<TelemetryEventRow>()
      .catch(() => ({ results: [] as TelemetryEventRow[] }));
    events = evRes.results ?? [];
  } else if (directSessionId) {
    const evRes = await db
      .prepare(
        `SELECT event_id, visitor_id, session_id, anonymous_session_id, event_name,
                screen, client_seq, client_ts, meta_json, country, device_summary,
                referrer_source, created_at
         FROM telemetry_events
         WHERE session_id = ?
         ORDER BY client_ts ASC, client_seq ASC
         LIMIT 250`
      )
      .bind(directSessionId)
      .all<TelemetryEventRow>()
      .catch(() => ({ results: [] as TelemetryEventRow[] }));
    events = evRes.results ?? [];
  }

  const sessionConds: string[] = [];
  const sessionParams: unknown[] = [];
  if (directSessionId) {
    sessionConds.push('s.id = ?');
    sessionParams.push(directSessionId);
  }
  if (anonId) {
    sessionConds.push('s.anonymous_session_id = ?');
    sessionParams.push(anonId);
  }
  if (email) {
    sessionConds.push('lower(u.email) = ?');
    sessionParams.push(email);
  }
  const sessionsRes =
    sessionConds.length > 0
      ? await db
          .prepare(
            `SELECT s.id, s.anonymous_session_id, s.user_id, u.email AS user_email,
                    s.intake_json, s.risk_flag, s.officer_mode, s.input_mode,
                    s.stage, s.status, s.current_turn, s.turns_json, s.verdict_json,
                    s.readiness_score, s.created_at, s.updated_at
             FROM sessions s
             LEFT JOIN users u ON u.id = s.user_id
             WHERE ${sessionConds.join(' OR ')}
             ORDER BY s.updated_at DESC
             LIMIT 25`
          )
          .bind(...sessionParams)
          .all<AdminSessionDbRow>()
      : { results: [] as AdminSessionDbRow[] };

  const sessions = (sessionsRes.results ?? []).map(mapSessionRow);
  for (const s of sessions) {
    if (!email && s.user_email) email = s.user_email.toLowerCase();
    if (!anonId && s.anonymous_session_id) anonId = s.anonymous_session_id;
  }

  if (events.length === 0 && (anonId || sessions[0]?.id)) {
    const evConds: string[] = [];
    const evParams: unknown[] = [];
    if (sessions[0]?.id) {
      evConds.push('session_id = ?');
      evParams.push(sessions[0].id);
    }
    if (anonId) {
      evConds.push('anonymous_session_id = ?');
      evParams.push(anonId);
    }
    const evRes = await db
      .prepare(
        `SELECT event_id, visitor_id, session_id, anonymous_session_id, event_name,
                screen, client_seq, client_ts, meta_json, country, device_summary,
                referrer_source, created_at
         FROM telemetry_events
         WHERE ${evConds.join(' OR ')}
         ORDER BY client_ts ASC, client_seq ASC
         LIMIT 250`
      )
      .bind(...evParams)
      .all<TelemetryEventRow>()
      .catch(() => ({ results: [] as TelemetryEventRow[] }));
    events = evRes.results ?? [];
  }

  const leadConds: string[] = [];
  const leadParams: unknown[] = [];
  if (email) {
    leadConds.push('lower(email) = ?');
    leadParams.push(email);
  }
  if (anonId) {
    leadConds.push('anonymous_session_id = ?');
    leadParams.push(anonId);
  }
  const leadsRes =
    leadConds.length > 0
      ? await db
          .prepare(
            `SELECT id, email, anonymous_session_id, intake_json, risk_flag, appointment_window, created_at
             FROM email_leads
             WHERE ${leadConds.join(' OR ')}
             ORDER BY created_at DESC
             LIMIT 10`
          )
          .bind(...leadParams)
          .all<AdminLeadDbRow>()
      : { results: [] as AdminLeadDbRow[] };
  const leads = (leadsRes.results ?? []).map(mapLeadRow);
  if (!email && leads[0]?.email) email = leads[0].email.toLowerCase();

  const user = email
    ? await db
        .prepare(
          `SELECT u.id, u.email, u.credits_remaining, u.tier, u.referral_code, u.referred_by,
                  u.created_at, u.updated_at,
                  (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS sessions_count,
                  (SELECT COUNT(*) FROM referrals r WHERE r.referrer_user_id = u.id) AS referrals_count
           FROM users u WHERE lower(u.email) = ? LIMIT 1`
        )
        .bind(email)
        .first<AdminUserRow>()
    : null;

  const paymentsRes = email
    ? await db
        .prepare(
          `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, created_at
           FROM payments WHERE lower(email) = ? ORDER BY created_at DESC LIMIT 20`
        )
        .bind(email)
        .all<AdminPaymentRow>()
    : { results: [] as AdminPaymentRow[] };
  const payments = (paymentsRes.results ?? []).map(mapPaymentRow);

  const hasPaid = payments.some((p) => ['paid', 'success', 'completed'].includes(p.status.toLowerCase()));
  const hasPendingPayment = payments.some((p) => p.status.toLowerCase() === 'pending');
  const hasCompletedPaid = sessions.some((s) => s.status === 'completed' && s.stage !== 'free_q1_q3');
  const furthestStage = hasPaid
    ? 'paid'
    : !isSyntheticProfile && profile?.furthest_stage
      ? profile.furthest_stage
      : sessions.length > 0
        ? sessions[0].stage !== 'free_q1_q3' && sessions[0].status !== 'pending_payment'
          ? 'paid'
          : sessions[0].status === 'pending_payment'
            ? 'contact'
            : 'interview'
        : leads.length > 0
          ? 'contact'
          : 'landing';
  const shortId = key.replace(/^(v_|sess:|lead:|pay:)/, '').slice(-4).toUpperCase();
  const displayName = email || `Visitor #${shortId}`;
  const country = profile?.country ?? events.find((e) => e.country)?.country ?? null;
  const deviceSummary = profile?.device_summary ?? events.find((e) => e.device_summary)?.device_summary ?? null;
  const referrerSource = profile?.referrer_source ?? events.find((e) => e.referrer_source)?.referrer_source ?? null;

  const journey = buildStoryJourney(
    events,
    furthestStage,
    displayName,
    country,
    deviceSummary,
    referrerSource,
    hasPaid,
    hasCompletedPaid,
  );

  return c.json({
    person: {
      key,
      shortRef: `#${shortId}`,
      displayName,
      email,
      tag: profile?.tag ?? 'none',
      adminNote: profile?.admin_note ?? null,
      country,
      deviceSummary,
      referrerSource,
      furthestStage,
      furthestRank: getStageRank(furthestStage),
      hasPaid,
      hasPendingPayment,
      status: getPlainStatusForStage(
        furthestStage,
        hasPaid,
        hasPendingPayment,
        hasCompletedPaid,
        leads.length > 0 || Boolean(email),
      ),
    },
    user,
    sessions,
    payments,
    leads,
    events,
    ...journey,
  });
});

async function handleUpdatePersonMeta(c: Context<{ Bindings: RuntimeEnv }>) {
  const key = decodeURIComponent(c.req.param('key') ?? '').trim();
  if (!key) return c.json({ error: 'Person key is required.' }, 400);

  let body: { tag?: unknown; adminNote?: unknown };
  try {
    body = (await c.req.json()) as { tag?: unknown; adminNote?: unknown };
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (body.tag === undefined && body.adminNote === undefined) {
    return c.json({ error: 'Provide tag or adminNote to update.' }, 400);
  }

  let tag: AdminTag | undefined;
  if (body.tag !== undefined) {
    if (typeof body.tag !== 'string' || !ALLOWED_TAGS.has(body.tag as AdminTag)) {
      return c.json({ error: 'Invalid tag.' }, 400);
    }
    tag = body.tag as AdminTag;
  }

  if (body.adminNote !== undefined && body.adminNote !== null && typeof body.adminNote !== 'string') {
    return c.json({ error: 'adminNote must be a string or null.' }, 400);
  }

  const trimmedNote =
    body.adminNote === null
      ? null
      : typeof body.adminNote === 'string'
        ? body.adminNote.trim().slice(0, 1000) || null
        : undefined;

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO visitor_profiles (
       visitor_id, tag, admin_note, event_count, furthest_stage, furthest_stage_rank, first_seen_at, updated_at
     ) VALUES (?, ?, ?, 0, 'landing', 0, ?, ?)
     ON CONFLICT(visitor_id) DO UPDATE SET
       tag = COALESCE(?, visitor_profiles.tag),
       admin_note = CASE WHEN ? = 1 THEN ? ELSE visitor_profiles.admin_note END,
       updated_at = ?`
  )
    .bind(
      key,
      tag ?? 'none',
      trimmedNote ?? null,
      now,
      now,
      tag ?? null,
      trimmedNote !== undefined ? 1 : 0,
      trimmedNote ?? null,
      now,
    )
    .run();

  const saved = await c.env.DB.prepare(
    `SELECT tag, admin_note FROM visitor_profiles WHERE visitor_id = ? LIMIT 1`
  )
    .bind(key)
    .first<{ tag: string; admin_note: string | null }>()
    .catch(() => null);

  return c.json({
    ok: true,
    key,
    tag: saved?.tag ?? tag ?? 'none',
    adminNote: saved ? saved.admin_note : (trimmedNote ?? null),
  });
}

adminRoutes.patch('/people/:key', handleUpdatePersonMeta);
adminRoutes.post('/people/:key/note', handleUpdatePersonMeta);

adminRoutes.delete('/people/:key', async (c) => {
  const key = decodeURIComponent(c.req.param('key') ?? '').trim();
  if (!key) return c.json({ error: 'Person key is required.' }, 400);
  const db = c.env.DB;

  if (key.startsWith('sess:')) {
    const sessId = key.slice(5);
    await db.batch([
      db.prepare(`DELETE FROM telemetry_events WHERE session_id = ?`).bind(sessId),
      db.prepare(`DELETE FROM sessions WHERE id = ?`).bind(sessId),
      db.prepare(`DELETE FROM visitor_profiles WHERE visitor_id = ?`).bind(key),
    ]);
    return c.json({ ok: true, deleted: key });
  }

  if (key.startsWith('lead:')) {
    await db.batch([
      db.prepare(`DELETE FROM email_leads WHERE id = ?`).bind(key.slice(5)),
      db.prepare(`DELETE FROM visitor_profiles WHERE visitor_id = ?`).bind(key),
    ]);
    return c.json({ ok: true, deleted: key });
  }

  if (key.startsWith('pay:')) {
    const email = key.slice(4).toLowerCase();
    await db.batch([
      db.prepare(`DELETE FROM payments WHERE lower(email) = ?`).bind(email),
      db.prepare(`DELETE FROM email_leads WHERE lower(email) = ?`).bind(email),
      db.prepare(`DELETE FROM referrals WHERE lower(referred_email) = ?`).bind(email),
      db.prepare(`DELETE FROM visitor_profiles WHERE visitor_id = ?`).bind(key),
    ]);
    return c.json({ ok: true, deleted: key });
  }

  const vp = await db
    .prepare(`SELECT visitor_id, anonymous_session_id, email FROM visitor_profiles WHERE visitor_id = ? LIMIT 1`)
    .bind(key)
    .first<{ visitor_id: string; anonymous_session_id: string | null; email: string | null }>()
    .catch(() => null);

  const stmts: D1PreparedStatement[] = [
    db.prepare(`DELETE FROM telemetry_events WHERE visitor_id = ?`).bind(key),
    db.prepare(`DELETE FROM visitor_profiles WHERE visitor_id = ?`).bind(key),
  ];

  if (vp?.anonymous_session_id) {
    stmts.push(
      db
        .prepare(
          `DELETE FROM telemetry_events WHERE session_id IN (SELECT id FROM sessions WHERE anonymous_session_id = ?)`
        )
        .bind(vp.anonymous_session_id),
      db.prepare(`DELETE FROM telemetry_events WHERE anonymous_session_id = ?`).bind(vp.anonymous_session_id),
      db.prepare(`DELETE FROM sessions WHERE anonymous_session_id = ?`).bind(vp.anonymous_session_id),
      db.prepare(`DELETE FROM email_leads WHERE anonymous_session_id = ?`).bind(vp.anonymous_session_id),
    );
  }
  if (vp?.email) {
    const em = vp.email.toLowerCase();
    stmts.push(
      db
        .prepare(
          `DELETE FROM telemetry_events WHERE session_id IN (
             SELECT s.id FROM sessions s JOIN users u ON u.id = s.user_id WHERE lower(u.email) = ?
           )`
        )
        .bind(em),
      db
        .prepare(
          `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE lower(email) = ?)`
        )
        .bind(em),
      db.prepare(`DELETE FROM email_leads WHERE lower(email) = ?`).bind(em),
      db.prepare(`DELETE FROM payments WHERE lower(email) = ?`).bind(em),
      db.prepare(`DELETE FROM referrals WHERE lower(referred_email) = ?`).bind(em),
      db.prepare(`DELETE FROM users WHERE lower(email) = ?`).bind(em),
    );
  }

  await db.batch(stmts);
  return c.json({ ok: true, deleted: key });
});

// Danger Zone: Wipe all test/user data while STRICTLY preserving app_settings, secrets & assets.
adminRoutes.post('/reset-test-data', async (c) => {
  let body: { confirmation?: unknown };
  try {
    body = (await c.req.json()) as { confirmation?: unknown };
  } catch {
    return c.json({ error: 'Invalid JSON body.' }, 400);
  }

  if (body.confirmation !== 'DELETE') {
    return c.json({ error: 'Type DELETE to confirm wiping all user data.' }, 400);
  }

  const db = c.env.DB;
  await db.batch([
    db.prepare(`DELETE FROM telemetry_events`),
    db.prepare(`DELETE FROM visitor_profiles`),
    db.prepare(`DELETE FROM email_leads`),
    db.prepare(`DELETE FROM referrals`),
    db.prepare(`DELETE FROM payments`),
    db.prepare(`DELETE FROM sessions`),
    db.prepare(`DELETE FROM users`),
  ]);

  return c.json({
    ok: true,
    preserved: ['app_settings', 'ADMIN_PASSWORD', 'static_assets'],
    wipedAt: new Date().toISOString(),
  });
});

adminRoutes.get('/export/:type', async (c) => {
  const rawType = c.req.param('type').trim().toLowerCase() as ExportType;
  if (!ALLOWED_EXPORT_TYPES.has(rawType)) {
    return c.json({ error: 'Invalid export type.' }, 400);
  }

  let csv = '';

  if (rawType === 'users') {
    const res = await c.env.DB.prepare(
      `SELECT
         u.id, u.email, u.credits_remaining, u.tier, u.referral_code, u.referred_by,
         (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS sessions_count,
         (SELECT COUNT(*) FROM referrals r WHERE r.referrer_user_id = u.id) AS referrals_count,
         u.created_at, u.updated_at
       FROM users u
       ORDER BY u.created_at DESC
       LIMIT ?`
    )
      .bind(CSV_EXPORT_LIMIT)
      .all<AdminUserRow>();

    csv = toCsv(
      [
        'id',
        'email',
        'credits_remaining',
        'tier',
        'referral_code',
        'referred_by',
        'sessions_count',
        'referrals_count',
        'created_at',
        'updated_at',
      ],
      (res.results ?? []).map((u) => [
        u.id,
        u.email,
        u.credits_remaining,
        u.tier,
        u.referral_code,
        u.referred_by,
        u.sessions_count,
        u.referrals_count,
        u.created_at,
        u.updated_at,
      ])
    );
  } else if (rawType === 'payments') {
    const res = await c.env.DB.prepare(
      `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, created_at
       FROM payments
       ORDER BY created_at DESC
       LIMIT ?`
    )
      .bind(CSV_EXPORT_LIMIT)
      .all<AdminPaymentRow>();

    csv = toCsv(
      [
        'id',
        'reference',
        'provider',
        'email',
        'user_id',
        'session_id',
        'plan',
        'amount_minor',
        'amount_major',
        'currency',
        'credits_granted',
        'status',
        'created_at',
      ],
      (res.results ?? []).map((p) => [
        p.id,
        p.reference,
        p.provider,
        p.email,
        p.user_id,
        p.session_id,
        p.plan,
        p.amount,
        minorToMajor(p.amount),
        p.currency,
        p.credits_granted,
        p.status,
        p.created_at,
      ])
    );
  } else if (rawType === 'leads') {
    const res = await c.env.DB.prepare(
      `SELECT id, email, anonymous_session_id, risk_flag, appointment_window, intake_json, created_at
       FROM email_leads
       ORDER BY created_at DESC
       LIMIT ?`
    )
      .bind(CSV_EXPORT_LIMIT)
      .all<AdminLeadDbRow>();

    csv = toCsv(
      ['id', 'email', 'anonymous_session_id', 'risk_flag', 'appointment_window', 'intake_json', 'created_at'],
      (res.results ?? []).map((l) => [
        l.id,
        l.email,
        l.anonymous_session_id,
        l.risk_flag,
        l.appointment_window,
        l.intake_json,
        l.created_at,
      ])
    );
  } else if (rawType === 'referrals') {
    const res = await c.env.DB.prepare(
      `SELECT
         r.id, r.referrer_user_id, u.email AS referrer_email, u.referral_code AS referrer_code,
         r.referred_email, r.payment_id, r.commission_amount, r.currency, r.status, r.created_at
       FROM referrals r
       LEFT JOIN users u ON u.id = r.referrer_user_id
       ORDER BY r.created_at DESC
       LIMIT ?`
    )
      .bind(CSV_EXPORT_LIMIT)
      .all<AdminReferralRow>();

    csv = toCsv(
      [
        'id',
        'referrer_user_id',
        'referrer_email',
        'referrer_code',
        'referred_email',
        'payment_id',
        'commission_amount_minor',
        'commission_amount_major',
        'currency',
        'status',
        'created_at',
      ],
      (res.results ?? []).map((r) => [
        r.id,
        r.referrer_user_id,
        r.referrer_email,
        r.referrer_code,
        r.referred_email,
        r.payment_id,
        r.commission_amount,
        minorToMajor(r.commission_amount),
        r.currency,
        r.status,
        r.created_at,
      ])
    );
  } else if (rawType === 'telemetry') {
    const res = await c.env.DB.prepare(
      `SELECT event_id, visitor_id, session_id, anonymous_session_id, event_name,
              screen, client_seq, client_ts, country, device_summary, referrer_source,
              meta_json, created_at
       FROM telemetry_events
       ORDER BY client_ts DESC
       LIMIT ?`
    )
      .bind(CSV_EXPORT_LIMIT)
      .all<TelemetryEventRow>();

    csv = toCsv(
      [
        'event_id',
        'visitor_id',
        'session_id',
        'anonymous_session_id',
        'event_name',
        'screen',
        'client_seq',
        'client_ts',
        'country',
        'device_summary',
        'referrer_source',
        'meta_json',
        'created_at',
      ],
      (res.results ?? []).map((e) => [
        e.event_id,
        e.visitor_id,
        e.session_id,
        e.anonymous_session_id,
        e.event_name,
        e.screen,
        e.client_seq,
        e.client_ts,
        e.country,
        e.device_summary,
        e.referrer_source,
        e.meta_json,
        e.created_at,
      ])
    );
  } else {
    const res = await c.env.DB.prepare(
      `SELECT
         s.id, s.anonymous_session_id, s.user_id, u.email AS user_email,
         s.risk_flag, s.officer_mode, s.input_mode, s.stage, s.status,
         s.current_turn, s.readiness_score, s.created_at, s.updated_at
       FROM sessions s
       LEFT JOIN users u ON u.id = s.user_id
       ORDER BY s.updated_at DESC
       LIMIT ?`
    )
      .bind(CSV_EXPORT_LIMIT)
      .all<AdminSessionDbRow>();

    csv = toCsv(
      [
        'id',
        'anonymous_session_id',
        'user_id',
        'user_email',
        'risk_flag',
        'officer_mode',
        'input_mode',
        'stage',
        'status',
        'current_turn',
        'readiness_score',
        'created_at',
        'updated_at',
      ],
      (res.results ?? []).map((s) => [
        s.id,
        s.anonymous_session_id,
        s.user_id,
        s.user_email,
        s.risk_flag,
        s.officer_mode,
        s.input_mode,
        s.stage,
        s.status,
        s.current_turn,
        s.readiness_score,
        s.created_at,
        s.updated_at,
      ])
    );
  }

  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="visatrial-${rawType}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});
