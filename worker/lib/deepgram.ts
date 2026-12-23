export const MAX_AUDIO_BYTES = 1024 * 1024;
export const MAX_TTS_CHARS = 600;

interface DeepgramListenResponse {
  results?: {
    channels?: Array<{
      alternatives?: Array<{
        transcript?: string;
      }>;
    }>;
  };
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
  // MP4 / M4A container ('ftyp' at bytes 4..7)
  if (
    header.length >= 8 &&
    header[4] === 0x66 &&
    header[5] === 0x74 &&
    header[6] === 0x79 &&
    header[7] === 0x70
  ) {
    return 'audio/mp4';
  }
  // WebM / EBML container (0x1A 0x45 0xDF 0xA3)
  if (
    header.length >= 4 &&
    header[0] === 0x1a &&
    header[1] === 0x45 &&
    header[2] === 0xdf &&
    header[3] === 0xa3
  ) {
    return 'audio/webm';
  }
  // Ogg container ('OggS')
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

async function requestDeepgramSpeak(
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
  apiKey: string
): Promise<string | null> {
  if (!apiKey || !text.trim()) return null;

  const boundedText = truncateForTts(text, MAX_TTS_CHARS);

  try {
    let response = await requestDeepgramSpeak('aura-2-orion-en', boundedText, apiKey);

    if (response.status === 400 || response.status === 404) {
      response = await requestDeepgramSpeak('aura-orion-en', boundedText, apiKey);
    }

    if (!response.ok) {
      console.error(
        JSON.stringify({
          event: 'deepgram_tts_error',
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
        message: err instanceof Error ? err.message : 'unknown error',
      })
    );
    return null;
  }
}
