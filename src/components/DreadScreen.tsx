import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Volume2 } from 'lucide-react';
import { VISA_TYPE_LABEL, type IntakeProfile } from '../types/visatrial';
import { evaluateContradictions } from '../lib/contradictions';
import { REFUSAL_STATS_BY_REGION } from '../lib/routing';
import { unlockAudioContext } from '../lib/audioRecorder';
import {
  detectInAppBrowser,
  requestMicrophoneAccess,
  type InAppBrowserInfo,
} from '../lib/inAppBrowser';

interface DreadScreenProps {
  intake: IntakeProfile;
  skipScan?: boolean;
  hasSavedVerdict?: boolean;
  onBack?: () => void;
  onViewVerdict?: () => void;
  onMicBlocked: (info: InAppBrowserInfo) => void;
  onEnterVoice: () => void;
  onEnterSilent: () => void;
}

export function DreadScreen({
  intake,
  skipScan = false,
  hasSavedVerdict = false,
  onBack,
  onViewVerdict,
  onMicBlocked,
  onEnterVoice,
  onEnterSilent,
}: DreadScreenProps) {
  const [phase, setPhase] = useState<'scanning' | 'ready'>(skipScan ? 'ready' : 'scanning');
  const [revealedFlags, setRevealedFlags] = useState(skipScan ? 3 : 0);
  const [progress, setProgress] = useState(skipScan ? 100 : 12);
  const [unlocking, setUnlocking] = useState(false);

  const contradiction = useMemo(() => evaluateContradictions(intake), [intake]);

  const statLine = useMemo(() => {
    const country = intake.country?.toUpperCase() ?? '';
    if (country === 'NG') {
      return intake.visaType === 'f1'
        ? { label: 'Nigeria F-1', rate: REFUSAL_STATS_BY_REGION.AFRICA_F1.rate }
        : { label: REFUSAL_STATS_BY_REGION.NG.label, rate: REFUSAL_STATS_BY_REGION.NG.rate };
    }
    if (country === 'GH') return REFUSAL_STATS_BY_REGION.GH;
    if (country === 'KE') return REFUSAL_STATS_BY_REGION.KE;
    if (country === 'IN') return REFUSAL_STATS_BY_REGION.IN;
    return intake.visaType === 'f1'
      ? REFUSAL_STATS_BY_REGION.AFRICA_F1
      : REFUSAL_STATS_BY_REGION.NG;
  }, [intake.country, intake.visaType]);

  useEffect(() => {
    if (skipScan) {
      return;
    }
    const t1 = window.setTimeout(() => {
      setRevealedFlags(1);
      setProgress(38);
    }, 650);
    const t2 = window.setTimeout(() => {
      setRevealedFlags(2);
      setProgress(70);
    }, 1450);
    const t3 = window.setTimeout(() => {
      setRevealedFlags(3);
      setProgress(100);
    }, 2250);
    const tDone = window.setTimeout(() => {
      setPhase('ready');
    }, 3000);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(tDone);
    };
  }, [skipScan]);

  const handleEnableAudio = async () => {
    setUnlocking(true);
    try {
      await unlockAudioContext();
      const hasMic = await requestMicrophoneAccess(5000);
      if (hasMic) {
        onEnterVoice();
      } else {
        onMicBlocked(detectInAppBrowser());
      }
    } catch {
      onMicBlocked(detectInAppBrowser());
    } finally {
      setUnlocking(false);
    }
  };

  const severityLabel =
    contradiction.severity === 'critical'
      ? 'CRITICAL'
      : contradiction.severity === 'high'
        ? 'HIGH RISK'
        : 'ELEVATED';

  const severityColor =
    contradiction.severity === 'critical'
      ? 'text-[#EF4444] border-[#EF4444]/35 bg-[#EF4444]/10'
      : contradiction.severity === 'high'
        ? 'text-[#F59E0B] border-[#F59E0B]/35 bg-[#F59E0B]/10'
        : 'text-[#D4D4D8] border-white/15 bg-white/[0.05]';

  const flagDotColor =
    contradiction.severity === 'critical'
      ? 'bg-[#EF4444] shadow-[0_0_8px_rgba(239,68,68,0.65)]'
      : 'bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.55)]';

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#050507] font-sans text-[#F5F5F7]">
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.12]" />

      <header className="relative z-10 border-b border-white/[0.06] bg-[#050507]/95 px-5 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between text-[11px] font-medium uppercase tracking-[0.12em] md:max-w-2xl">
          <div className="flex items-center gap-2.5">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to step 6"
                className="inline-flex items-center text-[#8E8E93] transition-colors hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <span className="text-[#8E8E93]">REVIEWING CASE FILE</span>
          </div>
          <span
            className={`font-mono ${
              phase === 'ready' ? 'text-[#F59E0B]' : 'text-[#A1A1AA]'
            }`}
          >
            {phase === 'ready' ? 'OFFICER READY' : `${progress}%`}
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-8 md:max-w-2xl md:py-12">
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101013] p-5 shadow-[0_20px_50px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.06)] md:p-8">
          {phase === 'scanning' && (
            <div className="scan-sweep pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-[#EF4444]/10 to-transparent" />
          )}

          <div className="relative flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E8E93]">
                CASE FILE · {VISA_TYPE_LABEL[intake.visaType].toUpperCase()}
              </p>
              <h1 className="mt-1.5 text-[20px] leading-[1.15] font-bold tracking-[-0.03em] text-white sm:text-[22px] md:text-[26px]">
                {phase === 'scanning'
                  ? 'Scanning your profile...'
                  : 'File loaded. Officer is waiting.'}
              </h1>
            </div>
            <span
              className={`mt-1 shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] ${severityColor}`}
            >
              {severityLabel}
            </span>
          </div>

          {/* Progress strip */}
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full bg-[#EF4444] transition-all duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* 2026 Real Refusal Baseline */}
          <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#08080A] px-3.5 py-2.5">
            <span className="text-[13px] text-[#A1A1AA]">
              {statLine.label} refusal rate (2026)
            </span>
            <span className="font-mono text-[13px] font-semibold text-[#EF4444]">
              {statLine.rate.toFixed(1)}%
            </span>
          </div>

          {/* 3 Dread Flags */}
          <div className="mt-4 space-y-2.5">
            {contradiction.dreadFlags.slice(0, 3).map((flag, idx) => {
              const visible = idx < revealedFlags;
              return (
                <div
                  key={flag}
                  className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-all duration-300 ${
                    visible
                      ? 'translate-y-0 border-white/[0.08] bg-white/[0.03] opacity-100'
                      : 'translate-y-1 border-transparent bg-white/[0.015] opacity-30'
                  }`}
                >
                  <span
                    className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${
                      visible ? `rec-dot ${flagDotColor}` : 'bg-[#3F3F46]'
                    }`}
                  />
                  <span className="text-[13.5px] leading-snug text-[#E4E4E7]">
                    {flag}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Action area after 3s */}
          {phase === 'ready' && (
            <div className="fade-up mt-6 space-y-3 border-t border-white/[0.07] pt-5">
              {hasSavedVerdict && onViewVerdict ? (
                <>
                  <button
                    type="button"
                    onClick={onViewVerdict}
                    className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold whitespace-nowrap text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
                  >
                    <span>View officer flag</span>
                    <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onBack}
                    className="block w-full py-1.5 text-center text-[12.5px] text-[#8E8E93] transition-colors hover:text-[#D4D4D8]"
                  >
                    Edit your answers
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={unlocking}
                    onClick={handleEnableAudio}
                    className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold whitespace-nowrap text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-60"
                  >
                    <Volume2 className="h-4 w-4 shrink-0" />
                    <span>Face the officer</span>
                    <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={onEnterSilent}
                    className="block w-full py-1.5 text-center text-[12.5px] text-[#8E8E93] transition-colors hover:text-[#D4D4D8]"
                  >
                    Can&apos;t talk right now? Switch to silent typing
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
