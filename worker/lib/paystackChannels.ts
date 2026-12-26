import type { RuntimeEnv } from './prompts';

export type PaymentGateway = 'paystack' | 'korapay' | 'sandbox';
export type PaymentProviderSetting = 'paystack' | 'korapay';
export type ChannelMode = 'native' | 'all';

export type PaystackChannel =
  | 'card'
  | 'bank'
  | 'bank_transfer'
  | 'ussd'
  | 'qr'
  | 'mobile_money'
  | 'eft'
  | 'capitec_pay'
  | 'apple_pay'
  | 'google_pay'
  | 'payattitude';

export interface PaystackInitAttempt {
  currency: string;
  channels?: PaystackChannel[];
  reason: string;
}

export interface CountryPaymentProfile {
  country: string;
  defaultCurrency: 'NGN' | 'USD';
  nativeMethodLabel: string;
  nativeChannelHint: PaystackChannel;
  supportsAllMethodsToggle: boolean;
  allMethodsToggleLabel?: string;
  usdDirectSupported: boolean;
}

export interface MerchantCapabilities {
  merchantCountry: string;
  merchantHomeCurrency: string;
  supportedCurrencies: Set<string>;
}

interface NativeRailConfig {
  localCurrency: string;
  nativeChannels: PaystackChannel[];
  allChannels: PaystackChannel[];
  nativeMethodLabel: string;
  nativeChannelHint: PaystackChannel;
  supportsAllMethodsToggle: boolean;
  allMethodsToggleLabel?: string;
}

const HOME_CURRENCY_BY_COUNTRY: Record<string, string> = {
  NG: 'NGN',
  KE: 'KES',
  GH: 'GHS',
  ZA: 'ZAR',
  CI: 'XOF',
  EG: 'EGP',
};

const COUNTRY_NATIVE_RAILS: Record<string, NativeRailConfig> = {
  NG: {
    localCurrency: 'NGN',
    nativeChannels: ['bank_transfer'],
    allChannels: ['bank_transfer', 'card', 'ussd', 'bank', 'qr', 'payattitude'],
    nativeMethodLabel: 'Instant bank transfer',
    nativeChannelHint: 'bank_transfer',
    supportsAllMethodsToggle: true,
    allMethodsToggleLabel: 'Prefer card or USSD? Pay with all methods',
  },
  KE: {
    localCurrency: 'KES',
    nativeChannels: ['mobile_money'],
    allChannels: ['mobile_money', 'card', 'bank_transfer', 'apple_pay'],
    nativeMethodLabel: 'M-Pesa mobile money',
    nativeChannelHint: 'mobile_money',
    supportsAllMethodsToggle: true,
    allMethodsToggleLabel: 'Prefer card? Pay with all methods',
  },
  GH: {
    localCurrency: 'GHS',
    nativeChannels: ['mobile_money'],
    allChannels: ['mobile_money', 'card', 'bank_transfer', 'apple_pay'],
    nativeMethodLabel: 'Mobile Money',
    nativeChannelHint: 'mobile_money',
    supportsAllMethodsToggle: true,
    allMethodsToggleLabel: 'Prefer card? Pay with all methods',
  },
  CI: {
    localCurrency: 'XOF',
    nativeChannels: ['mobile_money'],
    allChannels: ['mobile_money', 'card'],
    nativeMethodLabel: 'Mobile Money',
    nativeChannelHint: 'mobile_money',
    supportsAllMethodsToggle: true,
    allMethodsToggleLabel: 'Prefer card? Pay with all methods',
  },
  ZA: {
    localCurrency: 'ZAR',
    nativeChannels: ['eft', 'capitec_pay', 'qr'],
    allChannels: ['eft', 'capitec_pay', 'qr', 'card', 'apple_pay'],
    nativeMethodLabel: 'Instant EFT & Capitec Pay',
    nativeChannelHint: 'eft',
    supportsAllMethodsToggle: true,
    allMethodsToggleLabel: 'Prefer card? Pay with all methods',
  },
  EG: {
    localCurrency: 'EGP',
    nativeChannels: ['card'],
    allChannels: ['card'],
    nativeMethodLabel: 'Meeza & bank cards',
    nativeChannelHint: 'card',
    supportsAllMethodsToggle: false,
  },
};

