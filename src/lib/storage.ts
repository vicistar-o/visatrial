import type {
  CutOffDecision,
  FreeTurnResult,
  IntakeProfile,
  PlanType,
} from '../types/visatrial';

export const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const REF_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const PENDING_PAYMENT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const KEYS = {
  ANON_SESSION_ID: 'visatrial_anon_session_id',
  INTAKE: 'visatrial_intake',
  INTAKE_DRAFT: 'visatrial_intake_draft',
  FREE_TRANSCRIPTS: 'visatrial_free_transcripts',
  FREE_PROGRESS: 'visatrial_free_progress',
  PENDING_PAYMENT: 'visatrial_pending_payment',
  REF_CODE: 'visatrial_ref_code',
  USER_EMAIL: 'visatrial_user_email',
  ACTIVE_SESSION_ID: 'visatrial_active_session_id',
  DASHBOARD_TOKEN: 'visatrial_dashboard_token',
  INPUT_MODE: 'visatrial_input_mode',
} as const;

export interface IntakeDraft {
  step: number;
  partial: Partial<IntakeProfile>;
  updatedAt: number;
}

export interface FreeProgressState {
  nextTurn: 1 | 2 | 3;
  turns: FreeTurnResult[];
  cutOff: CutOffDecision | null;
  verdictReached: boolean;
  updatedAt: number;
}

export interface PendingPaymentState {
  pendingRef: string;
  email: string;
  plan: PlanType;
  createdAt: number;
}

interface StoredRefCode {
  code: string;
  savedAt: number;
}

function safeGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function safeRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function isFresh(timestamp: number, ttlMs: number, now = Date.now()): boolean {
  return Number.isFinite(timestamp) && timestamp > 0 && now - timestamp <= ttlMs;
}

function createRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `anon_${crypto.randomUUID()}`;
  }
  const suffix = Math.random().toString(36).slice(2, 12);
  return `anon_${Date.now().toString(36)}_${suffix}`;
}

export function getOrCreateAnonymousSessionId(): string {
  const existing = safeGet(KEYS.ANON_SESSION_ID);
  if (existing && existing.length > 0) {
    return existing;
  }
  const created = createRandomId();
  safeSet(KEYS.ANON_SESSION_ID, created);
  return created;
}

export function saveIntake(intake: IntakeProfile): void {
  safeSet(KEYS.INTAKE, JSON.stringify({ ...intake, _savedAt: Date.now() }));
}

export function loadIntake(now = Date.now()): IntakeProfile | null {
  const raw = safeGet(KEYS.INTAKE);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as IntakeProfile & { _savedAt?: number };
    if (typeof parsed._savedAt === 'number' && !isFresh(parsed._savedAt, DRAFT_TTL_MS, now)) {
      safeRemove(KEYS.INTAKE);
      return null;
    }
    // Strip internal timestamp metadata before returning
    const rest: Partial<IntakeProfile & { _savedAt?: number }> = { ...parsed };
    delete rest._savedAt;
    return rest as IntakeProfile;
  } catch {
    return null;
  }
}

export function saveIntakeDraft(step: number, partial: Partial<IntakeProfile>): void {
  const payload: IntakeDraft = {
    step: Math.min(6, Math.max(1, step)),
    partial,
    updatedAt: Date.now(),
  };
  safeSet(KEYS.INTAKE_DRAFT, JSON.stringify(payload));
}

export function loadIntakeDraft(now = Date.now()): IntakeDraft | null {
  const raw = safeGet(KEYS.INTAKE_DRAFT);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as IntakeDraft;
    if (!parsed || typeof parsed.step !== 'number' || typeof parsed.updatedAt !== 'number') {
      safeRemove(KEYS.INTAKE_DRAFT);
      return null;
    }
    if (!isFresh(parsed.updatedAt, DRAFT_TTL_MS, now)) {
      safeRemove(KEYS.INTAKE_DRAFT);
      return null;
    }
    return parsed;
  } catch {
    safeRemove(KEYS.INTAKE_DRAFT);
    return null;
  }
}

export function clearIntakeDraft(): void {
  safeRemove(KEYS.INTAKE_DRAFT);
}

export function saveFreeTranscripts(turns: FreeTurnResult[]): void {
  safeSet(KEYS.FREE_TRANSCRIPTS, JSON.stringify(turns));
}

export function loadFreeTranscripts(): FreeTurnResult[] {
  const raw = safeGet(KEYS.FREE_TRANSCRIPTS);
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FreeTurnResult[]) : [];
  } catch {
    return [];
  }
}

export function saveFreeProgress(progress: Omit<FreeProgressState, 'updatedAt'>): void {
  const payload: FreeProgressState = {
    ...progress,
    updatedAt: Date.now(),
  };
  safeSet(KEYS.FREE_PROGRESS, JSON.stringify(payload));
  saveFreeTranscripts(progress.turns);
}

export function loadFreeProgress(now = Date.now()): FreeProgressState | null {
  const raw = safeGet(KEYS.FREE_PROGRESS);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as FreeProgressState;
    if (!parsed || typeof parsed.updatedAt !== 'number' || !Array.isArray(parsed.turns)) {
      safeRemove(KEYS.FREE_PROGRESS);
      return null;
    }
    if (!isFresh(parsed.updatedAt, DRAFT_TTL_MS, now)) {
      safeRemove(KEYS.FREE_PROGRESS);
      safeRemove(KEYS.FREE_TRANSCRIPTS);
      return null;
    }
    return parsed;
  } catch {
    safeRemove(KEYS.FREE_PROGRESS);
    return null;
  }
}

