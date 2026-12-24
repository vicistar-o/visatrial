export type AppScreen =
  | 'landing'
  | 'intake'
  | 'dread'
  | 'in_app_gate'
  | 'window_free'
  | 'window_paid'
  | 'verdict'
  | 'checkout'
  | 'corrections'
  | 'reality_check'
  | 'signin'
  | 'dashboard';

export interface ParsedRoute {
  screen: AppScreen;
  intakeStep?: number;
}

export const TOTAL_INTAKE_STEPS = 6;

export function parseAppRoute(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';

  if (clean === '/') {
    return { screen: 'landing' };
  }

  const intakeMatch = clean.match(/^\/intake\/([1-6])$/);
  if (intakeMatch) {
    return { screen: 'intake', intakeStep: Number(intakeMatch[1]) };
  }

  if (clean === '/intake') {
    return { screen: 'intake', intakeStep: 1 };
  }

  switch (clean) {
    case '/review':
      return { screen: 'dread' };
    case '/mic-blocked':
      return { screen: 'in_app_gate' };
    case '/interview':
      return { screen: 'window_free' };
    case '/verdict':
      return { screen: 'verdict' };
    case '/checkout':
      return { screen: 'checkout' };
    case '/debrief':
      return { screen: 'corrections' };
    case '/reality-check':
      return { screen: 'reality_check' };
    case '/signin':
      return { screen: 'signin' };
    case '/dashboard':
      return { screen: 'dashboard' };
    default:
      return { screen: 'landing' };
  }
}

export function getPathForScreen(
  screen: AppScreen,
  options?: { intakeStep?: number; hasEmail?: boolean },
): string {
  switch (screen) {
    case 'landing':
      return '/';
    case 'intake': {
      const clamped = Math.min(TOTAL_INTAKE_STEPS, Math.max(1, options?.intakeStep ?? 1));
      return `/intake/${clamped}`;
    }
    case 'dread':
      return '/review';
    case 'in_app_gate':
      return '/mic-blocked';
    case 'window_free':
    case 'window_paid':
      return '/interview';
    case 'verdict':
      return '/verdict';
    case 'checkout':
      return '/checkout';
    case 'corrections':
      return '/debrief';
    case 'reality_check':
      return '/reality-check';
    case 'signin':
      return '/signin';
    case 'dashboard':
      return options?.hasEmail === false ? '/signin' : '/dashboard';
    default:
      return '/';
  }
}

export function pushAppRoute(path: string): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === path && !window.location.search) {
    return;
  }
  if (window.location.pathname === path) {
    return;
  }
  window.history.pushState({ vtPath: path }, '', path);
  window.dispatchEvent(new Event('vt:route'));
}

export function replaceAppRoute(path: string): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === path && !window.location.search) {
    return;
  }
  window.history.replaceState({ vtPath: path }, '', path);
  window.dispatchEvent(new Event('vt:route'));
}
