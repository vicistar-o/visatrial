import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Loader2, Volume2 } from 'lucide-react';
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
import {
  EmbassyAudioPlayer,
  preloadAllEmbassyAudio,
  prioritizeAudioUrls,
  unlockAudioContext,
} from './lib/audioRecorder';
import { selectQ1Clip, selectQ2Clip, selectQ3Clip } from './lib/routing';
import {
  clearTelemetrySession,
  installTelemetryLifecycleListeners,
  setTelemetryContext,
  trackEvent,
} from './lib/telemetry';
import {
  isSessionNotFoundError,
  resolveBackAction,
  shouldAutoResumeScreen,
} from './lib/navigation';
import {
  getPathForScreen,
  parseAppRoute,
  pushAppRoute,
  replaceAppRoute,
  type AppScreen,
} from './lib/history';
import {
  decodeIntakeFromUrl,
  detectInAppBrowser,
  requestMicrophoneAccess,
  type InAppBrowserInfo,
} from './lib/inAppBrowser';
import {
  captureRefCodeFromUrl,
  clearActiveSession,
  clearIntakeDraft,
  clearPendingPayment,
  loadActiveSessionId,
  loadFreeProgress,
  loadFreeTranscripts,
  loadInputMode,
  loadIntake,
  loadIntakeDraft,
  loadPendingPayment,
  loadUserEmail,
  ramAudioStore,
  resetFreeFunnel,
  saveActiveSessionId,
  saveFreeProgress,
  saveInputMode,
  saveIntake,
  saveUserEmail,
  type PendingPaymentState,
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
import { GeoInfoPage } from './components/GeoInfoPage';
import { GeoMicroTools } from './components/GeoMicroTools';
import { AdminConsole } from './components/AdminConsole';
import type { GeoInfoPath, GeoToolPath } from './content/geoPages';

interface BootState {
  screen: AppScreen;
  intakeStep: number;
  geoPath: GeoInfoPath | GeoToolPath | null;
  intake: IntakeProfile | null;
  intakePartial: Partial<IntakeProfile>;
  freeTurn: 1 | 2 | 3;
  freeTurns: FreeTurnResult[];
  cutOff: CutOffDecision | null;
  verdictReached: boolean;
  needsFreeResumeTap: boolean;
  pendingPayment: PendingPaymentState | null;
  initialPaymentRef: string | null;
  initialDecodedIntake: IntakeProfile | null;
  email: string;
}

function computeInitialBoot(): BootState {
  const email = loadUserEmail() ?? '';
  const initialDecodedIntake = decodeIntakeFromUrl();
  const savedIntake = initialDecodedIntake ?? loadIntake();
  const intakeDraft = loadIntakeDraft();
  const freeProgress = loadFreeProgress();
  const storedPending = loadPendingPayment();

  let urlPaymentRef: string | null = null;
  let pathname = '/';
  let hasMagicLink = false;
  let hasSessionParam = false;

  if (typeof window !== 'undefined') {
    pathname = window.location.pathname || '/';
    const params = new URLSearchParams(window.location.search);
    urlPaymentRef =
      params.get('payment_ref') || params.get('reference') || params.get('trxref');
    hasMagicLink = Boolean(params.get('email') && params.get('token'));
    hasSessionParam = Boolean(params.get('session'));
  }

  const base: BootState = {
    screen: 'landing',
    intakeStep: intakeDraft?.step ?? 1,
    geoPath: null,
    intake: savedIntake,
    intakePartial: savedIntake ?? intakeDraft?.partial ?? {},
    freeTurn: freeProgress?.nextTurn ?? 1,
    freeTurns: freeProgress?.turns ?? loadFreeTranscripts(),
    cutOff: freeProgress?.cutOff ?? null,
    verdictReached: Boolean(freeProgress?.verdictReached && freeProgress.cutOff),
    needsFreeResumeTap: false,
    pendingPayment: storedPending,
    initialPaymentRef: urlPaymentRef,
    initialDecodedIntake,
    email,
  };

  // 0. Owner-only /admin console always boots directly without funnel/payment hijacks
  const parsed = parseAppRoute(pathname);
  if (parsed.screen === 'admin') {
    return {
      ...base,
      screen: 'admin',
      pendingPayment: null,
      initialPaymentRef: null,
      initialDecodedIntake: null,
    };
  }

  // 1. Cross-browser transfer link (?vt= / ?p=)
  if (initialDecodedIntake) {
    return {
      ...base,
      screen: 'dread',
      intake: initialDecodedIntake,
      intakePartial: initialDecodedIntake,
    };
  }

  // 2. Payment callback or interrupted bank-app payment check
  if (urlPaymentRef || storedPending) {
    return {
      ...base,
      screen: storedPending?.plan === 'step2_full_training' ? 'dashboard' : 'verdict',
    };
  }

  // 3. Magic link or explicit session deep link handled in effect
  if (hasMagicLink || hasSessionParam) {
    return {
      ...base,
      screen: hasMagicLink ? 'dashboard' : 'landing',
    };
  }

  // 4. Honor explicit SPA deep links & anti-ambush reload guard
  if (parsed.screen === 'geo_info' || parsed.screen === 'geo_tool') {
    return {
      ...base,
      screen: parsed.screen,
      geoPath: parsed.geoPath ?? null,
    };
  }

  const resolved = shouldAutoResumeScreen({
    requestedScreen: parsed.screen,
    intakeStep: parsed.intakeStep ?? base.intakeStep,
    hasIntake: Boolean(savedIntake),
    hasIntakeDraft: Boolean(intakeDraft),
    hasFreeProgress: Boolean(
      freeProgress && (freeProgress.turns.length > 0 || freeProgress.nextTurn > 1),
    ),
    verdictReached: base.verdictReached,
    hasCutOff: Boolean(base.cutOff),
    hasEmail: Boolean(email),
    pendingPayment: storedPending,
    urlPaymentRef,
  });

  return {
    ...base,
    screen: resolved.screen,
    intakeStep: resolved.intakeStep ?? base.intakeStep,
    needsFreeResumeTap: resolved.needsFreeResumeTap,
  };
}

export function App() {
  const audioPlayer = useMemo(() => new EmbassyAudioPlayer(), []);
  const boot = useMemo(() => computeInitialBoot(), []);

  const [screen, setScreen] = useState<AppScreen>(boot.screen);
  const [intakeStep, setIntakeStep] = useState<number>(boot.intakeStep);
  const [geoPath, setGeoPath] = useState<GeoInfoPath | GeoToolPath | null>(boot.geoPath);
  const [intake, setIntake] = useState<IntakeProfile | null>(boot.intake);
  const [intakePartial, setIntakePartial] = useState<Partial<IntakeProfile>>(boot.intakePartial);
  const [geo, setGeo] = useState<GeoPricing | null>(null);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [email, setEmail] = useState<string>(boot.email);
  const [inputMode, setInputMode] = useState<InputMode>(() => loadInputMode());

  const [micGateInfo, setMicGateInfo] = useState<InAppBrowserInfo>({
    isInApp: false,
    appName: null,
  });

  const [freeTurn, setFreeTurn] = useState<1 | 2 | 3>(boot.freeTurn);
  const [freeTurns, setFreeTurns] = useState<FreeTurnResult[]>(boot.freeTurns);
  const [cutOff, setCutOff] = useState<CutOffDecision | null>(boot.cutOff);
  const [verdictReached, setVerdictReached] = useState<boolean>(boot.verdictReached);
  const [needsFreeResumeTap, setNeedsFreeResumeTap] = useState<boolean>(boot.needsFreeResumeTap);
  const [resumeUnlocking, setResumeUnlocking] = useState(false);

  const [paidState, setPaidState] = useState<PaidTurnState | null>(null);
  const [pendingPaidResume, setPendingPaidResume] = useState<PaidTurnState | null>(null);
  const [checkingPayment, setCheckingPayment] = useState<boolean>(() =>
    Boolean(boot.initialPaymentRef || boot.pendingPayment),
  );
  const [resumingQ4, setResumingQ4] = useState<boolean>(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [pendingCheckRef, setPendingCheckRef] = useState<string | null>(
    boot.initialPaymentRef ?? boot.pendingPayment?.pendingRef ?? null,
  );
  const [pendingCheckError, setPendingCheckError] = useState<string | null>(null);

  const [activeVerdict, setActiveVerdict] = useState<VerdictReport | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isFirstTrial, setIsFirstTrial] = useState(true);
  const [leaveInterviewConfirm, setLeaveInterviewConfirm] = useState(false);
  const [sessionResetNotice, setSessionResetNotice] = useState<string | null>(null);

  // Refs for popstate handler so listener stays current without re-subscribing constantly
  const screenRef = useRef<AppScreen>(screen);
  const intakeStepRef = useRef<number>(intakeStep);
  const intakeRef = useRef<IntakeProfile | null>(intake);
  const freeTurnsRef = useRef<FreeTurnResult[]>(freeTurns);
  const verdictReachedRef = useRef<boolean>(verdictReached);
  const emailRef = useRef<string>(email);
  const activeVerdictRef = useRef<VerdictReport | null>(activeVerdict);
  const paidStateRef = useRef<PaidTurnState | null>(paidState);
  const intakeDraftExistsRef = useRef<boolean>(Boolean(loadIntakeDraft()));
  const needsFreeResumeTapRef = useRef<boolean>(needsFreeResumeTap);
  const pushedCheckoutRef = useRef<boolean>(false);
  const backGuardArmedRef = useRef<boolean>(false);
  const needsGestureRearmRef = useRef<boolean>(boot.screen !== 'landing' && boot.screen !== 'admin');
  const [freeRunId, setFreeRunId] = useState(0);

  useEffect(() => {
    screenRef.current = screen;
    intakeStepRef.current = intakeStep;
    intakeRef.current = intake;
    freeTurnsRef.current = freeTurns;
    verdictReachedRef.current = verdictReached;
    emailRef.current = email;
    activeVerdictRef.current = activeVerdict;
    paidStateRef.current = paidState;
    needsFreeResumeTapRef.current = needsFreeResumeTap;
    setTelemetryContext({ screen, sessionId: activeSessionId });
  }, [screen, intakeStep, intake, freeTurns, verdictReached, email, activeVerdict, paidState, needsFreeResumeTap, activeSessionId]);

  const armHistoryGuard = useCallback((force = false) => {
    if (typeof window === 'undefined') return;
    if (backGuardArmedRef.current && !force) return;
    const currentPath = window.location.pathname + window.location.search;
    window.history.replaceState({ appNav: 'guard', vtPath: currentPath }, '', currentPath);
    window.history.pushState({ appNav: 'active', vtPath: currentPath, ts: Date.now() }, '', currentPath);
    backGuardArmedRef.current = true;
  }, []);

  const markGuardEntry = useCallback(() => {
    if (typeof window === 'undefined') return;
    const currentPath = window.location.pathname + window.location.search;
    window.history.replaceState({ appNav: 'guard', vtPath: currentPath }, '', currentPath);
    backGuardArmedRef.current = true;
  }, []);

  // Chrome History Manipulation Intervention fix after page reload:
  // re-arm guard on the very first genuine user interaction.
  useEffect(() => {
    if (!needsGestureRearmRef.current) return;
    const onFirstGesture = () => {
      if (!needsGestureRearmRef.current) return;
      needsGestureRearmRef.current = false;
      if (screenRef.current !== 'landing' && screenRef.current !== 'admin') {
        armHistoryGuard(true);
      }
    };
    const opts = { capture: true, passive: true } as const;
    window.addEventListener('pointerdown', onFirstGesture, opts);
    window.addEventListener('touchstart', onFirstGesture, opts);
    window.addEventListener('keydown', onFirstGesture, opts);
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture, opts);
      window.removeEventListener('touchstart', onFirstGesture, opts);
      window.removeEventListener('keydown', onFirstGesture, opts);
    };
  }, [armHistoryGuard]);

  const updateInputMode = useCallback((mode: InputMode) => {
    setInputMode(mode);
    saveInputMode(mode);
  }, []);

  const navigate = useCallback(
    (
      nextScreen: AppScreen,
      options?: {
        intakeStep?: number;
        replace?: boolean;
        hasEmail?: boolean;
        geoPath?: GeoInfoPath | GeoToolPath;
      },
    ) => {
      const targetStep = options?.intakeStep ?? intakeStep;
      const targetGeoPath = options?.geoPath ?? geoPath ?? undefined;
      const targetPath = getPathForScreen(nextScreen, {
        intakeStep: targetStep,
        hasEmail: options?.hasEmail ?? Boolean(emailRef.current),
        geoPath: targetGeoPath,
      });
      if (options?.replace) {
        replaceAppRoute(targetPath);
      } else {
        pushAppRoute(targetPath);
      }
      if (nextScreen === 'intake' && options?.intakeStep) {
        setIntakeStep(options.intakeStep);
      }
      if ((nextScreen === 'geo_info' || nextScreen === 'geo_tool') && options?.geoPath) {
        setGeoPath(options.geoPath);
      }
      setScreen(nextScreen);
    },
    [intakeStep, geoPath],
  );

  const navigateGeoPath = useCallback((path: string) => {
    const parsed = parseAppRoute(path);
    if (parsed.screen === 'geo_info' || parsed.screen === 'geo_tool') {
      if (parsed.geoPath) {
        setGeoPath(parsed.geoPath);
        pushAppRoute(parsed.geoPath);
        setScreen(parsed.screen);
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
      return;
    }
    if (parsed.screen === 'intake') {
      navigate('intake', { intakeStep: parsed.intakeStep ?? 1 });
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    navigate('landing');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [navigate]);

  // Listen for non-popstate footer/policy link navigation so it never collides with Back precedence
  useEffect(() => {
    const onNavigatePath = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (typeof detail !== 'string' || !detail.startsWith('/')) {
        return;
      }
      armHistoryGuard();
      navigateGeoPath(detail);
    };
    window.addEventListener('vt:navigate-path', onNavigatePath);
    return () => window.removeEventListener('vt:navigate-path', onNavigatePath);
  }, [armHistoryGuard, navigateGeoPath]);

  // Keep URL aligned on initial boot, kick off background audio preload, and start telemetry
  useEffect(() => {
    const cleanupTelemetry = installTelemetryLifecycleListeners();
    preloadAllEmbassyAudio();
    if (boot.screen === 'landing') {
      trackEvent('viewed_landing', { returning: Boolean(boot.email) }, { screen: 'landing', flushNow: true });
    } else if (boot.screen === 'dread') {
      trackEvent('viewed_review', { resumed: true }, { screen: 'dread' });
    }
    const cleanUrl = new URL(window.location.href);
    const { capturedNew } = captureRefCodeFromUrl();
    if (capturedNew) {
      cleanUrl.searchParams.delete('ref');
    }
    if (boot.initialDecodedIntake) {
      saveIntake(boot.initialDecodedIntake);
      cleanUrl.searchParams.delete('vt');
      cleanUrl.searchParams.delete('p');
      cleanUrl.pathname = '/review';
      window.history.replaceState({ vtPath: '/review' }, '', cleanUrl.pathname + cleanUrl.search);
      return cleanupTelemetry;
    }

    if (boot.initialPaymentRef) {
      cleanUrl.searchParams.delete('payment_ref');
      cleanUrl.searchParams.delete('reference');
      cleanUrl.searchParams.delete('trxref');
      cleanUrl.searchParams.delete('plan');
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
      return cleanupTelemetry;
    }

    const hasMagic = Boolean(cleanUrl.searchParams.get('email') && cleanUrl.searchParams.get('token'));
    if (!hasMagic && !cleanUrl.searchParams.get('session')) {
      const canonicalPath = getPathForScreen(boot.screen, {
        intakeStep: boot.intakeStep,
        hasEmail: Boolean(boot.email),
        geoPath: boot.geoPath ?? undefined,
      });
      if (window.location.pathname !== canonicalPath || capturedNew) {
        cleanUrl.pathname = canonicalPath;
        window.history.replaceState(
          { vtPath: canonicalPath },
          '',
          cleanUrl.pathname + cleanUrl.search,
        );
      }
    }
    return cleanupTelemetry;
  }, [boot]);

  // Unified browser / Android hardware Back button handler (single precedence chain)
  useEffect(() => {
    const onPopState = () => {
      const current = screenRef.current;
      const hasExternalCheckoutOverlay =
        document.documentElement.getAttribute('data-checkout-open') === 'true';

      if (current === 'admin') {
        return;
      }

      const resolution = resolveBackAction({
        currentScreen: current,
        intakeStep: intakeStepRef.current,
        hasExternalCheckoutOverlay,
        needsFreeResumeTap: needsFreeResumeTapRef.current,
        hasFreeTurns: freeTurnsRef.current.length > 0,
        hasIntake: Boolean(intakeRef.current),
        hasVerdictReached: verdictReachedRef.current,
        hasActiveVerdict: Boolean(activeVerdictRef.current),
        hasEmail: Boolean(emailRef.current),
      });

      if (resolution.type === 'close_checkout_overlay') {
        document.documentElement.removeAttribute('data-checkout-open');
        window.dispatchEvent(new Event('vt:close-checkout-overlay'));
        trackEvent('closed_checkout_via_back', { screen: current }, { flushNow: true });
        armHistoryGuard(true);
        return;
      }

      if (resolution.type === 'close_checkout_sheet') {
        audioPlayer.stopActive();
        pushedCheckoutRef.current = false;
        trackEvent('closed_checkout', { source: 'hardware', plan: 'step1_continue' });
        replaceAppRoute('/verdict');
        setScreen('verdict');
        armHistoryGuard(true);
        return;
      }

      if (resolution.type === 'show_leave_interview_guard') {
        trackEvent('step_back', { source: 'hardware', from: current, to: 'leave_guard' });
        pushAppRoute('/interview');
        setLeaveInterviewConfirm(true);
        return;
      }

      if (resolution.type === 'navigate') {
        audioPlayer.stopActive();
        setLeaveInterviewConfirm(false);
        trackEvent('step_back', {
          source: 'hardware',
          from: current === 'intake' ? `intake_${intakeStepRef.current}` : current,
          to:
            resolution.screen === 'intake'
              ? `intake_${resolution.intakeStep ?? 1}`
              : resolution.screen,
        });
        const nextPath = getPathForScreen(resolution.screen, {
          intakeStep: resolution.intakeStep,
          hasEmail: Boolean(emailRef.current),
        });
        replaceAppRoute(nextPath);
        if (resolution.screen === 'intake' && resolution.intakeStep) {
          setIntakeStep(resolution.intakeStep);
        }
        setScreen(resolution.screen);
        if (resolution.rearmGuard) {
          armHistoryGuard(true);
        } else {
          backGuardArmedRef.current = false;
        }
        return;
      }

      if (resolution.type === 'exit_to_landing') {
        audioPlayer.stopActive();
        setLeaveInterviewConfirm(false);
        trackEvent('step_back', { source: 'hardware', from: current, to: 'landing' });
        if (resolution.clearUntouched) {
          resetFreeFunnel();
          setIntake(null);
          setIntakePartial({});
          setIntakeStep(1);
          intakeDraftExistsRef.current = false;
        }
        replaceAppRoute('/');
        setScreen('landing');
        backGuardArmedRef.current = false;
        return;
      }

      // Allow default exit when on landing
      const parsed = parseAppRoute(window.location.pathname);
      if (parsed.screen === 'geo_info' || parsed.screen === 'geo_tool') {
        setGeoPath(parsed.geoPath ?? null);
        setScreen(parsed.screen);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [audioPlayer, armHistoryGuard]);

  // Initial mount async tasks: geo pricing, payment verification/tab-kill recovery, magic link, active paid session
  useEffect(() => {
    if (boot.screen === 'admin') {
      return;
    }

    fetchGeoPricing()
      .then((data) => {
        setGeo(data);
        setCurrency(data.defaultCurrency);
      })
      .catch(() => {
        // Leave USD default if geo fails.
      });

    if (boot.initialDecodedIntake) {
      return;
    }

    const activePayRef = boot.initialPaymentRef ?? boot.pendingPayment?.pendingRef ?? null;
    if (activePayRef) {
      const verifyWithRetry = async () => {
        const maxAttempts = 3;
        let lastErr: unknown = null;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            const res = await verifyPayment(activePayRef);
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
          : new Error('Payment verification is still pending. Please check again.');
      };

      verifyWithRetry()
        .then(async (res) => {
          clearPendingPayment();
          setPendingCheckRef(null);
          setPendingCheckError(null);

          const verifiedEmail = res.user.email || boot.pendingPayment?.email || loadUserEmail() || '';
          if (verifiedEmail) {
            saveUserEmail(verifiedEmail);
            setEmail(verifiedEmail);
          }

          if (res.plan === 'step2_full_training') {
            replaceAppRoute('/dashboard');
            setScreen('dashboard');
            return;
          }

          const savedIntake = loadIntake();
          const savedFreeTurns = loadFreeTranscripts();
          const savedInputMode = loadInputMode();
          setActiveSessionId(res.sessionId);
          saveActiveSessionId(res.sessionId);

          if (savedIntake) {
            setResumingQ4(true);
            setIntake(savedIntake);
            setFreeTurns(savedFreeTurns);
            try {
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
              replaceAppRoute('/interview');
              setScreen('window_paid');
            } catch (err) {
              setResumeError(
                err instanceof Error
                  ? err.message
                  : 'Unlocked, but failed to load Question 4. Tap to retry.',
              );
              setScreen('window_free');
            } finally {
              setResumingQ4(false);
            }
          } else {
            replaceAppRoute('/dashboard');
            setScreen('dashboard');
          }
        })
        .catch((err) => {
          const msg =
            err instanceof Error && err.message
              ? err.message
              : 'Payment not confirmed yet. Tap below if you already transferred.';
          setPendingCheckError(msg);
          const pendingPlan = boot.pendingPayment?.plan;
          if (pendingPlan === 'step2_full_training') {
            replaceAppRoute('/dashboard');
            setScreen('dashboard');
          } else if (loadIntake() && loadFreeProgress()?.verdictReached) {
            replaceAppRoute('/checkout');
            setScreen('checkout');
          } else {
            replaceAppRoute('/dashboard');
            setScreen('dashboard');
          }
        })
        .finally(() => {
          setCheckingPayment(false);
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
            replaceAppRoute('/dashboard');
            setScreen('dashboard');
          }
        })
        .catch(() => {
          replaceAppRoute('/signin');
          setScreen('signin');
        });
      return;
    }

    const sessionParam = params.get('session') || loadActiveSessionId();
    const storedEmail = loadUserEmail() ?? undefined;

    if (sessionParam && storedEmail) {
      fetchInterviewSession(sessionParam, storedEmail)
        .then((session) => {
          if (params.get('session') && session.status === 'completed' && session.verdict) {
            setIntake(session.intake);
            setActiveSessionId(session.id);
            setActiveVerdict(session.verdict);
            setIsFirstTrial(false);
            replaceAppRoute('/debrief');
            setScreen('corrections');
          } else if (session.status === 'active' && session.stage !== 'free_q1_q3') {
            const lastOfficer = [...session.turns].reverse().find((t) => t.role === 'officer');
            if (lastOfficer) {
              setIntake(session.intake);
              setActiveSessionId(session.id);
              setPendingPaidResume({
                sessionId: session.id,
                email: storedEmail,
                turn: session.current_turn,
                officerText: lastOfficer.text,
                officerAudioBase64: null,
                officerMode: session.officer_mode,
              });
              updateInputMode(session.input_mode);
            }
          }
        })
        .catch((err) => {
          if (isSessionNotFoundError(err)) {
            clearActiveSession();
            clearPendingPayment();
            clearTelemetrySession();
            setActiveSessionId(null);
            trackEvent('session_expired_reset', { where: 'boot_fetch_session' });
            setSessionResetNotice('Your previous session expired. Tap below to start fresh.');
            replaceAppRoute('/');
            setScreen('landing');
          }
        });
    }
  }, [boot, updateInputMode]);

  const handleStartOver = useCallback(() => {
    resetFreeFunnel();
    clearPendingPayment();
    clearTelemetrySession();
    setIntake(null);
    setIntakePartial({});
    setIntakeStep(1);
    setFreeTurn(1);
    setFreeTurns([]);
    setCutOff(null);
    setVerdictReached(false);
    setNeedsFreeResumeTap(false);
    setPendingCheckRef(null);
    setPendingCheckError(null);
    setResumeError(null);
    setLeaveInterviewConfirm(false);
    pushedCheckoutRef.current = false;
    intakeDraftExistsRef.current = false;
    backGuardArmedRef.current = false;
    setFreeRunId((prev) => prev + 1);
    navigate('landing', { replace: true });
  }, [navigate]);

  const handleIntakeStepChange = useCallback(
    (nextStep: number) => {
      intakeDraftExistsRef.current = true;
      navigate('intake', { intakeStep: nextStep, replace: true });
    },
    [navigate],
  );

  const handleIntakeComplete = useCallback(
    (nextIntake: IntakeProfile) => {
      const enriched: IntakeProfile = {
        ...nextIntake,
        country: geo?.country ?? nextIntake.country,
      };
      clearIntakeDraft();
      intakeDraftExistsRef.current = false;
      setIntake(enriched);
      setIntakePartial(enriched);
      saveIntake(enriched);
      prioritizeAudioUrls([
        selectQ1Clip(enriched).src,
        selectQ2Clip(enriched).src,
        selectQ3Clip(enriched).src,
      ]);
      setCutOff(null);
      setVerdictReached(false);
      setFreeTurn(1);
      setFreeTurns([]);
      setNeedsFreeResumeTap(false);
      pushedCheckoutRef.current = false;
      setFreeRunId((prev) => prev + 1);
      saveFreeProgress({
        nextTurn: 1,
        turns: [],
        cutOff: null,
        verdictReached: false,
      });
      trackEvent(
        'intake_completed',
        {
          visaType: enriched.visaType,
          priorRefusal: enriched.priorRefusal,
          sponsor: enriched.sponsor,
          appointmentWindow: enriched.appointmentWindow,
          moneyStakes: enriched.moneyStakes,
        },
        { screen: 'dread', flushNow: true },
      );
      armHistoryGuard();
      navigate('dread');
    },
    [geo, navigate, armHistoryGuard],
  );

  const handleFreeProgressChange = useCallback(
    (turns: FreeTurnResult[], nextTurn: 1 | 2 | 3) => {
      // Persist immediately to localStorage without remounting EmbassyWindow mid-transition
      saveFreeProgress({
        nextTurn,
        turns,
        cutOff: null,
        verdictReached: false,
      });
      if (turns.length > 0) {
        const last = turns[turns.length - 1];
        trackEvent('free_turn_completed', {
          turn: last.turnNumber,
          inputMode: last.inputMode,
          wordCount: last.wordCount,
          hesitationSeconds: last.hesitationSeconds,
        });
      }
      setFreeTurns(turns);
      setFreeTurn(nextTurn);
    },
    [],
  );

  const handleFreeze = useCallback(
    (turns: FreeTurnResult[], decision: CutOffDecision) => {
      setFreeTurns(turns);
      setCutOff(decision);
      setVerdictReached(true);
      saveFreeProgress({
        nextTurn: 3,
        turns,
        cutOff: decision,
        verdictReached: true,
      });
      trackEvent(
        'reached_verdict',
        { reason: decision.reason, turnCount: turns.length },
        { screen: 'verdict', flushNow: true },
      );
      navigate('verdict', { replace: true });
    },
    [navigate],
  );

  // Bridge after Step 1 payment: immediately resume Q4 inside Window #4!
  const handleStep1Paid = useCallback(
    async (paidEmail: string, sessionId: string) => {
      if (!intake) return;
      clearPendingPayment();
      setPendingCheckRef(null);
      setPendingCheckError(null);
      setEmail(paidEmail);
      saveUserEmail(paidEmail);
      saveActiveSessionId(sessionId);
      setActiveSessionId(sessionId);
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
        trackEvent('entered_paid_q4', { sessionId: res.sessionId, inputMode }, { sessionId: res.sessionId, flushNow: true });
        navigate('window_paid', { replace: true });
      } catch (err) {
        if (isSessionNotFoundError(err)) {
          clearActiveSession();
          clearPendingPayment();
          clearTelemetrySession();
          setActiveSessionId(null);
          trackEvent('session_expired_reset', { where: 'resume_q4' });
          setSessionResetNotice('Your previous session expired. Tap below to start fresh.');
          navigate('landing', { replace: true });
          return;
        }
        setResumeError(
          err instanceof Error
            ? err.message
            : 'Unlocked, but failed to load Question 4. Tap to retry.',
        );
      } finally {
        setResumingQ4(false);
      }
    },
    [intake, inputMode, freeTurns, navigate],
  );

  const handlePaidComplete = useCallback(
    (verdict: VerdictReport, sessionId: string) => {
      clearActiveSession();
      setPaidState(null);
      setPendingPaidResume(null);
      setActiveVerdict(verdict);
      setActiveSessionId(sessionId);
      trackEvent(
        'completed_paid_interview',
        { score: verdict.readiness_score, verdict: verdict.verdict_status },
        { sessionId, screen: 'corrections', flushNow: true },
      );
      navigate('corrections', { replace: true });
    },
    [navigate],
  );

  const handleResumeFreeTap = async (mode: InputMode) => {
    setResumeUnlocking(true);
    try {
      await unlockAudioContext();
      if (mode === 'voice') {
        const hasMic = await requestMicrophoneAccess(5000);
        if (!hasMic) {
          setMicGateInfo(detectInAppBrowser());
          setNeedsFreeResumeTap(false);
          navigate('in_app_gate');
          return;
        }
      }
      updateInputMode(mode);
      setNeedsFreeResumeTap(false);
    } finally {
      setResumeUnlocking(false);
    }
  };

  if (screen === 'admin') {
    return <AdminConsole onExitToSite={() => navigate('landing')} />;
  }

  // Bank-app tab-kill recovery splash while checking pending payment
  if (checkingPayment) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#050507] px-5 font-sans text-[#F5F5F7]">
        <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-white/[0.09] bg-[#101013] px-6 py-8 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#F59E0B]" />
          <h1 className="text-[18px] font-bold tracking-[-0.02em] text-white">
            Checking your payment...
          </h1>
          <p className="text-[13.5px] leading-snug text-[#8E8E93]">
            Confirming your transaction so you don&apos;t lose your spot.
          </p>
        </div>
      </div>
    );
  }

  // Returning paid user with unfinished Q4-Q6 interview (1-tap audio unlock, never autoplays)
  if (pendingPaidResume && (screen === 'landing' || screen === 'dashboard') && !activeVerdict) {
    return (
      <div className="relative flex min-h-[100dvh] flex-col items-center justify-center bg-[#050507] px-5 font-sans text-[#F5F5F7]">
        <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.12]" />
        <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/[0.09] bg-[#101013] p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#F59E0B]">
            INTERVIEW IN PROGRESS
          </p>
          <h1 className="mt-2 text-[24px] font-bold tracking-[-0.03em] text-white">
            Resume at Q{pendingPaidResume.turn}?
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-[#8E8E93]">
            The officer is still waiting on your unfinished interview. Pick up right where you left off.
          </p>
          <button
            type="button"
            onClick={async () => {
              await unlockAudioContext();
              setPaidState(pendingPaidResume);
              setPendingPaidResume(null);
              navigate('window_paid', { replace: true });
            }}
            className="mt-6 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
          >
            <Volume2 className="h-4 w-4" />
            <span>Resume interview at Q{pendingPaidResume.turn}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setPendingPaidResume(null);
              navigate('dashboard', { replace: true, hasEmail: Boolean(email) });
            }}
            className="mt-4 text-[12.5px] text-[#8E8E93] transition-colors hover:text-white"
          >
            Go to my dashboard
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'geo_info' && geoPath) {
    return (
      <GeoInfoPage
        path={geoPath as GeoInfoPath}
        onNavigatePath={navigateGeoPath}
        onStartTrial={() => navigate('intake', { intakeStep: 1 })}
        onHome={() => navigate('landing')}
      />
    );
  }

  if (screen === 'geo_tool' && geoPath) {
    return (
      <GeoMicroTools
        path={geoPath as GeoToolPath}
        onNavigatePath={navigateGeoPath}
        onStartTrial={() => navigate('intake', { intakeStep: 1 })}
        onHome={() => navigate('landing')}
      />
    );
  }

  if (screen === 'landing') {
    return (
      <>
        {sessionResetNotice && (
          <div className="fixed inset-x-0 top-3 z-50 flex justify-center px-4">
            <div className="flex max-w-md items-center gap-3 rounded-xl border border-amber-500/35 bg-[#101013]/95 px-3.5 py-2.5 text-[12.5px] text-amber-200 shadow-lg backdrop-blur-md">
              <span>{sessionResetNotice}</span>
              <button
                type="button"
                onClick={() => setSessionResetNotice(null)}
                className="shrink-0 font-semibold text-white/80 hover:text-white"
              >
                OK
              </button>
            </div>
          </div>
        )}
        <LandingPage
          hasReturningEmail={Boolean(email)}
          onStart={() => {
            setSessionResetNotice(null);
            markGuardEntry();
            trackEvent('started_intake', {}, { screen: 'intake', flushNow: true });
            navigate('intake', { intakeStep: 1 });
          }}
          onOpenDashboard={() => {
            markGuardEntry();
            navigate(email ? 'dashboard' : 'signin', { hasEmail: Boolean(email) });
          }}
        />
      </>
    );
  }

  if (screen === 'intake') {
    return (
      <IntakeFlow
        step={intakeStep}
        initialIntake={intakePartial}
        onStepChange={handleIntakeStepChange}
        onComplete={handleIntakeComplete}
        onExit={() => {
          audioPlayer.stopActive();
          if (freeTurnsRef.current.length === 0 && !verdictReachedRef.current) {
            resetFreeFunnel();
            setIntake(null);
            setIntakePartial({});
            setIntakeStep(1);
            intakeDraftExistsRef.current = false;
          }
          backGuardArmedRef.current = false;
          navigate('landing', { replace: true });
        }}
        onStartOver={handleStartOver}
      />
    );
  }

  if (screen === 'dread' && intake) {
    return (
      <DreadScreen
        intake={intake}
        skipScan={verdictReached}
        hasSavedVerdict={verdictReached && Boolean(cutOff)}
        onBack={() => {
          audioPlayer.stopActive();
          trackEvent('step_back', { source: 'ui', from: 'review', to: 'intake_6' });
          navigate('intake', { intakeStep: 6, replace: true });
        }}
        onViewVerdict={() => navigate('verdict')}
        onMicBlocked={(info) => {
          setMicGateInfo(info);
          trackEvent('mic_blocked', { isInApp: info.isInApp, appName: info.appName }, { flushNow: true });
          navigate('in_app_gate');
        }}
        onEnterVoice={() => {
          updateInputMode('voice');
          setNeedsFreeResumeTap(false);
          trackEvent('entered_interview', { inputMode: 'voice' }, { screen: 'window_free', flushNow: true });
          navigate('window_free');
        }}
        onEnterSilent={() => {
          updateInputMode('silent');
          setNeedsFreeResumeTap(false);
          trackEvent('entered_interview', { inputMode: 'silent' }, { screen: 'window_free', flushNow: true });
          navigate('window_free');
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
          setNeedsFreeResumeTap(false);
          navigate('window_free');
        }}
        onRetryVoice={() => {
          updateInputMode('voice');
          setNeedsFreeResumeTap(false);
          navigate('window_free');
        }}
      />
    );
  }

  // Returning unpaid user mid-Q1-Q3: 1-tap resume screen (never autoplays audio on reload)
  if (screen === 'window_free' && intake && needsFreeResumeTap && !verdictReached) {
    return (
      <div className="relative flex min-h-[100dvh] flex-col items-center justify-center bg-[#050507] px-5 font-sans text-[#F5F5F7]">
        <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.12]" />
        <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/[0.09] bg-[#101013] p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#F59E0B]">
            WELCOME BACK · Q{freeTurn} OF 3
          </p>
          <h1 className="mt-2 text-[24px] font-bold tracking-[-0.03em] text-white">
            Resume interview at Q{freeTurn}
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-[#8E8E93]">
            Your earlier answers are saved. Tap below to unlock audio and pick up where you left off.
          </p>
          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={resumeUnlocking}
              onClick={() => void handleResumeFreeTap('voice')}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-60"
            >
              <Volume2 className="h-4 w-4" />
              <span>Resume at Q{freeTurn}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={resumeUnlocking}
              onClick={() => void handleResumeFreeTap('silent')}
              className="block w-full py-1.5 text-center text-[12.5px] text-[#8E8E93] transition-colors hover:text-[#D4D4D8]"
            >
              Continue in silent typing mode
            </button>
          </div>
          <div className="mt-5 border-t border-white/[0.06] pt-3">
            <button
              type="button"
              onClick={handleStartOver}
              className="text-[12px] text-[#636366] transition-colors hover:text-[#A1A1AA]"
            >
              Start over
            </button>
          </div>
        </div>
      </div>
    );
  }

  const leaveGuardModal = leaveInterviewConfirm ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Leave interview confirmation"
    >
      <div className="w-full max-w-sm rounded-2xl border border-white/[0.1] bg-[#101013] p-5 text-center shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
        <p className="text-[16px] font-semibold text-white">Leave this interview?</p>
        <p className="mt-1.5 text-[13px] text-[#8E8E93]">
          {screen === 'window_paid'
            ? 'Your progress is saved and you can resume from your dashboard.'
            : 'Any unsaved recording on this question will be stopped.'}
        </p>
        <div className="mt-4 flex gap-2.5">
          <button
            type="button"
            onClick={() => setLeaveInterviewConfirm(false)}
            className="h-11 flex-1 rounded-xl bg-white text-[14px] font-semibold text-black transition-all hover:bg-[#F5F5F7]"
          >
            Stay
          </button>
          <button
            type="button"
            onClick={() => {
              audioPlayer.stopActive();
              audioPlayer.stopAmbience?.();
              setLeaveInterviewConfirm(false);
              if (screen === 'window_paid') {
                navigate('dashboard', { replace: true, hasEmail: Boolean(email) });
              } else {
                navigate('dread', { replace: true });
              }
            }}
            className="h-11 flex-1 rounded-xl border border-white/[0.1] bg-[#16161A] text-[14px] font-medium text-[#E4E4E7] transition-all hover:border-white/25"
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const isFreezeVisible = screen === 'verdict' || screen === 'checkout';

  if ((screen === 'window_free' || isFreezeVisible) && intake) {
    return (
      <EmbassyWindow
        key={`free-run-${freeRunId}`}
        mode="free"
        intake={intake}
        inputMode={inputMode}
        audioPlayer={audioPlayer}
        initialFreeTurn={freeTurn}
        initialFreeTurns={freeTurns}
        frozen={isFreezeVisible || resumingQ4 || Boolean(resumeError)}
        onInputModeChange={updateInputMode}
        onFreeProgressChange={handleFreeProgressChange}
        onFreeze={handleFreeze}
        overlay={
          resumingQ4 ? (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[4px]">
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/[0.1] bg-[#101013] px-6 py-6 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#F59E0B]" />
                <p className="text-[13.5px] font-medium text-[#E4E4E7]">
                  Officer is reviewing Q3 and preparing Q4...
                </p>
              </div>
            </div>
          ) : resumeError ? (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[4px]">
              <div className="w-full max-w-sm rounded-2xl border border-red-500/40 bg-[#101013] p-5 text-center">
                <p className="text-[14px] text-red-200">{resumeError}</p>
                {activeSessionId ? (
                  <button
                    type="button"
                    onClick={() => void handleStep1Paid(email, activeSessionId)}
                    className="mt-4 h-12 w-full rounded-2xl bg-white px-4 text-[14.5px] font-semibold text-black"
                  >
                    Retry Question #4
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setResumeError(null);
                      navigate('dashboard', { replace: true, hasEmail: Boolean(email) });
                    }}
                    className="mt-4 h-12 w-full rounded-2xl border border-white/[0.1] bg-[#16161A] px-4 text-[14.5px] font-medium text-[#E4E4E7]"
                  >
                    Go to Dashboard
                  </button>
                )}
              </div>
            </div>
          ) : isFreezeVisible && cutOff ? (
            <FreezePaywallModal
              intake={intake}
              freeTurns={freeTurns}
              geo={geo}
              currency={currency}
              initialEmail={email}
              audioPlayer={audioPlayer}
              checkoutOpen={screen === 'checkout'}
              initialPendingRef={pendingCheckRef}
              initialError={pendingCheckError}
              onCheckoutOpenChange={(open) => {
                if (open) {
                  pushedCheckoutRef.current = true;
                  markGuardEntry();
                  navigate('checkout');
                } else {
                  setPendingCheckError(null);
                  pushedCheckoutRef.current = false;
                  navigate('verdict', { replace: true });
                }
              }}
              onCancelPending={() => {
                setPendingCheckRef(null);
                setPendingCheckError(null);
              }}
              onStartOver={handleStartOver}
              onCurrencyChange={setCurrency}
              onPaid={handleStep1Paid}
            />
          ) : (
            leaveGuardModal
          )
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
        overlay={leaveGuardModal}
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
        onRealityCheck={() => navigate('reality_check')}
        onOpenDashboard={() => navigate('dashboard', { hasEmail: Boolean(email) })}
        onStartAnother={() => navigate('dashboard', { hasEmail: Boolean(email) })}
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
          navigate('dashboard', { replace: true, hasEmail: true });
        }}
        onGoToDashboard={() => navigate('dashboard', { hasEmail: Boolean(email) })}
      />
    );
  }

  return (
    <Dashboard
      email={email}
      intake={intake}
      currency={currency}
      geo={geo}
      initialPendingRef={pendingCheckRef}
      initialError={pendingCheckError}
      onCancelPending={() => {
        setPendingCheckRef(null);
        setPendingCheckError(null);
      }}
      onCurrencyChange={setCurrency}
      onEmailChange={(nextEmail) => {
        setEmail(nextEmail);
        if (!nextEmail) {
          navigate('signin', { replace: true, hasEmail: false });
        }
      }}
      onBackHome={() => navigate('landing')}
      onStartIntake={() => navigate('intake', { intakeStep: 1 })}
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
        navigate('window_paid');
      }}
    />
  );
}

export default App;
