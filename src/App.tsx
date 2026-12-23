import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  CurrencyCode,
  CutOffDecision,
  FreeTurnResult,
  GeoPricing,
  InputMode,
  IntakeProfile,
  VerdictReport,
} from './types/visatrial';
import {
  fetchGeoPricing,
  fetchInterviewSession,
  resumeQ4,
  verifyMagicLink,
  verifyPayment,
} from './lib/api';
import { EmbassyAudioPlayer } from './lib/audioRecorder';
import { decodeIntakeFromUrl, type InAppBrowserInfo } from './lib/inAppBrowser';
import {
  captureRefCodeFromUrl,
  clearActiveSession,
  loadActiveSessionId,
  loadFreeTranscripts,
  loadInputMode,
  loadIntake,
  loadUserEmail,
  ramAudioStore,
  saveActiveSessionId,
  saveFreeTranscripts,
  saveInputMode,
  saveIntake,
  saveUserEmail,
} from './lib/storage';
import { LandingPage } from './components/LandingPage';
import { IntakeFlow } from './components/IntakeFlow';
import { DreadScreen } from './components/DreadScreen';
import { InAppBrowserGate } from './components/InAppBrowserGate';
import { EmbassyWindow, type PaidTurnState } from './components/EmbassyWindow';
import { FreezePaywallModal } from './components/FreezePaywallModal';
import { CorrectionsReport } from './components/CorrectionsReport';
import { RealityCheckScreen } from './components/RealityCheckScreen';
import { Dashboard } from './components/Dashboard';

type AppScreen =
  | 'landing'
  | 'intake'
  | 'dread'
  | 'in_app_gate'
  | 'window_free'
  | 'window_paid'
  | 'corrections'
  | 'reality_check'
  | 'dashboard';

