import type {
  AudioClipSpec,
  CutOffDecision,
  FreeAudioClipId,
  FreeTurnResult,
  FreezeDiagnosis,
  InputMode,
  IntakeProfile,
} from '../types/visatrial';

export const OFFICER_AUDIO_CLIPS: Record<FreeAudioClipId, AudioClipSpec> = {
  q1_f1: {
    id: 'q1_f1',
    src: '/audio/q1_f1.mp3',
    text: 'Next. Passport and I-20. Why are you going to the US, and why this specific school?',
    shortLabel: 'Opening • Purpose & School',
  },
  q1_b1b2: {
    id: 'q1_b1b2',
    src: '/audio/q1_b1b2.mp3',
    text: "Next. Passport. What's the exact purpose of your trip, and how long are you staying?",
    shortLabel: 'Opening • Trip Purpose',
  },
  q1_j1: {
    id: 'q1_j1',
    src: '/audio/q1_j1.mp3',
    text: 'Next. Passport. What exact program are you going for, and who is sponsoring it?',
    shortLabel: 'Opening • Exchange Program',
  },
  q2_refusal: {
    id: 'q2_refusal',
    src: '/audio/q2_refusal.mp3',
    text: 'Hold on. I see a prior refusal on your file. What has actually changed in your situation since last time?',
    shortLabel: 'File Flag • Prior Refusal',
  },
  q2_relative: {
    id: 'q2_relative',
    src: '/audio/q2_relative.mp3',
    text: 'Why is a relative or friend paying thousands of dollars for this instead of you paying yourself?',
    shortLabel: 'Funding • Third-Party Sponsor',
  },
  q2_parents: {
    id: 'q2_parents',
    src: '/audio/q2_parents.mp3',
    text: 'Your parents are paying for this. What exactly do they do, and how much do they make a year?',
    shortLabel: 'Funding • Parental Income',
  },
  q2_self: {
    id: 'q2_self',
    src: '/audio/q2_self.mp3',
    text: "You're paying yourself. What do you do, how much do you earn a month, and why spend that much on this?",
    shortLabel: 'Funding • Self-Funded',
  },
  q2_org: {
    id: 'q2_org',
    src: '/audio/q2_org.mp3',
    text: 'An organization is funding you. Why did they pick you, and what happens the exact day this program ends?',
    shortLabel: 'Funding • Organization',
  },
  q3_f1_return: {
    id: 'q3_f1_return',
    src: '/audio/q3_f1_return.mp3',
    text: 'Be straight with me. Why pay all this money for a degree you can get at home? What stops you from just staying after graduation?',
    shortLabel: '214(b) • Post-Graduation Intent',
  },
  q3_young_notravel: {
    id: 'q3_young_notravel',
    src: '/audio/q3_young_notravel.mp3',
    text: "You're young, unmarried, and you've never left your country before. Why should I believe you're actually coming back?",
    shortLabel: '214(b) • Travel & Home Ties',
  },
  q3_thin_work: {
    id: 'q3_thin_work',
    src: '/audio/q3_thin_work.mp3',
    text: 'Your job ties back home look thin. Give me one solid reason that forces you to return on time.',
    shortLabel: '214(b) • Employment Ties',
  },
  q3_strong: {
    id: 'q3_strong',
    src: '/audio/q3_strong.mp3',
    text: "Plenty of people with good jobs, families, and travel history still overstay. Give me one concrete reason, not a speech, why you can't stay past your return date.",
    shortLabel: '214(b) • Overstay Scrutiny',
  },
  cut_silent: {
    id: 'cut_silent',
    src: '/audio/cut_silent.mp3',
    text: "I didn't hear an answer. Freezing up at the window is an instant refusal. Speak clearly and try again.",
    shortLabel: 'No Response Detected',
  },
  cut_ramble: {
    id: 'cut_ramble',
    src: '/audio/cut_ramble.mp3',
    text: "Stop. That's way too long. Real interviews last two minutes, not ten. Your file is already flagged under 214(b). Before I decide your file, I have 3 follow-up questions.",
    shortLabel: 'Cutoff • Answer Too Long',
  },
  cut_hesitate: {
    id: 'cut_hesitate',
    src: '/audio/cut_hesitate.mp3',
    text: 'Hold on. You hesitated when I pressed you, and that raised a 214(b) red flag. Before I decide your file, I have 3 follow-up questions.',
    shortLabel: 'Cutoff • Hesitation Flag',
  },
  cut_quiet: {
    id: 'cut_quiet',
    src: '/audio/cut_quiet.mp3',
    text: 'Hold on. You sound unsure and quiet. Officers read low energy as nervousness. Before I decide your file, I have 3 follow-up questions.',
    shortLabel: 'Cutoff • Low Confidence / Brief',
  },
  cut_trigger: {
    id: 'cut_trigger',
    src: '/audio/cut_trigger.mp3',
    text: 'Hold on. Stop right there. What you just said raised a 214(b) red flag. Before I decide your file, I have 3 follow-up questions.',
    shortLabel: 'Cutoff • 214(b) Trigger Phrase',
  },
  cut_rehearsed: {
    id: 'cut_rehearsed',
    src: '/audio/cut_rehearsed.mp3',
    text: 'Stop right there. That sounds memorized, like a rehearsed script. Officers refuse rehearsed answers every day. Before I decide your file, I have 3 unscripted follow-up questions.',
    shortLabel: 'Cutoff • Rehearsed Signal',
  },
};

