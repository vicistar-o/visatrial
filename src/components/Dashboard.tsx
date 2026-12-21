import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Keyboard,
  Loader2,
  LogOut,
  Mic,
  Play,
  Printer,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import type {
  CurrencyCode,
  DashboardData,
  GeoPricing,
  InputMode,
  IntakeProfile,
  OfficerMode,
  SessionSummary,
  VisaType,
} from '../types/visatrial';
import { OFFICER_MODE_LABEL, VISA_TYPE_LABEL } from '../types/visatrial';
import {
  fetchDashboard,
  initPayment,
  requestMagicLink,
  startFullInterview,
  verifyPayment,
} from '../lib/api';
import {
  getOrCreateAnonymousSessionId,
  getRefCode,
  saveUserEmail,
} from '../lib/storage';
import { LegalFooter } from './LegalFooter';
import { SlipCardModal } from './SlipCardModal';

interface DashboardProps {
  email: string;
  intake: IntakeProfile | null;
  currency: CurrencyCode;
  geo: GeoPricing | null;
  onCurrencyChange: (currency: CurrencyCode) => void;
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

export function Dashboard({
  email,
  intake,
  currency,
  geo,
  onCurrencyChange,
  onEmailChange,
  onBackHome,
  onStartIntake,
  onStartPaidSession,
}: DashboardProps) {
  const [loginEmail, setLoginEmail] = useState(email);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(false);

  const [officerMode, setOfficerMode] = useState<OfficerMode>('strict');
  const [inputMode, setInputMode] = useState<InputMode>('voice');
  const [starting, setStarting] = useState(false);
  const [buying, setBuying] = useState(false);
  const [pendingRef, setPendingRef] = useState<string | null>(null);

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
    if (email) {
      void loadData(email);
    }
  }, [email, loadData]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = loginEmail.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError('Enter a valid email address.');
      return;
    }
    saveUserEmail(cleaned);
    onEmailChange(cleaned);
    await loadData(cleaned);
  };

  const handleSendMagicLink = async () => {
    const cleaned = (email || loginEmail).trim().toLowerCase();
    if (!cleaned) return;
    try {
      await requestMagicLink(cleaned);
      setMagicSent(true);
    } catch {
      // Non-blocking
    }
  };

  const handleSignOut = () => {
    saveUserEmail('');
    onEmailChange('');
    setDashboard(null);
    setLoginEmail('');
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

  const handleBuyBundle = async () => {
    const userEmail = dashboard?.user.email || email;
    if (!userEmail) return;
    setBuying(true);
    setError(null);
    try {
      const init = await initPayment({
        email: userEmail,
        plan: 'step2_full_training',
        currency,
        anonymousSessionId: getOrCreateAnonymousSessionId(),
        intake: effectiveIntake,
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
            setBuying(false);
          },
        });
        handler.openIframe();
        return;
      }

      await runVerify(init.reference);
    } catch (err) {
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

  const referralUrl =
    dashboard?.user.referral_code && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${dashboard.user.referral_code}`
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
        `Before your US embassy interview, run this 90-second Window #4 simulator: ${referralUrl}`,
      )}`
    : '#';

  const usdBundle = geo?.pricing.step2.usd ?? 14.99;
  const ngnBundle = geo?.pricing.step2.ngn ?? 14900;
  const bundlePriceLabel =
    currency === 'NGN' ? `₦${ngnBundle.toLocaleString()}` : `$${usdBundle.toFixed(2)}`;

  const slipMeta = slipTarget?.verdict
    ? slipTarget.verdict.verdict_status === 'REFUSED_214B'
      ? { label: 'REFUSED — SECTION 214(b)', type: 'refused' as const }
      : slipTarget.verdict.verdict_status === 'BORDERLINE_HIGH_RISK'
        ? { label: 'BORDERLINE — HIGH RISK', type: 'borderline' as const }
        : { label: 'APPROVED — READY', type: 'approved' as const }
    : null;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#090B0E] text-[#E6EDF3]">
      {/* Header */}
      <header className="no-print sticky top-0 z-20 border-b border-[#1E2530] bg-[#090B0E]/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackHome}
            className="font-mono text-[11px] font-semibold tracking-[0.14em] text-[#E6EDF3] hover:text-white"
          >
            VISATRIAL // DASHBOARD
          </button>

          {dashboard && (
            <div className="flex items-center gap-2">
              <span className="rounded border border-[#1E2530] bg-[#11151C] px-2 py-0.5 font-mono text-[10px] text-[#E6EDF3]">
                {dashboard.user.credits_remaining} credits
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 rounded border border-[#1E2530] bg-[#11151C] px-2 py-1 font-mono text-[10px] text-[#8B949E] hover:text-[#E6EDF3]"
                aria-label="Sign out or switch email"
              >
                <LogOut className="h-3 w-3" />
                <span className="hidden sm:inline">Switch</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 space-y-5 px-4 py-6">
        {!email || (!dashboard && !loading) ? (
          <section className="no-print rounded-lg border border-[#1E2530] bg-[#11151C] p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#D97706]">
              DOSSIER ACCESS
            </p>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight">
              Open your training dashboard
            </h1>
            <p className="mt-1.5 text-[13px] text-[#8B949E]">
              Enter the email used at checkout to restore your credits, past transcripts, and cheat sheet.
            </p>

            <form onSubmit={handleSignIn} className="mt-4 space-y-3">
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-md border border-[#1E2530] bg-[#090B0E] px-3 py-2.5 text-[14px] text-[#E6EDF3] placeholder:text-[#8B949E]/55 focus:border-[#E6EDF3]/60 focus:outline-none"
              />
              {error && (
                <p className="rounded border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2 font-mono text-[11px] text-[#FCA5A5]">
                  {error}
                </p>
              )}
              <button
                type="submit"
                className="w-full rounded-md bg-[#E6EDF3] px-4 py-3 text-[14px] font-semibold text-[#090B0E] hover:bg-white"
              >
                Load Dossier
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between border-t border-[#1E2530] pt-3 font-mono text-[11px]">
              <button
                type="button"
                onClick={handleSendMagicLink}
                className="text-[#8B949E] underline underline-offset-4 hover:text-[#E6EDF3]"
              >
                {magicSent ? 'Access token generated' : 'Send sign-in link'}
              </button>
              <button
                type="button"
                onClick={onStartIntake}
                className="text-[#D97706] hover:underline"
              >
                Start free 90s test →
              </button>
            </div>
          </section>
        ) : loading && !dashboard ? (
          <div className="flex flex-col items-center gap-2 py-20 font-mono text-xs text-[#8B949E]">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Loading consular records...</span>
          </div>
        ) : dashboard ? (
          <>
            {/* Account Summary & Launch Card */}
            <section className="no-print rounded-lg border border-[#1E2530] bg-[#11151C] p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
                    ACTIVE FILE
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[13px] text-[#E6EDF3]">
                    {dashboard.user.email}
                  </p>
                </div>
                <span className="shrink-0 rounded border border-[#10B981]/35 bg-[#10B981]/10 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#10B981]">
                  {dashboard.user.credits_remaining} Credits remaining
                </span>
              </div>

              {/* Officer Mode Selector */}
              <div className="mt-5 space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
                  Officer Mode
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(['standard', 'strict', 'hostile_trap'] as OfficerMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setOfficerMode(m)}
                      className={`rounded-md border px-2 py-2.5 text-center font-mono text-[10px] font-medium leading-tight transition-colors ${
                        officerMode === m
                          ? 'border-[#E6EDF3] bg-[#E6EDF3] text-[#090B0E]'
                          : 'border-[#1E2530] bg-[#090B0E] text-[#8B949E] hover:text-[#E6EDF3]'
                      }`}
                    >
                      {OFFICER_MODE_LABEL[m]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Input Mode Toggle */}
              <div className="mt-4 flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
                  Input Mode
                </span>
                <div className="inline-flex rounded border border-[#1E2530] bg-[#090B0E] p-0.5">
                  <button
                    type="button"
                    onClick={() => setInputMode('voice')}
                    className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[10px] transition-colors ${
                      inputMode === 'voice'
                        ? 'bg-[#181E27] text-[#E6EDF3]'
                        : 'text-[#8B949E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    <Mic className="h-3 w-3" />
                    <span>Voice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('silent')}
                    className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[10px] transition-colors ${
                      inputMode === 'silent'
                        ? 'bg-[#181E27] text-[#E6EDF3]'
                        : 'text-[#8B949E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    <Keyboard className="h-3 w-3" />
                    <span>Silent</span>
                  </button>
                </div>
              </div>

              {error && (
                <p className="mt-3 rounded border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2 font-mono text-[11px] text-[#FCA5A5]">
                  {error}
                </p>
              )}

              {dashboard.user.credits_remaining > 0 ? (
                <button
                  type="button"
                  disabled={starting}
                  onClick={handleStartFull}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-4 py-3.5 text-[14px] font-semibold text-[#090B0E] transition-colors hover:bg-white disabled:opacity-60"
                >
                  {starting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Calling Window #4...</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      <span>Start Full Training Interview</span>
                    </>
                  )}
                </button>
              ) : (
                <div className="mt-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B949E]">
                      Currency
                    </span>
                    <div className="inline-flex rounded border border-[#1E2530] bg-[#090B0E] p-0.5">
                      {(['USD', 'NGN'] as CurrencyCode[]).map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => onCurrencyChange(code)}
                          className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                            currency === code
                              ? 'bg-[#181E27] text-[#E6EDF3]'
                              : 'text-[#8B949E]'
                          }`}
                        >
                          {code === 'NGN' ? '₦ NGN' : '$ USD'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={buying}
                    onClick={handleBuyBundle}
                    className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-4 py-3.5 text-[14px] font-semibold text-[#090B0E] transition-colors hover:bg-white disabled:opacity-60"
                  >
                    {buying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Unlocking 8 interviews...</span>
                      </>
                    ) : (
                      <span>Buy 8 Full Interviews — {bundlePriceLabel}</span>
                    )}
                  </button>
                  {geo?.paymentMode === 'sandbox' && (
                    <p className="flex items-center justify-center gap-1 font-mono text-[10px] text-[#D97706]">
                      <ShieldCheck className="h-3 w-3" />
                      <span>Test checkout mode — instant unlock</span>
                    </p>
                  )}
                  {pendingRef && !buying && (
                    <button
                      type="button"
                      onClick={() => runVerify(pendingRef)}
                      className="block w-full py-1 text-center font-mono text-[11px] text-[#D97706] underline underline-offset-4"
                    >
                      I already paid — Verify now
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Past Trials List */}
            <section className="no-print space-y-3">
              <h2 className="px-0.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[#8B949E]">
                Past Trials ({dashboard.sessions.length})
              </h2>

              {dashboard.sessions.length === 0 ? (
                <div className="rounded-lg border border-[#1E2530] bg-[#11151C] p-5 text-center text-[13px] text-[#8B949E]">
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
                      className="overflow-hidden rounded-lg border border-[#1E2530] bg-[#11151C]"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedSessionId(expanded ? null : session.id)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#181E27]/60"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-mono text-[11px]">
                            <span className="font-semibold text-[#E6EDF3]">
                              {VISA_TYPE_LABEL[session.intake.visaType as VisaType] ??
                                session.intake.visaType.toUpperCase()}
                            </span>
                            <span className="text-[#8B949E]">•</span>
                            <span className="text-[#8B949E]">{dateText}</span>
                          </div>
                          <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8B949E]">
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
                                    ? 'text-[#D97706]'
                                    : 'text-[#DC2626]'
                              }`}
                            >
                              {score}/100
                            </span>
                          )}
                          {expanded ? (
                            <ChevronUp className="h-4 w-4 text-[#8B949E]" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-[#8B949E]" />
                          )}
                        </div>
                      </button>

                      {expanded && (
                        <div className="space-y-3 border-t border-[#1E2530] bg-[#090B0E]/60 px-4 py-4">
                          {session.verdict ? (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#D97706]">
                                  {session.verdict.verdict_status.replace(/_/g, ' ')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSlipTarget(session)}
                                  className="inline-flex items-center gap-1 rounded border border-[#1E2530] bg-[#11151C] px-2.5 py-1 font-mono text-[10px] text-[#E6EDF3] hover:border-[#8B949E]/50"
                                >
                                  <Share2 className="h-3 w-3" />
                                  <span>Save 9:16 Slip</span>
                                </button>
                              </div>

                              <div className="space-y-2.5">
                                {session.verdict.corrections.map((c) => (
                                  <div
                                    key={`${session.id}-${c.turn_number}`}
                                    className="rounded border border-[#1E2530] bg-[#11151C] p-3 text-[12px]"
                                  >
                                    <p className="font-mono text-[10px] text-[#8B949E]">
                                      Q{c.turn_number}: {c.question}
                                    </p>
                                    <p className="mt-1.5 text-[#FCA5A5]">
                                      Said: {c.what_you_said}
                                    </p>
                                    <p className="mt-1 text-[#FDE68A]">
                                      Heard: {c.what_officer_heard}
                                    </p>
                                    <p className="mt-1 text-[#6EE7B7]">
                                      Approved: {c.what_gets_approved}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </>
                          ) : (
                            <p className="font-mono text-[11px] text-[#8B949E]">
                              Session in progress (Turn {session.current_turn} / 6).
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
            <section className="print-only-sheet rounded-lg border border-[#1E2530] bg-[#11151C] p-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#1E2530] pb-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
                    WINDOW #4 REFERENCE SHEET
                  </p>
                  <h2 className="mt-0.5 text-base font-bold text-[#E6EDF3]">
                    DS-160 Safe-Answer Cheat Sheet
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print inline-flex items-center gap-1.5 rounded border border-[#1E2530] bg-[#181E27] px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#E6EDF3] hover:border-[#8B949E]/50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print</span>
                </button>
              </div>

              <ul className="mt-3 space-y-2.5 text-[13px] leading-relaxed">
                {cheatPoints.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              {latestCompleted?.verdict?.cheat_sheet_points?.length ? (
                <div className="mt-4 border-t border-[#1E2530] pt-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B949E]">
                    Core 214(b) Rules
                  </p>
                  <ul className="mt-2 space-y-1.5 text-[12px] text-[#8B949E]">
                    {CORE_214B_ESSENTIALS.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            {/* 25% Cash Referral Card */}
            <section className="no-print rounded-lg border border-[#1E2530] bg-[#11151C] p-5">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#10B981]">
                  25% CASH REFERRAL
                </p>
                <span className="font-mono text-[11px] text-[#8B949E]">
                  {dashboard.referralStats.count} referrals ·{' '}
                  {dashboard.referralStats.currency === 'NGN' ? '₦' : '$'}
                  {dashboard.referralStats.totalCommission.toFixed(
                    dashboard.referralStats.currency === 'NGN' ? 0 : 2,
                  )}
                </span>
              </div>

              <p className="mt-2 text-[13px] leading-relaxed text-[#8B949E]">
                Share your Window #4 link with visa prep groups. Earn 25% cash commission on every completed trial.
              </p>

              <div className="mt-3 flex items-center justify-between gap-2 rounded border border-[#1E2530] bg-[#090B0E] px-3 py-2">
                <div className="min-w-0">
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#8B949E]">
                    Your referral code
                  </p>
                  <p className="mt-0.5 font-mono text-[13px] font-bold tracking-[0.12em] text-[#10B981]">
                    REF: {dashboard.user.referral_code}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyReferral}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-[#1E2530] bg-[#181E27] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#E6EDF3] hover:border-[#8B949E]/50"
                >
                  {copiedRef ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedRef ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>

              <div className="mt-2 rounded border border-[#1E2530]/80 bg-[#090B0E]/70 px-3 py-2 font-mono text-[11px] leading-relaxed break-all text-[#E6EDF3]/90 select-all">
                {referralUrl}
              </div>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-md border border-[#10B981]/35 bg-[#10B981]/10 px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.1em] text-[#10B981] transition-colors hover:bg-[#10B981]/20"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share on WhatsApp</span>
              </a>
            </section>
          </>
        ) : null}
      </main>

      <LegalFooter />

      {slipTarget && slipTarget.verdict && slipMeta && (
        <SlipCardModal
          open={true}
          onClose={() => setSlipTarget(null)}
          statusLabel={slipMeta.label}
          score={slipTarget.verdict.readiness_score}
          verdictType={slipMeta.type}
          visaType={slipTarget.intake.visaType}
          flagLine={slipTarget.verdict.fatal_moment_summary}
        />
      )}
    </div>
  );
}
