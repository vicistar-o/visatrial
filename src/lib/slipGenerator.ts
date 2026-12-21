import { VISA_TYPE_LABEL, type VisaType } from '../types/visatrial';

export interface VerdictSlipOptions {
  statusLabel: string;
  score: number;
  verdictType: 'refused' | 'borderline' | 'approved';
  visaType: VisaType;
  flagLine: string;
  hesitationSeconds?: number;
  dateLabel?: string;
}

const PALETTE: Record<
  VerdictSlipOptions['verdictType'],
  { primary: string; glow: string; badgeBg: string; stampText: string }
> = {
  refused: {
    primary: '#EF4444',
    glow: 'rgba(239, 68, 68, 0.22)',
    badgeBg: 'rgba(239, 68, 68, 0.12)',
    stampText: 'SECTION 214(B) REFUSAL',
  },
  borderline: {
    primary: '#F59E0B',
    glow: 'rgba(245, 158, 11, 0.20)',
    badgeBg: 'rgba(245, 158, 11, 0.12)',
    stampText: 'HIGH-RISK / BORDERLINE',
  },
  approved: {
    primary: '#10B981',
    glow: 'rgba(16, 185, 129, 0.20)',
    badgeBg: 'rgba(16, 185, 129, 0.12)',
    stampText: 'WINDOW READY',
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
  maxLines = 4,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
      }
      current = word;
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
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

  // 1. Dark embassy base background
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, width, height);

  // Subtle top radial glow
  const glow = ctx.createRadialGradient(width / 2, 520, 40, width / 2, 520, 680);
  glow.addColorStop(0, theme.glow);
  glow.addColorStop(1, 'rgba(9, 11, 14, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle consular grid texture
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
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
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 56, 64, width - 112, height - 128, 32);
  ctx.stroke();

  // Top accent bar
  ctx.fillStyle = theme.primary;
  drawRoundedRect(ctx, 56, 64, width - 112, 14, 7);
  ctx.fill();

  // 2. Dossier Header
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 28px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('CONSULAR INTERVIEW SIMULATOR', 112, 152);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 44px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('EMBASSY WINDOW #4', 112, 214);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 26px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(dateText.toUpperCase(), width - 112, 152);

  // Visa category pill
  const visaPillText = VISA_TYPE_LABEL[opts.visaType].toUpperCase();
  ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  const pillWidth = ctx.measureText(visaPillText).width + 48;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  drawRoundedRect(ctx, width - 112 - pillWidth, 174, pillWidth, 48, 12);
  ctx.fill();
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.fillText(visaPillText, width - 112 - pillWidth / 2, 207);

  // Divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, 268);
  ctx.lineTo(width - 112, 268);
  ctx.stroke();

  // 3. Giant stamped verdict badge
  ctx.save();
  ctx.translate(width / 2, 470);
  ctx.rotate(-0.04);

  ctx.fillStyle = theme.badgeBg;
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 8;
  drawRoundedRect(ctx, -400, -110, 800, 220, 24);
  ctx.fill();
  ctx.stroke();

  // Inner double border stamp
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -380, -90, 760, 180, 16);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = theme.primary;
  ctx.font = '900 66px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(opts.statusLabel.toUpperCase(), 0, 8);

  ctx.font = '700 26px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(theme.stampText, 0, 58);
  ctx.restore();

  // 4. Score Gauge (Circular Arc)
  const gaugeCx = width / 2;
  const gaugeCy = 840;
  const radius = 175;

  // Track ring
  ctx.beginPath();
  ctx.arc(gaugeCx, gaugeCy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 30;
  ctx.stroke();

  // Value arc
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + (Math.PI * 2 * clampedScore) / 100;
  ctx.beginPath();
  ctx.arc(gaugeCx, gaugeCy, radius, startAngle, endAngle);
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 30;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Score text
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '900 120px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(`${clampedScore}%`, gaugeCx, gaugeCy + 24);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText('READINESS SCORE', gaugeCx, gaugeCy + 78);

  // 5. Key Diagnostic Detail Card
  const cardX = 112;
  const cardY = 1120;
  const cardW = width - 224;
  const cardH = 380;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = theme.primary;
  ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText('PRIMARY OFFICER NOTE', cardX + 48, cardY + 66);

  ctx.fillStyle = '#F1F5F9';
  ctx.font = '600 38px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const lines = wrapText(ctx, opts.flagLine, cardW - 96, 4);
  lines.forEach((line, index) => {
    ctx.fillText(line, cardX + 48, cardY + 132 + index * 52);
  });

  if (typeof opts.hesitationSeconds === 'number') {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.fillText(
      `HESITATION DELAY: ${opts.hesitationSeconds.toFixed(1)}S`,
      cardX + 48,
      cardY + cardH - 44,
    );
  }

  // 6. Footer Brand Stamp
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, 1620);
  ctx.lineTo(width - 112, 1620);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '900 58px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('VisaTrial.com', width / 2, 1712);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 28px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Practice Window #4 before you risk your visa fee.', width / 2, 1766);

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
