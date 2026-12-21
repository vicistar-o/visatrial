import { useMemo, useState } from 'react';
import { Loader2, Mail, Play, ShieldAlert, ShieldCheck, Square } from 'lucide-react';
import type {
  CurrencyCode,
  CutOffDecision,
  FreeTurnResult,
  GeoPricing,
  IntakeProfile,
} from '../types/visatrial';
import { MONEY_STAKES_LABEL } from '../types/visatrial';
import { evaluateContradictions } from '../lib/contradictions';
import { initPayment, submitLead, verifyPayment } from '../lib/api';
import {
  getOrCreateAnonymousSessionId,
  getRefCode,
  ramAudioStore,
  saveUserEmail,
} from '../lib/storage';
import { EmbassyAudioPlayer } from '../lib/audioRecorder';

interface FreezePaywallModalProps {
  intake: IntakeProfile;
  freeTurns: FreeTurnResult[];
  cutOff: CutOffDecision;
  geo: GeoPricing | null;
  currency: CurrencyCode;
  initialEmail: string;
  audioPlayer: EmbassyAudioPlayer;
  onCurrencyChange: (currency: CurrencyCode) => void;
  onPaid: (email: string, sessionId: string) => void;
}

export function FreezePaywallModal({
  intake,
  freeTurns,
  cutOff,
  geo,
  currency,
  initialEmail,
  audioPlayer,
  onCurrencyChange,
  onPaid,
}: FreezePaywallModalProps) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRef, setPendingRef] = useState<string | null>(null);
  const [playingReplay, setPlayingReplay] = useState(false);

  // Save-for-later email lead flow
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadEmail, setLeadEmail] = useState(initialEmail);
  const [leadSaving, setLeadSaving] = useState(false);
  const [leadSaved, setLeadSaved] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);

  const contradiction = useMemo(() => evaluateContradictions(intake), [intake]);
  const q2Turn = freeTurns.find((t) => t.turnNumber === 2) ?? freeTurns[freeTurns.length - 1];
  const q2Hesitation = q2Turn ? q2Turn.hesitationSeconds : 0;
  const q2Blob = ramAudioStore.getBlob(2);
  const isSilentQ2 = !q2Blob || q2Turn?.inputMode === 'silent';

  const usdPrice = geo?.pricing.step1.usd ?? 4.99;
  const ngnPrice = geo?.pricing.step1.ngn ?? 4900;
  const priceLabel =
    currency === 'NGN' ? `₦${ngnPrice.toLocaleString()}` : `$${usdPrice.toFixed(2)}`;

  const handlePlayQ2 = async () => {
    if (!q2Blob) return;
    if (playingReplay) {
      audioPlayer.stopActive();
      setPlayingReplay(false);
      return;
    }
    setPlayingReplay(true);
    try {
      await audioPlayer.playBlob(q2Blob, 4);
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
        const verifiedEmail = result.user.email || email.trim().toLowerCase();
        saveUserEmail(verifiedEmail);
        setPendingRef(null);
        onPaid(verifiedEmail, result.sessionId);
      } else {
        setError('Payment not confirmed yet. Tap verify again shortly.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify payment.');
    } finally {
      setBusy(false);
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError('Enter a valid email address so your transcript and debrief are saved.');
      return;
    }

    setBusy(true);
    setError(null);
    saveUserEmail(cleaned);

    try {
      const init = await initPayment({
        email: cleaned,
        plan: 'step1_continue',
        currency,
        anonymousSessionId: getOrCreateAnonymousSessionId(),
        intake,
        refCode: getRefCode() ?? undefined,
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

      // Sandbox mode: complete verification immediately so flow runs end-to-end.
      await runVerify(init.reference);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed. Please try again.');
      setBusy(false);
    }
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
      setLeadSaved(true);
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Could not save right now.');
    } finally {
      setLeadSaving(false);
    }
  };

  return (
    <div
      className="frosted-modal fixed inset-0 z-40 flex items-center justify-center overflow-y-auto p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Officer unconvinced — continue interview"
    >
      <div className="fade-up my-auto w-full max-w-md rounded-lg border border-[#DC2626]/40 bg-[#11151C]/95 p-5 shadow-2xl shadow-black/80">
        {/* Red Status Badge */}
        <div className="inline-flex items-center gap-1.5 rounded border border-[#DC2626]/50 bg-[#DC2626]/15 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#FCA5A5]">
          <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" />
          <span>OFFICER UNCONVINCED — 214(b) FLAG ACTIVE</span>
        </div>

        <h2 className="mt-3 text-[24px] leading-tight font-bold tracking-tight text-[#E6EDF3]">
          The officer didn&apos;t buy that.
        </h2>

        {/* Proof Strip: Q2 pause + playback, with Q3 trigger cleanly attributed */}
        <div className="mt-3.5 overflow-hidden rounded-md border border-[#1E2530] bg-[#090B0E] font-mono text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
            <span className="text-[#D97706]">
              {isSilentQ2
                ? `Q2: ${q2Turn?.wordCount ?? 0} words · ${q2Hesitation.toFixed(1)}s pause`
                : `You paused ${q2Hesitation.toFixed(1)}s on Q2`}
            </span>

            {!isSilentQ2 && (
              <button
                type="button"
                onClick={handlePlayQ2}
                className="inline-flex items-center gap-1.5 rounded border border-[#1E2530] bg-[#181E27] px-2.5 py-1 text-[10px] uppercase tracking-[0.08em] text-[#E6EDF3] transition-colors hover:border-[#8B949E]/50"
              >
                {playingReplay ? (
                  <>
                    <Square className="h-2.5 w-2.5 fill-current text-[#DC2626]" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="h-2.5 w-2.5 fill-current" />
                    <span>Hear your answer</span>
                  </>
                )}
              </button>
            )}
          </div>

          {cutOff.reason && (
            <div className="border-t border-[#1E2530] px-3 py-2 text-[10px] leading-snug text-[#8B949E]">
              <span className="font-semibold uppercase tracking-[0.08em] text-[#DC2626]">
                Q3 trigger:{' '}
              </span>
              <span>{cutOff.reason}</span>
            </div>
          )}
        </div>

        {/* Unblurred Profile Flag Card */}
        <div className="mt-3 rounded-md border border-[#D97706]/35 bg-[#D97706]/[0.07] p-3">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#D97706]">
            {contradiction.flagTitle}
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-[#E6EDF3]/90">
            {contradiction.flagDetail}
          </p>
        </div>

        <p className="mt-3.5 text-[13.5px] leading-relaxed text-[#8B949E]">
          He has 3 harder follow-up questions ready for you right now. Finish this test and see where you&apos;re messing up before you go lose{' '}
          <span className="font-semibold text-[#E6EDF3]">
            {MONEY_STAKES_LABEL[intake.moneyStakes]}
          </span>{' '}
          at the real thing.
        </p>

        {/* Currency Switcher + Single Impulse Checkout Form */}
        <form onSubmit={handlePay} className="mt-4 space-y-3">
          <div className="flex items-center justify-between">
            <label
              htmlFor="paywall-email"
              className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B949E]"
            >
              Email for debrief report
            </label>
            <div className="inline-flex rounded border border-[#1E2530] bg-[#090B0E] p-0.5">
              {(['NGN', 'USD'] as CurrencyCode[]).map((code) => (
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

          <input
            id="paywall-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            className="w-full rounded-md border border-[#1E2530] bg-[#090B0E] px-3 py-2.5 text-[14px] text-[#E6EDF3] placeholder:text-[#8B949E]/55 focus:border-[#E6EDF3]/60 focus:outline-none"
          />

          {error && (
            <p className="rounded border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2 font-mono text-[11px] text-[#FCA5A5]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-4 py-3.5 text-[14px] font-semibold text-[#090B0E] transition-colors hover:bg-white active:scale-[0.99] disabled:opacity-60"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Unlocking Q4–Q6...</span>
              </>
            ) : (
              <span>Continue the test &amp; get corrected — {priceLabel}</span>
            )}
          </button>

          <div className="flex flex-wrap items-center justify-center gap-2 text-center font-mono text-[10px] text-[#8B949E]">
            <span>One-time. No subscription.</span>
            {geo?.paymentMode === 'sandbox' && (
              <span className="inline-flex items-center gap-1 rounded border border-[#D97706]/35 bg-[#D97706]/10 px-1.5 py-0.5 text-[#D97706]">
                <ShieldCheck className="h-2.5 w-2.5" />
                Test checkout mode — instant unlock
              </span>
            )}
          </div>

          {pendingRef && !busy && (
            <button
              type="button"
              onClick={() => runVerify(pendingRef)}
              className="block w-full py-1 text-center font-mono text-[11px] text-[#D97706] underline underline-offset-4"
            >
              I already paid — Verify now
            </button>
          )}
        </form>

        {/* Quiet Save-to-Email Exit Link */}
        <div className="mt-4 border-t border-[#1E2530] pt-3 text-center">
          {!leadOpen ? (
            <button
              type="button"
              onClick={() => {
                setLeadEmail(email);
                setLeadOpen(true);
              }}
              className="font-mono text-[11px] text-[#8B949E] underline decoration-[#1E2530] underline-offset-4 transition-colors hover:text-[#E6EDF3]"
            >
              Can&apos;t finish right now? Save my risk file to email
            </button>
          ) : leadSaved ? (
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#10B981]">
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
                  placeholder="Save dossier to email"
                  className="min-w-0 flex-1 rounded border border-[#1E2530] bg-[#090B0E] px-2.5 py-1.5 text-[12px] text-[#E6EDF3] placeholder:text-[#8B949E]/55 focus:border-[#8B949E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={leadSaving}
                  className="shrink-0 rounded border border-[#1E2530] bg-[#181E27] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#E6EDF3] hover:border-[#8B949E]/50 disabled:opacity-50"
                >
                  {leadSaving ? 'Saving...' : 'Save'}
                </button>
              </div>
              {leadError && (
                <p className="font-mono text-[10px] text-[#FCA5A5]">{leadError}</p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
