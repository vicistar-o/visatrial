import { Hono } from 'hono';
import {
  generateId,
  generateReferralCode,
  hmacSha256Hex,
  hmacSha512Hex,
  timingSafeEqual,
} from '../lib/crypto';
import {
  buildPaystackInitAttempts,
  isPaystackChannelError,
  isPaystackCurrencyError,
  isPaystackDuplicateRefError,
  normalizeCountryCode,
  resolveActiveGateway,
  type ChannelMode,
  type PaystackChannel,
} from '../lib/paystackChannels';
import type { IntakePayload, RuntimeEnv } from '../lib/prompts';

type PlanType = 'step1_continue' | 'step2_full_training';
type CurrencyCode = 'USD' | 'NGN';

interface UserRow {
  id: string;
  email: string;
  credits_remaining: number;
  tier: string;
  referral_code: string;
  referred_by: string | null;
  created_at: string;
  updated_at: string;
}

interface PaymentRow {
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
}

interface PaymentInitBody {
  email?: string;
  plan?: PlanType;
  currency?: CurrencyCode;
  channelMode?: ChannelMode;
  anonymousSessionId?: string;
  intake?: IntakePayload;
  refCode?: string;
  sessionId?: string;
  riskFlag?: string;
}

interface PaystackInitResponse {
  status?: boolean;
  message?: string;
  code?: string;
  data?: {
    authorization_url?: string;
    access_code?: string;
    reference?: string;
  };
}

interface PaystackVerifyResponse {
  status?: boolean;
  message?: string;
  data?: {
    status?: string;
    reference?: string;
    amount?: number;
    currency?: string;
  };
}

interface PaystackWebhookPayload {
  event?: string;
  data?: {
    reference?: string;
    status?: string;
    amount?: number;
    currency?: string;
  };
}

interface KorapayInitResponse {
  status?: boolean;
  message?: string;
  data?: {
    reference?: string;
    checkout_url?: string;
  };
}

interface KorapayVerifyResponse {
  status?: boolean;
  message?: string;
  data?: {
    reference?: string;
    status?: string;
    amount?: number | string;
    amount_paid?: number | string;
    currency?: string;
  };
}

function parseMajorAmount(value: number | string | undefined): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

