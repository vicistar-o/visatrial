import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2, Lock, Mail, Play, Square, X } from 'lucide-react';
import {
  MONEY_STAKES_LABEL,
  type ChannelMode,
  type CurrencyCode,
  type FreeTurnResult,
  type GeoPricing,
  type IntakeProfile,
} from '../types/visatrial';
import { evaluateContradictions } from '../lib/contradictions';
import { diagnoseFreezeTurn } from '../lib/routing';
import { initPayment, submitLead, verifyPayment } from '../lib/api';
import { launchPaystackCheckout } from '../lib/paystack';
import {
  clearPendingPayment,
  getOrCreateAnonymousSessionId,
  getRefCode,
  ramAudioStore,
  savePendingPayment,
  saveUserEmail,
} from '../lib/storage';
import type { EmbassyAudioPlayer } from '../lib/audioRecorder';
import { trackEvent } from '../lib/telemetry';

interface FreezePaywallModalProps {
  intake: IntakeProfile;
  freeTurns: FreeTurnResult[];
  geo: GeoPricing | null;
  currency: CurrencyCode;
  initialEmail: string;
  audioPlayer: EmbassyAudioPlayer;
  checkoutOpen?: boolean;
  initialPendingRef?: string | null;
  initialError?: string | null;
  onCheckoutOpenChange?: (open: boolean) => void;
  onCancelPending?: () => void;
  onStartOver?: () => void;
  onCurrencyChange: (currency: CurrencyCode) => void;
  onPaid: (email: string, sessionId: string) => void;
}

