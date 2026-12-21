import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import type {
  CurrencyCode,
  GeoPricing,
  IntakeProfile,
  VerdictReport,
} from '../types/visatrial';
import { MONEY_STAKES_LABEL } from '../types/visatrial';
import { initPayment, verifyPayment } from '../lib/api';
import { getOrCreateAnonymousSessionId, getRefCode } from '../lib/storage';

declare global {
  interface Window {
    PaystackPop?: {
      setup: (config: {
        key: string;
        email: string;
        amount: number;
        currency: string;
        ref: string;
        callback: (response: { reference: string }) => void;
        onClose: () => void;
      }) => { openIframe: () => void };
    };
  }
}

interface RealityCheckScreenProps {
  verdict: VerdictReport;
  intake: IntakeProfile;
  email: string;
  currency: CurrencyCode;
  geo: GeoPricing | null;
  sessionId: string | null;
  onCurrencyChange: (currency: CurrencyCode) => void;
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
  onCurrencyChange,
  onUpgraded,
  onGoToDashboard,
}: RealityCheckScreenProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRef, setPendingRef] = useState<string | null>(null);

  const moneyStakesLabel = MONEY_STAKES_LABEL[intake.moneyStakes];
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
        setPendingRef(null);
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

  const handleCheckout = async () => {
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
        anonymousSessionId: getOrCreateAnonymousSessionId(),
        intake,
        refCode: getRefCode() ?? undefined,
        sessionId: sessionId ?? undefined,
      });

      setPendingRef(init.reference);

      if (init.provider === 'paystack' && init.paystackPublicKey && window.PaystackPop) {
        const handler = window.PaystackPop.setup({
          key: init.paystackPublicKey,
          email: init.email,
          amount: init.amountMinor,
          currency: init.currency,
          ref: init.reference,
          callback: (resp) => {
            void runVerify(resp.reference || init.reference);
          },
          onClose: () => {
            setBusy(false);
          },
        });
        handler.openIframe();
        return;
      }

      // Sandbox / instant verification path
      await runVerify(init.reference);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start checkout.');
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#090B0E] px-5 py-12 text-[#E6EDF3]">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-between">
        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
          <span>SCORE: {verdict.readiness_score} / 100</span>
          <div className="inline-flex rounded border border-[#1E2530] bg-[#11151C] p-0.5">
            {(['USD', 'NGN'] as CurrencyCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onCurrencyChange(code)}
                className={`rounded px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  currency === code
                    ? 'bg-[#181E27] text-[#E6EDF3]'
                    : 'text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                {code === 'NGN' ? '₦ NGN' : '$ USD'}
              </button>
            ))}
          </div>
        </div>

        <div className="fade-up my-16 space-y-6">
          <h1 className="text-[40px] leading-[1.06] font-bold tracking-tight text-[#E6EDF3] sm:text-[48px]">
            {isStrongScore ? 'Not yet.' : 'Honestly? No.'}
          </h1>

          {isStrongScore ? (
            <p className="text-[16px] leading-[1.7] text-[#8B949E]">
              You handled the basic questions fine, but you haven&apos;t dealt with a hostile officer cutting you off on your sponsor and return ties yet. 1 in 3 booths is an impatient officer who looks for contradictions. Don&apos;t risk {moneyStakesLabel} on luck.
            </p>
          ) : (
            <p className="text-[16px] leading-[1.7] text-[#8B949E]">
              That was just the beginning. We fixed a few answers today, sure—but the way you&apos;re answering right now? When you actually stand at that embassy window, you&apos;re probably going to freeze up, get rejected, and lose your {moneyStakesLabel}. Don&apos;t walk in there hoping you get lucky. Go through the full training so we can hit you with every follow-up and coach every answer until you don&apos;t slip up.
            </p>
          )}
        </div>

        <div className="space-y-4">
          {geo?.paymentMode === 'sandbox' && (
            <div className="inline-flex items-center gap-1.5 rounded border border-[#D97706]/30 bg-[#D97706]/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#D97706]">
              <ShieldCheck className="h-3 w-3" />
              <span>Test checkout mode — instant unlock</span>
            </div>
          )}

          {error && (
            <p className="rounded border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2 font-mono text-[11px] text-[#FCA5A5]">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleCheckout}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-5 py-4 text-[15px] font-semibold text-[#090B0E] transition-colors hover:bg-white disabled:opacity-60"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <span>Start full training — {priceLabel}</span>
            )}
          </button>

          <p className="text-center text-[12px] leading-relaxed text-[#8B949E]">
            8 full interviews with strict &amp; impatient officers. We correct every answer until you&apos;re actually ready.
          </p>

          {pendingRef && !busy && (
            <button
              type="button"
              onClick={() => runVerify(pendingRef)}
              className="block w-full py-1.5 text-center font-mono text-[11px] text-[#D97706] underline underline-offset-4"
            >
              I already paid — Verify now
            </button>
          )}

          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={onGoToDashboard}
              className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8B949E] transition-colors hover:text-[#E6EDF3]"
            >
              Go to my dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
