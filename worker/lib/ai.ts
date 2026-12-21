import {
  buildTurnSystemPrompt,
  buildVerdictSystemPrompt,
  type IntakePayload,
  type OfficerMode,
  type RuntimeEnv,
  type TurnRecord,
  type VerdictReport,
} from './prompts';

export interface NextTurnResult {
  officer_reply: string;
  internal_risk_note: string;
  end_interview: boolean;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

interface OpenAiCompatResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

interface WorkersAiResponse {
  response?: unknown;
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
}

export function extractJsonObject<T>(raw: string): T | null {
  if (!raw || typeof raw !== 'string') return null;

  const trimmed = raw.trim();

  // Attempt 1: direct parse
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Continue to fence stripping / brace extraction
  }

  // Attempt 2: strip markdown code fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim()) as T;
    } catch {
      // Continue to brace extraction
    }
  }

  // Attempt 3: extract outermost balanced JSON object
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate) as T;
    } catch {
      return null;
    }
  }

  return null;
}

async function callGemini(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 900
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: maxTokens,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Gemini HTTP ${response.status}`);
  }

  const data = (await response.json()) as GeminiResponse;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text || !text.trim()) {
    throw new Error('Gemini returned empty response');
  }
  return text;
}

async function callGroq(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 900
): Promise<string> {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.4,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Groq HTTP ${response.status}`);
  }

  const data = (await response.json()) as OpenAiCompatResponse;
  const text = data.choices?.[0]?.message?.content;
  if (!text || !text.trim()) {
    throw new Error('Groq returned empty response');
  }
  return text;
}

async function callWorkersAi(
  env: RuntimeEnv,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 900
): Promise<string> {
  const result = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    max_tokens: maxTokens,
    temperature: 0.4,
  })) as WorkersAiResponse | string | null | undefined;

  if (typeof result === 'string' && result.trim().length > 0) {
    return result;
  }

  if (result && typeof result === 'object') {
    if (typeof result.response === 'string' && result.response.trim().length > 0) {
      return result.response;
    }

    if (result.response && typeof result.response === 'object') {
      return JSON.stringify(result.response);
    }

    const choiceContent = result.choices?.[0]?.message?.content;
    if (typeof choiceContent === 'string' && choiceContent.trim().length > 0) {
      return choiceContent;
    }

    if (choiceContent && typeof choiceContent === 'object') {
      return JSON.stringify(choiceContent);
    }

    const keys = Object.keys(result).join(',');
    throw new Error(
      `Workers AI returned empty/unexpected response (type: object, keys: ${keys || 'none'})`
    );
  }

  throw new Error(`Workers AI returned empty response (type: ${typeof result})`);
}

export async function callConsularLLM(
  env: RuntimeEnv,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 900
): Promise<string> {
  if (env.GEMINI_API_KEY) {
    try {
      return await callGemini(env.GEMINI_API_KEY, systemPrompt, userPrompt, maxTokens);
    } catch (err) {
      console.warn(
        JSON.stringify({
          event: 'llm_gemini_fallback',
          message: err instanceof Error ? err.message : 'unknown error',
        })
      );
    }
  }

  if (env.GROQ_API_KEY) {
    try {
      return await callGroq(env.GROQ_API_KEY, systemPrompt, userPrompt, maxTokens);
    } catch (err) {
      console.warn(
        JSON.stringify({
          event: 'llm_groq_fallback',
          message: err instanceof Error ? err.message : 'unknown error',
        })
      );
    }
  }

  return callWorkersAi(env, systemPrompt, userPrompt, maxTokens);
}

function formatTurnsForPrompt(turns: TurnRecord[]): string {
  if (turns.length === 0) return 'No prior turns. Deliver Question 1 now.';
  return turns
    .map((t) => {
      const who = t.role === 'officer' ? `Officer (Q${t.turnNumber})` : `Applicant (Q${t.turnNumber})`;
      const meta =
        t.role === 'applicant'
          ? ` [pause=${(t.hesitationSeconds ?? 0).toFixed(1)}s, duration=${(t.durationSeconds ?? 0).toFixed(1)}s]`
          : '';
      return `${who}${meta}: ${t.text}`;
    })
    .join('\n');
}

