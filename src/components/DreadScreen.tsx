import { useEffect, useMemo, useState } from 'react';
import { Keyboard, ShieldAlert, Volume2 } from 'lucide-react';
import type { IntakeProfile } from '../types/visatrial';
import { VISA_TYPE_LABEL } from '../types/visatrial';
import { evaluateContradictions } from '../lib/contradictions';
import { REFUSAL_STATS_BY_REGION } from '../lib/routing';
import { unlockAudioContext } from '../lib/audioRecorder';
import { detectInAppBrowser } from '../lib/inAppBrowser';

interface DreadScreenProps {
  intake: IntakeProfile;
  inAppDismissed: boolean;
  onInAppDetected: (appName: 'TikTok' | 'Instagram' | 'Facebook' | null) => void;
  onEnterVoice: () => void;
  onEnterSilent: () => void;
}

export function DreadScreen({
  intake,
  inAppDismissed,
  onInAppDetected,
  onEnterVoice,
  onEnterSilent,
}: DreadScreenProps) {
  const [phase, setPhase] = useState<'scanning' | 'ready'>('scanning');
  const [revealedFlags, setRevealedFlags] = useState(0);
  const [progress, setProgress] = useState(12);
  const [unlocking, setUnlocking] = useState(false);

  const contradiction = useMemo(() => evaluateContradictions(intake), [intake]);

  const statLine = useMemo(() => {
    const country = intake.country?.toUpperCase() ?? '';
    if (country === 'NG') return REFUSAL_STATS_BY_REGION.NG;
    if (country === 'GH') return REFUSAL_STATS_BY_REGION.GH;
    if (country === 'KE') return REFUSAL_STATS_BY_REGION.KE;
    if (country === 'IN') return REFUSAL_STATS_BY_REGION.IN;
    return intake.visaType === 'f1'
      ? REFUSAL_STATS_BY_REGION.AFRICA_F1
      : REFUSAL_STATS_BY_REGION.NG;
  }, [intake.country, intake.visaType]);

  useEffect(() => {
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
      const detected = detectInAppBrowser();
      if (detected.isInApp && !inAppDismissed) {
        onInAppDetected(detected.appName);
      } else {
        setPhase('ready');
      }
    }, 3000);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(tDone);
    };
  }, [inAppDismissed, onInAppDetected]);

  const handleEnableAudio = async () => {
    setUnlocking(true);
    try {
      await unlockAudioContext();
    } catch {
      // Proceed even if AudioContext unlock throws on restricted browsers.
    } finally {
      setUnlocking(false);
      onEnterVoice();
    }
  };

  const severityColor =
    contradiction.severity === 'critical'
      ? 'text-[#DC2626] border-[#DC2626]/40 bg-[#DC2626]/10'
      : contradiction.severity === 'high'
        ? 'text-[#D97706] border-[#D97706]/40 bg-[#D97706]/10'
        : 'text-[#E6EDF3] border-[#1E2530] bg-[#181E27]';

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#090B0E] text-[#E6EDF3]">
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-30" />

      <header className="relative z-10 border-b border-[#1E2530] bg-[#11151C]/90 px-4 py-3">
        <div className="mx-auto flex max-w-lg items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
          <span className="text-[#8B949E]">CONSULAR FILE COMPILATION</span>
          <span className={phase === 'ready' ? 'text-[#D97706]' : 'text-[#E6EDF3]'}>
            {phase === 'ready' ? 'READY AT BOOTH 4' : `${progress}%`}
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-8">
        <div className="relative overflow-hidden rounded-lg border border-[#1E2530] bg-[#11151C] p-5">
          {phase === 'scanning' && (
            <div className="scan-sweep pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-[#DC2626]/10 to-transparent" />
          )}

          <div className="relative flex items-center justify-between border-b border-[#1E2530] pb-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
                DOSSIER // {VISA_TYPE_LABEL[intake.visaType].toUpperCase()}
              </p>
              <h1 className="mt-1 text-lg font-bold tracking-tight text-[#E6EDF3]">
                {phase === 'scanning'
                  ? 'Scanning DS-160 profile...'
                  : 'File loaded. Officer is waiting.'}
              </h1>
            </div>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${severityColor}`}
            >
              {contradiction.severity}
            </span>
          </div>

          {/* Progress strip */}
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[#090B0E]">
            <div
              className="h-full bg-[#DC2626] transition-all duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* 2026 Real Refusal Baseline */}
          <div className="mt-4 flex items-center justify-between rounded border border-[#1E2530] bg-[#090B0E] px-3 py-2.5 font-mono text-[11px]">
            <span className="text-[#8B949E]">
              2026 BASELINE ({statLine.label})
            </span>
            <span className="font-semibold text-[#DC2626]">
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
                  className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 transition-all duration-300 ${
                    visible
                      ? 'translate-y-0 border-[#1E2530] bg-[#181E27]/80 opacity-100'
                      : 'translate-y-1 border-transparent bg-[#090B0E]/40 opacity-25'
                  }`}
                >
                  <ShieldAlert
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      visible ? 'text-[#D97706]' : 'text-[#8B949E]'
                    }`}
                  />
                  <span className="font-mono text-[12px] leading-snug text-[#E6EDF3]">
                    {flag}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Action area after 3s */}
          {phase === 'ready' && (
            <div className="fade-up mt-6 space-y-3 border-t border-[#1E2530] pt-5">
              <button
                type="button"
                disabled={unlocking}
                onClick={handleEnableAudio}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-4 py-3.5 text-[14px] font-semibold text-[#090B0E] transition-colors hover:bg-white active:scale-[0.99] disabled:opacity-60"
              >
                <Volume2 className="h-4 w-4" />
                <span>Step up to Window #4 (Enable Audio)</span>
              </button>

              <button
                type="button"
                onClick={onEnterSilent}
                className="flex w-full items-center justify-center gap-1.5 py-2 font-mono text-[11px] text-[#8B949E] underline decoration-[#1E2530] underline-offset-4 transition-colors hover:text-[#E6EDF3]"
              >
                <Keyboard className="h-3.5 w-3.5" />
                <span>Can&apos;t talk right now? Use Silent Typing Mode</span>
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
