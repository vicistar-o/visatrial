import type {
  ChannelMode,
  CurrencyCode,
  DashboardData,
  FreeTurnResult,
  GeoPricing,
  InputMode,
  IntakeProfile,
  InterviewTurnResponse,
  OfficerMode,
  PaymentInitResponse,
  PaymentVerifyResponse,
  PlanType,
  SessionSummary,
} from '../types/visatrial';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseError(response: Response): Promise<ApiError> {
  const fallback = `Request failed (${response.status})`;
  try {
    const text = await response.text();
    if (!text) {
      return new ApiError(fallback, response.status);
    }
    try {
      const json: unknown = JSON.parse(text);
      if (typeof json === 'object' && json !== null) {
        const record = json as Record<string, unknown>;
        const message =
          typeof record.error === 'string'
            ? record.error
            : typeof record.message === 'string'
              ? record.message
              : fallback;
        const code = typeof record.code === 'string' ? record.code : undefined;
        return new ApiError(message, response.status, code);
      }
    } catch {
      return new ApiError(text.slice(0, 200), response.status);
    }
    return new ApiError(fallback, response.status);
  } catch {
    return new ApiError(fallback, response.status);
  }
}

async function requestJson<T>(url: string, init?: Parameters<typeof fetch>[1]): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw await parseError(response);
  }
  return (await response.json()) as T;
}

function audioFilename(blob: Blob, prefix: string): string {
  return blob.type.includes('mp4') ? `${prefix}.mp4` : `${prefix}.webm`;
}

export function fetchGeoPricing(): Promise<GeoPricing> {
  return requestJson<GeoPricing>('/api/geo');
}

export function submitLead(payload: {
  email: string;
  anonymousSessionId?: string;
  intake?: IntakeProfile | null;
  riskFlag?: string | null;
  appointmentWindow?: string | null;
}): Promise<{ ok: boolean; leadId: string }> {
  return requestJson<{ ok: boolean; leadId: string }>('/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function initPayment(payload: {
  email: string;
  plan: PlanType;
  currency: CurrencyCode;
  channelMode?: ChannelMode;
  anonymousSessionId: string;
  intake: IntakeProfile;
  refCode?: string | null;
  sessionId?: string | null;
}): Promise<PaymentInitResponse> {
  return requestJson<PaymentInitResponse>('/api/payments/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function verifyPayment(reference: string): Promise<PaymentVerifyResponse> {
  return requestJson<PaymentVerifyResponse>('/api/payments/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference }),
  });
}

export function resumeQ4(payload: {
  sessionId: string;
  email: string;
  inputMode: InputMode;
  intake: IntakeProfile;
  q1ToQ3Transcripts: FreeTurnResult[];
  q3Audio?: Blob | null;
}): Promise<InterviewTurnResponse> {
  const form = new FormData();
  form.append('sessionId', payload.sessionId);
  form.append('email', payload.email);
  form.append('inputMode', payload.inputMode);
  form.append('intake', JSON.stringify(payload.intake));
  form.append('q1ToQ3Transcripts', JSON.stringify(payload.q1ToQ3Transcripts));
  if (payload.q3Audio && payload.q3Audio.size > 0) {
    form.append('q3Audio', payload.q3Audio, audioFilename(payload.q3Audio, 'q3'));
  }

  return requestJson<InterviewTurnResponse>('/api/interview/resume-q4', {
    method: 'POST',
    body: form,
  });
}

export function startFullInterview(payload: {
  email: string;
  officerMode: OfficerMode;
  inputMode: InputMode;
  intake: IntakeProfile;
  anonymousSessionId: string;
}): Promise<InterviewTurnResponse> {
  return requestJson<InterviewTurnResponse>('/api/interview/start-full', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function submitInterviewTurn(payload: {
  sessionId: string;
  email: string;
  inputMode: InputMode;
  hesitationSeconds: number;
  durationSeconds: number;
  typedText?: string;
  audio?: Blob | null;
}): Promise<InterviewTurnResponse> {
  if (payload.inputMode === 'silent' || !payload.audio || payload.audio.size === 0) {
    return requestJson<InterviewTurnResponse>('/api/interview/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: payload.sessionId,
        email: payload.email,
        inputMode: payload.inputMode,
        hesitationSeconds: payload.hesitationSeconds,
        durationSeconds: payload.durationSeconds,
        typedText: payload.typedText ?? '',
      }),
    });
  }

  const form = new FormData();
  form.append('sessionId', payload.sessionId);
  form.append('email', payload.email);
  form.append('inputMode', payload.inputMode);
  form.append('hesitationSeconds', String(payload.hesitationSeconds));
  form.append('durationSeconds', String(payload.durationSeconds));
  if (payload.typedText) {
    form.append('typedText', payload.typedText);
  }
  form.append('audio', payload.audio, audioFilename(payload.audio, 'turn'));

  return requestJson<InterviewTurnResponse>('/api/interview/turn', {
    method: 'POST',
    body: form,
  });
}

export function fetchInterviewSession(
  sessionId: string,
  email?: string,
): Promise<SessionSummary> {
  const query = email ? `?email=${encodeURIComponent(email)}` : '';
  return requestJson<SessionSummary>(`/api/interview/${encodeURIComponent(sessionId)}${query}`);
}

export function fetchDashboard(email: string): Promise<DashboardData> {
  return requestJson<DashboardData>(`/api/dashboard?email=${encodeURIComponent(email)}`);
}

export function requestMagicLink(email: string): Promise<{ ok: boolean; token?: string }> {
  return requestJson<{ ok: boolean; token?: string }>('/api/auth/magic-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
}

export function verifyMagicLink(
  email: string,
  token: string,
): Promise<{ verified: boolean; email?: string }> {
  return requestJson<{ verified: boolean; email?: string }>(
    `/api/auth/verify-magic?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`,
  );
}
