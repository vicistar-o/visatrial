import { describe, expect, it } from 'vitest';
import {
  isPendingTempId,
  isSessionNotFoundError,
  resolveBackAction,
  shouldAutoResumeScreen,
} from '../src/lib/navigation';
import {
  detectDeviceSummary,
  evaluateScrollMilestone,
  resolveAttributionSource,
} from '../src/lib/telemetry';
import {
  buildFunnelBars,
  buildStoryJourney,
  type TelemetryEventRow,
} from '../worker/lib/adminPeople';
import { inferStageFromEvent } from '../worker/lib/funnel';

describe('navigation anti-ambush reload guard', () => {
  it('never auto-opens checkout sheet on cold reload without pendingPayment', () => {
    const res = shouldAutoResumeScreen({
      requestedScreen: 'checkout',
      hasIntake: true,
      hasIntakeDraft: false,
      hasFreeProgress: true,
      verdictReached: true,
      hasCutOff: true,
      hasEmail: true,
      pendingPayment: null,
      urlPaymentRef: null,
    });
    expect(res.screen).toBe('verdict');
  });

  it('resumes verdict flow when pendingPayment exists for step1', () => {
    const res = shouldAutoResumeScreen({
      requestedScreen: 'landing',
      hasIntake: true,
      hasIntakeDraft: false,
      hasFreeProgress: true,
      verdictReached: true,
      hasCutOff: true,
      hasEmail: true,
      pendingPayment: {
        pendingRef: 'ref_123',
        email: 'a@b.com',
        plan: 'step1_continue',
        createdAt: Date.now(),
      },
      urlPaymentRef: null,
    });
    expect(res.screen).toBe('verdict');
  });

  it('resets ephemeral screens safely to landing when state is missing', () => {
    const res = shouldAutoResumeScreen({
      requestedScreen: 'corrections',
      hasIntake: false,
      hasIntakeDraft: false,
      hasFreeProgress: false,
      verdictReached: false,
      hasCutOff: false,
      hasEmail: false,
      pendingPayment: null,
      urlPaymentRef: null,
    });
    expect(res.screen).toBe('landing');
    expect(res.shouldDisarmGuard).toBe(true);
  });

  it('keeps /admin isolated from funnel redirects', () => {
    const res = shouldAutoResumeScreen({
      requestedScreen: 'admin',
      hasIntake: true,
      hasIntakeDraft: true,
      hasFreeProgress: true,
      verdictReached: true,
      hasCutOff: true,
      hasEmail: true,
      pendingPayment: {
        pendingRef: 'ref_123',
        email: 'a@b.com',
        plan: 'step1_continue',
        createdAt: Date.now(),
      },
      urlPaymentRef: 'ref_123',
    });
    expect(res.screen).toBe('admin');
  });
});

describe('hardware Back precedence resolver', () => {
  const base = {
    currentScreen: 'checkout' as const,
    intakeStep: 3,
    hasExternalCheckoutOverlay: false,
    needsFreeResumeTap: false,
    hasFreeTurns: true,
    hasIntake: true,
    hasVerdictReached: true,
    hasActiveVerdict: false,
    hasEmail: false,
  };

  it('closes external checkout overlay before anything else', () => {
    const res = resolveBackAction({ ...base, hasExternalCheckoutOverlay: true });
    expect(res.type).toBe('close_checkout_overlay');
  });

  it('closes checkout sheet calmly back to Freeze Card', () => {
    const res = resolveBackAction(base);
    expect(res.type).toBe('close_checkout_sheet');
  });

  it('blocks Back from verdict into free Q3 and redirects to review', () => {
    const res = resolveBackAction({ ...base, currentScreen: 'verdict' });
    expect(res).toEqual({
      type: 'navigate',
      screen: 'dread',
      replace: true,
      rearmGuard: true,
    });
  });

  it('walks intake steps strictly backward 4 → 3 → 2 → 1 → landing', () => {
    expect(resolveBackAction({ ...base, currentScreen: 'intake', intakeStep: 4 })).toEqual({
      type: 'navigate',
      screen: 'intake',
      intakeStep: 3,
      replace: true,
      rearmGuard: true,
    });
    expect(
      resolveBackAction({
        ...base,
        currentScreen: 'intake',
        intakeStep: 1,
        hasFreeTurns: false,
        hasVerdictReached: false,
      }),
    ).toEqual({
      type: 'exit_to_landing',
      clearUntouched: true,
    });
  });

  it('guards active interview against accidental edge-swipes', () => {
    expect(resolveBackAction({ ...base, currentScreen: 'window_free' }).type).toBe(
      'show_leave_interview_guard',
    );
  });
});

describe('pending id & deleted session helpers', () => {
  it('flags optimistic pending_* IDs', () => {
    expect(isPendingTempId('pending_abc')).toBe(true);
    expect(isPendingTempId('sess_real_123')).toBe(false);
    expect(isPendingTempId(null)).toBe(false);
  });

  it('detects 404 session not found errors cleanly', () => {
    expect(isSessionNotFoundError({ status: 404 })).toBe(true);
    expect(isSessionNotFoundError(new Error('Session not found'))).toBe(true);
    expect(isSessionNotFoundError(new Error('Network timeout'))).toBe(false);
  });
});

