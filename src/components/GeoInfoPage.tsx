import { useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ExternalLink } from 'lucide-react';
import {
  GEO_PAGES,
  LAST_UPDATED,
  type GeoInfoPath,
  type GeoSsrPath,
} from '../content/geoPages';
import { LegalFooter } from './LegalFooter';
import { VisaTrialLogo } from './VisaTrialLogo';

interface GeoInfoPageProps {
  path: GeoInfoPath;
  onNavigatePath: (path: string) => void;
  onStartTrial: () => void;
  onHome: () => void;
}

export function GeoInfoPage({
  path,
  onNavigatePath,
  onStartTrial,
  onHome,
}: GeoInfoPageProps) {
  const spec = GEO_PAGES[path];
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, target: GeoSsrPath) => {
    e.preventDefault();
    onNavigatePath(target);
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#050507] font-sans text-[#F5F5F7]">
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.1]" />

      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#050507]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 md:px-6 lg:max-w-4xl">
          <button
            type="button"
            onClick={onHome}
            className="flex items-center gap-2 text-left transition-opacity hover:opacity-85"
          >
            <VisaTrialLogo size={22} />
            <span className="text-[13px] font-bold tracking-[-0.02em] text-white">
              VISATRIAL
            </span>
          </button>

          <button
            type="button"
            onClick={onStartTrial}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3.5 text-[12.5px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
          >
            <span>Try free drill</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Reader */}
      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 py-6 md:px-6 md:py-10 lg:max-w-4xl">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-2 text-[12px] text-[#71717A]">
          <button
            type="button"
            onClick={onHome}
            className="inline-flex items-center gap-1 transition-colors hover:text-[#D4D4D8]"
          >
            <ArrowLeft className="h-3 w-3" />
            <span>Home</span>
          </button>
          <span aria-hidden="true">/</span>
          <span>{spec.category}</span>
          <span aria-hidden="true">/</span>
          <span className="text-[#D4D4D8]">{spec.navLabel}</span>
        </nav>

        {/* Title & Answer-First Summary */}
        <article>
          <header className="mb-7">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#F59E0B]/90">
              {spec.category} · Last updated: {LAST_UPDATED}
            </p>
            <h1 className="mt-2 text-[28px] leading-[1.12] font-bold tracking-[-0.03em] text-white md:text-[36px]">
              {spec.h1}
            </h1>
            <div className="mt-4 rounded-2xl border border-white/[0.09] bg-[#101013] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] md:p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#F59E0B]/90">
                {spec.category === 'Legal' ? 'Overview' : 'Quick Answer'}
              </p>
              <p className="mt-1.5 text-[15px] leading-[1.58] text-[#E4E4E7] md:text-[16px]">
                {spec.summary}
              </p>
            </div>
          </header>

          {/* Content Sections */}
          <div className="space-y-8">
            {spec.sections.map((section) => (
              <section key={section.heading} className="space-y-3">
                <h2 className="text-[20px] leading-[1.25] font-semibold tracking-[-0.02em] text-white md:text-[22px]">
                  {section.heading}
                </h2>

                {section.directAnswer ? (
                  <p className="text-[15px] leading-[1.62] text-[#D4D4D8]">
                    {section.directAnswer}
                  </p>
                ) : null}

                {section.paragraphs?.map((para, idx) => (
                  <p key={idx} className="text-[14.5px] leading-[1.62] text-[#A1A1AA]">
                    {para}
                  </p>
                ))}

                {section.bullets ? (
                  <ul className="space-y-2 rounded-2xl border border-white/[0.07] bg-[#101013]/80 p-4 md:p-5">
                    {section.bullets.map((bullet, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-[14.5px] leading-[1.55] text-[#D4D4D8]">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]" aria-hidden="true" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {section.table ? (
                  <div className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101013]">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[540px] border-collapse text-left text-[13.5px]">
                        <caption className="border-b border-white/[0.07] bg-white/[0.02] px-4 py-2.5 text-left text-[12px] font-semibold text-[#E4E4E7]">
                          {section.table.caption}
                        </caption>
                        <thead>
                          <tr className="border-b border-white/[0.07] bg-white/[0.02]">
                            {section.table.headers.map((header) => (
                              <th
                                key={header}
                                scope="col"
                                className="px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#A1A1AA]"
                              >
                                {header}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {section.table.rows.map((row, rowIdx) => (
                            <tr key={rowIdx} className="align-top transition-colors hover:bg-white/[0.02]">
                              {row.map((cell, cellIdx) => (
                                <td
                                  key={cellIdx}
                                  className={`px-4 py-3 leading-[1.5] ${
                                    cellIdx === 0 ? 'font-medium text-white' : 'text-[#D4D4D8]'
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}

                {section.sourceNote ? (
                  <p className="text-[12px] leading-relaxed text-[#71717A]">
                    {section.sourceNote.url ? (
                      <a
                        href={section.sourceNote.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#A1A1AA] underline decoration-white/20 underline-offset-2 transition-colors hover:text-white"
                      >
                        <span>{section.sourceNote.label}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      section.sourceNote.label
                    )}
                  </p>
                ) : null}
              </section>
            ))}

            {/* FAQ Accordions */}
            {spec.faqs && spec.faqs.length > 0 ? (
              <section className="space-y-3">
                <h2 className="text-[20px] leading-[1.25] font-semibold tracking-[-0.02em] text-white md:text-[22px]">
                  Frequently Asked Questions
                </h2>
                <div className="divide-y divide-white/[0.07] overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101013]">
                  {spec.faqs.map((faq, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <div key={faq.question}>
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isOpen ? null : idx)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left text-[15px] font-medium text-white transition-colors hover:bg-white/[0.02] md:px-5"
                        >
                          <span>{faq.question}</span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-[#8E8E93] transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-[#F59E0B]' : ''
                            }`}
                          />
                        </button>
                        {isOpen ? (
                          <div className="px-4 pb-4 text-[14.5px] leading-[1.6] text-[#A1A1AA] md:px-5">
                            {faq.answer}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* CTA Card */}
            <section className="rounded-2xl border border-[#F59E0B]/30 bg-[#12100A] p-5 md:p-6">
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#F59E0B]">
                WINDOW 4 · PRACTICE BEFORE YOU RISK $185
              </p>
              <h2 className="mt-1.5 text-[20px] font-bold tracking-[-0.02em] text-white md:text-[22px]">
                Ready to face the officer?
              </h2>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#D4D4D8]">
                Run a free 3-question simulated F-1, B1/B2, or J-1 interview with instant cut-off diagnosis. Voice or silent typing, no account required.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onStartTrial}
                  className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white px-5 text-[14.5px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
                >
                  <span>{spec.ctaLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <span className="text-[12px] text-[#A1A1AA]">
                  $4.99 / ₦4,900 single · $14.99 / ₦14,900 for 8 full mocks
                </span>
              </div>
            </section>

            {/* Related Links */}
            <section className="space-y-3 pt-1">
              <h2 className="text-[15px] font-semibold text-[#E4E4E7]">Related pages</h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {spec.related.map((item) => (
                  <a
                    key={item.path}
                    href={item.path}
                    onClick={(e) => handleLinkClick(e, item.path)}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#101013] px-4 py-3 transition-colors hover:border-white/20 hover:bg-[#16161A]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-white group-hover:text-[#FBBF24]">
                        {item.label}
                      </p>
                      {item.hint ? (
                        <p className="truncate text-[12px] text-[#71717A]">{item.hint}</p>
                      ) : null}
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#52525B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#FBBF24]" />
                  </a>
                ))}
              </div>
            </section>
          </div>
        </article>
      </main>

      <LegalFooter onNavigatePath={onNavigatePath} />
    </div>
  );
}
