import type { FreeTurnResult } from '../types/visatrial';
import { analyzeTranscriptText } from './routing';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface WindowWithAudioApis extends Window {
  webkitAudioContext?: typeof AudioContext;
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export interface RecordingResult {
  blob: Blob;
  mimeType: string;
  transcript: string;
  hesitationSeconds: number;
  speakingDurationSeconds: number;
  hasRealVoice: boolean;
  fillerCount: number;
  fillersFound: string[];
  dangerWordsFound: string[];
  wordCount: number;
  avgRms: number;
  peakRms: number;
  midPauseCount: number;
}

export interface InterviewRecorderOptions {
  maxDurationSeconds?: number;
  rmsThreshold?: number;
  onLevel?: (level: number) => void;
  onAutoStop?: (result: RecordingResult) => void;
  onTranscript?: (text: string) => void;
}

let sharedAudioContext: AudioContext | null = null;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithAudioApis;
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

export async function unlockAudioContext(): Promise<void> {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) {
    return;
  }
  try {
    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new Ctor();
    }
    if (sharedAudioContext.state === 'suspended') {
      await sharedAudioContext.resume();
    }
    // Play a 1-sample silent buffer to satisfy iOS Safari gesture unlocking
    const buffer = sharedAudioContext.createBuffer(1, 1, 22050);
    const source = sharedAudioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(sharedAudioContext.destination);
    source.start(0);
  } catch {
    // Graceful degradation on restricted browsers
  }
}

export function getSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/mp4';
  }
  return MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
}

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithAudioApis;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function computeRms(data: Uint8Array<ArrayBuffer>): number {
  let sumSquares = 0;
  for (let i = 0; i < data.length; i++) {
    const normalized = (data[i] - 128) / 128;
    sumSquares += normalized * normalized;
  }
  return Math.sqrt(sumSquares / data.length);
}

export class InterviewRecorder {
  private readonly maxDurationSeconds: number;
  private readonly rmsThreshold: number;
  private readonly onLevel?: (level: number) => void;
  private readonly onAutoStop?: (result: RecordingResult) => void;
  private readonly onTranscript?: (text: string) => void;

  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recognition: SpeechRecognitionLike | null = null;
  private chunks: Blob[] = [];
  private mimeType: string = 'audio/webm';
  private isRecording = false;
  private stopPromise: Promise<RecordingResult> | null = null;

  private startTimeMs = 0;
  private lastSampleMs = 0;
  private firstVoiceMs: number | null = null;
  private activeSpeechMs = 0;
  private nonSilentMs = 0;
  private speechRmsSum = 0;
  private speechRmsCount = 0;
  private peakRms = 0;
  private inSilenceGapMs = 0;
  private midPauseCount = 0;
  private finalizedTranscript = '';
  private interimTranscript = '';
  private autoStopTimer: ReturnType<typeof setTimeout> | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private stopResolve: ((value: RecordingResult) => void) | null = null;

  constructor(options: InterviewRecorderOptions = {}) {
    this.maxDurationSeconds = options.maxDurationSeconds ?? 30;
    this.rmsThreshold = options.rmsThreshold ?? 0.035;
    this.onLevel = options.onLevel;
    this.onAutoStop = options.onAutoStop;
    this.onTranscript = options.onTranscript;
  }

  public get active(): boolean {
    return this.isRecording;
  }

