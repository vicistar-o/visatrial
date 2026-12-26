import type { IntakeProfile, TurnRecord, VerdictReport } from '../types/visatrial';

export const ADMIN_PASSWORD_KEY = 'visatrial_admin_password';
export const ADMIN_REMEMBER_KEY = 'visatrial_admin_remember';

export type AiModelTier = 'free' | 'paid';
export type AdminSessionFilter = 'all' | 'free' | 'paid' | 'active' | 'completed';
export type AdminPaymentStatusFilter = 'all' | 'paid' | 'pending' | 'failed';
export type AdminReferralStatusFilter = 'all' | 'pending' | 'paid';
export type AdminExportType = 'users' | 'payments' | 'leads' | 'referrals' | 'sessions' | 'telemetry';
export type AdminTag = 'none' | 'vip' | 'follow_up' | 'contacted' | 'flagged' | 'closed';
export type AdminPeopleFilter = 'all' | 'paid' | 'leads' | 'reached_checkout' | 'flagged' | 'incomplete';
export type AdminPeopleSort = 'newest' | 'furthest' | 'highest_score' | 'highest_paid';

export interface AdminFunnelItem {
  key: string;
  label: string;
  shortLabel: string;
  count: number;
  pctOfLanding: number;
  dropFromPrev: number;
  dropPctFromPrev: number;
  isBiggestDrop: boolean;
}

export interface AdminBiggestDrop {
  fromLabel: string;
  toLabel: string;
  dropCount: number;
  dropPct: number;
}

export interface AdminPersonStatus {
  label: string;
  tone: 'emerald' | 'amber' | 'red' | 'zinc';
}

export interface AdminRecentPerson {
  key: string;
  displayName: string;
  email: string | null;
  country: string | null;
  deviceSummary: string | null;
  referrerSource: string | null;
  furthestStage: string;
  tag: string;
  status: AdminPersonStatus;
  updatedAt: string;
}

export interface AdminPersonRow {
  key: string;
  shortRef: string;
  displayName: string;
  email: string | null;
  tag: string;
  adminNote: string | null;
  country: string | null;
  deviceSummary: string | null;
  referrerSource: string | null;
  furthestStage: string;
  furthestRank: number;
  visaBadge: string | null;
  riskFlag: string | null;
  score: number | null;
  hasPaid: boolean;
  hasPendingPayment: boolean;
  hasLeadEmail: boolean;
  paidUsd: number;
  paidNgn: number;
  creditsRemaining: number;
  sessionsCount: number;
  status: AdminPersonStatus;
  summary: string;
  updatedAt: string;
  createdAt: string;
}

export interface AdminStoryMilestone {
  key: string;
  label: string;
  state: 'reached' | 'stopped' | 'unreached';
}

export interface AdminStoryEvent {
  eventId: string;
  title: string;
  detail: string | null;
  timeLabel: string;
  gapLabel: string | null;
  tone: 'emerald' | 'amber' | 'red' | 'zinc';
}

export interface AdminRawEvent {
  event_id: string;
  event_name: string;
  screen: string | null;
  client_ts: number;
  meta_json: string | null;
}

export interface AdminPersonDetail {
  person: {
    key: string;
    shortRef: string;
    displayName: string;
    email: string | null;
    tag: string;
    adminNote: string | null;
    country: string | null;
    deviceSummary: string | null;
    referrerSource: string | null;
    furthestStage: string;
    furthestRank: number;
    hasPaid: boolean;
    hasPendingPayment: boolean;
    status: AdminPersonStatus;
  };
  user: AdminUser | null;
  sessions: AdminSession[];
  payments: AdminPayment[];
  leads: AdminLead[];
  events: AdminRawEvent[];
  milestones: AdminStoryMilestone[];
  storyEvents: AdminStoryEvent[];
  storyHeadline: string;
  totalTimeLabel: string;
}

