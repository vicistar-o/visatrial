import { ArrowRight } from 'lucide-react';
import { LegalFooter } from './LegalFooter';
import { VisaTrialLogo } from './VisaTrialLogo';

interface LandingPageProps {
  onStart: () => void;
  onOpenDashboard: () => void;
  hasReturningEmail?: boolean;
}

const TICKER_ITEMS = [
  { country: 'NIGERIA B1/B2', rate: '57.0%', suffix: 'REFUSAL' },
  { country: 'GHANA B1/B2', rate: '64.0%', suffix: 'REFUSAL' },
  { country: 'KENYA B1/B2', rate: '68.0%', suffix: 'REFUSAL' },
  { country: 'INDIA F-1', rate: '61.0%', suffix: 'REFUSAL' },
  { country: 'AFRICA F-1', rate: '64.0%', suffix: 'REFUSAL' },
  { country: 'GLOBAL F-1', rate: '35.0%', suffix: 'REFUSAL' },
];

const WAVEFORM_BARS = [
  { heightClass: 'h-3.5', delay: '0ms', duration: '1050ms', color: 'bg-[#F59E0B]' },
  { heightClass: 'h-6', delay: '160ms', duration: '920ms', color: 'bg-[#EF4444]' },
  { heightClass: 'h-7', delay: '320ms', duration: '1150ms', color: 'bg-[#F59E0B]' },
  { heightClass: 'h-5', delay: '120ms', duration: '980ms', color: 'bg-[#EF4444]' },
  { heightClass: 'h-3', delay: '260ms', duration: '1100ms', color: 'bg-[#F59E0B]' },
];