function extractShortQuote(text: string): string {
  const cleaned = text.replace(/["\n\r]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const words = cleaned.split(' ').slice(0, 7);
  const quote = words.join(' ').replace(/[.,;:!?]+$/, '');
  return quote.length >= 4 ? quote : '';
}

function buildDeterministicTurnFallback(
  intake: IntakePayload,
  turnNumber: number,
  turns: TurnRecord[],
  isQ4Resume: boolean
): NextTurnResult {
  const lastApplicant = [...turns].reverse().find((t) => t.role === 'applicant');

  if (isQ4Resume && lastApplicant) {
    const quote = extractShortQuote(lastApplicant.text);
    const prefix = quote ? `You said "${quote}." ` : '';
    return {
      officer_reply: `${prefix}Give me one specific document or financial number that proves you will return on time.`,
      internal_risk_note: 'Probing Q3 return-tie specificity under 214(b)',
      end_interview: false,
    };
  }

  if (turnNumber === 1) {
    if (intake.visaType === 'f1') {
      return {
        officer_reply: 'Good morning. Passport and I-20. Why this specific university, and who pays the tuition?',
        internal_risk_note: 'Baseline F-1 school and funding check',
        end_interview: false,
      };
    }
    if (intake.visaType === 'j1') {
      return {
        officer_reply: 'Good morning. Passport and DS-2019. What exact program are you attending and who funds it?',
        internal_risk_note: 'Baseline J-1 program and sponsor check',
        end_interview: false,
      };
    }
    return {
      officer_reply: 'Good morning. Passport. What is the exact purpose of your trip, and how long will you stay?',
      internal_risk_note: 'Baseline B1/B2 trip purpose check',
      end_interview: false,
    };
  }

  if (turnNumber >= 6) {
    return {
      officer_reply: 'What single concrete obligation forces you to board your return flight?',
      internal_risk_note: 'Final Section 214(b) return-tie check',
      end_interview: false,
    };
  }

  if (turnNumber === 5) {
    if (intake.sponsor === 'relative' || intake.sponsor === 'parents') {
      return {
        officer_reply: 'State your sponsor’s exact job title and annual income, and why they are funding this amount now.',
        internal_risk_note: 'Verifying sponsor financial credibility',
        end_interview: false,
      };
    }
    return {
      officer_reply: 'What is your exact monthly income right now, and how many months of savings does this trip consume?',
      internal_risk_note: 'Checking financial proportionality',
      end_interview: false,
    };
  }

  return {
    officer_reply: 'Stop being general. Give me one verifiable fact about your plans immediately after returning home.',
    internal_risk_note: 'Testing post-trip concrete tie',
    end_interview: false,
  };
}

export async function generateNextTurn(
  env: RuntimeEnv,
  intake: IntakePayload,
  officerMode: OfficerMode,
  turns: TurnRecord[],
  turnNumber: number,
  isQ4Resume: boolean
): Promise<NextTurnResult> {
  const systemPrompt = buildTurnSystemPrompt(intake, officerMode, turnNumber, isQ4Resume);
  const userPrompt = [
    `Generate Question ${turnNumber} (next officer line).`,
    'Conversation so far:',
    formatTurnsForPrompt(turns),
  ].join('\n\n');

  try {
    const raw = await callConsularLLM(env, systemPrompt, userPrompt);
    const parsed = extractJsonObject<Partial<NextTurnResult>>(raw);

    if (parsed && typeof parsed.officer_reply === 'string' && parsed.officer_reply.trim().length > 0) {
      return {
        officer_reply: parsed.officer_reply.trim().slice(0, 420),
        internal_risk_note:
          typeof parsed.internal_risk_note === 'string' && parsed.internal_risk_note.trim()
            ? parsed.internal_risk_note.trim().slice(0, 140)
            : 'Section 214(b) scrutiny active',
        end_interview: false,
      };
    }
    console.warn(
      JSON.stringify({
        event: 'generate_next_turn_parse_fallback',
        turnNumber,
        rawPreview: raw.slice(0, 160),
      })
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'generate_next_turn_fallback',
        turnNumber,
        message: err instanceof Error ? err.message : 'unknown error',
      })
    );
  }

  return buildDeterministicTurnFallback(intake, turnNumber, turns, isQ4Resume);
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 52;
  return Math.max(0, Math.min(100, Math.round(value)));
}

const DANGER_REGEX = /\b(stay|work|boyfriend|girlfriend|better life|maybe|uncle|figure out|move there|green card)\b/i;

