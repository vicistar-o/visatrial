import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ShieldAlert } from 'lucide-react';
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

interface IntakeFlowProps {
  initialIntake?: Partial<IntakeProfile>;
  onComplete: (intake: IntakeProfile) => void;
  onExit: () => void;
}

const TOTAL_STEPS = 6;

export function IntakeFlow({ initialIntake, onComplete, onExit }: IntakeFlowProps) {
  const [step, setStep] = useState(1);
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
  const advanceTimerRef = useRef<number | null>(null);

  const clearPendingAdvance = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  const handleBack = () => {
    clearPendingAdvance();
    setRefusalFlash(false);
    if (step === 1) {
      onExit();
    } else {
      setStep((prev) => Math.max(1, prev - 1));
    }
  };

  const autoAdvance = (delayMs = 150) => {
    clearPendingAdvance();
    advanceTimerRef.current = window.setTimeout(() => {
      setRefusalFlash(false);
      setStep((prev) => Math.min(TOTAL_STEPS, prev + 1));
    }, delayMs);
  };

  const pickVisa = (value: VisaType) => {
    setVisaType(value);
    autoAdvance(140);
  };

  const pickRefusal = (value: boolean) => {
    setPriorRefusal(value);
    if (value) {
      setRefusalFlash(true);
      autoAdvance(950);
    } else {
      setRefusalFlash(false);
      autoAdvance(140);
    }
  };

  const pickSponsor = (value: SponsorType) => {
    setSponsor(value);
    autoAdvance(140);
  };

  const pickAppointment = (value: AppointmentWindow) => {
    setAppointmentWindow(value);
    autoAdvance(140);
  };

  const canContinueTies = Boolean(maritalStatus && workStatus && travelHistory);
  const canFinishStakes = Boolean(moneyStakes && biggestWorry);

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
    <div className="flex min-h-[100dvh] flex-col bg-[#090B0E] text-[#E6EDF3]">
      {/* Top Progress Bar */}
      <header className="sticky top-0 z-20 border-b border-[#1E2530] bg-[#090B0E]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 rounded border border-transparent px-1.5 py-1 font-mono text-[11px] uppercase tracking-[0.1em] text-[#8B949E] transition-colors hover:border-[#1E2530] hover:text-[#E6EDF3]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B949E]">
            DOSSIER {step} / {TOTAL_STEPS}
          </span>
        </div>

        <div className="h-[2px] w-full bg-[#1E2530]">
          <div
            className="h-full bg-[#E6EDF3] transition-all duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-8">
        {/* Step 1: Visa Type */}
        {step === 1 && (
          <div key="step-1" className="fade-up space-y-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#D97706]">
                INTAKE // 01
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight">
                Which visa are you interviewing for?
              </h1>
              <p className="mt-1 text-[13px] text-[#8B949E]">
                Determines your opening officer line and 214(b) follow-up track.
              </p>
            </div>

            <div className="space-y-2.5">
              {[
                { id: 'f1' as VisaType, label: 'F-1 Student', meta: 'Degree / I-20 / SEVIS' },
                {
                  id: 'b1b2' as VisaType,
                  label: 'B1/B2 Visitor / Business',
                  meta: 'Tourism, family, or conference',
                },
                { id: 'j1' as VisaType, label: 'J-1 Exchange', meta: 'Sponsored program / DS-2019' },
              ].map((option) => (
                <OptionCard
                  key={option.id}
                  label={option.label}
                  meta={option.meta}
                  selected={visaType === option.id}
                  onClick={() => pickVisa(option.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Step 2: Refused Before? */}
        {step === 2 && (
          <div key="step-2" className="fade-up space-y-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#D97706]">
                INTAKE // 02
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight">
                Have you been refused before?
              </h1>
              <p className="mt-1 text-[13px] text-[#8B949E]">
                Prior refusals appear immediately on the officer&apos;s screen.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => pickRefusal(true)}
                className={`flex flex-col items-start rounded-lg border px-4 py-5 text-left transition-all active:scale-[0.98] ${
                  priorRefusal === true
                    ? 'border-[#DC2626] bg-[#DC2626]/15 text-[#E6EDF3]'
                    : 'border-[#1E2530] bg-[#11151C] text-[#E6EDF3] hover:border-[#8B949E]/40 hover:bg-[#181E27]'
                }`}
              >
                <span className="text-lg font-bold">Yes</span>
                <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8B949E]">
                  PRIOR 214(b)
                </span>
              </button>

              <button
                type="button"
                onClick={() => pickRefusal(false)}
                className={`flex flex-col items-start rounded-lg border px-4 py-5 text-left transition-all active:scale-[0.98] ${
                  priorRefusal === false
                    ? 'border-[#E6EDF3] bg-[#181E27] text-[#E6EDF3]'
                    : 'border-[#1E2530] bg-[#11151C] text-[#E6EDF3] hover:border-[#8B949E]/40 hover:bg-[#181E27]'
                }`}
              >
                <span className="text-lg font-bold">No</span>
                <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8B949E]">
                  FIRST ATTEMPT
                </span>
              </button>
            </div>

            {refusalFlash && (
              <div className="fade-up flex items-center gap-2.5 rounded-md border border-[#DC2626] bg-[#DC2626]/15 px-3.5 py-3 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#FCA5A5]">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>RE-APPLICATION SCRUTINY MODE ACTIVATED</span>
              </div>
            )}
          </div>
        )}

        {/* Step 3: Who Is Paying? */}
        {step === 3 && (
          <div key="step-3" className="fade-up space-y-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#D97706]">
                INTAKE // 03
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight">
                Who is paying for this trip or study?
              </h1>
              <p className="mt-1 text-[13px] text-[#8B949E]">
                Funding consistency is the most common follow-up trigger.
              </p>
            </div>

            <div className="space-y-2.5">
              {[
                { id: 'myself' as SponsorType, label: 'Myself', meta: 'Personal savings / income' },
                { id: 'parents' as SponsorType, label: 'Parents', meta: 'Family income / business' },
                {
                  id: 'relative' as SponsorType,
                  label: 'Relative / Friend',
                  meta: 'Uncle, aunt, sibling, or host',
                },
                {
                  id: 'org' as SponsorType,
                  label: 'Scholarship / Company',
                  meta: 'Employer, university, or grant',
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

        {/* Step 4: Home Ties (3 chip groups) */}
        {step === 4 && (
          <div key="step-4" className="fade-up space-y-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#D97706]">
                INTAKE // 04
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight">
                Your home ties
              </h1>
              <p className="mt-1 text-[13px] text-[#8B949E]">
                Select one in each row. Officers weigh these together under Section 214(b).
              </p>
            </div>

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

            <button
              type="button"
              disabled={!canContinueTies}
              onClick={() => setStep(5)}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-4 py-3.5 text-[14px] font-semibold text-[#090B0E] transition-all hover:bg-white disabled:cursor-not-allowed disabled:bg-[#181E27] disabled:text-[#8B949E]"
            >
              <span>Continue</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Step 5: Appointment Date */}
        {step === 5 && (
          <div key="step-5" className="fade-up space-y-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#D97706]">
                INTAKE // 05
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight">
                When is your embassy appointment?
              </h1>
              <p className="mt-1 text-[13px] text-[#8B949E]">
                Sets how urgently we prioritize your highest-risk traps.
              </p>
            </div>

            <div className="space-y-2.5">
              {[
                { id: 'within_7_days' as AppointmentWindow, label: 'Within 7 days', meta: 'PRIORITY SCRUTINY' },
                { id: 'this_month' as AppointmentWindow, label: 'This month', meta: 'FINAL PREP WINDOW' },
                { id: '1_to_3_months' as AppointmentWindow, label: '1–3 months', meta: 'BUILD HABITS NOW' },
                { id: 'just_planning' as AppointmentWindow, label: 'Just planning', meta: 'BASELINE TEST' },
              ].map((option) => (
                <OptionCard
                  key={option.id}
                  label={option.label}
                  meta={option.meta}
                  selected={appointmentWindow === option.id}
                  onClick={() => pickAppointment(option.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Step 6: Stakes */}
        {step === 6 && (
          <div key="step-6" className="fade-up space-y-5">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#D97706]">
                INTAKE // 06
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight">
                What is on the line?
              </h1>
              <p className="mt-1 text-[13px] text-[#8B949E]">
                Calibrates your debrief dossier before you step up to Window #4.
              </p>
            </div>

            <ChipGroup<MoneyStakes>
              title="Money already spent"
              value={moneyStakes}
              onChange={setMoneyStakes}
              options={[
                { id: '185', label: '$185 (Visa fee)' },
                { id: '535', label: '$535+ (Visa + SEVIS)' },
                { id: '1000_plus', label: '$1,000+ (Flights / Tuition / Agent)' },
              ]}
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

            <button
              type="button"
              disabled={!canFinishStakes}
              onClick={handleFinish}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-md bg-[#E6EDF3] px-4 py-3.5 text-[14px] font-semibold text-[#090B0E] transition-all hover:bg-white disabled:cursor-not-allowed disabled:bg-[#181E27] disabled:text-[#8B949E]"
            >
              <span>Compile my consular file</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

interface OptionCardProps {
  label: string;
  meta: string;
  selected: boolean;
  onClick: () => void;
}

function OptionCard({ label, meta, selected, onClick }: OptionCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between rounded-lg border px-4 py-3.5 text-left transition-all active:scale-[0.99] ${
        selected
          ? 'border-[#E6EDF3] bg-[#181E27] text-[#E6EDF3]'
          : 'border-[#1E2530] bg-[#11151C] text-[#E6EDF3] hover:border-[#8B949E]/45 hover:bg-[#181E27]'
      }`}
    >
      <div>
        <div className="text-[15px] font-semibold">{label}</div>
        <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#8B949E]">
          {meta}
        </div>
      </div>
      <span
        className={`h-2.5 w-2.5 rounded-full border ${
          selected ? 'border-[#E6EDF3] bg-[#E6EDF3]' : 'border-[#8B949E]/40'
        }`}
      />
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
    <div className="space-y-2">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B949E]">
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
              className={`rounded-md border px-3 py-2 text-[13px] font-medium transition-all active:scale-[0.98] ${
                active
                  ? 'border-[#E6EDF3] bg-[#E6EDF3] text-[#090B0E]'
                  : 'border-[#1E2530] bg-[#11151C] text-[#E6EDF3] hover:border-[#8B949E]/50 hover:bg-[#181E27]'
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
