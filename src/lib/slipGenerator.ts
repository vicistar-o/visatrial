import { VISA_TYPE_LABEL, type VisaType } from '../types/visatrial';

export interface VerdictSlipOptions {
  statusLabel: string;
  stampLine1?: string;
  stampLine2?: string;
  score: number;
  verdictType: 'refused' | 'borderline' | 'approved';
  visaType: VisaType;
  flagLine: string;
  hesitationSeconds?: number;
  dateLabel?: string;
}

const PALETTE: Record<
  VerdictSlipOptions['verdictType'],
  { primary: string; glow: string; badgeBg: string; line1: string; line2: string }
> = {
  refused: {
    primary: '#EF4444',
    glow: 'rgba(239, 68, 68, 0.22)',
    badgeBg: 'rgba(239, 68, 68, 0.12)',
    line1: 'REFUSED',
    line2: 'SECTION 214(B)',
  },
  borderline: {
    primary: '#F59E0B',
    glow: 'rgba(245, 158, 11, 0.20)',
    badgeBg: 'rgba(245, 158, 11, 0.12)',
    line1: 'BORDERLINE',
    line2: 'HIGH RISK',
  },
  approved: {
    primary: '#10B981',
    glow: 'rgba(16, 185, 129, 0.20)',
    badgeBg: 'rgba(16, 185, 129, 0.12)',
    line1: 'APPROVED',
    line2: 'INTERVIEW PASS',
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 5,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const allLines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        allLines.push(current);
      }
      current = word;
    }
  }
  if (current) {
    allLines.push(current);
  }

  if (allLines.length <= maxLines) {
    return allLines;
  }

  const trimmed = allLines.slice(0, maxLines);
  let lastLine = trimmed[maxLines - 1].replace(/[.,;:!?—-]+$/, '');
  while (lastLine.length > 0 && ctx.measureText(`${lastLine}...`).width > maxWidth) {
    const parts = lastLine.split(' ');
    if (parts.length <= 1) {
      lastLine = lastLine.slice(0, -1);
    } else {
      parts.pop();
      lastLine = parts.join(' ').replace(/[.,;:!?—-]+$/, '');
    }
  }
  trimmed[maxLines - 1] = `${lastLine}...`;
  return trimmed;
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  fontTemplate: (size: number) => string,
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = fontTemplate(size);
    if (ctx.measureText(text).width <= maxWidth) {
      return size;
    }
    size -= 2;
  }
  return minSize;
}

