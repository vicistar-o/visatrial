import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type {
  AppointmentWindow,
  BiggestWorry,
  IntakeProfile,
  MaritalStatus,
  MoneyStakes,
  SponsorType,
  TravelHistory,
  VisaType,
  WorkStatus,
} from '../types/visatrial';
import { saveIntakeDraft } from '../lib/storage';
import { trackEvent } from '../lib/telemetry';

interface IntakeFlowProps {
  initialIntake?: Partial<IntakeProfile>;
  step?: number;
  onStepChange?: (step: number) => void;
  onComplete: (intake: IntakeProfile) => void;
  onExit: () => void;
  onStartOver?: () => void;
}

const TOTAL_STEPS = 6;

export function IntakeFlow({
  initialIntake,
  step: controlledStep,
  onStepChange,
  onComplete,
  onExit,
  onStartOver,
}: IntakeFlowProps) {
  const [internalStep, setInternalStep] = useState(controlledStep ?? 1);
  const step = Math.min(TOTAL_STEPS, Math.max(1, controlledStep ?? internalStep));

  const [visaType, setVisaType] = useState<VisaType | null>(initialIntake?.visaType ?? null);
  const [priorRefusal, setPriorRefusal] = useState<boolean | null>(
    typeof initialIntake?.priorRefusal === 'boolean' ? initialIntake.priorRefusal : null,
  );
  const [sponsor, setSponsor] = useState<SponsorType | null>(initialIntake?.sponsor ?? null);
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus | null>(
    initialIntake?.maritalStatus ?? null,
  );
  const [workStatus, setWorkStatus] = useState<WorkStatus | null>(
    initialIntake?.workStatus ?? null,
  );
  const [travelHistory, setTravelHistory] = useState<TravelHistory | null>(
    initialIntake?.travelHistory ?? null,
  );
  const [appointmentWindow, setAppointmentWindow] = useState<AppointmentWindow | null>(
    initialIntake?.appointmentWindow ?? null,
  );
  const [moneyStakes, setMoneyStakes] = useState<MoneyStakes | null>(
    initialIntake?.moneyStakes ?? null,
  );
  const [biggestWorry, setBiggestWorry] = useState<BiggestWorry | null>(
    initialIntake?.biggestWorry ?? null,
  );

  const [refusalFlash, setRefusalFlash] = useState(false);
  const [autoAdvancingStep, setAutoAdvancingStep] = useState<number | null>(null);
  const [prevStep, setPrevStep] = useState(step);
  if (prevStep !== step) {
    setPrevStep(step);
    if (autoAdvancingStep !== null) setAutoAdvancingStep(null);
    if (refusalFlash) setRefusalFlash(false);
  }
  const isAutoAdvancing = autoAdvancingStep === step;
  const advanceTimerRef = useRef<number | null>(null);

  const goToStep = useCallback(
    (next: number) => {
      const clamped = Math.min(TOTAL_STEPS, Math.max(1, next));
      if (onStepChange) {
        onStepChange(clamped);
      } else {
        setInternalStep(clamped);
      }
    },
    [onStepChange],
  );

  const clearPendingAdvance = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setAutoAdvancingStep(null);
  }, []);

  // Cancel any pending auto-advance timer immediately if step changes externally (e.g. hardware Back)
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
    };
  }, [step]);

  // Persist partial intake draft to localStorage on every change
  useEffect(() => {
    const partial: Partial<IntakeProfile> = {};
    if (visaType) partial.visaType = visaType;
    if (priorRefusal !== null) partial.priorRefusal = priorRefusal;
    if (sponsor) partial.sponsor = sponsor;
    if (maritalStatus) partial.maritalStatus = maritalStatus;
    if (workStatus) partial.workStatus = workStatus;
    if (travelHistory) partial.travelHistory = travelHistory;
    if (appointmentWindow) partial.appointmentWindow = appointmentWindow;
    if (moneyStakes) partial.moneyStakes = moneyStakes;
    if (biggestWorry) partial.biggestWorry = biggestWorry;
    if (initialIntake?.country) partial.country = initialIntake.country;

    if (step > 1 || Object.keys(partial).length > 0) {
      saveIntakeDraft(step, partial);
    }
  }, [
    step,
    visaType,
    priorRefusal,
    sponsor,
    maritalStatus,
    workStatus,
    travelHistory,
    appointmentWindow,
    moneyStakes,
    biggestWorry,
    initialIntake?.country,
  ]);

  const handleBack = () => {
    clearPendingAdvance();
    setRefusalFlash(false);
    trackEvent('step_back', { source: 'ui', from: `intake_${step}`, to: step === 1 ? 'landing' : `intake_${step - 1}` });
    if (step === 1) {
      onExit();
    } else {
      goToStep(step - 1);
    }
  };

  const autoAdvance = (targetStep: number, delayMs = 150) => {
    clearPendingAdvance();
    setAutoAdvancingStep(step);
    advanceTimerRef.current = window.setTimeout(() => {
      advanceTimerRef.current = null;
      setRefusalFlash(false);
      setAutoAdvancingStep(null);
      goToStep(targetStep);
    }, delayMs);
  };

  const pickVisa = (value: VisaType) => {
    if (value !== visaType) {
      setMoneyStakes(null);
    }
    setVisaType(value);
    trackEvent('intake_step_completed', { step: 1, visaType: value });
    autoAdvance(2, 140);
  };

  const pickRefusal = (value: boolean) => {
    setPriorRefusal(value);
    trackEvent('intake_step_completed', { step: 2, priorRefusal: value });
    if (value) {
      setRefusalFlash(true);
      autoAdvance(3, 1100);
    } else {
      setRefusalFlash(false);
      autoAdvance(3, 140);
    }
  };

  const pickSponsor = (value: SponsorType) => {
    setSponsor(value);
    trackEvent('intake_step_completed', { step: 3, sponsor: value });
    autoAdvance(4, 140);
  };

  const pickAppointment = (value: AppointmentWindow) => {
    setAppointmentWindow(value);
    trackEvent('intake_step_completed', { step: 5, appointmentWindow: value });
    autoAdvance(6, 140);
  };

  const canContinueTies = Boolean(maritalStatus && workStatus && travelHistory);
  const canFinishStakes = Boolean(moneyStakes && biggestWorry);
  const hasSelfFundedUnemployedContradiction =
    sponsor === 'myself' && workStatus === 'unemployed_student';

  const sponsorHeadline =
    visaType === 'f1'
      ? 'Who is funding your education?'
      : visaType === 'j1'
        ? 'Who is funding your program?'
        : 'Who is paying for this trip?';

  const moneyOptions: Array<{ id: MoneyStakes; label: string }> =
    visaType === 'b1b2'
      ? [
          { id: '185', label: '$185 (Visa fee)' },
          { id: '535', label: '$500+ (Visa + bookings)' },
          { id: '1000_plus', label: '$1,000+ (Flights & hotel)' },
        ]
      : [
          { id: '185', label: '$185 (Visa fee)' },
          { id: '535', label: '$535+ (Visa + SEVIS)' },
          { id: '1000_plus', label: '$1,000+ (Tuition, flights & fees)' },
        ];

  const handleFinish = () => {
    if (
      !visaType ||
      priorRefusal === null ||
      !sponsor ||
      !maritalStatus ||
      !workStatus ||
      !travelHistory ||
      !appointmentWindow ||
      !moneyStakes ||
      !biggestWorry
    ) {
      return;
    }
    onComplete({
      visaType,
      priorRefusal,
      sponsor,
      maritalStatus,
      workStatus,
      travelHistory,
      appointmentWindow,
      moneyStakes,
      biggestWorry,
      country: initialIntake?.country,
    });
  };

  const progressPct = (step / TOTAL_STEPS) * 100;

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-[#050507] font-sans text-[#F5F5F7]">
      {/* Ultra-subtle architectural depth */}
      <div className="consular-grid pointer-events-none absolute inset-0 opacity-[0.12]" />

      {/* Top Navigation & Progress Bar */}
      <header className="sticky top-0 z-20 bg-[#050507]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-5 py-3.5 md:max-w-xl lg:max-w-2xl lg:px-6 lg:py-4">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#8E8E93] transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <span className="font-mono text-[12px] text-[#8E8E93]">
            {step} of {TOTAL_STEPS}
          </span>
        </div>

        <div className="h-[2px] w-full bg-white/10">
          <div
            className="h-full bg-white transition-all duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pt-10 pb-10 md:max-w-xl md:pt-14 lg:max-w-2xl lg:px-6 lg:pt-16">
        {/* Step 1: Visa Type */}
        {step === 1 && (
          <div key="step-1" className="fade-up space-y-6">
            <div>
              <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-white sm:text-[32px] md:text-[36px] lg:text-[40px]">
                Which visa are you interviewing for?
              </h1>
              <p className="mt-2.5 text-[15px] leading-[1.45] text-[#8E8E93]">
                Sets the exact questions and 214(b) rules your officer will test.
              </p>
            </div>

            <div className="space-y-3">
              {[
                {
                  id: 'f1' as VisaType,
                  label: 'F-1 Student',
                  meta: 'Degree · I-20 · SEVIS',
                  badge: 'F-1',
                  monoMeta: true,
                },
                {
                  id: 'b1b2' as VisaType,
                  label: 'B1/B2 Visitor / Business',
                  meta: 'Tourism · Family · Business',
                  badge: 'B1/B2',
                  monoMeta: false,
                },
                {
                  id: 'j1' as VisaType,
                  label: 'J-1 Exchange',
                  meta: 'Sponsored program · DS-2019',
                  badge: 'J-1',
                  monoMeta: true,
                },
              ].map((option) => (
                <OptionCard
                  key={option.id}
                  label={option.label}
                  meta={option.meta}
                  badge={option.badge}
                  monoBadge
                  monoMeta={option.monoMeta}
                  selected={visaType === option.id}
                  onClick={() => pickVisa(option.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Step 2: Prior Refusal */}
        {step === 2 && (
          <div key="step-2" className="fade-up space-y-6">
            <div>
              <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-white sm:text-[32px] md:text-[36px] lg:text-[40px]">
                Have you been refused before?
              </h1>
              <p className="mt-2.5 text-[15px] leading-[1.45] text-[#8E8E93]">
                Prior refusals appear immediately on the officer&apos;s screen.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => pickRefusal(true)}
                className={`flex flex-col items-start rounded-2xl border px-4 py-5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all active:scale-[0.985] ${
                  priorRefusal === true
                    ? 'border-red-500/50 bg-red-950/40 text-white'
                    : 'border-white/[0.08] bg-[#111114] text-white hover:border-white/20'
                }`}
              >
                <span className="text-[19px] font-bold tracking-[-0.02em]">Yes</span>
                <span className="mt-1.5 font-mono text-[11px] text-[#8E8E93]">
                  Prior 214(b)
                </span>
              </button>

              <button
                type="button"
                onClick={() => pickRefusal(false)}
                className={`flex flex-col items-start rounded-2xl border px-4 py-5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all active:scale-[0.985] ${
                  priorRefusal === false
                    ? 'border-white/30 bg-[#17171B] text-white'
                    : 'border-white/[0.08] bg-[#111114] text-white hover:border-white/20'
                }`}
              >
                <span className="text-[19px] font-bold tracking-[-0.02em]">No</span>
                <span className="mt-1.5 text-[12px] text-[#8E8E93]">
                  First attempt
                </span>
              </button>
            </div>

            {(refusalFlash || priorRefusal === true) && (
              <div className="fade-up flex items-center gap-2.5 rounded-xl border border-red-500/40 bg-red-950/35 px-4 py-3 text-[13px] font-medium text-red-200">
                <span className="rec-dot h-2 w-2 shrink-0 rounded-full bg-[#EF4444]" />
                <span>Prior refusal flagged · Re-application scrutiny</span>
              </div>
            )}

            {priorRefusal !== null && !isAutoAdvancing && (
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all hover:bg-[#F5F5F7] active:scale-[0.98]"
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Step 3: Sponsor (Dynamic by Visa Type) */}
        {step === 3 && (
          <div key="step-3" className="fade-up space-y-6">
            <div>
              <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-white sm:text-[32px] md:text-[36px] lg:text-[40px]">
                {sponsorHeadline}
              </h1>
              <p className="mt-2.5 text-[15px] leading-[1.45] text-[#8E8E93] md:text-[16px]">
                Officers refuse thousands of applicants who can&apos;t clearly explain their sponsor.
              </p>
            </div>

            <div className="space-y-3 md:grid md:grid-cols-2 md:gap-3.5 md:space-y-0">
              {[
                { id: 'myself' as SponsorType, label: 'Myself', meta: 'Personal savings · income' },
                { id: 'parents' as SponsorType, label: 'Parents', meta: 'Family income · business' },
                {
                  id: 'relative' as SponsorType,
                  label: 'Relative / Friend',
                  meta: 'Uncle · aunt · sibling · host',
                },
                {
                  id: 'org' as SponsorType,
                  label: 'Scholarship / Company',
                  meta: 'Employer · university · grant',
                },
              ].map((option) => (
                <OptionCard
                  key={option.id}
                  label={option.label}
                  meta={option.meta}
                  selected={sponsor === option.id}
                  onClick={() => pickSponsor(option.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Step 4: Your Home Ties */}
        {step === 4 && (
          <div key="step-4" className="fade-up space-y-6">
            <div>
              <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-white sm:text-[32px] md:text-[36px] lg:text-[40px]">
                Your home ties
              </h1>
              <p className="mt-2.5 text-[15px] leading-[1.45] text-[#8E8E93]">
                Select one in each row. Officers weigh these together under Section 214(b).
              </p>
            </div>

            <div className="space-y-5">
              <ChipGroup<MaritalStatus>
                title="Status"
                value={maritalStatus}
                onChange={setMaritalStatus}
                options={[
                  { id: 'single_under_30', label: 'Single (Under 30)' },
                  { id: 'single_30_plus', label: 'Single (30+)' },
                  { id: 'married_kids', label: 'Married / Have Kids' },
                ]}
              />

              <ChipGroup<WorkStatus>
                title="Work"
                value={workStatus}
                onChange={setWorkStatus}
                options={[
                  { id: 'unemployed_student', label: 'Student / Unemployed' },
                  { id: 'employed_under_2y', label: 'Employed (< 2 yrs)' },
                  { id: 'established_2y_plus', label: 'Established Job / Business (2+ yrs)' },
                ]}
              />

              <ChipGroup<TravelHistory>
                title="Travel"
                value={travelHistory}
                onChange={setTravelHistory}
                options={[
                  { id: 'never', label: 'Never traveled abroad' },
                  { id: 'regional', label: 'Regional travel only' },
                  { id: 'western', label: 'UK / EU / Canada / US before' },
                ]}
              />
            </div>

            {hasSelfFundedUnemployedContradiction && (
              <div className="fade-up rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-4 py-3 text-[13px] leading-snug text-amber-200/95">
                Note: Unemployed + Self-funded triggers immediate officer scrutiny.
              </div>
            )}

            <button
              type="button"
              disabled={!canContinueTies}
              onClick={() => {
                trackEvent('intake_step_completed', {
                  step: 4,
                  maritalStatus,
                  workStatus,
                  travelHistory,
                });
                goToStep(5);
              }}
              className={`mt-2 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all active:scale-[0.98] ${
                canContinueTies
                  ? 'hover:bg-[#F5F5F7]'
                  : 'pointer-events-none opacity-40'
              }`}
            >
              <span>Continue</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Step 5: Appointment Date */}
        {step === 5 && (
          <div key="step-5" className="fade-up space-y-6">
            <div>
              <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-white sm:text-[32px] md:text-[36px] lg:text-[40px]">
                When is your embassy appointment?
              </h1>
              <p className="mt-2.5 text-[15px] leading-[1.45] text-[#8E8E93] md:text-[16px]">
                Officers don&apos;t care how close your date is. Let&apos;s see if you&apos;re actually ready.
              </p>
            </div>

            <div className="space-y-3 md:grid md:grid-cols-2 md:gap-3.5 md:space-y-0">
              {[
                { id: 'within_7_days' as AppointmentWindow, label: 'Within 7 days', badge: 'Urgent' },
                { id: 'this_month' as AppointmentWindow, label: 'This month', badge: 'Soon' },
                { id: '1_to_3_months' as AppointmentWindow, label: '1–3 months', badge: 'Upcoming' },
                { id: 'just_planning' as AppointmentWindow, label: 'Just planning', badge: 'Early' },
              ].map((option) => (
                <OptionCard
                  key={option.id}
                  label={option.label}
                  badge={option.badge}
                  selected={appointmentWindow === option.id}
                  onClick={() => pickAppointment(option.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Step 6: Stakes */}
        {step === 6 && (
          <div key="step-6" className="fade-up space-y-6">
            <div>
              <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.03em] text-white sm:text-[32px] md:text-[36px] lg:text-[40px]">
                What is on the line?
              </h1>
              <p className="mt-2.5 text-[15px] leading-[1.45] text-[#8E8E93]">
                Be honest about what you stand to lose if this goes wrong.
              </p>
            </div>

            <div className="space-y-5">
              <ChipGroup<MoneyStakes>
                title="Money already spent"
                value={moneyStakes}
                onChange={setMoneyStakes}
                options={moneyOptions}
              />

              <ChipGroup<BiggestWorry>
                title="Biggest worry"
                value={biggestWorry}
                onChange={setBiggestWorry}
                options={[
                  { id: 'freezing', label: 'Freezing up' },
                  { id: 'rehearsed', label: 'Sounding rehearsed' },
                  { id: 'sponsor', label: 'Explaining my sponsor' },
                  { id: 'return_ties', label: "Proving I'll return" },
                ]}
              />
            </div>

            <button
              type="button"
              disabled={!canFinishStakes}
              onClick={handleFinish}
              className={`mt-2 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 text-[15px] font-semibold text-black transition-all active:scale-[0.98] ${
                canFinishStakes
                  ? 'hover:bg-[#F5F5F7]'
                  : 'pointer-events-none opacity-40'
              }`}
            >
              <span>Open my file &amp; face the officer</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {onStartOver && (step > 1 || visaType !== null) && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => {
                clearPendingAdvance();
                setRefusalFlash(false);
                onStartOver();
              }}
              className="text-[12px] text-[#636366] transition-colors hover:text-[#A1A1AA]"
            >
              Start over
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

interface OptionCardProps {
  label: string;
  meta?: string;
  badge?: string;
  monoBadge?: boolean;
  monoMeta?: boolean;
  selected: boolean;
  onClick: () => void;
}

function OptionCard({
  label,
  meta,
  badge,
  monoBadge = false,
  monoMeta = false,
  selected,
  onClick,
}: OptionCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-4 rounded-2xl border px-4 py-4 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all active:scale-[0.985] ${
        selected
          ? 'border-white/30 bg-[#17171B] text-white'
          : 'border-white/[0.08] bg-[#111114] text-white hover:border-white/20'
      }`}
    >
      <div className="min-w-0">
        <div className="text-[16px] font-semibold tracking-[-0.01em] text-white">{label}</div>
        {meta ? (
          <div
            className={`mt-1 text-[13px] text-[#8E8E93] ${
              monoMeta ? 'font-mono text-[12px]' : ''
            }`}
          >
            {meta}
          </div>
        ) : null}
      </div>

      {badge ? (
        <span
          className={`shrink-0 rounded-lg bg-white/[0.05] px-2.5 py-1 text-xs text-[#A1A1AA] ${
            monoBadge ? 'font-mono' : 'font-medium'
          }`}
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}

interface ChipGroupProps<T extends string> {
  title: string;
  value: T | null;
  onChange: (next: T) => void;
  options: Array<{ id: T; label: string }>;
}

function ChipGroup<T extends string>({
  title,
  value,
  onChange,
  options,
}: ChipGroupProps<T>) {
  return (
    <div className="space-y-2.5">
      <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-[#8E8E93]">
        {title}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`rounded-xl border px-3.5 py-2.5 text-[14px] transition-all active:scale-[0.98] ${
                active
                  ? 'border-white bg-white font-semibold text-black'
                  : 'border-white/[0.08] bg-[#111114] font-medium text-[#E4E4E7] hover:border-white/20'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
