import { isPendingTempId } from './navigation';
import { getOrCreateAnonymousSessionId } from './storage';

const TELEMETRY_KEYS = {
  VISITOR_ID: 'vt_visitor_id',
  CLIENT_SEQ: 'vt_client_seq',
  ATTRIBUTION: 'vt_attribution',
  QUEUE: 'vt_telemetry_queue',
} as const;

const MAX_QUEUE_SIZE = 80;
const FLUSH_BATCH_SIZE = 25;
const DEBOUNCE_MS = 900;

export const IMMEDIATE_FLUSH_EVENTS = new Set<string>([
  'viewed_landing',
  'started_intake',
  'intake_step_completed',
  'intake_completed',
  'viewed_review',
  'mic_blocked',
  'entered_interview',
  'free_turn_completed',
  'reached_verdict',
  'opened_checkout',
  'closed_checkout',
  'closed_checkout_via_back',
  'checkout_error',
  'payment_init',
  'payment_verified',
  'saved_lead',
  'entered_paid_q4',
  'completed_paid_interview',
  'viewed_reality_check',
  'step_back',
  'session_expired_reset',
  'tab_hidden',
  'page_exit',
]);

export interface TelemetryEventPayload {
  eventId: string;
  visitorId: string;
  sessionId?: string | null;
  anonymousSessionId?: string | null;
  eventName: string;
  screen?: string;
  clientSeq: number;
  clientTs: number;
  meta?: Record<string, unknown>;
  deviceSummary?: string;
  referrerSource?: string;
}

let memorySeq = 0;
let memoryVisitorId: string | null = null;
let memoryQueue: TelemetryEventPayload[] = [];
let flushTimer: number | null = null;
let currentSessionId: string | null = null;
let currentScreen = 'landing';
let listenersInstalled = false;
let flushing = false;

function safeGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Private browsing or quota errors safely fall back to memory.
  }
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getOrCreateVisitorId(): string {
  if (memoryVisitorId) return memoryVisitorId;
  const stored = safeGet(TELEMETRY_KEYS.VISITOR_ID);
  if (stored && stored.length >= 6) {
    memoryVisitorId = stored;
    return stored;
  }
  const created = `v_${generateUuid()}`;
  memoryVisitorId = created;
  safeSet(TELEMETRY_KEYS.VISITOR_ID, created);
  return created;
}

export function nextClientSeq(): number {
  const storedRaw = safeGet(TELEMETRY_KEYS.CLIENT_SEQ);
  const storedSeq = storedRaw ? Number.parseInt(storedRaw, 10) : 0;
  const base = Number.isFinite(storedSeq) ? storedSeq : 0;
  memorySeq = Math.max(memorySeq, base) + 1;
  safeSet(TELEMETRY_KEYS.CLIENT_SEQ, String(memorySeq));
  return memorySeq;
}

