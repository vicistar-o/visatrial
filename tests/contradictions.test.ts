import { describe, expect, it } from 'vitest';
import { evaluateContradictions } from '../src/lib/contradictions';
import {
  decodeIntakeFromUrl,
  detectInAppBrowser,
  encodeIntakeToUrl,
} from '../src/lib/inAppBrowser';
import type { IntakeProfile } from '../src/types/visatrial';

function makeIntake(overrides: Partial<IntakeProfile> = {}): IntakeProfile {
  return {
    visaType: 'b1b2',
    priorRefusal: false,
    sponsor: 'myself',
    maritalStatus: 'single_30_plus',
    workStatus: 'established_2y_plus',
    travelHistory: 'regional',
    appointmentWindow: 'this_month',
    moneyStakes: '185',
    biggestWorry: 'freezing',
    ...overrides,
  };
}

describe('evaluateContradictions priority rules', () => {
  it('flags UNEMPLOYED_SELF_FUNDED as top priority even with prior refusal', () => {
    const flag = evaluateContradictions(
      makeIntake({
        workStatus: 'unemployed_student',
        sponsor: 'myself',
        priorRefusal: true,
      })
    );
    expect(flag.code).toBe('UNEMPLOYED_SELF_FUNDED');
    expect(flag.severity).toBe('critical');
    expect(flag.dreadFlags).toHaveLength(3);
  });

  it('flags PRIOR_REFUSAL second', () => {
    const flag = evaluateContradictions(
      makeIntake({
        priorRefusal: true,
        maritalStatus: 'single_under_30',
        travelHistory: 'never',
        sponsor: 'relative',
      })
    );
    expect(flag.code).toBe('PRIOR_REFUSAL');
    expect(flag.severity).toBe('critical');
    expect(flag.dreadFlags).toHaveLength(3);
  });

  it('flags TRIPLE_214B for single under 30 + no travel + relative sponsor', () => {
    const flag = evaluateContradictions(
      makeIntake({
        priorRefusal: false,
        maritalStatus: 'single_under_30',
        travelHistory: 'never',
        sponsor: 'relative',
        workStatus: 'employed_under_2y',
      })
    );
    expect(flag.code).toBe('TRIPLE_214B');
    expect(flag.severity).toBe('critical');
    expect(flag.dreadFlags).toHaveLength(3);
  });

  it('flags STRONG_PROFILE_SCRUTINY and NEVER says unmarried', () => {
    const flag = evaluateContradictions(
      makeIntake({
        visaType: 'b1b2',
        priorRefusal: false,
        maritalStatus: 'married_kids',
        workStatus: 'established_2y_plus',
        travelHistory: 'western',
        sponsor: 'myself',
      })
    );
    expect(flag.code).toBe('STRONG_PROFILE_SCRUTINY');
    expect(flag.severity).toBe('elevated');
    expect(flag.dreadFlags).toHaveLength(3);

    const combinedText = [flag.flagTitle, flag.flagDetail, ...flag.dreadFlags].join(' ').toLowerCase();
    expect(combinedText).not.toContain('unmarried');
    expect(combinedText).not.toContain('single');
  });

  it('flags F1_SPONSOR_SCRUTINY for F-1 funded by parents or relative', () => {
    const byParents = evaluateContradictions(
      makeIntake({
        visaType: 'f1',
        sponsor: 'parents',
        maritalStatus: 'single_under_30',
        workStatus: 'unemployed_student',
        travelHistory: 'regional',
      })
    );
    expect(byParents.code).toBe('F1_SPONSOR_SCRUTINY');
    expect(byParents.flagDetail.toLowerCase()).toContain('parents');
    expect(byParents.dreadFlags).toHaveLength(3);

    const byRelative = evaluateContradictions(
      makeIntake({
        visaType: 'f1',
        sponsor: 'relative',
        maritalStatus: 'single_30_plus',
        workStatus: 'employed_under_2y',
        travelHistory: 'regional',
      })
    );
    expect(byRelative.code).toBe('F1_SPONSOR_SCRUTINY');
    expect(byRelative.flagDetail.toLowerCase()).toContain('relative');
    expect(byRelative.dreadFlags).toHaveLength(3);
  });

  it('covers all fallback branches and always returns exactly 3 dreadFlags', () => {
    const fallbackCases: Array<{ intake: IntakeProfile; expectedCode: string }> = [
      {
        intake: makeIntake({ visaType: 'b1b2', workStatus: 'unemployed_student', sponsor: 'parents' }),
        expectedCode: 'THIN_EMPLOYMENT_TIES',
      },
      {
        intake: makeIntake({ visaType: 'b1b2', workStatus: 'employed_under_2y', travelHistory: 'never', sponsor: 'myself' }),
        expectedCode: 'NO_TRAVEL_HISTORY',
      },
      {
        intake: makeIntake({ visaType: 'b1b2', workStatus: 'established_2y_plus', travelHistory: 'regional', sponsor: 'relative' }),
        expectedCode: 'RELATIVE_SPONSOR_FLAG',
      },
      {
        intake: makeIntake({ visaType: 'j1', workStatus: 'established_2y_plus', travelHistory: 'regional', sponsor: 'org' }),
        expectedCode: 'ORG_SPONSOR_SCRUTINY',
      },
      {
        intake: makeIntake({ visaType: 'b1b2', workStatus: 'established_2y_plus', travelHistory: 'regional', sponsor: 'myself' }),
        expectedCode: 'GENERAL_214B',
      },
    ];

    for (const { intake, expectedCode } of fallbackCases) {
      const flag = evaluateContradictions(intake);
      expect(flag.code).toBe(expectedCode);
      expect(flag.dreadFlags).toHaveLength(3);
      for (const line of flag.dreadFlags) {
        expect(line.trim().length).toBeGreaterThan(10);
      }
    }
  });
});

