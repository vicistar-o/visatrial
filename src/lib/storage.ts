import type { FreeTurnResult, IntakeProfile } from '../types/visatrial';

const KEYS = {
  ANON_SESSION_ID: 'visatrial_anon_session_id',
  INTAKE: 'visatrial_intake',
  FREE_TRANSCRIPTS: 'visatrial_free_transcripts',
  REF_CODE: 'visatrial_ref_code',
  USER_EMAIL: 'visatrial_user_email',
  ACTIVE_SESSION_ID: 'visatrial_active_session_id',
  DASHBOARD_TOKEN: 'visatrial_dashboard_token',
  INPUT_MODE: 'visatrial_input_mode',
} as const;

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
  safeSet(KEYS.INTAKE, JSON.stringify(intake));
}

export function loadIntake(): IntakeProfile | null {
  const raw = safeGet(KEYS.INTAKE);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as IntakeProfile;
  } catch {
    return null;
  }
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

export function captureRefCodeFromUrl(): string | null {
  try {
    if (typeof window === 'undefined') {
      return getRefCode();
    }
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('ref')?.trim().toUpperCase();
    if (raw && /^[A-Z0-9_-]{3,32}$/.test(raw)) {
      safeSet(KEYS.REF_CODE, raw);
      return raw;
    }
  } catch {
    // ignore
  }
  return getRefCode();
}

export function getRefCode(): string | null {
  return safeGet(KEYS.REF_CODE);
}

export function saveUserEmail(email: string): void {
  const normalized = email.trim().toLowerCase();
  if (normalized) {
    safeSet(KEYS.USER_EMAIL, normalized);
  }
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

export function clearActiveSession(): void {
  safeRemove(KEYS.ACTIVE_SESSION_ID);
  safeRemove(KEYS.FREE_TRANSCRIPTS);
  ramAudioStore.clearBlobs();
}
