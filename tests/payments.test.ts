import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hmacSha512Hex } from '../worker/lib/crypto';
import {
  buildPaystackInitAttempts,
  resolveActiveGateway,
  resolveCountryPaymentProfile,
  resolvePaymentMode,
} from '../worker/lib/paystackChannels';
import type { RuntimeEnv } from '../worker/lib/prompts';
import { geoRoutes } from '../worker/routes/geo';
import { paymentRoutes } from '../worker/routes/payments';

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

interface SessionRow {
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
  created_at: string;
  updated_at: string;
}

function createPaymentMockD1() {
  const users: UserRow[] = [];
  const sessions: SessionRow[] = [];
  const payments: PaymentRow[] = [];

  const makeStmt = (sql: string, params: unknown[] = []) => {
    const norm = sql.replace(/\s+/g, ' ').trim();

    const first = async () => {
      if (norm.includes('FROM users WHERE lower(email) = ?')) {
        const email = String(params[0]).toLowerCase();
        return users.find((u) => u.email.toLowerCase() === email) ?? null;
      }
      if (norm.includes('FROM users WHERE referral_code = ?')) {
        const code = String(params[0]).toUpperCase();
        return users.find((u) => u.referral_code === code) ?? null;
      }
      if (norm.includes('SELECT id FROM sessions WHERE id = ?')) {
        return sessions.find((s) => s.id === String(params[0])) ?? null;
      }
      if (norm.includes('SELECT amount, currency FROM payments WHERE reference = ?')) {
        const p = payments.find((row) => row.reference === String(params[0]));
        return p ? { amount: p.amount, currency: p.currency } : null;
      }
      if (norm.includes('FROM payments WHERE reference = ?')) {
        return payments.find((row) => row.reference === String(params[0])) ?? null;
      }
      return null;
    };

    const run = async () => {
      if (norm.startsWith('INSERT OR IGNORE INTO users')) {
        const [id, email, referral_code, referred_by, created_at, updated_at] = params as [
          string,
          string,
          string,
          string | null,
          string,
          string,
        ];
        if (!users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
          users.push({
            id,
            email,
            credits_remaining: 0,
            tier: 'free',
            referral_code,
            referred_by,
            created_at,
            updated_at,
          });
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }

      if (norm.startsWith('INSERT INTO sessions')) {
        const [id, anonymous_session_id, user_id, intake_json, risk_flag, stage, created_at, updated_at] =
          params as [string, string, string | null, string, string | null, string, string, string];
        sessions.push({
          id,
          anonymous_session_id,
          user_id,
          intake_json,
          risk_flag,
          officer_mode: 'standard',
          input_mode: 'voice',
          stage,
          status: 'pending_payment',
          current_turn: 0,
          turns_json: '[]',
          created_at,
          updated_at,
        });
        return { meta: { changes: 1 } };
      }

      if (norm.startsWith('INSERT INTO payments')) {
        const [id, reference, provider, email, user_id, session_id, plan, amount, currency, created_at] =
          params as [string, string, string, string, string | null, string | null, string, number, string, string];
        payments.push({
          id,
          reference,
          provider,
          email,
          user_id,
          session_id,
          plan,
          amount,
          currency,
          credits_granted: 0,
          status: 'pending',
          raw_payload: null,
          created_at,
        });
        return { meta: { changes: 1 } };
      }

      if (norm.startsWith("UPDATE payments SET status = 'paid'")) {
        const [user_id, credits_granted, raw_payload, reference] = params as [
          string,
          number,
          string | null,
          string,
        ];
        const p = payments.find((row) => row.reference === reference && row.status !== 'paid');
        if (!p) return { meta: { changes: 0 } };
        p.status = 'paid';
        p.user_id = user_id;
        p.credits_granted = credits_granted;
        p.raw_payload = raw_payload;
        return { meta: { changes: 1 } };
      }

      if (norm.startsWith('UPDATE users SET credits_remaining = credits_remaining + 8')) {
        const [updated_at, id] = params as [string, string];
        const u = users.find((row) => row.id === id);
        if (!u) return { meta: { changes: 0 } };
        u.credits_remaining += 8;
        u.tier = 'full_training';
        u.updated_at = updated_at;
        return { meta: { changes: 1 } };
      }

      if (norm.startsWith('UPDATE users SET tier = CASE WHEN tier')) {
        const [updated_at, id] = params as [string, string];
        const u = users.find((row) => row.id === id);
        if (!u) return { meta: { changes: 0 } };
        if (u.tier === 'free') u.tier = 'step1';
        u.updated_at = updated_at;
        return { meta: { changes: 1 } };
      }

      if (norm.startsWith("UPDATE sessions SET user_id = ?, stage = 'paid_q4_q6'")) {
        const [user_id, updated_at, id] = params as [string, string, string];
        const s = sessions.find((row) => row.id === id);
        if (!s) return { meta: { changes: 0 } };
        s.user_id = user_id;
        s.stage = 'paid_q4_q6';
        s.updated_at = updated_at;
        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    };

    return {
      bind: (...next: unknown[]) => makeStmt(sql, next),
      first,
      run,
      all: async () => ({ results: [] }),
    };
  };

  const db = {
    prepare: (sql: string) => makeStmt(sql, []),
    batch: async (stmts: Array<{ run: () => Promise<unknown> }>) => {
      for (const s of stmts) {
        await s.run();
      }
      return [];
    },
  } as unknown as RuntimeEnv['DB'];

  return { db, users, sessions, payments };
}

function createTestApp() {
  const app = new Hono<{ Bindings: RuntimeEnv }>();
  app.route('/api/geo', geoRoutes);
  app.route('/api/payments', paymentRoutes);
  return app;
}

function makeEnv(
  db: RuntimeEnv['DB'],
  overrides: Partial<RuntimeEnv> = {},
): RuntimeEnv {
  return {
    DB: db,
    ASSETS: {} as RuntimeEnv['ASSETS'],
    AI: {} as RuntimeEnv['AI'],
    PAYMENT_MODE: 'sandbox',
    PAYMENT_PROVIDER: 'paystack',
    PAYSTACK_ACCOUNT_COUNTRY: 'NG',
    ...overrides,
  } as RuntimeEnv;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('paystackChannels resolver', () => {
  it('switches KoraPay OFF by default even when KORAPAY_SECRET_KEY is configured', () => {
    expect(resolveActiveGateway({ KORAPAY_SECRET_KEY: 'sk_live_kora' })).toBe('sandbox');
    expect(resolvePaymentMode({ KORAPAY_SECRET_KEY: 'sk_live_kora' })).toBe('sandbox');

    expect(
      resolveActiveGateway({
        KORAPAY_SECRET_KEY: 'sk_live_kora',
        PAYSTACK_SECRET_KEY: 'sk_live_ps',
      }),
    ).toBe('paystack');
    expect(
      resolvePaymentMode({
        KORAPAY_SECRET_KEY: 'sk_live_kora',
        PAYSTACK_SECRET_KEY: 'sk_live_ps',
      }),
    ).toBe('live');

    expect(
      resolveActiveGateway({
        PAYMENT_PROVIDER: 'korapay',
        KORAPAY_SECRET_KEY: 'sk_live_kora',
      }),
    ).toBe('korapay');
  });

  it('routes Nigeria to NGN direct bank transfer and non-NG countries on NG merchant to USD cards/wallets', () => {
    const ng = resolveCountryPaymentProfile('NG', {});
    expect(ng.defaultCurrency).toBe('NGN');
    expect(ng.nativeChannelHint).toBe('bank_transfer');
    expect(ng.supportsAllMethodsToggle).toBe(true);

    for (const c of ['GH', 'KE', 'ZA', 'CI', 'EG', 'US', 'GB', 'IN', 'XX']) {
      const profile = resolveCountryPaymentProfile(c, { PAYSTACK_ACCOUNT_COUNTRY: 'NG' });
      expect(profile.defaultCurrency).toBe('USD');
      expect(profile.nativeChannelHint).toBe('card');
      expect(profile.supportsAllMethodsToggle).toBe(false);
    }
  });

  it('uses native mobile money / EFT rails when merchant account supports those countries', () => {
    const keAttempts = buildPaystackInitAttempts({
      country: 'KE',
      requestedCurrency: 'USD',
      env: { PAYSTACK_ACCOUNT_COUNTRY: 'KE', PAYSTACK_SUPPORTED_CURRENCIES: 'KES,USD' },
    });
    expect(keAttempts[0]).toMatchObject({ currency: 'KES', channels: ['mobile_money'] });

    const ghAttempts = buildPaystackInitAttempts({
      country: 'GH',
      requestedCurrency: 'USD',
      env: { PAYSTACK_ACCOUNT_COUNTRY: 'GH', PAYSTACK_SUPPORTED_CURRENCIES: 'GHS,USD' },
    });
    expect(ghAttempts[0]).toMatchObject({ currency: 'GHS', channels: ['mobile_money'] });

    const ciAttempts = buildPaystackInitAttempts({
      country: 'CI',
      requestedCurrency: 'USD',
      env: { PAYSTACK_ACCOUNT_COUNTRY: 'CI', PAYSTACK_SUPPORTED_CURRENCIES: 'XOF,USD' },
    });
    expect(ciAttempts[0]).toMatchObject({ currency: 'XOF', channels: ['mobile_money'] });

    const zaAttempts = buildPaystackInitAttempts({
      country: 'ZA',
      requestedCurrency: 'USD',
      env: { PAYSTACK_ACCOUNT_COUNTRY: 'ZA', PAYSTACK_SUPPORTED_CURRENCIES: 'ZAR,USD' },
    });
    expect(zaAttempts[0]).toMatchObject({ currency: 'ZAR', channels: ['eft', 'capitec_pay', 'qr'] });
  });

  it('never includes bank_transfer or ussd for international attempts', () => {
    const attempts = buildPaystackInitAttempts({
      country: 'US',
      requestedCurrency: 'USD',
      env: { PAYSTACK_ACCOUNT_COUNTRY: 'NG' },
    });
    for (const a of attempts) {
      expect(a.channels ?? []).not.toContain('bank_transfer');
      expect(a.channels ?? []).not.toContain('ussd');
    }
  });
});

describe('/api/geo with Paystack-first profiles', () => {
  it('returns NGN + bank_transfer hint for NG and USD + card hint for GH/KE/ZA/US', async () => {
    const app = createTestApp();
    const { db } = createPaymentMockD1();
    const env = makeEnv(db, {
      PAYSTACK_SECRET_KEY: 'sk_test_ps',
      KORAPAY_SECRET_KEY: 'sk_live_kora',
    });

    const ngRes = await app.request('/api/geo', { headers: { 'CF-IPCountry': 'NG' } }, env);
    const ng = (await ngRes.json()) as Record<string, unknown>;
    expect(ng.country).toBe('NG');
    expect(ng.defaultCurrency).toBe('NGN');
    expect(ng.nativeChannelHint).toBe('bank_transfer');
    expect(ng.activeGateway).toBe('paystack');
    expect(ng.paymentMode).toBe('live');

    const ghRes = await app.request('/api/geo', { headers: { 'CF-IPCountry': 'GH' } }, env);
    const gh = (await ghRes.json()) as Record<string, unknown>;
    expect(gh.country).toBe('GH');
    expect(gh.defaultCurrency).toBe('USD');
    expect(gh.nativeChannelHint).toBe('card');
    expect(gh.supportsAllMethodsToggle).toBe(false);
  });
});

describe('/api/payments Paystack-first init, fallback, webhook & verify', () => {
  it('sends NG + NGN straight to bank_transfer and returns accessCode + checkoutUrl', async () => {
    const app = createTestApp();
    const { db, payments } = createPaymentMockD1();
    const env = makeEnv(db, {
      PAYSTACK_SECRET_KEY: 'sk_test_ps',
      KORAPAY_SECRET_KEY: 'sk_live_kora',
    });

    const sentPayloads: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL | Request, init?: Parameters<typeof fetch>[1]) => {
        sentPayloads.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              access_code: 'ac_ng_direct',
              authorization_url: 'https://checkout.paystack.com/ac_ng_direct',
              reference: (sentPayloads[sentPayloads.length - 1]?.reference as string) || 'ref',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const res = await app.request(
      '/api/payments/init',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-IPCountry': 'NG' },
        body: JSON.stringify({ email: 'ada@example.com', plan: 'step1_continue', currency: 'NGN' }),
      },
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.provider).toBe('paystack');
    expect(body.accessCode).toBe('ac_ng_direct');
    expect(body.currency).toBe('NGN');
    expect(body.amountMinor).toBe(490000);
    expect(body.channels).toEqual(['bank_transfer']);
    expect(sentPayloads[0]?.channels).toEqual(['bank_transfer']);
    expect(payments[0]?.provider).toBe('paystack');
  });

  it('still sends bank_transfer for Nigerian on VPN requesting NGN', async () => {
    const app = createTestApp();
    const { db } = createPaymentMockD1();
    const env = makeEnv(db, { PAYSTACK_SECRET_KEY: 'sk_test_ps' });

    const sentPayloads: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL | Request, init?: Parameters<typeof fetch>[1]) => {
        sentPayloads.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              access_code: 'ac_vpn_ng',
              authorization_url: 'https://checkout.paystack.com/ac_vpn_ng',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const res = await app.request(
      '/api/payments/init',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-IPCountry': 'US' },
        body: JSON.stringify({ email: 'vpn@example.com', plan: 'step1_continue', currency: 'NGN' }),
      },
      env,
    );
    expect(res.status).toBe(200);
    expect(sentPayloads[0]?.channels).toEqual(['bank_transfer']);
  });

  it('supports channelMode=all for NG users wanting card/USSD', async () => {
    const app = createTestApp();
    const { db } = createPaymentMockD1();
    const env = makeEnv(db, { PAYSTACK_SECRET_KEY: 'sk_test_ps' });

    const sentPayloads: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL | Request, init?: Parameters<typeof fetch>[1]) => {
        sentPayloads.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              access_code: 'ac_ng_all',
              authorization_url: 'https://checkout.paystack.com/ac_ng_all',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const res = await app.request(
      '/api/payments/init',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-IPCountry': 'NG' },
        body: JSON.stringify({
          email: 'card@example.com',
          plan: 'step1_continue',
          currency: 'NGN',
          channelMode: 'all',
        }),
      },
      env,
    );
    expect(res.status).toBe(200);
    expect(sentPayloads[0]?.channels).toEqual(['card', 'bank_transfer', 'ussd', 'bank']);
  });

  it('falls back cleanly from USD currency error to NGN card/wallet channels (never bank_transfer)', async () => {
    const app = createTestApp();
    const { db, payments } = createPaymentMockD1();
    const env = makeEnv(db, { PAYSTACK_SECRET_KEY: 'sk_test_ps' });

    const sentPayloads: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL | Request, init?: Parameters<typeof fetch>[1]) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        sentPayloads.push(body);
        if (body.currency === 'USD') {
          return new Response(
            JSON.stringify({
              status: false,
              message: 'Currency not supported by merchant',
              type: 'validation_error',
              code: 'unsupported_currency',
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if ((body.channels as string[]).includes('google_pay')) {
          return new Response(
            JSON.stringify({ status: false, message: 'Invalid channel google_pay' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              access_code: 'ac_intl_ngn',
              authorization_url: 'https://checkout.paystack.com/ac_intl_ngn',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const res = await app.request(
      '/api/payments/init',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-IPCountry': 'GB' },
        body: JSON.stringify({ email: 'uk@example.com', plan: 'step1_continue', currency: 'USD' }),
      },
      env,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.currency).toBe('NGN');
    expect(body.requestedCurrency).toBe('USD');
    expect(body.currencyFallback).toBe(true);
    expect(body.amountMinor).toBe(490000);
    expect(body.channels).toEqual(['card', 'apple_pay']);
    for (const p of sentPayloads) {
      expect(p.channels).not.toContain('bank_transfer');
    }
    expect(payments[0]?.currency).toBe('NGN');
  });

  it('skips USD 403 round-trip when PAYSTACK_SUPPORTED_CURRENCIES is NGN-only and keeps international card/wallet channels', async () => {
    const app = createTestApp();
    const { db } = createPaymentMockD1();
    const env = makeEnv(db, {
      PAYSTACK_SECRET_KEY: 'sk_test_ps',
      PAYSTACK_SUPPORTED_CURRENCIES: 'NGN',
    });

    const geoRes = await app.request('/api/geo', { headers: { 'CF-IPCountry': 'US' } }, env);
    const geoBody = (await geoRes.json()) as Record<string, unknown>;
    expect(geoBody.defaultCurrency).toBe('USD');
    expect(geoBody.usdDirectSupported).toBe(false);

    const sentPayloads: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL | Request, init?: Parameters<typeof fetch>[1]) => {
        const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        sentPayloads.push(payload);
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              access_code: 'ac_fast_ngn_intl',
              authorization_url: 'https://checkout.paystack.com/ac_fast_ngn_intl',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const res = await app.request(
      '/api/payments/init',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-IPCountry': 'US' },
        body: JSON.stringify({ email: 'us@example.com', plan: 'step1_continue', currency: 'USD' }),
      },
      env,
    );

    expect(res.status).toBe(200);
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]?.currency).toBe('NGN');
    expect(sentPayloads[0]?.channels).toEqual(['card', 'apple_pay', 'google_pay']);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.currency).toBe('NGN');
    expect(body.requestedCurrency).toBe('USD');
    expect(body.currencyFallback).toBe(true);
  });

  it('falls back from unavailable bank_transfer channel to multi-channel then dashboard default', async () => {
    const app = createTestApp();
    const { db } = createPaymentMockD1();
    const env = makeEnv(db, { PAYSTACK_SECRET_KEY: 'sk_test_ps' });

    const sentPayloads: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL | Request, init?: Parameters<typeof fetch>[1]) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        sentPayloads.push(body);
        if (Array.isArray(body.channels)) {
          return new Response(
            JSON.stringify({ status: false, message: 'No active channel to process transaction' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              access_code: 'ac_default',
              authorization_url: 'https://checkout.paystack.com/ac_default',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const res = await app.request(
      '/api/payments/init',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-IPCountry': 'NG' },
        body: JSON.stringify({ email: 'fb@example.com', plan: 'step1_continue', currency: 'NGN' }),
      },
      env,
    );

    expect(res.status).toBe(200);
    expect(sentPayloads).toHaveLength(3);
    expect(sentPayloads[0]?.channels).toEqual(['bank_transfer']);
    expect(sentPayloads[2]?.channels).toBeUndefined();
  });

  it('validates Paystack webhook signature, amount, and currency before granting', async () => {
    const app = createTestApp();
    const { db, payments, users } = createPaymentMockD1();
    const secret = 'sk_test_webhook_secret';
    const env = makeEnv(db, { PAYSTACK_SECRET_KEY: secret });

    users.push({
      id: 'usr_1',
      email: 'payer@example.com',
      credits_remaining: 0,
      tier: 'free',
      referral_code: 'PAYER123',
      referred_by: null,
      created_at: '2026-12-26T00:00:00Z',
      updated_at: '2026-12-26T00:00:00Z',
    });
    payments.push({
      id: 'pay_1',
      reference: 'vt_s2_wh1',
      provider: 'paystack',
      email: 'payer@example.com',
      user_id: 'usr_1',
      session_id: 'ses_1',
      plan: 'step2_full_training',
      amount: 1490000,
      currency: 'NGN',
      credits_granted: 0,
      status: 'pending',
      raw_payload: null,
      created_at: '2026-12-26T00:00:00Z',
    });

    // Invalid signature -> 401
    const badRes = await app.request(
      '/api/payments/webhooks/paystack',
      {
        method: 'POST',
        headers: { 'x-paystack-signature': 'deadbeef' },
        body: JSON.stringify({ event: 'charge.success', data: { reference: 'vt_s2_wh1' } }),
      },
      env,
    );
    expect(badRes.status).toBe(401);

    // Underpaid webhook -> ignored, NOT granted
    const underpaidBody = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'vt_s2_wh1', status: 'success', amount: 1000, currency: 'NGN' },
    });
    const underpaidSig = await hmacSha512Hex(secret, underpaidBody);
    const underpaidRes = await app.request(
      '/api/payments/webhooks/paystack',
      {
        method: 'POST',
        headers: { 'x-paystack-signature': underpaidSig },
        body: underpaidBody,
      },
      env,
    );
    expect(underpaidRes.status).toBe(200);
    expect(payments[0]?.status).toBe('pending');
    expect(users[0]?.credits_remaining).toBe(0);

    // Valid webhook -> granted once
    const goodBody = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'vt_s2_wh1', status: 'success', amount: 1490000, currency: 'NGN' },
    });
    const goodSig = await hmacSha512Hex(secret, goodBody);
    const goodRes = await app.request(
      '/api/payments/webhooks/paystack',
      {
        method: 'POST',
        headers: { 'x-paystack-signature': goodSig },
        body: goodBody,
      },
      env,
    );
    expect(goodRes.status).toBe(200);
    expect(payments[0]?.status).toBe('paid');
    expect(users[0]?.credits_remaining).toBe(8);
  });

  it('verifies modern Paystack-Signature v1 header with timestamp tolerance and whsec_', async () => {
    const app = createTestApp();
    const { db, payments, users } = createPaymentMockD1();
    const webhookSecret = 'whsec_test_modern_123';
    const env = makeEnv(db, {
      PAYSTACK_SECRET_KEY: 'rk_live_dummy',
      PAYSTACK_WEBHOOK_SECRET: webhookSecret,
    });

    users.push({
      id: 'usr_m',
      email: 'modern@example.com',
      credits_remaining: 0,
      tier: 'free',
      referral_code: 'MOD12345',
      referred_by: null,
      created_at: '2026-12-26T00:00:00Z',
      updated_at: '2026-12-26T00:00:00Z',
    });
    payments.push({
      id: 'pay_m',
      reference: 'vt_s2_mod',
      provider: 'paystack',
      email: 'modern@example.com',
      user_id: 'usr_m',
      session_id: 'ses_m',
      plan: 'step2_full_training',
      amount: 1490000,
      currency: 'NGN',
      credits_granted: 0,
      status: 'pending',
      raw_payload: null,
      created_at: '2026-12-26T00:00:00Z',
    });

    const rawBody = JSON.stringify({
      event: 'charge.success',
      data: { reference: 'vt_s2_mod', status: 'success', amount: 1490000, currency: 'NGN' },
    });

    // Expired timestamp (>300s old) -> 401
    const oldTs = Math.floor(Date.now() / 1000) - 600;
    const oldHex = await hmacSha512Hex(webhookSecret, `${oldTs}.${rawBody}`);
    const expiredRes = await app.request(
      '/api/payments/webhooks/paystack',
      {
        method: 'POST',
        headers: { 'Paystack-Signature': `t=${oldTs},v1=whk_abc:${oldHex}` },
        body: rawBody,
      },
      env,
    );
    expect(expiredRes.status).toBe(401);
    expect(payments[0]?.status).toBe('pending');

    // Fresh valid signature -> granted
    const freshTs = Math.floor(Date.now() / 1000);
    const freshHex = await hmacSha512Hex(webhookSecret, `${freshTs}.${rawBody}`);
    const okRes = await app.request(
      '/api/payments/webhooks/paystack',
      {
        method: 'POST',
        headers: { 'Paystack-Signature': `t=${freshTs},v1=whk_abc:${freshHex}` },
        body: rawBody,
      },
      env,
    );
    expect(okRes.status).toBe(200);
    expect(payments[0]?.status).toBe('paid');
    expect(users[0]?.credits_remaining).toBe(8);
  });

  it('uses server-to-server Verify API fallback for rk_live_ webhooks when whsec_ is not set', async () => {
    const app = createTestApp();
    const { db, payments, users } = createPaymentMockD1();
    const env = makeEnv(db, {
      PAYSTACK_SECRET_KEY: 'rk_live_restricted_key',
    });

    users.push({
      id: 'usr_rk',
      email: 'rk@example.com',
      credits_remaining: 0,
      tier: 'free',
      referral_code: 'RK123456',
      referred_by: null,
      created_at: '2026-12-26T00:00:00Z',
      updated_at: '2026-12-26T00:00:00Z',
    });
    payments.push({
      id: 'pay_rk',
      reference: 'vt_s2_rk',
      provider: 'paystack',
      email: 'rk@example.com',
      user_id: 'usr_rk',
      session_id: 'ses_rk',
      plan: 'step2_full_training',
      amount: 1490000,
      currency: 'NGN',
      credits_granted: 0,
      status: 'pending',
      raw_payload: null,
      created_at: '2026-12-26T00:00:00Z',
    });

    // Forged webhook when Paystack API says abandoned -> MUST NOT grant
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: true,
            data: { reference: 'vt_s2_rk', status: 'abandoned', amount: 1490000, currency: 'NGN' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );
    const rejectedRes = await app.request(
      '/api/payments/webhooks/paystack',
      {
        method: 'POST',
        headers: { 'Paystack-Signature': 't=1760000000,v1=whk_1:deadbeef' },
        body: JSON.stringify({
          event: 'charge.success',
          data: { reference: 'vt_s2_rk', status: 'success', amount: 1490000, currency: 'NGN' },
        }),
      },
      env,
    );
    expect(rejectedRes.status).toBe(200);
    expect(payments[0]?.status).toBe('pending');
    expect(users[0]?.credits_remaining).toBe(0);

    // Genuine webhook confirmed by Paystack Verify API -> granted
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: true,
            data: { reference: 'vt_s2_rk', status: 'success', amount: 1490000, currency: 'NGN' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );
    const verifiedRes = await app.request(
      '/api/payments/webhooks/paystack',
      {
        method: 'POST',
        headers: { 'Paystack-Signature': 't=1760000000,v1=whk_1:realhex' },
        body: JSON.stringify({
          event: 'charge.success',
          data: { reference: 'vt_s2_rk', status: 'success', amount: 1490000, currency: 'NGN' },
        }),
      },
      env,
    );
    expect(verifiedRes.status).toBe(200);
    expect(payments[0]?.status).toBe('paid');
    expect(users[0]?.credits_remaining).toBe(8);
  });

  it('rejects sandbox verify when Paystack is live, allows sandbox when only KoraPay (switched off) exists', async () => {
    const app = createTestApp();
    const { db, payments, users } = createPaymentMockD1();
    users.push({
      id: 'usr_s',
      email: 'sbx@example.com',
      credits_remaining: 0,
      tier: 'free',
      referral_code: 'SBX12345',
      referred_by: null,
      created_at: '2026-12-26T00:00:00Z',
      updated_at: '2026-12-26T00:00:00Z',
    });
    payments.push({
      id: 'pay_sbx',
      reference: 'vt_s1_sbx',
      provider: 'sandbox',
      email: 'sbx@example.com',
      user_id: 'usr_s',
      session_id: 'ses_s',
      plan: 'step1_continue',
      amount: 490000,
      currency: 'NGN',
      credits_granted: 0,
      status: 'pending',
      raw_payload: null,
      created_at: '2026-12-26T00:00:00Z',
    });

    // Paystack live -> sandbox rejected 403
    const blocked = await app.request(
      '/api/payments/verify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: 'vt_s1_sbx' }),
      },
      makeEnv(db, { PAYSTACK_SECRET_KEY: 'sk_live_ps' }),
    );
    expect(blocked.status).toBe(403);

    // Only switched-off KORAPAY_SECRET_KEY exists -> sandbox allowed
    const allowed = await app.request(
      '/api/payments/verify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: 'vt_s1_sbx' }),
      },
      makeEnv(db, { KORAPAY_SECRET_KEY: 'sk_live_kora' }),
    );
    expect(allowed.status).toBe(200);
    expect(payments[0]?.status).toBe('paid');
  });
});
