import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Keyboard,
  Loader2,
  Mic,
  RefreshCw,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CutOffDecision,
  FreeTurnResult,
  InputMode,
  IntakeProfile,
  OfficerMode,
  VerdictReport,
} from '../types/visatrial';
import { OFFICER_MODE_LABEL } from '../types/visatrial';
import {
  analyzeTranscriptText,
  isSilentOrTroll,
  selectCutOffClip,
  selectQ1Clip,
  selectQ2Clip,
  selectQ3Clip,
} from '../lib/routing';
import { EmbassyAudioPlayer, InterviewRecorder } from '../lib/audioRecorder';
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
  frozen?: boolean;
  overlay?: ReactNode;
  onInputModeChange: (next: InputMode) => void;
  onFreeze?: (turns: FreeTurnResult[], cutOff: CutOffDecision) => void;
  onPaidComplete?: (verdict: VerdictReport, sessionId: string) => void;
}

export function EmbassyWindow({
  mode,
  intake,
  inputMode,
  audioPlayer,
  paidState,
  frozen = false,
  overlay,
  onInputModeChange,
  onFreeze,
  onPaidComplete,
}: EmbassyWindowProps) {
  const [freeTurn, setFreeTurn] = useState<1 | 2 | 3>(1);
  const [freeResults, setFreeResults] = useState<FreeTurnResult[]>([]);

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
  const promptShownAtRef = useRef<number>(Date.now());
  const firstKeyAtRef = useRef<number | null>(null);

  const recorderRef = useRef<InterviewRecorder | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const silentTimerRef = useRef<number | null>(null);
  const lastPlayedKeyRef = useRef<string>('');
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

  // Sync new paid turn payload coming from parent
  useEffect(() => {
    if (mode !== 'paid' || !paidState) return;
    setPaidTurn(paidState.turn);
    setPaidOfficerText(paidState.officerText);
    setRetryNotice(null);
    setNetworkError(null);
    setPendingSub(null);
    setTypedText('');
    firstKeyAtRef.current = null;
    setSilentRemaining(SILENT_LIMIT_SECONDS);
    setSilentHesitationFlash(false);
  }, [mode, paidState?.sessionId, paidState?.turn, paidState?.officerText]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetSilentClock = useCallback(() => {
    promptShownAtRef.current = Date.now();
    firstKeyAtRef.current = null;
    setSilentRemaining(SILENT_LIMIT_SECONDS);
    setSilentHesitationFlash(false);
  }, []);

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
      // Retry prompt audio already played before state reset.
      resetSilentClock();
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
        setReviewing(true);
        if (!muted) {
          void audioPlayer.playKeyboardFx();
        }
        window.setTimeout(() => {
          if (!mountedRef.current) return;
          setReviewing(false);
          setTypedText('');
          setFreeTurn((prev) => (prev === 1 ? 2 : 3));
        }, 1250);
        return;
      }

      // Q3 done: run cut-off decision, play keyboard FX + cut-off clip, then freeze Window #4!
      const decision = selectCutOffClip(turnResult);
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
    [freeResults, freeTurn, muted, audioPlayer, onFreeze, resetSilentClock],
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
          dangerWordsFound: recorded.dangerWordsFound,
          wordCount: recorded.wordCount,
          inputMode: 'voice',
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

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#090B0E] text-[#E6EDF3]">
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-25" />

      {/* Top LED Status Bar */}
      <header className="relative z-10 border-b border-[#1E2530] bg-[#11151C]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-3 font-mono text-[10px] uppercase tracking-[0.12em]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                officerSpeaking
                  ? 'rec-dot bg-[#D97706]'
                  : recording
                    ? 'rec-dot bg-[#DC2626]'
                    : 'bg-[#10B981]'
              }`}
            />
            <span className="truncate font-semibold text-[#E6EDF3]">
              WINDOW 4 — NOW SERVING
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded border border-[#1E2530] bg-[#090B0E] px-2 py-0.5 text-[#E6EDF3]">
              Q{activeTurnNumber} / 6
            </span>
            <span className="hidden rounded border border-[#1E2530] bg-[#090B0E] px-2 py-0.5 text-[#8B949E] sm:inline">
              {mode === 'paid' && paidState
                ? OFFICER_MODE_LABEL[paidState.officerMode]
                : inputMode === 'voice'
                  ? 'VOICE'
                  : 'SILENT'}
            </span>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute ambient FX' : 'Mute ambient FX'}
              className="rounded border border-[#1E2530] bg-[#090B0E] p-1 text-[#8B949E] transition-colors hover:text-[#E6EDF3]"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Booth Content */}
      <main
        className={`relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col justify-between px-4 py-5 transition-opacity duration-300 ${
          frozen ? 'pointer-events-none opacity-45 blur-[1px]' : 'opacity-100'
        }`}
      >
        {/* Centerpiece Frosted Glass Embassy Booth */}
        <section className="frosted-glass relative overflow-hidden rounded-lg border border-[#1E2530] p-5 shadow-2xl shadow-black/60">
          <div className="scanline-overlay absolute inset-0" />

          <div className="relative flex flex-col items-center py-4 text-center">
            <div className="relative flex h-24 w-24 items-center justify-center rounded-full border border-[#1E2530] bg-[#090B0E]/85">
              {officerSpeaking && (
                <>
                  <div className="intercom-ring absolute inset-0 rounded-full border-2 border-[#D97706]/60" />
                  <div
                    className="intercom-ring absolute inset-0 rounded-full border border-[#D97706]/40"
                    style={{ animationDelay: '0.55s' }}
                  />
                </>
              )}
              <svg
                viewBox="0 0 64 64"
                className={`h-16 w-16 transition-colors duration-300 ${
                  officerSpeaking ? 'text-[#E6EDF3]/85' : 'text-[#8B949E]/70'
                }`}
                fill="currentColor"
                aria-hidden="true"
              >
                <circle cx="32" cy="21" r="10.5" />
                <path d="M12 55c0-10.5 9-18 20-18s20 7.5 20 18v2H12v-2z" />
              </svg>
            </div>

            <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-[#D97706]">
              {reviewing
                ? 'OFFICER IS REVIEWING YOUR FILE...'
                : officerSpeaking
                  ? 'OFFICER SPEAKING — INTERCOM ACTIVE'
                  : recording
                    ? 'RECORDING YOUR RESPONSE'
                    : 'AWAITING YOUR ANSWER'}
            </p>
          </div>

          {/* Crisp Subtitle Caption Box */}
          <div className="relative mt-2 rounded-md border border-[#1E2530] bg-[#090B0E]/90 px-4 py-3.5">
            {reviewing ? (
              <div className="flex items-center justify-center gap-2 py-2 font-mono text-[12px] text-[#8B949E]">
                <Loader2 className="h-4 w-4 animate-spin text-[#D97706]" />
                <span>Officer is reviewing your file...</span>
              </div>
            ) : (
              <p className="text-[15px] leading-relaxed font-medium text-[#E6EDF3]">
                {activeQuestionText || 'Preparing Window #4...'}
              </p>
            )}
          </div>
        </section>

        {/* Status Alerts / Toasts */}
        <div className="my-3 space-y-2">
          {autoStopToast && (
            <div className="fade-up rounded-md border border-[#D97706]/50 bg-[#D97706]/15 px-3 py-2 text-center font-mono text-[11px] font-semibold text-[#FDE68A]">
              {autoStopToast}
            </div>
          )}

          {retryNotice && (
            <div className="fade-up flex items-start gap-2 rounded-md border border-[#DC2626]/50 bg-[#DC2626]/15 px-3 py-2.5 text-[12.5px] leading-snug text-[#FCA5A5]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>{retryNotice}</span>
            </div>
          )}

          {micError && (
            <div className="rounded-md border border-[#D97706]/50 bg-[#D97706]/15 px-3 py-2 font-mono text-[11px] text-[#FDE68A]">
              {micError}
            </div>
          )}

          {networkError && pendingSub && (
            <button
              type="button"
              onClick={() => sendPaidSubmission(pendingSub)}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[#DC2626] bg-[#DC2626]/15 px-4 py-3 font-mono text-[12px] font-semibold text-[#FCA5A5] transition-colors hover:bg-[#DC2626]/25"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{networkError}</span>
            </button>
          )}
        </div>

        {/* Input Controls: Voice Mode or Silent Typing Mode */}
        <section className="space-y-3 pb-2">
          {inputMode === 'voice' ? (
            <div className="rounded-lg border border-[#1E2530] bg-[#11151C] p-4">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-[#8B949E]">
                  {recording ? 'TAP TO SUBMIT EARLY' : 'TAP MICROPHONE TO ANSWER'}
                </span>
                <span
                  className={`tabular-nums font-semibold ${
                    recording && voiceRemaining <= 6 ? 'text-[#DC2626]' : 'text-[#E6EDF3]'
                  }`}
                >
                  {formattedVoiceTime}
                </span>
              </div>

              {/* Live Waveform Level Bar */}
              <div className="my-4 flex h-8 items-center justify-center gap-1.5">
                {levelBars.map((weight, i) => {
                  const pct = recording ? Math.max(12, Math.min(100, audioLevel * 180 * weight)) : 12;
                  return (
                    <span
                      key={i}
                      className={`w-1.5 rounded-full transition-all duration-75 ${
                        recording ? 'bg-[#DC2626]' : 'bg-[#1E2530]'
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
                className={`flex w-full items-center justify-center gap-2.5 rounded-md px-5 py-4 text-[15px] font-semibold transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${
                  recording
                    ? 'border border-[#DC2626] bg-[#DC2626] text-white'
                    : 'border border-[#E6EDF3]/20 bg-[#E6EDF3] text-[#090B0E] hover:bg-white'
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
                    <span>{officerSpeaking ? 'Officer speaking...' : 'Hold / Tap to Answer'}</span>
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
                className="mt-3 flex w-full items-center justify-center gap-1.5 py-1 font-mono text-[11px] text-[#8B949E] underline decoration-[#1E2530] underline-offset-4 transition-colors hover:text-[#E6EDF3] disabled:opacity-40"
              >
                <Keyboard className="h-3.5 w-3.5" />
                <span>Can&apos;t talk right now? Switch to Silent Typing Mode</span>
              </button>
            </div>
          ) : (
            <div
              className={`rounded-lg border p-4 transition-colors ${
                silentHesitationFlash
                  ? 'hesitation-flash border-[#DC2626]'
                  : 'border-[#1E2530] bg-[#11151C]'
              }`}
            >
              {/* 25s Draining Red Timer Bar */}
              <div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em]">
                <span className={silentHesitationFlash ? 'font-bold text-[#FCA5A5]' : 'text-[#8B949E]'}>
                  {silentHesitationFlash
                    ? 'OFFICER WAITING... HESITATION DETECTED'
                    : 'SILENT TYPING MODE'}
                </span>
                <span className="tabular-nums font-semibold text-[#DC2626]">
                  {Math.ceil(silentRemaining)}s
                </span>
              </div>
              <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-[#090B0E]">
                <div
                  className="h-full bg-[#DC2626] transition-[width] duration-100 ease-linear"
                  style={{ width: `${silentPct}%` }}
                />
              </div>

              <textarea
                rows={3}
                value={typedText}
                disabled={reviewing || Boolean(pendingSub)}
                onChange={(e) => handleTypingChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSilentSubmit(false);
                  }
                }}
                placeholder="Answer directly and concisely..."
                className="w-full resize-none rounded-md border border-[#1E2530] bg-[#090B0E] px-3 py-2.5 text-[14px] text-[#E6EDF3] placeholder:text-[#8B949E]/55 focus:border-[#E6EDF3]/60 focus:outline-none disabled:opacity-50"
              />

              <button
                type="button"
                disabled={reviewing || Boolean(pendingSub) || typedText.trim().length === 0}
                onClick={() => handleSilentSubmit(false)}
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-4 py-3 text-[14px] font-semibold text-[#090B0E] transition-colors hover:bg-white disabled:cursor-not-allowed disabled:bg-[#181E27] disabled:text-[#8B949E]"
              >
                <Send className="h-4 w-4" />
                <span>Submit Answer</span>
              </button>

              <button
                type="button"
                disabled={reviewing}
                onClick={() => onInputModeChange('voice')}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 py-1 font-mono text-[11px] text-[#8B949E] underline decoration-[#1E2530] underline-offset-4 transition-colors hover:text-[#E6EDF3] disabled:opacity-40"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Switch back to Voice Mode</span>
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Overlay slot for FreezePaywallModal */}
      {overlay}
    </div>
  );
}
