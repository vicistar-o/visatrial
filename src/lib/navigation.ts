import type { AppScreen } from './history';
import type { IntakeProfile } from '../types/visatrial';
import type { PendingPaymentState } from './storage';

export interface AutoResumeInput {
  requestedScreen: AppScreen;
  intakeStep?: number;
  hasIntake: boolean;
  hasIntakeDraft: boolean;
  hasFreeProgress: boolean;
  verdictReached: boolean;
  hasCutOff: boolean;
  hasEmail: boolean;
  hasLeadEmailOnly?: boolean;
  pendingPayment: PendingPaymentState | null;
  urlPaymentRef: string | null;
}

export interface AutoResumeResult {
  screen: AppScreen;
  intakeStep?: number;
  needsFreeResumeTap: boolean;
  shouldDisarmGuard: boolean;
}

export function isPendingTempId(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  return id.trim().toLowerCase().startsWith('pending_');
}

export function isSessionNotFoundError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object' && 'status' in err && (err as { status?: unknown }).status === 404) {
    return true;
  }
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return /\bsession not found\b|\bno interview session\b|\b404\b/i.test(message);
}

/**
 * Pure anti-ambush reload/resume guard.
 * Never auto-opens `/checkout` purely from stale local state or an early email lead;
 * requires an active `pendingPayment` or explicit `?payment_ref=` callback.
 */
export function shouldAutoResumeScreen(input: AutoResumeInput): AutoResumeResult {
  const {
    requestedScreen,
    intakeStep,
    hasIntake,
    hasIntakeDraft,
    hasFreeProgress,
    verdictReached,
    hasCutOff,
    hasEmail,
    pendingPayment,
    urlPaymentRef,
  } = input;

  if (requestedScreen === 'admin') {
    return { screen: 'admin', needsFreeResumeTap: false, shouldDisarmGuard: true };
  }

  if (requestedScreen === 'geo_info' || requestedScreen === 'geo_tool') {
    return { screen: requestedScreen, needsFreeResumeTap: false, shouldDisarmGuard: true };
  }

  // Real payment return or interrupted bank-app transfer takes priority.
  if (urlPaymentRef || pendingPayment) {
    if (pendingPayment?.plan === 'step2_full_training') {
      return { screen: 'dashboard', needsFreeResumeTap: false, shouldDisarmGuard: false };
    }
    return { screen: 'verdict', needsFreeResumeTap: false, shouldDisarmGuard: false };
  }

  // Explicit SPA deep links (require genuine supporting state).
  if (requestedScreen !== 'landing') {
    switch (requestedScreen) {
      case 'intake': {
        const targetStep = Math.min(6, Math.max(1, intakeStep ?? 1));
        if (targetStep === 1 || hasIntakeDraft || hasIntake) {
          return {
            screen: 'intake',
            intakeStep: targetStep,
            needsFreeResumeTap: false,
            shouldDisarmGuard: false,
          };
        }
        return { screen: 'landing', needsFreeResumeTap: false, shouldDisarmGuard: true };
      }
      case 'dread':
      case 'in_app_gate':
        return hasIntake
          ? { screen: requestedScreen, needsFreeResumeTap: false, shouldDisarmGuard: false }
          : { screen: 'landing', needsFreeResumeTap: false, shouldDisarmGuard: true };
      case 'window_free':
        if (hasIntake && verdictReached && hasCutOff) {
          return { screen: 'verdict', needsFreeResumeTap: false, shouldDisarmGuard: false };
        }
        return hasIntake
          ? { screen: 'window_free', needsFreeResumeTap: true, shouldDisarmGuard: false }
          : { screen: 'landing', needsFreeResumeTap: false, shouldDisarmGuard: true };
      case 'verdict':
        return hasIntake && verdictReached && hasCutOff
          ? { screen: 'verdict', needsFreeResumeTap: false, shouldDisarmGuard: false }
          : { screen: 'landing', needsFreeResumeTap: false, shouldDisarmGuard: true };
      // Anti-ambush: never drop a cold reload directly into the open checkout sheet
      // unless there is an active pendingPayment (handled above).
      case 'checkout':
        return hasIntake && verdictReached && hasCutOff
          ? { screen: 'verdict', needsFreeResumeTap: false, shouldDisarmGuard: false }
          : { screen: 'landing', needsFreeResumeTap: false, shouldDisarmGuard: true };
      case 'signin':
      case 'dashboard':
        return {
          screen: hasEmail ? 'dashboard' : 'signin',
          needsFreeResumeTap: false,
          shouldDisarmGuard: false,
        };
      // Ephemeral screens without live server state reset safely to landing.
      case 'corrections':
      case 'reality_check':
      case 'window_paid':
      default:
        return { screen: 'landing', needsFreeResumeTap: false, shouldDisarmGuard: true };
    }
  }

  // Returning unpaid user opening `/` lands calmly where they left off (never inside checkout).
  if (hasIntake && verdictReached && hasCutOff) {
    return { screen: 'verdict', needsFreeResumeTap: false, shouldDisarmGuard: false };
  }
  if (hasIntake && hasFreeProgress) {
    return { screen: 'window_free', needsFreeResumeTap: true, shouldDisarmGuard: false };
  }
  if (hasIntakeDraft && intakeStep && intakeStep >= 2) {
    return {
      screen: 'intake',
      intakeStep: Math.min(6, Math.max(2, intakeStep)),
      needsFreeResumeTap: false,
      shouldDisarmGuard: false,
    };
  }

  return { screen: 'landing', needsFreeResumeTap: false, shouldDisarmGuard: true };
}

