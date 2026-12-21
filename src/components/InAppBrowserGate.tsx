import { useState } from 'react';
import { Check, Copy, Keyboard, ShieldAlert } from 'lucide-react';
import type { IntakeProfile } from '../types/visatrial';
import { encodeIntakeToUrl } from '../lib/inAppBrowser';
import { LegalFooter } from './LegalFooter';

interface InAppBrowserGateProps {
  appName: 'TikTok' | 'Instagram' | 'Facebook' | null;
  intake: IntakeProfile;
  onContinueSilent: () => void;
}

export function InAppBrowserGate({
  appName,
  intake,
  onContinueSilent,
}: InAppBrowserGateProps) {
  const [copied, setCopied] = useState(false);
  const label = appName ?? 'This in-app browser';

  const handleCopy = async () => {
    const shareUrl = encodeIntakeToUrl(intake);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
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
        window.setTimeout(() => setCopied(false), 2600);
      } finally {
        document.body.removeChild(textArea);
      }
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#090B0E] text-[#E6EDF3]">
      <header className="border-b border-[#1E2530] bg-[#11151C]/90 px-4 py-3">
        <div className="mx-auto flex max-w-lg items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
          <span className="text-[#D97706]">AUDIO HARDWARE RESTRICTED</span>
          <span className="text-[#8B949E]">WINDOW #4</span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-10">
        <div className="fade-up rounded-lg border border-[#1E2530] bg-[#11151C] p-6">
          <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-md border border-[#DC2626]/40 bg-[#DC2626]/10 text-[#DC2626]">
            <ShieldAlert className="h-5 w-5" />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-[#E6EDF3]">
            {label} blocks microphones.
          </h1>

          <p className="mt-3 text-[14px] leading-relaxed text-[#8B949E]">
            Your embassy audio test needs Chrome or Safari to access your microphone and measure pause timing.
          </p>

          <div className="mt-4 rounded-md border border-[#1E2530] bg-[#090B0E] p-3.5 font-mono text-[12px] leading-relaxed text-[#E6EDF3]">
            Tap ••• top-right → Open in Chrome / Safari — or continue in Silent Typing Mode below.
          </div>

          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={handleCopy}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[#E6EDF3]/20 bg-[#E6EDF3] px-4 py-3 text-[14px] font-semibold text-[#090B0E] transition-colors hover:bg-white"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Link copied with your dossier</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy link with my progress</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onContinueSilent}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[#1E2530] bg-[#181E27] px-4 py-3 text-[14px] font-medium text-[#E6EDF3] transition-colors hover:border-[#8B949E]/50"
            >
              <Keyboard className="h-4 w-4 text-[#8B949E]" />
              <span>Continue in Silent Typing Mode</span>
            </button>
          </div>
        </div>
      </main>

      <LegalFooter />
    </div>
  );
}
