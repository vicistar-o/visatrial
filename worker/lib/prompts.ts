export type VisaType = 'f1' | 'b1b2' | 'j1';
export type SponsorType = 'myself' | 'parents' | 'relative' | 'org';
export type MaritalStatus = 'single_under_30' | 'single_30_plus' | 'married_kids';
export type WorkStatus = 'unemployed_student' | 'employed_under_2y' | 'established_2y_plus';
export type TravelHistory = 'never' | 'regional' | 'western';
export type AppointmentWindow = 'within_7_days' | 'this_month' | '1_to_3_months' | 'just_planning';
export type MoneyStakes = '185' | '535' | '1000_plus';
export type BiggestWorry = 'freezing' | 'rehearsed' | 'sponsor' | 'return_ties';
export type OfficerMode = 'standard' | 'strict' | 'hostile_trap';
export type InputMode = 'voice' | 'silent';

export interface IntakePayload {
  visaType: VisaType;
  priorRefusal: boolean;
  sponsor: SponsorType;
  maritalStatus: MaritalStatus;
  workStatus: WorkStatus;
  travelHistory: TravelHistory;
  appointmentWindow: AppointmentWindow;
  moneyStakes: MoneyStakes;
  biggestWorry: BiggestWorry;
  country?: string;
}

export interface TurnRecord {
  turnNumber: number;
  role: 'officer' | 'applicant';
  text: string;
  hesitationSeconds?: number;
  durationSeconds?: number;
  internalRiskNote?: string;
  timestamp: string;
}

export interface CorrectionItem {
  turn_number: number;
  question: string;
  what_you_said: string;
  what_officer_heard: string;
  what_gets_approved: string;
}

export interface VerdictReport {
  verdict_status: 'REFUSED_214B' | 'BORDERLINE_HIGH_RISK' | 'APPROVED_READY';
  readiness_score: number;
  fatal_moment_turn: number;
  fatal_moment_summary: string;
  corrections: CorrectionItem[];
  cheat_sheet_points: string[];
}

export type RuntimeEnv = Omit<Env, 'PAYMENT_MODE' | 'DEEPGRAM_API_KEY'> & {
  PAYMENT_MODE: string;
  PAYMENT_PROVIDER?: string;
  PAYSTACK_ACCOUNT_COUNTRY?: string;
  PAYSTACK_SUPPORTED_CURRENCIES?: string;
  DEEPGRAM_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  KORAPAY_SECRET_KEY?: string;
  PAYSTACK_SECRET_KEY?: string;
  PAYSTACK_WEBHOOK_SECRET?: string;
  PAYSTACK_PUBLIC_KEY?: string;
  POLAR_ACCESS_TOKEN?: string;
  RESEND_API_KEY?: string;
  ADMIN_PASSWORD?: string;
};

const VISA_LABELS: Record<VisaType, string> = {
  f1: 'F-1 Student',
  b1b2: 'B1/B2 Visitor / Business',
  j1: 'J-1 Exchange Visitor',
};

const SPONSOR_LABELS: Record<SponsorType, string> = {
  myself: 'Self-funded',
  parents: 'Parents',
  relative: 'Relative or friend',
  org: 'Organization / scholarship / employer',
};

const MARITAL_LABELS: Record<MaritalStatus, string> = {
  single_under_30: 'Single, under 30',
  single_30_plus: 'Single, 30 or older',
  married_kids: 'Married / has children',
};

const WORK_LABELS: Record<WorkStatus, string> = {
  unemployed_student: 'Student / currently unemployed',
  employed_under_2y: 'Employed under 2 years',
  established_2y_plus: 'Established job or business (2+ years)',
};

const TRAVEL_LABELS: Record<TravelHistory, string> = {
  never: 'No prior international travel',
  regional: 'Regional travel only',
  western: 'Prior UK / EU / Canada / US travel',
};