function buildTurnCorrectionFallback(
  intake: IntakePayload,
  turn: TurnRecord,
  officerQuestion: string
): VerdictReport['corrections'][number] {
  const said = turn.text.trim() || '(No clear answer recorded)';
  const hasDangerWord = DANGER_REGEX.test(said);
  const paused = (turn.hesitationSeconds ?? 0) > 2.5;
  const tooShort = said.split(/\s+/).filter(Boolean).length < 6;

  let whatOfficerHeard = 'Insufficiently concrete proof of return obligations or funding numbers.';
  if (hasDangerWord) {
    whatOfficerHeard = 'Possible immigrant intent or unverified tie to the United States.';
  } else if (paused) {
    whatOfficerHeard = 'Delayed recall that signals uncertainty or a memorized answer.';
  } else if (tooShort) {
    whatOfficerHeard = 'Brief answer missing verifiable facts, dates, or funding logic.';
  }

  let whatGetsApproved: string;
  if (intake.visaType === 'f1') {
    whatGetsApproved =
      'Name your exact degree, tuition amount, sponsor income, and the specific job role you will return to.';
  } else if (intake.visaType === 'j1') {
    whatGetsApproved =
      'State the exact exchange program, sponsor funding, end date, and the role waiting for you back home.';
  } else {
    whatGetsApproved =
      'State exact travel dates, trip cost versus your monthly income, and your binding return obligation.';
  }

  return {
    turn_number: turn.turnNumber,
    question: officerQuestion || `Question ${turn.turnNumber}`,
    what_you_said: said,
    what_officer_heard: whatOfficerHeard,
    what_gets_approved: whatGetsApproved,
  };
}

function buildDeterministicVerdictFallback(
  intake: IntakePayload,
  turns: TurnRecord[]
): VerdictReport {
  const applicantTurns = turns.filter((t) => t.role === 'applicant');

  let score = 62;
  let fatalTurn = applicantTurns[applicantTurns.length - 1]?.turnNumber ?? 4;

  for (const t of applicantTurns) {
    const words = t.text.trim().split(/\s+/).filter(Boolean).length;
    if (DANGER_REGEX.test(t.text)) {
      score -= 10;
      fatalTurn = t.turnNumber;
    }
    if ((t.hesitationSeconds ?? 0) > 2.5) {
      score -= 6;
    }
    if (words < 6) {
      score -= 6;
    } else if (words >= 12 && words <= 45) {
      score += 3;
    }
  }

  if (intake.priorRefusal) score -= 5;
  score = clampScore(score);

  const verdict_status: VerdictReport['verdict_status'] =
    score >= 75 ? 'APPROVED_READY' : score >= 55 ? 'BORDERLINE_HIGH_RISK' : 'REFUSED_214B';

  const officerMap = new Map<number, string>();
  for (const t of turns) {
    if (t.role === 'officer') officerMap.set(t.turnNumber, t.text);
  }

  const corrections = applicantTurns
    .slice(-6)
    .map((t) => buildTurnCorrectionFallback(intake, t, officerMap.get(t.turnNumber) ?? `Question ${t.turnNumber}`));

  return {
    verdict_status,
    readiness_score: score,
    fatal_moment_turn: fatalTurn,
    fatal_moment_summary:
      'Your follow-up answer left the officer without verifiable financial numbers or concrete return ties under Section 214(b).',
    corrections,
    cheat_sheet_points: [
      'Answer every question in under 25 seconds with numbers, dates, and titles first.',
      'Never mention vague plans, working on a visitor visa, or relatives who might host you indefinitely.',
      'Match your sponsor’s exact job title, income, and funding amount to your DS-160.',
      'State one concrete return obligation that begins immediately after your trip or program ends.',
    ],
  };
}