export function FreezePaywallModal({
  intake,
  freeTurns,
  geo,
  currency,
  initialEmail,
  audioPlayer,
  checkoutOpen: controlledCheckoutOpen,
  initialPendingRef = null,
  initialError = null,
  onCheckoutOpenChange,
  onCancelPending,
  onStartOver,
  onCurrencyChange,
  onPaid,
}: FreezePaywallModalProps) {
  const [internalCheckoutOpen, setInternalCheckoutOpen] = useState(false);
  const checkoutOpen = controlledCheckoutOpen ?? internalCheckoutOpen;
  const setCheckoutOpen = (open: boolean) => {
    if (onCheckoutOpenChange) {
      onCheckoutOpenChange(open);
    } else {
      setInternalCheckoutOpen(open);
    }
  };

  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [pendingRef, setPendingRef] = useState<string | null>(initialPendingRef);
  const [playingReplay, setPlayingReplay] = useState(false);

  // Clear checkout overlay state if hardware Back asks to close an external overlay or on bfcache return
  useEffect(() => {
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
  }, []);

  // Save-for-later email lead flow (only on Freeze Card)
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadEmail, setLeadEmail] = useState(initialEmail);
  const [leadSaving, setLeadSaving] = useState(false);
  const [leadSaved, setLeadSaved] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);

  const contradiction = useMemo(() => evaluateContradictions(intake), [intake]);
  const q2Turn = freeTurns.find((t) => t.turnNumber === 2);
  const q3Turn = freeTurns.find((t) => t.turnNumber === 3);

  const diagnosis = useMemo(() => diagnoseFreezeTurn(q2Turn, q3Turn), [q2Turn, q3Turn]);

  const replayBlob =
    ramAudioStore.getBlob(diagnosis.turnNumber) ??
    ramAudioStore.getBlob(2) ??
    ramAudioStore.getBlob(3);
  const replayTurn =
    (diagnosis.turnNumber === 3 ? q3Turn : q2Turn) ?? q2Turn ?? q3Turn;
  const canReplayVoice = Boolean(replayBlob) && replayTurn?.inputMode !== 'silent';

  const usdPrice = geo?.pricing.step1.usd ?? 4.99;
  const ngnPrice = geo?.pricing.step1.ngn ?? 4900;
  const priceLabel =
    currency === 'NGN' ? `₦${ngnPrice.toLocaleString()}` : `$${usdPrice.toFixed(2)}`;
  const altCurrency: CurrencyCode = currency === 'NGN' ? 'USD' : 'NGN';
  const altPriceLabel =
    altCurrency === 'NGN' ? `₦${ngnPrice.toLocaleString()}` : `$${usdPrice.toFixed(2)}`;

  const stakesDisplay =
    intake.visaType === 'b1b2' && intake.moneyStakes === '535'
      ? '$500+'
      : MONEY_STAKES_LABEL[intake.moneyStakes];

  const handlePlayReplay = async () => {
    if (!replayBlob) return;
    if (playingReplay) {
      audioPlayer.stopActive();
      setPlayingReplay(false);
      return;
    }
    setPlayingReplay(true);
    trackEvent('heard_voice_replay', { turn: diagnosis.turnNumber });
    try {
      await audioPlayer.playBlob(replayBlob, 4);
    } catch {
      // Ignore playback interruption.
    } finally {
      setPlayingReplay(false);
    }
  };

  const runVerify = async (reference: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await verifyPayment(reference);
      if (result.verified) {
        document.documentElement.removeAttribute('data-checkout-open');
        const verifiedEmail = result.user.email || email.trim().toLowerCase();
        saveUserEmail(verifiedEmail);
        clearPendingPayment();
        setPendingRef(null);
        trackEvent(
          'payment_verified',
          { plan: 'step1_continue', currency, email: verifiedEmail, reference },
          { sessionId: result.sessionId, flushNow: true },
        );
        onPaid(verifiedEmail, result.sessionId);
      } else {
        setError('Payment not confirmed yet. Tap below to check again shortly.');
      }
    } catch (err) {
      trackEvent('checkout_error', { stage: 'verify', message: err instanceof Error ? err.message : 'unknown' });
      setError(err instanceof Error ? err.message : 'Unable to verify payment.');
    } finally {
      setBusy(false);
    }
  };

  const startCheckout = async (channelMode: ChannelMode = 'native') => {
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError('Enter a valid email address so your transcript and report are saved.');
      return;
    }

    setBusy(true);
    setError(null);
    saveUserEmail(cleaned);
    trackEvent(
      'submitted_checkout_email',
      { plan: 'step1_continue', currency, channelMode, email: cleaned },
      { flushNow: true },
    );

    try {
      const init = await initPayment({
        email: cleaned,
        plan: 'step1_continue',
        currency,
        channelMode,
        anonymousSessionId: getOrCreateAnonymousSessionId(),
        intake,
        refCode: getRefCode() ?? undefined,
      });

      setPendingRef(init.reference);
      savePendingPayment({
        pendingRef: init.reference,
        email: cleaned,
        plan: 'step1_continue',
      });
      trackEvent(
        'payment_init',
        { plan: 'step1_continue', provider: init.provider, currency: init.currency, channelMode, reference: init.reference },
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
            trackEvent('closed_checkout', { provider: 'paystack', plan: 'step1_continue' });
            setBusy(false);
          },
          onError: (msg) => {
            trackEvent('checkout_error', { stage: 'paystack_popup', message: msg });
            setError(msg);
            setBusy(false);
          },
        });
        return;
      }

      // Sandbox mode: complete verification immediately so flow runs end-to-end.
      await runVerify(init.reference);
    } catch (err) {
      document.documentElement.removeAttribute('data-checkout-open');
      trackEvent('checkout_error', { stage: 'init', message: err instanceof Error ? err.message : 'unknown' });
      setError(err instanceof Error ? err.message : 'Checkout failed. Please try again.');
      setBusy(false);
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    await startCheckout('native');
  };

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = leadEmail.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setLeadError('Enter a valid email address.');
      return;
    }

    setLeadSaving(true);
    setLeadError(null);
    try {
      await submitLead({
        email: cleaned,
        anonymousSessionId: getOrCreateAnonymousSessionId(),
        intake,
        riskFlag: contradiction.code,
        appointmentWindow: intake.appointmentWindow,
      });
      saveUserEmail(cleaned);
      trackEvent('saved_lead', { email: cleaned, riskFlag: contradiction.code }, { flushNow: true });
      setLeadSaved(true);
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Could not save right now.');
    } finally {
      setLeadSaving(false);
    }
  };

  // Stage 2: Focused OLED Checkout Bottom Sheet
  if (checkoutOpen) {
    return (
      <div
        className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 backdrop-blur-[4px] sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Resume embassy interview checkout"
      >
        <div className="fade-up w-full max-w-md rounded-t-3xl border border-white/[0.1] bg-[#101013] p-6 font-sans text-[#F5F5F7] shadow-[0_-16px_50px_rgba(0,0,0,0.85),inset_0_1px_0_0_rgba(255,255,255,0.07)] sm:rounded-2xl md:max-w-lg md:p-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[22px] leading-tight font-bold tracking-[-0.03em] text-white">
                Resume your interview at Q4
              </h2>
              <p className="mt-1.5 text-[14px] leading-[1.45] text-[#8E8E93]">
                Enter your email to save your transcript and full 214(b) correction report. The officer resumes right at Q4.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setError(null);
                trackEvent('closed_checkout', { source: 'ui_x', plan: 'step1_continue' });
                setCheckoutOpen(false);
              }}
              aria-label="Back to freeze summary"
              className="rounded-xl border border-white/[0.08] bg-white/[0.04] p-2 text-[#8E8E93] transition-colors hover:text-white disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handlePay} className="mt-5 space-y-3.5">
            <div>
              <label
                htmlFor="checkout-email"
                className="mb-1.5 block text-[12px] font-medium text-[#A1A1AA]"
              >
                Email for your debrief report
              </label>
              <input
                id="checkout-email"
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@email.com"
                autoComplete="email"
                className="h-12 w-full rounded-xl border border-white/[0.1] bg-[#08080A] px-3.5 text-[15px] text-white placeholder:text-[#636366] focus:border-white/30 focus:outline-none"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-red-500/40 bg-red-950/35 px-3.5 py-2.5 text-[13px] text-red-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Unlocking Q4–Q6...</span>
                </>
              ) : (
                <>
                  <span>Pay {priceLabel} · Continue</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </>
              )}
            </button>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 text-[12px] text-[#8E8E93]">
              <Lock className="h-3 w-3 text-[#71717A]" />
              <span>
                {currency === 'NGN'
                  ? 'Instant bank transfer · One-time · Instant unlock'
                  : 'Card, Apple Pay & Google Pay · One-time · Instant unlock'}
              </span>
            </div>

            {currency === 'USD' && geo?.usdDirectSupported === false && (
              <p className="text-center text-[11px] text-[#71717A]">
                Processed as ₦{ngnPrice.toLocaleString()} NGN · auto-converted by your card
              </p>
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
              <p className="text-center font-mono text-[10px] text-amber-400/80">
                Sandbox checkout enabled
              </p>
            )}

            {pendingRef && !busy && (
              <div className="flex flex-col items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => runVerify(pendingRef)}
                  className="block w-full rounded-xl border border-amber-500/35 bg-amber-500/10 py-2.5 text-center text-[13px] font-semibold text-amber-300 transition-colors hover:bg-amber-500/15"
                >
                  I already paid · Check again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearPendingPayment();
                    setPendingRef(null);
                    setError(null);
                    onCancelPending?.();
                  }}
                  className="text-[11.5px] text-[#636366] transition-colors hover:text-[#A1A1AA]"
                >
                  Cancel pending check
                </button>
              </div>
            )}
          </form>

          {/* Subtle alternate-method & VPN currency links at the very bottom */}
          <div className="mt-5 space-y-2 border-t border-white/[0.06] pt-3.5 text-center">
            {currency === 'NGN' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void startCheckout('all')}
                className="block w-full text-[11.5px] text-[#8E8E93] transition-colors hover:text-white disabled:opacity-40"
              >
                {geo?.allMethodsToggleLabel || 'Prefer card or USSD? Pay with all methods'}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onCurrencyChange(altCurrency)}
              className="text-[11.5px] text-[#636366] transition-colors hover:text-[#A1A1AA] disabled:opacity-40"
            >
              Using a VPN? Pay in {altCurrency} ({altPriceLabel})
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Stage 1: Compact, High-Converting Freeze Card
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Officer unconvinced"
    >
      <div className="fade-up my-auto w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#101013]/95 p-5 font-sans text-[#F5F5F7] shadow-[0_24px_60px_rgba(0,0,0,0.8),inset_0_1px_0_0_rgba(255,255,255,0.06)] md:max-w-lg md:p-7">
        {/* Top Status Pill */}
        <div className="inline-flex items-center gap-2 rounded-full border border-red-500/35 bg-red-950/40 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-red-200">
          <span className="rec-dot h-2 w-2 rounded-full bg-[#EF4444]" />
          <span>
            OFFICER UNCONVINCED · <span className="font-mono">214(B)</span> FLAG
          </span>
        </div>

        <h2 className="mt-3.5 text-[25px] leading-[1.12] font-bold tracking-[-0.03em] text-white">
          The officer didn&apos;t buy that.
        </h2>

        {/* Box 1: Single honest, dynamic voice/answer diagnosis (zero duplicate lines) */}
        <div className="mt-4 overflow-hidden rounded-xl border border-white/[0.08] bg-[#08080A] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[#A1A1AA]">
              {diagnosis.headerLabel}
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                diagnosis.isAlert
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-white/[0.1] bg-white/[0.05] text-[#D4D4D8]'
              }`}
            >
              {diagnosis.statLabel}
            </span>
          </div>

          {canReplayVoice && (
            <div className="mt-2.5">
              <button
                type="button"
                onClick={handlePlayReplay}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.05] px-2.5 py-1.5 text-[11.5px] font-medium text-[#F5F5F7] transition-colors hover:border-white/25"
              >
                {playingReplay ? (
                  <>
                    <Square className="h-2.5 w-2.5 fill-current text-[#EF4444]" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="h-2.5 w-2.5 fill-current" />
                    <span>Hear 4s of your answer</span>
                  </>
                )}
              </button>
            </div>
          )}

          <p className="mt-2.5 text-[13.5px] leading-[1.45] text-[#E4E4E7]">
            {diagnosis.message}
          </p>
        </div>

        {/* Profile Flag Card (2 crisp lines max) */}
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] px-3.5 py-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-amber-400">
            {contradiction.flagTitle}
          </p>
          <p className="mt-1 text-[13px] leading-[1.45] text-[#E4E4E7]">
            {contradiction.flagDetail}
          </p>
        </div>

        {/* Direct Outcome Bridge Copy */}
        <p className="mt-4 text-[14px] leading-[1.5] text-[#A1A1AA]">
          Don&apos;t walk into the real embassy guessing. He has 3 harder follow-ups waiting right now. Survive them here before{' '}
          <span className="font-semibold text-white">{stakesDisplay}</span> is on the line.
        </p>

        {/* Primary Single-Line Outcome CTA */}
        <div className="mt-5">
          <button
            type="button"
            onClick={() => {
              trackEvent('opened_checkout', { currency, plan: 'step1_continue', visaType: intake.visaType }, { flushNow: true });
              setCheckoutOpen(true);
            }}
            className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-4 text-[14.5px] font-semibold whitespace-nowrap text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
          >
            <span>Survive the embassy · {priceLabel}</span>
            <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </button>

          <p className="mt-2.5 text-center text-[12px] text-[#8E8E93]">
            One-time · No subscription · Resumes right at Q4
          </p>
        </div>

        {/* Quiet Save-to-Email Escape Link */}
        <div className="mt-4 border-t border-white/[0.06] pt-3 text-center">
          {!leadOpen ? (
            <div className="flex items-center justify-center gap-3 text-[12px] text-[#636366]">
              <button
                type="button"
                onClick={() => {
                  setLeadEmail(email);
                  setLeadOpen(true);
                }}
                className="transition-colors hover:text-[#A1A1AA]"
              >
                Not ready? Email my risk file
              </button>
              {onStartOver && (
                <>
                  <span className="text-[#27272A]">·</span>
                  <button
                    type="button"
                    onClick={onStartOver}
                    className="transition-colors hover:text-[#A1A1AA]"
                  >
                    Start a new test
                  </button>
                </>
              )}
            </div>
          ) : leadSaved ? (
            <p className="inline-flex items-center gap-1.5 text-[12px] text-[#10B981]">
              <Mail className="h-3.5 w-3.5" />
              <span>Risk file saved for {leadEmail}.</span>
            </p>
          ) : (
            <form onSubmit={handleLeadSubmit} className="space-y-2 text-left">
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={leadEmail}
                  onChange={(e) => setLeadEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-white/[0.1] bg-[#08080A] px-3 text-[13px] text-white placeholder:text-[#636366] focus:border-white/30 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={leadSaving}
                  className="h-10 shrink-0 rounded-xl border border-white/[0.1] bg-[#16161A] px-3.5 text-[12.5px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25 disabled:opacity-50"
                >
                  {leadSaving ? 'Saving...' : 'Save'}
                </button>
              </div>
              {leadError && (
                <p className="text-[11.5px] text-red-300">{leadError}</p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
