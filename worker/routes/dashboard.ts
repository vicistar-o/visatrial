import { Hono } from 'hono';
import { generateToken } from '../lib/crypto';
import type { IntakePayload, OfficerMode, InputMode, RuntimeEnv, TurnRecord, VerdictReport } from '../lib/prompts';
import { sendResendEmail } from './leads';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface UserRow {
  id: string;
  email: string;
  credits_remaining: number;
  tier: string;
  referral_code: string;
  created_at: string;
}

interface SessionRow {
  id: string;
  officer_mode: string;
  input_mode: string;
  stage: string;
  status: string;
  current_turn: number;
  readiness_score: number | null;
  risk_flag: string | null;
  verdict_json: string | null;
  turns_json: string;
  intake_json: string;
  created_at: string;
  updated_at: string;
}

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const dashboardRoutes = new Hono<{ Bindings: RuntimeEnv }>();

dashboardRoutes.get('/', async (c) => {
  const email = (c.req.query('email') || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return c.json({ error: 'Valid email query parameter is required.' }, 400);
  }

  const user = await c.env.DB.prepare(
    `SELECT id, email, credits_remaining, tier, referral_code, created_at
     FROM users WHERE lower(email) = ?`
  )
    .bind(email)
    .first<UserRow>();

  if (!user) {
    return c.json({ error: 'No account found for this email.' }, 404);
  }

  const refTotals = await c.env.DB.prepare(
    `SELECT COUNT(*) AS count, COALESCE(SUM(commission_amount), 0) AS total_minor, MAX(currency) AS currency
     FROM referrals WHERE referrer_user_id = ?`
  )
    .bind(user.id)
    .first<{ count: number; total_minor: number; currency: string | null }>();

  const sessionRows = await c.env.DB.prepare(
    `SELECT id, officer_mode, input_mode, stage, status, current_turn, readiness_score, risk_flag, verdict_json, turns_json, intake_json, created_at, updated_at
     FROM sessions
     WHERE user_id = ?
     ORDER BY updated_at DESC
     LIMIT 30`
  )
    .bind(user.id)
    .all<SessionRow>();

  const sessions = (sessionRows.results ?? []).map((row) => ({
    id: row.id,
    officer_mode: (row.officer_mode as OfficerMode) || 'standard',
    input_mode: (row.input_mode as InputMode) || 'voice',
    stage: row.stage,
    status: row.status,
    current_turn: row.current_turn,
    readiness_score: row.readiness_score,
    risk_flag: row.risk_flag,
    verdict: safeParseJson<VerdictReport | null>(row.verdict_json, null),
    turns: safeParseJson<TurnRecord[]>(row.turns_json, []),
    intake: safeParseJson<IntakePayload>(row.intake_json, {
      visaType: 'b1b2',
      priorRefusal: false,
      sponsor: 'myself',
      maritalStatus: 'single_under_30',
      workStatus: 'employed_under_2y',
      travelHistory: 'never',
      appointmentWindow: 'this_month',
      moneyStakes: '185',
      biggestWorry: 'freezing',
    }),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));

  return c.json({
    user,
    referralStats: {
      count: Number(refTotals?.count ?? 0),
      totalCommission: Math.round(Number(refTotals?.total_minor ?? 0)) / 100,
      currency: refTotals?.currency || 'USD',
    },
    sessions,
  });
});

dashboardRoutes.post('/magic-link', async (c) => {
  let body: { email?: string };
  try {
    body = (await c.req.json()) as { email?: string };
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) {
    return c.json({ error: 'Please enter a valid email address.' }, 400);
  }

  const user = await c.env.DB.prepare(`SELECT id, email FROM users WHERE lower(email) = ?`)
    .bind(email)
    .first<{ id: string; email: string }>();

  if (!user) {
    return c.json({ error: 'No account found for this email.' }, 404);
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE users SET magic_token = ?, magic_token_expires_at = ?, updated_at = ? WHERE id = ?`
  )
    .bind(token, expiresAt, now, user.id)
    .run();

  if (c.env.RESEND_API_KEY) {
    const appUrl = (c.env.APP_URL || new URL(c.req.url).origin || 'https://visatrial.com').replace(/\/+$/, '');
    const link = `${appUrl}/?email=${encodeURIComponent(user.email)}&token=${encodeURIComponent(token)}`;
    c.executionCtx.waitUntil(
      sendResendEmail(
        c.env.RESEND_API_KEY,
        user.email,
        'Your VisaTrial sign-in link',
        `Tap to sign in to VisaTrial:\n${link}\n\nThis link expires in 7 days.`
      )
    );
    return c.json({ ok: true });
  }

  return c.json({ ok: true, token });
});

dashboardRoutes.get('/verify-magic', async (c) => {
  const email = (c.req.query('email') || '').trim().toLowerCase();
  const token = (c.req.query('token') || '').trim();
  if (!EMAIL_RE.test(email) || !token) {
    return c.json({ verified: false, error: 'Invalid sign-in link.' }, 400);
  }

  const user = await c.env.DB.prepare(
    `SELECT id, email, magic_token, magic_token_expires_at
     FROM users WHERE lower(email) = ?`
  )
    .bind(email)
    .first<{
      id: string;
      email: string;
      magic_token: string | null;
      magic_token_expires_at: string | null;
    }>();

  if (
    !user ||
    !user.magic_token ||
    user.magic_token !== token ||
    !user.magic_token_expires_at ||
    new Date(user.magic_token_expires_at).getTime() < Date.now()
  ) {
    return c.json({ verified: false, error: 'This sign-in link has expired.' }, 401);
  }

  return c.json({ verified: true, email: user.email });
});