// Strictly in-memory RAM-only audio store for unpaid Q1-Q3 turns.
// Never persists unpaid audio to localStorage or any server.
const ramBlobMap = new Map<number, Blob>();

export const ramAudioStore = {
  saveBlob(turn: number, blob: Blob): void {
    ramBlobMap.set(turn, blob);
  },
  getBlob(turn: number): Blob | null {
    return ramBlobMap.get(turn) ?? null;
  },
  hasBlob(turn: number): boolean {
    return ramBlobMap.has(turn);
  },
  clearBlobs(): void {
    ramBlobMap.clear();
  },
};

export function clearFreeProgress(): void {
  safeRemove(KEYS.FREE_PROGRESS);
  safeRemove(KEYS.FREE_TRANSCRIPTS);
  ramAudioStore.clearBlobs();
}

export function savePendingPayment(state: Omit<PendingPaymentState, 'createdAt'>): void {
  const payload: PendingPaymentState = {
    ...state,
    email: state.email.trim().toLowerCase(),
    createdAt: Date.now(),
  };
  safeSet(KEYS.PENDING_PAYMENT, JSON.stringify(payload));
}

export function loadPendingPayment(now = Date.now()): PendingPaymentState | null {
  const raw = safeGet(KEYS.PENDING_PAYMENT);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as PendingPaymentState;
    if (!parsed || !parsed.pendingRef || typeof parsed.createdAt !== 'number') {
      safeRemove(KEYS.PENDING_PAYMENT);
      return null;
    }
    if (!isFresh(parsed.createdAt, PENDING_PAYMENT_TTL_MS, now)) {
      safeRemove(KEYS.PENDING_PAYMENT);
      return null;
    }
    return parsed;
  } catch {
    safeRemove(KEYS.PENDING_PAYMENT);
    return null;
  }
}

export function clearPendingPayment(): void {
  safeRemove(KEYS.PENDING_PAYMENT);
}

export function captureRefCodeFromUrl(now = Date.now()): { code: string | null; capturedNew: boolean } {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('ref')?.trim().toUpperCase();
      if (raw && /^[A-Z0-9_-]{3,32}$/.test(raw)) {
        const stored: StoredRefCode = { code: raw, savedAt: now };
        safeSet(KEYS.REF_CODE, JSON.stringify(stored));
        return { code: raw, capturedNew: true };
      }
    }
  } catch {
    // ignore
  }
  return { code: getRefCode(now), capturedNew: false };
}

export function getRefCode(now = Date.now()): string | null {
  const raw = safeGet(KEYS.REF_CODE);
  if (!raw) {
    return null;
  }
  // Support legacy plain-string ref code cleanly
  if (!raw.startsWith('{')) {
    return /^[A-Z0-9_-]{3,32}$/.test(raw) ? raw : null;
  }
  try {
    const parsed = JSON.parse(raw) as StoredRefCode;
    if (!parsed.code || typeof parsed.savedAt !== 'number' || !isFresh(parsed.savedAt, REF_TTL_MS, now)) {
      safeRemove(KEYS.REF_CODE);
      return null;
    }
    return parsed.code;
  } catch {
    safeRemove(KEYS.REF_CODE);
    return null;
  }
}

export function saveUserEmail(email: string): void {
  const normalized = email.trim().toLowerCase();
  if (normalized) {
    safeSet(KEYS.USER_EMAIL, normalized);
  }
}

export function clearUserEmail(): void {
  safeRemove(KEYS.USER_EMAIL);
}

export function loadUserEmail(): string | null {
  return safeGet(KEYS.USER_EMAIL);
}

export function saveActiveSessionId(sessionId: string): void {
  if (sessionId) {
    safeSet(KEYS.ACTIVE_SESSION_ID, sessionId);
  }
}

export function loadActiveSessionId(): string | null {
  return safeGet(KEYS.ACTIVE_SESSION_ID);
}

export function saveInputMode(mode: 'voice' | 'silent'): void {
  safeSet(KEYS.INPUT_MODE, mode);
}

export function loadInputMode(): 'voice' | 'silent' {
  const saved = safeGet(KEYS.INPUT_MODE);
  return saved === 'silent' ? 'silent' : 'voice';
}

export function saveDashboardToken(token: string): void {
  if (token) {
    safeSet(KEYS.DASHBOARD_TOKEN, token);
  }
}

export function loadDashboardToken(): string | null {
  return safeGet(KEYS.DASHBOARD_TOKEN);
}

export function clearActiveSession(): void {
  safeRemove(KEYS.ACTIVE_SESSION_ID);
  safeRemove(KEYS.FREE_TRANSCRIPTS);
  safeRemove(KEYS.FREE_PROGRESS);
  ramAudioStore.clearBlobs();
}

export function resetFreeFunnel(): void {
  safeRemove(KEYS.INTAKE);
  safeRemove(KEYS.INTAKE_DRAFT);
  safeRemove(KEYS.FREE_PROGRESS);
  safeRemove(KEYS.FREE_TRANSCRIPTS);
  ramAudioStore.clearBlobs();
}
