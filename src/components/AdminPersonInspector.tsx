import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mail,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminPersonDetail,
  AdminTag,
} from '../lib/adminApi';

interface AdminPersonInspectorProps {
  detail: AdminPersonDetail | null;
  loading: boolean;
  onClose: () => void;
  onSaveMeta: (key: string, tag: AdminTag, note: string) => Promise<void>;
  onDelete: (key: string) => Promise<void>;
  onAdjustCredits: (userId: string, payload: { delta?: number; credits?: number; tier?: string }) => Promise<void>;
}

const TAG_OPTIONS: ReadonlyArray<{ id: AdminTag; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'vip', label: 'VIP' },
  { id: 'follow_up', label: 'Follow Up' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'flagged', label: 'Flagged' },
  { id: 'closed', label: 'Closed' },
];

function badgeTone(tone: 'emerald' | 'amber' | 'red' | 'zinc'): string {
  if (tone === 'emerald') return 'border-[#10B981]/25 bg-[#10B981]/10 text-[#34D399]';
  if (tone === 'amber') return 'border-[#F59E0B]/25 bg-[#F59E0B]/10 text-[#FBBF24]';
  if (tone === 'red') return 'border-[#EF4444]/25 bg-[#EF4444]/10 text-[#F87171]';
  return 'border-white/[0.08] bg-white/[0.04] text-[#A1A1AA]';
}

function dotTone(tone: 'emerald' | 'amber' | 'red' | 'zinc'): string {
  if (tone === 'emerald') return 'bg-[#10B981]';
  if (tone === 'amber') return 'bg-[#F59E0B]';
  if (tone === 'red') return 'bg-[#EF4444]';
  return 'bg-[#71717A]';
}

function formatMoney(minor: number, currency: string): string {
  const code = (currency || 'USD').toUpperCase();
  const major = (Number.isFinite(minor) ? minor : 0) / 100;
  if (code === 'NGN') return `₦${major.toLocaleString('en-NG', { maximumFractionDigits: major % 1 === 0 ? 0 : 2 })}`;
  return `$${major.toFixed(2)}`;
}

function humanize(val: unknown): string {
  if (typeof val !== 'string') return String(val ?? '');
  return val.replaceAll('_', ' ');
}

function formatVisa(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (s === 'f1') return 'F-1 Student';
  if (s === 'b1b2') return 'B1/B2 Visitor';
  if (s === 'j1') return 'J-1 Exchange';
  return s ? humanize(s) : '';
}

const PLAIN_LABELS: Record<string, string> = {
  myself: 'Self-funded',
  parents: 'Parents',
  relative: 'Relative',
  org: 'Organization',
  single_under_30: 'Single (under 30)',
  single_30_plus: 'Single (30+)',
  married_kids: 'Married with kids',
  unemployed_student: 'Student / not working',
  employed_under_2y: 'Employed (under 2 yrs)',
  established_2y_plus: 'Employed (2+ yrs)',
  never: 'No prior travel',
  regional: 'Regional travel',
  western: 'Western travel',
  within_7_days: 'Within 7 days',
  this_month: 'This month',
  '1_to_3_months': '1 to 3 months',
  just_planning: 'Just planning',
  '185': '$185',
  '535': '$535+',
  '1000_plus': '$1,000+',
  freezing: 'Freezing up',
  rehearsed: 'Sounding scripted',
  sponsor: 'Sponsor questions',
  return_ties: 'Proving home ties',
};

function formatIntakeValue(raw: unknown): string {
  if (typeof raw !== 'string') return String(raw ?? '');
  return PLAIN_LABELS[raw] ?? humanize(raw);
}

function isConfirmedPaymentStatus(status: string): boolean {
  const s = status.toLowerCase();
  return s === 'paid' || s === 'success' || s === 'completed';
}