  public async start(): Promise<void> {
    if (this.isRecording) {
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone recording is not supported in this browser.');
    }

    this.chunks = [];
    this.firstVoiceMs = null;
    this.activeSpeechMs = 0;
    this.nonSilentMs = 0;
    this.speechRmsSum = 0;
    this.speechRmsCount = 0;
    this.peakRms = 0;
    this.inSilenceGapMs = 0;
    this.midPauseCount = 0;
    this.finalizedTranscript = '';
    this.interimTranscript = '';
    this.stopPromise = null;
    this.mimeType = getSupportedMimeType();

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.stream = stream;

    try {
      const Ctor = getAudioContextConstructor();
      if (Ctor) {
        if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
          this.audioCtx = sharedAudioContext;
        } else {
          this.audioCtx = new Ctor();
          sharedAudioContext = this.audioCtx;
        }
        if (this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume();
        }
        this.sourceNode = this.audioCtx.createMediaStreamSource(stream);
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.sourceNode.connect(this.analyser);
      }
    } catch {
      this.analyser = null;
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: this.mimeType,
        audioBitsPerSecond: 32000,
      });
    } catch {
      recorder = new MediaRecorder(stream, {
        audioBitsPerSecond: 32000,
      });
      if (recorder.mimeType) {
        this.mimeType = recorder.mimeType;
      }
    }

    this.mediaRecorder = recorder;
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    const now = performance.now();
    this.startTimeMs = now;
    this.lastSampleMs = now;
    this.isRecording = true;

    recorder.start(250);
    this.startLevelMeter();
    this.startSpeechRecognition();

    this.autoStopTimer = setTimeout(() => {
      if (this.isRecording) {
        void this.stop().then((result) => {
          this.onAutoStop?.(result);
        });
      }
    }, this.maxDurationSeconds * 1000);
  }

  private startLevelMeter(): void {
    if (!this.analyser) {
      return;
    }
    const analyser = this.analyser;
    const bufferLength = analyser.fftSize;
    const dataArray = new Uint8Array(new ArrayBuffer(bufferLength));

    this.meterTimer = setInterval(() => {
      if (!this.isRecording) {
        return;
      }
      analyser.getByteTimeDomainData(dataArray);
      const rms = computeRms(dataArray);
      const now = performance.now();
      const deltaMs = Math.max(0, Math.min(250, now - this.lastSampleMs));
      this.lastSampleMs = now;

      if (rms > this.peakRms) {
        this.peakRms = rms;
      }

      if (rms >= 0.015) {
        this.speechRmsSum += rms;
        this.speechRmsCount += 1;
      }

      if (rms >= this.rmsThreshold) {
        if (this.firstVoiceMs === null) {
          this.firstVoiceMs = now;
        } else if (this.inSilenceGapMs >= 900) {
          this.midPauseCount += 1;
        }
        this.inSilenceGapMs = 0;
        this.activeSpeechMs += deltaMs;
        this.nonSilentMs += deltaMs;
      } else if (rms >= this.rmsThreshold * 0.65) {
        if (this.firstVoiceMs !== null && this.inSilenceGapMs >= 900) {
          this.midPauseCount += 1;
        }
        this.inSilenceGapMs = 0;
        this.nonSilentMs += deltaMs;
      } else if (this.firstVoiceMs !== null) {
        this.inSilenceGapMs += deltaMs;
      }

      const normalizedLevel = Math.min(1, rms / 0.2);
      this.onLevel?.(normalizedLevel);
    }, 50);
  }

  private startSpeechRecognition(): void {
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      return;
    }
    try {
      const recognition = new RecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalized = this.finalizedTranscript;

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalized += `${finalized ? ' ' : ''}${text.trim()}`;
          } else {
            interim += `${interim ? ' ' : ''}${text.trim()}`;
          }
        }

        this.finalizedTranscript = finalized.trim();
        this.interimTranscript = interim.trim();
        const combined = this.getCombinedTranscript();
        if (combined) {
          this.onTranscript?.(combined);
        }
      };

      recognition.onerror = () => {
        // Ignore recognition failures gracefully; audio blob remains valid for backend STT
      };

      recognition.start();
      this.recognition = recognition;
    } catch {
      this.recognition = null;
    }
  }

  private getCombinedTranscript(): string {
    return `${this.finalizedTranscript} ${this.interimTranscript}`.trim().replace(/\s+/g, ' ');
  }

  public stop(): Promise<RecordingResult> {
    if (this.stopPromise) {
      return this.stopPromise;
    }

    if (!this.isRecording) {
      const emptyBlob = new Blob([], { type: this.mimeType });
      return Promise.resolve({
        blob: emptyBlob,
        mimeType: this.mimeType,
        transcript: '',
        hesitationSeconds: 0,
        speakingDurationSeconds: 0,
        hasRealVoice: false,
        fillerCount: 0,
        fillersFound: [],
        dangerWordsFound: [],
        wordCount: 0,
        avgRms: 0,
        peakRms: 0,
        midPauseCount: 0,
      });
    }

    this.isRecording = false;
    const elapsedSeconds = Math.min(
      this.maxDurationSeconds,
      Math.max(0, (performance.now() - this.startTimeMs) / 1000),
    );

    if (this.autoStopTimer !== null) {
      clearTimeout(this.autoStopTimer);
      this.autoStopTimer = null;
    }

    if (this.meterTimer !== null) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }

    this.onLevel?.(0);

    if (this.recognition) {
      try {
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.stop();
      } catch {
        // Ignore stop errors on browsers that already ended recognition
      }
      this.recognition = null;
    }

    const finalize = (): RecordingResult => {
      const actualMime = this.mediaRecorder?.mimeType || this.mimeType || 'audio/webm';
      const blob = new Blob(this.chunks, { type: actualMime });
      const transcript = this.getCombinedTranscript();
      const analysis = analyzeTranscriptText(transcript);

      const hesitationSeconds =
        this.firstVoiceMs !== null
          ? Number(Math.max(0, (this.firstVoiceMs - this.startTimeMs) / 1000).toFixed(1))
          : Number(elapsedSeconds.toFixed(1));
      const speakingDurationSeconds = Number(elapsedSeconds.toFixed(1));
      const activeSpeechSeconds = this.activeSpeechMs / 1000;
      const nonSilentSeconds = this.nonSilentMs / 1000;
      const hasRealVoice = activeSpeechSeconds >= 2.0 || nonSilentSeconds >= 1.5;
      const avgRms =
        this.speechRmsCount > 0
          ? Number((this.speechRmsSum / this.speechRmsCount).toFixed(4))
          : 0;
      const peakRms = Number(this.peakRms.toFixed(4));
      const midPauseCount = this.midPauseCount;

      this.cleanupResources();

      return {
        blob,
        mimeType: actualMime,
        transcript,
        hesitationSeconds,
        speakingDurationSeconds,
        hasRealVoice,
        fillerCount: analysis.fillerCount,
        fillersFound: analysis.fillersFound,
        dangerWordsFound: analysis.dangerWordsFound,
        wordCount: analysis.wordCount,
        avgRms,
        peakRms,
        midPauseCount,
      };
    };

    const recorder = this.mediaRecorder;
    if (!recorder || recorder.state === 'inactive') {
      const result = finalize();
      this.stopPromise = Promise.resolve(result);
      return this.stopPromise;
    }

    this.stopPromise = new Promise<RecordingResult>((resolve) => {
      this.stopResolve = resolve;
      let settled = false;

      const complete = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        const result = finalize();
        this.stopResolve = null;
        resolve(result);
      };

      recorder.addEventListener('stop', complete, { once: true });
      try {
        recorder.stop();
      } catch {
        complete();
      }

      // Safety fallback in case a mobile WebView never fires `stop`
      setTimeout(complete, 600);
    });

    return this.stopPromise;
  }

  public cancel(): void {
    this.isRecording = false;
    if (this.autoStopTimer !== null) {
      clearTimeout(this.autoStopTimer);
      this.autoStopTimer = null;
    }
    if (this.meterTimer !== null) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.cleanupResources();
    this.onLevel?.(0);
    if (this.stopResolve) {
      this.stopResolve = null;
    }
  }

  private cleanupResources(): void {
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    this.analyser = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.stream = null;
    }
    this.mediaRecorder = null;
  }
}

