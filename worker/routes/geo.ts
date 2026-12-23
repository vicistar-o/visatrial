import { Hono } from 'hono';
import type { RuntimeEnv } from '../lib/prompts';

const NGN_COUNTRIES = new Set(['NG', 'GH', 'KE', 'ZA']);

export const geoRoutes = new Hono<{ Bindings: RuntimeEnv }>();

geoRoutes.get('/', (c) => {
  const cfCountry = (c.req.raw as Request & { cf?: { country?: string } }).cf?.country;
  const headerCountry = c.req.header('CF-IPCountry');
  const country = (cfCountry || headerCountry || 'US').toUpperCase();

  const defaultCurrency = NGN_COUNTRIES.has(country) ? 'NGN' : 'USD';
  const paymentMode =
    c.env.KORAPAY_SECRET_KEY || c.env.PAYSTACK_SECRET_KEY
      ? 'live'
      : c.env.PAYMENT_MODE === 'live'
        ? 'live'
        : 'sandbox';

  return c.json({
    country,
    defaultCurrency,
    pricing: {
      step1: { usd: 4.99, ngn: 4900 },
      step2: { usd: 14.99, ngn: 14900 },
    },
    paymentMode,
    paystackPublicKey: c.env.PAYSTACK_PUBLIC_KEY || null,
  });
});