export const DANGER_WORDS: string[] = [
  'stay',
  'work',
  'boyfriend',
  'girlfriend',
  'better life',
  'maybe',
  'uncle',
  'figure out',
  'move there',
  'green card',
];

export const FILLER_WORDS: string[] = [
  'um',
  'uh',
  'like',
  'actually',
  'basically',
  'you know',
  'erm',
  'ah',
];

export interface RegionRefusalStat {
  code: string;
  label: string;
  rate: number;
  note: string;
}

export const REFUSAL_STATS_BY_REGION: Record<string, RegionRefusalStat> = {
  NG: {
    code: 'NG',
    label: 'Nigeria',
    rate: 57.0,
    note: 'Over half of non-immigrant visitor applications face 214(b) refusals.',
  },
  GH: {
    code: 'GH',
    label: 'Ghana',
    rate: 64.0,
    note: 'Consular officers heavily scrutinize first-time travel and sponsor ties.',
  },
  KE: {
    code: 'KE',
    label: 'Kenya',
    rate: 68.0,
    note: 'High 214(b) refusal pressure for applicants without established employment ties.',
  },
  IN: {
    code: 'IN',
    label: 'India',
    rate: 61.0,
    note: 'F-1 and B-1/B-2 officers probe for scripted answers and weak funding clarity.',
  },
  GLOBAL_F1: {
    code: 'GLOBAL_F1',
    label: 'Global F-1',
    rate: 35.0,
    note: 'More than 1 in 3 student visa applicants worldwide are refused at the window.',
  },
  AFRICA_F1: {
    code: 'AFRICA_F1',
    label: 'Africa F-1',
    rate: 64.0,
    note: 'Nearly 2 in 3 African student visa applicants are denied under Section 214(b).',
  },
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countPhraseMatches(normalizedText: string, phrase: string): number {
  const escaped = escapeRegex(phrase.toLowerCase()).replace(/\s+/g, '\\s+');
  const pattern = new RegExp(`\\b${escaped}\\b`, 'g');
  const matches = normalizedText.match(pattern);
  return matches ? matches.length : 0;
}

export function analyzeTranscriptText(text: string): {
  wordCount: number;
  fillerCount: number;
  fillersFound: string[];
  dangerWordsFound: string[];
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return { wordCount: 0, fillerCount: 0, fillersFound: [], dangerWordsFound: [] };
  }

  const normalized = trimmed.toLowerCase();
  const words = trimmed.split(/\s+/).filter((token) => /[a-z0-9]/i.test(token));
  const wordCount = words.length;

  let fillerCount = 0;
  const fillersFound: string[] = [];
  for (const filler of FILLER_WORDS) {
    const hits = countPhraseMatches(normalized, filler);
    if (hits > 0) {
      fillerCount += hits;
      fillersFound.push(filler);
    }
  }

  const dangerWordsFound: string[] = [];
  for (const phrase of DANGER_WORDS) {
    if (countPhraseMatches(normalized, phrase) > 0) {
      dangerWordsFound.push(phrase);
    }
  }

  return { wordCount, fillerCount, fillersFound, dangerWordsFound };
}

