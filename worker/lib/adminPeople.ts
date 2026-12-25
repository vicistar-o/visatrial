import { FUNNEL_STEPS, getPlainStatusForStage, getStageRank } from './funnel';

export type AdminTag = 'none' | 'vip' | 'follow_up' | 'contacted' | 'flagged' | 'closed';

export const ALLOWED_TAGS = new Set<AdminTag>([
  'none',
  'vip',
  'follow_up',
  'contacted',
  'flagged',
  'closed',
]);

export interface TelemetryEventRow {
  event_id: string;
  visitor_id: string;
  session_id: string | null;
  anonymous_session_id: string | null;
  event_name: string;
  screen: string | null;
  client_seq: number;
  client_ts: number;
  meta_json: string | null;
  country: string | null;
  device_summary: string | null;
  referrer_source: string | null;
  created_at: string;
}

export interface VisitorProfileRow {
  visitor_id: string;
  anonymous_session_id: string | null;
  email: string | null;
  tag: string;
  admin_note: string | null;
  country: string | null;
  device_summary: string | null;
  referrer_source: string | null;
  event_count: number;
  last_event_name: string | null;
  last_event_at: string | null;
  furthest_stage: string;
  furthest_stage_rank: number;
  first_seen_at: string;
  updated_at: string;
}

export interface FunnelBarItem {
  key: string;
  label: string;
  shortLabel: string;
  count: number;
  pctOfLanding: number;
  dropFromPrev: number;
  dropPctFromPrev: number;
  isBiggestDrop: boolean;
}

export interface StoryMilestone {
  key: string;
  label: string;
  state: 'reached' | 'stopped' | 'unreached';
}

export interface StoryEventItem {
  eventId: string;
  title: string;
  detail: string | null;
  timeLabel: string;
  gapLabel: string | null;
  tone: 'emerald' | 'amber' | 'red' | 'zinc';
}

const NOISY_EVENTS = new Set([
  'scroll_depth',
  'tab_hidden',
  'page_exit',
  'page_hydrated',
  'viewed_review',
]);

