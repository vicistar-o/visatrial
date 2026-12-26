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

export type PlanType = 'step1_continue' | 'step2_full_training';

export type CurrencyCode = 'USD' | 'NGN';

export type ChannelMode = 'native' | 'all';

export type FreeAudioClipId =
  | 'q1_f1'
  | 'q1_b1b2'
  | 'q1_j1'
  | 'q2_refusal'
  | 'q2_relative'
  | 'q2_parents'
  | 'q2_self'
  | 'q2_org'
  | 'q3_f1_return'
  | 'q3_young_notravel'
  | 'q3_thin_work'
  | 'q3_strong'
  | 'cut_silent'
  | 'cut_ramble'
  | 'cut_hesitate'
  | 'cut_quiet'
  | 'cut_trigger'
  | 'cut_rehearsed';

export interface IntakeProfile {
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

export interface AudioClipSpec {
  id: FreeAudioClipId;
  src: string;
  text: string;
  shortLabel: string;
}

export interface FreeTurnResult {
  turnNumber: 1 | 2 | 3;
  clipId: FreeAudioClipId;
  questionText: string;
  transcript: string;
  hesitationSeconds: number;
  speakingDurationSeconds: number;
  hasRealVoice: boolean;
  fillerCount: number;
  fillersFound?: string[];
  dangerWordsFound: string[];
  wordCount: number;
  inputMode: InputMode;
  avgRms?: number;
  peakRms?: number;
  midPauseCount?: number;
}

export interface FreezeDiagnosis {
  turnNumber: 1 | 2 | 3;
  headerLabel: string;
  statLabel: string;
  isAlert: boolean;
  message: string;
}

export interface CutOffDecision {
  clipId: 'cut_silent' | 'cut_ramble' | 'cut_hesitate' | 'cut_quiet' | 'cut_trigger' | 'cut_rehearsed';
  text: string;
  needsRetry: boolean;
  reason: string;
}

export interface ContradictionFlag {
  code: string;
  flagTitle: string;
  flagDetail: string;
  severity: 'critical' | 'high' | 'elevated';
  dreadFlags: string[];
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
  is_strong?: boolean;
}

export interface VerdictReport {
  verdict_status: 'REFUSED_214B' | 'BORDERLINE_HIGH_RISK' | 'APPROVED_READY';
  readiness_score: number;
  fatal_moment_turn: number;
  fatal_moment_summary: string;
  corrections: CorrectionItem[];
  cheat_sheet_points: string[];
}

export interface GeoPricing {
  country: string;
  defaultCurrency: CurrencyCode;
  pricing: {
    step1: { usd: number; ngn: number };
    step2: { usd: number; ngn: number };
  };
  paymentMode: 'live' | 'sandbox';
  activeGateway?: 'paystack' | 'korapay' | 'sandbox';
  paystackPublicKey: string | null;
  paymentMethodLabel?: string;
  nativeChannelHint?: string;
  supportsAllMethodsToggle?: boolean;
  allMethodsToggleLabel?: string;
  usdDirectSupported?: boolean;
}

export interface PaymentInitResponse {
  reference: string;
  provider: 'korapay' | 'paystack' | 'sandbox';
  email: string;
  amount: number;
  amountMinor: number;
  currency: CurrencyCode;
  requestedCurrency?: CurrencyCode;
  currencyFallback?: boolean;
  plan: PlanType;
  sessionId: string;
  accessCode?: string | null;
  checkoutUrl?: string | null;
  channels?: string[] | null;
  channelMode?: ChannelMode;
  paystackPublicKey: string | null;
}

export interface PaymentVerifyResponse {
  verified: boolean;
  reference: string;
  plan: PlanType;
  sessionId: string;
  user: {
    id: string;
    email: string;
    credits_remaining: number;
    tier: string;
    referral_code: string;
  };
}

export interface InterviewTurnResponse {
  sessionId: string;
  turn: number;
  officerText: string;
  officerAudioBase64: string | null;
  endInterview: boolean;
  internalRiskNote?: string;
  verdict?: VerdictReport | null;
  transcript?: string;
  q3Transcript?: string;
  creditsRemaining?: number;
}

export interface SessionSummary {
  id: string;
  officer_mode: OfficerMode;
  input_mode: InputMode;
  stage: string;
  status: string;
  current_turn: number;
  readiness_score: number | null;
  risk_flag: string | null;
  verdict: VerdictReport | null;
  turns: TurnRecord[];
  intake: IntakeProfile;
  created_at: string;
  updated_at: string;
}

export interface DashboardData {
  user: {
    id: string;
    email: string;
    credits_remaining: number;
    tier: string;
    referral_code: string;
    created_at: string;
  };
  referralStats: {
    count: number;
    totalCommission: number;
    currency: string;
  };
  sessions: SessionSummary[];
}

export const MONEY_STAKES_LABEL: Record<MoneyStakes, string> = {
  '185': '$185',
  '535': '$535+',
  '1000_plus': '$1,000+',
};

export const APPOINTMENT_LABEL: Record<AppointmentWindow, string> = {
  within_7_days: 'Within 7 days',
  this_month: 'This month',
  '1_to_3_months': '1–3 months',
  just_planning: 'Just planning',
};

export const BIGGEST_WORRY_LABEL: Record<BiggestWorry, string> = {
  freezing: 'Freezing up on the spot',
  rehearsed: 'Sounding scripted or rehearsed',
  sponsor: 'Questions about who is paying',
  return_ties: 'Proving ties back home',
};

export const VISA_TYPE_LABEL: Record<VisaType, string> = {
  f1: 'F-1 Student',
  b1b2: 'B-1/B-2 Visitor',
  j1: 'J-1 Exchange',
};

export const OFFICER_MODE_LABEL: Record<OfficerMode, string> = {
  standard: 'Standard Officer',
  strict: 'Strict Officer',
  hostile_trap: 'Hostile 214(b) Trap',
};