const INTERNATIONAL_METHOD_LABEL = 'Card, Apple Pay & Google Pay';

export function normalizeCountryCode(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim().toUpperCase();
  if (!cleaned || cleaned === 'XX' || cleaned === 'T1' || cleaned.length !== 2) {
    return 'US';
  }
  return cleaned;
}

/**
 * Resolves the active payment gateway.
 * KoraPay is switched OFF by default even if KORAPAY_SECRET_KEY remains in Worker secrets.
 * To re-enable KoraPay explicitly, set PAYMENT_PROVIDER="korapay".
 */
export function resolveActiveGateway(
  env: Pick<RuntimeEnv, 'PAYMENT_PROVIDER' | 'PAYSTACK_SECRET_KEY' | 'KORAPAY_SECRET_KEY'>,
): PaymentGateway {
  const configured = (env.PAYMENT_PROVIDER ?? '').trim().toLowerCase();
  if (configured === 'korapay') {
    return env.KORAPAY_SECRET_KEY ? 'korapay' : 'sandbox';
  }
  return env.PAYSTACK_SECRET_KEY ? 'paystack' : 'sandbox';
}

export function resolvePaymentMode(
  env: Pick<RuntimeEnv, 'PAYMENT_PROVIDER' | 'PAYSTACK_SECRET_KEY' | 'KORAPAY_SECRET_KEY'>,
): 'live' | 'sandbox' {
  return resolveActiveGateway(env) !== 'sandbox' ? 'live' : 'sandbox';
}

export function getMerchantCapabilities(
  env: Pick<RuntimeEnv, 'PAYSTACK_ACCOUNT_COUNTRY' | 'PAYSTACK_SUPPORTED_CURRENCIES'>,
): MerchantCapabilities {
  const rawCountry = (env.PAYSTACK_ACCOUNT_COUNTRY ?? 'NG').trim().toUpperCase();
  const merchantCountry = rawCountry.length === 2 ? rawCountry : 'NG';
  const merchantHomeCurrency = HOME_CURRENCY_BY_COUNTRY[merchantCountry] ?? 'NGN';

  const configuredCurrencies = (env.PAYSTACK_SUPPORTED_CURRENCIES ?? '').trim();
  const supportedCurrencies = new Set<string>();
  if (configuredCurrencies.length > 0) {
    for (const part of configuredCurrencies.split(',')) {
      const code = part.trim().toUpperCase();
      if (code.length === 3) {
        supportedCurrencies.add(code);
      }
    }
  }
  if (supportedCurrencies.size === 0) {
    supportedCurrencies.add(merchantHomeCurrency);
    supportedCurrencies.add('USD');
  }

  return {
    merchantCountry,
    merchantHomeCurrency,
    supportedCurrencies,
  };
}

export function resolveCountryPaymentProfile(
  rawCountry: string | null | undefined,
  env: Pick<RuntimeEnv, 'PAYSTACK_ACCOUNT_COUNTRY' | 'PAYSTACK_SUPPORTED_CURRENCIES'>,
): CountryPaymentProfile {
  const country = normalizeCountryCode(rawCountry);
  const { merchantCountry, supportedCurrencies } = getMerchantCapabilities(env);
  const rail = COUNTRY_NATIVE_RAILS[country];
  const usdDirectSupported = supportedCurrencies.has('USD');

  if (country === 'NG' && supportedCurrencies.has('NGN')) {
    return {
      country,
      defaultCurrency: 'NGN',
      nativeMethodLabel: COUNTRY_NATIVE_RAILS.NG.nativeMethodLabel,
      nativeChannelHint: COUNTRY_NATIVE_RAILS.NG.nativeChannelHint,
      supportsAllMethodsToggle: COUNTRY_NATIVE_RAILS.NG.supportsAllMethodsToggle,
      allMethodsToggleLabel: COUNTRY_NATIVE_RAILS.NG.allMethodsToggleLabel,
      usdDirectSupported,
    };
  }

  // Non-NG native Paystack country when merchant account is domiciled there or explicitly enabled for its currency
  if (
    rail &&
    country !== 'NG' &&
    (merchantCountry === country || supportedCurrencies.has(rail.localCurrency))
  ) {
    return {
      country,
      defaultCurrency: 'USD',
      nativeMethodLabel: rail.nativeMethodLabel,
      nativeChannelHint: rail.nativeChannelHint,
      supportsAllMethodsToggle: rail.supportsAllMethodsToggle,
      allMethodsToggleLabel: rail.allMethodsToggleLabel,
      usdDirectSupported,
    };
  }

  return {
    country,
    defaultCurrency: 'USD',
    nativeMethodLabel: INTERNATIONAL_METHOD_LABEL,
    nativeChannelHint: 'card',
    supportsAllMethodsToggle: false,
    usdDirectSupported,
  };
}

