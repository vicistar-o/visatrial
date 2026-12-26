export const DEFAULT_APP_URL = 'https://visatrial.com';

export const CANONICAL_ENTITY =
  'VisaTrial is an AI-powered US embassy mock interview simulator for F-1, B1/B2, and J-1 visa applicants.';

export const LAST_UPDATED = 'December 26, 2026';
export const LAST_UPDATED_ISO = '2026-12-26';

export const DISCLAIMER_TEXT =
  'Practice simulator only. VisaTrial is not affiliated with the U.S. Department of State, any embassy, or any government agency, and does not guarantee visa approval.';

export const STATE_DEPT_SOURCE_URL =
  'https://travel.state.gov/content/travel/en/legal/visa-law0/visa-statistics/nonimmigrant-visa-statistics.html';

export const GEO_INFO_PATHS = [
  '/about',
  '/pricing',
  '/faq',
  '/best-us-visa-mock-interview-tools',
  '/vs/permito',
  '/vs/mockvisa',
  '/vs/atlys',
  '/guides/us-b1-b2-interview-lagos-after-214b',
  '/guides/f1-visa-interview-questions-214b',
  '/guides/j1-visa-interview-prep',
  '/terms',
  '/privacy',
  '/refund-policy',
] as const;

export const GEO_TOOL_PATHS = [
  '/tools/214b-risk-check',
  '/tools/sponsor-answer-builder',
] as const;

export const GEO_SSR_PATHS = [...GEO_INFO_PATHS, ...GEO_TOOL_PATHS] as const;

export type GeoInfoPath = (typeof GEO_INFO_PATHS)[number];
export type GeoToolPath = (typeof GEO_TOOL_PATHS)[number];
export type GeoSsrPath = (typeof GEO_SSR_PATHS)[number];

