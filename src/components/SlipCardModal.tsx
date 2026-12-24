import { useEffect, useState } from 'react';
import { Download, Loader2, Share2, X } from 'lucide-react';
import type { VisaType } from '../types/visatrial';
import { downloadBlob, generateVerdictSlipPng } from '../lib/slipGenerator';

interface SlipCardModalProps {
  open: boolean;
  onClose: () => void;
  statusLabel: string;
  stampLine1?: string;
  stampLine2?: string;
  score: number;
  verdictType: 'refused' | 'borderline' | 'approved';
  visaType: VisaType;
  flagLine: string;
  hesitationSeconds?: number;
  dateLabel?: string;
  referralCode?: string;
}

export function SlipCardModal({
  open,
  onClose,
  statusLabel,
  stampLine1,
  stampLine2,
  score,
  verdictType,
  visaType,
  flagLine,
  hesitationSeconds,
  dateLabel,
  referralCode,
}: SlipCardModalProps) {
  const slipKey = `${statusLabel}|${stampLine1 ?? ''}|${stampLine2 ?? ''}|${score}|${verdictType}|${visaType}|${flagLine}|${hesitationSeconds ?? ''}|${dateLabel ?? ''}`;
  const [generated, setGenerated] = useState<{
    key: string;
    blob: Blob | null;
    previewUrl: string | null;
    error: string | null;
  } | null>(null);
  const [sharing, setSharing] = useState(false);

  const active = generated?.key === slipKey ? generated : null;
  const blob = active?.blob ?? null;
  const previewUrl = active?.previewUrl ?? null;
  const error = active?.error ?? null;

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let createdUrl: string | null = null;

    generateVerdictSlipPng({
      statusLabel,
      stampLine1,
      stampLine2,
      score,
      verdictType,
      visaType,
      flagLine,
      hesitationSeconds,
      dateLabel,
    })
      .then((nextBlob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(nextBlob);
        setGenerated({
          key: slipKey,
          blob: nextBlob,
          previewUrl: createdUrl,
          error: null,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setGenerated({
          key: slipKey,
          blob: null,
          previewUrl: null,
          error: err instanceof Error ? err.message : 'Unable to generate slip.',
        });
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [open, slipKey, statusLabel, stampLine1, stampLine2, score, verdictType, visaType, flagLine, hesitationSeconds, dateLabel]);

  if (!open) return null;

  const filename = `visatrial-${visaType}-${score}.png`;

  const handleSaveOrShare = async () => {
    if (!blob) return;
    setSharing(true);
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] }) &&
        typeof navigator.share === 'function'
      ) {
        await navigator.share({
          files: [file],
          title: 'VisaTrial · Embassy Verdict Slip',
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Verdict Slip Preview"
    >
      <div className="fade-up flex max-h-[92dvh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#101013] font-sans shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
          <span className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#F5F5F7]">
            VERDICT SLIP
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#8E8E93] transition-colors hover:bg-white/[0.06] hover:text-white"
            aria-label="Close slip preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-y-auto bg-[#050507] p-4">
          {error ? (
            <p className="text-xs text-[#EF4444]">{error}</p>
          ) : !previewUrl ? (
            <div className="flex flex-col items-center gap-2 py-12 text-xs text-[#8E8E93]">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Preparing verdict slip...</span>
            </div>
          ) : (
            <img
              src={previewUrl}
              alt="VisaTrial Verdict Slip"
              className="max-h-[60dvh] w-auto rounded-xl border border-white/[0.08] object-contain shadow-lg"
            />
          )}
        </div>

        <div className="space-y-2.5 border-t border-white/[0.08] p-4">
          <button
            type="button"
            disabled={!blob || sharing}
            onClick={handleSaveOrShare}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white px-4 text-[14.5px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            <span>Save image</span>
          </button>

          {verdictType === 'approved' && referralCode && (
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `I just scored ${score}/100 (Approved) on VisaTrial's US embassy interview simulator. Test yourself before your interview: ${
                  typeof window !== 'undefined' &&
                  window.location.hostname !== 'localhost' &&
                  window.location.hostname !== '127.0.0.1'
                    ? window.location.origin
                    : 'https://visatrial.aliax.xyz'
                }/?ref=${referralCode}`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 text-[13.5px] font-semibold text-[#10B981] transition-colors hover:bg-emerald-500/15"
            >
              <Share2 className="h-4 w-4" />
              <span>Share to WhatsApp · Earn 25%</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
