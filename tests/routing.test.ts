import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import {
  DANGER_WORDS,
  FILLER_WORDS,
  OFFICER_AUDIO_CLIPS,
  REFUSAL_STATS_BY_REGION,
  analyzeTranscriptText,
  diagnoseFreezeTurn,
  isSilentOrTroll,
  selectCutOffClip,
  selectQ1Clip,
  selectQ2Clip,
  selectQ3Clip,
} from '../src/lib/routing';
import type { FreeAudioClipId, FreeTurnResult, IntakeProfile } from '../src/types/visatrial';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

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

function makeTurn(overrides: Partial<FreeTurnResult> = {}): FreeTurnResult {
  const transcript = overrides.transcript ?? 'I have a steady engineering job and my daughter starts school next week.';
  const analysis = analyzeTranscriptText(transcript);
  return {
    turnNumber: 3,
    clipId: 'q3_strong',
    questionText: OFFICER_AUDIO_CLIPS.q3_strong.text,
    transcript,
    hesitationSeconds: 1.1,
    speakingDurationSeconds: 10,
    hasRealVoice: true,
    fillerCount: analysis.fillerCount,
    dangerWordsFound: analysis.dangerWordsFound,
    wordCount: analysis.wordCount,
    inputMode: 'voice',
    ...overrides,
  };
}

describe('OFFICER_AUDIO_CLIPS integrity', () => {
  const expectedIds: FreeAudioClipId[] = [
    'q1_f1',
    'q1_b1b2',
    'q1_j1',
    'q2_refusal',
    'q2_relative',
    'q2_parents',
    'q2_self',
    'q2_org',
    'q3_f1_return',
    'q3_young_notravel',
    'q3_thin_work',
    'q3_strong',
    'cut_silent',
    'cut_ramble',
    'cut_hesitate',
    'cut_quiet',
    'cut_trigger',
    'cut_rehearsed',
  ];

  it('defines all 18 officer MP3 clips with non-empty text and existing audio files > 3KB', () => {
    expect(Object.keys(OFFICER_AUDIO_CLIPS).sort()).toEqual([...expectedIds].sort());

    for (const id of expectedIds) {
      const clip = OFFICER_AUDIO_CLIPS[id];
      expect(clip.id).toBe(id);
      expect(clip.src).toBe(`/audio/${id}.mp3`);
      expect(clip.text.trim().length).toBeGreaterThan(20);
      expect(clip.shortLabel.trim().length).toBeGreaterThan(0);

      const diskPath = path.join(PUBLIC_DIR, clip.src.replace(/^\/+/, ''));
      expect(fs.existsSync(diskPath), `Missing audio file: ${diskPath}`).toBe(true);
      const stats = fs.statSync(diskPath);
      expect(stats.size, `Audio file too small: ${diskPath}`).toBeGreaterThan(3 * 1024);
    }
  });

  it('exports 2026 baseline refusal statistics for all key regions', () => {
    expect(REFUSAL_STATS_BY_REGION.NG.rate).toBe(57.0);
    expect(REFUSAL_STATS_BY_REGION.GH.rate).toBe(64.0);
    expect(REFUSAL_STATS_BY_REGION.KE.rate).toBe(68.0);
    expect(REFUSAL_STATS_BY_REGION.IN.rate).toBe(61.0);
    expect(REFUSAL_STATS_BY_REGION.GLOBAL_F1.rate).toBe(35.0);
    expect(REFUSAL_STATS_BY_REGION.AFRICA_F1.rate).toBe(64.0);
  });
});

describe('selectQ1Clip', () => {
  it('routes F-1, B1/B2, and J-1 to their respective Q1 clips', () => {
    expect(selectQ1Clip(makeIntake({ visaType: 'f1' })).id).toBe('q1_f1');
    expect(selectQ1Clip(makeIntake({ visaType: 'b1b2' })).id).toBe('q1_b1b2');
    expect(selectQ1Clip(makeIntake({ visaType: 'j1' })).id).toBe('q1_j1');
  });
});

describe('selectQ2Clip priority order', () => {
  it('prioritizes priorRefusal over every sponsor type', () => {
    for (const sponsor of ['relative', 'parents', 'myself', 'org'] as const) {
      expect(selectQ2Clip(makeIntake({ priorRefusal: true, sponsor })).id).toBe('q2_refusal');
    }
  });

  it('routes each sponsor when there is no prior refusal', () => {
    expect(selectQ2Clip(makeIntake({ priorRefusal: false, sponsor: 'relative' })).id).toBe('q2_relative');
    expect(selectQ2Clip(makeIntake({ priorRefusal: false, sponsor: 'parents' })).id).toBe('q2_parents');
    expect(selectQ2Clip(makeIntake({ priorRefusal: false, sponsor: 'myself' })).id).toBe('q2_self');
    expect(selectQ2Clip(makeIntake({ priorRefusal: false, sponsor: 'org' })).id).toBe('q2_org');
  });
});