export function LandingPage({
  onStart,
  onOpenDashboard,
  hasReturningEmail = false,
}: LandingPageProps) {
  const repeatedTicker = [...TICKER_ITEMS, ...TICKER_ITEMS];

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#050507] font-sans text-[#F5F5F7]">
      {/* Ultra-subtle architectural grid */}
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.15]" />

      {/* Clean Authoritative Header */}
      <header className="relative z-10 border-b border-white/[0.06] bg-[#050507]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-5 py-3.5 md:max-w-2xl lg:max-w-6xl lg:px-8 lg:py-4">
          <div className="flex items-center gap-2.5">
            <VisaTrialLogo size={22} />
            <span className="text-[13px] font-bold tracking-[-0.02em] text-white lg:text-[14px]">
              VISATRIAL
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenDashboard}
            className="hidden text-[13px] font-medium text-[#8E8E93] transition-colors hover:text-white lg:inline-flex"
          >
            {hasReturningEmail ? 'Open dashboard' : 'Sign in'}
          </button>
        </div>

        {/* Live 2026 refusal-rate ticker with soft left/right fade masks */}
        <div className="relative overflow-hidden border-t border-white/[0.06] bg-[#050507] py-1.5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-[#050507] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-[#050507] to-transparent"
          />
          <div className="ticker-track text-[10px] tracking-[0.1em]">
            {repeatedTicker.map((item, idx) => (
              <div
                key={`${item.country}-${idx}`}
                className="flex items-center gap-1.5 px-3.5 whitespace-nowrap"
              >
                <span className="font-medium text-[#71717A]">{item.country}</span>
                <span className="font-mono font-semibold text-[#EF4444]">{item.rate}</span>
                <span className="font-medium text-[#EF4444]/85">{item.suffix}</span>
                <span className="pl-2 text-[#27272A]">·</span>
              </div>
            ))}
          </div>
        </div>
      </header>

      {/* Main Column — Fits cleanly above the fold on mobile, split hero on desktop */}
      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-6 md:max-w-2xl md:px-6 md:py-12 lg:max-w-6xl lg:px-8 lg:py-16">
        <div className="fade-up lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 xl:gap-16">
          <div className="lg:col-span-7">
            <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.14em] text-[#D97706]/85 lg:mb-4 lg:text-[12px]">
              US EMBASSY <span className="font-mono">214(B)</span> SIMULATOR
            </p>

            <h1 className="text-[32px] leading-[1.08] font-bold tracking-[-0.03em] text-white sm:text-[38px] md:text-[46px] lg:text-[54px] lg:leading-[1.04] xl:text-[60px]">
              Survive your embassy interview before you risk your $185.
            </h1>

            <p className="mt-3.5 text-[15px] leading-[1.5] text-[#A1A1AA] md:mt-4 md:text-[16.5px] lg:max-w-xl lg:text-[17.5px] lg:leading-[1.55]">
              Most refusals happen in under two minutes when an impatient officer cuts off a weak answer. Face the window first.
            </p>

            {/* Primary CTA — sits right below copy on desktop */}
            <div className="mt-6 hidden lg:mt-8 lg:flex lg:items-center lg:gap-5">
              <button
                type="button"
                onClick={onStart}
                className="group flex h-13 min-w-[240px] items-center justify-center gap-2 rounded-2xl bg-white px-7 text-[15.5px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
              >
                <span>Face the officer</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </button>
              <p className="text-[13px] text-[#8E8E93]">
                Takes 90 seconds · No account · Voice or typing
              </p>
            </div>
          </div>

          {/* Window #4 Intercom Preview Card */}
          <div className="relative mt-6 lg:col-span-5 lg:mt-0">
            <div
              aria-hidden="true"
              className="pointer-events-none hidden lg:block lg:absolute lg:-inset-6 lg:rounded-3xl lg:bg-[radial-gradient(circle_at_60%_40%,rgba(239,68,68,0.12),rgba(245,158,11,0.06)_45%,transparent_75%)] lg:blur-2xl"
            />
            <div className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101013] p-4 shadow-[0_20px_50px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.06)] md:p-6 lg:p-6">
              <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5 text-[11px] font-medium tracking-[0.08em] lg:pb-3">
                <div className="flex items-center gap-2">
                  <span className="rec-dot h-2 w-2 rounded-full bg-[#10B981]" />
                  <span className="font-semibold text-[#F5F5F7]">WINDOW 4 · NOW SERVING</span>
                </div>
                <span className="text-[#71717A]">INTERCOM</span>
              </div>

              <div className="flex items-center gap-4 py-4 md:gap-5 md:py-5 lg:py-7">
                {/* Live Animated Intercom Audio-Waveform Equalizer */}
                <div
                  aria-hidden="true"
                  className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-md md:h-16 md:w-16"
                >
                  <div className="flex items-center gap-[3.5px]">
                    {WAVEFORM_BARS.map((bar, idx) => (
                      <span
                        key={idx}
                        className={`intercom-bar w-[3px] rounded-full ${bar.heightClass} ${bar.color}`}
                        style={{
                          animationDelay: bar.delay,
                          animationDuration: bar.duration,
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#F59E0B]/90">
                    CONSULAR OFFICER
                  </p>
                  <p className="mt-1 text-[15.5px] leading-[1.42] text-[#F5F5F7] md:text-[16.5px] lg:leading-[1.5]">
                    &ldquo;Why is a relative paying thousands of dollars for your trip instead of you paying yourself?&rdquo;
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/[0.07] pt-2.5 font-mono text-[11px] lg:pt-3">
                <span className="text-[#71717A]">LIMIT 00:30</span>
                <span className="text-[#EF4444]/90">214(b) SCRUTINY ACTIVE</span>
              </div>
            </div>
          </div>

          {/* Primary CTA — mobile & tablet */}
          <div className="mt-6 lg:hidden">
            <button
              type="button"
              onClick={onStart}
              className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15.5px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98] md:mx-auto md:max-w-sm"
            >
              <span>Face the officer</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <p className="mt-2.5 text-center text-[12px] text-[#8E8E93] md:text-[13px]">
              Takes 90 seconds · No account · Voice or typing
            </p>
          </div>
        </div>
      </main>

      <LegalFooter
        topAction={
          <button
            type="button"
            onClick={onOpenDashboard}
            className="text-[12px] text-[#71717A] transition-colors hover:text-[#D4D4D8] lg:hidden"
          >
            {hasReturningEmail ? 'Returning? Open dashboard' : 'Returning? Sign in'}
          </button>
        }
      />
    </div>
  );
}