export async function generateVerdictReport(
  env: RuntimeEnv,
  intake: IntakePayload,
  officerMode: OfficerMode,
  turns: TurnRecord[]
): Promise<VerdictReport> {
  const systemPrompt = buildVerdictSystemPrompt(intake, officerMode, turns);
  const userPrompt = 'Generate the strict Section 214(b) post-interview verdict JSON with 3 to 5 distinct corrections covering Q4-Q6 and the fatal_moment_turn now.';

  try {
    const raw = await callConsularLLM(env, systemPrompt, userPrompt, 1600);
    const parsed = extractJsonObject<Partial<VerdictReport>>(raw);

    if (
      parsed &&
      typeof parsed.readiness_score === 'number' &&
      Array.isArray(parsed.corrections) &&
      parsed.corrections.length > 0
    ) {
      const score = clampScore(parsed.readiness_score);
      const validStatus =
        parsed.verdict_status === 'REFUSED_214B' ||
        parsed.verdict_status === 'BORDERLINE_HIGH_RISK' ||
        parsed.verdict_status === 'APPROVED_READY'
          ? parsed.verdict_status
          : score >= 75
            ? 'APPROVED_READY'
            : score >= 55
              ? 'BORDERLINE_HIGH_RISK'
              : 'REFUSED_214B';

      const officerMap = new Map<number, string>();
      const applicantMap = new Map<number, TurnRecord>();
      for (const t of turns) {
        if (t.role === 'officer') officerMap.set(t.turnNumber, t.text);
        if (t.role === 'applicant') applicantMap.set(t.turnNumber, t);
      }

      const seenTurns = new Set<number>();
      const corrections: VerdictReport['corrections'] = [];

      for (let idx = 0; idx < parsed.corrections.length; idx++) {
        const item = parsed.corrections[idx];
        if (!item || typeof item !== 'object') continue;
        const turnNum = Number(item.turn_number) || idx + 1;
        if (seenTurns.has(turnNum)) continue;
        seenTurns.add(turnNum);

        corrections.push({
          turn_number: turnNum,
          question: String(item.question || officerMap.get(turnNum) || `Question ${turnNum}`),
          what_you_said: String(item.what_you_said || applicantMap.get(turnNum)?.text || '(No response recorded)'),
          what_officer_heard: String(
            item.what_officer_heard || 'Unresolved Section 214(b) ambiguity.'
          ),
          what_gets_approved: String(
            item.what_gets_approved || 'Lead with exact numbers, dates, and a concrete return tie.'
          ),
        });
      }

      const fatalMomentTurn =
        Number(parsed.fatal_moment_turn) || corrections[corrections.length - 1]?.turn_number || 4;

      // Guarantee fatal_moment_turn is covered if it exists in the applicant transcript
      if (!seenTurns.has(fatalMomentTurn) && applicantMap.has(fatalMomentTurn)) {
        const fatalTurnRecord = applicantMap.get(fatalMomentTurn)!;
        corrections.push(
          buildTurnCorrectionFallback(
            intake,
            fatalTurnRecord,
            officerMap.get(fatalMomentTurn) ?? `Question ${fatalMomentTurn}`
          )
        );
        seenTurns.add(fatalMomentTurn);
      }

      // Supplement with grounded follow-up corrections (Q6 -> Q5 -> Q4 -> Q3 -> Q2 -> Q1) so buyers always get >= 3 cards
      const priorityTurns = [6, 5, 4, 3, 2, 1];
      const targetMin = Math.min(3, applicantMap.size);
      if (corrections.length < targetMin) {
        for (const tNum of priorityTurns) {
          if (corrections.length >= targetMin) break;
          if (seenTurns.has(tNum)) continue;
          const applicantTurn = applicantMap.get(tNum);
          if (!applicantTurn) continue;
          corrections.push(
            buildTurnCorrectionFallback(
              intake,
              applicantTurn,
              officerMap.get(tNum) ?? `Question ${tNum}`
            )
          );
          seenTurns.add(tNum);
        }
      }

      corrections.sort((a, b) => a.turn_number - b.turn_number);

      const cheatSheet = Array.isArray(parsed.cheat_sheet_points)
        ? parsed.cheat_sheet_points.map((p) => String(p).trim()).filter(Boolean).slice(0, 6)
        : [];

      return {
        verdict_status: validStatus,
        readiness_score: score,
        fatal_moment_turn: fatalMomentTurn,
        fatal_moment_summary: String(
          parsed.fatal_moment_summary ||
            'An unconvincing follow-up answer left Section 214(b) return intent unresolved.'
        ),
        corrections: corrections.slice(0, 6),
        cheat_sheet_points:
          cheatSheet.length > 0
            ? cheatSheet
            : [
                'Lead with exact dates, costs, and job titles in every answer.',
                'Keep each answer concise (under 25 seconds) with zero filler words.',
                'Keep spoken sponsor facts identical to your DS-160.',
                'Close every tie answer with a specific obligation back home.',
              ],
      };
    }
    console.warn(
      JSON.stringify({
        event: 'generate_verdict_parse_fallback',
        rawPreview: raw.slice(0, 160),
      })
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'generate_verdict_fallback',
        message: err instanceof Error ? err.message : 'unknown error',
      })
    );
  }

  return buildDeterministicVerdictFallback(intake, turns);
}
