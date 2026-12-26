import { useEffect, useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import {
  MONEY_STAKES_LABEL,
  type ChannelMode,
  type CurrencyCode,
  type GeoPricing,
  type IntakeProfile,
  type VerdictReport,
} from '../types/visatrial';
import { initPayment, verifyPayment } from '../lib/api';
import { launchPaystackCheckout } from '../lib/paystack';
import {
  clearPendingPayment,
  getOrCreateAnonymousSessionId,
  getRefCode,
  savePendingPayment,
} from '../lib/storage';
import { trackEvent } from '../lib/telemetry';

interface RealityCheckScreenProps {
  verdict: VerdictReport;
  intake: IntakeProfile;
  email: string;
  currency: CurrencyCode;
  geo: GeoPricing | null;
  sessionId: string | null;
  onCurrencyChange?: (currency: CurrencyCode) => void;
  onUpgraded: (email: string) => void;
  onGoToDashboard: () => void;
}

export function RealityCheckScreen({
  verdict,
  intake,
  email,
  currency,
  geo,
  sessionId,
  onUpgraded,
  onGoToDashboard,
}: RealityCheckScreenProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRef, setPendingRef] = useState<string | null>(null);

  useEffect(() => {
    trackEvent('viewed_reality_check', { score: verdict.readiness_score, isStrong: verdict.readiness_score >= 75 });
    const onCloseOverlay = () => {
      document.documentElement.removeAttribute('data-checkout-open');
      setBusy(false);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        onCloseOverlay();
      }
    };
    window.addEventListener('vt:close-checkout-overlay', onCloseOverlay);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('vt:close-checkout-overlay', onCloseOverlay);
      window.removeEventListener('pageshow', onPageShow);
      document.documentElement.removeAttribute('data-checkout-open');
    };
  }, [verdict.readiness_score]);

  const moneyStakesLabel =
    intake.visaType === 'b1b2' && intake.moneyStakes === '535'
      ? '$500+'
      : MONEY_STAKES_LABEL[intake.moneyStakes];
  const isStrongScore = verdict.readiness_score >= 75;

  const usdPrice = geo?.pricing.step2.usd ?? 14.99;
  const ngnPrice = geo?.pricing.step2.ngn ?? 14900;
  const priceLabel =
    currency === 'NGN' ? `₦${ngnPrice.toLocaleString()}` : `$${usdPrice.toFixed(2)}`;

  const runVerify = async (reference: string) => {
    setBusy(true);
    setError(null);
    try {
      const verified = await verifyPayment(reference);
      if (verified.verified) {
        document.documentElement.removeAttribute('data-checkout-open');
        clearPendingPayment();
        setPendingRef(null);
        trackEvent(
          'payment_verified',
          { plan: 'step2_full_training', currency, email: verified.user.email || email, reference },
          { sessionId: sessionId ?? verified.sessionId, flushNow: true },
        );
        onUpgraded(verified.user.email || email);
      } else {
        setError('Payment verification is still pending. Try again in a moment.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = async (channelMode: ChannelMode = 'native') => {
    if (!email.trim()) {
      setError('Enter your email from the dashboard to continue.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const init = await initPayment({
        email: email.trim().toLowerCase(),
        plan: 'step2_full_training',
        currency,
        channelMode,
        anonymousSessionId: getOrCreateAnonymousSessionId(),
        intake,
        refCode: getRefCode() ?? undefined,
        sessionId: sessionId ?? undefined,
      });

      setPendingRef(init.reference);
      savePendingPayment({
        pendingRef: init.reference,
        email: email.trim().toLowerCase(),
        plan: 'step2_full_training',
      });

      trackEvent(
        'payment_init',
        { plan: 'step2_full_training', provider: init.provider, currency: init.currency, channelMode, reference: init.reference },
        { flushNow: true },
      );

      if (init.provider === 'korapay' && init.checkoutUrl) {
        document.documentElement.setAttribute('data-checkout-open', 'true');
        window.location.href = init.checkoutUrl;
        return;
      }

      if (init.provider === 'paystack') {
        await launchPaystackCheckout({
          accessCode: init.accessCode,
          checkoutUrl: init.checkoutUrl,
          reference: init.reference,
          onSuccess: (ref) => {
            void runVerify(ref || init.reference);
          },
          onCancel: () => {
            trackEvent('closed_checkout', { provider: 'paystack', plan: 'step2_full_training' });
            setBusy(false);
          },
          onError: (msg) => {
            setError(msg);
            setBusy(false);
          },
        });
        return;
      }

      // Sandbox / instant verification path
      await runVerify(init.reference);
    } catch (err) {
      document.documentElement.removeAttribute('data-checkout-open');
      setError(err instanceof Error ? err.message : 'Unable to start checkout.');
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#050507] px-5 py-10 font-sans text-[#F5F5F7] md:px-8 md:py-14">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-between md:max-w-2xl lg:max-w-3xl lg:justify-center lg:gap-12">
        {/* Clean Minimal Score Header (No Currency Toggle) */}
        <div className="font-mono text-[11px] uppercase tracking-[0.14em]">
          <span className="text-[#71717A]">SCORE · </span>
          <span
            className={`font-semibold ${
              isStrongScore ? 'text-[#F59E0B]' : 'text-[#EF4444]'
            }`}
          >
            {verdict.readiness_score} / 100
          </span>
        </div>

        {/* Centerpiece Copy */}
        <div className="fade-up my-12 space-y-6 lg:my-0 lg:space-y-8">
          <h1 className="text-[42px] leading-[1.05] font-bold tracking-[-0.03em] text-white sm:text-[48px] md:text-[56px] lg:text-[66px]">
            {isStrongScore ? 'Not yet.' : 'Honestly? No.'}
          </h1>

          {isStrongScore ? (
            <div className="space-y-4 text-[16px] leading-relaxed text-[#D1D1D6] md:text-[17.5px] lg:max-w-2xl lg:text-[18.5px]">
              <p>
                You handled a standard officer well. Problem is, you don&apos;t pick who&apos;s behind the glass.
              </p>
              <p>
                Roughly 1 in 3 embassy windows is a hostile officer who cuts you off mid-sentence and hunts contradictions in your sponsor and return ties. Don&apos;t risk{' '}
                <span className="font-semibold text-white">{moneyStakesLabel}</span> hoping you draw an easy window.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-[16px] leading-relaxed text-[#D1D1D6] md:text-[17.5px] lg:max-w-2xl lg:text-[18.5px]">
              <p>
                That was just the beginning. We fixed a few answers today, sure, but the way you&apos;re answering right now? When you stand at that embassy glass, you&apos;re probably going to freeze up, get rejected, and lose your{' '}
                <span className="font-semibold text-white">{moneyStakesLabel}</span>.
              </p>
              <p>
                Don&apos;t walk in there hoping you get lucky. Go through the full training so we can hit you with every follow-up and coach every answer until you don&apos;t slip up.
              </p>
            </div>
          )}
        </div>

        {/* Bottom CTA & Quiet Escape */}
        <div className="space-y-3.5 md:max-w-md">
          {error && (
            <p className="rounded-xl border border-red-500/40 bg-red-950/35 px-3.5 py-2.5 text-[13px] text-red-200">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCheckout('native')}
            className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-60"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <>
                <span>Start full training · {priceLabel}</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </button>

          <p className="text-center text-[12.5px] leading-relaxed text-[#8E8E93]">
            8 full interviews with strict &amp; impatient officers. One-time, no subscription.
          </p>

          {currency === 'USD' && geo?.usdDirectSupported === false && (
            <p className="text-center text-[11px] text-[#71717A]">
              Processed as ₦{ngnPrice.toLocaleString()} NGN · auto-converted by your card
            </p>
          )}

          {currency === 'NGN' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCheckout('all')}
              className="block w-full text-center text-[11.5px] text-[#71717A] transition-colors hover:text-[#D4D4D8] disabled:opacity-40"
            >
              {geo?.allMethodsToggleLabel || 'Prefer card or USSD? Pay with all methods'}
            </button>
          )}

          <p className="text-center text-[11px] leading-relaxed text-[#636366]">
            By paying, you agree to our{' '}
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#A1A1AA]"
            >
              Terms &amp; Conditions
            </a>
            ,{' '}
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#A1A1AA]"
            >
              Privacy Policy
            </a>
            , and{' '}
            <a
              href="/refund-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#A1A1AA]"
            >
              Cancellation &amp; Refund Policy
            </a>
            .
          </p>

          {geo?.paymentMode === 'sandbox' && (
            <p className="text-center font-mono text-[10px] text-amber-400/75">
              Sandbox checkout enabled
            </p>
          )}

          {pendingRef && !busy && (
            <button
              type="button"
              onClick={() => runVerify(pendingRef)}
              className="block w-full py-1 text-center text-[13px] font-medium text-amber-400 transition-colors hover:text-amber-300"
            >
              Already paid? Verify now
            </button>
          )}

          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={onGoToDashboard}
              className="text-xs text-[#636366] transition-colors hover:text-[#A1A1AA]"
            >
              Go to my dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