describe('inAppBrowser detection & URL round-trip', () => {
  it('detects TikTok, Instagram, and Facebook in-app browsers', () => {
    expect(
      detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) musical_ly_32.0.0 TikTok')
    ).toEqual({ isInApp: true, appName: 'TikTok' });

    expect(
      detectInAppBrowser('Mozilla/5.0 (Linux; Android 14) BytedanceWebview/d8a21c6')
    ).toEqual({ isInApp: true, appName: 'TikTok' });

    expect(
      detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Instagram 310.0.0.12.112')
    ).toEqual({ isInApp: true, appName: 'Instagram' });

    expect(
      detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) [FBAN/FBIOS;FBAV/440.0.0.0]')
    ).toEqual({ isInApp: true, appName: 'Facebook' });
  });

  it('does not flag standard Safari or Chrome browsers', () => {
    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'
      )
    ).toEqual({ isInApp: false, appName: null });

    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
      )
    ).toEqual({ isInApp: false, appName: null });

    expect(detectInAppBrowser('')).toEqual({ isInApp: false, appName: null });
  });

  it('round-trips IntakeProfile cleanly through encodeIntakeToUrl and decodeIntakeFromUrl', () => {
    const profile: IntakeProfile = {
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

    const encoded = encodeIntakeToUrl(profile);
    const search = encoded.startsWith('?') ? encoded : new URL(encoded).search;
    expect(search).toContain('vt=');
    expect(decodeIntakeFromUrl(search)).toEqual(profile);
  });

  it('returns null for malformed, missing, or invalid ?p= query strings', () => {
    expect(decodeIntakeFromUrl('')).toBeNull();
    expect(decodeIntakeFromUrl('?foo=bar')).toBeNull();
    expect(decodeIntakeFromUrl('?p=not-valid-base64!!!')).toBeNull();
    // Valid base64url JSON but invalid visaType ("h1b" not allowed in v1)
    const invalidJson = btoa(JSON.stringify({ ...makeIntake(), visaType: 'h1b' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(decodeIntakeFromUrl(`?p=${invalidJson}`)).toBeNull();
  });
});