export function isSilentOrTroll(input: {
  inputMode: InputMode;
  hasRealVoice: boolean;
  speakingDurationSeconds: number;
  wordCount: number;
}): boolean {
  if (input.inputMode === 'silent') {
    return input.wordCount < 4;
  }
  return (!input.hasRealVoice || input.speakingDurationSeconds < 2) && input.wordCount < 4;
}

export function selectQ1Clip(intake: IntakeProfile): AudioClipSpec {
  if (intake.visaType === 'f1') {
    return OFFICER_AUDIO_CLIPS.q1_f1;
  }
  if (intake.visaType === 'b1b2') {
    return OFFICER_AUDIO_CLIPS.q1_b1b2;
  }
  return OFFICER_AUDIO_CLIPS.q1_j1;
}

export function selectQ2Clip(intake: IntakeProfile): AudioClipSpec {
  if (intake.priorRefusal === true) {
    return OFFICER_AUDIO_CLIPS.q2_refusal;
  }
  if (intake.sponsor === 'relative') {
    return OFFICER_AUDIO_CLIPS.q2_relative;
  }
  if (intake.sponsor === 'parents') {
    return OFFICER_AUDIO_CLIPS.q2_parents;
  }
  if (intake.sponsor === 'myself') {
    return OFFICER_AUDIO_CLIPS.q2_self;
  }
  return OFFICER_AUDIO_CLIPS.q2_org;
}

export function selectQ3Clip(intake: IntakeProfile): AudioClipSpec {
  if (
    intake.visaType === 'f1' &&
    (intake.maritalStatus === 'single_under_30' || intake.workStatus === 'unemployed_student')
  ) {
    return OFFICER_AUDIO_CLIPS.q3_f1_return;
  }
  if (intake.maritalStatus === 'single_under_30' && intake.travelHistory === 'never') {
    return OFFICER_AUDIO_CLIPS.q3_young_notravel;
  }
  if (intake.workStatus === 'unemployed_student' || intake.workStatus === 'employed_under_2y') {
    return OFFICER_AUDIO_CLIPS.q3_thin_work;
  }
  return OFFICER_AUDIO_CLIPS.q3_strong;
}