export function buildFreeTurnResult(params: {
  turnNumber: 1 | 2 | 3;
  clipId: FreeTurnResult['clipId'];
  questionText: string;
  inputMode: FreeTurnResult['inputMode'];
  recording?: RecordingResult;
  typedText?: string;
  hesitationSeconds?: number;
  speakingDurationSeconds?: number;
}): FreeTurnResult {
  if (params.inputMode === 'silent') {
    const transcript = (params.typedText ?? '').trim();
    const analysis = analyzeTranscriptText(transcript);
    return {
      turnNumber: params.turnNumber,
      clipId: params.clipId,
      questionText: params.questionText,
      transcript,
      hesitationSeconds: Number((params.hesitationSeconds ?? 0).toFixed(1)),
      speakingDurationSeconds: Number((params.speakingDurationSeconds ?? 0).toFixed(1)),
      hasRealVoice: false,
      fillerCount: analysis.fillerCount,
      fillersFound: analysis.fillersFound,
      dangerWordsFound: analysis.dangerWordsFound,
      wordCount: analysis.wordCount,
      inputMode: 'silent',
    };
  }

  const rec = params.recording;
  return {
    turnNumber: params.turnNumber,
    clipId: params.clipId,
    questionText: params.questionText,
    transcript: rec?.transcript ?? '',
    hesitationSeconds: rec?.hesitationSeconds ?? 0,
    speakingDurationSeconds: rec?.speakingDurationSeconds ?? 0,
    hasRealVoice: rec?.hasRealVoice ?? false,
    fillerCount: rec?.fillerCount ?? 0,
    fillersFound: rec?.fillersFound ?? [],
    dangerWordsFound: rec?.dangerWordsFound ?? [],
    wordCount: rec?.wordCount ?? 0,
    inputMode: 'voice',
    avgRms: rec?.avgRms,
    peakRms: rec?.peakRms,
    midPauseCount: rec?.midPauseCount,
  };
}