export type BackResolution =
  | { type: 'close_checkout_overlay' }
  | { type: 'close_checkout_sheet' }
  | { type: 'show_leave_interview_guard' }
  | { type: 'navigate'; screen: AppScreen; intakeStep?: number; replace?: boolean; rearmGuard: boolean }
  | { type: 'exit_to_landing'; clearUntouched: boolean }
  | { type: 'allow_default' };

export interface BackActionInput {
  currentScreen: AppScreen;
  intakeStep: number;
  hasExternalCheckoutOverlay: boolean;
  needsFreeResumeTap: boolean;
  hasFreeTurns: boolean;
  hasIntake: boolean;
  hasVerdictReached: boolean;
  hasActiveVerdict: boolean;
  hasEmail: boolean;
}

/**
 * Single deterministic precedence chain for BOTH Android hardware Back
 * and visible UI `← Back` buttons.
 */
export function resolveBackAction(input: BackActionInput): BackResolution {
  // 1. Third-party payment iframe / overlay always wins first.
  if (input.hasExternalCheckoutOverlay) {
    return { type: 'close_checkout_overlay' };
  }

  // 2. Focused checkout sheet closes calmly back to Freeze Card.
  if (input.currentScreen === 'checkout') {
    return { type: 'close_checkout_sheet' };
  }

  // 3. Active interview protects recordings/paid turn from accidental edge-swipes.
  if (input.currentScreen === 'window_free' || input.currentScreen === 'window_paid') {
    if (!input.needsFreeResumeTap) {
      return { type: 'show_leave_interview_guard' };
    }
    return {
      type: 'navigate',
      screen: input.hasIntake ? 'dread' : 'landing',
      replace: true,
      rearmGuard: input.hasIntake,
    };
  }

  // 4. Verdict NEVER goes back into free Q3 (prevents infinite free retries).
  if (input.currentScreen === 'verdict') {
    return input.hasIntake
      ? { type: 'navigate', screen: 'dread', replace: true, rearmGuard: true }
      : { type: 'exit_to_landing', clearUntouched: false };
  }

  // 5. In-app mic gate steps cleanly back to review file summary.
  if (input.currentScreen === 'in_app_gate') {
    return input.hasIntake
      ? { type: 'navigate', screen: 'dread', replace: true, rearmGuard: true }
      : { type: 'exit_to_landing', clearUntouched: false };
  }

  // 6. File review steps back to Intake Step 6.
  if (input.currentScreen === 'dread') {
    return {
      type: 'navigate',
      screen: 'intake',
      intakeStep: 6,
      replace: true,
      rearmGuard: true,
    };
  }

  // 7. Intake steps walk strictly 6 → 5 → 4 → 3 → 2 → 1 → landing.
  if (input.currentScreen === 'intake') {
    if (input.intakeStep > 1) {
      return {
        type: 'navigate',
        screen: 'intake',
        intakeStep: input.intakeStep - 1,
        replace: true,
        rearmGuard: true,
      };
    }
    return {
      type: 'exit_to_landing',
      clearUntouched: !input.hasFreeTurns && !input.hasVerdictReached,
    };
  }

  // 8. Reality Check steps cleanly back to Debrief report (if loaded).
  if (input.currentScreen === 'reality_check') {
    if (input.hasActiveVerdict && input.hasIntake) {
      return { type: 'navigate', screen: 'corrections', replace: true, rearmGuard: true };
    }
    return {
      type: 'navigate',
      screen: input.hasEmail ? 'dashboard' : 'landing',
      replace: true,
      rearmGuard: false,
    };
  }

  // 9. Debrief steps back to dashboard (if signed in) or landing.
  if (input.currentScreen === 'corrections') {
    return input.hasEmail
      ? { type: 'navigate', screen: 'dashboard', replace: true, rearmGuard: false }
      : { type: 'exit_to_landing', clearUntouched: false };
  }

  if (input.currentScreen === 'signin' || input.currentScreen === 'dashboard') {
    return { type: 'exit_to_landing', clearUntouched: false };
  }

  if (input.currentScreen === 'geo_info' || input.currentScreen === 'geo_tool') {
    return { type: 'exit_to_landing', clearUntouched: false };
  }

  // On landing or admin, let browser perform default navigation/exit.
  return { type: 'allow_default' };
}

export function normalizeIntakeForGuard(intake: IntakeProfile | null): boolean {
  return Boolean(intake && intake.visaType && intake.sponsor && intake.appointmentWindow);
}
