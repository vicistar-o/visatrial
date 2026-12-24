import { ArrowRight, CheckCircle2, FileWarning, Share2 } from 'lucide-react';
import { useState } from 'react';
import type { IntakeProfile, VerdictReport } from '../types/visatrial';
import { SlipCardModal } from './SlipCardModal';
import { LegalFooter } from './LegalFooter';

interface CorrectionsReportProps {
  verdict: VerdictReport;
  intake: IntakeProfile;
  isFirstTrial: boolean;
  onRealityCheck: () => void;
  onOpenDashboard: () => void;
  onStartAnother: () => void;
}

function cleanQuestionText(text: string): string {
  return text.replace(/\s*—\s*and\s+/gi, '. ').replace(/\s*—\s*/g, ', ');
}

export function CorrectionsReport({
  verdict,
  intake,
  isFirstTrial,
  onRealityCheck,
  onOpenDashboard,
  onStartAnother,
}: CorrectionsReportProps) {
  const [slipOpen, setSlipOpen] = useState(false);

  const isApprovedScore = verdict.readiness_score >= 85;
  const isApprovedVerdict = isApprovedScore || verdict.verdict_status === 'APPROVED_READY';
  const hasFullTraining = !isFirstTrial;

  const stampConfig =
    verdict.verdict_status === 'REFUSED_214B' && !isApprovedScore
      ? {
          line1: 'REFUSED',
          line2: 'SECTION 214(B)',
          slipLabel: 'REFUSED · SECTION 214(B)',
          slipType: 'refused' as const,
          border: 'border-[#EF4444]',
          text: 'text-[#EF4444]',
          bg: 'bg-[#EF4444]/10',
        }
      : isApprovedVerdict
        ? hasFullTraining
          ? {
              line1: 'APPROVED',
              line2: 'INTERVIEW PASS',
              slipLabel: 'APPROVED · INTERVIEW PASS',
              slipType: 'approved' as const,
              border: 'border-[#10B981]',
              text: 'text-[#10B981]',
              bg: 'bg-[#10B981]/10',
            }
          : {
              line1: 'PASSED',
              line2: 'STANDARD OFFICER',
              slipLabel: 'PASSED · STANDARD OFFICER',
              slipType: 'approved' as const,
              border: 'border-[#10B981]',
              text: 'text-[#10B981]',
              bg: 'bg-[#10B981]/10',
            }
        : {
            line1: 'BORDERLINE',
            line2: 'HIGH RISK',
            slipLabel: 'BORDERLINE · HIGH RISK',
            slipType: 'borderline' as const,
            border: 'border-[#F59E0B]',
            text: 'text-[#F59E0B]',
            bg: 'bg-[#F59E0B]/10',
          };

  const scoreColor =
    verdict.readiness_score >= 75
      ? 'text-[#10B981]'
      : verdict.readiness_score >= 55
        ? 'text-[#F59E0B]'
        : 'text-[#EF4444]';

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#050507] font-sans text-[#F5F5F7]">
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#050507]/95 px-5 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between md:max-w-2xl lg:max-w-6xl lg:px-3">
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
            CONFIDENTIAL DEBRIEF
          </span>
          <button
            type="button"
            onClick={() => setSlipOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#101013] px-3 py-1.5 text-[12px] font-medium text-[#F5F5F7] transition-colors hover:border-white/25"
          >
            <Share2 className="h-3.5 w-3.5 text-[#A1A1AA]" />
            <span>Save verdict slip</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 space-y-5 px-5 py-6 md:max-w-2xl md:py-8 lg:grid lg:max-w-6xl lg:grid-cols-12 lg:items-start lg:gap-8 lg:space-y-0 lg:px-8 lg:py-10">
        {/* Sticky Left Column on Desktop: Verdict Stamp + Primary CTA */}
        <div className="space-y-4 lg:col-span-4 lg:sticky lg:top-20">
        {/* Verdict Stamp Card */}
        <section className="rounded-2xl border border-white/[0.09] bg-[#101013] p-5 shadow-[0_20px_50px_rgba(0,0,0,0.6),inset_0_1px_0_0_rgba(255,255,255,0.06)] md:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
                INTERVIEW DETERMINATION
              </p>
              <div
                className={`stamp-animate mt-3 inline-flex flex-col items-center justify-center rounded-lg border-2 px-4 py-2 text-center ${stampConfig.border} ${stampConfig.bg} ${stampConfig.text}`}
              >
                <span className="text-[17px] leading-none font-extrabold tracking-[0.12em]">
                  {stampConfig.line1}
                </span>
                <span className="mt-1 font-mono text-[10px] font-semibold tracking-[0.16em] opacity-90">
                  {stampConfig.line2}
                </span>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
                Readiness
              </p>
              <p className={`mt-1.5 font-mono text-3xl font-bold tabular-nums ${scoreColor}`}>
                {verdict.readiness_score}
                <span className="text-sm text-[#71717A]"> / 100</span>
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-white/[0.07] bg-[#08080A] p-4">
            {isApprovedScore ? (
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#10B981]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Officer Note · Question <span className="font-mono">#{verdict.fatal_moment_turn}</span>
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-400">
                <FileWarning className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Fatal Moment · Question <span className="font-mono">#{verdict.fatal_moment_turn}</span>
                </span>
              </div>
            )}
            <p className="mt-1.5 text-[14px] leading-[1.5] text-[#E4E4E7]">
              {verdict.fatal_moment_summary}
            </p>
          </div>
        </section>

        {/* Desktop CTA positioned directly under Verdict Card */}
        <div className="hidden lg:block lg:pt-1">
          {!hasFullTraining ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={onRealityCheck}
                className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
              >
                <span>
                  {isApprovedScore
                    ? 'Can you survive a Hostile Officer?'
                    : 'Am I ready for the real embassy?'}
                </span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="block w-full py-1 text-center text-[12.5px] text-[#71717A] transition-colors hover:text-[#D4D4D8]"
              >
                Go to dashboard
              </button>
            </div>
          ) : isApprovedScore ? (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setSlipOpen(true)}
                className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
              >
                <span>Share my Approved slip</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="flex h-12 w-full items-center justify-center rounded-2xl border border-white/[0.1] bg-[#101013] px-5 text-[14px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25"
              >
                Back to dashboard
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onStartAnother}
                className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
              >
                <span>Start next trial</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="flex h-12 w-full items-center justify-center rounded-2xl border border-white/[0.1] bg-[#101013] px-5 text-[14px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25"
              >
                Back to dashboard
              </button>
            </div>
          )}
        </div>
        </div>

        {/* Line-by-line Corrections */}
        <section className="space-y-3.5 lg:col-span-8 lg:space-y-4">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8E8E93]">
              Turn-by-Turn {isApprovedScore ? 'Review' : 'Corrections'} ({verdict.corrections.length})
            </h2>
          </div>

          {verdict.corrections.map((item) => {
            const strongTurn = Boolean(item.is_strong) || isApprovedScore;
            return (
              <article
                key={`${item.turn_number}-${item.question}`}
                className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101013]"
              >
                <div className="border-b border-white/[0.07] bg-white/[0.025] px-4 py-3">
                  <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#8E8E93]">
                    Question #{item.turn_number}
                  </span>
                  <p className="mt-1 text-[14.5px] leading-[1.45] font-medium text-white">
                    {cleanQuestionText(item.question)}
                  </p>
                </div>

                <div className="divide-y divide-white/[0.07] text-[14px]">
                  <div
                    className={`border-l-2 px-4 py-3 ${
                      strongTurn
                        ? 'border-white/15 bg-white/[0.025]'
                        : 'border-[#EF4444] bg-[#EF4444]/[0.04]'
                    }`}
                  >
                    <p
                      className={`text-[10.5px] font-semibold uppercase tracking-[0.1em] ${
                        strongTurn ? 'text-[#A1A1AA]' : 'text-[#EF4444]'
                      }`}
                    >
                      What you said
                    </p>
                    <p className="mt-1 leading-[1.5] text-[#E4E4E7]">
                      {item.what_you_said}
                    </p>
                  </div>

                  <div
                    className={`border-l-2 px-4 py-3 ${
                      strongTurn
                        ? 'border-[#10B981]/50 bg-[#10B981]/[0.03]'
                        : 'border-[#F59E0B] bg-[#F59E0B]/[0.04]'
                    }`}
                  >
                    <p
                      className={`text-[10.5px] font-semibold uppercase tracking-[0.1em] ${
                        strongTurn ? 'text-[#10B981]/90' : 'text-[#F59E0B]'
                      }`}
                    >
                      What the officer heard
                    </p>
                    <p className="mt-1 leading-[1.5] text-[#D4D4D8]">
                      {item.what_officer_heard}
                    </p>
                  </div>

                  <div className="border-l-2 border-[#10B981] bg-[#10B981]/[0.04] px-4 py-3">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#10B981]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{strongTurn ? 'Even sharper version' : 'What gets approved'}</span>
                    </div>
                    <p className="mt-1 leading-[1.5] text-[#F5F5F7]">
                      {item.what_gets_approved}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        {/* Tier & Verdict-Aware Bottom CTA (mobile & tablet) */}
        <section className="pt-2 pb-2 lg:hidden">
          {!hasFullTraining ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={onRealityCheck}
                className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
              >
                <span>
                  {isApprovedScore
                    ? 'Can you survive a Hostile Officer?'
                    : 'Am I ready for the real embassy?'}
                </span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="block w-full py-1 text-center text-[12.5px] text-[#71717A] transition-colors hover:text-[#D4D4D8]"
              >
                Go to dashboard
              </button>
            </div>
          ) : isApprovedScore ? (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setSlipOpen(true)}
                className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
              >
                <span>Share my Approved slip</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="flex h-12 w-full items-center justify-center rounded-2xl border border-white/[0.1] bg-[#101013] px-5 text-[14px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25"
              >
                Back to dashboard
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onStartAnother}
                className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
              >
                <span>Start next trial</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="flex h-12 w-full items-center justify-center rounded-2xl border border-white/[0.1] bg-[#101013] px-5 text-[14px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25"
              >
                Back to dashboard
              </button>
            </div>
          )}
        </section>
      </main>

      <LegalFooter />

      <SlipCardModal
        open={slipOpen}
        onClose={() => setSlipOpen(false)}
        statusLabel={stampConfig.slipLabel}
        stampLine1={stampConfig.line1}
        stampLine2={stampConfig.line1 === 'APPROVED' ? 'INTERVIEW PASS' : stampConfig.line2}
        score={verdict.readiness_score}
        verdictType={stampConfig.slipType}
        visaType={intake.visaType}
        flagLine={verdict.fatal_moment_summary}
      />
    </div>
  );
}