const KEYBOARD_FX_CLIPS = [
  '/audio/fx_keyboard.mp3',
  '/audio/fx_keyboard_2.mp3',
  '/audio/fx_keyboard_3.mp3',
  '/audio/fx_keyboard_4.mp3',
] as const;

export class EmbassyAudioPlayer {
  private muted = false;
  private activeAudio: HTMLAudioElement | null = null;
  private ambienceAudio: HTMLAudioElement | null = null;
  private fxAudio: HTMLAudioElement | null = null;
  private lastKeyboardIdx = -1;
  private blobUrl: string | null = null;
  private blobCutTimer: ReturnType<typeof setTimeout> | null = null;
  private ambienceVolume = 0.1;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ambienceAudio) {
      this.ambienceAudio.muted = muted;
      this.ambienceAudio.volume = muted ? 0 : this.ambienceVolume;
    }
    if (this.activeAudio) {
      this.activeAudio.muted = muted;
    }
    if (this.fxAudio) {
      this.fxAudio.muted = muted;
    }
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public async startAmbience(src = '/audio/fx_embassy_room.mp3', volume = 0.1): Promise<void> {
    if (typeof Audio === 'undefined') {
      return;
    }
    this.ambienceVolume = volume;
    if (!this.ambienceAudio) {
      const audio = new Audio(src);
      audio.loop = true;
      audio.preload = 'auto';
      this.ambienceAudio = audio;
    }
    this.ambienceAudio.muted = this.muted;
    this.ambienceAudio.volume = this.muted ? 0 : volume;
    try {
      if (this.ambienceAudio.paused) {
        await this.ambienceAudio.play();
      }
    } catch {
      // Autoplay may be deferred until next user gesture
    }
  }

  public stopAmbience(): void {
    if (this.ambienceAudio) {
      try {
        this.ambienceAudio.pause();
        this.ambienceAudio.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  private pickKeyboardClip(): string {
    if (KEYBOARD_FX_CLIPS.length <= 1) {
      return KEYBOARD_FX_CLIPS[0];
    }
    let idx = Math.floor(Math.random() * KEYBOARD_FX_CLIPS.length);
    if (idx === this.lastKeyboardIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * (KEYBOARD_FX_CLIPS.length - 1))) % KEYBOARD_FX_CLIPS.length;
    }
    this.lastKeyboardIdx = idx;
    return KEYBOARD_FX_CLIPS[idx];
  }

  public async playKeyboardFx(src?: string, volume = 0.45): Promise<void> {
    if (typeof Audio === 'undefined' || this.muted) {
      return;
    }
    const chosenSrc = src ?? this.pickKeyboardClip();
    try {
      if (!this.fxAudio) {
        this.fxAudio = new Audio(chosenSrc);
        this.fxAudio.preload = 'auto';
      } else {
        this.fxAudio.pause();
        this.fxAudio.currentTime = 0;
        if (!this.fxAudio.src.endsWith(chosenSrc)) {
          this.fxAudio.src = chosenSrc;
        }
      }
      this.fxAudio.playbackRate = src ? 1 : 0.95 + Math.random() * 0.1;
      this.fxAudio.volume = volume;
      this.fxAudio.muted = this.muted;
      await this.fxAudio.play();
    } catch {
      // Non-critical effect
    }
  }

  public async playClip(src: string): Promise<void> {
    if (typeof Audio === 'undefined' || this.muted) {
      return;
    }
    this.stopActive();
    await this.playSource(src);
  }

  public async playBase64Mp3(base64: string | null, fallbackText?: string): Promise<void> {
    if (this.muted) {
      return;
    }
    this.stopActive();

    if (base64 && typeof Audio !== 'undefined') {
      const cleaned = base64.replace(/^data:audio\/[^;]+;base64,/, '').trim();
      const src = `data:audio/mp3;base64,${cleaned}`;
      try {
        await this.playSource(src);
        return;
      } catch {
        // Fall through to speechSynthesis fallback
      }
    }

    if (fallbackText) {
      await this.speakFallback(fallbackText);
    }
  }

  public async playBlob(blob: Blob, maxSeconds?: number): Promise<void> {
    if (typeof Audio === 'undefined' || typeof URL === 'undefined' || this.muted) {
      return;
    }
    this.stopActive();

    const url = URL.createObjectURL(blob);
    this.blobUrl = url;

    await new Promise<void>((resolve) => {
      const audio = new Audio(url);
      audio.muted = this.muted;
      this.activeAudio = audio;

      let settled = false;
      const done = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        if (this.blobCutTimer !== null) {
          clearTimeout(this.blobCutTimer);
          this.blobCutTimer = null;
        }
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        this.revokeBlobUrl();
        resolve();
      };

      audio.addEventListener('ended', done, { once: true });
      audio.addEventListener('error', done, { once: true });

      if (maxSeconds && maxSeconds > 0) {
        this.blobCutTimer = setTimeout(() => {
          try {
            audio.pause();
          } catch {
            // ignore
          }
          done();
        }, maxSeconds * 1000);
      }

      audio.play().catch(done);
    });
  }

  public speakFallback(text: string): Promise<void> {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'en-US';
        utterance.rate = 0.98;
        utterance.pitch = 0.88;

        const voices = window.speechSynthesis.getVoices();
        const preferred = voices.find(
          (v) => v.lang.toLowerCase().startsWith('en-us') && /male|david|mark|daniel|guy|orion/i.test(v.name),
        ) ?? voices.find((v) => v.lang.toLowerCase().startsWith('en-us'));
        if (preferred) {
          utterance.voice = preferred;
        }

        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        window.speechSynthesis.speak(utterance);
      } catch {
        resolve();
      }
    });
  }

  private playSource(src: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const audio = new Audio(src);
      audio.muted = this.muted;
      audio.preload = 'auto';
      this.activeAudio = audio;

      // Subtle embassy intercom glass filter (~280Hz highpass + ~3800Hz lowpass)
      // applied consistently to both free Q1-Q3 MP3s and live paid Flux TTS audio.
      let filterSource: MediaElementAudioSourceNode | null = null;
      let highpass: BiquadFilterNode | null = null;
      let lowpass: BiquadFilterNode | null = null;
      let gain: GainNode | null = null;
      try {
        const Ctor = getAudioContextConstructor();
        if (Ctor) {
          if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
            sharedAudioContext = new Ctor();
          }
          if (sharedAudioContext.state === 'running') {
            filterSource = sharedAudioContext.createMediaElementSource(audio);
            highpass = sharedAudioContext.createBiquadFilter();
            highpass.type = 'highpass';
            highpass.frequency.value = 280;
            highpass.Q.value = 0.7;

            lowpass = sharedAudioContext.createBiquadFilter();
            lowpass.type = 'lowpass';
            lowpass.frequency.value = 3800;
            lowpass.Q.value = 0.7;

            gain = sharedAudioContext.createGain();
            gain.gain.value = 1.08;

            filterSource.connect(highpass);
            highpass.connect(lowpass);
            lowpass.connect(gain);
            gain.connect(sharedAudioContext.destination);
          }
        }
      } catch {
        // Fallback silently to unfiltered HTMLAudioElement playback
        filterSource = null;
      }

      let settled = false;
      const cleanup = (): void => {
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        try {
          filterSource?.disconnect();
          highpass?.disconnect();
          lowpass?.disconnect();
          gain?.disconnect();
        } catch {
          // ignore disconnect errors
        }
      };

      audio.addEventListener(
        'ended',
        () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        },
        { once: true },
      );

      audio.addEventListener(
        'error',
        () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error(`Audio playback failed for ${src.slice(0, 48)}`));
        },
        { once: true },
      );

      audio.play().catch((err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error('Audio playback rejected'));
      });
    });
  }

  private revokeBlobUrl(): void {
    if (this.blobUrl) {
      try {
        URL.revokeObjectURL(this.blobUrl);
      } catch {
        // ignore
      }
      this.blobUrl = null;
    }
  }

  public stopActive(): void {
    if (this.blobCutTimer !== null) {
      clearTimeout(this.blobCutTimer);
      this.blobCutTimer = null;
    }
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
    this.revokeBlobUrl();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  public stopAll(): void {
    this.stopActive();
    this.stopAmbience();
    if (this.fxAudio) {
      try {
        this.fxAudio.pause();
        this.fxAudio.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  public dispose(): void {
    this.stopAll();
    this.ambienceAudio = null;
    this.fxAudio = null;
  }
}
