import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  Mic,
  RefreshCw,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  OFFICER_MODE_LABEL,
  type CutOffDecision,
  type FreeTurnResult,
  type InputMode,
  type IntakeProfile,
  type OfficerMode,
  type VerdictReport,
} from '../types/visatrial';
import {
  analyzeTranscriptText,
  isSilentOrTroll,
  selectCutOffClip,
  selectQ1Clip,
  selectQ2Clip,
  selectQ3Clip,
} from '../lib/routing';
import {
  InterviewRecorder,
  unlockAudioContext,
  type EmbassyAudioPlayer,
} from '../lib/audioRecorder';
import { ramAudioStore } from '../lib/storage';
import { submitInterviewTurn } from '../lib/api';

const VOICE_LIMIT_SECONDS = 30;
const SILENT_LIMIT_SECONDS = 25;
const SILENT_HESITATION_THRESHOLD_SECONDS = 4;

export interface PaidTurnState {
  sessionId: string;
  email: string;
  turn: number;
  officerText: string;
  officerAudioBase64: string | null;
  officerMode: OfficerMode;
}

interface PendingSubmission {
  turn: number;
  inputMode: InputMode;
  hesitationSeconds: number;
  durationSeconds: number;
  audioBlob?: Blob;
  mimeType?: string;
  typedText?: string;
}

interface EmbassyWindowProps {
  mode: 'free' | 'paid';
  intake: IntakeProfile;
  inputMode: InputMode;
  audioPlayer: EmbassyAudioPlayer;
  paidState?: PaidTurnState | null;
  initialFreeTurn?: 1 | 2 | 3;
  initialFreeTurns?: FreeTurnResult[];
  frozen?: boolean;
  overlay?: ReactNode;
  onInputModeChange: (next: InputMode) => void;
  onFreeProgressChange?: (turns: FreeTurnResult[], nextTurn: 1 | 2 | 3) => void;
  onFreeze?: (turns: FreeTurnResult[], cutOff: CutOffDecision) => void;
  onPaidComplete?: (verdict: VerdictReport, sessionId: string) => void;
}