function safeParseMeta(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function formatDurationLabel(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '< 1m';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

function formatClock(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function visaLabel(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (s === 'f1') return 'F-1 Student';
  if (s === 'b1b2') return 'B1/B2 Visitor';
  if (s === 'j1') return 'J-1 Exchange';
  return '';
}

function sponsorLabel(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (s === 'myself') return 'Self-funded';
  if (s === 'parents') return 'Parents';
  if (s === 'relative') return 'Relative / Friend';
  if (s === 'org') return 'Scholarship / Company';
  return '';
}

function appointmentLabel(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (s === 'within_7_days') return 'Within 7 days';
  if (s === 'this_month') return 'This month';
  if (s === '1_to_3_months') return '1–3 months';
  if (s === 'just_planning') return 'Just planning';
  return '';
}

function describeEventPlainly(ev: TelemetryEventRow): {
  title: string;
  detail: string | null;
  tone: 'emerald' | 'amber' | 'red' | 'zinc';
} {
  const meta = safeParseMeta(ev.meta_json);
  switch (ev.event_name) {
    case 'viewed_landing':
      return {
        title: 'Landed on VisaTrial',
        detail: ev.referrer_source ? `From ${ev.referrer_source}` : null,
        tone: 'zinc',
      };
    case 'started_intake':
      return { title: 'Started profile check', detail: null, tone: 'zinc' };
    case 'intake_step_completed': {
      const step = Number(meta.step ?? 0);
      const parts: string[] = [];
      const visa = visaLabel(meta.visaType);
      if (visa) parts.push(visa);
      if (typeof meta.priorRefusal === 'boolean') {
        parts.push(meta.priorRefusal ? 'Prior refusal: Yes' : 'First attempt');
      }
      const sp = sponsorLabel(meta.sponsor);
      if (sp) parts.push(`Sponsor: ${sp}`);
      const appt = appointmentLabel(meta.appointmentWindow);
      if (appt) parts.push(`Date: ${appt}`);
      return {
        title: step ? `Answered profile step ${step}` : 'Answered a profile step',
        detail: parts.length > 0 ? parts.join(' · ') : null,
        tone: 'zinc',
      };
    }
    case 'intake_completed': {
      const parts = [visaLabel(meta.visaType), sponsorLabel(meta.sponsor)].filter(Boolean);
      if (meta.priorRefusal === true) parts.push('Prior 214(b) refusal');
      return {
        title: 'Finished profile & opened risk file',
        detail: parts.length > 0 ? parts.join(' · ') : null,
        tone: 'zinc',
      };
    }
    case 'mic_blocked':
      return {
        title: 'Microphone blocked',
        detail:
          meta.isInApp && typeof meta.appName === 'string'
            ? `Inside ${meta.appName} browser`
            : 'Browser denied mic access',
        tone: 'amber',
      };
    case 'entered_interview':
      return {
        title: 'Stepped up to Window #4',
        detail: meta.inputMode === 'silent' ? 'Silent typing mode' : 'Voice mode',
        tone: 'zinc',
      };
    case 'free_turn_completed': {
      const turn = Number(meta.turn ?? 0);
      const words = Number(meta.wordCount ?? 0);
      const hes = Number(meta.hesitationSeconds ?? 0);
      const bits: string[] = [];
      if (words > 0) bits.push(`${words} words`);
      if (hes >= 2) bits.push(`paused ${hes.toFixed(1)}s`);
      bits.push(meta.inputMode === 'silent' ? 'typed' : 'spoken');
      return {
        title: turn ? `Answered Question ${turn}` : 'Answered an interview question',
        detail: bits.join(' · '),
        tone: hes >= 2 ? 'amber' : 'zinc',
      };
    }
    case 'reached_verdict':
      return {
        title: 'Officer flagged answer (214(b))',
        detail: typeof meta.reason === 'string' ? meta.reason.replaceAll('_', ' ') : null,
        tone: 'red',
      };
    case 'heard_voice_replay':
      return {
        title: 'Replayed own recorded answer',
        detail: meta.turn ? `Question ${String(meta.turn)}` : null,
        tone: 'zinc',
      };
    case 'opened_checkout':
      return {
        title: 'Opened checkout sheet',
        detail: typeof meta.currency === 'string' ? `Currency: ${meta.currency}` : null,
        tone: 'amber',
      };
    case 'closed_checkout':
    case 'closed_checkout_via_back':
      return {
        title:
          ev.event_name === 'closed_checkout_via_back'
            ? 'Backed out of payment overlay'
            : 'Closed checkout sheet',
        detail: null,
        tone: 'amber',
      };
    case 'submitted_checkout_email':
      return {
        title: 'Entered email at checkout',
        detail: typeof meta.email === 'string' ? meta.email : null,
        tone: 'amber',
      };
    case 'saved_lead':
      return {
        title: 'Saved risk file by email',
        detail: typeof meta.email === 'string' ? meta.email : null,
        tone: 'amber',
      };
    case 'payment_init':
      return {
        title: 'Started payment',
        detail: [
          typeof meta.plan === 'string' ? meta.plan.replaceAll('_', ' ') : '',
          typeof meta.provider === 'string' ? meta.provider : '',
          typeof meta.currency === 'string' ? meta.currency : '',
        ]
          .filter(Boolean)
          .join(' · ') || null,
        tone: 'amber',
      };
    case 'checkout_error': {
      const rawMsg = typeof meta.message === 'string' ? meta.message.trim() : '';
      const cleanMsg =
        rawMsg && !rawMsg.startsWith('{') && !rawMsg.startsWith('[')
          ? rawMsg.slice(0, 140)
          : rawMsg
            ? 'Payment service returned an unexpected response'
            : null;
      return {
        title: 'Checkout ran into an error',
        detail: cleanMsg,
        tone: 'red',
      };
    }
    case 'payment_verified':
      return {
        title: 'Payment confirmed',
        detail: [
          meta.plan === 'step2_full_training' ? 'Full Training (8 trials)' : 'Single Trial (Q4–Q6)',
          typeof meta.currency === 'string' ? meta.currency : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'emerald',
      };
    case 'entered_paid_q4':
      return {
        title: 'Resumed live Q4–Q6 follow-up',
        detail: meta.inputMode === 'silent' ? 'Silent mode' : 'Voice mode',
        tone: 'emerald',
      };
    case 'completed_paid_interview':
      return {
        title: 'Finished full interview & report',
        detail:
          typeof meta.score === 'number' ? `Readiness score: ${meta.score}/100` : null,
        tone: typeof meta.score === 'number' && meta.score >= 85 ? 'emerald' : 'red',
      };
    case 'viewed_reality_check':
      return {
        title: 'Viewed full-training upgrade pitch',
        detail: typeof meta.score === 'number' ? `Score: ${meta.score}/100` : null,
        tone: 'amber',
      };
    case 'step_back':
      return {
        title:
          meta.source === 'hardware'
            ? 'Pressed phone Back button'
            : 'Tapped Back button',
        detail:
          typeof meta.from === 'string' && typeof meta.to === 'string'
            ? `${meta.from.replaceAll('_', ' ')} → ${meta.to.replaceAll('_', ' ')}`
            : null,
        tone: 'zinc',
      };
    case 'session_expired_reset':
      return {
        title: 'Stale session reset automatically',
        detail: null,
        tone: 'zinc',
      };
    default:
      return {
        title: ev.event_name.replaceAll('_', ' '),
        detail: ev.screen ? `On ${ev.screen}` : null,
        tone: 'zinc',
      };
  }
}

export function buildStoryJourney(
  events: TelemetryEventRow[],
  furthestStage: string,
  personLabel: string,
  country: string | null,
  device: string | null,
  source: string | null,
  hasPaid: boolean,
  hasCompletedPaid: boolean,
): {
  milestones: StoryMilestone[];
  storyEvents: StoryEventItem[];
  storyHeadline: string;
  totalTimeLabel: string;
} {
  const ordered = [...events].sort((a, b) => a.client_ts - b.client_ts || a.client_seq - b.client_seq);
  const firstTs = ordered[0]?.client_ts ?? 0;
  const lastTs = ordered[ordered.length - 1]?.client_ts ?? 0;
  const totalTimeLabel = firstTs > 0 && lastTs >= firstTs ? formatDurationLabel(lastTs - firstTs) : '< 1m';

  const furthestRank = hasPaid ? 8 : Math.max(1, getStageRank(furthestStage));
  const milestones: StoryMilestone[] = FUNNEL_STEPS.map((step) => {
    if (step.rank < furthestRank || (step.rank === 8 && hasPaid)) {
      return { key: step.key, label: step.shortLabel, state: 'reached' };
    }
    if (step.rank === furthestRank && !hasPaid) {
      return { key: step.key, label: step.shortLabel, state: 'stopped' };
    }
    return { key: step.key, label: step.shortLabel, state: 'unreached' };
  });

  const storyEvents: StoryEventItem[] = [];
  let prevTs = 0;
  let lastTitle = '';

  for (const ev of ordered) {
    if (NOISY_EVENTS.has(ev.event_name)) continue;
    const desc = describeEventPlainly(ev);
    // Collapse back-to-back duplicate events within 4 seconds
    if (desc.title === lastTitle && prevTs > 0 && ev.client_ts - prevTs < 4000) {
      continue;
    }
    const gapLabel =
      prevTs > 0 && ev.client_ts - prevTs >= 5000
        ? `${formatDurationLabel(ev.client_ts - prevTs)} later`
        : null;
    storyEvents.push({
      eventId: ev.event_id,
      title: desc.title,
      detail: desc.detail,
      timeLabel: formatClock(ev.client_ts),
      gapLabel,
      tone: desc.tone,
    });
    prevTs = ev.client_ts;
    lastTitle = desc.title;
  }

  const contextParts = [
    country || null,
    device || null,
    source && source !== 'direct' ? `from ${source}` : source === 'direct' ? 'direct visit' : null,
  ].filter(Boolean);
  const contextSuffix = contextParts.length > 0 ? ` (${contextParts.join(' · ')})` : '';

  let actionSummary = `visited VisaTrial for ${totalTimeLabel}`;
  if (hasCompletedPaid) {
    actionSummary = `paid and finished their full interview in ${totalTimeLabel}`;
  } else if (hasPaid) {
    actionSummary = `paid and is working through their interview (${totalTimeLabel} spent)`;
  } else if (furthestStage === 'contact') {
    actionSummary = `left their email and spent ${totalTimeLabel} but hasn't paid yet`;
  } else if (furthestStage === 'checkout') {
    actionSummary = `reached checkout and spent ${totalTimeLabel} but didn't pay yet`;
  } else if (furthestStage === 'verdict') {
    actionSummary = `saw the officer flag and spent ${totalTimeLabel} before leaving`;
  } else if (furthestStage === 'interview') {
    actionSummary = `started Window #4 and spent ${totalTimeLabel} before leaving`;
  } else if (furthestStage === 'review') {
    actionSummary = `finished their profile and spent ${totalTimeLabel} before stepping up`;
  } else if (furthestStage === 'intake') {
    actionSummary = `started their profile check and left after ${totalTimeLabel}`;
  }

  return {
    milestones,
    storyEvents,
    storyHeadline: `${personLabel} ${actionSummary}${contextSuffix}.`,
    totalTimeLabel,
  };
}

export function buildFunnelBars(stageCounts: Map<string, number>): {
  funnel: FunnelBarItem[];
  biggestDrop: { fromLabel: string; toLabel: string; dropCount: number; dropPct: number } | null;
} {
  const baseCount = Math.max(0, stageCounts.get('landing') ?? 0);
  const items: FunnelBarItem[] = [];
  let maxDropIdx = -1;
  let maxDropCount = 0;

  for (let i = 0; i < FUNNEL_STEPS.length; i++) {
    const step = FUNNEL_STEPS[i];
    const count = Math.max(0, stageCounts.get(step.key) ?? 0);
    const prevCount = i === 0 ? count : Math.max(0, stageCounts.get(FUNNEL_STEPS[i - 1].key) ?? 0);
    const dropFromPrev = i === 0 ? 0 : Math.max(0, prevCount - count);
    const dropPctFromPrev =
      i > 0 && prevCount > 0 ? Math.round((dropFromPrev / prevCount) * 100) : 0;
    const pctOfLanding =
      baseCount > 0 ? Math.min(100, Math.round((count / baseCount) * 100)) : count > 0 ? 100 : 0;

    if (i > 0 && dropFromPrev > maxDropCount) {
      maxDropCount = dropFromPrev;
      maxDropIdx = i;
    }

    items.push({
      key: step.key,
      label: step.label,
      shortLabel: step.shortLabel,
      count,
      pctOfLanding,
      dropFromPrev,
      dropPctFromPrev,
      isBiggestDrop: false,
    });
  }

  let biggestDrop: {
    fromLabel: string;
    toLabel: string;
    dropCount: number;
    dropPct: number;
  } | null = null;

  if (maxDropIdx > 0 && maxDropCount > 0) {
    items[maxDropIdx].isBiggestDrop = true;
    biggestDrop = {
      fromLabel: FUNNEL_STEPS[maxDropIdx - 1].label,
      toLabel: FUNNEL_STEPS[maxDropIdx].label,
      dropCount: maxDropCount,
      dropPct: items[maxDropIdx].dropPctFromPrev,
    };
  }

  return { funnel: items, biggestDrop };
}

export function buildPersonSummaryText(
  intake: Record<string, unknown> | null,
  score: number | null,
  furthestStage: string,
  hasPaid: boolean,
): string {
  const parts: string[] = [];
  if (intake) {
    const v = visaLabel(intake.visaType);
    if (v) parts.push(v);
    if (intake.priorRefusal === true) parts.push('Prior 214(b) refusal');
    const sp = sponsorLabel(intake.sponsor);
    if (sp) parts.push(`${sp} sponsor`);
  }
  if (typeof score === 'number') {
    parts.push(`Scored ${score}/100`);
  }
  if (parts.length > 0) return parts.join(' · ');
  if (hasPaid) return 'Completed checkout — interview ready';
  if (furthestStage === 'intake') return 'Started profile — left before finishing';
  return 'Landed on VisaTrial — left before starting';
}

export { getPlainStatusForStage };