describe('selectQ3Clip priority order', () => {
  it('routes F-1 single_under_30 or unemployed_student to q3_f1_return first', () => {
    expect(
      selectQ3Clip(
        makeIntake({
          visaType: 'f1',
          maritalStatus: 'single_under_30',
          travelHistory: 'never',
          workStatus: 'established_2y_plus',
        })
      ).id
    ).toBe('q3_f1_return');

    expect(
      selectQ3Clip(
        makeIntake({
          visaType: 'f1',
          maritalStatus: 'married_kids',
          travelHistory: 'western',
          workStatus: 'unemployed_student',
        })
      ).id
    ).toBe('q3_f1_return');
  });

  it('routes single_under_30 with never traveled to q3_young_notravel (non-F1)', () => {
    expect(
      selectQ3Clip(
        makeIntake({
          visaType: 'b1b2',
          maritalStatus: 'single_under_30',
          travelHistory: 'never',
          workStatus: 'unemployed_student',
        })
      ).id
    ).toBe('q3_young_notravel');

    expect(
      selectQ3Clip(
        makeIntake({
          visaType: 'j1',
          maritalStatus: 'single_under_30',
          travelHistory: 'never',
          workStatus: 'established_2y_plus',
        })
      ).id
    ).toBe('q3_young_notravel');
  });

  it('routes unemployed_student or employed_under_2y to q3_thin_work when not matched above', () => {
    expect(
      selectQ3Clip(
        makeIntake({
          visaType: 'b1b2',
          maritalStatus: 'married_kids',
          travelHistory: 'western',
          workStatus: 'unemployed_student',
        })
      ).id
    ).toBe('q3_thin_work');

    expect(
      selectQ3Clip(
        makeIntake({
          visaType: 'f1',
          maritalStatus: 'married_kids',
          travelHistory: 'western',
          workStatus: 'employed_under_2y',
        })
      ).id
    ).toBe('q3_thin_work');
  });

  it('routes strong married CEO with UK/EU travel to q3_strong', () => {
    const clip = selectQ3Clip(
      makeIntake({
        visaType: 'b1b2',
        maritalStatus: 'married_kids',
        workStatus: 'established_2y_plus',
        travelHistory: 'western',
      })
    );
    expect(clip.id).toBe('q3_strong');
    expect(clip.text.toLowerCase()).not.toContain('unmarried');
  });
});