export interface AdminOverviewStats {
  totalUsers: number;
  paidUsers: number;
  totalVisitors?: number;
  stuckCheckouts?: number;
  pendingPayments?: number;
  totalCreditsRemaining: number;
  totalSessions: number;
  activeSessions: number;
  completedSessions: number;
  freeSessions: number;
  paidSessions: number;
  totalLeads: number;
  pendingReferrals: number;
  paidReferrals: number;
  revenueUsd: number;
  revenueNgn: number;
  paymentsCount: number;
  conversionRatePct: number;
}

export interface AdminHealth {
  hasDeepgram: boolean;
  hasOpenRouter: boolean;
  hasPaystack?: boolean;
  hasKorapay: boolean;
  hasAI: boolean;
  activeGateway?: string;
  paymentMode: string;
  aiModelTier: AiModelTier;
  timestamp: string;
}

export interface AdminPayment {
  id: string;
  reference: string;
  provider: string;
  email: string;
  user_id: string | null;
  session_id: string | null;
  plan: string;
  amount: number;
  currency: string;
  credits_granted: number;
  status: string;
  created_at: string;
}

export interface AdminSession {
  id: string;
  anonymous_session_id: string;
  user_id: string | null;
  user_email: string | null;
  intake: IntakeProfile | Record<string, unknown> | null;
  risk_flag: string | null;
  officer_mode: string;
  input_mode: string;
  stage: string;
  status: string;
  current_turn: number;
  turns: TurnRecord[];
  verdict: VerdictReport | null;
  readiness_score: number | null;
  created_at: string;
  updated_at: string;
}

export interface AdminUser {
  id: string;
  email: string;
  credits_remaining: number;
  tier: string;
  referral_code: string;
  referred_by: string | null;
  sessions_count: number;
  referrals_count: number;
  created_at: string;
  updated_at: string;
}

export interface AdminLead {
  id: string;
  email: string;
  anonymous_session_id: string | null;
  intake: IntakeProfile | Record<string, unknown> | null;
  risk_flag: string | null;
  appointment_window: string | null;
  created_at: string;
}

export interface AdminReferral {
  id: string;
  referrer_user_id: string;
  referrer_email: string | null;
  referrer_code: string | null;
  referred_email: string;
  payment_id: string;
  commission_amount: number;
  currency: string;
  status: 'pending' | 'paid' | string;
  created_at: string;
}

export interface AdminOverviewResponse {
  stats: AdminOverviewStats;
  funnel?: AdminFunnelItem[];
  biggestDrop?: AdminBiggestDrop | null;
  recentPeople?: AdminRecentPerson[];
  health: AdminHealth;
  recentPayments: AdminPayment[];
  recentSessions: AdminSession[];
}

export interface AdminSettingsResponse {
  ai_model_tier: AiModelTier;
  updated_at: string | null;
}

export interface PublicHealthResponse {
  ok: boolean;
  service: string;
  timestamp: string;
  hasDeepgram: boolean;
  hasOpenRouter: boolean;
  hasPaystack?: boolean;
  hasKorapay: boolean;
  hasAI: boolean;
  aiModelTier: AiModelTier;
  activeGateway?: string;
  paymentMode: string;
}

export interface VersionInfoResponse {
  buildId?: string;
  builtAt?: string;
  [key: string]: unknown;
}

export class AdminApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
  }
}