describe('telemetry context & scroll guard', () => {
  it('detects Instagram, Facebook, TikTok, and WhatsApp in-app browsers', () => {
    expect(detectDeviceSummary('Mozilla/5.0 (Linux; Android 14) Instagram 310.0', 390, 844)).toBe(
      'Android Instagram IAB · 390x844',
    );
    expect(detectDeviceSummary('Mozilla/5.0 (iPhone) FBAN/FBIOS', 390, 844)).toBe(
      'iOS Facebook IAB · 390x844',
    );
    expect(detectDeviceSummary('Mozilla/5.0 (Android 13) musical_ly_2026', 360, 682)).toBe(
      'Android TikTok IAB · 360x682',
    );
    expect(detectDeviceSummary('Mozilla/5.0 (Android 13) WhatsApp/2.26', 360, 682)).toBe(
      'Android WhatsApp IAB · 360x682',
    );
  });

  it('resolves first-touch attribution cleanly', () => {
    expect(resolveAttributionSource('?fbclid=xyz', '')).toBe('meta_ad');
    expect(resolveAttributionSource('?ttclid=xyz', '')).toBe('tiktok_ad');
    expect(resolveAttributionSource('?ref=ADA214BX', '')).toBe('referral:ADA214BX');
    expect(resolveAttributionSource('?utm_source=yt&utm_campaign=launch', '')).toBe('yt:launch');
    expect(resolveAttributionSource('', 'https://www.google.com/search?q=visa')).toBe('google_search');
    expect(resolveAttributionSource('', '')).toBe('direct');
  });

  it('ignores browser scroll-restore bursts under 24px delta', () => {
    const fired = new Set<number>();
    expect(evaluateScrollMilestone(500, 495, 2000, 800, fired)).toEqual([]);
    expect(evaluateScrollMilestone(600, 0, 2000, 800, fired)).toEqual([25, 50]);
  });
});

describe('funnel stage inference & plain-English story builder', () => {
  it('ranks VisaTrial events accurately', () => {
    expect(inferStageFromEvent('viewed_landing', 'landing')?.rank).toBe(1);
    expect(inferStageFromEvent('intake_step_completed', 'intake')?.rank).toBe(2);
    expect(inferStageFromEvent('reached_verdict', 'verdict')?.rank).toBe(5);
    expect(inferStageFromEvent('opened_checkout', 'checkout')?.rank).toBe(6);
    expect(inferStageFromEvent('payment_verified', 'verdict')?.rank).toBe(8);
  });

  it('computes biggest drop-off bar accurately', () => {
    const counts = new Map<string, number>([
      ['landing', 100],
      ['intake', 60],
      ['review', 40],
      ['interview', 35],
      ['verdict', 30],
      ['checkout', 12],
      ['contact', 8],
      ['paid', 4],
    ]);
    const { funnel, biggestDrop } = buildFunnelBars(counts);
    expect(biggestDrop?.fromLabel).toBe('Visited Landing');
    expect(biggestDrop?.toLabel).toBe('Started Profile');
    expect(biggestDrop?.dropCount).toBe(40);
    expect(funnel.find((f) => f.key === 'intake')?.isBiggestDrop).toBe(true);
  });

  it('builds a noise-filtered story timeline with plain gaps', () => {
    const baseTs = Date.UTC(2026, 11, 24, 12, 0, 0);
    const events: TelemetryEventRow[] = [
      {
        event_id: 'e1',
        visitor_id: 'v1',
        session_id: null,
        anonymous_session_id: 'anon_1',
        event_name: 'viewed_landing',
        screen: 'landing',
        client_seq: 1,
        client_ts: baseTs,
        meta_json: null,
        country: 'NG',
        device_summary: 'Android Instagram IAB',
        referrer_source: 'meta_ad',
        created_at: new Date(baseTs).toISOString(),
      },
      {
        event_id: 'e2',
        visitor_id: 'v1',
        session_id: null,
        anonymous_session_id: 'anon_1',
        event_name: 'scroll_depth',
        screen: 'landing',
        client_seq: 2,
        client_ts: baseTs + 2000,
        meta_json: '{"pct":50}',
        country: 'NG',
        device_summary: 'Android Instagram IAB',
        referrer_source: 'meta_ad',
        created_at: new Date(baseTs + 2000).toISOString(),
      },
      {
        event_id: 'e3',
        visitor_id: 'v1',
        session_id: 'sess_1',
        anonymous_session_id: 'anon_1',
        event_name: 'opened_checkout',
        screen: 'checkout',
        client_seq: 3,
        client_ts: baseTs + 90_000,
        meta_json: '{"currency":"NGN"}',
        country: 'NG',
        device_summary: 'Android Instagram IAB',
        referrer_source: 'meta_ad',
        created_at: new Date(baseTs + 90_000).toISOString(),
      },
    ];

    const story = buildStoryJourney(
      events,
      'checkout',
      'Visitor #1234',
      'NG',
      'Android Instagram IAB',
      'meta_ad',
      false,
      false,
    );
    expect(story.storyEvents.length).toBe(2); // scroll_depth filtered out
    expect(story.storyEvents[1].gapLabel).toBe('1m 30s later');
    expect(story.storyHeadline).toContain('reached checkout');
    expect(story.milestones.find((m) => m.key === 'checkout')?.state).toBe('stopped');
  });
});