describe('isSilentOrTroll & selectCutOffClip', () => {
  it('flags silent/troll inputs in voice mode when no real voice or <2s AND <4 words', () => {
    expect(
      isSilentOrTroll({ inputMode: 'voice', hasRealVoice: false, speakingDurationSeconds: 5, wordCount: 2 })
    ).toBe(true);
    expect(
      isSilentOrTroll({ inputMode: 'voice', hasRealVoice: true, speakingDurationSeconds: 1.5, wordCount: 3 })
    ).toBe(true);
    // >= 4 words passes even if browser speech duration was short
    expect(
      isSilentOrTroll({ inputMode: 'voice', hasRealVoice: false, speakingDurationSeconds: 1.0, wordCount: 4 })
    ).toBe(false);
    // Real voice >= 2s passes even if SpeechRecognition failed (0 words)
    expect(
      isSilentOrTroll({ inputMode: 'voice', hasRealVoice: true, speakingDurationSeconds: 3.5, wordCount: 0 })
    ).toBe(false);

    const decision = selectCutOffClip(
      makeTurn({ inputMode: 'voice', hasRealVoice: false, speakingDurationSeconds: 0.5, transcript: 'blah', wordCount: 1 })
    );
    expect(decision.clipId).toBe('cut_silent');
    expect(decision.needsRetry).toBe(true);
  });

  it('flags silent/troll inputs in silent typing mode strictly when <4 words', () => {
    expect(
      isSilentOrTroll({ inputMode: 'silent', hasRealVoice: false, speakingDurationSeconds: 0, wordCount: 3 })
    ).toBe(true);
    expect(
      isSilentOrTroll({ inputMode: 'silent', hasRealVoice: false, speakingDurationSeconds: 0, wordCount: 4 })
    ).toBe(false);

    const decision = selectCutOffClip(
      makeTurn({ inputMode: 'silent', hasRealVoice: false, speakingDurationSeconds: 0, transcript: 'yes I will', wordCount: 3 })
    );
    expect(decision.clipId).toBe('cut_silent');
    expect(decision.needsRetry).toBe(true);
  });

  it('routes ramblers (>= 25s) to cut_ramble even if hesitation/danger words also exist', () => {
    const decision = selectCutOffClip(
      makeTurn({
        speakingDurationSeconds: 25,
        hesitationSeconds: 4.0,
        dangerWordsFound: ['stay', 'uncle'],
      })
    );
    expect(decision.clipId).toBe('cut_ramble');
    expect(decision.needsRetry).toBe(false);
  });

  it('routes hesitators (> 2.5s) to cut_hesitate', () => {
    const decision = selectCutOffClip(
      makeTurn({
        speakingDurationSeconds: 12,
        hesitationSeconds: 2.6,
        dangerWordsFound: [],
      })
    );
    expect(decision.clipId).toBe('cut_hesitate');
    expect(decision.needsRetry).toBe(false);
    expect(decision.reason).toContain('2.6s');
  });

  it('routes quiet/low-volume and brief answers to cut_quiet', () => {
    const quiet = selectCutOffClip(
      makeTurn({
        inputMode: 'voice',
        hesitationSeconds: 0.9,
        speakingDurationSeconds: 8,
        avgRms: 0.03,
        peakRms: 0.07,
      })
    );
    expect(quiet.clipId).toBe('cut_quiet');
    expect(quiet.needsRetry).toBe(false);
  });

  it('does not flag hesitation at exact 1.8s boundary without danger words', () => {
    const decision = selectCutOffClip(
      makeTurn({
        speakingDurationSeconds: 12,
        hesitationSeconds: 1.8,
        dangerWordsFound: [],
      })
    );
    expect(decision.clipId).toBe('cut_rehearsed');
    expect(decision.needsRetry).toBe(false);
  });

  it('routes each core danger word to cut_trigger', () => {
    for (const word of ['stay', 'work', 'boyfriend', 'girlfriend', 'better life', 'maybe', 'uncle']) {
      const analysis = analyzeTranscriptText(`I will visit my ${word} after graduation in May.`);
      expect(analysis.dangerWordsFound, `Expected danger word "${word}"`).toContain(word);

      const decision = selectCutOffClip(
        makeTurn({
          hesitationSeconds: 0.8,
          speakingDurationSeconds: 8,
          dangerWordsFound: analysis.dangerWordsFound,
          wordCount: analysis.wordCount,
          fillerCount: analysis.fillerCount,
        })
      );
      expect(decision.clipId).toBe('cut_trigger');
      expect(decision.needsRetry).toBe(false);
    }
  });

  it('routes smooth, fast, danger-free speakers to cut_rehearsed', () => {
    const decision = selectCutOffClip(
      makeTurn({
        hesitationSeconds: 0.6,
        speakingDurationSeconds: 9.5,
        dangerWordsFound: [],
      })
    );
    expect(decision.clipId).toBe('cut_rehearsed');
    expect(decision.needsRetry).toBe(false);
  });
});

describe('analyzeTranscriptText', () => {
  it('returns zeros for empty or whitespace-only text', () => {
    expect(analyzeTranscriptText('')).toEqual({
      wordCount: 0,
      fillerCount: 0,
      fillersFound: [],
      dangerWordsFound: [],
    });
    expect(analyzeTranscriptText('   \n\t  ')).toEqual({
      wordCount: 0,
      fillerCount: 0,
      fillersFound: [],
      dangerWordsFound: [],
    });
  });

  it('counts words, fillers, and multi-word danger phrases accurately with word boundaries', () => {
    const text = 'Um, uh, I basically want to visit my uncle and maybe find a better life, you know, not work.';
    const result = analyzeTranscriptText(text);

    expect(result.wordCount).toBe(19);
    expect(result.fillerCount).toBe(4); // um, uh, basically, you know
    expect(result.fillersFound).toEqual(expect.arrayContaining(['um', 'uh', 'basically', 'you know']));
    expect(result.dangerWordsFound).toEqual(expect.arrayContaining(['uncle', 'maybe', 'better life', 'work']));
    expect(DANGER_WORDS).toContain('green card');
    expect(FILLER_WORDS).toContain('actually');

    // Word boundary check: "network" should not trigger "work", "saturday" should not trigger "stay"
    const clean = analyzeTranscriptText('I manage a network operations center and return on Saturday morning.');
    expect(clean.dangerWordsFound).toEqual([]);
  });
});

