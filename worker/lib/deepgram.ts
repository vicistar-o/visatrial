export const MAX_AUDIO_BYTES = 1024 * 1024;
export const MAX_TTS_CHARS = 600;

export type TtsOfficerMode = 'standard' | 'strict' | 'hostile_trap';

interface DeepgramListenResponse {
  results?: {
    channels?: Array<{
      alternatives?: Array<{
        transcript?: string;
      }>;
    }>;
  };
}

/**
 * Formats text specifically for natural Deepgram Flux TTS pronunciation
 * while keeping on-screen captions normal (e.g. "214(b)" -> "two fourteen B").
 * Does NOT use inline `pronounce` overrides so it stays safely compatible with `speed` and `pause`.
 */
export function formatForTts(text: string): string {
  return text
    .replace(/214\s*\(?b\)?/gi, 'two fourteen B')
    .replace(/\bI-20\b/gi, 'I twenty')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateForTts(text: string, maxChars: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxChars) return cleaned;

  const sliced = cleaned.slice(0, maxChars);
  const lastSentence = Math.max(
    sliced.lastIndexOf('.'),
    sliced.lastIndexOf('?'),
    sliced.lastIndexOf('!')
  );
  if (lastSentence >= Math.floor(maxChars * 0.5)) {
    return sliced.slice(0, lastSentence + 1).trim();
  }

  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > 0) {
    return sliced.slice(0, lastSpace).trim();
  }

  return sliced.trim();
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 8192;
  let binary = '';

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

function detectAudioContentType(audioBuffer: ArrayBuffer, mimeType: string): string {
  const cleaned = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (cleaned && cleaned !== 'application/octet-stream' && cleaned.startsWith('audio/')) {
    return cleaned;
  }

  const header = new Uint8Array(audioBuffer, 0, Math.min(12, audioBuffer.byteLength));
  if (
    header.length >= 8 &&
    header[4] === 0x66 &&
    header[5] === 0x74 &&
    header[6] === 0x79 &&
    header[7] === 0x70
  ) {
    return 'audio/mp4';
  }
  if (
    header.length >= 4 &&
    header[0] === 0x1a &&
    header[1] === 0x45 &&
    header[2] === 0xdf &&
    header[3] === 0xa3
  ) {
    return 'audio/webm';
  }
  if (
    header.length >= 4 &&
    header[0] === 0x4f &&
    header[1] === 0x67 &&
    header[2] === 0x67 &&
    header[3] === 0x53
  ) {
    return 'audio/ogg';
  }

  return 'audio/webm';
}

export async function transcribeAudio(
  audioBuffer: ArrayBuffer,
  mimeType: string,
  apiKey: string
): Promise<string> {
  if (audioBuffer.byteLength > MAX_AUDIO_BYTES) {
    throw new Error(
      `Audio payload exceeds maximum allowed size of ${MAX_AUDIO_BYTES} bytes (received ${audioBuffer.byteLength} bytes)`
    );
  }

  if (audioBuffer.byteLength === 0) {
    throw new Error('Audio payload is empty');
  }

  const contentType = detectAudioContentType(audioBuffer, mimeType);
  const requestListen = (model: string) =>
    fetch(
      `https://api.deepgram.com/v1/listen?model=${encodeURIComponent(model)}&smart_format=true&filler_words=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Token ${apiKey}`,
          'Content-Type': contentType,
        },
        body: audioBuffer,
        signal: AbortSignal.timeout(12000),
      }
    );

  let response = await requestListen('nova-3');
  if (response.status === 400 || response.status === 404) {
    response = await requestListen('nova-2');
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Deepgram STT failed (${response.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as DeepgramListenResponse;
  const transcript = data.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';
  return transcript.trim();
}

async function requestDeepgramFluxSpeak(
  model: string,
  speed: number,
  text: string,
  apiKey: string
): Promise<Response> {
  const url = `https://api.deepgram.com/v2/speak?model=${encodeURIComponent(model)}&speed=${speed.toFixed(2)}&encoding=mp3`;
  return fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Token ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(12000),
  });
}

async function requestDeepgramV1Speak(
  model: string,
  text: string,
  apiKey: string
): Promise<Response> {
  const url = `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(model)}&encoding=mp3`;
  return fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Token ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(10000),
  });
}

export async function synthesizeOfficerSpeech(
  text: string,
  apiKey: string,
  options?: { officerMode?: TtsOfficerMode; speed?: number }
): Promise<string | null> {
  if (!apiKey || !text.trim()) return null;

  const spokenText = formatForTts(truncateForTts(text, MAX_TTS_CHARS));
  const mode = options?.officerMode ?? 'standard';
  const model = mode === 'hostile_trap' ? 'flux-donovan-en' : 'flux-cliff-en';
  const speed = options?.speed ?? (mode === 'hostile_trap' ? 1.0 : 0.95);

  try {
    let response = await requestDeepgramFluxSpeak(model, speed, spokenText, apiKey);

    if (response.status === 400 || response.status === 404) {
      response = await requestDeepgramFluxSpeak('flux-cliff-en', 0.95, spokenText, apiKey);
    }

    if (response.status === 400 || response.status === 404) {
      response = await requestDeepgramV1Speak('aura-2-orion-en', spokenText, apiKey);
    }

    if (!response.ok) {
      console.error(
        JSON.stringify({
          event: 'deepgram_tts_error',
          model,
          status: response.status,
        })
      );
      return null;
    }

    const audioBuffer = await response.arrayBuffer();
    if (audioBuffer.byteLength === 0) return null;

    return arrayBufferToBase64(audioBuffer);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'deepgram_tts_exception',
        model,
        message: err instanceof Error ? err.message : 'unknown error',
      })
    );
    return null;
  }
}
