import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Keyboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Mic,
  Printer,
  Share2,
} from 'lucide-react';
import {
  OFFICER_MODE_LABEL,
  VISA_TYPE_LABEL,
  type ChannelMode,
  type CurrencyCode,
  type DashboardData,
  type GeoPricing,
  type InputMode,
  type IntakeProfile,
  type OfficerMode,
  type SessionSummary,
  type VisaType,
} from '../types/visatrial';
import {
  fetchDashboard,
  initPayment,
  requestMagicLink,
  startFullInterview,
  verifyPayment,
} from '../lib/api';
import { launchPaystackCheckout } from '../lib/paystack';
import {
  clearPendingPayment,
  clearUserEmail,
  getOrCreateAnonymousSessionId,
  getRefCode,
  savePendingPayment,
} from '../lib/storage';
import { LegalFooter } from './LegalFooter';
import { SlipCardModal } from './SlipCardModal';
import { VisaTrialLogo } from './VisaTrialLogo';

interface DashboardProps {
  email: string;
  intake: IntakeProfile | null;
  currency: CurrencyCode;
  geo: GeoPricing | null;
  initialPendingRef?: string | null;
  initialError?: string | null;
  onCancelPending?: () => void;
  onCurrencyChange?: (currency: CurrencyCode) => void;
  onEmailChange: (email: string) => void;
  onBackHome: () => void;
  onStartIntake: () => void;
  onStartPaidSession: (payload: {
    sessionId: string;
    email: string;
    turn: number;
    officerText: string;
    officerAudioBase64: string | null;
    officerMode: OfficerMode;
    inputMode: InputMode;
    intake: IntakeProfile;
  }) => void;
}

const CORE_214B_ESSENTIALS = [
  'Answer in 2 to 3 concise sentences. Stop talking the moment your point is made.',
  'State exact funding figures, sponsor occupation, and relationship without hesitation.',
  'Tie your return directly to a dated commitment, job, family obligation, or asset at home.',
];

const SHORT_OFFICER_LABEL: Record<OfficerMode, string> = {
  standard: 'Standard',
  strict: 'Strict',
  hostile_trap: 'Hostile 214(b) Trap',
};

function cleanText(text: string): string {
  return text.replace(/\s*—\s*and\s+/gi, '. ').replace(/\s*—\s*/g, ', ');
}

