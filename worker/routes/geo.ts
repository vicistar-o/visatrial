import { Hono } from 'hono';
import {
  normalizeCountryCode,
  resolveActiveGateway,
  resolveCountryPaymentProfile,
  resolvePaymentMode,
} from '../lib/paystackChannels';
import type { RuntimeEnv } from '../lib/prompts';

export const geoRoutes = new Hono<{ Bindings: RuntimeEnv }>();

geoRoutes.get('/', (c) => {
  const cfCountry = (c.req.raw as Request & { cf?: { country?: string } }).cf?.country;
  const headerCountry = c.req.header('CF-IPCountry');
  const country = normalizeCountryCode(cfCountry || headerCountry);
  const profile = resolveCountryPaymentProfile(country, c.env);
  const activeGateway = resolveActiveGateway(c.env);
  const paymentMode = resolvePaymentMode(c.env);

  return c.json({
    country: profile.country,
    defaultCurrency: profile.defaultCurrency,
    pricing: {
      step1: { usd: 4.99, ngn: 4900 },
      step2: { usd: 14.99, ngn: 14900 },
    },
    paymentMode,
    activeGateway,
    paystackPublicKey: activeGateway === 'paystack' ? c.env.PAYSTACK_PUBLIC_KEY || null : null,
    paymentMethodLabel: profile.nativeMethodLabel,
    nativeChannelHint: profile.nativeChannelHint,
    supportsAllMethodsToggle: profile.supportsAllMethodsToggle,
    allMethodsToggleLabel: profile.allMethodsToggleLabel,
    usdDirectSupported: profile.usdDirectSupported,
  });
});
