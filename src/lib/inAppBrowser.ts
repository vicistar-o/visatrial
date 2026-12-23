import type {
  AppointmentWindow,
  BiggestWorry,
  IntakeProfile,
  MaritalStatus,
  MoneyStakes,
  SponsorType,
  TravelHistory,
  VisaType,
  WorkStatus,
} from '../types/visatrial';

export type InAppName = 'TikTok' | 'Instagram' | 'Facebook' | 'Snapchat' | 'This app';

export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: InAppName | null;
}

const VALID_VISA_TYPES = new Set<VisaType>(['f1', 'b1b2', 'j1']);
const VALID_SPONSORS = new Set<SponsorType>(['myself', 'parents', 'relative', 'org']);
const VALID_MARITAL = new Set<MaritalStatus>(['single_under_30', 'single_30_plus', 'married_kids']);
const VALID_WORK = new Set<WorkStatus>(['unemployed_student', 'employed_under_2y', 'established_2y_plus']);
const VALID_TRAVEL = new Set<TravelHistory>(['never', 'regional', 'western']);
const VALID_APPOINTMENT = new Set<AppointmentWindow>([
  'within_7_days',
  'this_month',
  '1_to_3_months',
  'just_planning',
]);
const VALID_MONEY = new Set<MoneyStakes>(['185', '535', '1000_plus']);
const VALID_WORRY = new Set<BiggestWorry>(['freezing', 'rehearsed', 'sponsor', 'return_ties']);

export function detectInAppBrowser(ua?: string): InAppBrowserInfo {
  const userAgent =
    ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');

  if (!userAgent) {
    return { isInApp: false, appName: null };
  }

  if (/TikTok|Bytedance|musical_ly|ByteLocale/i.test(userAgent)) {
    return { isInApp: true, appName: 'TikTok' };
  }

  if (/Instagram/i.test(userAgent)) {
    return { isInApp: true, appName: 'Instagram' };
  }

  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(userAgent)) {
    return { isInApp: true, appName: 'Facebook' };
  }

  if (/Snapchat/i.test(userAgent)) {
    return { isInApp: true, appName: 'Snapchat' };
  }

  if (
    /WhatsApp|Twitter|Line\/|LinkedInApp|Telegram|; wv\)/i.test(userAgent) ||
    /(iPhone|iPod|iPad)(?!.*Safari)/i.test(userAgent)
  ) {
    return { isInApp: true, appName: 'This app' };
  }

  return { isInApp: false, appName: null };
}

export async function requestMicrophoneAccess(timeoutMs = 5000): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return false;
  }

  let timeoutId: number | null = null;
  try {
    const stream = await Promise.race<MediaStream>([
      navigator.mediaDevices.getUserMedia({ audio: true }),
      new Promise<MediaStream>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          reject(new Error('Microphone permission request timed out.'));
        }, timeoutMs);
      }),
    ]);

    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore stop errors on test stream
      }
    }
    return true;
  } catch {
    return false;
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const paddingLength = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(paddingLength);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeIntakeToUrl(intake: IntakeProfile): string {
  const json = JSON.stringify(intake);
  const utf8Bytes = new TextEncoder().encode(json);
  const encoded = bytesToBase64Url(utf8Bytes);

  if (typeof window === 'undefined') {
    return `?vt=${encodeURIComponent(encoded)}`;
  }

  const url = new URL('/', window.location.origin);
  url.searchParams.set('vt', encoded);
  return url.toString();
}

function isValidIntakeObject(value: unknown): value is IntakeProfile {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;

  if (typeof obj.visaType !== 'string' || !VALID_VISA_TYPES.has(obj.visaType as VisaType)) {
    return false;
  }
  if (typeof obj.priorRefusal !== 'boolean') {
    return false;
  }
  if (typeof obj.sponsor !== 'string' || !VALID_SPONSORS.has(obj.sponsor as SponsorType)) {
    return false;
  }
  if (
    typeof obj.maritalStatus !== 'string' ||
    !VALID_MARITAL.has(obj.maritalStatus as MaritalStatus)
  ) {
    return false;
  }
  if (typeof obj.workStatus !== 'string' || !VALID_WORK.has(obj.workStatus as WorkStatus)) {
    return false;
  }
  if (typeof obj.travelHistory !== 'string' || !VALID_TRAVEL.has(obj.travelHistory as TravelHistory)) {
    return false;
  }
  if (
    typeof obj.appointmentWindow !== 'string' ||
    !VALID_APPOINTMENT.has(obj.appointmentWindow as AppointmentWindow)
  ) {
    return false;
  }
  if (typeof obj.moneyStakes !== 'string' || !VALID_MONEY.has(obj.moneyStakes as MoneyStakes)) {
    return false;
  }
  if (typeof obj.biggestWorry !== 'string' || !VALID_WORRY.has(obj.biggestWorry as BiggestWorry)) {
    return false;
  }
  if (obj.country !== undefined && typeof obj.country !== 'string') {
    return false;
  }

  return true;
}

export function decodeIntakeFromUrl(search?: string): IntakeProfile | null {
  try {
    const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
    if (!query) {
      return null;
    }
    const params = new URLSearchParams(query);
    const raw = params.get('vt') || params.get('p');
    if (!raw) {
      return null;
    }
    const bytes = base64UrlToBytes(raw);
    const json = new TextDecoder().decode(bytes);
    const parsed: unknown = JSON.parse(json);
    if (!isValidIntakeObject(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