export function App() {
  const audioPlayer = useMemo(() => new EmbassyAudioPlayer(), []);

  const initialDecodedIntake = useMemo(() => decodeIntakeFromUrl(), []);
  const initialPaymentRef = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('payment_ref') || params.get('reference');
  }, []);

  const [screen, setScreen] = useState<AppScreen>(() =>
    initialPaymentRef ? 'window_free' : initialDecodedIntake ? 'dread' : 'landing',
  );
  const [intake, setIntake] = useState<IntakeProfile | null>(
    () => initialDecodedIntake ?? loadIntake(),
  );
  const [geo, setGeo] = useState<GeoPricing | null>(null);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [email, setEmail] = useState<string>(() => loadUserEmail() ?? '');
  const [inputMode, setInputMode] = useState<InputMode>(() => loadInputMode());

  const updateInputMode = useCallback((mode: InputMode) => {
    setInputMode(mode);
    saveInputMode(mode);
  }, []);

  const [micGateInfo, setMicGateInfo] = useState<InAppBrowserInfo>({
    isInApp: false,
    appName: null,
  });

  const [freeTurns, setFreeTurns] = useState<FreeTurnResult[]>([]);
  const [cutOff, setCutOff] = useState<CutOffDecision | null>(null);
  const [frozen, setFrozen] = useState(false);

  const [paidState, setPaidState] = useState<PaidTurnState | null>(null);
  const [resumingQ4, setResumingQ4] = useState<boolean>(() => Boolean(initialPaymentRef));
  const [resumeError, setResumeError] = useState<string | null>(null);

  const [activeVerdict, setActiveVerdict] = useState<VerdictReport | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isFirstTrial, setIsFirstTrial] = useState(true);

  // Initial mount: capture referral code, fetch geo pricing, decode ?p= intake, or restore active session.
  useEffect(() => {
    captureRefCodeFromUrl();

    fetchGeoPricing()
      .then((data) => {
        setGeo(data);
        setCurrency(data.defaultCurrency);
      })
      .catch(() => {
        // Leave USD default if geo fails.
      });

    if (initialDecodedIntake) {
      saveIntake(initialDecodedIntake);
      return;
    }

    if (initialPaymentRef) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('payment_ref');
      cleanUrl.searchParams.delete('reference');
      cleanUrl.searchParams.delete('plan');
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);

      const verifyWithRetry = async () => {
        const maxAttempts = 3;
        let lastErr: unknown = null;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            const res = await verifyPayment(initialPaymentRef);
            if (res.verified) return res;
            lastErr = new Error('Payment confirmation is still pending.');
          } catch (err) {
            lastErr = err;
          }
          if (attempt < maxAttempts) {
            await new Promise((resolve) => window.setTimeout(resolve, 1500));
          }
        }
        throw lastErr instanceof Error
          ? lastErr
          : new Error('Payment verification is still pending. Please retry.');
      };

      verifyWithRetry()
        .then(async (res) => {
          const verifiedEmail = res.user.email || loadUserEmail() || '';
          if (verifiedEmail) {
            saveUserEmail(verifiedEmail);
            setEmail(verifiedEmail);
          }

          if (res.plan === 'step2_full_training') {
            setScreen('dashboard');
            return;
          }

          const savedIntake = loadIntake();
          const savedFreeTurns = loadFreeTranscripts();
          const savedInputMode = loadInputMode();
          setActiveSessionId(res.sessionId);
          saveActiveSessionId(res.sessionId);

          if (savedIntake) {
            setIntake(savedIntake);
            setFreeTurns(savedFreeTurns);
            const resumed = await resumeQ4({
              sessionId: res.sessionId,
              email: verifiedEmail,
              inputMode: savedInputMode,
              intake: savedIntake,
              q1ToQ3Transcripts: savedFreeTurns,
            });
            setPaidState({
              sessionId: resumed.sessionId,
              email: verifiedEmail,
              turn: resumed.turn,
              officerText: resumed.officerText,
              officerAudioBase64: resumed.officerAudioBase64,
              officerMode: 'standard',
            });
            updateInputMode(savedInputMode);
            setIsFirstTrial(true);
            setScreen('window_paid');
          } else {
            setScreen('dashboard');
          }
        })
        .catch((err) => {
          setResumeError(
            err instanceof Error && err.message
              ? err.message
              : 'We are still confirming your payment with KoraPay. Tap retry below.',
          );
        })
        .finally(() => {
          setResumingQ4(false);
        });
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const magicEmail = params.get('email');
    const magicToken = params.get('token');
    if (magicEmail && magicToken) {
      verifyMagicLink(magicEmail, magicToken)
        .then((res) => {
          if (res.verified && res.email) {
            saveUserEmail(res.email);
            setEmail(res.email);
            setScreen('dashboard');
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('email');
            cleanUrl.searchParams.delete('token');
            window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
          }
        })
        .catch(() => {
          // Ignore expired or invalid magic link.
        });
      return;
    }

    const sessionParam = params.get('session') || loadActiveSessionId();
    const storedEmail = loadUserEmail() ?? undefined;

    if (sessionParam && params.get('session')) {
      fetchInterviewSession(sessionParam, storedEmail)
        .then((session) => {
          setIntake(session.intake);
          setActiveSessionId(session.id);
          if (session.status === 'completed' && session.verdict) {
            setActiveVerdict(session.verdict);
            setIsFirstTrial(false);
            setScreen('corrections');
          } else if (session.status === 'active' && session.stage !== 'free_q1_q3') {
            const lastOfficer = [...session.turns].reverse().find((t) => t.role === 'officer');
            if (lastOfficer) {
              setPaidState({
                sessionId: session.id,
                email: storedEmail ?? '',
                turn: session.current_turn,
                officerText: lastOfficer.text,
                officerAudioBase64: null,
                officerMode: session.officer_mode,
              });
              updateInputMode(session.input_mode);
              setScreen('window_paid');
            }
          }
        })
        .catch(() => {
          // Ignore invalid/expired session query parameter.
        });
    }
  }, [initialDecodedIntake, initialPaymentRef, updateInputMode]);

  const handleIntakeComplete = useCallback(
    (nextIntake: IntakeProfile) => {
      const enriched: IntakeProfile = {
        ...nextIntake,
        country: geo?.country ?? nextIntake.country,
      };
      setIntake(enriched);
      saveIntake(enriched);
      setFrozen(false);
      setCutOff(null);
      setFreeTurns([]);
      setScreen('dread');
    },
    [geo],
  );

  const handleFreeze = useCallback((turns: FreeTurnResult[], decision: CutOffDecision) => {
    setFreeTurns(turns);
    setCutOff(decision);
    saveFreeTranscripts(turns);
    setFrozen(true);
  }, []);

  // Bridge after Step 1 payment: immediately resume Q4 inside Window #4!
  const handleStep1Paid = useCallback(
    async (paidEmail: string, sessionId: string) => {
      if (!intake) return;
      setEmail(paidEmail);
      saveUserEmail(paidEmail);
      saveActiveSessionId(sessionId);
      setActiveSessionId(sessionId);
      setFrozen(false);
      setResumingQ4(true);
      setResumeError(null);

      try {
        const q3Audio = ramAudioStore.getBlob(3);
        const res = await resumeQ4({
          sessionId,
          email: paidEmail,
          inputMode,
          intake,
          q1ToQ3Transcripts: freeTurns,
          q3Audio: q3Audio ?? undefined,
        });

        ramAudioStore.clearBlobs();
        setPaidState({
          sessionId: res.sessionId,
          email: paidEmail,
          turn: res.turn,
          officerText: res.officerText,
          officerAudioBase64: res.officerAudioBase64,
          officerMode: 'standard',
        });
        setIsFirstTrial(true);
        setScreen('window_paid');
      } catch (err) {
        setResumeError(
          err instanceof Error
            ? err.message
            : 'Unlocked, but failed to load Question 4. Tap to retry.',
        );
      } finally {
        setResumingQ4(false);
      }
    },
    [intake, inputMode, freeTurns],
  );

  const handlePaidComplete = useCallback((verdict: VerdictReport, sessionId: string) => {
    clearActiveSession();
    setActiveVerdict(verdict);
    setActiveSessionId(sessionId);
    setScreen('corrections');
  }, []);

  if (screen === 'landing') {
    return (
      <LandingPage
        hasReturningEmail={Boolean(email)}
        onStart={() => setScreen('intake')}
        onOpenDashboard={() => setScreen('dashboard')}
      />
    );
  }

  if (screen === 'intake') {
    return (
      <IntakeFlow
        initialIntake={intake ?? undefined}
        onComplete={handleIntakeComplete}
        onExit={() => setScreen('landing')}
      />
    );
  }

  if (screen === 'dread' && intake) {
    return (
      <DreadScreen
        intake={intake}
        onMicBlocked={(info) => {
          setMicGateInfo(info);
          setScreen('in_app_gate');
        }}
        onEnterVoice={() => {
          updateInputMode('voice');
          setScreen('window_free');
        }}
        onEnterSilent={() => {
          updateInputMode('silent');
          setScreen('window_free');
        }}
      />
    );
  }

  if (screen === 'in_app_gate' && intake) {
    return (
      <InAppBrowserGate
        isInApp={micGateInfo.isInApp}
        appName={micGateInfo.appName}
        intake={intake}
        onContinueSilent={() => {
          updateInputMode('silent');
          setScreen('window_free');
        }}
        onRetryVoice={() => {
          updateInputMode('voice');
          setScreen('window_free');
        }}
      />
    );
  }

  if (screen === 'window_free' && intake) {
    return (
      <EmbassyWindow
        mode="free"
        intake={intake}
        inputMode={inputMode}
        audioPlayer={audioPlayer}
        frozen={frozen || resumingQ4 || Boolean(resumeError)}
        onInputModeChange={updateInputMode}
        onFreeze={handleFreeze}
        overlay={
          resumingQ4 ? (
            <div className="frosted-modal fixed inset-0 z-40 flex items-center justify-center p-4">
              <div className="flex flex-col items-center gap-3 rounded-lg border border-[#1E2530] bg-[#11151C] px-6 py-6 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#D97706]" />
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#E6EDF3]">
                  Officer is reviewing Q3 and preparing Q4...
                </p>
              </div>
            </div>
          ) : resumeError ? (
            <div className="frosted-modal fixed inset-0 z-40 flex items-center justify-center p-4">
              <div className="w-full max-w-sm rounded-lg border border-[#DC2626]/50 bg-[#11151C] p-5 text-center">
                <p className="text-sm text-[#FCA5A5]">{resumeError}</p>
                {activeSessionId ? (
                  <button
                    type="button"
                    onClick={() => handleStep1Paid(email, activeSessionId)}
                    className="mt-4 w-full rounded-md bg-[#E6EDF3] px-4 py-2.5 text-sm font-semibold text-[#090B0E]"
                  >
                    Retry Question #4
                  </button>
                ) : (
                  <div className="mt-4 space-y-2">
                    {initialPaymentRef && (
                      <button
                        type="button"
                        onClick={() => {
                          window.location.href = `${window.location.pathname}?payment_ref=${encodeURIComponent(initialPaymentRef)}`;
                        }}
                        className="w-full rounded-md bg-[#E6EDF3] px-4 py-2.5 text-sm font-semibold text-[#090B0E]"
                      >
                        Retry Verification
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setResumeError(null);
                        setScreen('dashboard');
                      }}
                      className="w-full rounded-md border border-[#1E2530] bg-[#090B0E] px-4 py-2.5 text-sm font-medium text-[#E6EDF3]"
                    >
                      Go to Dashboard
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : frozen && cutOff ? (
            <FreezePaywallModal
              intake={intake}
              freeTurns={freeTurns}
              cutOff={cutOff}
              geo={geo}
              currency={currency}
              initialEmail={email}
              audioPlayer={audioPlayer}
              onCurrencyChange={setCurrency}
              onPaid={handleStep1Paid}
            />
          ) : null
        }
      />
    );
  }

  if (screen === 'window_paid' && intake && paidState) {
    return (
      <EmbassyWindow
        key={paidState.sessionId}
        mode="paid"
        intake={intake}
        inputMode={inputMode}
        audioPlayer={audioPlayer}
        paidState={paidState}
        onInputModeChange={updateInputMode}
        onPaidComplete={handlePaidComplete}
      />
    );
  }

  if (screen === 'corrections' && activeVerdict && intake) {
    return (
      <CorrectionsReport
        verdict={activeVerdict}
        intake={intake}
        isFirstTrial={isFirstTrial}
        onRealityCheck={() => setScreen('reality_check')}
        onOpenDashboard={() => setScreen('dashboard')}
        onStartAnother={() => setScreen('dashboard')}
      />
    );
  }

  if (screen === 'reality_check' && activeVerdict && intake) {
    return (
      <RealityCheckScreen
        verdict={activeVerdict}
        intake={intake}
        email={email}
        currency={currency}
        geo={geo}
        sessionId={activeSessionId}
        onCurrencyChange={setCurrency}
        onUpgraded={(upgradedEmail) => {
          setEmail(upgradedEmail);
          saveUserEmail(upgradedEmail);
          setScreen('dashboard');
        }}
        onGoToDashboard={() => setScreen('dashboard')}
      />
    );
  }

  return (
    <Dashboard
      email={email}
      intake={intake}
      currency={currency}
      geo={geo}
      onCurrencyChange={setCurrency}
      onEmailChange={setEmail}
      onBackHome={() => setScreen('landing')}
      onStartIntake={() => setScreen('intake')}
      onStartPaidSession={(payload) => {
        setIntake(payload.intake);
        updateInputMode(payload.inputMode);
        setActiveSessionId(payload.sessionId);
        saveActiveSessionId(payload.sessionId);
        setPaidState({
          sessionId: payload.sessionId,
          email: payload.email,
          turn: payload.turn,
          officerText: payload.officerText,
          officerAudioBase64: payload.officerAudioBase64,
          officerMode: payload.officerMode,
        });
        setIsFirstTrial(false);
        setScreen('window_paid');
      }}
    />
  );
}

export default App;