interface KorapayWebhookPayload {
  event?: string;
  data?: {
    reference?: string;
    status?: string;
    amount?: number;
    currency?: string;
    [key: string]: unknown;
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PLAN_PRICING: Record<PlanType, Record<CurrencyCode, { major: number; minor: number }>> = {
  step1_continue: {
    USD: { major: 4.99, minor: 499 },
    NGN: { major: 4900, minor: 490000 },
  },
  step2_full_training: {
    USD: { major: 14.99, minor: 1499 },
    NGN: { major: 14900, minor: 1490000 },
  },
};

const DEFAULT_INTAKE: IntakePayload = {
  visaType: 'b1b2',
  priorRefusal: false,
  sponsor: 'myself',
  maritalStatus: 'single_under_30',
  workStatus: 'employed_under_2y',
  travelHistory: 'never',
  appointmentWindow: 'this_month',
  moneyStakes: '185',
  biggestWorry: 'freezing',
};

async function findOrCreateUser(
  db: D1Database,
  email: string,
  refCode?: string
): Promise<UserRow> {
  const existing = await db
    .prepare(
      `SELECT id, email, credits_remaining, tier, referral_code, referred_by, created_at, updated_at
       FROM users WHERE lower(email) = ?`
    )
    .bind(email)
    .first<UserRow>();

  if (existing) {
    // Attach referrer once if missing and a valid external referral code was supplied
    if (!existing.referred_by && refCode && refCode.trim().length > 0) {
      const normalizedRef = refCode.trim().toUpperCase();
      if (normalizedRef !== existing.referral_code) {
        const referrer = await db
          .prepare(`SELECT id FROM users WHERE referral_code = ?`)
          .bind(normalizedRef)
          .first<{ id: string }>();

        if (referrer && referrer.id !== existing.id) {
          const now = new Date().toISOString();
          await db
            .prepare(`UPDATE users SET referred_by = ?, updated_at = ? WHERE id = ? AND referred_by IS NULL`)
            .bind(referrer.id, now, existing.id)
            .run();
          existing.referred_by = referrer.id;
        }
      }
    }
    return existing;
  }

  let referredBy: string | null = null;
  if (refCode && refCode.trim().length > 0) {
    const referrer = await db
      .prepare(`SELECT id FROM users WHERE referral_code = ?`)
      .bind(refCode.trim().toUpperCase())
      .first<{ id: string }>();
    if (referrer) {
      referredBy = referrer.id;
    }
  }

  const now = new Date().toISOString();
  const userId = generateId('usr');
  const referralCode = generateReferralCode();

  await db
    .prepare(
      `INSERT OR IGNORE INTO users
       (id, email, credits_remaining, tier, referral_code, referred_by, created_at, updated_at)
       VALUES (?, ?, 0, 'free', ?, ?, ?, ?)`
    )
    .bind(userId, email, referralCode, referredBy, now, now)
    .run();

  const created = await db
    .prepare(
      `SELECT id, email, credits_remaining, tier, referral_code, referred_by, created_at, updated_at
       FROM users WHERE lower(email) = ?`
    )
    .bind(email)
    .first<UserRow>();

  if (!created) {
    throw new Error('Failed to create or retrieve user account');
  }

  return created;
}

export async function grantPaymentIdempotently(
  db: D1Database,
  paymentRef: string,
  rawPayload: unknown
): Promise<{
  granted: boolean;
  payment: PaymentRow;
  user: UserRow;
  sessionId: string;
} | null> {
  const payment = await db
    .prepare(
      `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, raw_payload, created_at
       FROM payments WHERE reference = ?`
    )
    .bind(paymentRef)
    .first<PaymentRow>();

  if (!payment) return null;

  const user = await findOrCreateUser(db, payment.email.toLowerCase());
  const sessionId = payment.session_id || '';

  if (payment.status === 'paid') {
    return { granted: false, payment, user, sessionId };
  }

  const now = new Date().toISOString();
  const creditsToGrant = payment.plan === 'step2_full_training' ? 8 : 0;
  const serializedPayload = rawPayload ? JSON.stringify(rawPayload).slice(0, 8000) : payment.raw_payload;

  // Atomic conditional status transition guarantees single execution under concurrent webhook + verify calls.
  const markResult = await db
    .prepare(
      `UPDATE payments
       SET status = 'paid', user_id = ?, credits_granted = ?, raw_payload = ?
       WHERE reference = ? AND status != 'paid'`
    )
    .bind(user.id, creditsToGrant, serializedPayload, paymentRef)
    .run();

  if (markResult.meta.changes === 0) {
    const freshPayment = await db
      .prepare(
        `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, raw_payload, created_at
         FROM payments WHERE reference = ?`
      )
      .bind(paymentRef)
      .first<PaymentRow>();
    const freshUser = await findOrCreateUser(db, payment.email.toLowerCase());
    return {
      granted: false,
      payment: freshPayment ?? payment,
      user: freshUser,
      sessionId,
    };
  }

  const batch: D1PreparedStatement[] = [];

  if (payment.plan === 'step2_full_training') {
    batch.push(
      db
        .prepare(
          `UPDATE users
           SET credits_remaining = credits_remaining + 8, tier = 'full_training', updated_at = ?
           WHERE id = ?`
        )
        .bind(now, user.id)
    );
  } else {
    batch.push(
      db
        .prepare(
          `UPDATE users
           SET tier = CASE WHEN tier = 'free' THEN 'step1' ELSE tier END, updated_at = ?
           WHERE id = ?`
        )
        .bind(now, user.id)
    );

    if (sessionId) {
      batch.push(
        db
          .prepare(
            `UPDATE sessions
             SET user_id = ?, stage = 'paid_q4_q6', updated_at = ?
             WHERE id = ?`
          )
          .bind(user.id, now, sessionId)
      );
    }
  }

  if (user.referred_by) {
    const commissionMinor = Math.round(payment.amount * 0.25);
    if (commissionMinor > 0) {
      batch.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO referrals
             (id, referrer_user_id, referred_email, payment_id, commission_amount, currency, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
          )
          .bind(
            generateId('ref'),
            user.referred_by,
            user.email,
            payment.id,
            commissionMinor,
            payment.currency,
            now
          )
      );
    }
  }

  if (batch.length > 0) {
    await db.batch(batch);
  }

  const updatedPayment = await db
    .prepare(
      `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, raw_payload, created_at
       FROM payments WHERE reference = ?`
    )
    .bind(paymentRef)
    .first<PaymentRow>();
  const updatedUser = await findOrCreateUser(db, user.email.toLowerCase());

  return {
    granted: true,
    payment: updatedPayment ?? { ...payment, status: 'paid', credits_granted: creditsToGrant },
    user: updatedUser,
    sessionId,
  };
}

export const paymentRoutes = new Hono<{ Bindings: RuntimeEnv }>();

paymentRoutes.post('/init', async (c) => {
  let body: PaymentInitBody;
  try {
    body = (await c.req.json()) as PaymentInitBody;
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) {
    return c.json({ error: 'Please enter a valid email address.' }, 400);
  }

  const plan: PlanType = body.plan === 'step2_full_training' ? 'step2_full_training' : 'step1_continue';
  const currency: CurrencyCode = body.currency === 'NGN' ? 'NGN' : 'USD';
  const channelMode: ChannelMode = body.channelMode === 'all' ? 'all' : 'native';
  const cfCountry = (c.req.raw as Request & { cf?: { country?: string } }).cf?.country;
  const headerCountry = c.req.header('CF-IPCountry');
  const visitorCountry = normalizeCountryCode(cfCountry || headerCountry || body.intake?.country);
  const price = PLAN_PRICING[plan][currency];
  const anonymousSessionId =
    typeof body.anonymousSessionId === 'string' && body.anonymousSessionId.trim()
      ? body.anonymousSessionId.trim().slice(0, 128)
      : generateId('anon');

  const user = await findOrCreateUser(c.env.DB, email, body.refCode);
  const now = new Date().toISOString();

  let sessionId = typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : '';
  const intakeJson = JSON.stringify(body.intake ?? DEFAULT_INTAKE);
  const riskFlag = typeof body.riskFlag === 'string' ? body.riskFlag.slice(0, 128) : null;

  if (sessionId) {
    const existingSession = await c.env.DB.prepare(`SELECT id FROM sessions WHERE id = ?`)
      .bind(sessionId)
      .first<{ id: string }>();

    if (!existingSession) {
      sessionId = '';
    } else {
      await c.env.DB.prepare(
        `UPDATE sessions SET user_id = COALESCE(user_id, ?), intake_json = ?, updated_at = ? WHERE id = ?`
      )
        .bind(user.id, intakeJson, now, sessionId)
        .run();
    }
  }

  if (!sessionId) {
    sessionId = generateId('ses');
    const stage = plan === 'step2_full_training' ? 'full_training' : 'free_q1_q3';
    await c.env.DB.prepare(
      `INSERT INTO sessions
       (id, anonymous_session_id, user_id, intake_json, risk_flag, officer_mode, input_mode, stage, status, current_turn, turns_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'standard', 'voice', ?, 'pending_payment', 0, '[]', ?, ?)`
    )
      .bind(sessionId, anonymousSessionId, user.id, intakeJson, riskFlag, stage, now, now)
      .run();
  }

  const provider = resolveActiveGateway(c.env);
  const makeReference = () =>
    `vt_${plan === 'step1_continue' ? 's1' : 's2'}_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
  let reference = makeReference();

  let effectiveCurrency: CurrencyCode = currency;
  let effectivePrice = price;
  let checkoutUrl: string | null = null;
  let accessCode: string | null = null;
  let usedChannels: PaystackChannel[] | null = null;

  if (provider === 'paystack' && c.env.PAYSTACK_SECRET_KEY) {
    const requestOrigin = new URL(c.req.url).origin;
    const attempts = buildPaystackInitAttempts({
      country: visitorCountry,
      requestedCurrency: currency,
      channelMode,
      env: c.env,
    });

    const skippedCurrencies = new Set<string>();
    let lastErrorMessage = 'Unable to initialize Paystack checkout right now. Please try again.';
    let initialized = false;

    for (const attempt of attempts) {
      if (skippedCurrencies.has(attempt.currency)) {
        continue;
      }

      // Current plan pricing supports USD and NGN. If a future merchant enables KES/GHS/ZAR/XOF/EGP,
      // skip gracefully into the USD -> NGN fallback until local price tables are added.
      if (attempt.currency !== 'USD' && attempt.currency !== 'NGN') {
        skippedCurrencies.add(attempt.currency);
        continue;
      }

      const attemptCurrency: CurrencyCode = attempt.currency;
      const attemptPrice = PLAN_PRICING[plan][attemptCurrency];
      let attemptRef = reference;

      for (let dupRetry = 0; dupRetry < 2; dupRetry++) {
        const callbackUrl = `${requestOrigin}/?payment_ref=${encodeURIComponent(attemptRef)}&plan=${encodeURIComponent(plan)}`;
        const payload: Record<string, unknown> = {
          email,
          amount: attemptPrice.minor,
          currency: attemptCurrency,
          reference: attemptRef,
          callback_url: callbackUrl,
          metadata: {
            sessionId,
            plan,
            email,
            country: visitorCountry,
            channelMode,
            requestedCurrency: currency,
            routeReason: attempt.reason,
          },
        };
        if (attempt.channels && attempt.channels.length > 0) {
          payload.channels = attempt.channels;
        }

        let res: Response;
        try {
          res = await fetch('https://api.paystack.co/transaction/initialize', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${c.env.PAYSTACK_SECRET_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(12000),
          });
        } catch (err) {
          lastErrorMessage =
            err instanceof Error ? err.message : 'Network error connecting to Paystack.';
          console.error(
            JSON.stringify({
              event: 'paystack_init_network_error',
              reason: attempt.reason,
              message: lastErrorMessage,
            }),
          );
          return c.json({ error: 'Unable to reach Paystack right now. Please try again.' }, 502);
        }

        const resBody = (await res.json().catch(() => ({}))) as PaystackInitResponse;

        if (
          res.ok &&
          resBody.status &&
          resBody.data?.access_code &&
          resBody.data?.authorization_url
        ) {
          reference = resBody.data.reference || attemptRef;
          accessCode = resBody.data.access_code;
          checkoutUrl = resBody.data.authorization_url;
          effectiveCurrency = attemptCurrency;
          effectivePrice = attemptPrice;
          usedChannels = attempt.channels ?? null;
          initialized = true;
          break;
        }

        const errMessage = resBody.message || `Paystack returned status ${res.status}`;
        lastErrorMessage = errMessage;

        if (dupRetry === 0 && isPaystackDuplicateRefError(res.status, errMessage)) {
          attemptRef = makeReference();
          reference = attemptRef;
          continue;
        }

        if (isPaystackCurrencyError(res.status, errMessage, resBody.code)) {
          skippedCurrencies.add(attemptCurrency);
          console.warn(
            JSON.stringify({
              event: 'paystack_currency_fallback',
              failedCurrency: attemptCurrency,
              reason: attempt.reason,
              status: res.status,
              code: resBody.code,
              message: errMessage,
              country: visitorCountry,
              plan,
            }),
          );
          break;
        }

        if (isPaystackChannelError(res.status, errMessage, resBody.code)) {
          console.warn(
            JSON.stringify({
              event: 'paystack_channel_fallback',
              currency: attemptCurrency,
              channels: attempt.channels ?? 'default',
              reason: attempt.reason,
              status: res.status,
              code: resBody.code,
              message: errMessage,
              country: visitorCountry,
              plan,
            }),
          );
          break;
        }

        console.error(
          JSON.stringify({
            event: 'paystack_init_failed',
            status: res.status,
            message: errMessage,
            currency: attemptCurrency,
            channels: attempt.channels ?? 'default',
            reason: attempt.reason,
            plan,
          }),
        );
        return c.json({ error: errMessage }, 502);
      }

      if (initialized) {
        break;
      }
    }

    if (!initialized) {
      console.error(
        JSON.stringify({
          event: 'paystack_init_all_attempts_failed',
          country: visitorCountry,
          requestedCurrency: currency,
          channelMode,
          lastErrorMessage,
          plan,
        }),
      );
      return c.json({ error: lastErrorMessage }, 502);
    }
  } else if (provider === 'korapay' && c.env.KORAPAY_SECRET_KEY) {
    const requestOrigin = new URL(c.req.url).origin;
    const redirectUrl = `${requestOrigin}/?payment_ref=${encodeURIComponent(reference)}&plan=${encodeURIComponent(plan)}`;
    const notificationUrl = `${requestOrigin}/api/payments/webhooks/korapay`;
    const customerName = email.split('@')[0]?.replace(/[._-]+/g, ' ').trim() || 'Applicant';

    const initKorapayCharge = async (chargeCurrency: CurrencyCode) => {
      const chargePrice = PLAN_PRICING[plan][chargeCurrency];
      const res = await fetch('https://api.korapay.com/merchant/api/v1/charges/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${c.env.KORAPAY_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: chargePrice.major,
          currency: chargeCurrency,
          reference,
          redirect_url: redirectUrl,
          notification_url: notificationUrl,
          narration:
            plan === 'step2_full_training'
              ? 'VisaTrial Full Embassy Training (8 Trials)'
              : 'VisaTrial Embassy Interview Follow-Up & Debrief',
          customer: {
            name: customerName,
            email,
          },
          metadata: {
            sessionId,
            plan,
            email,
          },
        }),
        signal: AbortSignal.timeout(12000),
      });
      const resBody = (await res.json().catch(() => ({}))) as KorapayInitResponse;
      return { res, body: resBody, chargePrice };
    };

    let attempt = await initKorapayCharge(effectiveCurrency);

    if (
      effectiveCurrency === 'USD' &&
      (!attempt.res.ok || !attempt.body.status || !attempt.body.data?.checkout_url)
    ) {
      console.warn(
        JSON.stringify({
          event: 'korapay_usd_fallback_to_ngn',
          status: attempt.res.status,
          message: attempt.body.message ?? 'USD channel unavailable',
          plan,
        })
      );
      effectiveCurrency = 'NGN';
      effectivePrice = PLAN_PRICING[plan].NGN;
      attempt = await initKorapayCharge('NGN');
    }

    if (!attempt.res.ok || !attempt.body.status || !attempt.body.data?.checkout_url) {
      console.error(
        JSON.stringify({
          event: 'korapay_init_failed',
          status: attempt.res.status,
          message: attempt.body.message ?? 'Missing checkout_url',
          currency: effectiveCurrency,
          plan,
        })
      );
      return c.json(
        {
          error:
            attempt.body.message ||
            'Unable to initialize Korapay checkout right now. Please try again.',
        },
        502
      );
    }
    checkoutUrl = attempt.body.data.checkout_url;
  }

  await c.env.DB.prepare(
    `INSERT INTO payments
     (id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?)`
  )
    .bind(
      generateId('pay'),
      reference,
      provider,
      email,
      user.id,
      sessionId,
      plan,
      effectivePrice.minor,
      effectiveCurrency,
      now
    )
    .run();

  return c.json({
    reference,
    provider,
    email,
    amount: effectivePrice.major,
    amountMinor: effectivePrice.minor,
    currency: effectiveCurrency,
    requestedCurrency: currency,
    currencyFallback: effectiveCurrency !== currency,
    plan,
    sessionId,
    accessCode,
    checkoutUrl,
    channels: usedChannels,
    channelMode,
    paystackPublicKey: provider === 'paystack' ? c.env.PAYSTACK_PUBLIC_KEY || null : null,
  });
});

paymentRoutes.post('/webhooks/korapay', async (c) => {
  const secretKey = c.env.KORAPAY_SECRET_KEY;
  if (!secretKey) {
    return c.json({ error: 'Korapay webhook secret is not configured' }, 503);
  }

  const signature = c.req.header('x-korapay-signature') || '';
  if (!signature) {
    return c.json({ error: 'Missing Korapay signature' }, 401);
  }

  const rawBody = await c.req.text();
  let payload: KorapayWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as KorapayWebhookPayload;
  } catch {
    return c.json({ error: 'Invalid JSON payload' }, 400);
  }

  if (!payload.data || typeof payload.data !== 'object') {
    return c.json({ error: 'Missing data object' }, 400);
  }

  const expectedSig = await hmacSha256Hex(secretKey, JSON.stringify(payload.data));
  if (!timingSafeEqual(expectedSig, signature.trim().toLowerCase())) {
    return c.json({ error: 'Invalid Korapay signature' }, 401);
  }

  if (
    payload.event === 'charge.success' &&
    payload.data.status === 'success' &&
    typeof payload.data.reference === 'string' &&
    payload.data.reference.trim().length > 0
  ) {
    await grantPaymentIdempotently(c.env.DB, payload.data.reference.trim(), payload);
  }

  return c.json({ received: true });
});

export type PaystackSignatureStatus = 'verified' | 'invalid' | 'restricted_key_fallback';

export async function verifyPaystackSignatureHeader(params: {
  rawBody: string;
  paystackSignature: string;
  legacySignature: string;
  webhookSecret?: string;
  secretKey?: string;
  nowSeconds?: number;
}): Promise<PaystackSignatureStatus> {
  const paystackSig = params.paystackSignature.trim();
  const legacySig = params.legacySignature.trim();
  const webhookSecret = (params.webhookSecret ?? '').trim();
  const secretKey = (params.secretKey ?? '').trim();
  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (!paystackSig && !legacySig) {
    return 'invalid';
  }

  // Path A: Modern `Paystack-Signature: t=<sec>,v1=<kid>:<hmac-sha512-hex>` with whsec_ signing secret
  if (paystackSig && webhookSecret) {
    const parts = paystackSig.split(',').map((part) => part.trim());
    let timestamp: number | null = null;
    const v1Signatures: string[] = [];

    for (const part of parts) {
      if (part.startsWith('t=')) {
        const parsed = Number.parseInt(part.slice(2), 10);
        if (Number.isFinite(parsed)) {
          timestamp = parsed;
        }
      } else if (part.startsWith('v1=')) {
        const rawValue = part.slice(3).trim();
        const colonIdx = rawValue.indexOf(':');
        const hexSig = (colonIdx >= 0 ? rawValue.slice(colonIdx + 1) : rawValue)
          .trim()
          .toLowerCase();
        if (hexSig.length > 0) {
          v1Signatures.push(hexSig);
        }
      }
    }

    if (
      timestamp !== null &&
      Math.abs(nowSeconds - timestamp) <= 300 &&
      v1Signatures.length > 0
    ) {
      const expected = await hmacSha512Hex(webhookSecret, `${timestamp}.${params.rawBody}`);
      for (const candidate of v1Signatures) {
        if (timingSafeEqual(expected, candidate)) {
          return 'verified';
        }
      }
    }
    return 'invalid';
  }

  // Path B: Legacy `x-paystack-signature` with standard sk_ secret key or webhook secret
  if (legacySig) {
    const legacyKey = webhookSecret || (!secretKey.startsWith('rk_') ? secretKey : '');
    if (legacyKey) {
      const expectedSig = await hmacSha512Hex(legacyKey, params.rawBody);
      if (timingSafeEqual(expectedSig, legacySig.toLowerCase())) {
        return 'verified';
      }
      return 'invalid';
    }
  }

  // Restricted API keys (`rk_live_...` / `rk_test_...`) do NOT sign webhooks.
  // Require live server-to-server verification against Paystack's Verify API before granting.
  if (!webhookSecret && secretKey.startsWith('rk_') && (paystackSig || legacySig)) {
    return 'restricted_key_fallback';
  }

  return 'invalid';
}

paymentRoutes.post('/webhooks/paystack', async (c) => {
  const secretKey = c.env.PAYSTACK_SECRET_KEY;
  const webhookSecret = c.env.PAYSTACK_WEBHOOK_SECRET;
  if (!secretKey && !webhookSecret) {
    return c.json({ error: 'Paystack webhook secret is not configured' }, 503);
  }

  const paystackSignature = c.req.header('paystack-signature') || '';
  const legacySignature = c.req.header('x-paystack-signature') || '';
  if (!paystackSignature && !legacySignature) {
    return c.json({ error: 'Missing Paystack signature' }, 401);
  }

  const rawBody = await c.req.text();
  const sigStatus = await verifyPaystackSignatureHeader({
    rawBody,
    paystackSignature,
    legacySignature,
    webhookSecret,
    secretKey,
  });

  if (sigStatus === 'invalid') {
    return c.json({ error: 'Invalid Paystack signature' }, 401);
  }

  let payload: PaystackWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as PaystackWebhookPayload;
  } catch {
    return c.json({ error: 'Invalid JSON payload' }, 400);
  }

  if (
    payload.event === 'charge.success' &&
    payload.data?.status === 'success' &&
    payload.data?.reference
  ) {
    const paymentRef = payload.data.reference.trim();
    const payment = await c.env.DB.prepare(
      `SELECT amount, currency FROM payments WHERE reference = ?`,
    )
      .bind(paymentRef)
      .first<{ amount: number; currency: string }>();

    if (!payment) {
      return c.json({ received: true });
    }

    if (sigStatus === 'restricted_key_fallback') {
      if (!secretKey) {
        return c.json({ received: true, ignored: 'missing_verify_key' });
      }

      let verifyRes: Response;
      try {
        verifyRes = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(paymentRef)}`,
          {
            headers: { Authorization: `Bearer ${secretKey}` },
            signal: AbortSignal.timeout(10000),
          },
        );
      } catch {
        return c.json({ error: 'Unable to verify webhook payment right now.' }, 502);
      }