function dedupeAttempts(attempts: PaystackInitAttempt[]): PaystackInitAttempt[] {
  const seen = new Set<string>();
  const result: PaystackInitAttempt[] = [];
  for (const attempt of attempts) {
    const channelKey = attempt.channels ? attempt.channels.join(',') : '__DEFAULT__';
    const key = `${attempt.currency}:${channelKey}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(attempt);
    }
  }
  return result;
}

/**
 * Builds an ordered, resilient sequence of Paystack `/transaction/initialize` attempts.
 *
 * Invariants:
 * - Nigeria / NGN always routes straight to `['bank_transfer']` in `native` mode
 *   (including Nigerian users on VPN who manually picked NGN).
 * - Non-NG native rails (`mobile_money`, `eft`, `capitec_pay`, `qr`) are ONLY attempted
 *   when the merchant account actually supports that country's local currency.
 * - International (`USD` and NGN-settled fallback) attempts NEVER include `'bank_transfer'`
 *   or `'ussd'`, so foreign buyers are never shown a Nigerian bank account number.
 */
export function buildPaystackInitAttempts(params: {
  country: string | null | undefined;
  requestedCurrency: 'USD' | 'NGN';
  channelMode?: ChannelMode;
  env: Pick<RuntimeEnv, 'PAYSTACK_ACCOUNT_COUNTRY' | 'PAYSTACK_SUPPORTED_CURRENCIES'>;
}): PaystackInitAttempt[] {
  const country = normalizeCountryCode(params.country);
  const channelMode: ChannelMode = params.channelMode === 'all' ? 'all' : 'native';
  const { supportedCurrencies } = getMerchantCapabilities(params.env);

  // Case 1: Explicit NGN (either NG visitor or Nigerian on VPN who toggled to NGN)
  if (params.requestedCurrency === 'NGN') {
    if (channelMode === 'all') {
      return dedupeAttempts([
        {
          currency: 'NGN',
          channels: ['card', 'bank_transfer', 'ussd', 'bank'],
          reason: 'ng_all_methods',
        },
        {
          currency: 'NGN',
          channels: undefined,
          reason: 'ng_dashboard_default',
        },
      ]);
    }
    return dedupeAttempts([
      {
        currency: 'NGN',
        channels: ['bank_transfer'],
        reason: 'ng_direct_bank_transfer',
      },
      {
        currency: 'NGN',
        channels: ['bank_transfer', 'card', 'ussd', 'bank'],
        reason: 'ng_bank_transfer_fallback_all',
      },
      {
        currency: 'NGN',
        channels: undefined,
        reason: 'ng_dashboard_default',
      },
    ]);
  }

  // Case 2: Non-NG Paystack native rail ONLY when merchant supports that country's local currency
  const rail = COUNTRY_NATIVE_RAILS[country];
  if (rail && country !== 'NG' && supportedCurrencies.has(rail.localCurrency)) {
    const localAttempts: PaystackInitAttempt[] =
      channelMode === 'all'
        ? [
            {
              currency: rail.localCurrency,
              channels: rail.allChannels,
              reason: `${country.toLowerCase()}_all_methods`,
            },
            {
              currency: rail.localCurrency,
              channels: ['card'],
              reason: `${country.toLowerCase()}_card_fallback`,
            },
            {
              currency: rail.localCurrency,
              channels: undefined,
              reason: `${country.toLowerCase()}_dashboard_default`,
            },
          ]
        : [
            {
              currency: rail.localCurrency,
              channels: rail.nativeChannels,
              reason: `${country.toLowerCase()}_native_rail`,
            },
            {
              currency: rail.localCurrency,
              channels: rail.allChannels,
              reason: `${country.toLowerCase()}_native_fallback_all`,
            },
            {
              currency: rail.localCurrency,
              channels: ['card'],
              reason: `${country.toLowerCase()}_card_fallback`,
            },
            {
              currency: rail.localCurrency,
              channels: undefined,
              reason: `${country.toLowerCase()}_dashboard_default`,
            },
          ];

    // Append safe USD -> NGN international card/wallet fallbacks if local currency isn't enabled on Paystack
    if (supportedCurrencies.has('USD')) {
      localAttempts.push(
        {
          currency: 'USD',
          channels: ['card', 'apple_pay', 'google_pay'],
          reason: 'intl_usd_card_wallets',
        },
        {
          currency: 'USD',
          channels: ['card', 'apple_pay'],
          reason: 'intl_usd_card_apple_pay',
        },
        {
          currency: 'USD',
          channels: ['card'],
          reason: 'intl_usd_card_only',
        },
      );
    }
    localAttempts.push(
      {
        currency: 'NGN',
        channels: ['card', 'apple_pay', 'google_pay'],
        reason: 'intl_ngn_fallback_card_wallets',
      },
      {
        currency: 'NGN',
        channels: ['card', 'apple_pay'],
        reason: 'intl_ngn_fallback_card_apple_pay',
      },
      {
        currency: 'NGN',
        channels: ['card'],
        reason: 'intl_ngn_fallback_card_only',
      },
    );

    return dedupeAttempts(localAttempts);
  }

  // Case 3: International / USD (never includes Nigerian bank_transfer or ussd!)
  // When PAYSTACK_SUPPORTED_CURRENCIES omits USD (e.g. Nigeria Starter settled in NGN),
  // skip the wasted USD 403 round-trip and jump straight to NGN card/Apple Pay/Google Pay.
  const intlAttempts: PaystackInitAttempt[] = [];
  if (supportedCurrencies.has('USD')) {
    intlAttempts.push(
      {
        currency: 'USD',
        channels: ['card', 'apple_pay', 'google_pay'],
        reason: 'intl_usd_card_wallets',
      },
      {
        currency: 'USD',
        channels: ['card', 'apple_pay'],
        reason: 'intl_usd_card_apple_pay',
      },
      {
        currency: 'USD',
        channels: ['card'],
        reason: 'intl_usd_card_only',
      },
    );
  }
  intlAttempts.push(
    {
      currency: 'NGN',
      channels: ['card', 'apple_pay', 'google_pay'],
      reason: 'intl_ngn_fallback_card_wallets',
    },
    {
      currency: 'NGN',
      channels: ['card', 'apple_pay'],
      reason: 'intl_ngn_fallback_card_apple_pay',
    },
    {
      currency: 'NGN',
      channels: ['card'],
      reason: 'intl_ngn_fallback_card_only',
    },
  );
  return dedupeAttempts(intlAttempts);
}

export function isPaystackCurrencyError(
  status: number,
  message: string | undefined,
  code?: string,
): boolean {
  if (status >= 500 || status === 401) return false;
  const normalizedCode = (code ?? '').toLowerCase();
  if (normalizedCode === 'unsupported_currency' || normalizedCode === 'invalid_currency') {
    return true;
  }
  const msg = (message ?? '').toLowerCase();
  return (
    msg.includes('currency not supported') ||
    msg.includes('unsupported currency') ||
    msg.includes('invalid currency') ||
    (msg.includes('currency') && msg.includes('not available'))
  );
}

export function isPaystackChannelError(
  status: number,
  message: string | undefined,
  code?: string,
): boolean {
  if (status >= 500 || status === 401) return false;
  const normalizedCode = (code ?? '').toLowerCase();
  if (normalizedCode === 'invalid_channel' || normalizedCode === 'no_active_channels') {
    return true;
  }
  const msg = (message ?? '').toLowerCase();
  return (
    msg.includes('no active channel') ||
    msg.includes('invalid channel') ||
    msg.includes('channel not') ||
    (msg.includes('channel') &&
      (msg.includes('unavailable') ||
        msg.includes('disabled') ||
        msg.includes('not enabled') ||
        msg.includes('not supported')))
  );
}

export function isPaystackDuplicateRefError(status: number, message: string | undefined): boolean {
  if (status >= 500 || status === 401 || status === 403) return false;
  const msg = (message ?? '').toLowerCase();
  return msg.includes('duplicate') && msg.includes('reference');
}
