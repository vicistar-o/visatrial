import { ArrowRight, Mic, ShieldAlert, Timer } from 'lucide-react';
import { LegalFooter } from './LegalFooter';

interface LandingPageProps {
  onStart: () => void;
  onOpenDashboard: () => void;
  hasReturningEmail?: boolean;
}

const TICKER_ITEMS = [
  { label: 'NIGERIA B1/B2', rate: '57.0% REFUSAL' },
  { label: 'GHANA B1/B2', rate: '64.0% REFUSAL' },
  { label: 'KENYA B1/B2', rate: '68.0% REFUSAL' },
  { label: 'INDIA F-1', rate: '61.0% REFUSAL' },
  { label: 'AFRICA F-1', rate: '64.0% REFUSAL' },
  { label: 'GLOBAL F-1', rate: '35.0% REFUSAL' },
];

export function LandingPage({
  onStart,
  onOpenDashboard,
  hasReturningEmail = false,
}: LandingPageProps) {
  const repeatedTicker = [...TICKER_ITEMS, ...TICKER_ITEMS];

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#090B0E] text-[#E6EDF3]">
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-35" />

      {/* Top Consular Header */}
      <header className="relative z-10 border-b border-[#1E2530] bg-[#090B0E]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
            <span className="font-mono text-[11px] font-semibold tracking-[0.16em] text-[#E6EDF3]">
              VISATRIAL // DOSSIER SYSTEM
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenDashboard}
            className="rounded border border-[#1E2530] bg-[#11151C] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8B949E] transition-colors hover:border-[#8B949E]/40 hover:text-[#E6EDF3]"
          >
            {hasReturningEmail ? 'My Dashboard' : 'Dashboard'}
          </button>
        </div>

        {/* Live 2026 refusal rate ticker */}
        <div className="overflow-hidden border-t border-[#1E2530] bg-[#11151C]/90 py-1.5">
          <div className="ticker-track font-mono text-[10px] tracking-[0.12em]">
            {repeatedTicker.map((item, idx) => (
              <div key={`${item.label}-${idx}`} className="flex items-center gap-2 px-4 whitespace-nowrap">
                <span className="text-[#8B949E]">{item.label}</span>
                <span className="font-semibold text-[#DC2626]">{item.rate}</span>
                <span className="text-[#1E2530]">•</span>
              </div>
            ))}
          </div>
        </div>
      </header>

      {/* Main Column */}
      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-8">
        <div className="fade-up">
          <div className="mb-3 inline-flex items-center gap-2 rounded border border-[#1E2530] bg-[#11151C] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#D97706]">
            <span>INA SECTION 214(b)</span>
            <span className="text-[#1E2530]">|</span>
            <span>2026 SIMULATOR</span>
          </div>

          <h1 className="text-[31px] leading-[1.12] font-bold tracking-tight text-[#E6EDF3] sm:text-[36px]">
            Survive Window #4 before you risk your $185.
          </h1>

          <p className="mt-3 text-[15px] leading-relaxed text-[#8B949E]">
            Most refusals happen in under two minutes when an impatient officer cuts off a vague answer. Face the window first—with strict timers, real follow-up traps, and voice hesitation analysis.
          </p>

          {/* Frosted Embassy Counter Preview Card */}
          <div className="frosted-glass relative mt-6 overflow-hidden rounded-lg border border-[#1E2530] p-4 shadow-2xl shadow-black/60">
            <div className="scanline-overlay absolute inset-0" />

            <div className="relative flex items-center justify-between border-b border-[#1E2530] pb-2.5 font-mono text-[10px] uppercase tracking-[0.14em]">
              <div className="flex items-center gap-2">
                <span className="rec-dot h-2 w-2 rounded-full bg-[#10B981]" />
                <span className="font-semibold text-[#E6EDF3]">WINDOW 4 — NOW SERVING</span>
              </div>
              <span className="text-[#8B949E]">INTERCOM LIVE</span>
            </div>

            <div className="relative flex items-center gap-4 py-4">
              {/* Booth Silhouette */}
              <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-[#1E2530] bg-[#090B0E]/80">
                <div className="intercom-ring absolute inset-0 rounded-full border border-[#D97706]/50" />
                <svg
                  viewBox="0 0 64 64"
                  className="h-11 w-11 text-[#8B949E]/75"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <circle cx="32" cy="22" r="10" />
                  <path d="M14 54c0-10 8-17 18-17s18 7 18 17v2H14v-2z" />
                </svg>
              </div>

              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#D97706]">
                  CONSULAR OFFICER // Q02
                </p>
                <p className="mt-1 text-[13px] leading-snug text-[#E6EDF3]">
                  &ldquo;Why is a relative paying thousands of dollars for your trip instead of you paying yourself?&rdquo;
                </p>
              </div>
            </div>

            <div className="relative flex items-center justify-between border-t border-[#1E2530] pt-2.5 font-mono text-[10px] text-[#8B949E]">
              <span>LIMIT: 00:30</span>
              <span className="text-[#DC2626]">214(b) SCRUTINY ACTIVE</span>
            </div>
          </div>

          {/* Primary CTA */}
          <div className="mt-6">
            <button
              type="button"
              onClick={onStart}
              className="group flex w-full items-center justify-center gap-2 rounded-md border border-[#E6EDF3]/20 bg-[#E6EDF3] px-5 py-3.5 text-[15px] font-semibold text-[#090B0E] transition-all hover:bg-white active:scale-[0.99]"
            >
              <span>Start free 90s test</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <p className="mt-2 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B949E]">
              No account required · Voice or Silent Typing Mode
            </p>
          </div>

          {/* Micro-comparison strip: Why not ChatGPT? */}
          <section className="mt-7 rounded-lg border border-[#1E2530] bg-[#11151C]/90 p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
              WHY NOT CHATGPT?
            </p>
            <ul className="mt-3 space-y-2.5 text-[13px]">
              <li className="flex items-start gap-2.5">
                <Timer className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                <span className="text-[#E6EDF3]">
                  Strict 30s timers and abrupt cut-offs when you ramble or freeze.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                <span className="text-[#E6EDF3]">
                  Real 214(b) follow-up traps calibrated to your sponsor, work ties, and prior refusals.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Mic className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                <span className="text-[#E6EDF3]">
                  Voice hesitation telemetry that measures the exact pause before you answer.
                </span>
              </li>
            </ul>
          </section>
        </div>
      </main>

      <LegalFooter />
    </div>
  );
}
