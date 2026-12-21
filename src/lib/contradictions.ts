import type { ContradictionFlag, IntakeProfile } from '../types/visatrial';

export function evaluateContradictions(intake: IntakeProfile): ContradictionFlag {
  // Rule 1: Self-funded while unemployed or a student
  if (intake.workStatus === 'unemployed_student' && intake.sponsor === 'myself') {
    return {
      code: 'UNEMPLOYED_SELF_FUNDED',
      flagTitle: 'FUNDING CONTRADICTION DETECTED',
      flagDetail:
        'Your file claims you are self-funding this trip while currently unemployed or studying. Officers immediately flag unexplained funds as high-risk for unauthorized work or borrowed bank statements.',
      severity: 'critical',
      dreadFlags: [
        'Self-funded status contradicts unemployed / student profile',
        'High risk of bank-statement source-of-funds interrogation',
        'INA 214(b): presumed immigrant intent until income source is verified',
      ],
    };
  }

  // Rule 2: Prior refusal on record
  if (intake.priorRefusal === true) {
    return {
      code: 'PRIOR_REFUSAL',
      flagTitle: 'PRIOR REFUSAL ON FILE',
      flagDetail:
        'Officers see your previous refusal before you step up to the glass. Repeating the same story without clear, verifiable changes since last time almost guarantees a second 214(b) denial.',
      severity: 'critical',
      dreadFlags: [
        'Prior visa refusal visible on consular screen at Window #4',
        'File requires concrete changed circumstances since last interview',
        'Heightened scrutiny on consistency against prior DS-160 notes',
      ],
    };
  }

  // Rule 3: Triple 214(b) risk profile
  if (
    intake.maritalStatus === 'single_under_30' &&
    intake.travelHistory === 'never' &&
    intake.sponsor === 'relative'
  ) {
    return {
      code: 'TRIPLE_214B',
      flagTitle: 'TRIPLE 214(B) RISK STACK',
      flagDetail:
        'Young and unmarried, no international travel history, and a relative paying for the trip is the single toughest combination at the window. Officers treat all three together as strong incentive to overstay.',
      severity: 'critical',
      dreadFlags: [
        'Single under 30 with no prior international exit/return record',
        'Third-party relative funding signals US pull factor under 214(b)',
        'High burden of proof on binding obligations requiring return',
      ],
    };
  }

  // Rule 4: Strong established profile (never call them unmarried!)
  if (
    intake.maritalStatus === 'married_kids' &&
    intake.workStatus === 'established_2y_plus' &&
    intake.travelHistory === 'western'
  ) {
    return {
      code: 'STRONG_PROFILE_SCRUTINY',
      flagTitle: 'OVERSTAY SCRUTINY ACTIVE',
      flagDetail:
        'Your paper profile is strong—established career, family ties, and prior Western travel. At the window, officers skip the basics and test whether your verbal answers sound rehearsed, vague, or inconsistent with your DS-160.',
      severity: 'elevated',
      dreadFlags: [
        'Strong paper ties do not prevent sudden 214(b) verbal refusals',
        'Officer testing for vague trip timelines or over-rehearsed scripts',
        'Checking consistency across job role, income, and return deadline',
      ],
    };
  }

  // Rule 5: F-1 student funded by parents or relative
  if (intake.visaType === 'f1' && (intake.sponsor === 'parents' || intake.sponsor === 'relative')) {
    const sponsorLabel = intake.sponsor === 'relative' ? 'extended relative' : 'parents';
    return {
      code: 'F1_SPONSOR_SCRUTINY',
      flagTitle: 'F-1 FUNDING & ROI SCRUTINY',
      flagDetail: `Officers frequently challenge F-1 applicants funded by ${sponsorLabel} on two points: whether the sponsor can sustain full tuition without draining life savings, and why a US degree justifies the cost over local options.`,
      severity: 'high',
      dreadFlags: [
        `F-1 tuition burden tied to ${sponsorLabel} income verification`,
        'School selection vs. home-country career ROI under scrutiny',
        'Post-graduation intent flagged under INA Section 214(b)',
      ],
    };
  }

  // Rule 6: Smart fallback flags
  if (intake.workStatus === 'unemployed_student') {
    return {
      code: 'THIN_EMPLOYMENT_TIES',
      flagTitle: 'WEAK EMPLOYMENT ANCHOR',
      flagDetail:
        'Without active full-time employment, officers lean heavily on academic progress, concrete return dates, and sponsor credibility to rule out unlawful overstay.',
      severity: 'high',
      dreadFlags: [
        'Limited active payroll ties back home',
        'Return timeline lacks an employer leave obligation',
        'Sponsor relationship and financial capacity under review',
      ],
    };
  }

  if (intake.travelHistory === 'never') {
    return {
      code: 'NO_TRAVEL_HISTORY',
      flagTitle: 'NO PRIOR TRAVEL RECORD',
      flagDetail:
        'With a blank passport, the officer has no past proof that you leave foreign countries on time. Your answers have to be unusually crisp and specific about your return obligation.',
      severity: 'high',
      dreadFlags: [
        'Blank travel history — zero prior visa compliance data',
        'First-time international traveler faces steeper 214(b) bar',
        'Officer expects crisp dates, itinerary, and exact return trigger',
      ],
    };
  }

  if (intake.sponsor === 'relative') {
    return {
      code: 'RELATIVE_SPONSOR_FLAG',
      flagTitle: 'US-BASED / RELATIVE FUNDING FLAG',
      flagDetail:
        'Whenever a relative or friend foots the bill, officers question both the real reason they are paying and whether you have a built-in safety net to stay illegally.',
      severity: 'high',
      dreadFlags: [
        'Third-party sponsor creates perceived financial incentive to stay',
        'Officer likely to probe sponsor relationship and income proof',
        'Must articulate concrete personal ties independent of sponsor',
      ],
    };
  }

  if (intake.sponsor === 'org') {
    return {
      code: 'ORG_SPONSOR_SCRUTINY',
      flagTitle: 'SPONSORSHIP SELECTION CHECK',
      flagDetail:
        'Institutional funding helps, but officers quickly refuse applicants who cannot explain in 15 seconds why the organization chose them and what exact role awaits them upon return.',
      severity: 'elevated',
      dreadFlags: [
        'Expect rapid-fire probing on selection criteria and program agenda',
        'Post-program return obligation must sound concrete, not generic',
        'Rehearsed scholarship speeches raise immediate skepticism',
      ],
    };
  }

  const tenureFlag =
    intake.workStatus === 'established_2y_plus'
      ? 'Established work history still requires concise, non-scripted answers'
      : 'Short employment tenure under 2 years weakens return leverage';

  const statusFlag =
    intake.maritalStatus === 'married_kids'
      ? 'Officer will still test verbal consistency against family return claims'
      : 'Individual ties evaluated strictly under INA Section 214(b) presumption';

  return {
    code: 'GENERAL_214B',
    flagTitle: 'STANDARD 214(B) PRESUMPTION',
    flagDetail:
      'Under U.S. immigration law, every non-immigrant applicant starts legally presumed to be an intending immigrant. You have roughly two minutes at the window to overcome that presumption with short, credible answers.',
    severity: 'elevated',
    dreadFlags: [
      tenureFlag,
      statusFlag,
      'Under 2 minutes to overcome statutory 214(b) refusal presumption',
    ],
  };
}