export function formatIntakeSummary(intake: IntakePayload): string {
  return [
    `Visa category: ${VISA_LABELS[intake.visaType] ?? intake.visaType}`,
    `Prior US visa refusal: ${intake.priorRefusal ? 'YES' : 'NO'}`,
    `Funding sponsor: ${SPONSOR_LABELS[intake.sponsor] ?? intake.sponsor}`,
    `Family status: ${MARITAL_LABELS[intake.maritalStatus] ?? intake.maritalStatus}`,
    `Work status: ${WORK_LABELS[intake.workStatus] ?? intake.workStatus}`,
    `International travel history: ${TRAVEL_LABELS[intake.travelHistory] ?? intake.travelHistory}`,
    `Applicant biggest worry: ${intake.biggestWorry}`,
    intake.country ? `Applicant country: ${intake.country}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

function getOfficerPersonaBlock(officerMode: OfficerMode): string {
  if (officerMode === 'strict') {
    return [
      'MODE: STRICT & IMPATIENT.',
      'You are short on patience with 60 applicants waiting behind the applicant.',
      'Cut off vague or generic answers immediately. Demand hard numbers, exact dates, monthly/annual salary, sponsor occupation, or concrete return obligations.',
    ].join(' ');
  }

  if (officerMode === 'hostile_trap') {
    return [
      'MODE: HOSTILE 214(b) TRAP.',
      'Assume immigrant intent until proven otherwise. Actively hunt for contradictions between the applicant profile and their spoken words.',
      'Lay sharp trap questions about overstaying, working illegally, weak ties, or why someone else is paying large sums for this trip.',
    ].join(' ');
  }

  return [
    'MODE: STANDARD CONSULAR OFFICER.',
    'Neutral, brisk, skeptical, professional. Zero warmth, zero small talk. You adjudicate strictly under INA Section 214(b).',
  ].join(' ');
}

export function buildTurnSystemPrompt(
  intake: IntakePayload,
  officerMode: OfficerMode,
  turnNumber: number,
  isQ4Resume: boolean
): string {
  const persona = getOfficerPersonaBlock(officerMode);
  const intakeBlock = formatIntakeSummary(intake);

  const q4Instruction = isQ4Resume
    ? [
        'CRITICAL Q4 CONTINUITY DIRECTIVE:',
        'This is Turn 4 immediately after the applicant paused and resumed their interview.',
        'Quote or explicitly reference one concrete phrase, claim, sponsor detail, or number from the applicant\'s Q3 answer in your response so they know you actually heard them.',
        'Attack the weakest part of that exact Q3 claim under Section 214(b).',
      ].join(' ')
    : '';

  const endRule =
    turnNumber >= 6
      ? 'This is Question 6 of 6 — the final question the applicant will answer. Ask one final, sharp closing question (do NOT say goodbye yet) and keep "end_interview": false.'
      : 'Keep "end_interview": false. You must ask a follow-up question; do not end the interview early.';

  return [
    'You are an experienced US Consular Officer adjudicating a non-immigrant visa interview behind Window #4 under INA Section 214(b).',
    persona,
    '',
    'APPLICANT DOSSIER:',
    intakeBlock,
    '',
    `CURRENT QUESTION NUMBER: ${turnNumber} of 6`,
    q4Instruction,
    '',
    'STRICT BEHAVIOR RULES:',
    '- NEVER sound polite like a chatbot. Never say "Thank you for sharing", "That is great", "I understand", or "Good luck".',
    '- NEVER give coaching, tips, or feedback during the interview.',
    '- Ask EXACTLY ONE sharp follow-up question targeting their weakest claim, hesitation, or contradiction from their last answer.',
    '- Maximum 2 short sentences and strictly under 45 words.',
    '- Never invent contradictory facts about the applicant profile (e.g., do NOT call a married applicant unmarried, do NOT claim prior travel exists when history is none).',
    '- Do NOT use emojis or exclamation marks.',
    `- ${endRule}`,
    '',
    'OUTPUT FORMAT (strict JSON only, no markdown fences, no extra prose):',
    '{"officer_reply":"string","internal_risk_note":"short 5-15 word consular risk log","end_interview":false}',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function buildVerdictSystemPrompt(
  intake: IntakePayload,
  officerMode: OfficerMode,
  turns: TurnRecord[]
): string {
  const intakeBlock = formatIntakeSummary(intake);
  const transcriptLines = turns
    .map((t) => {
      const label = t.role === 'officer' ? `Q${t.turnNumber} OFFICER` : `Q${t.turnNumber} APPLICANT`;
      const timing =
        t.role === 'applicant' && (t.hesitationSeconds !== undefined || t.durationSeconds !== undefined)
          ? ` [pause=${(t.hesitationSeconds ?? 0).toFixed(1)}s, duration=${(t.durationSeconds ?? 0).toFixed(1)}s]`
          : '';
      return `${label}${timing}: ${t.text}`;
    })
    .join('\n');

  return [
    'You are a senior US Consular Supervisor writing a cold, confidential post-interview INA Section 214(b) adjudication debrief.',
    'Do NOT sugarcoat weak answers and do NOT unfairly fail genuinely strong, concise, specific answers.',
    '',
    'SCORING RUBRIC (0-100):',
    '- 75-92 ("APPROVED_READY"): Specific numbers/dates, clear sponsor funding logic, concrete compelling return ties, concise answers, zero immigrant-intent slips.',
    '- 55-74 ("BORDERLINE_HIGH_RISK"): Mostly plausible but vague sponsor details, minor hesitation, memorized phrasing, or incomplete return tie proof.',
    '- 20-54 ("REFUSED_214B"): Evading questions, contradictory claims, mentions of staying/working illegally/boyfriend/girlfriend/moving, excessive hesitation, rambling, or inability to defend ties/funding.',
    '- Calibrate strictly to the actual transcript and officer mode.',
    '',
    `OFFICER MODE: ${officerMode}`,
    'APPLICANT DOSSIER:',
    intakeBlock,
    '',
    'INTERVIEW TRANSCRIPT:',
    transcriptLines || '(No transcript recorded)',
    '',
    'WRITING STYLE RULES:',
    '- Cold, direct, authoritative debrief prose.',
    '- NO emojis, NO exclamation marks, NO cheerleading, NO fluff.',
    '- REQUIRED: Return 3 to 5 distinct correction objects in the "corrections" array (one per turn number, NO duplicates).',
    '- You MUST cover the applicant\'s follow-up answers (Q4, Q5, and Q6 when present) AND include the exact "fatal_moment_turn" in "corrections". Never return only 1 or 2 corrections.',
    '- Use exact turn numbers, exact officer questions, and exact applicant quotes from the transcript.',
    '- NEVER fabricate fake employers (e.g. Interswitch), fake salaries ($142,000), fake dates (e.g. "June 15, 2028"), fake property leases, or fake relatives\' jobs in "what_gets_approved". Base every rewrite strictly on the user\'s real answers and profile. Wherever specific real numbers, dates, job titles, or employers are needed to make an answer concrete, use clear bracketed placeholders the user can fill with their own truth (e.g. "[your uncle\'s exact profession]", "[exact annual income]", "[exact return date]", "[target role in your city]"). Keep rewrites crisp, natural, and speakable in under 15 seconds (under 35 words).',
    '- "cheat_sheet_points" must be 4 to 6 crisp, printable bullet reminders tailored to this applicant\'s risk flags and DS-160.',
    '',
    'OUTPUT FORMAT (strict JSON only, no markdown fences, no extra text):',
    '{"verdict_status":"REFUSED_214B","readiness_score":48,"fatal_moment_turn":4,"fatal_moment_summary":"string","corrections":[{"turn_number":3,"question":"string","what_you_said":"string","what_officer_heard":"string","what_gets_approved":"string"},{"turn_number":4,"question":"string","what_you_said":"string","what_officer_heard":"string","what_gets_approved":"string"},{"turn_number":5,"question":"string","what_you_said":"string","what_officer_heard":"string","what_gets_approved":"string"}],"cheat_sheet_points":["string"]}',
  ].join('\n');
}
