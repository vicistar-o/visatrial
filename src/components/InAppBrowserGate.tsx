import { useState } from 'react';
import { ArrowRight, Check, Copy, Mic, MicOff } from 'lucide-react';
import type { IntakeProfile } from '../types/visatrial';
import {
  encodeIntakeToUrl,
  requestMicrophoneAccess,
  type InAppName,
} from '../lib/inAppBrowser';
import { unlockAudioContext } from '../lib/audioRecorder';
import { LegalFooter } from './LegalFooter';

interface InAppBrowserGateProps {
  isInApp: boolean;
  appName: InAppName | null;
  intake: IntakeProfile;
  onContinueSilent: () => void;
  onRetryVoice: () => void;
}

export function InAppBrowserGate({
  isInApp,
  appName,
  intake,
  onContinueSilent,
  onRetryVoice,
}: InAppBrowserGateProps) {
  const [copied, setCopied] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);

  const isStandardBrowser = !isInApp;
  const hostLabel = appName ?? 'This app';

  const handleCopy = async () => {
    const shareUrl = encodeIntakeToUrl(intake);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      const textArea = document.createElement('textarea');
      textArea.value = shareUrl;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      } finally {
        document.body.removeChild(textArea);
      }
    }
  };

  const handleRetryMic = async () => {
    setRetrying(true);
    setRetryFailed(false);
    try {
      await unlockAudioContext();
      const granted = await requestMicrophoneAccess(5000);
      if (granted) {
        onRetryVoice();
      } else {
        setRetryFailed(true);
      }
    } catch {
      setRetryFailed(true);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#050507] font-sans text-[#F5F5F7]">
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.12]" />

      <header className="relative z-10 border-b border-white/[0.06] bg-[#050507]/95 px-5 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between text-[11px] font-medium uppercase tracking-[0.12em] md:max-w-xl">
          <span className="text-[#F59E0B]/90">MIC ACCESS BLOCKED</span>
          <span className="font-mono text-[#8E8E93]">WINDOW 4</span>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-8 md:max-w-xl md:py-12">
        <div className="fade-up rounded-2xl border border-white/[0.09] bg-[#101013] p-6 shadow-[0_20px_50px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.06)] md:p-8">
          <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-red-500/30 bg-red-950/40 text-[#EF4444]">
            <MicOff className="h-5 w-5" />
          </div>

          <h1 className="text-[26px] leading-[1.12] font-bold tracking-[-0.03em] text-white sm:text-[28px]">
            {isStandardBrowser
              ? 'Microphone access is blocked.'
              : `${hostLabel} blocked your mic.`}
          </h1>

          <p className="mt-3 text-[14.5px] leading-[1.5] text-[#A1A1AA]">
            {isStandardBrowser
              ? 'Allow microphone access in your browser bar to speak, or jump straight into Typing Mode below.'
              : "You can start your embassy test right now using Typing Mode (you'll still hear the officer), or open this link in Chrome/Safari to use your voice."}
          </p>

          <div className="mt-6 space-y-3">
            {/* Primary CTA: Keep paid traffic inside the funnel immediately */}
            <button
              type="button"
              onClick={onContinueSilent}
              className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
            >
              <span>Continue in Typing Mode now</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>

            {/* Secondary CTA: Copy link (in-app) or Retry mic (standard browser) */}
            {isStandardBrowser ? (
              <button
                type="button"
                disabled={retrying}
                onClick={handleRetryMic}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-[#16161A] px-4 text-[14px] font-medium text-[#E4E4E7] transition-all hover:border-white/20 active:scale-[0.98] disabled:opacity-60"
              >
                <Mic className="h-4 w-4 text-[#A1A1AA]" />
                <span>{retrying ? 'Checking microphone...' : 'Retry microphone access'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCopy}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-[#16161A] px-4 text-[14px] font-medium text-[#E4E4E7] transition-all hover:border-white/20 active:scale-[0.98]"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[#10B981]" />
                    <span className="text-[#10B981]">Copied! Paste in Chrome or Safari</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0 text-[#A1A1AA]" />
                    <span className="whitespace-nowrap">Copy link for browser (Voice)</span>
                  </>
                )}
              </button>
            )}
          </div>

          {retryFailed && isStandardBrowser && (
            <p className="mt-3 text-center text-[12.5px] leading-snug text-amber-300/90">
              Still blocked. Tap the lock or mic icon in your address bar to allow access, or use Typing Mode above.
            </p>
          )}

          {!isStandardBrowser && (
            <p className="mt-4 text-center text-[12.5px] leading-snug text-[#8E8E93]">
              Tip: Tap ••• in the top corner and choose Open in Browser to use voice.
            </p>
          )}
        </div>
      </main>

      <LegalFooter />
    </div>
  );
}