export async function generateVerdictSlipPng(opts: VerdictSlipOptions): Promise<Blob> {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  const theme = PALETTE[opts.verdictType];
  const clampedScore = Math.max(0, Math.min(100, Math.round(opts.score)));
  const dateText =
    opts.dateLabel ??
    new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });

  // 1. Dark OLED embassy base background
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, width, height);

  // Subtle top radial glow
  const glow = ctx.createRadialGradient(width / 2, 520, 40, width / 2, 520, 680);
  glow.addColorStop(0, theme.glow);
  glow.addColorStop(1, 'rgba(5, 5, 7, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle consular grid texture
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Outer dossier frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 56, 64, width - 112, height - 128, 32);
  ctx.stroke();

  // Top accent bar
  ctx.fillStyle = theme.primary;
  drawRoundedRect(ctx, 56, 64, width - 112, 14, 7);
  ctx.fill();

  // 2. Dossier Header
  ctx.fillStyle = '#8E8E93';
  ctx.font = '700 26px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('CONSULAR INTERVIEW SIMULATOR', 112, 152);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('EMBASSY WINDOW #4', 112, 214);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#8E8E93';
  ctx.font = '600 25px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(dateText.toUpperCase(), width - 112, 152);

  // Visa category pill
  const visaPillText = VISA_TYPE_LABEL[opts.visaType].toUpperCase();
  ctx.font = '700 23px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  const pillWidth = ctx.measureText(visaPillText).width + 48;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  drawRoundedRect(ctx, width - 112 - pillWidth, 174, pillWidth, 48, 12);
  ctx.fill();
  ctx.fillStyle = '#F5F5F7';
  ctx.textAlign = 'center';
  ctx.fillText(visaPillText, width - 112 - pillWidth / 2, 206);

  // Divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, 268);
  ctx.lineTo(width - 112, 268);
  ctx.stroke();

  // 3. Stamped verdict badge — strictly contained inside double border, zero duplicate text
  ctx.save();
  ctx.translate(width / 2, 465);
  ctx.rotate(-0.035);

  const stampW = 740;
  const stampH = 216;
  ctx.fillStyle = theme.badgeBg;
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 7;
  drawRoundedRect(ctx, -stampW / 2, -stampH / 2, stampW, stampH, 24);
  ctx.fill();
  ctx.stroke();

  // Inner double border stamp
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -stampW / 2 + 18, -stampH / 2 + 18, stampW - 36, stampH - 36, 16);
  ctx.stroke();

  const stampLine1 = (opts.stampLine1 ?? theme.line1).toUpperCase();
  const stampLine2 = (opts.stampLine2 ?? theme.line2).toUpperCase();

  const maxStampTextWidth = stampW - 120;
  const line1Font = (size: number) =>
    `900 ${size}px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  const line1Size = fitFontSize(ctx, stampLine1, maxStampTextWidth, 78, 44, line1Font);

  ctx.textAlign = 'center';
  ctx.fillStyle = theme.primary;
  ctx.font = line1Font(line1Size);
  ctx.fillText(stampLine1, 0, 8);

  const line2Font = (size: number) =>
    `700 ${size}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  const line2Size = fitFontSize(ctx, stampLine2, maxStampTextWidth, 28, 20, line2Font);
  ctx.font = line2Font(line2Size);
  ctx.fillStyle = '#F5F5F7';
  ctx.fillText(stampLine2, 0, 58);
  ctx.restore();

  // 4. Score Gauge (Circular Arc)
  const gaugeCx = width / 2;
  const gaugeCy = 830;
  const radius = 172;

  // Track ring
  ctx.beginPath();
  ctx.arc(gaugeCx, gaugeCy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 28;
  ctx.stroke();

  // Value arc
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + (Math.PI * 2 * clampedScore) / 100;
  ctx.beginPath();
  ctx.arc(gaugeCx, gaugeCy, radius, startAngle, endAngle);
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 28;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Score text
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 118px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(`${clampedScore}%`, gaugeCx, gaugeCy + 24);

  ctx.fillStyle = '#8E8E93';
  ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText('READINESS SCORE', gaugeCx, gaugeCy + 76);

  // 5. Key Diagnostic Detail Card (5 crisp lines max, clean ellipsis if needed)
  const cardX = 112;
  const cardY = 1095;
  const cardW = width - 224;
  const cardH = 425;

  ctx.fillStyle = '#101013';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = theme.primary;
  ctx.font = '700 23px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText('PRIMARY OFFICER NOTE', cardX + 48, cardY + 62);

  ctx.fillStyle = '#F5F5F7';
  ctx.font = '600 34px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const maxNoteLines = typeof opts.hesitationSeconds === 'number' ? 4 : 5;
  const lines = wrapText(ctx, opts.flagLine, cardW - 96, maxNoteLines);
  lines.forEach((line, index) => {
    ctx.fillText(line, cardX + 48, cardY + 124 + index * 50);
  });

  if (typeof opts.hesitationSeconds === 'number') {
    ctx.fillStyle = '#8E8E93';
    ctx.font = '600 23px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.fillText(
      `HESITATION DELAY: ${opts.hesitationSeconds.toFixed(1)}S`,
      cardX + 48,
      cardY + cardH - 42,
    );
  }

  // 6. Footer Brand Stamp
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, 1620);
  ctx.lineTo(width - 112, 1620);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 58px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const brandDomain =
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    !window.location.hostname.endsWith('.workers.dev')
      ? window.location.hostname
      : 'visatrial.aliax.xyz';
  ctx.fillText(brandDomain, width / 2, 1712);

  ctx.fillStyle = '#8E8E93';
  ctx.font = '600 28px Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Practice your embassy interview before you risk your fee.', width / 2, 1766);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to export verdict slip PNG.'));
        }
      },
      'image/png',
      1.0,
    );
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