describe('diagnoseFreezeTurn (honest 8-priority voice/text diagnosis)', () => {
  it('1. flags low RMS volume first in voice mode instead of scripted/rehearsed', () => {
    const d = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'voice',
        hesitationSeconds: 0.9,
        avgRms: 0.032,
        peakRms: 0.075,
        midPauseCount: 3,
        fillersFound: ['um'],
        dangerWordsFound: ['work'],
      }),
      makeTurn({ turnNumber: 3, inputMode: 'voice', avgRms: 0.11, peakRms: 0.25 })
    );
    expect(d.statLabel).toBe('Low volume');
    expect(d.message).toContain('quiet and flat');
  });

  it('2. flags initial pause >= 2.0s before mid-pauses or fillers', () => {
    const d = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'voice',
        hesitationSeconds: 2.8,
        avgRms: 0.1,
        peakRms: 0.25,
        midPauseCount: 2,
        fillersFound: ['uh'],
      }),
      undefined
    );
    expect(d.statLabel).toBe('Paused 2.8s');
    expect(d.message).toContain('froze for 2.8s');
  });

  it('3. flags >= 2 mid-answer silence gaps in voice mode', () => {
    const d = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'voice',
        hesitationSeconds: 0.8,
        avgRms: 0.1,
        peakRms: 0.25,
        midPauseCount: 2,
        fillersFound: ['um'],
      }),
      undefined
    );
    expect(d.statLabel).toBe('2 pauses');
    expect(d.message).toContain('lost rhythm');
  });

  it('4. flags filler words (um, uh, like, maybe, erm)', () => {
    const d = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'silent',
        hesitationSeconds: 0.7,
        transcript: 'I think um my uncle is paying.',
        fillersFound: ['um'],
        wordCount: 7,
      }),
      undefined
    );
    expect(d.statLabel).toBe('"um"');
    expect(d.message).toContain('"um"');
  });

  it('5. flags too brief answers (< 3.5s voice or < 5 typed words)', () => {
    const d = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'voice',
        hesitationSeconds: 0.7,
        speakingDurationSeconds: 2.8,
        avgRms: 0.1,
        peakRms: 0.25,
        fillersFound: [],
        dangerWordsFound: [],
      }),
      undefined
    );
    expect(d.statLabel).toBe('Too brief');
  });

  it('6. flags rambling answers (> 22s voice or > 55 typed words)', () => {
    const d = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'voice',
        hesitationSeconds: 0.7,
        speakingDurationSeconds: 24,
        avgRms: 0.1,
        peakRms: 0.25,
        fillersFound: [],
        dangerWordsFound: [],
      }),
      undefined
    );
    expect(d.statLabel).toBe('Too long');
  });

  it('7. flags trigger phrase on Q3 with plain 214(b) wording', () => {
    const d = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'silent',
        hesitationSeconds: 0.8,
        wordCount: 14,
        fillersFound: [],
        dangerWordsFound: [],
      }),
      makeTurn({
        turnNumber: 3,
        inputMode: 'silent',
        hesitationSeconds: 0.9,
        wordCount: 16,
        fillersFound: [],
        dangerWordsFound: ['work'],
      })
    );
    expect(d.turnNumber).toBe(3);
    expect(d.statLabel).toBe('"work"');
    expect(d.message).toContain('Mentioning "work"');
  });

  it('8. only calls out memorized/instant when fast (< 1.4s), steady, and clean', () => {
    const fast = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'voice',
        hesitationSeconds: 1.1,
        speakingDurationSeconds: 9,
        avgRms: 0.11,
        peakRms: 0.28,
        midPauseCount: 0,
        fillersFound: [],
        dangerWordsFound: [],
      }),
      undefined
    );
    expect(fast.message).toContain('memorized');

    const steady = diagnoseFreezeTurn(
      makeTurn({
        turnNumber: 2,
        inputMode: 'voice',
        hesitationSeconds: 1.6,
        speakingDurationSeconds: 9,
        avgRms: 0.11,
        peakRms: 0.28,
        midPauseCount: 0,
        fillersFound: [],
        dangerWordsFound: [],
      }),
      undefined
    );
    expect(steady.message).not.toContain('memorized');
  });
});