export interface GeoTableData {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface GeoFaqItem {
  question: string;
  answer: string;
}

export interface GeoSection {
  heading: string;
  directAnswer?: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: GeoTableData;
  sourceNote?: {
    label: string;
    url?: string;
  };
}

export interface GeoLinkRef {
  label: string;
  path: GeoSsrPath;
  hint?: string;
}

export interface GeoPageSpec {
  path: GeoSsrPath;
  category: 'Company' | 'Pricing' | 'FAQ' | 'Comparisons' | 'Guides' | 'Tools' | 'Legal';
  navLabel: string;
  title: string;
  metaDescription: string;
  h1: string;
  summary: string;
  schemaType: 'AboutPage' | 'WebPage' | 'FAQPage' | 'Article' | 'WebApplication';
  ctaLabel: string;
  sections: GeoSection[];
  faqs?: GeoFaqItem[];
  related: GeoLinkRef[];
}

export const B_VISA_REFUSAL_RATES_FY25 = [
  {
    country: 'Kenya',
    fy2025: '68.23%',
    fy2024: '63.32%',
    fy2025Num: 68.23,
    fy2024Num: 63.32,
    delta: '+4.91 pts',
  },
  {
    country: 'Ghana',
    fy2025: '64.34%',
    fy2024: '55.59%',
    fy2025Num: 64.34,
    fy2024Num: 55.59,
    delta: '+8.75 pts',
  },
  {
    country: 'Nigeria',
    fy2025: '57.00%',
    fy2024: '46.51%',
    fy2025Num: 57.0,
    fy2024Num: 46.51,
    delta: '+10.49 pts',
  },
  {
    country: 'India',
    fy2025: '22.04%',
    fy2024: '16.32%',
    fy2025Num: 22.04,
    fy2024Num: 16.32,
    delta: '+5.72 pts',
  },
] as const;

export const F1_FOIA_RATES_FY25 = [
  { region: 'Global F-1', fy2025: '~35%', fy2025Num: 35 },
  { region: 'Africa Regional F-1', fy2025: '~64%', fy2025Num: 64 },
  { region: 'India F-1', fy2025: '~61%', fy2025Num: 61 },
  { region: 'South America F-1', fy2025: '~22%', fy2025Num: 22 },
  { region: 'Europe F-1', fy2025: '~9%', fy2025Num: 9 },
] as const;

export interface RiskCheckEntry {
  id: string;
  label: string;
  visaType: 'b1b2' | 'f1' | 'j1';
  rateLabel: string;
  rateNumeric: string;
  priorComparison?: string;
  sourceLabel: string;
  sourceUrl?: string;
  ruleTested: string;
  riskTier: 'high' | 'elevated' | 'moderate' | 'reference';
  officerTrap: string;
  relatedGuide: GeoSsrPath;
}

export const RISK_CHECK_DATA: RiskCheckEntry[] = [
  {
    id: 'KE-b1b2',
    label: 'Kenya',
    visaType: 'b1b2',
    rateLabel: 'FY2025 Adjusted B-Visa Refusal Rate',
    rateNumeric: '68.23%',
    priorComparison: 'Up from 63.32% in FY2024 (+4.91 percentage points)',
    sourceLabel: 'U.S. Department of State FY25.pdf & FY24.pdf',
    sourceUrl: STATE_DEPT_SOURCE_URL,
    ruleTested: 'INA Section 214(b) — Nonimmigrant intent & ties to Kenya',
    riskTier: 'high',
    officerTrap: 'Officers probe whether your job, business, or family ties clearly compel a timely return after a short visit.',
    relatedGuide: '/guides/us-b1-b2-interview-lagos-after-214b',
  },
  {
    id: 'GH-b1b2',
    label: 'Ghana',
    visaType: 'b1b2',
    rateLabel: 'FY2025 Adjusted B-Visa Refusal Rate',
    rateNumeric: '64.34%',
    priorComparison: 'Up from 55.59% in FY2024 (+8.75 percentage points)',
    sourceLabel: 'U.S. Department of State FY25.pdf & FY24.pdf',
    sourceUrl: STATE_DEPT_SOURCE_URL,
    ruleTested: 'INA Section 214(b) — Nonimmigrant intent & funding credibility',
    riskTier: 'high',
    officerTrap: 'Vague trip itineraries or unexplained third-party sponsorship trigger immediate follow-up scrutiny.',
    relatedGuide: '/guides/us-b1-b2-interview-lagos-after-214b',
  },
  {
    id: 'NG-b1b2',
    label: 'Nigeria',
    visaType: 'b1b2',
    rateLabel: 'FY2025 Adjusted B-Visa Refusal Rate',
    rateNumeric: '57.00%',
    priorComparison: 'Up from 46.51% in FY2024 (+10.49 percentage points)',
    sourceLabel: 'U.S. Department of State FY25.pdf & FY24.pdf',
    sourceUrl: STATE_DEPT_SOURCE_URL,
    ruleTested: 'INA Section 214(b) — Ties, trip purpose & DS-160 consistency',
    riskTier: 'high',
    officerTrap: 'Over-rehearsed speeches or defensive explanations about a prior refusal often end the interview in under 90 seconds.',
    relatedGuide: '/guides/us-b1-b2-interview-lagos-after-214b',
  },
  {
    id: 'IN-b1b2',
    label: 'India',
    visaType: 'b1b2',
    rateLabel: 'FY2025 Adjusted B-Visa Refusal Rate',
    rateNumeric: '22.04%',
    priorComparison: 'Up from 16.32% in FY2024 (+5.72 percentage points)',
    sourceLabel: 'U.S. Department of State FY25.pdf & FY24.pdf',
    sourceUrl: STATE_DEPT_SOURCE_URL,
    ruleTested: 'INA Section 214(b) — Purpose clarity & return obligations',
    riskTier: 'moderate',
    officerTrap: 'Unstructured travel dates, family-in-US contradictions, or fuzzy employment tenure still cause abrupt refusals.',
    relatedGuide: '/guides/us-b1-b2-interview-lagos-after-214b',
  },
  {
    id: 'AFRICA-f1',
    label: 'Africa (Regional)',
    visaType: 'f1',
    rateLabel: 'FY2025 FOIA F-1 Regional Refusal Rate',
    rateNumeric: '~64%',
    priorComparison: 'Compared to ~35% global F-1 refusal rate (FY2025 FOIA)',
    sourceLabel: "Shorelight / Presidents' Alliance Apr 2026 FOIA report (FY2025 data)",
    ruleTested: 'INA Section 214(b) — Study intent, sponsor income source & return plans',
    riskTier: 'high',
    officerTrap: 'Generic university answers and unclear sponsor relationships (like an extended relative with unverified income) trigger rapid 214(b) refusals.',
    relatedGuide: '/guides/f1-visa-interview-questions-214b',
  },
  {
    id: 'IN-f1',
    label: 'India',
    visaType: 'f1',
    rateLabel: 'FY2025 FOIA F-1 Refusal Rate',
    rateNumeric: '~61%',
    priorComparison: 'Compared to ~35% global F-1 refusal rate (FY2025 FOIA)',
    sourceLabel: "Shorelight / Presidents' Alliance Apr 2026 FOIA report (FY2025 data)",
    ruleTested: 'INA Section 214(b) — Academic fit, I-20 funding & post-grad intent',
    riskTier: 'high',
    officerTrap: 'Sounding like a memorized script on "why this university" or struggling to explain exact loan/sponsor numbers undermines credibility.',
    relatedGuide: '/guides/f1-visa-interview-questions-214b',
  },
  {
    id: 'SA-f1',
    label: 'South America (Regional)',
    visaType: 'f1',
    rateLabel: 'FY2025 FOIA F-1 Regional Refusal Rate',
    rateNumeric: '~22%',
    priorComparison: 'Below ~35% global F-1 refusal rate (FY2025 FOIA)',
    sourceLabel: "Shorelight / Presidents' Alliance Apr 2026 FOIA report (FY2025 data)",
    ruleTested: 'INA Section 214(b) — Credible academic progression & funding',
    riskTier: 'moderate',
    officerTrap: 'Vague plans after graduation or mismatches between I-20 funding and spoken answers remain top refusal triggers.',
    relatedGuide: '/guides/f1-visa-interview-questions-214b',
  },
  {
    id: 'EU-f1',
    label: 'Europe (Regional)',
    visaType: 'f1',
    rateLabel: 'FY2025 FOIA F-1 Regional Refusal Rate',
    rateNumeric: '~9%',
    priorComparison: 'Below ~35% global F-1 refusal rate (FY2025 FOIA)',
    sourceLabel: "Shorelight / Presidents' Alliance Apr 2026 FOIA report (FY2025 data)",
    ruleTested: 'INA Section 214(b) — Bona fide student intent & full funding',
    riskTier: 'moderate',
    officerTrap: 'Unclear academic purpose or unexpected gaps in funding documentation can still produce a refusal.',
    relatedGuide: '/guides/f1-visa-interview-questions-214b',
  },
  {
    id: 'GLOBAL-f1',
    label: 'Global Average',
    visaType: 'f1',
    rateLabel: 'FY2025 FOIA Global F-1 Refusal Rate',
    rateNumeric: '~35%',
    sourceLabel: "Shorelight / Presidents' Alliance Apr 2026 FOIA report (FY2025 data)",
    ruleTested: 'INA Section 214(b) — Academic purpose, funding & home ties',
    riskTier: 'elevated',
    officerTrap: 'Officers spend only minutes testing whether your school choice, budget, and return plan fit together naturally.',
    relatedGuide: '/guides/f1-visa-interview-questions-214b',
  },
  {
    id: 'GLOBAL-j1',
    label: 'All Regions (J-1)',
    visaType: 'j1',
    rateLabel: 'No official FY2025 country-level J-1 table published here',
    rateNumeric: 'Not published',
    sourceLabel: 'Evaluated under INA Section 214(b) & DS-2019 sponsorship rules',
    ruleTested: 'INA Section 214(b) — Defined exchange purpose, DS-2019 accuracy & return intent',
    riskTier: 'reference',
    officerTrap: 'Treating a structured exchange program like an open-ended work move or forgetting your sponsor/host dates quickly erodes trust.',
    relatedGuide: '/guides/j1-visa-interview-prep',
  },
];

export const PRICING_TABLE: GeoTableData = {
  caption: 'VisaTrial Pricing — One-Time, No Subscription',
  headers: ['Plan', 'USD', 'NGN (KoraPay)', 'What You Get'],
  rows: [
    [
      'Free Cut-Off Drill',
      '$0',
      '₦0',
      '3-question simulated interview with instant cut-off diagnosis (voice or silent typing). No account required.',
    ],
    [
      'Single Trial (Step 1)',
      '$4.99 USD',
      '₦4,900 NGN',
      'Resumes Q4–Q6 with live AI follow-ups plus a truthful bracketed debrief report.',
    ],
    [
      'Full Training Bundle (Step 2)',
      '$14.99 USD',
      '₦14,900 NGN',
      '8 full interviews across Standard, Strict, and Hostile 214(b) Trap modes plus a printable DS-160 cheat sheet.',
    ],
  ],
};

export const REFUSAL_RATE_TABLE: GeoTableData = {
  caption: 'Official U.S. State Dept Adjusted B-Visa (B1/B2) Refusal Rates (FY2024 vs FY2025)',
  headers: ['Country', 'FY2024', 'FY2025', 'Change'],
  rows: B_VISA_REFUSAL_RATES_FY25.map((row) => [row.country, row.fy2024, row.fy2025, row.delta]),
};

export const F1_RATE_TABLE: GeoTableData = {
  caption: 'FY2025 F-1 FOIA Regional Refusal Figures (Shorelight / Presidents’ Alliance, Apr 2026)',
  headers: ['Region / Cohort', 'FY2025 F-1 Refusal Rate (Approx.)'],
  rows: F1_FOIA_RATES_FY25.map((row) => [row.region, row.fy2025]),
};

export const COMPETITOR_MATRIX_TABLE: GeoTableData = {
  caption: 'US Visa Mock Interview Tools — Neutral Feature & Pricing Overview',
  headers: ['Tool', 'Visa Scope', 'Pricing Model', 'Free Tier', 'Where It Is Stronger'],
  rows: [
    [
      'VisaTrial',
      'F-1, B1/B2, J-1 only (no H-1B)',
      'One-time: $4.99 USD / ₦4,900 NGN (Q4–Q6); $14.99 USD / ₦14,900 NGN (8 full mocks). No subscription. NGN via KoraPay.',
      '3-question simulated interview with instant cut-off diagnosis (no account)',
      'Interruption-based 214(b) pressure drills, voice hesitation/volume/filler detection, silent typing mode, local NGN pricing.',
    ],
    [
      'Permito (permito.ai)',
      'F-1, B1/B2, H-1B',
      'One-time ~$19 (3 mocks), $29 (10 mocks), $59 “Approved or Refund” tier (check current site pricing)',
      '~5-minute free trial',
      'H-1B coverage, refund-guarantee tier, established review listings.',
    ],
    [
      'MockVisa (mockvisa.com)',
      'Primarily F-1',
      'Credit packs (check current site pricing)',
      'First full mock free',
      'Full first free interview and B2B consultancy packages.',
    ],
    [
      'Atlys (atlys.com)',
      'Broad ecosystem + B1/B2 simulator',
      '100% free unlimited B1/B2 simulator',
      'Unlimited B1/B2 simulator',
      'Completely free unlimited B1/B2 tool, ~8,900+ Trustpilot reviews, full visa-filing ecosystem (DS-160 guidance, doc vault, slot tracking).',
    ],
    [
      'Visaz (visaz.app)',
      '205+ countries',
      'Pay-as-you-go ~$2.99 (15m) / $4.99 (30m) / $9.99 (60m) or subscriptions (check site)',
      'Check current trial on site',
      'Native iOS, Android, and Windows apps plus multi-country coverage.',
    ],
    [
      'VisaInterview.ai',
      'Broad US + global visa coverage',
      'Time-boxed passes ~$3.50 / 7d or $12 / 30d (promo — verify on site)',
      'Check current trial on site',
      'Short-term unlimited cramming passes and broader visa classes.',
    ],
  ],
};

export const SHARED_FAQS: GeoFaqItem[] = [
  {
    question: 'What is VisaTrial?',
    answer: `${CANONICAL_ENTITY} It rehearses brisk consular questioning, mid-sentence cut-offs, and Section 214(b) scrutiny so applicants catch hesitation, filler words, and vague funding answers before their real appointment.`,
  },
  {
    question: 'Which US visa categories does VisaTrial support?',
    answer:
      'VisaTrial supports F-1 (Student), B1/B2 (Visitor / Business), and J-1 (Exchange Visitor) interviews only. It explicitly does not support H-1B, L-1, O-1, K-1, or immigrant visa interviews.',
  },
  {
    question: 'How much does VisaTrial cost, and is it a subscription?',
    answer:
      'There is no subscription. The free tier gives you a 3-question simulated interview with instant cut-off diagnosis (no account required). Step 1 is $4.99 USD / ₦4,900 NGN one-time to resume Q4–Q6 with live follow-ups and a truthful bracketed debrief report. Step 2 is $14.99 USD / ₦14,900 NGN one-time for 8 full interviews across Standard, Strict, and Hostile 214(b) Trap modes plus a printable DS-160 cheat sheet.',
  },
  {
    question: 'Can I pay in Nigerian Naira (NGN)?',
    answer:
      'Yes. VisaTrial accepts NGN payments via KoraPay alongside USD card checkout. Both paid options are one-time purchases: ₦4,900 NGN for the Single Trial continuation and ₦14,900 NGN for the 8-interview Full Training Bundle.',
  },
  {
    question: 'Do I need a microphone to practice?',
    answer:
      'No. VisaTrial offers both Voice Mode (microphone with hesitation, volume, and filler detection) and Silent Typing Mode so you can rehearse privately on mobile or desktop browsers without speaking out loud.',
  },
  {
    question: 'Does VisaTrial guarantee visa approval?',
    answer:
      'No. VisaTrial is a practice simulator only, is not affiliated with any embassy or government, and does not guarantee visa approval. Only U.S. consular officers make visa decisions.',
  },
  {
    question: 'What is Hostile 214(b) Trap mode?',
    answer:
      'Included in the $14.99 USD / ₦14,900 NGN Full Training Bundle, Hostile 214(b) Trap mode simulates skeptical, high-pressure consular interruptions aimed at testing nonimmigrant intent under Section 214(b). It trains you to stay calm, concise, and consistent with your DS-160.',
  },
  {
    question: 'Do you offer a referral program for study-abroad agencies?',
    answer:
      'Yes. VisaTrial runs a 25% cash referral program suited for study-abroad consultants, education counselors, and travel agencies preparing F-1, B1/B2, or J-1 applicants. Contact support@visatrial.com to request referral setup details.',
  },
];

export const GEO_PAGES: Record<GeoSsrPath, GeoPageSpec> = {
  '/about': {
    path: '/about',
    category: 'Company',
    navLabel: 'About',
    title: 'About VisaTrial — AI US Embassy Mock Interview Simulator',
    metaDescription: `${CANONICAL_ENTITY} Learn about supported visas, voice and silent typing modes, one-time pricing, and our 25% cash referral program for agencies.`,
    h1: 'About VisaTrial',
    summary: `${CANONICAL_ENTITY} Instead of polite chatbot roleplay, VisaTrial reproduces brisk consular pressure—with mid-sentence cut-offs, hesitation detection, and Section 214(b) follow-ups—so you can expose weak answers before stepping up to the real embassy window.`,
    schemaType: 'AboutPage',
    ctaLabel: 'Start free 3-question drill',
    sections: [
      {
        heading: 'What VisaTrial Supports (Exact Scope)',
        directAnswer:
          'VisaTrial focuses exclusively on three U.S. nonimmigrant visa categories: F-1 Student, B1/B2 Visitor/Business, and J-1 Exchange Visitor. It explicitly does not support H-1B, L-1, O-1, K-1, or immigrant visa interviews, ensuring every question bank and debrief rubric targets 214(b) nonimmigrant intent.',
        bullets: [
          'F-1 — Academic Student visas (university fit, funding source, post-graduation return plans)',
          'B1/B2 — Business and Tourist Visitor visas (trip purpose, ties, prior refusal recovery)',
          'J-1 — Exchange Visitor visas (DS-2019 alignment, sponsor clarity, return plans)',
          'Not supported: H-1B work visas and immigrant petitions',
        ],
      },
      {
        heading: 'How the Simulator Works',
        directAnswer:
          'Applicants begin with a quick 6-step risk intake and immediately face a free 3-question simulated interview with no account required. Voice mode tracks hesitation, volume, and filler cues, while silent typing mode lets you drill quietly anywhere before unlocking full Q4–Q6 follow-ups or the 8-interview bundle.',
        bullets: [
          'Free 3-question drill: instant cut-off diagnosis with zero sign-up friction.',
          'Voice Mode: microphone input with hesitation, volume, and filler-word detection.',
          'Silent Typing Mode: practice privately on phones, buses, or shared rooms.',
          'Step 1 ($4.99 USD / ₦4,900 NGN): resumes Q4–Q6 with live follow-ups and a truthful bracketed debrief report.',
          'Step 2 ($14.99 USD / ₦14,900 NGN): 8 full interviews across Standard, Strict, and Hostile 214(b) Trap modes plus a printable DS-160 cheat sheet.',
        ],
      },
      {
        heading: 'For Study-Abroad Agencies & Consultants',
        directAnswer:
          'VisaTrial offers a 25% cash referral program built for study-abroad consultants, education advisors, and travel agencies. When applicants you refer purchase a one-time Single Trial or Full Training Bundle, you earn 25% cash while your students get honest 214(b) rehearsal before embassy day.',
        bullets: [
          '25% cash commission on referred paid trials and training bundles.',
          'Works for global and African applicants with both USD cards and NGN via KoraPay.',
          'No subscription lock-in for students or agencies.',
          'Email support@visatrial.com with your agency details to activate referral tracking.',
        ],
      },
      {
        heading: 'Transparency & Non-Affiliation',
        directAnswer:
          'VisaTrial is a practice simulator only and is not affiliated with the U.S. Department of State, any embassy, or any government agency. We never guarantee visa approval, never publish fabricated pass rates, and label every refusal-rate statistic by its exact fiscal year and source PDF.',
        paragraphs: [
          'Support inquiries: support@visatrial.com. Official refusal-rate benchmarks cited across our guides use U.S. Department of State FY2024 and FY2025 adjusted B-visa PDFs (FY2026 PDFs are not yet published) and Shorelight / Presidents’ Alliance FY2025 FOIA F-1 regional data.',
        ],
        sourceNote: {
          label: 'U.S. Department of State Nonimmigrant Visa Statistics',
          url: STATE_DEPT_SOURCE_URL,
        },
      },
    ],
    related: [
      { label: 'Pricing & NGN Checkout', path: '/pricing', hint: 'One-time USD & NGN plans' },
      { label: 'Best US Visa Mock Interview Tools', path: '/best-us-visa-mock-interview-tools', hint: 'Neutral 6-tool comparison' },
      { label: '214(b) Risk Check Tool', path: '/tools/214b-risk-check', hint: 'Free FY2025 data lookup' },
      { label: 'Frequently Asked Questions', path: '/faq', hint: 'Modes, scope & disclaimers' },
    ],
  },
  '/pricing': {
    path: '/pricing',
    category: 'Pricing',
    navLabel: 'Pricing',
    title: 'VisaTrial Pricing — Free Drill, $4.99 Single Trial & $14.99 Bundle',
    metaDescription:
      'One-time VisaTrial pricing with no subscription: Free 3-question drill, $4.99 USD / ₦4,900 NGN single trial, and $14.99 USD / ₦14,900 NGN 8-interview bundle via USD or KoraPay NGN.',
    h1: 'VisaTrial Pricing',
    summary: `${CANONICAL_ENTITY} Every paid option is a one-time purchase with zero recurring subscription. Start with a free 3-question simulated interview and instant cut-off diagnosis—no account required—then pay only if you want live Q4–Q6 follow-ups or the 8-interview bundle.`,
    schemaType: 'WebPage',
    ctaLabel: 'Try free 3-question drill',
    sections: [
      {
        heading: 'One-Time Plans in USD & NGN',
        directAnswer:
          'VisaTrial offers three clear tiers with no auto-renewal: Free ($0 for a 3-question cut-off drill), Step 1 Single Trial ($4.99 USD / ₦4,900 NGN to resume Q4–Q6 with a truthful bracketed debrief), and Step 2 Full Training Bundle ($14.99 USD / ₦14,900 NGN for 8 full interviews plus a printable DS-160 cheat sheet).',
        table: PRICING_TABLE,
      },
      {
        heading: 'Officer Pressure Modes Included in Step 2',
        directAnswer:
          'The $14.99 USD / ₦14,900 NGN Full Training Bundle unlocks three progressive officer demeanors so you can move from baseline consistency to high-pressure Section 214(b) interruption drills across F-1, B1/B2, and J-1 scenarios.',
        bullets: [
          'Standard Mode: brisk, realistic consular questioning on purpose, funding, and ties.',
          'Strict Mode: shorter patience, sharper follow-ups, and zero tolerance for vague phrases.',
          'Hostile 214(b) Trap Mode: skeptical interruptions testing composure and DS-160 consistency.',
          'Printable DS-160 Cheat Sheet: keep spoken dates, sponsor income, and ties aligned.',
        ],
      },
      {
        heading: 'Local Currency & Referral Notes',
        directAnswer:
          'Nigerian applicants can pay directly in Naira (NGN) via KoraPay—₦4,900 NGN for Step 1 or ₦14,900 NGN for Step 2—without worrying about international card declines. Study-abroad consultants and agencies can also earn 25% cash per referred paid purchase.',
        bullets: [
          'No subscription, no hidden credit expiration.',
          'Voice (hesitation/volume/filler detection) and Silent Typing modes included on every tier.',
          'Disclaimer: practice simulator only; does not guarantee visa approval.',
        ],
      },
    ],
    faqs: [SHARED_FAQS[2], SHARED_FAQS[3], SHARED_FAQS[5], SHARED_FAQS[7]],
    related: [
      { label: 'Compare Mock Interview Tools', path: '/best-us-visa-mock-interview-tools', hint: 'See how pricing stacks up' },
      { label: 'VisaTrial vs Permito', path: '/vs/permito', hint: 'One-time vs refund tier' },
      { label: 'Sponsor Answer Builder', path: '/tools/sponsor-answer-builder', hint: 'Free <15-sec script tool' },
      { label: 'About & Agency Referrals', path: '/about', hint: '25% cash referral program' },
    ],
  },
  '/faq': {
    path: '/faq',
    category: 'FAQ',
    navLabel: 'FAQ',
    title: 'VisaTrial FAQ — Visas, Pricing, Voice/Typing, 214(b) & Disclaimers',
    metaDescription:
      'Direct answers on VisaTrial: F-1, B1/B2, and J-1 scope (no H-1B), USD/NGN pricing via KoraPay, silent typing mode, Hostile 214(b) Trap mode, and disclaimers.',
    h1: 'Frequently Asked Questions',
    summary: `${CANONICAL_ENTITY} Here are straight, verified answers covering supported visa types, one-time USD and NGN pricing, voice versus silent typing, Hostile 214(b) Trap mode, the 25% cash referral program, and non-affiliation disclaimers.`,
    schemaType: 'FAQPage',
    ctaLabel: 'Face the officer free',
    sections: [
      {
        heading: 'At-a-Glance Summary',
        directAnswer:
          'VisaTrial covers F-1, B1/B2, and J-1 visas only (no H-1B). Start free with 3 questions and instant cut-off diagnosis, continue Q4–Q6 for $4.99 USD / ₦4,900 NGN, or unlock 8 full interviews and a printable DS-160 cheat sheet for $14.99 USD / ₦14,900 NGN.',
        table: PRICING_TABLE,
      },
    ],
    faqs: SHARED_FAQS,
    related: [
      { label: 'About VisaTrial', path: '/about', hint: 'Scope & 25% agency referrals' },
      { label: 'F-1 214(b) Questions Guide', path: '/guides/f1-visa-interview-questions-214b', hint: 'Core student triggers' },
      { label: 'Lagos B1/B2 After 214(b)', path: '/guides/us-b1-b2-interview-lagos-after-214b', hint: 'Reapplication checklist' },
      { label: 'J-1 Prep Guide', path: '/guides/j1-visa-interview-prep', hint: 'DS-2019 & return intent' },
    ],
  },
  '/best-us-visa-mock-interview-tools': {
    path: '/best-us-visa-mock-interview-tools',
    category: 'Comparisons',
    navLabel: 'Compare Tools',
    title: 'Best US Visa Mock Interview Tools (2026 Neutral Comparison)',
    metaDescription:
      'Honest comparison of VisaTrial, Permito, MockVisa, Atlys, Visaz, and VisaInterview.ai covering pricing, visa scope, free tiers, and where each tool wins.',
    h1: 'Best US Visa Mock Interview Tools: Neutral Comparison',
    summary: `${CANONICAL_ENTITY} No single practice tool wins every scenario. Below is an honest side-by-side breakdown of six real platforms—including where competitors are stronger than VisaTrial—so you can pick the right fit for your visa type and budget.`,
    schemaType: 'Article',
    ctaLabel: 'Try VisaTrial free (3 questions)',
    sections: [
      {
        heading: 'Side-by-Side Comparison (6 Tools)',
        directAnswer:
          'Choose Atlys for a 100% free unlimited B1/B2 tool and filing ecosystem, Permito for H-1B coverage or a refund tier, MockVisa for a free full F-1 mock, Visaz for native mobile/desktop apps across 205+ countries, VisaInterview.ai for short cramming passes, or VisaTrial for realistic 214(b) cut-off drills and NGN KoraPay pricing.',
        table: COMPETITOR_MATRIX_TABLE,
        sourceNote: {
          label: 'Competitor prices marked with ~ or “check current site pricing” are publicly listed estimates or promos—verify directly on permito.ai, mockvisa.com, atlys.com, visaz.app, and visainterview.ai before purchasing.',
        },
      },
      {
        heading: 'Verified FY2025 Refusal-Rate Context',
        directAnswer:
          'High refusal rates explain why practicing concise, consistent answers matters—especially under INA Section 214(b). Official U.S. State Department FY2025 PDFs show adjusted B-visa refusal rates climbed year-over-year in Kenya (68.23%), Ghana (64.34%), Nigeria (57.00%), and India (22.04%). FY2026 official PDFs are not yet published.',
        table: REFUSAL_RATE_TABLE,
        sourceNote: {
          label: 'Source: U.S. Department of State FY25.pdf & FY24.pdf',
          url: STATE_DEPT_SOURCE_URL,
        },
      },
      {
        heading: 'How to Choose the Right Tool',
        directAnswer:
          'Start with your exact visa category and biggest bottleneck. If you need H-1B practice, skip VisaTrial and check Permito or VisaInterview.ai. If you need to stop freezing, rambling, or sounding rehearsed in a high-scrutiny F-1, B1/B2, or J-1 interview, test VisaTrial’s free 3-question cut-off drill first.',
        bullets: [
          'Pick VisaTrial if: you have an F-1, B1/B2, or J-1 interview, want realistic 214(b) cut-off pressure, need silent typing mode, or want NGN pricing via KoraPay ($4.99 / ₦4,900 or $14.99 / ₦14,900 one-time).',
          'Pick Permito if: you need H-1B support, prefer a ~$59 “Approved or Refund” tier, or want established review listings.',
          'Pick MockVisa if: you are an F-1 applicant who wants your first full mock free or a consultancy seeking B2B packages.',
          'Pick Atlys if: you want a completely free unlimited B1/B2 simulator inside a full filing ecosystem (DS-160 guidance, doc vault, slot tracking).',
          'Pick Visaz if: you want native iOS/Android/Windows apps or practice across 205+ countries.',
          'Pick VisaInterview.ai if: you want short time-boxed unlimited cramming passes (~$3.50/7d or $12/30d promo—verify on site).',
        ],
      },
    ],
    related: [
      { label: 'VisaTrial vs Permito', path: '/vs/permito', hint: 'H-1B & refund tier vs 214(b) drills' },
      { label: 'VisaTrial vs MockVisa', path: '/vs/mockvisa', hint: 'Free full F-1 mock vs cut-off diagnosis' },
      { label: 'VisaTrial vs Atlys', path: '/vs/atlys', hint: 'Dedicated simulator vs visa ecosystem' },
      { label: '214(b) Risk Check Tool', path: '/tools/214b-risk-check', hint: 'Check FY2025 rate by country' },
    ],
  },
  '/vs/permito': {
    path: '/vs/permito',
    category: 'Comparisons',
    navLabel: 'vs Permito',
    title: 'VisaTrial vs Permito — Honest Comparison (F-1, B1/B2, J-1 vs H-1B)',
    metaDescription:
      'Compare VisaTrial and Permito honestly: one-time pricing, visa scope (Permito covers H-1B; VisaTrial covers F-1, B1/B2, J-1 only), NGN KoraPay support, and pressure modes.',
    h1: 'VisaTrial vs Permito',
    summary: `${CANONICAL_ENTITY} Permito (permito.ai) is a strong established alternative with H-1B coverage and a refund-guarantee tier. Below is a candid comparison showing exactly where each platform wins.`,
    schemaType: 'Article',
    ctaLabel: 'Try VisaTrial’s free 3-question drill',
    sections: [
      {
        heading: 'Direct Feature Comparison',
        directAnswer:
          'Permito wins on H-1B coverage, refund-guarantee protection (~$59 tier, check current site pricing), and established review listings. VisaTrial wins on lower one-time entry pricing ($4.99 USD / ₦4,900 NGN or $14.99 USD / ₦14,900 NGN for 8 mocks), NGN payments via KoraPay, silent typing mode, and Hostile 214(b) Trap interruption drills.',
        table: {
          caption: 'VisaTrial vs Permito — Verified Scope & Published Estimates',
          headers: ['Criteria', 'VisaTrial', 'Permito (permito.ai)'],
          rows: [
            ['Supported US Visas', 'F-1, B1/B2, J-1 only (no H-1B)', 'F-1, B1/B2, H-1B'],
            ['Free Entry', '3-question simulated interview + instant cut-off diagnosis (no account)', '~5-minute free trial (check site)'],
            ['Paid Pricing', '$4.99 USD / ₦4,900 NGN (Q4–Q6 + debrief); $14.99 USD / ₦14,900 NGN (8 full mocks + DS-160 cheat sheet)', 'One-time ~$19 (3 mocks), $29 (10 mocks), $59 “Approved or Refund” tier (check current site pricing)'],
            ['NGN / KoraPay', 'Yes (₦4,900 / ₦14,900 via KoraPay)', 'Verify local payment options on permito.ai'],
            ['Input Modes', 'Voice (hesitation/volume/filler detection) + Silent Typing Mode', 'Voice-to-voice'],
            ['Pressure Style', 'Standard, Strict, Hostile 214(b) Trap interruption drills', 'Structured voice-to-voice mock interviews'],
            ['Where Each Wins', 'Lower price, NGN checkout, J-1 support, silent typing, 214(b) cut-off realism', 'H-1B coverage, refund-guarantee tier, established review listings'],
          ],
        },
        sourceNote: {
          label: 'Permito pricing is listed from public estimates—confirm current offers on https://permito.ai.',
          url: 'https://permito.ai',
        },
      },
      {
        heading: 'Which One Should You Pick?',
        directAnswer:
          'Pick Permito if you are interviewing for an H-1B visa or want the peace of mind of a higher-priced refund-guarantee package. Pick VisaTrial if you are applying for F-1, B1/B2, or J-1, want sharper interruption-style 214(b) practice at a lower one-time price, or need NGN KoraPay and silent typing support.',
        bullets: [
          'Choose Permito for: H-1B preparation, “Approved or Refund” tier, established review listings.',
          'Choose VisaTrial for: J-1 coverage, instant cut-off diagnosis without creating an account, Hostile 214(b) Trap drills, silent typing, or paying ₦4,900 / ₦14,900 via KoraPay.',
        ],
      },
    ],
    related: [
      { label: 'Best US Visa Mock Interview Tools', path: '/best-us-visa-mock-interview-tools', hint: 'All 6 tools compared' },
      { label: 'VisaTrial vs MockVisa', path: '/vs/mockvisa', hint: 'F-1 mock comparison' },
      { label: 'VisaTrial vs Atlys', path: '/vs/atlys', hint: 'Free B1/B2 tool vs 214(b) drills' },
      { label: 'Pricing Details', path: '/pricing', hint: 'USD & NGN breakdown' },
    ],
  },
  '/vs/mockvisa': {
    path: '/vs/mockvisa',
    category: 'Comparisons',
    navLabel: 'vs MockVisa',
    title: 'VisaTrial vs MockVisa — Honest Comparison for F-1, B1/B2 & J-1',
    metaDescription:
      'Neutral comparison of VisaTrial and MockVisa (mockvisa.com): free first full F-1 mock & B2B packages vs VisaTrial’s F-1, B1/B2, J-1 interruption drills and NGN KoraPay pricing.',
    h1: 'VisaTrial vs MockVisa',
    summary: `${CANONICAL_ENTITY} MockVisa (mockvisa.com) focuses primarily on F-1 voice interviews (“Officer Rohan”) and stands out with a free first full mock and B2B consultancy packages. Here is how both tools compare honestly.`,
    schemaType: 'Article',
    ctaLabel: 'Try VisaTrial free (no account)',
    sections: [
      {
        heading: 'Direct Feature Comparison',
        directAnswer:
          'MockVisa wins if you want your entire first F-1 mock interview free or need B2B consultancy packages. VisaTrial wins if you need B1/B2 or J-1 support alongside F-1, instant 3-question cut-off diagnosis without signing up, silent typing mode, NGN payments via KoraPay, or Hostile 214(b) Trap pressure drills.',
        table: {
          caption: 'VisaTrial vs MockVisa — Verified Scope & Public Features',
          headers: ['Criteria', 'VisaTrial', 'MockVisa (mockvisa.com)'],
          rows: [
            ['Supported US Visas', 'F-1, B1/B2, J-1 only (no H-1B)', 'Primarily F-1'],
            ['Free Tier', '3-question simulated interview + instant cut-off diagnosis (no account)', 'First full mock interview free'],
            ['Paid Pricing', '$4.99 USD / ₦4,900 NGN (Q4–Q6); $14.99 USD / ₦14,900 NGN (8 full mocks + DS-160 cheat sheet)', 'Credit packs (check current site pricing on mockvisa.com)'],
            ['Input Modes', 'Voice (hesitation/volume/filler detection) + Silent Typing Mode', 'Voice AI (“Officer Rohan”)'],
            ['Agency / B2B', '25% cash referral program for study-abroad consultants & agencies', 'Dedicated B2B consultancy packages'],
            ['Where Each Wins', 'B1/B2 & J-1 coverage, silent typing, instant cut-off drills, NGN KoraPay, transparent flat pricing', 'Full first free F-1 interview and B2B consultancy packages'],
          ],
        },
        sourceNote: {
          label: 'Verify current MockVisa credit-pack pricing directly on https://mockvisa.com.',
          url: 'https://mockvisa.com',
        },
      },
      {
        heading: 'Practical Recommendation',
        directAnswer:
          'If you are strictly an F-1 student looking for a free full-length baseline mock, testing MockVisa first makes total sense. Pair or follow it with VisaTrial when you want high-pressure 214(b) interruptions, silent typing on the move, truthful bracketed debriefs, or B1/B2 and J-1 rehearsal.',
        bullets: [
          'F-1 applicants can even run MockVisa’s free full mock plus VisaTrial’s no-account 3-question cut-off drill to compare feedback styles.',
          'B1/B2 and J-1 applicants get dedicated visa-specific questioning on VisaTrial rather than an F-1-only focus.',
        ],
      },
    ],
    related: [
      { label: 'F-1 214(b) Interview Guide', path: '/guides/f1-visa-interview-questions-214b', hint: 'Top student triggers' },
      { label: 'Best US Visa Mock Interview Tools', path: '/best-us-visa-mock-interview-tools', hint: 'All 6 tools compared' },
      { label: 'VisaTrial vs Permito', path: '/vs/permito', hint: 'Refund tier vs 214(b) drills' },
      { label: 'Sponsor Answer Builder', path: '/tools/sponsor-answer-builder', hint: 'Build a <15-sec sponsor answer' },
    ],
  },
  '/vs/atlys': {
    path: '/vs/atlys',
    category: 'Comparisons',
    navLabel: 'vs Atlys',
    title: 'VisaTrial vs Atlys — Free B1/B2 Ecosystem vs 214(b) Pressure Drills',
    metaDescription:
      'Compare VisaTrial and Atlys neutrally. Atlys offers a 100% free unlimited B1/B2 simulator and full visa-filing ecosystem; VisaTrial specializes in F-1, B1/B2, and J-1 214(b) cut-off drills.',
    h1: 'VisaTrial vs Atlys',
    summary: `${CANONICAL_ENTITY} Atlys (atlys.com) offers a completely free unlimited B1/B2 simulator backed by a huge Trustpilot review base (~8,900+ reviews) and a full visa-filing ecosystem. Here is where each product fits best.`,
    schemaType: 'Article',
    ctaLabel: 'Test VisaTrial’s cut-off drill free',
    sections: [
      {
        heading: 'Direct Feature Comparison',
        directAnswer:
          'Atlys clearly wins on price for B1/B2 (100% free unlimited simulator), brand scale (~8,900+ Trustpilot reviews), and end-to-end visa filing tools like DS-160 guidance, document vaults, and slot tracking. VisaTrial wins when you want F-1 or J-1 drills, voice hesitation/volume/filler cut-offs, silent typing, or Hostile 214(b) Trap pressure.',
        table: {
          caption: 'VisaTrial vs Atlys — Honest Scope Comparison',
          headers: ['Criteria', 'VisaTrial', 'Atlys (atlys.com)'],
          rows: [
            ['Primary Category', 'Dedicated US embassy mock interview simulator (practice only)', 'Full visa-filing ecosystem + free B1/B2 simulator'],
            ['Supported US Visas (Mock)', 'F-1, B1/B2, J-1 only (no H-1B)', 'B1/B2 unlimited free simulator (check site for other types)'],
            ['Cost of Mock Practice', 'Free 3-Q drill; $4.99 USD / ₦4,900 NGN (Q4–Q6); $14.99 USD / ₦14,900 NGN (8 full mocks)', '100% free unlimited B1/B2 simulator'],
            ['Ecosystem Extras', 'Printable DS-160 cheat sheet (in Step 2 bundle); no filing services', 'DS-160 guidance, document vault, appointment slot tracking'],
            ['Social Proof', 'Newer specialist tool focused on 214(b) cut-off realism', 'Large established base (~8,900+ Trustpilot reviews)'],
            ['214(b) Interruption Drills', 'Yes — Standard, Strict & Hostile 214(b) Trap + hesitation/volume/filler cut-offs', 'Standard free B1/B2 practice flow'],
          ],
        },
        sourceNote: {
          label: 'Check current Atlys features and availability directly on https://www.atlys.com.',
          url: 'https://www.atlys.com',
        },
      },
      {
        heading: 'When to Use Each (or Both)',
        directAnswer:
          'Use Atlys for free unlimited B1/B2 warm-ups, document organization, DS-160 guidance, and slot tracking. Use VisaTrial right before your appointment—especially after a prior 214(b) refusal or for F-1 and J-1 visas—to stress-test whether your answers survive brisk interruptions, hesitation checks, and skeptical follow-ups.',
        bullets: [
          'Atlys is unbeatable for zero-cost B1/B2 volume and application logistics.',
          'VisaTrial does not file forms or track slots; it exists solely to expose weak, rambling, or rehearsed answers under embassy-window pressure.',
        ],
      },
    ],
    related: [
      { label: 'Lagos B1/B2 After 214(b) Guide', path: '/guides/us-b1-b2-interview-lagos-after-214b', hint: 'FY2025 Nigeria 57.00% rate' },
      { label: 'Best US Visa Mock Interview Tools', path: '/best-us-visa-mock-interview-tools', hint: 'All 6 tools compared' },
      { label: 'VisaTrial vs Permito', path: '/vs/permito', hint: 'H-1B & refund tier vs drills' },
      { label: '214(b) Risk Check Tool', path: '/tools/214b-risk-check', hint: 'Official FY2025 B-visa rates' },
    ],
  },
  '/guides/us-b1-b2-interview-lagos-after-214b': {
    path: '/guides/us-b1-b2-interview-lagos-after-214b',
    category: 'Guides',
    navLabel: 'Lagos B1/B2 Guide',
    title: 'US B1/B2 Interview in Lagos After a 214(b) Refusal (FY2025 Data)',
    metaDescription:
      'Prepare for a US B1/B2 interview in Lagos after Section 214(b). Includes official State Dept FY2025 Nigeria (57.00%), Ghana (64.34%), and Kenya (68.23%) refusal rates.',
    h1: 'US B1/B2 Interview in Lagos After a 214(b) Refusal',
    summary: `${CANONICAL_ENTITY} According to official U.S. State Department PDFs, Nigeria’s adjusted B-visa refusal rate rose to 57.00% in FY2025 (up from 46.51% in FY2024). Reapplying successfully after a 214(b) refusal requires clearer facts, genuine updates where applicable, and calm answers under rapid follow-up questioning.`,
    schemaType: 'Article',
    ctaLabel: 'Practice Lagos B1/B2 drill free',
    sections: [
      {
        heading: 'Official FY2025 B-Visa Refusal Rates (Context)',
        directAnswer:
          'Official U.S. Department of State FY25.pdf and FY24.pdf reports show adjusted B1/B2 refusal rates rising across every major market we track: Kenya hit 68.23%, Ghana 64.34%, Nigeria 57.00%, and India 22.04% in FY2025. Note that FY2026 official PDFs have not yet been published.',
        table: REFUSAL_RATE_TABLE,
        sourceNote: {
          label: 'Source: U.S. Department of State FY25.pdf & FY24.pdf',
          url: STATE_DEPT_SOURCE_URL,
        },
      },
      {
        heading: 'Why Reapplicants Get Cut Off Quickly in Lagos',
        directAnswer:
          'After a prior Section 214(b) refusal, consular officers focus tightly on what changed and whether your story matches your updated DS-160. Most fast refusals happen when applicants launch into defensive speeches, give vague trip plans, or sound rehearsed under mid-sentence follow-ups.',
        bullets: [
          'Defending the last interview instead of answering the exact new question in one sentence.',
          'Saying “just tourism and visiting friends” without exact dates, city, host relationship, or return date.',
          'Unclear trip funding—who pays, their exact profession, annual income, and why they are paying.',
          'Speaking in memorized paragraphs that crumble the moment the officer interrupts.',
        ],
      },
      {
        heading: '4-Step Lagos B1/B2 Reapplication Checklist',
        directAnswer:
          'Before your next appointment, lock down four concise facts you can deliver in under 15 seconds each: exact trip purpose and duration, verifiable income and work ties in Nigeria, consistent DS-160 disclosures (including prior refusal and U.S. relatives), and what concretely changed since last time.',
        bullets: [
          'Purpose & Duration: “I’m traveling to Houston for 10 days in [month] to attend [event/host] and returning to work on [date].”',
          'Ties to Nigeria: state your exact role, employer or business tenure, and immediate obligations awaiting you.',
          'DS-160 Consistency: verify income, travel history, prior refusals, and U.S. contacts word-for-word.',
          'Pressure Rehearsal: drill Standard, Strict, and Hostile 214(b) Trap modes so interruptions don’t trigger hesitation.',
        ],
      },
      {
        heading: 'High-Frequency Prior-214(b) Questions to Drill',
        directAnswer:
          'Practice these four questions out loud (or in silent typing mode) keeping every first answer under two short sentences so you stay crisp when the officer follows up.',
        bullets: [
          'What has changed in your life since your last visa refusal?',
          'Why do you need to travel to the United States right now, and for how long?',
          'Who is sponsoring this trip, what do they do, and how much do they earn?',
          'Do you have relatives in the United States, and what is their immigration status?',
        ],
      },
    ],
    related: [
      { label: '214(b) Risk Check Tool', path: '/tools/214b-risk-check', hint: 'Check FY2025 country rate' },
      { label: 'Sponsor Answer Builder', path: '/tools/sponsor-answer-builder', hint: 'Craft a <15-sec funding answer' },
      { label: 'VisaTrial vs Atlys', path: '/vs/atlys', hint: 'Free B1/B2 tool vs 214(b) drills' },
      { label: 'Pricing & KoraPay NGN', path: '/pricing', hint: '₦4,900 trial / ₦14,900 bundle' },
    ],
  },
  '/guides/f1-visa-interview-questions-214b': {
    path: '/guides/f1-visa-interview-questions-214b',
    category: 'Guides',
    navLabel: 'F-1 214(b) Guide',
    title: 'F-1 Visa Interview Questions & Section 214(b) Triggers (FY2025 FOIA)',
    metaDescription:
      'Master F-1 student visa interview questions and 214(b) triggers with FY2025 FOIA regional refusal figures: Africa ~64%, India ~61%, Global ~35%.',
    h1: 'F-1 Visa Interview Questions & Section 214(b) Triggers',
    summary: `${CANONICAL_ENTITY} According to FY2025 FOIA figures reported by Shorelight and the Presidents’ Alliance (April 2026), global F-1 refusals averaged ~35%, while Africa regional (~64%) and India (~61%) faced far steeper scrutiny—making crisp funding and school-fit answers essential.`,
    schemaType: 'Article',
    ctaLabel: 'Practice F-1 interview free',
    sections: [
      {
        heading: 'FY2025 F-1 FOIA Regional Refusal Rates',
        directAnswer:
          'Student visa scrutiny varies sharply by region. Shorelight and Presidents’ Alliance FY2025 FOIA data (released April 2026) puts the global F-1 refusal rate near 35%, with Africa around 64%, India around 61%, South America around 22%, and Europe around 9%.',
        table: F1_RATE_TABLE,
        sourceNote: {
          label: 'Source: Shorelight / Presidents’ Alliance April 2026 FOIA report (FY2025 data).',
        },
      },
      {
        heading: 'The 4 Core Questions Officers Ask F-1 Students',
        directAnswer:
          'Consular officers quickly test three pillars under Section 214(b): legitimate academic intent, credible full-program funding matching your I-20, and realistic plans outside the U.S. after graduation. Every opening question aims at one of those pillars.',
        bullets: [
          'Why this specific university and degree program (name actual courses, labs, or faculty focus—not rankings)?',
          'How does this degree build directly on your previous degree or current work experience?',
          'Who is sponsoring your tuition and living costs, what is their exact job, and what is their annual income?',
          'What specific role or next step will you return to after completing your program?',
        ],
      },
      {
        heading: 'Common Section 214(b) Failure Triggers',
        directAnswer:
          'Most F-1 refusals are triggered by vagueness and mismatch, not bad English. Naming a distant relative without clear income proof, contradicting your I-20 funding figures, or sounding like a copied YouTube script signals weak intent immediately.',
        bullets: [
          'Generic praise (“good weather, top ranked, great opportunities”) instead of concrete curriculum fit.',
          'Unable to state your sponsor’s exact job title, home city, and rough annual income in one sentence.',
          'Spoken funding totals that clash with your I-20 or DS-160.',
          'Open-ended post-grad statements implying permanent stay in the United States.',
        ],
      },
    ],
    related: [
      { label: 'Sponsor Answer Builder', path: '/tools/sponsor-answer-builder', hint: 'Draft a crisp 2-sentence answer' },
      { label: '214(b) Risk Check Tool', path: '/tools/214b-risk-check', hint: 'Check FY2025 regional F-1 rate' },
      { label: 'VisaTrial vs MockVisa', path: '/vs/mockvisa', hint: 'Compare F-1 prep tools' },
      { label: 'J-1 Visa Prep Guide', path: '/guides/j1-visa-interview-prep', hint: 'Exchange visitor tips' },
    ],
  },
  '/guides/j1-visa-interview-prep': {
    path: '/guides/j1-visa-interview-prep',
    category: 'Guides',
    navLabel: 'J-1 Prep Guide',
    title: 'J-1 Exchange Visitor Visa Interview Preparation Guide',
    metaDescription:
      'Prepare for your J-1 exchange visitor visa interview: DS-2019 accuracy, sponsor details, funding clarity, program goals, and Section 214(b) return intent.',
    h1: 'J-1 Exchange Visitor Visa Interview Preparation Guide',
    summary: `${CANONICAL_ENTITY} J-1 interviews are fast checks on three things: whether you truly understand your exchange program and DS-2019 details, how the stay is funded, and what concrete plan brings you back home when the program ends.`,
    schemaType: 'Article',
    ctaLabel: 'Practice J-1 interview free',
    sections: [
      {
        heading: 'Core J-1 Questions to Know Cold',
        directAnswer:
          'Unlike open-ended travel or work inquiries, a J-1 interview anchors directly on your DS-2019. Know your exchange category, sponsor organization name, host institution or site, exact start/end dates, and funding breakdown so you can answer without pausing to flip through papers.',
        bullets: [
          'What is the purpose of your J-1 exchange, and who is your designated sponsor organization?',
          'Where is your host site located, and what are your exact program start and end dates?',
          'How are tuition, housing, and living costs funded (stipend, scholarship, university, or personal)?',
          'How will you apply what you learn back in your home country once the exchange finishes?',
        ],
      },
      {
        heading: 'Common J-1 Mistakes That Trigger Refusal',
        directAnswer:
          'Officers refuse J-1 applicants under Section 214(b) when the applicant describes a temporary cultural or academic exchange like a permanent relocation, forgets core DS-2019 facts, or cannot tie the exchange to existing studies or career obligations at home.',
        bullets: [
          'Framing the program as a vague “opportunity to work in America” instead of a defined exchange.',
          'Confusing the host organization with the DS-2019 program sponsor or missing funding numbers.',
          'Giving overly rehearsed monologues instead of crisp 1–2 sentence answers.',
          'Ignoring how the program connects to your degree completion, employer, or research track back home.',
        ],
      },
      {
        heading: 'How to Drill Before Appointment Day',
        directAnswer:
          'Select J-1 in VisaTrial’s intake to practice brisk consular questioning in either Voice Mode (hesitation, volume, and filler detection) or Silent Typing Mode. Start with the free 3-question cut-off drill, with optional continuation to Q4–Q6 ($4.99 USD / ₦4,900 NGN) or the 8-interview bundle ($14.99 USD / ₦14,900 NGN).',
        bullets: [
          'Keep every answer tied strictly to your DS-2019 and DS-160.',
          'Verify whether the two-year home-country physical presence requirement (Section 212(e)) applies to your program and be prepared to answer honestly.',
        ],
      },
    ],
    related: [
      { label: 'Sponsor Answer Builder', path: '/tools/sponsor-answer-builder', hint: 'Tighten funding answers' },
      { label: 'F-1 214(b) Guide', path: '/guides/f1-visa-interview-questions-214b', hint: 'Shared 214(b) triggers' },
      { label: 'VisaTrial Pricing', path: '/pricing', hint: 'Free drill & one-time tiers' },
      { label: 'Frequently Asked Questions', path: '/faq', hint: 'Modes & disclaimers' },
    ],
  },
  '/tools/214b-risk-check': {
    path: '/tools/214b-risk-check',
    category: 'Tools',
    navLabel: '214(b) Risk Check',
    title: 'Free 214(b) Risk Check Tool — Official FY2025 Refusal Rates',
    metaDescription:
      'Free zero-sign-up lookup tool: select your country/region and US visa type (B1/B2, F-1, or J-1) to see official FY2025 State Dept or FOIA refusal rates and the top rule officers test.',
    h1: 'Free 214(b) Refusal Rate & Risk Check',
    summary: `${CANONICAL_ENTITY} Use this free instant tool—no account or AI wait required—to check verified FY2025 U.S. State Department B-visa rates or FY2025 FOIA F-1 regional figures, plus the exact rule officers test at your window.`,
    schemaType: 'WebApplication',
    ctaLabel: 'Face the officer',
    sections: [
      {
        heading: 'Verified Data Sources Used in This Tool',
        directAnswer:
          'B1/B2 numbers come directly from official U.S. Department of State adjusted B-visa refusal rate PDFs (FY25.pdf and FY24.pdf; FY2026 PDFs are not yet published). F-1 regional figures come from Shorelight / Presidents’ Alliance April 2026 FOIA reporting on FY2025 outcomes.',
        table: REFUSAL_RATE_TABLE,
        sourceNote: {
          label: 'Source: U.S. Department of State Nonimmigrant Visa Statistics',
          url: STATE_DEPT_SOURCE_URL,
        },
      },
      {
        heading: 'FY2025 F-1 FOIA Regional Reference',
        directAnswer:
          'For student visas, regional FOIA data shows sharp contrast between Africa (~64%), India (~61%), the global average (~35%), South America (~22%), and Europe (~9%). Regional rates never decide your individual interview—they show why crisp answers matter.',
        table: F1_RATE_TABLE,
      },
    ],
    related: [
      { label: 'Sponsor Answer Builder', path: '/tools/sponsor-answer-builder', hint: 'Free 2-sentence funding builder' },
      { label: 'Lagos B1/B2 After 214(b) Guide', path: '/guides/us-b1-b2-interview-lagos-after-214b', hint: 'Reapplication checklist' },
      { label: 'F-1 214(b) Triggers Guide', path: '/guides/f1-visa-interview-questions-214b', hint: 'Student interview prep' },
      { label: 'Compare Mock Interview Tools', path: '/best-us-visa-mock-interview-tools', hint: '6-tool honest matrix' },
    ],
  },
  '/tools/sponsor-answer-builder': {
    path: '/tools/sponsor-answer-builder',
    category: 'Tools',
    navLabel: 'Sponsor Builder',
    title: 'Free Visa Sponsor Answer Builder — Crisp <15-Second Script',
    metaDescription:
      'Build a truthful, under-15-second 2-sentence US visa sponsor answer covering relationship, exact profession, annual income, home city, and tuition or trip scope. Free, no sign-up.',
    h1: 'Free Sponsor Answer Builder',
    summary: `${CANONICAL_ENTITY} Build a truthful, crisp 2-sentence sponsor answer you can deliver in under 15 seconds—covering relationship, exact profession, annual income, home city, and tuition or trip scope—then copy it or practice saying it out loud.`,
    schemaType: 'WebApplication',
    ctaLabel: 'Practice saying it out loud',
    sections: [
      {
        heading: 'Why Short, Concrete Sponsor Answers Win',
        directAnswer:
          'When a consular officer asks “Who is paying for your trip or studies?”, they want four verifiable facts immediately: who the sponsor is, what they actually do for a living, how much they earn, and what exact costs they are covering—without filler, hesitation, or memorized slogans.',
        bullets: [
          'Name the exact relationship and home city rather than saying “my uncle abroad.”',
          'State a specific profession (e.g., “civil engineer” or “owner of a medical supply distributor”), not “businessman.”',
          'Match the income figure and tuition/trip scope strictly to your I-20, DS-2019, or DS-160.',
          'Aim for 2 short sentences spoken calmly in 10–15 seconds.',
        ],
      },
      {
        heading: 'Truthfulness Reminder',
        directAnswer:
          'Never invent income numbers, job titles, or sponsor relationships. This builder formats facts you already hold truthfully so you stop rambling or contradicting your own paperwork under embassy-window pressure.',
      },
    ],
    related: [
      { label: '214(b) Risk Check Tool', path: '/tools/214b-risk-check', hint: 'Check FY2025 refusal rates' },
      { label: 'F-1 214(b) Triggers Guide', path: '/guides/f1-visa-interview-questions-214b', hint: 'Funding follow-up prep' },
      { label: 'J-1 Prep Guide', path: '/guides/j1-visa-interview-prep', hint: 'DS-2019 & funding tips' },
      { label: 'VisaTrial Pricing', path: '/pricing', hint: 'Free 3-Q drill & paid tiers' },
    ],
  },
  '/terms': {
    path: '/terms',
    category: 'Legal',
    navLabel: 'Terms & Conditions',
    title: 'Terms & Conditions — VisaTrial',
    metaDescription:
      'Terms & Conditions governing use of VisaTrial, an AI-powered US embassy mock interview simulator for F-1, B1/B2, and J-1 visa applicants.',
    h1: 'Terms & Conditions',
    summary:
      'These Terms & Conditions govern your access to and use of VisaTrial, an independent AI-powered US embassy mock interview practice simulator for F-1, B1/B2, and J-1 visa applicants. By using the site or completing a purchase, you agree to these terms.',
    schemaType: 'WebPage',
    ctaLabel: 'Start free 3-question drill',
    sections: [
      {
        heading: '1. About VisaTrial & Non-Affiliation Disclaimer',
        directAnswer:
          'VisaTrial is an independent educational practice simulator designed to help F-1 (Student), B1/B2 (Visitor / Business), and J-1 (Exchange Visitor) applicants practice answering interview questions under timed pressure.',
        bullets: [
          'VisaTrial is NOT affiliated with, endorsed by, or connected to the U.S. Department of State, any U.S. embassy or consulate, or any government agency.',
          'VisaTrial provides interview practice and educational feedback only. It does NOT provide legal advice or immigration representation.',
          'Using VisaTrial does NOT guarantee visa approval or influence any consular officer’s decision.',
        ],
      },
      {
        heading: '2. Eligibility & Account Access',
        directAnswer:
          'You must be at least 18 years old to purchase or use VisaTrial, or have the consent of a parent or legal guardian if preparing for an F-1 or J-1 student/exchange visa.',
        paragraphs: [
          'The free 3-question drill requires no account. When you complete a paid checkout or save your risk file, we associate your interview credits, text transcripts, and debrief reports with the email address you provide. You can restore access anytime via a one-time sign-in magic link sent to that email.',
          'You are responsible for maintaining access to the email account linked to your purchases and must not share or resell access to your paid credits.',
        ],
      },
      {
        heading: '3. Pricing & One-Time Payments',
        directAnswer:
          'All paid plans on VisaTrial are strictly one-time purchases. There are no recurring subscriptions or automatic renewals.',
        bullets: [
          'Free 3-Question Cut-Off Drill: $0 — instant simulated interview with cut-off diagnosis in voice or silent typing mode.',
          'Single Trial (Continue Q4–Q6): $4.99 USD or ₦4,900 NGN one-time — resumes your interview with live follow-ups and a debrief report.',
          'Full Training Bundle: $14.99 USD or ₦14,900 NGN one-time — 8 full interviews across Standard, Strict, and Hostile 214(b) Trap modes plus a printable DS-160 Safe-Answer Cheat Sheet.',
          'Payments are processed securely by authorized third-party payment gateways, including Paystack and KoraPay. VisaTrial never receives or stores your card number, CVV, or bank PIN.',
        ],
      },
      {
        heading: '4. Acceptable Use & Applicant Truthfulness',
        directAnswer:
          'You agree to use VisaTrial strictly for lawful, personal interview preparation and to provide truthful information in all real consular proceedings.',
        bullets: [
          'Do not scrape, copy, resell, reverse-engineer, automate abusive requests, or attempt to disrupt VisaTrial’s servers or AI services.',
          'You are solely responsible for speaking truthfully during any real embassy interview and ensuring consistency with your DS-160, I-20, or DS-2019. VisaTrial never encourages false statements or misrepresentation under INA 212(a)(6)(C)(i).',
        ],
      },
      {
        heading: '5. Referral Program',
        directAnswer:
          'VisaTrial offers an optional referral program that pays a 25% commission on completed, non-refunded paid referrals made through your unique referral link.',
        paragraphs: [
          'Eligible referral commissions are paid weekly via bank transfer or PayPal upon claiming via support@visatrial.com. Self-referrals, spam, duplicate accounts, and refunded, disputed, or fraudulent transactions are ineligible and may be forfeited.',
        ],
      },
      {
        heading: '6. Intellectual Property, Liability & Contact',
        directAnswer:
          'VisaTrial owns all simulator software, prompts, officer audio assets, UI designs, and branding. The service is provided on an “as is” and “as available” basis.',
        paragraphs: [
          'To the maximum extent permitted by law, VisaTrial is not liable for indirect, incidental, or consequential damages, including visa refusal outcomes, travel losses, or government application fees. Our total cumulative liability for any claim is limited to the amount you actually paid to VisaTrial during the 30 days preceding the claim.',
          'We may update these Terms & Conditions periodically by posting a revised version with an updated date on this page. For questions, contact support@visatrial.com.',
        ],
      },
    ],
    related: [
      { label: 'Privacy Policy', path: '/privacy', hint: 'How we handle your data & audio' },
      { label: 'Cancellation & Refund Policy', path: '/refund-policy', hint: 'No subscriptions & 7-day refunds' },
      { label: 'VisaTrial Pricing', path: '/pricing', hint: 'One-time plans & NGN/USD rates' },
      { label: 'FAQ', path: '/faq', hint: 'Common questions answered' },
    ],
  },
  '/privacy': {
    path: '/privacy',
    category: 'Legal',
    navLabel: 'Privacy Policy',
    title: 'Privacy Policy — VisaTrial',
    metaDescription:
      'Privacy Policy explaining what data VisaTrial collects, how voice audio and transcripts are handled, our third-party processors, and how to delete your data.',
    h1: 'Privacy Policy',
    summary:
      'This Privacy Policy explains what information VisaTrial collects when you use our US embassy mock interview simulator, how we protect it, which service providers help operate the service, and how you can request deletion of your data at any time.',
    schemaType: 'WebPage',
    ctaLabel: 'Start free 3-question drill',
    sections: [
      {
        heading: '1. Information We Collect',
        directAnswer:
          'We collect only the information needed to run your mock interview, deliver your debrief report, verify payments, and keep the platform reliable.',
        bullets: [
          'Intake Profile Answers: Visa category (F-1, B1/B2, or J-1), refusal history, sponsor type, home ties, appointment window, stakes, and biggest worry. During the free drill, these stay locally in your browser; they are sent to our servers only if you save a risk file by email or complete checkout.',
          'Email Address: Provided voluntarily when you save a risk file, complete checkout, or request a dashboard sign-in magic link.',
          'Voice Audio & Transcripts: During the free Q1–Q3 drill, recorded audio stays strictly inside your browser memory (RAM) and is never uploaded to our servers. During paid Q4–Q6 or Full Training voice sessions, audio is transmitted solely for real-time speech-to-text transcription and is not permanently stored. Text transcripts and debrief reports are saved so you can review them in your dashboard.',
          'Payment Metadata: Payment provider, transaction reference, plan, amount, currency, credits granted, and payment status. We never see or store full card numbers, CVVs, or bank PINs.',
          'Basic Technical Analytics: An anonymized browser visitor ID, device/browser type, approximate country code, referral/UTM source, and funnel interaction events used to diagnose drop-offs and broken experiences.',
        ],
      },
      {
        heading: '2. How We Use Your Information',
        directAnswer:
          'VisaTrial does NOT sell, rent, or trade your personal information to advertisers or third parties.',
        bullets: [
          'Operate the interview simulator, generate adaptive follow-up questions, and produce your post-interview debrief report.',
          'Verify one-time payments, grant interview credits, and track eligible referral commissions.',
          'Send transactional emails such as saved risk files and passwordless dashboard sign-in links.',
          'Detect fraud or abuse, debug mobile/browser issues, and improve simulation accuracy.',
        ],
      },
      {
        heading: '3. Third-Party Service Providers',
        directAnswer:
          'We share data only with trusted infrastructure and payment providers strictly necessary to deliver VisaTrial:',
        bullets: [
          'Cloudflare: Global hosting, edge Workers compute, and D1 database storage.',
          'Paystack & KoraPay: Secure checkout and payment verification (subject to their own privacy and PCI-DSS policies).',
          'Deepgram: Real-time speech-to-text transcription and officer voice synthesis for paid voice sessions.',
          'OpenRouter / AI Inference Providers: Generating adaptive paid follow-up questions and debrief feedback from text transcripts.',
          'Resend: Delivering transactional emails (magic sign-in links and saved risk files).',
        ],
      },
      {
        heading: '4. Local Storage & Browser Persistence',
        directAnswer:
          'VisaTrial uses browser localStorage to save your draft answers, active interview progress, referral attribution, and pending payment reference so mobile users do not lose their spot if a tab reloads or a bank app switches focus.',
        paragraphs: [
          'You can clear localStorage at any time through your browser settings. Note that unpaid Q1–Q3 voice recordings stay in temporary memory only and vanish as soon as you close or reset the session.',
        ],
      },
      {
        heading: '5. Data Retention & Deletion Rights',
        directAnswer:
          'You can request a copy of your stored data or permanent deletion of your account, transcripts, email leads, and analytics records at any time.',
        paragraphs: [
          'We retain paid session transcripts and payment records as long as needed to provide your dashboard access and comply with accounting or legal obligations. To request access or permanent deletion, email support@visatrial.com from the email address associated with your account. We process verified deletion requests within 7 business days.',
        ],
      },
    ],
    related: [
      { label: 'Terms & Conditions', path: '/terms', hint: 'Rules of use & disclaimer' },
      { label: 'Cancellation & Refund Policy', path: '/refund-policy', hint: 'No subscriptions & 7-day refunds' },
      { label: 'About VisaTrial', path: '/about', hint: 'How our simulator works' },
      { label: 'FAQ', path: '/faq', hint: 'Common questions answered' },
    ],
  },
  '/refund-policy': {
    path: '/refund-policy',
    category: 'Legal',
    navLabel: 'Refund Policy',
    title: 'Cancellation & Refund Policy — VisaTrial',
    metaDescription:
      'Clear cancellation and refund rules for VisaTrial one-time purchases, including our 7-day refund eligibility window, processing timeline, and support contact.',
    h1: 'Cancellation & Refund Policy',
    summary:
      'VisaTrial charges one-time payments only—there are no subscriptions to cancel. Eligible refunds are issued within 7 days of purchase for unused orders, duplicate charges, or unresolved technical failures, and returned to your original payment method within 5–10 business days.',
    schemaType: 'WebPage',
    ctaLabel: 'View pricing',
    sections: [
      {
        heading: '1. Cancellation Policy (No Subscriptions)',
        directAnswer:
          'VisaTrial does NOT offer recurring subscriptions, memberships, or automatic renewals.',
        paragraphs: [
          'Both the Single Trial ($4.99 USD / ₦4,900 NGN) and the Full Training Bundle ($14.99 USD / ₦14,900 NGN) are strictly one-time purchases. There is nothing to cancel, and you will never be charged again unless you explicitly initiate a new checkout.',
        ],
      },
      {
        heading: '2. Refund Eligibility (7-Day Window)',
        directAnswer:
          'Because paid plans unlock immediate digital access to live AI voice/text interviews and debrief reports, consumed sessions are generally non-refundable. However, we grant a full refund when requested within 7 days of purchase in any of the following cases:',
        bullets: [
          'Unused Purchase: You bought a Single Trial or Full Training Bundle and have started or consumed 0 paid interviews.',
          'Duplicate Charge: You were accidentally billed twice for the same order (verified via transaction reference).',
          'Technical Failure: A verified platform or checkout-unlock error prevented you from accessing your paid interview and our team could not resolve or restore access within 24 hours.',
        ],
      },
      {
        heading: '3. Partial Refunds on Full Training Bundles',
        directAnswer:
          'If a verified technical outage affects part of your 8-interview Full Training Bundle within 7 days of purchase, we will either immediately restore the affected interview credit(s) to your account or issue a pro-rated refund for the unused interviews.',
      },
      {
        heading: '4. Non-Refundable Situations',
        directAnswer:
          'Refunds are not available in the following situations:',
        bullets: [
          'Embassy or consular visa refusals/outcomes — VisaTrial is an independent practice simulator and does not guarantee visa approval.',
          'Change of mind after you have completed a paid interview or generated your debrief report.',
          'Refund requests submitted more than 7 calendar days after the transaction date.',
        ],
      },
      {
        heading: '5. How to Request a Refund & Processing Timeline',
        directAnswer:
          'To request a refund, email support@visatrial.com with your checkout email address, payment reference, and a brief description of the issue.',
        bullets: [
          'Review time: We acknowledge and review all refund requests within 2 business days.',
          'Payout method & timeline: Approved refunds are processed back to your original payment method via Paystack or KoraPay within 5–10 business days, depending on your bank or card issuer.',
          'Dispute help: Please reach out to support@visatrial.com first so we can resolve billing issues quickly.',
        ],
      },
    ],
    related: [
      { label: 'Terms & Conditions', path: '/terms', hint: 'Service terms & disclaimer' },
      { label: 'Privacy Policy', path: '/privacy', hint: 'How your data is handled' },
      { label: 'VisaTrial Pricing', path: '/pricing', hint: 'One-time plans & NGN/USD rates' },
      { label: 'FAQ', path: '/faq', hint: 'Common questions answered' },
    ],
  },
};

export function isGeoInfoPath(pathname: string): pathname is GeoInfoPath {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return (GEO_INFO_PATHS as readonly string[]).includes(clean);
}

export function isGeoToolPath(pathname: string): pathname is GeoToolPath {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return (GEO_TOOL_PATHS as readonly string[]).includes(clean);
}

export function isGeoSsrPath(pathname: string): pathname is GeoSsrPath {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return Object.prototype.hasOwnProperty.call(GEO_PAGES, clean);
}
