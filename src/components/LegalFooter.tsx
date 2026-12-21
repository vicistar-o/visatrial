interface LegalFooterProps {
  className?: string;
}

export function LegalFooter({ className = '' }: LegalFooterProps) {
  return (
    <footer
      className={`no-print border-t border-[#1E2530]/80 px-4 py-5 text-center ${className}`}
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B949E]/80">
        Practice simulator only. Not affiliated with any embassy or government, and does not guarantee visa approval.
      </p>
      <p className="mt-1.5 font-mono text-[10px] text-[#8B949E]/60">
        <a
          href="mailto:support@visatrial.com"
          className="underline decoration-[#1E2530] underline-offset-4 transition-colors hover:text-[#E6EDF3]"
        >
          support@visatrial.com
        </a>
      </p>
    </footer>
  );
}