export function getSavedAdminPassword(): string {
  try {
    return window.localStorage.getItem(ADMIN_PASSWORD_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveAdminPassword(password: string): void {
  try {
    window.localStorage.setItem(ADMIN_PASSWORD_KEY, password);
  } catch {
    // Ignore storage write errors in restricted webviews.
  }
}

export function clearSavedAdminPassword(): void {
  try {
    window.localStorage.removeItem(ADMIN_PASSWORD_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function getRememberPreference(): boolean {
  try {
    const raw = window.localStorage.getItem(ADMIN_REMEMBER_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function saveRememberPreference(remember: boolean): void {
  try {
    window.localStorage.setItem(ADMIN_REMEMBER_KEY, remember ? 'true' : 'false');
  } catch {
    // Ignore storage errors.
  }
}

async function parseAdminError(response: Response): Promise<AdminApiError> {
  const fallback = `Request failed (${response.status})`;
  try {
    const text = await response.text();
    if (!text) return new AdminApiError(fallback, response.status);
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>;
        const message =
          typeof record.error === 'string'
            ? record.error
            : typeof record.message === 'string'
              ? record.message
              : fallback;
        return new AdminApiError(message, response.status);
      }
    } catch {
      return new AdminApiError(text.slice(0, 180), response.status);
    }
    return new AdminApiError(fallback, response.status);
  } catch {
    return new AdminApiError(fallback, response.status);
  }
}

async function adminRequest<T>(
  path: string,
  password: string,
  options?: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: Record<string, unknown> },
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Admin-Password': password,
  };
  const init: NonNullable<Parameters<typeof fetch>[1]> = {
    method: options?.method ?? 'GET',
    headers,
    cache: 'no-store',
  };
  if (options?.body) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  const response = await fetch(`/api/admin${path}`, init);
  if (!response.ok) {
    throw await parseAdminError(response);
  }
  return (await response.json()) as T;
}

export async function adminLogin(password: string): Promise<{ ok: true }> {
  const response = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ password }),
  });
  if (!response.ok) {
    throw await parseAdminError(response);
  }
  return (await response.json()) as { ok: true };
}

export function fetchAdminOverview(password: string): Promise<AdminOverviewResponse> {
  return adminRequest<AdminOverviewResponse>('/overview', password);
}

export function fetchAdminSessions(
  password: string,
  params: { filter: AdminSessionFilter; q: string; limit?: number; offset?: number },
): Promise<{ sessions: AdminSession[]; total: number }> {
  const query = new URLSearchParams({
    filter: params.filter,
    q: params.q.trim(),
    limit: String(params.limit ?? 50),
    offset: String(params.offset ?? 0),
  });
  return adminRequest<{ sessions: AdminSession[]; total: number }>(
    `/sessions?${query.toString()}`,
    password,
  );
}

export function fetchAdminUsers(
  password: string,
  params: { q: string; limit?: number; offset?: number },
): Promise<{ users: AdminUser[]; total: number }> {
  const query = new URLSearchParams({
    q: params.q.trim(),
    limit: String(params.limit ?? 50),
    offset: String(params.offset ?? 0),
  });
  return adminRequest<{ users: AdminUser[]; total: number }>(
    `/users?${query.toString()}`,
    password,
  );
}

export function updateAdminUserCredits(
  password: string,
  userId: string,
  payload: { delta?: number; credits?: number; tier?: string },
): Promise<{ ok: true; user: AdminUser }> {
  return adminRequest<{ ok: true; user: AdminUser }>(
    `/users/${encodeURIComponent(userId)}/credits`,
    password,
    { method: 'POST', body: payload },
  );
}

export function fetchAdminPayments(
  password: string,
  params: { status: AdminPaymentStatusFilter; q: string; limit?: number; offset?: number },
): Promise<{ payments: AdminPayment[]; total: number }> {
  const query = new URLSearchParams({
    status: params.status,
    q: params.q.trim(),
    limit: String(params.limit ?? 50),
    offset: String(params.offset ?? 0),
  });
  return adminRequest<{ payments: AdminPayment[]; total: number }>(
    `/payments?${query.toString()}`,
    password,
  );
}

export function fetchAdminLeads(
  password: string,
  params: { q: string; limit?: number; offset?: number },
): Promise<{ leads: AdminLead[]; total: number }> {
  const query = new URLSearchParams({
    q: params.q.trim(),
    limit: String(params.limit ?? 100),
    offset: String(params.offset ?? 0),
  });
  return adminRequest<{ leads: AdminLead[]; total: number }>(
    `/leads?${query.toString()}`,
    password,
  );
}

export function fetchAdminReferrals(
  password: string,
  params: { status: AdminReferralStatusFilter; limit?: number; offset?: number },
): Promise<{ referrals: AdminReferral[]; total: number }> {
  const query = new URLSearchParams({
    status: params.status,
    limit: String(params.limit ?? 50),
    offset: String(params.offset ?? 0),
  });
  return adminRequest<{ referrals: AdminReferral[]; total: number }>(
    `/referrals?${query.toString()}`,
    password,
  );
}

export function updateAdminReferralStatus(
  password: string,
  referralId: string,
  status: 'pending' | 'paid',
): Promise<{ ok: true; referral: AdminReferral }> {
  return adminRequest<{ ok: true; referral: AdminReferral }>(
    `/referrals/${encodeURIComponent(referralId)}/status`,
    password,
    { method: 'POST', body: { status } },
  );
}

export function fetchAdminSettings(password: string): Promise<AdminSettingsResponse> {
  return adminRequest<AdminSettingsResponse>('/settings', password);
}

export function updateAdminSettings(
  password: string,
  aiModelTier: AiModelTier,
): Promise<{ ok: true; ai_model_tier: AiModelTier; updated_at: string }> {
  return adminRequest<{ ok: true; ai_model_tier: AiModelTier; updated_at: string }>(
    '/settings',
    password,
    { method: 'POST', body: { ai_model_tier: aiModelTier } },
  );
}

export function fetchAdminPeople(
  password: string,
  params: { filter: AdminPeopleFilter; sort: AdminPeopleSort; q: string; limit?: number; offset?: number },
): Promise<{ people: AdminPersonRow[]; total: number }> {
  const query = new URLSearchParams({
    filter: params.filter,
    sort: params.sort,
    q: params.q.trim(),
    limit: String(params.limit ?? 60),
    offset: String(params.offset ?? 0),
  });
  return adminRequest<{ people: AdminPersonRow[]; total: number }>(
    `/people?${query.toString()}`,
    password,
  );
}

export function fetchAdminPersonDetail(
  password: string,
  key: string,
): Promise<AdminPersonDetail> {
  return adminRequest<AdminPersonDetail>(`/people/${encodeURIComponent(key)}`, password);
}

export function updateAdminPersonMeta(
  password: string,
  key: string,
  payload: { tag?: AdminTag; adminNote?: string | null },
): Promise<{ ok: true; key: string; tag: string | null; adminNote: string | null }> {
  return adminRequest<{ ok: true; key: string; tag: string | null; adminNote: string | null }>(
    `/people/${encodeURIComponent(key)}`,
    password,
    { method: 'PATCH', body: payload },
  );
}

export function deleteAdminPerson(
  password: string,
  key: string,
): Promise<{ ok: true; deleted: string }> {
  return adminRequest<{ ok: true; deleted: string }>(
    `/people/${encodeURIComponent(key)}`,
    password,
    { method: 'DELETE' },
  );
}

export function resetAdminTestData(
  password: string,
  confirmation: string,
): Promise<{ ok: true; preserved: string[]; wipedAt: string }> {
  return adminRequest<{ ok: true; preserved: string[]; wipedAt: string }>(
    '/reset-test-data',
    password,
    { method: 'POST', body: { confirmation } },
  );
}

export async function downloadAdminCsv(password: string, type: AdminExportType): Promise<string> {
  const response = await fetch(`/api/admin/export/${encodeURIComponent(type)}`, {
    method: 'GET',
    headers: { 'X-Admin-Password': password },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw await parseAdminError(response);
  }
  const blob = await response.blob();
  const filename = `visatrial-${type}.csv`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export async function fetchPublicHealth(): Promise<PublicHealthResponse> {
  const response = await fetch('/api/health', { cache: 'no-store' });
  if (!response.ok) {
    throw new AdminApiError(`Health check failed (${response.status})`, response.status);
  }
  return (await response.json()) as PublicHealthResponse;
}

export async function fetchVersionInfo(): Promise<VersionInfoResponse> {
  const response = await fetch('/version.json', { cache: 'no-store' });
  if (!response.ok) {
    throw new AdminApiError(`Version check failed (${response.status})`, response.status);
  }
  return (await response.json()) as VersionInfoResponse;
}