export function selectCutOffClip(turn: FreeTurnResult, q2Turn?: FreeTurnResult): CutOffDecision {
  if (
    isSilentOrTroll({
      inputMode: turn.inputMode,
      hasRealVoice: turn.hasRealVoice,
      speakingDurationSeconds: turn.speakingDurationSeconds,
      wordCount: turn.wordCount,
    })
  ) {
    const clip = OFFICER_AUDIO_CLIPS.cut_silent;
    return {
      clipId: 'cut_silent',
      text: clip.text,
      needsRetry: true,
      reason: 'Insufficient response detected. Freezing or answering under 4 words triggers an immediate refusal.',
    };
  }

  if (turn.speakingDurationSeconds >= 25) {
    const clip = OFFICER_AUDIO_CLIPS.cut_ramble;
    return {
      clipId: 'cut_ramble',
      text: clip.text,
      needsRetry: false,
      reason: 'Answer ran past 25 seconds. Officers cut off long explanations at the window.',
    };
  }

  // Keep spoken cut-off clip strictly aligned with Freeze Card Box 1 diagnosis
  const diag = diagnoseFreezeTurn(q2Turn, turn);
  if (diag.statLabel === 'Low volume' || diag.statLabel === 'Too brief') {
    const clip = OFFICER_AUDIO_CLIPS.cut_quiet;
    return { clipId: 'cut_quiet', text: clip.text, needsRetry: false, reason: diag.message };
  }
  if (diag.statLabel.startsWith('Paused ') || diag.statLabel.endsWith('pauses')) {
    const clip = OFFICER_AUDIO_CLIPS.cut_hesitate;
    return { clipId: 'cut_hesitate', text: clip.text, needsRetry: false, reason: diag.message };
  }
  if (diag.statLabel === 'Too long') {
    const clip = OFFICER_AUDIO_CLIPS.cut_ramble;
    return { clipId: 'cut_ramble', text: clip.text, needsRetry: false, reason: diag.message };
  }
  if (diag.statLabel.startsWith('"')) {
    const clip = OFFICER_AUDIO_CLIPS.cut_trigger;
    return { clipId: 'cut_trigger', text: clip.text, needsRetry: false, reason: diag.message };
  }

  const clip = OFFICER_AUDIO_CLIPS.cut_rehearsed;
  return {
    clipId: 'cut_rehearsed',
    text: clip.text,
    needsRetry: false,
    reason: diag.message,
  };
}

function getHeaderLabel(turn: FreeTurnResult): string {
  return turn.inputMode === 'voice'
    ? `Q${turn.turnNumber} · Your voice`
    : `Q${turn.turnNumber} · Your answer`;
}

function getFirstFiller(turn: FreeTurnResult): string | null {
  if (turn.fillersFound && turn.fillersFound.length > 0) {
    return turn.fillersFound[0];
  }
  const analyzed = analyzeTranscriptText(turn.transcript);
  if (analyzed.fillersFound.length > 0) {
    return analyzed.fillersFound[0];
  }
  if (turn.dangerWordsFound.includes('maybe')) {
    return 'maybe';
  }
  return null;
}

function isLowVolumeTurn(turn: FreeTurnResult): boolean {
  return (
    turn.inputMode === 'voice' &&
    typeof turn.avgRms === 'number' &&
    turn.avgRms > 0 &&
    turn.avgRms < 0.055 &&
    (turn.peakRms ?? 0) < 0.12
  );
}

/**
 * Honest, deterministic diagnosis shown once inside the Freeze Paywall proof box.
 * Strictly follows acoustic + transcript priority order so mumblers, quiet talkers,
 * pausers, filler users, and brief/long talkers are NEVER falsely accused of being "scripted".
 */