export function detectDeviceSummary(ua?: string, width?: number, height?: number): string {
  const agent = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const w = width ?? (typeof window !== 'undefined' ? window.innerWidth : 0);
  const h = height ?? (typeof window !== 'undefined' ? window.innerHeight : 0);

  let os = 'Unknown OS';
  if (/iPhone|iPad|iPod/i.test(agent)) os = 'iOS';
  else if (/Android/i.test(agent)) os = 'Android';
  else if (/Windows/i.test(agent)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(agent)) os = 'macOS';
  else if (/Linux/i.test(agent)) os = 'Linux';

  let browser = 'Browser';
  if (/Instagram/i.test(agent)) browser = 'Instagram IAB';
  else if (/Messenger|Orca-Android/i.test(agent)) browser = 'Messenger IAB';
  else if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(agent)) browser = 'Facebook IAB';
  else if (/TikTok|Bytedance|musical_ly|ByteLocale/i.test(agent)) browser = 'TikTok IAB';
  else if (/WhatsApp/i.test(agent)) browser = 'WhatsApp IAB';
  else if (/Snapchat/i.test(agent)) browser = 'Snapchat IAB';
  else if (/Edg\//i.test(agent)) browser = 'Edge';
  else if (/Chrome\/|CriOS\//i.test(agent)) browser = 'Chrome';
  else if (/Safari\//i.test(agent) && !/Chrome\//i.test(agent)) browser = 'Safari';
  else if (/Firefox\/|FxiOS\//i.test(agent)) browser = 'Firefox';

  const dims = w > 0 && h > 0 ? ` · ${Math.round(w)}x${Math.round(h)}` : '';
  return `${os} ${browser}${dims}`;
}

export function resolveAttributionSource(search?: string, referrer?: string): string {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const ref = referrer ?? (typeof document !== 'undefined' ? document.referrer : '');

  try {
    const params = new URLSearchParams(query);
    if (params.get('fbclid')) return 'meta_ad';
    if (params.get('ttclid')) return 'tiktok_ad';
    if (params.get('gclid')) return 'google_ad';

    const refCode = params.get('ref')?.trim().toUpperCase();
    if (refCode && /^[A-Z0-9_-]{3,32}$/.test(refCode)) {
      return `referral:${refCode}`;
    }

    const utmSource = params.get('utm_source')?.trim().toLowerCase();
    const utmCampaign = params.get('utm_campaign')?.trim().toLowerCase();
    if (utmSource) {
      return utmCampaign ? `${utmSource}:${utmCampaign}`.slice(0, 64) : utmSource.slice(0, 64);
    }
  } catch {
    // Ignore malformed query strings.
  }

  if (ref) {
    try {
      const host = new URL(ref).hostname.replace(/^www\./, '').toLowerCase();
      if (host) {
        if (host.includes('facebook') || host.includes('instagram') || host.includes('fb.')) {
          return 'meta_organic';
        }
        if (host.includes('tiktok')) return 'tiktok_organic';
        if (host.includes('google')) return 'google_search';
        if (host.includes('bing')) return 'bing_search';
        if (host.includes('whatsapp') || host.includes('wa.me')) return 'whatsapp';
        if (host.includes('t.co') || host.includes('x.com') || host.includes('twitter')) return 'x_twitter';
        return host.slice(0, 64);
      }
    } catch {
      // Ignore invalid referrer URL.
    }
  }

  return 'direct';
}

export function getFirstTouchAttribution(): string {
  const stored = safeGet(TELEMETRY_KEYS.ATTRIBUTION);
  if (stored && stored.trim().length > 0) {
    return stored;
  }
  const resolved = resolveAttributionSource();
  safeSet(TELEMETRY_KEYS.ATTRIBUTION, resolved);
  return resolved;
}

function loadQueue(): TelemetryEventPayload[] {
  const raw = safeGet(TELEMETRY_KEYS.QUEUE);
  if (!raw) return memoryQueue;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryQueue = (parsed as TelemetryEventPayload[]).slice(-MAX_QUEUE_SIZE);
    }
  } catch {
    // Fallback to in-memory queue.
  }
  return memoryQueue;
}

function persistQueue(queue: TelemetryEventPayload[]): void {
  const capped = queue.slice(-MAX_QUEUE_SIZE);
  memoryQueue = capped;
  safeSet(TELEMETRY_KEYS.QUEUE, JSON.stringify(capped));
}

function prependDeduped(failed: TelemetryEventPayload[]): void {
  if (failed.length === 0) return;
  const existing = loadQueue();
  const seen = new Set<string>();
  const merged: TelemetryEventPayload[] = [];
  for (const item of [...failed, ...existing]) {
    if (!item.eventId || seen.has(item.eventId)) continue;
    seen.add(item.eventId);
    merged.push(item);
  }
  persistQueue(merged.slice(0, MAX_QUEUE_SIZE));
}

export function setTelemetryContext(context: {
  sessionId?: string | null;
  screen?: string;
}): void {
  if (context.sessionId !== undefined) {
    currentSessionId =
      context.sessionId && !isPendingTempId(context.sessionId)
        ? context.sessionId
        : null;
  }
  if (context.screen) {
    currentScreen = context.screen;
  }
}

export function clearTelemetrySession(): void {
  currentSessionId = null;
}

function scheduleFlush(): void {
  if (typeof window === 'undefined') return;
  if (flushTimer !== null) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void flushTelemetry();
  }, DEBOUNCE_MS);
}