export function AdminPersonInspector({
  detail,
  loading,
  onClose,
  onSaveMeta,
  onDelete,
  onAdjustCredits,
}: AdminPersonInspectorProps) {
  const [tab, setTab] = useState<'summary' | 'journey'>('summary');
  const [tag, setTag] = useState<AdminTag>((detail?.person.tag as AdminTag) || 'none');
  const [note, setNote] = useState<string>(detail?.person.adminNote ?? '');
  const [savingMeta, setSavingMeta] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showTurns, setShowTurns] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [showUnpaidAttempts, setShowUnpaidAttempts] = useState(false);
  const [creditBusy, setCreditBusy] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSave = async () => {
    if (!detail) return;
    setSavingMeta(true);
    try {
      await onSaveMeta(detail.person.key, tag, note);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!detail) return;
    setDeleting(true);
    try {
      await onDelete(detail.person.key);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleCredit = async (payload: { delta?: number; credits?: number; tier?: string }) => {
    if (!detail?.user) return;
    setCreditBusy(true);
    try {
      await onAdjustCredits(detail.user.id, payload);
    } finally {
      setCreditBusy(false);
    }
  };

  const latestSession = detail?.sessions[0] ?? null;
  const intake = (latestSession?.intake ?? detail?.leads[0]?.intake ?? null) as Record<string, unknown> | null;

  const confirmedPayments = detail ? detail.payments.filter((p) => isConfirmedPaymentStatus(p.status)) : [];
  const unpaidPayments = detail ? detail.payments.filter((p) => !isConfirmedPaymentStatus(p.status)) : [];

  const profileRows: Array<{ label: string; value: string }> = [];
  if (intake) {
    const visa = formatVisa(intake.visaType);
    if (visa) profileRows.push({ label: 'Visa', value: visa });
    if (typeof intake.priorRefusal === 'boolean') {
      profileRows.push({ label: 'Prior Refusal', value: intake.priorRefusal ? 'Yes (214(b))' : 'No (first attempt)' });
    }
    if (intake.sponsor) profileRows.push({ label: 'Sponsor', value: formatIntakeValue(intake.sponsor) });
    if (intake.maritalStatus) profileRows.push({ label: 'Status', value: formatIntakeValue(intake.maritalStatus) });
    if (intake.workStatus) profileRows.push({ label: 'Work', value: formatIntakeValue(intake.workStatus) });
    if (intake.travelHistory) profileRows.push({ label: 'Travel', value: formatIntakeValue(intake.travelHistory) });
    if (intake.appointmentWindow) profileRows.push({ label: 'Appointment', value: formatIntakeValue(intake.appointmentWindow) });
    if (intake.moneyStakes) profileRows.push({ label: 'Stakes', value: formatIntakeValue(intake.moneyStakes) });
    if (intake.biggestWorry) profileRows.push({ label: 'Biggest Worry', value: formatIntakeValue(intake.biggestWorry) });
  }
  if (latestSession?.risk_flag) {
    profileRows.push({ label: 'Risk Flag', value: humanize(latestSession.risk_flag) });
  }
  if (typeof latestSession?.readiness_score === 'number') {
    profileRows.push({ label: 'Readiness Score', value: `${latestSession.readiness_score} / 100` });
  }

  const footerContext = detail
    ? [
        detail.person.country || null,
        detail.person.deviceSummary || null,
        detail.person.referrerSource || null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-[3px] lg:items-stretch lg:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Person inspector"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="fade-up flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-white/[0.1] bg-[#0B0B0E] text-[#F5F5F7] shadow-2xl lg:h-full lg:max-h-full lg:max-w-lg lg:rounded-none lg:rounded-l-2xl lg:border-t-0 lg:border-l">
        {/* Header */}
        <div className="border-b border-white/[0.08] bg-[#101013] px-5 pt-4 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[17px] font-bold tracking-[-0.02em] text-white">
                  {detail ? detail.person.displayName : 'Loading...'}
                </h2>
                {detail && (
                  <span className="shrink-0 font-mono text-[11px] text-[#71717A]">
                    {detail.person.shortRef}
                  </span>
                )}
              </div>
              {detail && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeTone(detail.person.status.tone)}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${dotTone(detail.person.status.tone)}`} />
                    {detail.person.status.label}
                  </span>
                  {detail.person.tag && detail.person.tag !== 'none' && (
                    <span className="rounded-full border border-white/[0.12] bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium capitalize text-[#E4E4E7]">
                      {detail.person.tag.replaceAll('_', ' ')}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {detail && !confirmDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Delete person"
                  className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2 text-[#8E8E93] transition-colors hover:border-red-500/40 hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close inspector"
                className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2 text-[#8E8E93] transition-colors hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {confirmDelete && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-950/35 px-3 py-2 text-[12.5px]">
              <span className="text-red-200">Delete this person &amp; their history?</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg bg-white/[0.08] px-2.5 py-1 text-xs font-medium text-[#E4E4E7]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="rounded-lg bg-[#EF4444] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          )}

          {/* Strictly 2 tabs: Summary | Journey */}
          <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[#08080A] p-1">
            {(['summary', 'journey'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`h-9 rounded-lg text-[13px] font-semibold capitalize transition-colors ${
                  tab === t
                    ? 'bg-white text-black'
                    : 'text-[#8E8E93] hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading || !detail ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-[#8E8E93]">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-[13px]">Loading details...</span>
            </div>
          ) : tab === 'summary' ? (
            <div className="space-y-4">
              {/* 1. Payment & Credits Card (confirmed payments visible; unpaid attempts tucked quietly) */}
              {(confirmedPayments.length > 0 || unpaidPayments.length > 0 || detail.user) && (
                <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                  <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8E8E93]">
                    {confirmedPayments.length > 0 || detail.user ? 'Payments & Credits' : 'Checkout Attempts'}
                  </h3>
                  {confirmedPayments.length > 0 && (
                    <div className="mt-2.5 space-y-2">
                      {confirmedPayments.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#08080A] px-3 py-2 text-[13px]"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-white">
                              {p.plan === 'step2_full_training' ? 'Full Training (8 trials)' : 'Single Trial (Q4 to Q6)'}
                            </p>
                            <p className="truncate font-mono text-[11px] text-[#71717A]">
                              {[p.reference, p.provider].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-mono text-[13px] font-semibold text-white">
                              {formatMoney(p.amount, p.currency)}
                            </p>
                            <p className="text-[11px] font-medium capitalize text-[#34D399]">
                              {p.status}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {unpaidPayments.length > 0 && (
                    <div className={confirmedPayments.length > 0 ? 'mt-2.5 border-t border-white/[0.06] pt-2' : 'mt-2'}>
                      <button
                        type="button"
                        onClick={() => setShowUnpaidAttempts((prev) => !prev)}
                        className="flex w-full items-center justify-between py-1 text-left text-[12px] text-[#8E8E93] hover:text-white"
                      >
                        <span>
                          {unpaidPayments.length} unpaid checkout {unpaidPayments.length === 1 ? 'attempt' : 'attempts'}
                        </span>
                        {showUnpaidAttempts ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {showUnpaidAttempts && (
                        <div className="mt-2 space-y-2">
                          {unpaidPayments.map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#08080A] px-3 py-2 text-[12.5px]"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-[#E4E4E7]">
                                  {p.plan === 'step2_full_training' ? 'Full Training (8 trials)' : 'Single Trial (Q4 to Q6)'}
                                </p>
                                <p className="truncate font-mono text-[11px] text-[#71717A]">
                                  {[p.reference, p.provider].filter(Boolean).join(' · ')}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="font-mono text-[12.5px] font-medium text-[#A1A1AA]">
                                  {formatMoney(p.amount, p.currency)}
                                </p>
                                <p className="text-[11px] font-medium capitalize text-[#FBBF24]">
                                  {p.status}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {detail.user && (
                    <div className={confirmedPayments.length > 0 || unpaidPayments.length > 0 ? 'mt-3 border-t border-white/[0.06] pt-3' : 'mt-2.5'}>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="text-[#A1A1AA]">Interviews left</span>
                        <span className="font-mono font-semibold text-white">
                          {detail.user.credits_remaining}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {[
                          { label: '+1 trial', payload: { delta: 1 } },
                          { label: '+3 trials', payload: { delta: 3 } },
                          { label: '+8 full', payload: { delta: 8, tier: 'full_training' } },
                          { label: 'Reset 0', payload: { credits: 0 } },
                        ].map((action) => (
                          <button
                            key={action.label}
                            type="button"
                            disabled={creditBusy}
                            onClick={() => void handleCredit(action.payload)}
                            className="min-h-[36px] rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[12px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25 disabled:opacity-40"
                          >
                            {action.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* 2. Profile & Verdict Summary (non-empty fields only) */}
              {profileRows.length > 0 && (
                <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                  <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8E8E93]">
                    Visa Profile
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    {profileRows.map((row) => (
                      <div
                        key={row.label}
                        className="rounded-xl border border-white/[0.06] bg-[#08080A] px-3 py-2"
                      >
                        <p className="text-[11px] text-[#71717A]">{row.label}</p>
                        <p className="mt-0.5 text-[13px] font-medium text-[#F5F5F7]">
                          {row.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 3. Collapsed Interview Answers Accordion */}
              {latestSession && latestSession.turns.length > 0 && (
                <section className="rounded-2xl border border-white/[0.08] bg-[#101013]">
                  <button
                    type="button"
                    onClick={() => setShowTurns((prev) => !prev)}
                    className="flex w-full items-center justify-between px-4 py-3.5 text-left text-[13px] font-semibold text-white"
                  >
                    <span>Interview Answers ({Math.ceil(latestSession.turns.length / 2)})</span>
                    {showTurns ? <ChevronUp className="h-4 w-4 text-[#8E8E93]" /> : <ChevronDown className="h-4 w-4 text-[#8E8E93]" />}
                  </button>
                  {showTurns && (
                    <div className="space-y-2 border-t border-white/[0.06] px-4 py-3">
                      {latestSession.turns.map((turn, idx) => (
                        <div
                          key={`${turn.turnNumber}-${turn.role}-${idx}`}
                          className={`rounded-xl border px-3 py-2 text-[12.5px] leading-snug ${
                            turn.role === 'officer'
                              ? 'border-white/[0.06] bg-[#08080A] text-[#A1A1AA]'
                              : 'border-white/[0.1] bg-white/[0.04] text-[#F5F5F7]'
                          }`}
                        >
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#71717A]">
                            Q{turn.turnNumber} · {turn.role === 'officer' ? 'Officer' : 'Applicant'}
                          </p>
                          <p>{turn.text || '(No text recorded)'}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 4. Tag & Private Note */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8E8E93]">
                  Tag &amp; Private Note
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {TAG_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTag(opt.id)}
                      className={`rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
                        tag === opt.id
                          ? 'border-white bg-white text-black'
                          : 'border-white/[0.1] bg-white/[0.03] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder="Write a quick private note..."
                  className="mt-3 w-full rounded-xl border border-white/[0.1] bg-[#08080A] px-3 py-2.5 text-[13px] text-white placeholder:text-[#636366] focus:border-white/25 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={handleSave}
                  className="mt-2.5 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white text-[13px] font-semibold text-black transition-all hover:bg-[#F5F5F7] disabled:opacity-50"
                >
                  {savingMeta ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  <span>Save Note</span>
                </button>
              </section>

              {footerContext && (
                <p className="px-1 text-center text-[11.5px] text-[#71717A]">
                  {footerContext}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* 1. 1-Sentence Plain-English Headline */}
              <div className="rounded-2xl border border-white/[0.1] bg-gradient-to-br from-[#16161B] to-[#0D0D11] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#F59E0B]">
                    What Happened
                  </span>
                  <span className="rounded-full border border-white/[0.1] bg-white/[0.05] px-2.5 py-0.5 font-mono text-[11px] text-[#E4E4E7]">
                    {detail.totalTimeLabel}
                  </span>
                </div>
                <p className="mt-2 text-[14.5px] leading-relaxed text-[#F5F5F7]">
                  {detail.storyHeadline}
                </p>
              </div>

              {/* 2. Visual Milestone Pills */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8E8E93]">
                  How Far They Got
                </h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {detail.milestones.map((m) => (
                    <span
                      key={m.key}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium ${
                        m.state === 'reached'
                          ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#34D399]'
                          : m.state === 'stopped'
                            ? 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#FBBF24]'
                            : 'border-white/[0.06] bg-white/[0.02] text-[#636366]'
                      }`}
                    >
                      {m.state === 'reached' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            m.state === 'stopped' ? 'bg-[#F59E0B]' : 'bg-[#3F3F46]'
                          }`}
                        />
                      )}
                      {m.label}
                    </span>
                  ))}
                </div>
              </section>

              {/* 3. Plain-English Story Timeline */}
              <section className="rounded-2xl border border-white/[0.08] bg-[#101013] p-4">
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8E8E93]">
                  What They Did
                </h3>
                {detail.storyEvents.length === 0 ? (
                  <p className="mt-3 text-[13px] text-[#71717A]">
                    No step-by-step actions recorded yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3 border-l border-white/[0.1] pl-4">
                    {detail.storyEvents.map((ev) => (
                      <div key={ev.eventId} className="relative">
                        <span
                          className={`absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full ring-4 ring-[#101013] ${dotTone(ev.tone)}`}
                        />
                        {ev.gapLabel && (
                          <p className="mb-0.5 text-[10.5px] font-medium text-[#71717A]">
                            {ev.gapLabel}
                          </p>
                        )}
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-[13.5px] font-medium text-white">{ev.title}</p>
                          {ev.timeLabel && (
                            <span className="shrink-0 font-mono text-[10.5px] text-[#71717A]">
                              {ev.timeLabel}
                            </span>
                          )}
                        </div>
                        {ev.detail && (
                          <p className="mt-0.5 text-[12.5px] text-[#A1A1AA]">{ev.detail}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Collapsed Raw Activity Toggle (default closed) */}
              {detail.events.length > 0 && (
                <section className="rounded-2xl border border-white/[0.06] bg-[#101013]">
                  <button
                    type="button"
                    onClick={() => setShowRaw((prev) => !prev)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-[12px] font-medium text-[#8E8E93] hover:text-white"
                  >
                    <span>Show raw activity ({detail.events.length})</span>
                    {showRaw ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                  {showRaw && (
                    <div className="max-h-60 space-y-1.5 overflow-y-auto border-t border-white/[0.06] px-4 py-3 font-mono text-[11px] text-[#A1A1AA]">
                      {detail.events.map((ev) => (
                        <div key={ev.event_id} className="rounded-lg bg-[#08080A] px-2.5 py-1.5">
                          <span className="text-white">{ev.event_name}</span>
                          {ev.screen ? <span className="text-[#71717A]"> · {ev.screen}</span> : null}
                          {ev.meta_json ? (
                            <p className="mt-0.5 break-all text-[10px] text-[#71717A]">{ev.meta_json}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>

        {/* Sticky Mobile Footer */}
        <div className="flex items-center gap-2.5 border-t border-white/[0.08] bg-[#101013] px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {detail?.person.email && (
            <a
              href={`mailto:${detail.person.email}`}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white text-[13.5px] font-semibold text-black transition-all hover:bg-[#F5F5F7]"
            >
              <Mail className="h-4 w-4" />
              <span>Email Applicant</span>
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`h-11 rounded-xl border border-white/[0.1] bg-white/[0.04] px-5 text-[13.5px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25 ${
              detail?.person.email ? '' : 'w-full'
            }`}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
