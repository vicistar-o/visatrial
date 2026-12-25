// Shared VisaTrial funnel stages, ranking & plain-English labels
// Single source of truth for telemetry ingestion AND /admin analytics.

export type FunnelStageKey =
  | 'landing'
  | 'intake'
  | 'review'
  | 'interview'
  | 'verdict'
  | 'checkout'
  | 'contact'
  | 'paid';

export interface FunnelStepDef {
  key: FunnelStageKey;
  label: string;
  shortLabel: string;
  rank: number;
}

export const FUNNEL_STEPS: ReadonlyArray<FunnelStepDef> = [
  { key: 'landing', label: 'Visited Landing', shortLabel: 'Landing', rank: 1 },
  { key: 'intake', label: 'Started Profile', shortLabel: 'Started', rank: 2 },
  { key: 'review', label: 'Finished Profile', shortLabel: 'Profiled', rank: 3 },
  { key: 'interview', label: 'Entered Window #4', shortLabel: 'Window #4', rank: 4 },
  { key: 'verdict', label: 'Saw Officer Flag', shortLabel: 'Flagged', rank: 5 },
  { key: 'checkout', label: 'Opened Checkout', shortLabel: 'Checkout', rank: 6 },
  { key: 'contact', label: 'Left Email / Lead', shortLabel: 'Contact', rank: 7 },
  { key: 'paid', label: 'Paid', shortLabel: 'Paid', rank: 8 },
];

const STAGE_RANK_MAP = new Map<string, number>(FUNNEL_STEPS.map((s) => [s.key, s.rank]));

export function getStageRank(stage: string | null | undefined): number {
  if (!stage) return 0;
  return STAGE_RANK_MAP.get(stage) ?? 0;
}

export function inferStageFromEvent(
  eventName: string,
  screen?: string | null,
): { stage: FunnelStageKey; rank: number } | null {
  switch (eventName) {
    case 'payment_verified':
    case 'completed_paid_interview':
    case 'entered_paid_q4':
      return { stage: 'paid', rank: 8 };
    case 'saved_lead':
    case 'submitted_checkout_email':
    case 'payment_init':
      return { stage: 'contact', rank: 7 };
    case 'opened_checkout':
    case 'closed_checkout':
    case 'closed_checkout_via_back':
    case 'checkout_error':
      return { stage: 'checkout', rank: 6 };
    case 'reached_verdict':
    case 'heard_voice_replay':
      return { stage: 'verdict', rank: 5 };
    case 'entered_interview':
    case 'free_turn_completed':
    case 'mic_blocked':
    case 'switched_input_mode':
      return { stage: 'interview', rank: 4 };
    case 'intake_completed':
    case 'viewed_review':
      return { stage: 'review', rank: 3 };
    case 'started_intake':
    case 'intake_step_completed':
      return { stage: 'intake', rank: 2 };
    case 'viewed_landing':
      return { stage: 'landing', rank: 1 };
    default:
      break;
  }

  switch (screen) {
    case 'window_paid':
    case 'corrections':
    case 'reality_check':
      return { stage: 'paid', rank: 8 };
    case 'checkout':
      return { stage: 'checkout', rank: 6 };
    case 'verdict':
      return { stage: 'verdict', rank: 5 };
    case 'window_free':
    case 'in_app_gate':
      return { stage: 'interview', rank: 4 };
    case 'dread':
      return { stage: 'review', rank: 3 };
    case 'intake':
      return { stage: 'intake', rank: 2 };
    case 'landing':
      return { stage: 'landing', rank: 1 };
    default:
      return null;
  }
}

export function getPlainStatusForStage(
  stage: string,
  hasPaid: boolean,
  hasPendingPayment: boolean,
  hasCompletedPaid: boolean,
  hasLeadEmail: boolean,
): { label: string; tone: 'emerald' | 'amber' | 'red' | 'zinc' } {
  if (hasCompletedPaid) return { label: 'Completed Trial', tone: 'emerald' };
  if (hasPaid) return { label: 'Paid', tone: 'emerald' };
  if (hasPendingPayment) return { label: 'Payment Pending', tone: 'amber' };
  switch (stage) {
    case 'contact':
      return { label: 'Left Email', tone: 'amber' };
    case 'checkout':
      return { label: 'Left at Checkout', tone: 'amber' };
    case 'verdict':
      return { label: 'Saw Officer Flag', tone: 'red' };
    case 'interview':
      return { label: 'Mid-Interview', tone: 'zinc' };
    case 'review':
      return { label: 'Profile Ready', tone: 'zinc' };
    case 'intake':
      return { label: 'Started Profile', tone: 'zinc' };
    default:
      return hasLeadEmail
        ? { label: 'Left Email', tone: 'amber' }
        : { label: 'Just Landed', tone: 'zinc' };
  }
}
