import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPathForScreen, parseAppRoute } from '../src/lib/history';
import { renderGeoSsrPage } from '../worker/lib/geoSsr';
import { decodeIntakeFromUrl, encodeIntakeToUrl } from '../src/lib/inAppBrowser';
import {
  clearUserEmail,
  DRAFT_TTL_MS,
  getRefCode,
  loadFreeProgress,
  loadIntake,
  loadIntakeDraft,
  loadPendingPayment,
  loadUserEmail,
  PENDING_PAYMENT_TTL_MS,
  REF_TTL_MS,
  resetFreeFunnel,
  saveFreeProgress,
  saveInputMode,
  loadInputMode,
  saveIntake,
  saveIntakeDraft,
  savePendingPayment,
  saveUserEmail,
} from '../src/lib/storage';
import type { IntakeProfile } from '../src/types/visatrial';

const SAMPLE_INTAKE: IntakeProfile = {
  visaType: 'f1',
  priorRefusal: true,
  sponsor: 'relative',
  maritalStatus: 'single_under_30',
  workStatus: 'unemployed_student',
  travelHistory: 'never',
  appointmentWindow: 'within_7_days',
  moneyStakes: '535',
  biggestWorry: 'sponsor',
  country: 'NG',
};

function createMockLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('history route mapping', () => {
  it('parses all valid SPA routes cleanly', () => {
    expect(parseAppRoute('/')).toEqual({ screen: 'landing' });
    expect(parseAppRoute('/intake')).toEqual({ screen: 'intake', intakeStep: 1 });
    expect(parseAppRoute('/intake/1')).toEqual({ screen: 'intake', intakeStep: 1 });
    expect(parseAppRoute('/intake/6')).toEqual({ screen: 'intake', intakeStep: 6 });
    expect(parseAppRoute('/review')).toEqual({ screen: 'dread' });
    expect(parseAppRoute('/mic-blocked')).toEqual({ screen: 'in_app_gate' });
    expect(parseAppRoute('/interview')).toEqual({ screen: 'window_free' });
    expect(parseAppRoute('/verdict')).toEqual({ screen: 'verdict' });
    expect(parseAppRoute('/checkout')).toEqual({ screen: 'checkout' });
    expect(parseAppRoute('/debrief')).toEqual({ screen: 'corrections' });
    expect(parseAppRoute('/reality-check')).toEqual({ screen: 'reality_check' });
    expect(parseAppRoute('/signin')).toEqual({ screen: 'signin' });
    expect(parseAppRoute('/dashboard')).toEqual({ screen: 'dashboard' });
    expect(parseAppRoute('/intake/4/')).toEqual({ screen: 'intake', intakeStep: 4 });
    expect(parseAppRoute('/about')).toEqual({ screen: 'geo_info', geoPath: '/about' });
    expect(parseAppRoute('/pricing')).toEqual({ screen: 'geo_info', geoPath: '/pricing' });
    expect(parseAppRoute('/faq')).toEqual({ screen: 'geo_info', geoPath: '/faq' });
    expect(parseAppRoute('/best-us-visa-mock-interview-tools')).toEqual({
      screen: 'geo_info',
      geoPath: '/best-us-visa-mock-interview-tools',
    });
    expect(parseAppRoute('/vs/permito')).toEqual({ screen: 'geo_info', geoPath: '/vs/permito' });
    expect(parseAppRoute('/vs/mockvisa')).toEqual({ screen: 'geo_info', geoPath: '/vs/mockvisa' });
    expect(parseAppRoute('/vs/atlys')).toEqual({ screen: 'geo_info', geoPath: '/vs/atlys' });
    expect(parseAppRoute('/guides/us-b1-b2-interview-lagos-after-214b')).toEqual({
      screen: 'geo_info',
      geoPath: '/guides/us-b1-b2-interview-lagos-after-214b',
    });
    expect(parseAppRoute('/guides/f1-visa-interview-questions-214b')).toEqual({
      screen: 'geo_info',
      geoPath: '/guides/f1-visa-interview-questions-214b',
    });
    expect(parseAppRoute('/guides/j1-visa-interview-prep')).toEqual({
      screen: 'geo_info',
      geoPath: '/guides/j1-visa-interview-prep',
    });
    expect(parseAppRoute('/tools/214b-risk-check')).toEqual({
      screen: 'geo_tool',
      geoPath: '/tools/214b-risk-check',
    });
    expect(parseAppRoute('/tools/sponsor-answer-builder')).toEqual({
      screen: 'geo_tool',
      geoPath: '/tools/sponsor-answer-builder',
    });
    expect(parseAppRoute('/admin')).toEqual({ screen: 'admin' });
    expect(parseAppRoute('/admin/')).toEqual({ screen: 'admin' });
    expect(parseAppRoute('/admin/trials')).toEqual({ screen: 'admin' });
    expect(parseAppRoute('/admin/settings/deep')).toEqual({ screen: 'admin' });
    expect(parseAppRoute('/terms')).toEqual({ screen: 'geo_info', geoPath: '/terms' });
    expect(parseAppRoute('/privacy')).toEqual({ screen: 'geo_info', geoPath: '/privacy' });
    expect(parseAppRoute('/refund-policy')).toEqual({
      screen: 'geo_info',
      geoPath: '/refund-policy',
    });
  });

  it('falls back to landing for invalid or unknown routes', () => {
    expect(parseAppRoute('/intake/0')).toEqual({ screen: 'landing' });
    expect(parseAppRoute('/intake/7')).toEqual({ screen: 'landing' });
    expect(parseAppRoute('/administrator')).toEqual({ screen: 'landing' });
    expect(parseAppRoute('/does-not-exist')).toEqual({ screen: 'landing' });
  });

  it('maps screens back to canonical URL paths', () => {
    expect(getPathForScreen('landing')).toBe('/');
    expect(getPathForScreen('intake', { intakeStep: 4 })).toBe('/intake/4');
    expect(getPathForScreen('intake', { intakeStep: 99 })).toBe('/intake/6');
    expect(getPathForScreen('dread')).toBe('/review');
    expect(getPathForScreen('verdict')).toBe('/verdict');
    expect(getPathForScreen('checkout')).toBe('/checkout');
    expect(getPathForScreen('corrections')).toBe('/debrief');
    expect(getPathForScreen('reality_check')).toBe('/reality-check');
    expect(getPathForScreen('dashboard', { hasEmail: false })).toBe('/signin');
    expect(getPathForScreen('dashboard', { hasEmail: true })).toBe('/dashboard');
    expect(getPathForScreen('geo_info', { geoPath: '/pricing' })).toBe('/pricing');
    expect(getPathForScreen('geo_tool', { geoPath: '/tools/214b-risk-check' })).toBe(
      '/tools/214b-risk-check',
    );
    expect(getPathForScreen('admin')).toBe('/admin');
  });

  it('renders SSR HTML for Paystack-required legal policy pages', async () => {
    const termsRes = renderGeoSsrPage('/terms', 'https://visatrial.com');
    expect(termsRes?.status).toBe(200);
    const termsHtml = await termsRes!.text();
    expect(termsHtml).toContain('Terms &amp; Conditions');
    expect(termsHtml).toContain('support@visatrial.com');
    expect(termsHtml).toContain('href="/privacy"');
    expect(termsHtml).toContain('href="/refund-policy"');

    const privacyRes = renderGeoSsrPage('/privacy', 'https://visatrial.com');
    expect(privacyRes?.status).toBe(200);
    const privacyHtml = await privacyRes!.text();
    expect(privacyHtml).toContain('Privacy Policy');
    expect(privacyHtml).toContain('support@visatrial.com');
    expect(privacyHtml).toContain('href="/terms"');
    expect(privacyHtml).toContain('href="/refund-policy"');

    const refundRes = renderGeoSsrPage('/refund-policy', 'https://visatrial.com');
    expect(refundRes?.status).toBe(200);
    const refundHtml = await refundRes!.text();
    expect(refundHtml).toContain('Cancellation &amp; Refund Policy');
    expect(refundHtml).toContain('5–10 business days');
    expect(refundHtml).toContain('support@visatrial.com');
    expect(refundHtml).toContain('href="/terms"');
    expect(refundHtml).toContain('href="/privacy"');
  });
});

