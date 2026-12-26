import type { ReactNode } from 'react';

interface LegalFooterProps {
  className?: string;
  topAction?: ReactNode;
  onNavigatePath?: (path: string) => void;
}

const FOOTER_LINKS = [
  { label: 'About', path: '/about' },
  { label: 'Pricing', path: '/pricing' },
  { label: 'Guides', path: '/guides/us-b1-b2-interview-lagos-after-214b' },
  { label: 'Comparisons', path: '/best-us-visa-mock-interview-tools' },
  { label: 'Tools', path: '/tools/214b-risk-check' },
  { label: 'FAQ', path: '/faq' },
] as const;

const LEGAL_LINKS = [
  { label: 'Terms & Conditions', path: '/terms' },
  { label: 'Privacy Policy', path: '/privacy' },
  { label: 'Cancellation & Refund Policy', path: '/refund-policy' },
] as const;

export function LegalFooter({ className = '', topAction, onNavigatePath }: LegalFooterProps) {
  const handleNav = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    if (onNavigatePath) {
      onNavigatePath(path);
    } else {
      window.dispatchEvent(new CustomEvent('vt:navigate-path', { detail: path }));
    }
  };

  return (
    <footer
      className={`no-print border-t border-white/[0.06] px-4 py-4 text-center ${className}`}
    >
      {topAction ? <div className="mb-2.5">{topAction}</div> : null}
      <nav
        aria-label="Resources"
        className="mx-auto mb-1.5 flex max-w-md flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] leading-snug text-[#52525B] md:max-w-2xl lg:max-w-4xl"
      >
        {FOOTER_LINKS.map((item, idx) => (
          <span key={item.path} className="inline-flex items-center gap-2">
            {idx > 0 ? <span aria-hidden="true">·</span> : null}
            <a
              href={item.path}
              onClick={(e) => handleNav(e, item.path)}
              className="transition-colors hover:text-[#A1A1AA]"
            >
              {item.label}
            </a>
          </span>
        ))}
      </nav>
      <nav
        aria-label="Legal policies"
        className="mx-auto mb-2 flex max-w-md flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] leading-snug text-[#71717A] md:max-w-2xl lg:max-w-4xl"
      >
        {LEGAL_LINKS.map((item, idx) => (
          <span key={item.path} className="inline-flex items-center gap-2">
            {idx > 0 ? <span aria-hidden="true">·</span> : null}
            <a
              href={item.path}
              onClick={(e) => handleNav(e, item.path)}
              className="transition-colors hover:text-[#D4D4D8]"
            >
              {item.label}
            </a>
          </span>
        ))}
      </nav>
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
