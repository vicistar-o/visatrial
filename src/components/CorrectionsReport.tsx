import { Award, CheckCircle2, FileWarning, RotateCcw, Share2 } from 'lucide-react';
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

export function CorrectionsReport({
  verdict,
  intake,
  isFirstTrial,
  onRealityCheck,
  onOpenDashboard,
  onStartAnother,
}: CorrectionsReportProps) {
  const [slipOpen, setSlipOpen] = useState(false);

  const stampConfig =
    verdict.verdict_status === 'REFUSED_214B'
      ? {
          label: 'REFUSED — SECTION 214(b)',
          slipType: 'refused' as const,
          border: 'border-[#DC2626]',
          text: 'text-[#DC2626]',
          bg: 'bg-[#DC2626]/10',
        }
      : verdict.verdict_status === 'BORDERLINE_HIGH_RISK'
        ? {
            label: 'BORDERLINE — HIGH RISK',
            slipType: 'borderline' as const,
            border: 'border-[#D97706]',
            text: 'text-[#D97706]',
            bg: 'bg-[#D97706]/10',
          }
        : {
            label: 'APPROVED — READY',
            slipType: 'approved' as const,
            border: 'border-[#10B981]',
            text: 'text-[#10B981]',
            bg: 'bg-[#10B981]/10',
          };

  const scoreColor =
    verdict.readiness_score >= 75
      ? 'text-[#10B981]'
      : verdict.readiness_score >= 55
        ? 'text-[#D97706]'
        : 'text-[#DC2626]';

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#090B0E] text-[#E6EDF3]">
      <header className="sticky top-0 z-20 border-b border-[#1E2530] bg-[#090B0E]/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
          <span className="text-[#8B949E]">CONFIDENTIAL DEBRIEF</span>
          <button
            type="button"
            onClick={() => setSlipOpen(true)}
            className="inline-flex items-center gap-1.5 rounded border border-[#1E2530] bg-[#11151C] px-2.5 py-1 text-[#E6EDF3] transition-colors hover:border-[#8B949E]/50"
          >
            <Share2 className="h-3 w-3" />
            <span>Save 9:16 Slip</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 space-y-5 px-4 py-6">
        {/* Verdict Stamp Card */}
        <section className="rounded-lg border border-[#1E2530] bg-[#11151C] p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
                WINDOW #4 DETERMINATION
              </p>
              <div
                className={`stamp-animate mt-2 inline-block rounded border-2 px-3 py-1.5 font-mono text-[12px] font-bold uppercase tracking-[0.12em] ${stampConfig.border} ${stampConfig.bg} ${stampConfig.text}`}
              >
                {stampConfig.label}
              </div>
            </div>

            <div className="shrink-0 text-right">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B949E]">
                Readiness Score
              </p>
              <p className={`mt-1 font-mono text-3xl font-bold tabular-nums ${scoreColor}`}>
                {verdict.readiness_score}
                <span className="text-sm text-[#8B949E]"> / 100</span>
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-md border border-[#1E2530] bg-[#090B0E] p-3.5">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#D97706]">
              <FileWarning className="h-3.5 w-3.5" />
              <span>Fatal Moment · Question #{verdict.fatal_moment_turn}</span>
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#E6EDF3]">
              {verdict.fatal_moment_summary}
            </p>
          </div>
        </section>

        {/* Line-by-line Corrections */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8B949E]">
              Turn-by-Turn Corrections ({verdict.corrections.length})
            </h2>
          </div>

          {verdict.corrections.map((item) => (
            <article
              key={`${item.turn_number}-${item.question}`}
              className="overflow-hidden rounded-lg border border-[#1E2530] bg-[#11151C]"
            >
              <div className="border-b border-[#1E2530] bg-[#181E27]/60 px-4 py-2.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B949E]">
                  Question #{item.turn_number}
                </span>
                <p className="mt-0.5 text-[13px] font-medium text-[#E6EDF3]">
                  {item.question}
                </p>
              </div>

              <div className="divide-y divide-[#1E2530] text-[13px]">
                <div className="border-l-2 border-[#DC2626] bg-[#DC2626]/[0.04] px-4 py-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#DC2626]">
                    What you said
                  </p>
                  <p className="mt-1 leading-relaxed text-[#E6EDF3]">
                    {item.what_you_said}
                  </p>
                </div>

                <div className="border-l-2 border-[#D97706] bg-[#D97706]/[0.04] px-4 py-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#D97706]">
                    What the officer heard
                  </p>
                  <p className="mt-1 leading-relaxed text-[#E6EDF3]/90">
                    {item.what_officer_heard}
                  </p>
                </div>

                <div className="border-l-2 border-[#10B981] bg-[#10B981]/[0.04] px-4 py-3">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#10B981]">
                    <CheckCircle2 className="h-3 w-3" />
                    <span>What gets approved</span>
                  </div>
                  <p className="mt-1 leading-relaxed text-[#E6EDF3]">
                    {item.what_gets_approved}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </section>

        {/* Bottom CTA */}
        <section className="pt-2">
          {isFirstTrial ? (
            <button
              type="button"
              onClick={onRealityCheck}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-5 py-3.5 text-[14px] font-semibold text-[#090B0E] transition-colors hover:bg-white"
            >
              <span>Am I ready for the real embassy? →</span>
            </button>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onStartAnother}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-5 py-3.5 text-[14px] font-semibold text-[#090B0E] transition-colors hover:bg-white"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Start another trial</span>
              </button>
              <button
                type="button"
                onClick={onOpenDashboard}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-[#1E2530] bg-[#11151C] px-5 py-3 text-[13px] font-medium text-[#E6EDF3] transition-colors hover:border-[#8B949E]/50"
              >
                <Award className="h-4 w-4 text-[#8B949E]" />
                <span>Back to dashboard</span>
              </button>
            </div>
          )}
        </section>
      </main>

      <LegalFooter />

      <SlipCardModal
        open={slipOpen}
        onClose={() => setSlipOpen(false)}
        statusLabel={stampConfig.label}
        score={verdict.readiness_score}
        verdictType={stampConfig.slipType}
        visaType={intake.visaType}
        flagLine={verdict.fatal_moment_summary}
      />
    </div>
  );
}