export function diagnoseFreezeTurn(
  q2Turn: FreeTurnResult | undefined,
  q3Turn: FreeTurnResult | undefined,
): FreezeDiagnosis {
  const candidates = [q2Turn, q3Turn].filter((t): t is FreeTurnResult => Boolean(t));
  if (candidates.length === 0) {
    return {
      turnNumber: 2,
      headerLabel: 'Q2 · Your answer',
      statLabel: 'Flagged',
      isAlert: true,
      message: 'Your answers left room for doubt. Officers press harder when ties or funding sound unclear.',
    };
  }

  // 1. Low RMS volume / quiet energy (Voice Mode)
  const quietTurn = candidates.find(isLowVolumeTurn);
  if (quietTurn) {
    return {
      turnNumber: quietTurn.turnNumber,
      headerLabel: getHeaderLabel(quietTurn),
      statLabel: 'Low volume',
      isAlert: true,
      message: 'Your voice came through quiet and flat. Officers read low energy as nervousness.',
    };
  }

  // 2. Initial pause >= 2.0s
  const slowTurn = candidates.find((t) => t.hesitationSeconds >= 2.0);
  if (slowTurn) {
    const secs = slowTurn.hesitationSeconds.toFixed(1);
    return {
      turnNumber: slowTurn.turnNumber,
      headerLabel: getHeaderLabel(slowTurn),
      statLabel: `Paused ${secs}s`,
      isAlert: true,
      message: `You froze for ${secs}s before starting. Silence makes officers doubt your story.`,
    };
  }

  // 3. Mid-answer silence gaps (>= 2 gaps >= 0.9s, Voice Mode)
  const gapTurn = candidates.find((t) => t.inputMode === 'voice' && (t.midPauseCount ?? 0) >= 2);
  if (gapTurn) {
    const count = gapTurn.midPauseCount ?? 2;
    return {
      turnNumber: gapTurn.turnNumber,
      headerLabel: getHeaderLabel(gapTurn),
      statLabel: `${count} pauses`,
      isAlert: true,
      message: 'You lost rhythm and paused mid-answer. Hesitation invites harder follow-ups.',
    };
  }

  // 4. Filler words detected (um, uh, like, maybe, erm, ...)
  for (const turn of candidates) {
    const filler = getFirstFiller(turn);
    if (filler) {
      return {
        turnNumber: turn.turnNumber,
        headerLabel: getHeaderLabel(turn),
        statLabel: `"${filler}"`,
        isAlert: true,
        message: `Saying "${filler}" crept in. Under pressure, it sounds unsure.`,
      };
    }
  }

  // 5. Answer too short (< 3.5s audio or < 5 typed words)
  const shortTurn = candidates.find((t) =>
    t.inputMode === 'voice' ? t.speakingDurationSeconds < 3.5 : t.wordCount < 5,
  );
  if (shortTurn) {
    return {
      turnNumber: shortTurn.turnNumber,
      headerLabel: getHeaderLabel(shortTurn),
      statLabel: 'Too brief',
      isAlert: true,
      message: 'Too brief. Quick, vague answers invite a fast refusal.',
    };
  }

  // 6. Answer too long (> 22s audio or > 55 words)
  const longTurn = candidates.find((t) =>
    t.inputMode === 'voice' ? t.speakingDurationSeconds > 22 : t.wordCount > 55,
  );
  if (longTurn) {
    return {
      turnNumber: longTurn.turnNumber,
      headerLabel: getHeaderLabel(longTurn),
      statLabel: 'Too long',
      isAlert: true,
      message: 'You talked too long. Officers cut off rambling answers and tighten scrutiny.',
    };
  }

  // 7. Trigger phrase detected (prefer Q3 over Q2 because Q3 is the return-tie trap)
  const triggerCandidates = [q3Turn, q2Turn].filter((t): t is FreeTurnResult => Boolean(t));
  for (const turn of triggerCandidates) {
    const word = turn.dangerWordsFound.find((w) => w !== 'maybe');
    if (word) {
      return {
        turnNumber: turn.turnNumber,
        headerLabel: getHeaderLabel(turn),
        statLabel: `"${word}"`,
        isAlert: true,
        message: `Mentioning "${word}" raises immediate 214(b) immigrant-intent suspicion.`,
      };
    }
  }

  // 8. Only if fast (< 1.4s), steady volume, normal length, and zero fillers/triggers
  const primary = q2Turn ?? q3Turn ?? candidates[0];
  const delay = primary.hesitationSeconds.toFixed(1);
  if (primary.hesitationSeconds < 1.4) {
    return {
      turnNumber: primary.turnNumber,
      headerLabel: getHeaderLabel(primary),
      statLabel: `${delay}s start`,
      isAlert: false,
      message: 'You jumped in fast with zero pause. Officers often read instant answers as memorized.',
    };
  }

  return {
    turnNumber: primary.turnNumber,
    headerLabel: getHeaderLabel(primary),
    statLabel: `${delay}s start`,
    isAlert: false,
    message: 'Your delivery was steady, so officers pivot to harder follow-ups to test your story.',
  };
}
