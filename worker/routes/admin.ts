import { Hono, type Context } from 'hono';
import { timingSafeEqual } from '../lib/crypto';
import type { RuntimeEnv } from '../lib/prompts';

type AiModelTier = 'free' | 'paid';
type ExportType = 'users' | 'payments' | 'leads' | 'referrals' | 'sessions';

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
           SUM(CASE WHEN stage != 'free_q1_q3' THEN 1 ELSE 0 END) AS paid_sessions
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
  ]);

  const totalUsers = Number(userStats?.total_users ?? 0);
  const paidUsers = Number(userStats?.paid_users ?? 0);
  const conversionRatePct =
    totalUsers > 0 ? Number(((paidUsers / totalUsers) * 100).toFixed(1)) : 0;

  const paymentMode =
    c.env.KORAPAY_SECRET_KEY || c.env.PAYSTACK_SECRET_KEY
      ? 'live'
      : c.env.PAYMENT_MODE === 'live'
        ? 'live'
        : 'sandbox';

  return c.json({
    stats: {
      totalUsers,
      paidUsers,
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
    health: {
      hasDeepgram: Boolean(c.env.DEEPGRAM_API_KEY),
      hasOpenRouter: Boolean(c.env.OPENROUTER_API_KEY),
      hasKorapay: Boolean(c.env.KORAPAY_SECRET_KEY),
      hasAI: Boolean(c.env.AI),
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