      if (!verifyRes.ok) {
        console.warn(
          JSON.stringify({
            event: 'paystack_webhook_rk_verify_failed',
            reference: paymentRef,
            status: verifyRes.status,
          }),
        );
        return c.json({ received: true, ignored: 'verify_api_error' });
      }

      const verifyData = (await verifyRes.json()) as PaystackVerifyResponse;
      const verifiedOk =
        verifyData.status === true &&
        verifyData.data?.status === 'success' &&
        typeof verifyData.data.amount === 'number' &&
        verifyData.data.amount >= payment.amount &&
        (!verifyData.data.currency ||
          verifyData.data.currency.toUpperCase() === payment.currency.toUpperCase());

      if (!verifiedOk) {
        console.warn(
          JSON.stringify({
            event: 'paystack_webhook_rk_verify_rejected',
            reference: paymentRef,
            status: verifyData.data?.status,
            expectedAmount: payment.amount,
            receivedAmount: verifyData.data?.amount,
            expectedCurrency: payment.currency,
            receivedCurrency: verifyData.data?.currency,
          }),
        );
        return c.json({ received: true, ignored: 'verify_rejected' });
      }

      await grantPaymentIdempotently(c.env.DB, paymentRef, verifyData);
      return c.json({ received: true, verifiedVia: 'api' });
    }

    const amountValid =
      typeof payload.data.amount === 'number' && payload.data.amount >= payment.amount;
    const currencyValid =
      !payload.data.currency ||
      payload.data.currency.toUpperCase() === payment.currency.toUpperCase();

    if (!amountValid || !currencyValid) {
      console.warn(
        JSON.stringify({
          event: 'paystack_webhook_mismatch',
          reference: paymentRef,
          expectedAmount: payment.amount,
          receivedAmount: payload.data.amount,
          expectedCurrency: payment.currency,
          receivedCurrency: payload.data.currency,
        }),
      );
      return c.json({ received: true, ignored: 'amount_or_currency_mismatch' });
    }

    await grantPaymentIdempotently(c.env.DB, paymentRef, payload);
  }

  return c.json({ received: true });
});

