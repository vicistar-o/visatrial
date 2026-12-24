import type { ReactNode } from 'react';

interface LegalFooterProps {
  className?: string;
  topAction?: ReactNode;
}

export function LegalFooter({ className = '', topAction }: LegalFooterProps) {
  return (
    <footer
      className={`no-print border-t border-white/[0.06] px-4 py-4 text-center ${className}`}
    >
      {topAction ? <div className="mb-2.5">{topAction}</div> : null}
      <p className="mx-auto max-w-md text-[11px] leading-relaxed text-[#52525B] md:max-w-2xl lg:max-w-4xl">
        Practice simulator only. Not affiliated with any embassy or government, and does not guarantee visa approval.{' '}
        <a
          href="mailto:support@visatrial.com"
          className="text-[#71717A] underline decoration-[#52525B]/50 underline-offset-2 transition-colors hover:text-[#A1A1AA]"
        >
          support@visatrial.com
        </a>
      </p>
    </footer>
  );
}