export function Dashboard({
  email,
  intake,
  currency,
  geo,
  initialPendingRef = null,
  initialError = null,
  onCancelPending,
  onEmailChange,
  onBackHome,
  onStartIntake,
  onStartPaidSession,
}: DashboardProps) {
  const [loginEmail, setLoginEmail] = useState(email);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [magicSent, setMagicSent] = useState(false);
  const [sendingMagic, setSendingMagic] = useState(false);
  const [sentToEmail, setSentToEmail] = useState('');
  const [resentFlash, setResentFlash] = useState(false);

  const [officerMode, setOfficerMode] = useState<OfficerMode>('strict');
  const [inputMode, setInputMode] = useState<InputMode>('voice');
  const [starting, setStarting] = useState(false);
  const [buying, setBuying] = useState(false);
  const [pendingRef, setPendingRef] = useState<string | null>(initialPendingRef);

  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [slipTarget, setSlipTarget] = useState<SessionSummary | null>(null);

  const loadData = useCallback(async (targetEmail: string) => {
    const cleaned = targetEmail.trim().toLowerCase();
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDashboard(cleaned);
      setDashboard(data);
    } catch (err) {
      setDashboard(null);
      setError(err instanceof Error ? err.message : 'Unable to load dashboard for this email.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cleaned = email.trim().toLowerCase();
    if (!cleaned) return;
    let cancelled = false;

    fetchDashboard(cleaned)
      .then((data) => {
        if (!cancelled) {
          setDashboard(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDashboard(null);
          setError(err instanceof Error ? err.message : 'Unable to load dashboard for this email.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [email]);

  const handleRequestSignInLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = loginEmail.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError('Enter a valid email address.');
      return;
    }
    setSendingMagic(true);
    setError(null);
    try {
      await requestMagicLink(cleaned);
      setSentToEmail(cleaned);
      setMagicSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No account found for that email. Complete a trial first to create one.',
      );
    } finally {
      setSendingMagic(false);
    }
  };

  const handleResendMagicLink = async () => {
    if (!sentToEmail || sendingMagic) return;
    setSendingMagic(true);
    setError(null);
    try {
      await requestMagicLink(sentToEmail);
      setResentFlash(true);
      window.setTimeout(() => setResentFlash(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend link right now.');
    } finally {
      setSendingMagic(false);
    }
  };

  const handleSignOut = () => {
    clearUserEmail();
    clearPendingPayment();
    onEmailChange('');
    setDashboard(null);
    setLoginEmail('');
    setSentToEmail('');
    setPendingRef(null);
    setError(null);
    setMagicSent(false);
  };

  const effectiveIntake: IntakeProfile = useMemo(() => {
    if (intake) return intake;
    const latest = dashboard?.sessions[0]?.intake;
    if (latest) return latest;
    return {
      visaType: 'b1b2',
      priorRefusal: false,
      sponsor: 'myself',
      maritalStatus: 'single_under_30',
      workStatus: 'employed_under_2y',
      travelHistory: 'regional',
      appointmentWindow: 'this_month',
      moneyStakes: '185',
      biggestWorry: 'return_ties',
    };
  }, [intake, dashboard]);

  const handleStartFull = async () => {
    if (!dashboard) return;
    setStarting(true);
    setError(null);
    try {
      const res = await startFullInterview({
        email: dashboard.user.email,
        officerMode,
        inputMode,
        intake: effectiveIntake,
        anonymousSessionId: getOrCreateAnonymousSessionId(),
      });
      onStartPaidSession({
        sessionId: res.sessionId,
        email: dashboard.user.email,
        turn: res.turn,
        officerText: res.officerText,
        officerAudioBase64: res.officerAudioBase64,
        officerMode,
        inputMode,
        intake: effectiveIntake,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start interview.');
    } finally {
      setStarting(false);
    }
  };

  const runVerify = async (reference: string) => {
    setBuying(true);
    setError(null);
    try {
      const res = await verifyPayment(reference);
      if (res.verified) {
        clearPendingPayment();
        setPendingRef(null);
        await loadData(res.user.email || email);
      } else {
        setError('Payment verification still pending.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBuying(false);
    }
  };

  const handleBuyBundle = async (channelMode: ChannelMode = 'native') => {
    const userEmail = dashboard?.user.email || email;
    if (!userEmail) return;
    setBuying(true);
    setError(null);
    try {
      const init = await initPayment({
        email: userEmail,
        plan: 'step2_full_training',
        currency,
        channelMode,
        anonymousSessionId: getOrCreateAnonymousSessionId(),
        intake: effectiveIntake,
        refCode: getRefCode() ?? undefined,
      });
      setPendingRef(init.reference);
      savePendingPayment({
        pendingRef: init.reference,
        email: userEmail,
        plan: 'step2_full_training',
      });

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
            setBuying(false);
          },
          onError: (msg) => {
            setError(msg);
            setBuying(false);
          },
        });
        return;
      }

      await runVerify(init.reference);
    } catch (err) {
      document.documentElement.removeAttribute('data-checkout-open');
      setError(err instanceof Error ? err.message : 'Checkout failed.');
      setBuying(false);
    }
  };

  const latestCompleted = dashboard?.sessions.find((s) => s.verdict !== null) ?? null;
  const cheatPoints =
    latestCompleted?.verdict?.cheat_sheet_points &&
    latestCompleted.verdict.cheat_sheet_points.length > 0
      ? latestCompleted.verdict.cheat_sheet_points
      : CORE_214B_ESSENTIALS;

  const referralOrigin = useMemo(() => {
    if (typeof window === 'undefined') return 'https://visatrial.com';
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
      return 'https://visatrial.com';
    }
    return window.location.origin;
  }, []);

  const referralUrl = dashboard?.user.referral_code
    ? `${referralOrigin}/?ref=${dashboard.user.referral_code}`
    : '';
  const referralDisplay = dashboard?.user.referral_code
    ? `${referralOrigin.replace(/^https?:\/\//, '')}/?ref=${dashboard.user.referral_code}`
    : '';

  const handleCopyReferral = async () => {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2400);
    } catch {
      // Ignore clipboard failures.
    }
  };

  const whatsappHref = referralUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `Before your US embassy interview, run this 90-second VisaTrial practice test: ${referralUrl}`,
      )}`
    : '#';

  const usdBundle = geo?.pricing.step2.usd ?? 14.99;
  const ngnBundle = geo?.pricing.step2.ngn ?? 14900;
  const bundlePriceLabel =
    currency === 'NGN' ? `₦${ngnBundle.toLocaleString()}` : `$${usdBundle.toFixed(2)}`;

  const slipMeta = slipTarget?.verdict
    ? slipTarget.verdict.verdict_status === 'REFUSED_214B'
      ? {
          label: 'REFUSED · SECTION 214(B)',
          line1: 'REFUSED',
          line2: 'SECTION 214(B)',
          type: 'refused' as const,
        }
      : slipTarget.verdict.verdict_status === 'BORDERLINE_HIGH_RISK'
        ? {
            label: 'BORDERLINE · HIGH RISK',
            line1: 'BORDERLINE',
            line2: 'HIGH RISK',
            type: 'borderline' as const,
          }
        : {
            label: 'APPROVED · INTERVIEW PASS',
            line1: 'APPROVED',
            line2: 'INTERVIEW PASS',
            type: 'approved' as const,
          }
    : null;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#050507] font-sans text-[#F5F5F7]">
      {/* Header */}
      <header className="no-print sticky top-0 z-20 border-b border-white/[0.06] bg-[#050507]/95 px-5 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2 md:max-w-2xl lg:max-w-6xl lg:px-3">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-2 text-left"
          >
            <VisaTrialLogo size={22} />
            <span className="text-[13px] font-bold tracking-[-0.02em] text-white">
              VISATRIAL
            </span>
          </button>

          {dashboard ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-xl border border-white/[0.09] bg-[#101013] p-2 text-[#8E8E93] transition-colors hover:border-white/20 hover:text-white"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#8E8E93] transition-colors hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
          )}
        </div>
      </header>

      <main
        className={`mx-auto flex w-full max-w-lg flex-1 flex-col space-y-5 px-5 py-6 md:max-w-2xl md:py-8 ${
          !email || (!dashboard && !loading && Boolean(error))
            ? 'justify-center lg:max-w-md'
            : 'lg:max-w-6xl lg:px-8 lg:py-10'
        }`}
      >
        {!email || (!dashboard && !loading && Boolean(error)) ? (
          <section className="no-print fade-up rounded-2xl border border-white/[0.09] bg-[#101013] p-6 shadow-[0_20px_50px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.06)]">
            {magicSent ? (
              <div className="space-y-4">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[#10B981]">
                  <Mail className="h-5 w-5" />
                </div>

                <div>
                  <h1 className="text-[24px] leading-tight font-bold tracking-[-0.03em] text-white">
                    Check your inbox
                  </h1>
                  <p className="mt-2 text-[14.5px] leading-[1.5] text-[#8E8E93]">
                    We sent a 1-tap sign-in link to{' '}
                    <span className="font-medium text-[#F5F5F7]">{sentToEmail}</span>.
                  </p>
                </div>

                {error && (
                  <p className="rounded-xl border border-red-500/40 bg-red-950/35 px-3.5 py-2.5 text-[13px] text-red-200">
                    {error}
                  </p>
                )}

                <div className="flex items-center gap-4 pt-1 text-[13px]">
                  <button
                    type="button"
                    disabled={sendingMagic}
                    onClick={handleResendMagicLink}
                    className="font-medium text-white transition-colors hover:text-[#D4D4D8] disabled:opacity-50"
                  >
                    {resentFlash ? 'Link resent' : sendingMagic ? 'Sending...' : 'Resend link'}
                  </button>
                  <span className="text-white/20">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMagicSent(false);
                      setError(null);
                    }}
                    className="text-[#8E8E93] transition-colors hover:text-white"
                  >
                    Use another email
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h1 className="text-[24px] leading-tight font-bold tracking-[-0.03em] text-white">
                  Sign in to VisaTrial
                </h1>
                <p className="mt-2 text-[14.5px] leading-[1.5] text-[#8E8E93]">
                  Enter the email you used at checkout. We&apos;ll send a 1-tap link to restore your interviews and notes.
                </p>

                <form onSubmit={handleRequestSignInLink} className="mt-5 space-y-3.5">
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@email.com"
                    autoComplete="email"
                    className="h-12 w-full rounded-2xl border border-white/[0.12] bg-[#16161A] px-4 text-[15px] text-white placeholder:text-[#636366] focus:border-white/30 focus:outline-none"
                  />
                  {error && (
                    <p className="rounded-xl border border-red-500/40 bg-red-950/35 px-3.5 py-2.5 text-[13px] text-red-200">
                      {error}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={sendingMagic}
                    className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-60"
                  >
                    {sendingMagic ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Sending sign-in link...</span>
                      </>
                    ) : (
                      <>
                        <span>Send sign-in link</span>
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </>
                    )}
                  </button>
                </form>
              </>
            )}

            <div className="mt-5 border-t border-white/[0.07] pt-4 text-center">
              <button
                type="button"
                onClick={onStartIntake}
                className="text-[13px] text-[#8E8E93] transition-colors hover:text-white"
              >
                New here? <span className="font-medium text-white">Face the officer →</span>
              </button>
            </div>
          </section>
        ) : !dashboard ? (
          <div className="flex flex-col items-center gap-2 py-20 text-xs text-[#8E8E93]">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Loading your training records...</span>
          </div>
        ) : dashboard ? (
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
            {/* Account Summary & Launch Card — mobile #1, desktop left column */}
            <section className="no-print order-1 rounded-2xl border border-white/[0.09] bg-[#101013] p-5 shadow-[0_20px_50px_rgba(0,0,0,0.6),inset_0_1px_0_0_rgba(255,255,255,0.06)] lg:col-span-5 lg:col-start-1 lg:row-start-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
                    ACTIVE ACCOUNT
                  </p>
                  <p className="mt-0.5 truncate text-[14px] font-medium text-white">
                    {dashboard.user.email}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] font-medium ${
                    dashboard.user.credits_remaining > 0
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-[#10B981]'
                      : 'border-white/[0.1] bg-white/[0.05] text-[#A1A1AA]'
                  }`}
                >
                  {dashboard.user.credits_remaining}{' '}
                  {dashboard.user.credits_remaining === 1 ? 'interview left' : 'interviews left'}
                </span>
              </div>

              {/* Officer Mode Selector */}
              <div className="mt-5 space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
                  Officer Mode
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(['standard', 'strict', 'hostile_trap'] as OfficerMode[]).map((m) => {
                    const locked = dashboard.user.credits_remaining === 0 && m !== 'standard';
                    const active = officerMode === m && !locked;
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={locked}
                        onClick={() => setOfficerMode(m)}
                        className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center text-[12px] leading-tight font-medium transition-all ${
                          locked
                            ? 'cursor-not-allowed border-white/[0.06] bg-[#08080A] text-[#52525B]'
                            : active
                              ? 'border-white bg-white font-semibold text-black'
                              : 'border-white/[0.08] bg-[#08080A] text-[#A1A1AA] hover:border-white/20 hover:text-white'
                        }`}
                      >
                        {locked && <Lock className="h-3 w-3 shrink-0" />}
                        <span>{SHORT_OFFICER_LABEL[m]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Input Mode Toggle */}
              <div className="mt-4 flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
                  Input Mode
                </span>
                <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#08080A] p-0.5">
                  <button
                    type="button"
                    onClick={() => setInputMode('voice')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                      inputMode === 'voice'
                        ? 'bg-white/[0.12] text-white'
                        : 'text-[#8E8E93] hover:text-white'
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5" />
                    <span>Voice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('silent')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                      inputMode === 'silent'
                        ? 'bg-white/[0.12] text-white'
                        : 'text-[#8E8E93] hover:text-white'
                    }`}
                  >
                    <Keyboard className="h-3.5 w-3.5" />
                    <span>Silent</span>
                  </button>
                </div>
              </div>

              {error && (
                <p className="mt-3 rounded-xl border border-red-500/40 bg-red-950/35 px-3.5 py-2.5 text-[13px] text-red-200">
                  {error}
                </p>
              )}

              {dashboard.user.credits_remaining > 0 ? (
                <button
                  type="button"
                  disabled={starting}
                  onClick={handleStartFull}
                  className="group mt-5 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold whitespace-nowrap text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-60"
                >
                  {starting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Calling officer...</span>
                    </>
                  ) : (
                    <>
                      <span>Start embassy interview</span>
                      <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </>
                  )}
                </button>
              ) : (
                <div className="mt-5 space-y-2.5">
                  <button
                    type="button"
                    disabled={buying}
                    onClick={() => void handleBuyBundle('native')}
                    className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-4 text-[14.5px] font-semibold whitespace-nowrap text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-60"
                  >
                    {buying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Unlocking 8 interviews...</span>
                      </>
                    ) : (
                      <>
                        <span>Start full training (8 interviews) · {bundlePriceLabel}</span>
                        <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </>
                    )}
                  </button>
                  {currency === 'NGN' && (
                    <button
                      type="button"
                      disabled={buying}
                      onClick={() => void handleBuyBundle('all')}
                      className="block w-full text-center text-[11.5px] text-[#71717A] transition-colors hover:text-[#D4D4D8] disabled:opacity-40"
                    >
                      {geo?.allMethodsToggleLabel || 'Prefer card or USSD? Pay with all methods'}
                    </button>
                  )}
                  {currency === 'USD' && geo?.usdDirectSupported === false && (
                    <p className="text-center text-[11px] text-[#71717A]">
                      Processed as ₦{ngnBundle.toLocaleString()} NGN · auto-converted by your card
                    </p>
                  )}
                  {geo?.paymentMode === 'sandbox' && (
                    <p className="text-center font-mono text-[10px] text-amber-400/75">
                      Sandbox checkout enabled
                    </p>
                  )}
                  {pendingRef && !buying && (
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
                </div>
              )}
            </section>

            {/* Past Trials + Cheat Sheet — mobile #2 & #3, desktop right column */}
            <div className="order-2 space-y-5 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1 lg:space-y-6">
            {/* Past Trials List */}
            <section className="no-print space-y-3">
              <h2 className="px-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8E8E93]">
                Past Trials ({dashboard.sessions.length})
              </h2>

              {dashboard.sessions.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.09] bg-[#101013] p-5 text-center text-[13.5px] text-[#8E8E93]">
                  No recorded interviews yet.
                </div>
              ) : (
                dashboard.sessions.map((session) => {
                  const expanded = expandedSessionId === session.id;
                  const score = session.readiness_score ?? session.verdict?.readiness_score ?? null;
                  const dateText = new Date(session.created_at).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                  });

                  return (
                    <div
                      key={session.id}
                      className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101013]"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedSessionId(expanded ? null : session.id)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.03]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[13.5px]">
                            <span className="font-semibold text-white">
                              {VISA_TYPE_LABEL[session.intake.visaType as VisaType] ??
                                session.intake.visaType.toUpperCase()}
                            </span>
                            <span className="text-[#52525B]">·</span>
                            <span className="text-[#8E8E93]">{dateText}</span>
                          </div>
                          <p className="mt-0.5 text-[11px] font-medium uppercase tracking-[0.08em] text-[#71717A]">
                            {OFFICER_MODE_LABEL[session.officer_mode]} · {session.status}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          {score !== null && (
                            <span
                              className={`font-mono text-sm font-bold tabular-nums ${
                                score >= 75
                                  ? 'text-[#10B981]'
                                  : score >= 55
                                    ? 'text-[#F59E0B]'
                                    : 'text-[#EF4444]'
                              }`}
                            >
                              {score}/100
                            </span>
                          )}
                          {expanded ? (
                            <ChevronUp className="h-4 w-4 text-[#8E8E93]" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-[#8E8E93]" />
                          )}
                        </div>
                      </button>

                      {expanded && (
                        <div className="space-y-3 border-t border-white/[0.07] bg-[#08080A] px-4 py-4">
                          {session.verdict ? (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`font-mono text-[11px] font-semibold uppercase tracking-[0.1em] ${
                                    session.verdict.verdict_status === 'APPROVED_READY'
                                      ? 'text-[#10B981]'
                                      : session.verdict.verdict_status === 'BORDERLINE_HIGH_RISK'
                                        ? 'text-[#F59E0B]'
                                        : 'text-[#EF4444]'
                                  }`}
                                >
                                  {session.verdict.verdict_status.replace(/_/g, ' ')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSlipTarget(session)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#101013] px-3 py-1.5 text-[11.5px] font-medium text-[#F5F5F7] transition-colors hover:border-white/25"
                                >
                                  <Share2 className="h-3 w-3 text-[#A1A1AA]" />
                                  <span>Save verdict slip</span>
                                </button>
                              </div>

                              <div className="space-y-3">
                                {session.verdict.corrections.map((c) => (
                                  <div
                                    key={`${session.id}-${c.turn_number}`}
                                    className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#101013]"
                                  >
                                    <div className="border-b border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5">
                                      <p className="text-[13px] leading-snug font-medium text-white">
                                        <span className="mr-1.5 font-mono text-[11px] text-[#8E8E93]">
                                          Q{c.turn_number}
                                        </span>
                                        {cleanText(c.question)}
                                      </p>
                                    </div>

                                    <div className="divide-y divide-white/[0.06] text-[13px]">
                                      <div className="border-l-2 border-[#EF4444] bg-[#EF4444]/[0.03] px-3.5 py-2.5">
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#EF4444]">
                                          You said
                                        </p>
                                        <p className="mt-1 leading-[1.45] text-[#E4E4E7]">
                                          {c.what_you_said}
                                        </p>
                                      </div>

                                      <div className="border-l-2 border-[#F59E0B] bg-[#F59E0B]/[0.03] px-3.5 py-2.5">
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#F59E0B]">
                                          Officer heard
                                        </p>
                                        <p className="mt-1 leading-[1.45] text-[#E4E4E7]">
                                          {c.what_officer_heard}
                                        </p>
                                      </div>

                                      <div className="border-l-2 border-[#10B981] bg-[#10B981]/[0.03] px-3.5 py-2.5">
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#10B981]">
                                          Better answer
                                        </p>
                                        <p className="mt-1 leading-[1.45] text-[#E4E4E7]">
                                          {c.what_gets_approved}
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </>
                          ) : (
                            <p className="text-[12.5px] text-[#8E8E93]">
                              Session in progress (Turn {session.current_turn} of 6).
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>

            {/* Printable DS-160 Safe-Answer Cheat Sheet */}
            <section className="print-only-sheet rounded-2xl border border-white/[0.09] bg-[#101013] p-5">
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
                    EMBASSY REFERENCE SHEET
                  </p>
                  <h2 className="mt-1 text-[17px] font-bold tracking-[-0.02em] text-white">
                    DS-160 Safe-Answer Cheat Sheet
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-[12px] font-medium text-[#F5F5F7] transition-colors hover:border-white/25"
                >
                  <Printer className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  <span>Print</span>
                </button>
              </div>

              <ul className="mt-3.5 space-y-2.5 text-[13.5px] leading-[1.5] text-[#E4E4E7]">
                {cheatPoints.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              {latestCompleted?.verdict?.cheat_sheet_points?.length ? (
                <div className="mt-4 border-t border-white/[0.07] pt-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
                    Core 214(b) Rules
                  </p>
                  <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-[#A1A1AA]">
                    {CORE_214B_ESSENTIALS.map((item) => (
                      <li key={item}>· {item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
            </div>

            {/* 25% Cash Referral Card — mobile #4, desktop left column below Launcher */}
            <section className="no-print order-3 rounded-2xl border border-white/[0.09] bg-[#101013] p-5 lg:col-span-5 lg:col-start-1 lg:row-start-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#10B981]">
                  25% CASH REFERRAL
                </p>
                <span className="font-mono text-[11.5px] text-[#8E8E93]">
                  {dashboard.referralStats.count} referrals ·{' '}
                  {dashboard.referralStats.currency === 'NGN' ? '₦' : '$'}
                  {dashboard.referralStats.totalCommission.toFixed(
                    dashboard.referralStats.currency === 'NGN' ? 0 : 2,
                  )}
                </span>
              </div>

              <p className="mt-2 text-[13.5px] leading-[1.5] text-[#A1A1AA]">
                Share your VisaTrial link with visa prep groups. Earn 25% cash commission on every completed trial.
              </p>

              {/* Single Clean Copyable Link Row */}
              <div className="mt-3.5 flex items-center justify-between gap-2 rounded-xl border border-white/[0.09] bg-[#08080A] px-3.5 py-2.5">
                <span className="min-w-0 truncate font-mono text-[12px] text-[#E4E4E7] select-all">
                  {referralDisplay}
                </span>
                <button
                  type="button"
                  onClick={handleCopyReferral}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.06] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:border-white/25"
                >
                  {copiedRef ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#10B981]" />
                      <span className="text-[#10B981]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 text-[13.5px] font-semibold text-[#10B981] transition-colors hover:bg-emerald-500/15"
              >
                <Share2 className="h-4 w-4" />
                <span>Share on WhatsApp</span>
              </a>

              <p className="mt-3 text-center text-[11.5px] leading-snug text-[#636366]">
                Payouts sent weekly via bank transfer or PayPal · email support@visatrial.com to claim.
              </p>
            </section>
          </div>
        ) : null}
      </main>

      <LegalFooter />

      {slipTarget && slipTarget.verdict && slipMeta && (
        <SlipCardModal
          open={true}
          onClose={() => setSlipTarget(null)}
          statusLabel={slipMeta.label}
          stampLine1={slipMeta.line1}
          stampLine2={slipMeta.line2}
          score={slipTarget.verdict.readiness_score}
          verdictType={slipMeta.type}
          visaType={slipTarget.intake.visaType}
          flagLine={slipTarget.verdict.fatal_moment_summary}
          referralCode={dashboard?.user.referral_code}
        />
      )}
    </div>
  );
}