paymentRoutes.post('/verify', async (c) => {
  let body: { reference?: string };
  try {
    body = (await c.req.json()) as { reference?: string };
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
  if (!reference) {
    return c.json({ error: 'Payment reference is required.' }, 400);
  }

  const payment = await c.env.DB.prepare(
    `SELECT id, reference, provider, email, user_id, session_id, plan, amount, currency, credits_granted, status, raw_payload, created_at
     FROM payments WHERE reference = ?`
  )
    .bind(reference)
    .first<PaymentRow>();

  if (!payment) {
    return c.json({ error: 'Payment reference not found.' }, 404);
  }

  if (payment.status === 'paid') {
    const user = await findOrCreateUser(c.env.DB, payment.email.toLowerCase());
    return c.json({
      verified: true,
      reference: payment.reference,
      plan: payment.plan as PlanType,
      sessionId: payment.session_id || '',
      user: {
        id: user.id,
        email: user.email,
        credits_remaining: user.credits_remaining,
        tier: user.tier,
        referral_code: user.referral_code,
      },
    });
  }

  let verificationPayload: unknown = { mode: 'sandbox', verifiedAt: new Date().toISOString() };

  if (payment.provider === 'korapay') {
    if (!c.env.KORAPAY_SECRET_KEY) {
      return c.json({ error: 'Korapay secret key is not configured for verification.' }, 503);
    }

    const verifyRes = await fetch(
      `https://api.korapay.com/merchant/api/v1/charges/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${c.env.KORAPAY_SECRET_KEY}`,
        },
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!verifyRes.ok) {
      return c.json({ error: 'Unable to verify payment with Korapay right now.' }, 502);
    }

    const data = (await verifyRes.json()) as KorapayVerifyResponse;
    const paidAmountMajor =
      parseMajorAmount(data.data?.amount_paid) ?? parseMajorAmount(data.data?.amount);
    const expectedMajor = payment.amount / 100;

    if (
      !data.status ||
      data.data?.status !== 'success' ||
      typeof paidAmountMajor !== 'number' ||
      paidAmountMajor + 0.01 < expectedMajor ||
      (data.data.currency && data.data.currency.toUpperCase() !== payment.currency.toUpperCase())
    ) {
      return c.json({ verified: false, error: 'Payment has not been completed yet.' }, 402);
    }

    verificationPayload = data;
  } else if (payment.provider === 'paystack') {
    if (!c.env.PAYSTACK_SECRET_KEY) {
      return c.json({ error: 'Paystack secret key is not configured for verification.' }, 503);
    }

    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${c.env.PAYSTACK_SECRET_KEY}`,
        },
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!verifyRes.ok) {
      return c.json({ error: 'Unable to verify payment with Paystack right now.' }, 502);
    }

    const data = (await verifyRes.json()) as PaystackVerifyResponse;
    if (
      !data.status ||
      data.data?.status !== 'success' ||
      typeof data.data.amount !== 'number' ||
      data.data.amount < payment.amount ||
      (data.data.currency && data.data.currency.toUpperCase() !== payment.currency.toUpperCase())
    ) {
      return c.json({ verified: false, error: 'Payment has not been completed yet.' }, 402);
    }

    verificationPayload = data;
  } else if (resolveActiveGateway(c.env) !== 'sandbox') {
    // Reject sandbox shortcut when the active gateway is live.
    return c.json({ error: 'Sandbox verification is disabled in live mode.' }, 403);
  }

  const granted = await grantPaymentIdempotently(c.env.DB, reference, verificationPayload);
  if (!granted) {
    return c.json({ error: 'Payment could not be finalized.' }, 500);
  }

  return c.json({
    verified: true,
    reference: granted.payment.reference,
    plan: granted.payment.plan as PlanType,
    sessionId: granted.sessionId,
    user: {
      id: granted.user.id,
      email: granted.user.email,
      credits_remaining: granted.user.credits_remaining,
      tier: granted.user.tier,
      referral_code: granted.user.referral_code,
    },
  });
});
