import { useEffect, useState } from 'react';
import { Download, Loader2, Share2, X } from 'lucide-react';
import type { VisaType } from '../types/visatrial';
import { downloadBlob, generateVerdictSlipPng } from '../lib/slipGenerator';

interface SlipCardModalProps {
  open: boolean;
  onClose: () => void;
  statusLabel: string;
  score: number;
  verdictType: 'refused' | 'borderline' | 'approved';
  visaType: VisaType;
  flagLine: string;
  hesitationSeconds?: number;
  dateLabel?: string;
}

export function SlipCardModal({
  open,
  onClose,
  statusLabel,
  score,
  verdictType,
  visaType,
  flagLine,
  hesitationSeconds,
  dateLabel,
}: SlipCardModalProps) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let createdUrl: string | null = null;
    setBlob(null);
    setError(null);

    generateVerdictSlipPng({
      statusLabel,
      score,
      verdictType,
      visaType,
      flagLine,
      hesitationSeconds,
      dateLabel,
    })
      .then((generated) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(generated);
        setBlob(generated);
        setPreviewUrl(createdUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to generate slip.');
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [open, statusLabel, score, verdictType, visaType, flagLine, hesitationSeconds, dateLabel]);

  if (!open) return null;

  const filename = `visatrial-${visaType}-${score}.png`;

  const handleDownload = () => {
    if (!blob) return;
    downloadBlob(blob, filename);
  };

  const handleShare = async () => {
    if (!blob) return;
    setSharing(true);
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'VisaTrial — Window #4 Verdict Slip',
          text: `Readiness Score: ${score}/100 (${statusLabel})`,
        });
      } else {
        downloadBlob(blob, filename);
      }
    } catch {
      // User dismissed share sheet; ignore cleanly.
    } finally {
      setSharing(false);
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="frosted-modal fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="9:16 Verdict Slip Preview"
    >
      <div className="fade-up flex max-h-[92dvh] w-full max-w-sm flex-col overflow-hidden rounded-lg border border-[#1E2530] bg-[#11151C] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1E2530] px-4 py-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#E6EDF3]">
            9:16 VERDICT SLIP
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#8B949E] transition-colors hover:bg-[#181E27] hover:text-[#E6EDF3]"
            aria-label="Close slip preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-y-auto bg-[#090B0E] p-4">
          {error ? (
            <p className="font-mono text-xs text-[#DC2626]">{error}</p>
          ) : !previewUrl ? (
            <div className="flex flex-col items-center gap-2 py-12 font-mono text-xs text-[#8B949E]">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Rendering 1080×1920 slip...</span>
            </div>
          ) : (
            <img
              src={previewUrl}
              alt="VisaTrial 9:16 Verdict Slip"
              className="max-h-[60dvh] w-auto rounded border border-[#1E2530] object-contain shadow-lg"
            />
          )}
        </div>

        <div className="flex gap-2.5 border-t border-[#1E2530] p-4">
          <button
            type="button"
            disabled={!blob}
            onClick={handleDownload}
            className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-4 py-2.5 text-[13px] font-semibold text-[#090B0E] transition-colors hover:bg-white disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            <span>Download PNG</span>
          </button>

          {canNativeShare && (
            <button
              type="button"
              disabled={!blob || sharing}
              onClick={handleShare}
              className="flex items-center justify-center gap-2 rounded-md border border-[#1E2530] bg-[#181E27] px-4 py-2.5 text-[13px] font-medium text-[#E6EDF3] transition-colors hover:border-[#8B949E]/50 disabled:opacity-40"
            >
              <Share2 className="h-4 w-4" />
              <span>Share</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
