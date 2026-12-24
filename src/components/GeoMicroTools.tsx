import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  GEO_PAGES,
  LAST_UPDATED,
  RISK_CHECK_DATA,
  type GeoSsrPath,
  type GeoToolPath,
} from '../content/geoPages';
import { LegalFooter } from './LegalFooter';
import { VisaTrialLogo } from './VisaTrialLogo';

interface GeoMicroToolsProps {
  path: GeoToolPath;
  onNavigatePath: (path: string) => void;
  onStartTrial: () => void;
  onHome: () => void;
}

const VISA_OPTIONS = [
  { value: 'b1b2' as const, label: 'B1/B2 Visitor / Business' },
  { value: 'f1' as const, label: 'F-1 Academic Student' },
  { value: 'j1' as const, label: 'J-1 Exchange Visitor' },
];

function RiskCheckTool({
  onNavigatePath,
  onStartTrial,
}: {
  onNavigatePath: (path: string) => void;
  onStartTrial: () => void;
}) {
  const [visaType, setVisaType] = useState<'b1b2' | 'f1' | 'j1'>('b1b2');
  const [selectedId, setSelectedId] = useState<string>('NG-b1b2');

  const filteredOptions = useMemo(
    () => RISK_CHECK_DATA.filter((item) => item.visaType === visaType),
    [visaType],
  );

  const activeEntry =
    filteredOptions.find((item) => item.id === selectedId) ?? filteredOptions[0];

  const handleVisaChange = (nextVisa: 'b1b2' | 'f1' | 'j1') => {
    setVisaType(nextVisa);
    const first = RISK_CHECK_DATA.find((item) => item.visaType === nextVisa);
    if (first) setSelectedId(first.id);
  };

  const badgeStyles =
    activeEntry.riskTier === 'high'
      ? 'border-red-500/35 bg-red-500/10 text-red-300'
      : activeEntry.riskTier === 'elevated'
        ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
        : 'border-white/[0.12] bg-white/[0.04] text-[#D4D4D8]';

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/[0.09] bg-[#101013] p-5 md:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="vt-visa-type"
              className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]"
            >
              Visa Type
            </label>
            <select
              id="vt-visa-type"
              value={visaType}
              onChange={(e) => handleVisaChange(e.target.value as 'b1b2' | 'f1' | 'j1')}
              className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#050507] px-3.5 text-[14.5px] text-white outline-none transition-colors focus:border-[#F59E0B]/70"
            >
              {VISA_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="vt-country"
              className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]"
            >
              Country / Region
            </label>
            <select
              id="vt-country"
              value={activeEntry.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#050507] px-3.5 text-[14.5px] text-white outline-none transition-colors focus:border-[#F59E0B]/70"
            >
              {filteredOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Result Card */}
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#050507] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#8E8E93]">
                {activeEntry.rateLabel}
              </p>
              <p
                className={`mt-1 font-mono text-[38px] leading-none font-bold tracking-[-0.03em] md:text-[46px] ${
                  activeEntry.riskTier === 'high'
                    ? 'text-[#EF4444]'
                    : activeEntry.riskTier === 'elevated'
                      ? 'text-[#F59E0B]'
                      : 'text-white'
                }`}
              >
                {activeEntry.rateNumeric}
              </p>
            </div>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium ${badgeStyles}`}>
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>
                {activeEntry.riskTier === 'high'
                  ? 'High scrutiny'
                  : activeEntry.riskTier === 'elevated'
                    ? 'Elevated scrutiny'
                    : activeEntry.riskTier === 'reference'
                      ? 'Rule check'
                      : 'Standard scrutiny'}
              </span>
            </span>
          </div>

          {activeEntry.priorComparison ? (
            <p className="mt-2 text-[13.5px] text-[#A1A1AA]">{activeEntry.priorComparison}</p>
          ) : null}

          <div className="mt-5 grid grid-cols-1 gap-3 border-t border-white/[0.07] pt-4 md:grid-cols-2">
            <div>
              <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#F59E0B]">
                Top Rule Officers Test
              </p>
              <p className="mt-1 text-[14px] leading-relaxed text-[#E4E4E7]">
                {activeEntry.ruleTested}
              </p>
            </div>
            <div>
              <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#F59E0B]">
                Common Window Trap
              </p>
              <p className="mt-1 text-[14px] leading-relaxed text-[#D4D4D8]">
                {activeEntry.officerTrap}
              </p>
            </div>
          </div>

          <p className="mt-4 text-[12px] text-[#71717A]">
            {activeEntry.sourceUrl ? (
              <a
                href={activeEntry.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#A1A1AA] underline decoration-white/20 underline-offset-2 hover:text-white"
              >
                <span>Source: {activeEntry.sourceLabel}</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            ) : (
              <span>Source: {activeEntry.sourceLabel}</span>
            )}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartTrial}
              className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white px-5 text-[14.5px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
            >
              <span>Face the officer</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigatePath(activeEntry.relatedGuide)}
              className="inline-flex h-12 items-center gap-1.5 rounded-2xl border border-white/[0.1] bg-[#16161A] px-4 text-[13.5px] font-medium text-[#E4E4E7] transition-colors hover:border-white/25"
            >
              <span>Read prep guide</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SponsorAnswerBuilder({ onStartTrial }: { onStartTrial: () => void }) {
  const [relationship, setRelationship] = useState('father');
  const [profession, setProfession] = useState('');
  const [annualIncome, setAnnualIncome] = useState('');
  const [homeCity, setHomeCity] = useState('');
  const [scope, setScope] = useState('');
  const [copied, setCopied] = useState(false);

  const builtAnswer = useMemo(() => {
    const cleanRel = relationship.trim() || 'parent';
    const cleanProf = profession.trim() || '[exact profession]';
    const cleanIncome = annualIncome.trim() || '[annual income]';
    const cleanCity = homeCity.trim() || '[home city]';
    const cleanScope = scope.trim() || '[tuition and living costs / trip costs]';

    if (cleanRel.toLowerCase() === 'self') {
      return `I am funding ${cleanScope} myself from my work as a ${cleanProf} in ${cleanCity}, where I earn ${cleanIncome} per year. My savings and current income cover the full cost without borrowing or selling assets.`;
    }

    return `My ${cleanRel}, who works as a ${cleanProf} in ${cleanCity}, is sponsoring ${cleanScope}. They earn ${cleanIncome} per year, and those verifiable earnings cover the full amount listed on my application.`;
  }, [relationship, profession, annualIncome, homeCity, scope]);

  const wordCount = builtAnswer.trim().split(/\s+/).length;
  const estSeconds = Math.max(8, Math.round(wordCount / 2.4));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(builtAnswer);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/[0.09] bg-[#101013] p-5 md:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="sp-rel"
              className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]"
            >
              Sponsor Relationship
            </label>
            <select
              id="sp-rel"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#050507] px-3.5 text-[14.5px] text-white outline-none focus:border-[#F59E0B]/70"
            >
              <option value="father">Father</option>
              <option value="mother">Mother</option>
              <option value="self">Self-funded</option>
              <option value="employer">Employer</option>
              <option value="uncle">Uncle</option>
              <option value="aunt">Aunt</option>
              <option value="spouse">Spouse</option>
              <option value="sibling">Brother / Sister</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="sp-prof"
              className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]"
            >
              Exact Profession
            </label>
            <input
              id="sp-prof"
              type="text"
              value={profession}
              onChange={(e) => setProfession(e.target.value)}
              placeholder="e.g. civil engineer"
              className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#050507] px-3.5 text-[14.5px] text-white placeholder-[#52525B] outline-none focus:border-[#F59E0B]/70"
            />
          </div>

          <div>
            <label
              htmlFor="sp-income"
              className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]"
            >
              Annual Income
            </label>
            <input
              id="sp-income"
              type="text"
              value={annualIncome}
              onChange={(e) => setAnnualIncome(e.target.value)}
              placeholder="e.g. ₦38M / $45,000"
              className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#050507] px-3.5 text-[14.5px] text-white placeholder-[#52525B] outline-none focus:border-[#F59E0B]/70"
            />
          </div>

          <div>
            <label
              htmlFor="sp-city"
              className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]"
            >
              Home City
            </label>
            <input
              id="sp-city"
              type="text"
              value={homeCity}
              onChange={(e) => setHomeCity(e.target.value)}
              placeholder="e.g. Lagos"
              className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#050507] px-3.5 text-[14.5px] text-white placeholder-[#52525B] outline-none focus:border-[#F59E0B]/70"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="sp-scope"
              className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]"
            >
              Tuition / Trip Scope
            </label>
            <input
              id="sp-scope"
              type="text"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              placeholder="e.g. my first-year tuition and living costs ($34,000) or my 10-day Houston trip"
              className="h-12 w-full rounded-xl border border-white/[0.12] bg-[#050507] px-3.5 text-[14.5px] text-white placeholder-[#52525B] outline-none focus:border-[#F59E0B]/70"
            />
          </div>
        </div>

        {/* Output Template */}
        <div className="mt-6 rounded-2xl border border-[#F59E0B]/25 bg-[#050507] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#F59E0B]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Your 2-Sentence Answer</span>
            </p>
            <span className="font-mono text-[11px] text-[#8E8E93]">
              {wordCount} words · ~{estSeconds}s spoken
            </span>
          </div>

          <p className="mt-3 text-[16px] leading-[1.6] text-white">{builtAnswer}</p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/[0.12] bg-[#16161A] px-4 text-[13.5px] font-medium text-white transition-colors hover:border-white/25"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied' : 'Copy answer'}</span>
            </button>
            <button
              type="button"
              onClick={onStartTrial}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-[14px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
            >
              <span>Practice saying it out loud</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function GeoMicroTools({
  path,
  onNavigatePath,
  onStartTrial,
  onHome,
}: GeoMicroToolsProps) {
  const spec = GEO_PAGES[path];

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, target: GeoSsrPath) => {
    e.preventDefault();
    onNavigatePath(target);
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#050507] font-sans text-[#F5F5F7]">
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.1]" />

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

      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 py-6 md:px-6 md:py-10 lg:max-w-4xl">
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
          <span>Tools</span>
          <span aria-hidden="true">/</span>
          <span className="text-[#D4D4D8]">{spec.navLabel}</span>
        </nav>

        <header className="mb-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#F59E0B]/90">
            Free Bookmark Tool · Zero Sign-Up · Last updated: {LAST_UPDATED}
          </p>
          <h1 className="mt-2 text-[28px] leading-[1.12] font-bold tracking-[-0.03em] text-white md:text-[36px]">
            {spec.h1}
          </h1>
          <p className="mt-3 text-[15px] leading-[1.58] text-[#A1A1AA] md:text-[16px]">
            {spec.summary}
          </p>
        </header>

        {/* Interactive Tool Switcher */}
        <div className="mb-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigatePath('/tools/214b-risk-check')}
            className={`rounded-xl border px-3.5 py-2 text-[13px] font-medium transition-colors ${
              path === '/tools/214b-risk-check'
                ? 'border-[#F59E0B]/60 bg-[#F59E0B]/12 text-[#FDE68A]'
                : 'border-white/[0.08] bg-[#101013] text-[#A1A1AA] hover:text-white'
            }`}
          >
            214(b) Risk Check
          </button>
          <button
            type="button"
            onClick={() => onNavigatePath('/tools/sponsor-answer-builder')}
            className={`rounded-xl border px-3.5 py-2 text-[13px] font-medium transition-colors ${
              path === '/tools/sponsor-answer-builder'
                ? 'border-[#F59E0B]/60 bg-[#F59E0B]/12 text-[#FDE68A]'
                : 'border-white/[0.08] bg-[#101013] text-[#A1A1AA] hover:text-white'
            }`}
          >
            Sponsor Answer Builder
          </button>
        </div>

        {path === '/tools/214b-risk-check' ? (
          <RiskCheckTool onNavigatePath={onNavigatePath} onStartTrial={onStartTrial} />
        ) : (
          <SponsorAnswerBuilder onStartTrial={onStartTrial} />
        )}

        {/* Reference Sections */}
        <div className="mt-9 space-y-7">
          {spec.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white md:text-[21px]">
                {section.heading}
              </h2>
              {section.directAnswer ? (
                <p className="text-[14.5px] leading-[1.6] text-[#D4D4D8]">
                  {section.directAnswer}
                </p>
              ) : null}
              {section.bullets ? (
                <ul className="space-y-2 rounded-2xl border border-white/[0.07] bg-[#101013]/80 p-4 md:p-5">
                  {section.bullets.map((bullet, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-[14px] leading-[1.55] text-[#D4D4D8]">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]" aria-hidden="true" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {section.table ? (
                <div className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101013]">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[460px] border-collapse text-left text-[13.5px]">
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
                          <tr key={rowIdx}>
                            {row.map((cell, cellIdx) => (
                              <td
                                key={cellIdx}
                                className={`px-4 py-3 ${cellIdx === 0 ? 'font-medium text-white' : 'text-[#D4D4D8]'}`}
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
                <p className="text-[12px] text-[#71717A]">
                  {section.sourceNote.url ? (
                    <a
                      href={section.sourceNote.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#A1A1AA] underline decoration-white/20 underline-offset-2 hover:text-white"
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
      </main>

      <LegalFooter onNavigatePath={onNavigatePath} />
    </div>
  );
}