export async function flushTelemetry(options?: { useBeacon?: boolean }): Promise<void> {
  if (typeof window === 'undefined') return;
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }

  const queue = loadQueue();
  if (queue.length === 0 || (flushing && !options?.useBeacon)) return;

  const batch = queue.slice(0, FLUSH_BATCH_SIZE);
  const remaining = queue.slice(batch.length);
  persistQueue(remaining);

  const bodyStr = JSON.stringify({
    visitorId: getOrCreateVisitorId(),
    sessionId: currentSessionId && !isPendingTempId(currentSessionId) ? currentSessionId : null,
    anonymousSessionId: getOrCreateAnonymousSessionId(),
    events: batch,
  });

  if (options?.useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([bodyStr], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/telemetry', blob);
      if (sent) return;
    } catch {
      // Fallback to keepalive fetch below.
    }
  }

  flushing = true;
  try {
    const res = await fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyStr,
      keepalive: true,
    });
    if (!res.ok) {
      prependDeduped(batch);
    }
  } catch {
    prependDeduped(batch);
  } finally {
    flushing = false;
    if (loadQueue().length > 0 && !options?.useBeacon) {
      scheduleFlush();
    }
  }
}

export function trackEvent(
  eventName: string,
  meta?: Record<string, unknown>,
  options?: { screen?: string; sessionId?: string | null; flushNow?: boolean },
): void {
  if (typeof window === 'undefined') return;
  const normalizedName = eventName.trim();
  if (!normalizedName) return;

  // Never pollute analytics with /admin owner traffic
  if (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')) {
    return;
  }

  const candidateSessionId = options?.sessionId ?? currentSessionId;
  const cleanSessionId =
    candidateSessionId && !isPendingTempId(candidateSessionId) ? candidateSessionId : null;

  const event: TelemetryEventPayload = {
    eventId: generateUuid(),
    visitorId: getOrCreateVisitorId(),
    sessionId: cleanSessionId,
    anonymousSessionId: getOrCreateAnonymousSessionId(),
    eventName: normalizedName,
    screen: options?.screen ?? currentScreen,
    clientSeq: nextClientSeq(),
    clientTs: Date.now(),
    meta,
    deviceSummary: detectDeviceSummary(),
    referrerSource: getFirstTouchAttribution(),
  };

  const nextQueue = [...loadQueue(), event];
  persistQueue(nextQueue);

  if (options?.flushNow || IMMEDIATE_FLUSH_EVENTS.has(normalizedName)) {
    void flushTelemetry({ useBeacon: normalizedName === 'tab_hidden' || normalizedName === 'page_exit' });
  } else {
    scheduleFlush();
  }
}

export function installTelemetryLifecycleListeners(): () => void {
  if (typeof window === 'undefined' || listenersInstalled) {
    return () => {};
  }
  listenersInstalled = true;

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      trackEvent('tab_hidden', { path: window.location.pathname }, { flushNow: true });
    }
  };

  const onPageHide = () => {
    trackEvent('page_exit', { path: window.location.pathname }, { flushNow: true });
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    listenersInstalled = false;
  };
}

/**
 * Scroll-depth watcher with baseline delta guard: ignores browser scroll-restore
 * bursts until the user genuinely scrolls >= 24px from initial position.
 */
export function evaluateScrollMilestone(
  scrollTop: number,
  initialScrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  fired: Set<number>,
): number[] {
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  if (maxScroll <= 0) return [];
  if (Math.abs(scrollTop - initialScrollTop) < 24) return [];

  const pct = Math.min(100, Math.round((scrollTop / maxScroll) * 100));
  const newlyHit: number[] = [];
  for (const threshold of [25, 50, 75, 100]) {
    if (pct >= threshold && !fired.has(threshold)) {
      fired.add(threshold);
      newlyHit.push(threshold);
    }
  }
  return newlyHit;
}