describe('cross-browser intake URL encoding', () => {
  it('encodes to ?vt= and decodes both ?vt= and legacy ?p=', () => {
    const encoded = encodeIntakeToUrl(SAMPLE_INTAKE);
    expect(encoded).toContain('?vt=');
    expect(decodeIntakeFromUrl(encoded.slice(encoded.indexOf('?')))).toEqual(SAMPLE_INTAKE);

    const legacy = encoded.replace('?vt=', '?p=');
    expect(decodeIntakeFromUrl(legacy.slice(legacy.indexOf('?')))).toEqual(SAMPLE_INTAKE);
    expect(decodeIntakeFromUrl('?vt=not-valid-base64')).toBeNull();
  });
});

describe('localStorage persistence, TTLs, and resets', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      localStorage: createMockLocalStorage(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('expires intake, draft, and free progress after 7 days', () => {
    const start = Date.now();
    saveIntake(SAMPLE_INTAKE);
    saveIntakeDraft(4, { visaType: 'f1', priorRefusal: true });
    saveFreeProgress({
      nextTurn: 2,
      turns: [],
      cutOff: null,
      verdictReached: false,
    });

    expect(loadIntake(start + DRAFT_TTL_MS - 1000)).toEqual(SAMPLE_INTAKE);
    expect(loadIntakeDraft(start + DRAFT_TTL_MS - 1000)?.step).toBe(4);
    expect(loadFreeProgress(start + DRAFT_TTL_MS - 1000)?.nextTurn).toBe(2);

    expect(loadIntake(start + DRAFT_TTL_MS + 5000)).toBeNull();
    expect(loadIntakeDraft(start + DRAFT_TTL_MS + 5000)).toBeNull();
    expect(loadFreeProgress(start + DRAFT_TTL_MS + 5000)).toBeNull();
  });

  it('expires pendingPayment after 24 hours', () => {
    const start = Date.now();
    savePendingPayment({
      pendingRef: 'VT_12345',
      email: 'USER@Example.com',
      plan: 'step1_continue',
    });

    const loaded = loadPendingPayment(start + 1000);
    expect(loaded?.pendingRef).toBe('VT_12345');
    expect(loaded?.email).toBe('user@example.com');
    expect(loadPendingPayment(start + PENDING_PAYMENT_TTL_MS + 5000)).toBeNull();
  });

  it('supports legacy plain-string ref codes and expires new ones after 30 days', () => {
    window.localStorage.setItem('visatrial_ref_code', 'ADA214BX');
    expect(getRefCode()).toBe('ADA214BX');

    const start = Date.now();
    window.localStorage.setItem(
      'visatrial_ref_code',
      JSON.stringify({ code: 'META2026', savedAt: start }),
    );
    expect(getRefCode(start + REF_TTL_MS - 1000)).toBe('META2026');
    expect(getRefCode(start + REF_TTL_MS + 5000)).toBeNull();
  });

  it('clears user email on sign-out and preserves refCode/email on resetFreeFunnel', () => {
    saveUserEmail('ada@example.com');
    saveInputMode('silent');
    saveIntake(SAMPLE_INTAKE);
    saveIntakeDraft(5, { visaType: 'b1b2' });
    savePendingPayment({
      pendingRef: 'VT_KEEP',
      email: 'ada@example.com',
      plan: 'step2_full_training',
    });
    window.localStorage.setItem(
      'visatrial_ref_code',
      JSON.stringify({ code: 'REFKEEP', savedAt: Date.now() }),
    );

    resetFreeFunnel();
    expect(loadIntake()).toBeNull();
    expect(loadIntakeDraft()).toBeNull();
    expect(loadFreeProgress()).toBeNull();
    expect(loadUserEmail()).toBe('ada@example.com');
    expect(loadInputMode()).toBe('silent');
    expect(getRefCode()).toBe('REFKEEP');
    expect(loadPendingPayment()?.pendingRef).toBe('VT_KEEP');

    clearUserEmail();
    expect(loadUserEmail()).toBeNull();
  });
});