export function EmbassyWindow({
  mode,
  intake,
  inputMode,
  audioPlayer,
  paidState,
  initialFreeTurn = 1,
  initialFreeTurns = [],
  frozen = false,
  overlay,
  onInputModeChange,
  onFreeProgressChange,
  onFreeze,
  onPaidComplete,
}: EmbassyWindowProps) {
  const [freeTurn, setFreeTurn] = useState<1 | 2 | 3>(initialFreeTurn);
  const [freeResults, setFreeResults] = useState<FreeTurnResult[]>(initialFreeTurns);

  const [paidTurn, setPaidTurn] = useState<number>(paidState?.turn ?? 4);
  const [paidOfficerText, setPaidOfficerText] = useState<string>(paidState?.officerText ?? '');

  const [officerSpeaking, setOfficerSpeaking] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceRemaining, setVoiceRemaining] = useState(VOICE_LIMIT_SECONDS);
  const [autoStopToast, setAutoStopToast] = useState<string | null>(null);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [pendingSub, setPendingSub] = useState<PendingSubmission | null>(null);
  const [muted, setMuted] = useState(false);

  // Silent Typing Mode state
  const [typedText, setTypedText] = useState('');
  const [silentRemaining, setSilentRemaining] = useState(SILENT_LIMIT_SECONDS);
  const [silentHesitationFlash, setSilentHesitationFlash] = useState(false);
  const promptShownAtRef = useRef<number>(0);
  const firstKeyAtRef = useRef<number | null>(null);

  const recorderRef = useRef<InterviewRecorder | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const silentTimerRef = useRef<number | null>(null);
  const lastPlayedKeyRef = useRef<string>('');
  const latestPaidAudioRef = useRef<string | null>(paidState?.officerAudioBase64 ?? null);
  const mountedRef = useRef(true);

  const activeTurnNumber = mode === 'free' ? freeTurn : paidTurn;
  const activeFreeClip =
    freeTurn === 1
      ? selectQ1Clip(intake)
      : freeTurn === 2
        ? selectQ2Clip(intake)
        : selectQ3Clip(intake);
  const activeQuestionText = mode === 'free' ? activeFreeClip.text : paidOfficerText;

  // Ambient embassy room loop
  useEffect(() => {
    mountedRef.current = true;
    if (!muted) {
      audioPlayer.startAmbience?.();
    }
    return () => {
      mountedRef.current = false;
      audioPlayer.stopAmbience?.();
      audioPlayer.stopActive();
      if (voiceTimerRef.current !== null) window.clearInterval(voiceTimerRef.current);
      if (silentTimerRef.current !== null) window.clearInterval(silentTimerRef.current);
    };
  }, [audioPlayer]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      audioPlayer.setMuted?.(next);
      return next;
    });
  };

  const resetSilentClock = useCallback(() => {
    promptShownAtRef.current = Date.now();
    firstKeyAtRef.current = null;
    setSilentRemaining(SILENT_LIMIT_SECONDS);
    setSilentHesitationFlash(false);
  }, []);

  const handleRepeatQuestion = useCallback(async () => {
    if (frozen || reviewing || recording || officerSpeaking || inputMode !== 'voice') {
      return;
    }
    if (muted) {
      setMuted(false);
      audioPlayer.setMuted?.(false);
    }
    await unlockAudioContext();
    setOfficerSpeaking(true);
    try {
      if (mode === 'free') {
        await audioPlayer.playClip(activeFreeClip.src);
      } else if (latestPaidAudioRef.current) {
        await audioPlayer.playBase64Mp3(latestPaidAudioRef.current, paidOfficerText);
      } else if (paidOfficerText) {
        await audioPlayer.speakFallback?.(paidOfficerText);
      }
    } catch {
      // Keep caption visible if replay fails.
    } finally {
      if (mountedRef.current) {
        setOfficerSpeaking(false);
        resetSilentClock();
      }
    }
  }, [
    frozen,
    reviewing,
    recording,
    officerSpeaking,
    inputMode,
    muted,
    audioPlayer,
    mode,
    activeFreeClip.src,
    paidOfficerText,
    resetSilentClock,
  ]);

  // Auto-play officer audio whenever question changes (and not frozen)
  useEffect(() => {
    if (frozen || reviewing) return;

    const playKey =
      mode === 'free'
        ? `free-${freeTurn}-${activeFreeClip.id}-${retryNotice ? 'r' : 'n'}`
        : `paid-${paidState?.sessionId ?? 'none'}-${paidTurn}-${paidOfficerText}`;

    if (lastPlayedKeyRef.current === playKey) return;
    lastPlayedKeyRef.current = playKey;

    if (mode === 'free' && retryNotice) {
      // Retry prompt audio and silent clock were already reset in handleFreeTurnFinished.
      promptShownAtRef.current = Date.now();
      firstKeyAtRef.current = null;
      return;
    }

    let cancelled = false;

    const playPrompt = async () => {
      setOfficerSpeaking(true);
      try {
        if (inputMode === 'voice') {
          if (mode === 'free') {
            await audioPlayer.playClip(activeFreeClip.src);
          } else if (paidState?.officerAudioBase64) {
            await audioPlayer.playBase64Mp3(paidState.officerAudioBase64);
          } else if (paidOfficerText) {
            await audioPlayer.speakFallback?.(paidOfficerText);
          }
        }
      } catch {
        // Browser autoplay or playback failure — captions remain visible.
      } finally {
        if (!cancelled && mountedRef.current) {
          setOfficerSpeaking(false);
          resetSilentClock();
        }
      }
    };

    void playPrompt();

    return () => {
      cancelled = true;
    };
  }, [
    mode,
    freeTurn,
    activeFreeClip.id,
    activeFreeClip.src,
    paidState?.sessionId,
    paidState?.officerAudioBase64,
    paidTurn,
    paidOfficerText,
    inputMode,
    frozen,
    reviewing,
    retryNotice,
    audioPlayer,
    resetSilentClock,
  ]);

  const stopVoiceTimer = () => {
    if (voiceTimerRef.current !== null) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
  };

  // Send a paid turn (reused for network-drop retry button!)
  const sendPaidSubmission = useCallback(
    async (sub: PendingSubmission) => {
      if (!paidState) return;
      setReviewing(true);
      setNetworkError(null);
      setPendingSub(sub);

      if (!muted) {
        void audioPlayer.playKeyboardFx();
      }

      try {
        const res = await submitInterviewTurn({
          sessionId: paidState.sessionId,
          email: paidState.email,
          inputMode: sub.inputMode,
          hesitationSeconds: sub.hesitationSeconds,
          durationSeconds: sub.durationSeconds,
          audio: sub.audioBlob,
          typedText: sub.typedText,
        });

        if (!mountedRef.current) return;

        setPendingSub(null);
        setReviewing(false);

        if (res.endInterview && res.verdict) {
          onPaidComplete?.(res.verdict, res.sessionId);
          return;
        }

        setPaidTurn(res.turn);
        setPaidOfficerText(res.officerText);
        latestPaidAudioRef.current = res.officerAudioBase64;
        setTypedText('');
        firstKeyAtRef.current = null;
        setSilentRemaining(SILENT_LIMIT_SECONDS);
        setSilentHesitationFlash(false);

        // Play the new officer turn immediately in voice mode
        const nextKey = `paid-${paidState.sessionId}-${res.turn}-${res.officerText}`;
        lastPlayedKeyRef.current = nextKey;
        if (inputMode === 'voice') {
          setOfficerSpeaking(true);
          try {
            if (res.officerAudioBase64) {
              await audioPlayer.playBase64Mp3(res.officerAudioBase64);
            } else {
              await audioPlayer.speakFallback?.(res.officerText);
            }
          } catch {
            // Keep captions visible if audio fails.
          } finally {
            if (mountedRef.current) {
              setOfficerSpeaking(false);
              resetSilentClock();
            }
          }
        } else {
          resetSilentClock();
        }
      } catch (err) {
        if (!mountedRef.current) return;
        setReviewing(false);
        setNetworkError(
          err instanceof Error && err.message
            ? `Network dropped — Tap to resend answer (${err.message})`
            : 'Network dropped — Tap to resend answer',
        );
      }
    },
    [paidState, muted, audioPlayer, inputMode, onPaidComplete, resetSilentClock],
  );

  // Process a completed Free-Stage turn
  const handleFreeTurnFinished = useCallback(
    async (turnResult: FreeTurnResult) => {
      // Check silent / troll on every free question
      const silentCheck = isSilentOrTroll({
        inputMode: turnResult.inputMode,
        hasRealVoice: turnResult.hasRealVoice,
        speakingDurationSeconds: turnResult.speakingDurationSeconds,
        wordCount: turnResult.wordCount,
      });

      if (silentCheck) {
        setRetryNotice(
          "I didn't hear an answer. Freezing up at the window is an instant refusal. Speak clearly and try again.",
        );
        if (turnResult.inputMode === 'voice') {
          setOfficerSpeaking(true);
          try {
            await audioPlayer.playClip('/audio/cut_silent.mp3');
          } catch {
            // Ignore playback failure.
          } finally {
            if (mountedRef.current) setOfficerSpeaking(false);
          }
        }
        resetSilentClock();
        return;
      }

      setRetryNotice(null);
      const updated = [...freeResults.filter((t) => t.turnNumber !== freeTurn), turnResult].sort(
        (a, b) => a.turnNumber - b.turnNumber,
      );
      setFreeResults(updated);

      if (freeTurn < 3) {
        const nextTurn: 1 | 2 | 3 = freeTurn === 1 ? 2 : 3;
        onFreeProgressChange?.(updated, nextTurn);
        setReviewing(true);
        if (!muted) {
          void audioPlayer.playKeyboardFx();
        }
        window.setTimeout(() => {
          if (!mountedRef.current) return;
          setReviewing(false);
          setTypedText('');
          setFreeTurn(nextTurn);
        }, 1250);
        return;
      }

      // Q3 done: run cut-off decision (aligned with Q2/Q3 diagnosis), play keyboard FX + cut-off clip, then freeze!
      const q2Turn = updated.find((t) => t.turnNumber === 2);
      const decision = selectCutOffClip(turnResult, q2Turn);
      if (decision.needsRetry) {
        setRetryNotice(decision.text);
        if (turnResult.inputMode === 'voice') {
          setOfficerSpeaking(true);
          try {
            await audioPlayer.playClip(`/audio/${decision.clipId}.mp3`);
          } catch {
            // Ignore playback failure.
          } finally {
            if (mountedRef.current) setOfficerSpeaking(false);
          }
        }
        resetSilentClock();
        return;
      }

      setReviewing(true);
      try {
        if (!muted) {
          await audioPlayer.playKeyboardFx();
        }
      } catch {
        // Ignore FX failure.
      }
      if (!mountedRef.current) return;
      setReviewing(false);

      if (turnResult.inputMode === 'voice') {
        setOfficerSpeaking(true);
        try {
          await audioPlayer.playClip(`/audio/${decision.clipId}.mp3`);
        } catch {
          // Proceed to freeze even if audio interrupted.
        } finally {
          if (mountedRef.current) setOfficerSpeaking(false);
        }
      }

      onFreeze?.(updated, decision);
    },
    [freeResults, freeTurn, muted, audioPlayer, onFreeProgressChange, onFreeze, resetSilentClock],
  );

  // Stop voice recording and process result
  const finishVoiceRecording = useCallback(
    async (triggeredByAutoStop = false) => {
      stopVoiceTimer();
      const rec = recorderRef.current;
      if (!rec) return;
      recorderRef.current = null;
      setRecording(false);
      setAudioLevel(0);

      if (triggeredByAutoStop) {
        setAutoStopToast("That's enough, I have my answer");
        window.setTimeout(() => setAutoStopToast(null), 3200);
      }

      let recorded;
      try {
        recorded = await rec.stop();
      } catch {
        setMicError('Could not finalize recording. Try again.');
        return;
      }

      if (mode === 'free') {
        ramAudioStore.saveBlob(freeTurn, recorded.blob);
        const turnResult: FreeTurnResult = {
          turnNumber: freeTurn,
          clipId: activeFreeClip.id,
          questionText: activeFreeClip.text,
          transcript: recorded.transcript,
          hesitationSeconds: recorded.hesitationSeconds,
          speakingDurationSeconds: recorded.speakingDurationSeconds,
          hasRealVoice: recorded.hasRealVoice,
          fillerCount: recorded.fillerCount,
          fillersFound: recorded.fillersFound,
          dangerWordsFound: recorded.dangerWordsFound,
          wordCount: recorded.wordCount,
          inputMode: 'voice',
          avgRms: recorded.avgRms,
          peakRms: recorded.peakRms,
          midPauseCount: recorded.midPauseCount,
        };
        await handleFreeTurnFinished(turnResult);
      } else {
        await sendPaidSubmission({
          turn: paidTurn,
          inputMode: 'voice',
          hesitationSeconds: recorded.hesitationSeconds,
          durationSeconds: recorded.speakingDurationSeconds,
          audioBlob: recorded.blob,
          mimeType: recorded.mimeType,
          typedText: recorded.transcript || undefined,
        });
      }
    },
    [mode, freeTurn, activeFreeClip.id, activeFreeClip.text, handleFreeTurnFinished, sendPaidSubmission, paidTurn],
  );

  const startVoiceRecording = async () => {
    if (recording || officerSpeaking || reviewing || frozen) return;
    audioPlayer.stopActive();
    setMicError(null);
    setRetryNotice(null);
    setNetworkError(null);
    setVoiceRemaining(VOICE_LIMIT_SECONDS);

    try {
      const rec = new InterviewRecorder({
        maxDurationSeconds: VOICE_LIMIT_SECONDS,
        onLevel: (level) => {
          if (mountedRef.current) setAudioLevel(level);
        },
        onAutoStop: () => {
          void finishVoiceRecording(true);
        },
      });
      await rec.start();
      recorderRef.current = rec;
      setRecording(true);

      const startedAt = Date.now();
      voiceTimerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        const left = Math.max(0, VOICE_LIMIT_SECONDS - elapsed);
        setVoiceRemaining(left);
        if (left <= 0) {
          stopVoiceTimer();
        }
      }, 100);
    } catch {
      setMicError(
        'Microphone access blocked or unavailable. Allow mic access or switch to Silent Typing Mode below.',
      );
    }
  };

  // Submit Silent Typing Mode answer
  const handleSilentSubmit = useCallback(
    async (autoExpired = false) => {
      if (reviewing || frozen) return;
      const trimmed = typedText.trim();
      const elapsedSec = Math.min(
        SILENT_LIMIT_SECONDS,
        Math.max(0, (Date.now() - promptShownAtRef.current) / 1000),
      );
      const hesitationSec =
        firstKeyAtRef.current !== null
          ? Math.max(0, (firstKeyAtRef.current - promptShownAtRef.current) / 1000)
          : elapsedSec;
      const analysis = analyzeTranscriptText(trimmed);

      if (autoExpired && analysis.wordCount < 4) {
        setAutoStopToast("That's enough, I have my answer");
        window.setTimeout(() => setAutoStopToast(null), 2800);
      }

      if (mode === 'free') {
        const turnResult: FreeTurnResult = {
          turnNumber: freeTurn,
          clipId: activeFreeClip.id,
          questionText: activeFreeClip.text,
          transcript: trimmed,
          hesitationSeconds: Number(hesitationSec.toFixed(2)),
          speakingDurationSeconds: Number(elapsedSec.toFixed(2)),
          hasRealVoice: analysis.wordCount >= 4,
          fillerCount: analysis.fillerCount,
          fillersFound: analysis.fillersFound,
          dangerWordsFound: analysis.dangerWordsFound,
          wordCount: analysis.wordCount,
          inputMode: 'silent',
        };
        setTypedText('');
        await handleFreeTurnFinished(turnResult);
      } else {
        if (!trimmed) {
          setRetryNotice('Type your answer before submitting.');
          return;
        }
        await sendPaidSubmission({
          turn: paidTurn,
          inputMode: 'silent',
          hesitationSeconds: Number(hesitationSec.toFixed(2)),
          durationSeconds: Number(elapsedSec.toFixed(2)),
          typedText: trimmed,
        });
      }
    },
    [
      reviewing,
      frozen,
      typedText,
      mode,
      freeTurn,
      activeFreeClip.id,
      activeFreeClip.text,
      handleFreeTurnFinished,
      sendPaidSubmission,
      paidTurn,
    ],
  );

  // Silent Typing Mode 25-second draining bar + 4s hesitation flash
  useEffect(() => {
    if (inputMode !== 'silent' || officerSpeaking || reviewing || frozen || pendingSub) {
      if (silentTimerRef.current !== null) {
        window.clearInterval(silentTimerRef.current);
        silentTimerRef.current = null;
      }
      return;
    }

    if (promptShownAtRef.current === 0) {
      promptShownAtRef.current = Date.now();
    }

    silentTimerRef.current = window.setInterval(() => {
      const elapsed = (Date.now() - promptShownAtRef.current) / 1000;
      const left = Math.max(0, SILENT_LIMIT_SECONDS - elapsed);
      setSilentRemaining(left);

      if (firstKeyAtRef.current === null && elapsed >= SILENT_HESITATION_THRESHOLD_SECONDS) {
        setSilentHesitationFlash(true);
      }

      if (left <= 0) {
        if (silentTimerRef.current !== null) {
          window.clearInterval(silentTimerRef.current);
          silentTimerRef.current = null;
        }
        void handleSilentSubmit(true);
      }
    }, 120);

    return () => {
      if (silentTimerRef.current !== null) {
        window.clearInterval(silentTimerRef.current);
        silentTimerRef.current = null;
      }
    };
  }, [inputMode, officerSpeaking, reviewing, frozen, pendingSub, handleSilentSubmit]);

  const handleTypingChange = (val: string) => {
    if (firstKeyAtRef.current === null && val.length > 0) {
      firstKeyAtRef.current = Date.now();
      setSilentHesitationFlash(false);
    }
    setTypedText(val);
  };

  const formattedVoiceTime = `00:${Math.ceil(voiceRemaining).toString().padStart(2, '0')}`;
  const silentPct = (silentRemaining / SILENT_LIMIT_SECONDS) * 100;
  const levelBars = [0.45, 0.75, 1.0, 0.85, 0.6, 0.9, 0.5];
  const intercomBars = [
    { heightClass: 'h-3.5', delay: '0ms', duration: '980ms' },
    { heightClass: 'h-6', delay: '140ms', duration: '880ms' },
    { heightClass: 'h-8', delay: '280ms', duration: '1080ms' },
    { heightClass: 'h-9', delay: '80ms', duration: '920ms' },
    { heightClass: 'h-7', delay: '220ms', duration: '1040ms' },
    { heightClass: 'h-5', delay: '340ms', duration: '900ms' },
    { heightClass: 'h-3', delay: '160ms', duration: '1020ms' },
  ];

  const silentIsCritical = silentHesitationFlash || silentRemaining <= 5;
  const silentIsAmber = !silentIsCritical && silentRemaining <= 11;
  const silentBarColorClass = silentIsCritical
    ? 'bg-red-500'
    : silentIsAmber
      ? 'bg-amber-400'
      : 'bg-white/80';
  const silentTimeColorClass = silentIsCritical
    ? 'text-[#EF4444]'
    : silentIsAmber
      ? 'text-amber-400'
      : 'text-[#A1A1AA]';
  const hasEnoughTyped = typedText.trim().length >= 3;

  return (
    <div className="relative flex h-dvh flex-col justify-between overflow-hidden bg-[#050507] font-sans text-[#F5F5F7]">
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.12]" />

      {/* Top LED Status Bar */}
      <header className="relative z-10 shrink-0 border-b border-white/[0.06] bg-[#050507]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-3 text-[11px] font-medium uppercase tracking-[0.1em] md:max-w-2xl md:px-6 lg:max-w-6xl lg:px-8 lg:py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                officerSpeaking
                  ? 'rec-dot bg-[#F59E0B]'
                  : recording || silentHesitationFlash
                    ? 'rec-dot bg-[#EF4444]'
                    : 'bg-[#10B981]'
              }`}
            />
            <span className="truncate font-semibold text-[#F5F5F7]">
              WINDOW 4 · NOW SERVING
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded-lg border border-white/[0.09] bg-[#101013] px-2 py-0.5 font-mono text-[11px] text-[#E4E4E7]">
              Q{activeTurnNumber} / 6
            </span>
            <span className="hidden rounded-lg border border-white/[0.09] bg-[#101013] px-2 py-0.5 font-mono text-[10px] text-[#8E8E93] sm:inline">
              {mode === 'paid' && paidState
                ? OFFICER_MODE_LABEL[paidState.officerMode]
                : inputMode === 'voice'
                  ? 'VOICE'
                  : 'TYPING'}
            </span>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute ambient FX' : 'Mute ambient FX'}
              className="rounded-lg border border-white/[0.09] bg-[#101013] p-1.5 text-[#8E8E93] transition-colors hover:text-white"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Booth Content — Vertical on mobile/tablet, Dual-Pane Intercom Desk on desktop */}
      <main
        className={`relative z-10 mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col justify-between gap-3 px-4 py-3.5 transition-opacity duration-300 md:max-w-2xl md:gap-5 md:px-6 md:py-6 lg:grid lg:max-w-6xl lg:grid-cols-12 lg:items-center lg:gap-8 lg:px-8 lg:py-8 ${
          frozen ? 'pointer-events-none opacity-45 blur-[1px]' : 'opacity-100'
        }`}
      >
        {/* Centerpiece Frosted Glass Embassy Intercom */}
        <section className="relative flex shrink flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101013] p-4 shadow-[0_20px_50px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.06)] md:p-6 lg:col-span-7 lg:min-h-[420px] lg:justify-between lg:p-8">
          <div className="scanline-overlay absolute inset-0" />

          {mode === 'paid' && (
            <div className="relative mb-1 flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/[0.08] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-300/95">
                <span className="rec-dot h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
                <span>LIVE FOLLOW-UP</span>
              </span>
            </div>
          )}

          <div className="relative flex flex-col items-center py-2 text-center lg:flex-1 lg:justify-center lg:py-6">
            {/* Frosted Acoustic Intercom Ring + 7 Live Animated Audio Bars */}
            <div
              className={`relative flex h-20 w-20 items-center justify-center rounded-full border bg-[#070709] transition-colors duration-300 sm:h-24 sm:w-24 md:h-28 md:w-28 lg:h-36 lg:w-36 ${
                silentHesitationFlash
                  ? 'border-[#EF4444]/60 shadow-[0_0_24px_rgba(239,68,68,0.22)]'
                  : officerSpeaking
                    ? 'border-[#F59E0B]/50 shadow-[0_0_24px_rgba(245,158,11,0.16)]'
                    : recording
                      ? 'border-[#EF4444]/50 shadow-[0_0_20px_rgba(239,68,68,0.18)]'
                      : 'border-white/[0.1]'
              }`}
            >
              <div className="scanline-overlay absolute inset-0 rounded-full" />

              {officerSpeaking && (
                <>
                  <div className="intercom-ring absolute inset-0 rounded-full border-2 border-[#F59E0B]/55" />
                  <div
                    className="intercom-ring absolute inset-0 rounded-full border border-white/25"
                    style={{ animationDelay: '0.55s' }}
                  />
                </>
              )}

              {silentHesitationFlash && !officerSpeaking && (
                <>
                  <div className="intercom-ring absolute inset-0 rounded-full border-2 border-[#EF4444]/65" />
                  <div
                    className="intercom-ring absolute inset-0 rounded-full border border-[#EF4444]/40"
                    style={{ animationDelay: '0.5s' }}
                  />
                </>
              )}

              <div aria-hidden="true" className="relative flex items-center gap-[3.5px]">
                {intercomBars.map((bar, idx) => {
                  const barColor = silentHesitationFlash
                    ? 'bg-[#EF4444]'
                    : officerSpeaking
                      ? idx % 2 === 0
                        ? 'bg-[#F59E0B]'
                        : 'bg-white/90'
                      : recording
                        ? 'bg-[#EF4444]'
                        : 'bg-white/25';

                  return (
                    <span
                      key={idx}
                      className={`w-[3px] rounded-full transition-colors duration-300 ${bar.heightClass} ${barColor} ${
                        officerSpeaking || silentHesitationFlash || recording
                          ? 'intercom-bar'
                          : 'opacity-45'
                      }`}
                      style={
                        officerSpeaking || silentHesitationFlash || recording
                          ? {
                              animationDelay: bar.delay,
                              animationDuration: silentHesitationFlash ? '750ms' : bar.duration,
                            }
                          : { transform: 'scaleY(0.32)' }
                      }
                    />
                  );
                })}
              </div>
            </div>

            <p
              className={`mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] ${
                silentHesitationFlash
                  ? 'text-[#EF4444]'
                  : officerSpeaking
                    ? 'text-[#F59E0B]'
                    : reviewing && mode === 'paid'
                      ? 'text-[#F59E0B]/90'
                      : recording
                        ? 'text-[#EF4444]'
                        : 'text-[#8E8E93]'
              }`}
            >
              {reviewing
                ? mode === 'paid'
                  ? 'OFFICER TYPING NOTES...'
                  : 'REVIEWING YOUR FILE...'
                : officerSpeaking
                  ? 'OFFICER SPEAKING'
                  : recording
                    ? 'RECORDING YOUR RESPONSE'
                    : 'AWAITING YOUR ANSWER'}
            </p>
          </div>

          {/* Crisp Subtitle Caption Box */}
          <div className="relative mt-1.5 rounded-xl border border-white/[0.07] bg-[#08080A] px-4 py-3 md:px-5 md:py-4 lg:mt-4 lg:px-6 lg:py-5">
            {reviewing ? (
              mode === 'paid' ? (
                <div className="flex items-center justify-center gap-2 py-1.5 font-mono text-[11.5px] font-medium uppercase tracking-[0.12em] text-[#A1A1AA]">
                  <span>OFFICER TYPING NOTES</span>
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span
                      className="rec-dot h-1 w-1 rounded-full bg-[#F59E0B]"
                      style={{ animationDelay: '0ms' }}
                    />
                    <span
                      className="rec-dot h-1 w-1 rounded-full bg-[#F59E0B]"
                      style={{ animationDelay: '220ms' }}
                    />
                    <span
                      className="rec-dot h-1 w-1 rounded-full bg-[#F59E0B]"
                      style={{ animationDelay: '440ms' }}
                    />
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 py-1.5 text-[13px] text-[#8E8E93]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#F59E0B]" />
                  <span>Officer is reviewing your file...</span>
                </div>
              )
            ) : (
              <div>
                <p className="text-[15.5px] leading-[1.45] font-medium text-[#F5F5F7] md:text-[17px] lg:text-[19px] lg:leading-[1.5]">
                  {activeQuestionText || 'Preparing your interview...'}
                </p>
                {inputMode === 'voice' && activeQuestionText && !recording && !officerSpeaking && (
                  <div className="mt-2.5 flex justify-end border-t border-white/[0.06] pt-2">
                    <button
                      type="button"
                      onClick={() => void handleRepeatQuestion()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11.5px] font-medium text-[#A1A1AA] transition-colors hover:border-white/20 hover:text-white active:scale-[0.98]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Repeat question</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Desk Column on Desktop: Alerts + Input Controls */}
        <div className="flex shrink-0 flex-col gap-3 lg:col-span-5 lg:gap-4">
        {/* Status Alerts / Toasts */}
        {(autoStopToast || retryNotice || micError || (networkError && pendingSub)) && (
          <div className="shrink-0 space-y-2">
            {autoStopToast && (
              <div className="fade-up rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-center text-[12.5px] font-medium text-amber-200">
                {autoStopToast}
              </div>
            )}

            {retryNotice && (
              <div className="fade-up flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-[13px] leading-snug text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                <span>{retryNotice}</span>
              </div>
            )}

            {micError && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-[12.5px] text-amber-200">
                {micError}
              </div>
            )}

            {networkError && pendingSub && (
              <button
                type="button"
                onClick={() => sendPaidSubmission(pendingSub)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/60 bg-red-950/40 px-4 py-3 text-[13px] font-semibold text-red-200 transition-colors hover:bg-red-950/60"
              >
                <RefreshCw className="h-4 w-4" />
                <span>{networkError}</span>
              </button>
            )}
          </div>
        )}

        {/* Input Controls: Voice Mode or Silent Typing Mode */}
        <section className="shrink-0 pb-1">
          {inputMode === 'voice' ? (
            <div className="rounded-2xl border border-white/[0.09] bg-[#101013] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] md:p-5 lg:p-6">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.1em]">
                <span
                  className={
                    officerSpeaking
                      ? 'text-[#F59E0B]/90'
                      : recording
                        ? 'text-red-300'
                        : 'text-[#8E8E93]'
                  }
                >
                  {officerSpeaking
                    ? 'LISTEN · OFFICER SPEAKING'
                    : recording
                      ? 'RECORDING · TAP TO SUBMIT'
                      : 'YOUR TURN · TAP TO SPEAK'}
                </span>
                {!officerSpeaking && (
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      recording && voiceRemaining <= 6 ? 'text-[#EF4444]' : 'text-[#F5F5F7]'
                    }`}
                  >
                    {formattedVoiceTime}
                  </span>
                )}
              </div>

              {/* Live Waveform Level Bar */}
              <div className="my-3.5 flex h-7 items-center justify-center gap-1.5">
                {levelBars.map((weight, i) => {
                  const pct = recording ? Math.max(14, Math.min(100, audioLevel * 180 * weight)) : 14;
                  return (
                    <span
                      key={i}
                      className={`w-1.5 rounded-full transition-all duration-75 ${
                        recording ? 'bg-[#EF4444]' : 'bg-white/[0.1]'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                disabled={officerSpeaking || reviewing || Boolean(pendingSub)}
                onClick={recording ? () => finishVoiceRecording(false) : startVoiceRecording}
                className={`flex h-13 w-full items-center justify-center gap-2.5 rounded-2xl px-5 text-[15px] font-semibold transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
                  recording
                    ? 'bg-[#DC2626] text-white'
                    : 'bg-white text-black hover:bg-[#F5F5F7]'
                }`}
              >
                {recording ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    <span>Stop &amp; Submit Answer</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-5 w-5" />
                    <span>{officerSpeaking ? 'Officer speaking...' : 'Tap to speak'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={recording || reviewing}
                onClick={() => {
                  audioPlayer.stopActive();
                  setOfficerSpeaking(false);
                  resetSilentClock();
                  onInputModeChange('silent');
                }}
                className="mt-3 block w-full py-1 text-center text-[12.5px] text-[#8E8E93] transition-colors hover:text-[#D4D4D8] disabled:opacity-40"
              >
                Switch to silent typing
              </button>
            </div>
          ) : (
            <div
              className={`rounded-2xl border p-4 transition-colors md:p-5 lg:p-6 ${
                silentHesitationFlash
                  ? 'hesitation-flash border-[#EF4444]'
                  : 'border-white/[0.09] bg-[#101013] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]'
              }`}
            >
              {/* 25s Draining Bar: White -> Amber -> Crimson */}
              <div className="mb-2 flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.1em]">
                <span className={silentHesitationFlash ? 'font-semibold text-red-300' : 'text-[#8E8E93]'}>
                  {silentHesitationFlash
                    ? 'OFFICER WAITING · HESITATION DETECTED'
                    : 'TYPING MODE'}
                </span>
                <span className={`font-mono tabular-nums font-semibold ${silentTimeColorClass}`}>
                  {Math.ceil(silentRemaining)}s
                </span>
              </div>
              <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className={`h-full rounded-full transition-[width,background-color] duration-150 ease-linear ${silentBarColorClass} ${
                    silentIsCritical ? 'rec-dot' : ''
                  }`}
                  style={{ width: `${silentPct}%` }}
                />
              </div>

              <textarea
                rows={2}
                value={typedText}
                disabled={reviewing || Boolean(pendingSub)}
                onChange={(e) => handleTypingChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (hasEnoughTyped) {
                      void handleSilentSubmit(false);
                    }
                  }
                }}
                placeholder="Type your answer..."
                className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#08080A] px-3.5 py-2.5 text-[14.5px] text-[#F5F5F7] placeholder:text-[#71717A] focus:border-white/30 focus:outline-none disabled:opacity-50 lg:min-h-[140px] lg:p-4 lg:text-[15.5px]"
              />

              <button
                type="button"
                disabled={reviewing || Boolean(pendingSub) || !hasEnoughTyped}
                onClick={() => handleSilentSubmit(false)}
                className={`mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-[14.5px] font-semibold transition-all active:scale-[0.98] ${
                  hasEnoughTyped && !reviewing && !pendingSub
                    ? 'bg-white text-black hover:bg-[#F5F5F7]'
                    : 'cursor-not-allowed bg-white/[0.08] text-[#71717A]'
                }`}
              >
                <span>Answer officer</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                disabled={reviewing}
                onClick={() => onInputModeChange('voice')}
                className="mt-2.5 block w-full py-1 text-center text-[12.5px] text-[#8E8E93] transition-colors hover:text-[#D4D4D8] disabled:opacity-40"
              >
                Switch to voice mode
              </button>
              <p className="mt-1 hidden text-center text-[11px] text-[#52525B] lg:block">
                Press Enter to submit · Shift + Enter for new line
              </p>
            </div>
          )}
        </section>
        </div>
      </main>

      {/* Overlay slot for FreezePaywallModal */}
      {overlay}
    </div>
  );
}
