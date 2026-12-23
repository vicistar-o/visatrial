import { Hono } from 'hono';
import { generateNextTurn, generateVerdictReport } from '../lib/ai';
import { generateId } from '../lib/crypto';
import { MAX_AUDIO_BYTES, synthesizeOfficerSpeech, transcribeAudio } from '../lib/deepgram';
import type {
  InputMode,
  IntakePayload,
  OfficerMode,
  RuntimeEnv,
  TurnRecord,
  VerdictReport,
} from '../lib/prompts';

interface SessionRow {
  id: string;
  anonymous_session_id: string;
  user_id: string | null;
  intake_json: string;
  risk_flag: string | null;
  officer_mode: string;
  input_mode: string;
  stage: string;
  status: string;
  current_turn: number;
  turns_json: string;
  verdict_json: string | null;
  readiness_score: number | null;
  created_at: string;
  updated_at: string;
}

interface UserRow {
  id: string;
  email: string;
  credits_remaining: number;
  tier: string;
  referral_code: string;
}

interface FreeTurnInput {
  turnNumber?: number;
  questionText?: string;
  question?: string;
  transcript?: string;
  hesitationSeconds?: number;
  speakingDurationSeconds?: number;
  durationSeconds?: number;
}

const DEFAULT_INTAKE: IntakePayload = {
  visaType: 'b1b2',
  priorRefusal: false,
  sponsor: 'myself',
  maritalStatus: 'single_under_30',
  workStatus: 'employed_under_2y',
  travelHistory: 'never',
  appointmentWindow: 'this_month',
  moneyStakes: '185',
  biggestWorry: 'freezing',
};

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeOfficerMode(value: unknown): OfficerMode {
  if (value === 'strict' || value === 'hostile_trap' || value === 'standard') {
    return value;
  }
  return 'standard';
}

function normalizeInputMode(value: unknown): InputMode {
  return value === 'silent' ? 'silent' : 'voice';
}

function normalizeNumber(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num * 100) / 100;
}

function buildQ1ToQ3Turns(raw: unknown): TurnRecord[] {
  const now = new Date().toISOString();
  const list = Array.isArray(raw) ? (raw as FreeTurnInput[]) : [];
  const turns: TurnRecord[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const turnNumber = Number(item.turnNumber);
    if (!Number.isFinite(turnNumber) || turnNumber < 1 || turnNumber > 3) continue;

    const question =
      typeof item.questionText === 'string' && item.questionText.trim()
        ? item.questionText.trim()
        : typeof item.question === 'string' && item.question.trim()
          ? item.question.trim()
          : `Question ${turnNumber}`;

    turns.push({
      turnNumber,
      role: 'officer',
      text: question,
      timestamp: now,
    });

    turns.push({
      turnNumber,
      role: 'applicant',
      text: typeof item.transcript === 'string' ? item.transcript.trim() : '',
      hesitationSeconds: normalizeNumber(item.hesitationSeconds, 0),
      durationSeconds: normalizeNumber(item.speakingDurationSeconds ?? item.durationSeconds, 0),
      timestamp: now,
    });
  }

  return turns;
}

export const interviewRoutes = new Hono<{ Bindings: RuntimeEnv }>();

interviewRoutes.post('/resume-q4', async (c) => {
  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ error: 'Expected multipart/form-data payload.' }, 400);
  }

  const sessionId = String(formData.get('sessionId') || '').trim();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const inputMode = normalizeInputMode(formData.get('inputMode'));
  const intakeRaw = formData.get('intake');
  const q1ToQ3Raw = formData.get('q1ToQ3Transcripts');
  const q3AudioEntry = formData.get('q3Audio');

  if (!sessionId) {
    return c.json({ error: 'sessionId is required.' }, 400);
  }

  if (q3AudioEntry instanceof File && q3AudioEntry.size > MAX_AUDIO_BYTES) {
    return c.json(
      { error: `Audio file exceeds maximum allowed size (${MAX_AUDIO_BYTES / 1024}KB).` },
      413
    );
  }

  const session = await c.env.DB.prepare(
    `SELECT id, anonymous_session_id, user_id, intake_json, risk_flag, officer_mode, input_mode, stage, status, current_turn, turns_json, verdict_json, readiness_score, created_at, updated_at
     FROM sessions WHERE id = ?`
  )
    .bind(sessionId)
    .first<SessionRow>();

  if (!session) {
    return c.json({ error: 'Interview session not found.' }, 404);
  }

  // Verify ownership when email is provided
  if (email && session.user_id) {
    const owner = await c.env.DB.prepare(`SELECT email FROM users WHERE id = ?`)
      .bind(session.user_id)
      .first<{ email: string }>();
    if (owner && owner.email.toLowerCase() !== email) {
      return c.json({ error: 'Session does not belong to this email.' }, 403);
    }
  }

  // Verify session is unlocked by payment
  let isUnlocked = session.stage === 'paid_q4_q6' || session.stage === 'full_training';
  if (!isUnlocked) {
    const paidRow = await c.env.DB.prepare(
      `SELECT id FROM payments WHERE session_id = ? AND status = 'paid' AND plan = 'step1_continue' LIMIT 1`
    )
      .bind(sessionId)
      .first<{ id: string }>();
    isUnlocked = Boolean(paidRow);
  }

  if (!isUnlocked) {
    return c.json({ error: 'This session has not been unlocked yet.' }, 402);
  }

  const existingTurns = safeParseJson<TurnRecord[]>(session.turns_json, []);
  const officerMode = normalizeOfficerMode(session.officer_mode);
  const intake =
    typeof intakeRaw === 'string' && intakeRaw.trim()
      ? safeParseJson<IntakePayload>(intakeRaw, safeParseJson<IntakePayload>(session.intake_json, DEFAULT_INTAKE))
      : safeParseJson<IntakePayload>(session.intake_json, DEFAULT_INTAKE);

  // Idempotent return if Q4 already generated (e.g., network retry)
  const existingQ4 = existingTurns.find((t) => t.role === 'officer' && t.turnNumber === 4);
  if (existingQ4 && session.current_turn >= 4) {
    const q3Turn = existingTurns.find((t) => t.role === 'applicant' && t.turnNumber === 3);
    return c.json({
      sessionId,
      turn: 4,
      officerText: existingQ4.text,
      officerAudioBase64:
        inputMode !== 'silent' && c.env.DEEPGRAM_API_KEY
          ? await synthesizeOfficerSpeech(existingQ4.text, c.env.DEEPGRAM_API_KEY, { officerMode })
          : null,
      endInterview: false,
      internalRiskNote: existingQ4.internalRiskNote,
      q3Transcript: q3Turn?.text || '',
    });
  }

  const turns = existingTurns.length > 0 ? [...existingTurns] : buildQ1ToQ3Turns(safeParseJson(typeof q1ToQ3Raw === 'string' ? q1ToQ3Raw : null, []));
  const q3Existing = turns.find((t) => t.role === 'applicant' && t.turnNumber === 3);
  let q3Transcript = q3Existing?.text || '';

  if (q3AudioEntry instanceof File && q3AudioEntry.size > 0 && c.env.DEEPGRAM_API_KEY) {
    try {
      const audioBuffer = await q3AudioEntry.arrayBuffer();
      const transcribed = await transcribeAudio(audioBuffer, q3AudioEntry.type || 'audio/webm', c.env.DEEPGRAM_API_KEY);
      if (transcribed) {
        q3Transcript = transcribed;
      }
    } catch (err) {
      console.warn(
        JSON.stringify({
          event: 'q3_deepgram_fallback',
          sessionId,
          message: err instanceof Error ? err.message : 'unknown error',
        })
      );
    }
  }

  // Ensure Q3 applicant turn reflects the highest-quality transcript
  if (q3Existing) {
    q3Existing.text = q3Transcript || q3Existing.text || '(No clear answer recorded)';
  } else {
    turns.push({
      turnNumber: 3,
      role: 'applicant',
      text: q3Transcript || '(No clear answer recorded)',
      timestamp: new Date().toISOString(),
    });
  }

  const next = await generateNextTurn(c.env, intake, officerMode, turns, 4, true);
  const now = new Date().toISOString();

  turns.push({
    turnNumber: 4,
    role: 'officer',
    text: next.officer_reply,
    internalRiskNote: next.internal_risk_note,
    timestamp: now,
  });

  await c.env.DB.prepare(
    `UPDATE sessions
     SET intake_json = ?, input_mode = ?, stage = 'paid_q4_q6', status = 'active', current_turn = 4, turns_json = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(JSON.stringify(intake), inputMode, JSON.stringify(turns), now, sessionId)
    .run();

  const officerAudioBase64 =
    inputMode !== 'silent' && c.env.DEEPGRAM_API_KEY
      ? await synthesizeOfficerSpeech(next.officer_reply, c.env.DEEPGRAM_API_KEY, { officerMode })
      : null;

  return c.json({
    sessionId,
    turn: 4,
    officerText: next.officer_reply,
    officerAudioBase64,
    endInterview: false,
    internalRiskNote: next.internal_risk_note,
    q3Transcript,
  });
});

interviewRoutes.post('/start-full', async (c) => {
  let body: {
    email?: string;
    officerMode?: OfficerMode;
    inputMode?: InputMode;
    intake?: IntakePayload;
    anonymousSessionId?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email) {
    return c.json({ error: 'Email is required to start a full training interview.' }, 400);
  }

  const user = await c.env.DB.prepare(
    `SELECT id, email, credits_remaining, tier, referral_code FROM users WHERE lower(email) = ?`
  )
    .bind(email)
    .first<UserRow>();

  if (!user) {
    return c.json({ error: 'Account not found.' }, 404);
  }

  const now = new Date().toISOString();
  // Atomic credit decrement prevents concurrent double-spending
  const decrementResult = await c.env.DB.prepare(
    `UPDATE users SET credits_remaining = credits_remaining - 1, updated_at = ? WHERE id = ? AND credits_remaining > 0`
  )
    .bind(now, user.id)
    .run();

  if (decrementResult.meta.changes !== 1) {
    return c.json({ error: 'No interview credits remaining. Please purchase a training pack.' }, 402);
  }

  const officerMode = normalizeOfficerMode(body.officerMode);
  const inputMode = normalizeInputMode(body.inputMode);
  const intake: IntakePayload = body.intake ?? DEFAULT_INTAKE;
  const anonymousSessionId =
    typeof body.anonymousSessionId === 'string' && body.anonymousSessionId.trim()
      ? body.anonymousSessionId.trim().slice(0, 128)
      : generateId('anon');
  const sessionId = generateId('ses');

  try {
    const firstTurn = await generateNextTurn(c.env, intake, officerMode, [], 1, false);
    const turns: TurnRecord[] = [
      {
        turnNumber: 1,
        role: 'officer',
        text: firstTurn.officer_reply,
        internalRiskNote: firstTurn.internal_risk_note,
        timestamp: now,
      },
    ];

    await c.env.DB.prepare(
      `INSERT INTO sessions
       (id, anonymous_session_id, user_id, intake_json, risk_flag, officer_mode, input_mode, stage, status, current_turn, turns_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'full_training', 'active', 1, ?, ?, ?)`
    )
      .bind(
        sessionId,
        anonymousSessionId,
        user.id,
        JSON.stringify(intake),
        officerMode,
        inputMode,
        JSON.stringify(turns),
        now,
        now
      )
      .run();

    const officerAudioBase64 =
      inputMode !== 'silent' && c.env.DEEPGRAM_API_KEY
        ? await synthesizeOfficerSpeech(firstTurn.officer_reply, c.env.DEEPGRAM_API_KEY, { officerMode })
        : null;

    const updatedUser = await c.env.DB.prepare(
      `SELECT credits_remaining FROM users WHERE id = ?`
    )
      .bind(user.id)
      .first<{ credits_remaining: number }>();

    return c.json({
      sessionId,
      turn: 1,
      officerText: firstTurn.officer_reply,
      officerAudioBase64,
      endInterview: false,
      internalRiskNote: firstTurn.internal_risk_note,
      creditsRemaining: updatedUser?.credits_remaining ?? Math.max(0, user.credits_remaining - 1),
    });
  } catch (err) {
    // Refund credit so server failures never burn user credits
    await c.env.DB.prepare(
      `UPDATE users SET credits_remaining = credits_remaining + 1, updated_at = ? WHERE id = ?`
    )
      .bind(new Date().toISOString(), user.id)
      .run();
    throw err;
  }
});

interviewRoutes.post('/turn', async (c) => {
  const contentType = (c.req.header('content-type') || '').toLowerCase();

  let sessionId = '';
  let email = '';
  let inputMode: InputMode = 'voice';
  let hesitationSeconds = 0;
  let durationSeconds = 0;
  let typedText = '';
  let audioFile: File | null = null;

  if (contentType.includes('multipart/form-data')) {
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      return c.json({ error: 'Invalid multipart form data.' }, 400);
    }

    sessionId = String(formData.get('sessionId') || '').trim();
    email = String(formData.get('email') || '').trim().toLowerCase();
    inputMode = normalizeInputMode(formData.get('inputMode'));
    hesitationSeconds = normalizeNumber(formData.get('hesitationSeconds'), 0);
    durationSeconds = normalizeNumber(formData.get('durationSeconds'), 0);
    typedText = String(formData.get('typedText') || '').trim();
    const audioEntry = formData.get('audio');
    if (audioEntry instanceof File) {
      if (audioEntry.size > MAX_AUDIO_BYTES) {
        return c.json(
          { error: `Audio payload exceeds maximum allowed size (${MAX_AUDIO_BYTES / 1024}KB).` },
          413
        );
      }
      audioFile = audioEntry;
    }
  } else {
    let body: {
      sessionId?: string;
      email?: string;
      inputMode?: InputMode;
      hesitationSeconds?: number;
      durationSeconds?: number;
      typedText?: string;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body.' }, 400);
    }

    sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    inputMode = normalizeInputMode(body.inputMode);
    hesitationSeconds = normalizeNumber(body.hesitationSeconds, 0);
    durationSeconds = normalizeNumber(body.durationSeconds, 0);
    typedText = typeof body.typedText === 'string' ? body.typedText.trim() : '';
  }

  if (!sessionId) {
    return c.json({ error: 'sessionId is required.' }, 400);
  }

  const session = await c.env.DB.prepare(
    `SELECT id, anonymous_session_id, user_id, intake_json, risk_flag, officer_mode, input_mode, stage, status, current_turn, turns_json, verdict_json, readiness_score, created_at, updated_at
     FROM sessions WHERE id = ?`
  )
    .bind(sessionId)
    .first<SessionRow>();

  if (!session) {
    return c.json({ error: 'Interview session not found.' }, 404);
  }

  if (email && session.user_id) {
    const owner = await c.env.DB.prepare(`SELECT email FROM users WHERE id = ?`)
      .bind(session.user_id)
      .first<{ email: string }>();
    if (owner && owner.email.toLowerCase() !== email) {
      return c.json({ error: 'Session does not belong to this email.' }, 403);
    }
  }

  if (session.status !== 'active') {
    const existingVerdict = safeParseJson<VerdictReport | null>(session.verdict_json, null);
    return c.json(
      {
        error: 'This interview session is no longer active.',
        status: session.status,
        verdict: existingVerdict,
      },
      409
    );
  }

  if (session.current_turn > 6) {
    return c.json({ error: 'Interview has already reached the maximum number of turns.' }, 409);
  }

  let transcript = typedText;
  if (audioFile && audioFile.size > 0 && c.env.DEEPGRAM_API_KEY) {
    try {
      const audioBuffer = await audioFile.arrayBuffer();
      const transcribed = await transcribeAudio(
        audioBuffer,
        audioFile.type || 'audio/webm',
        c.env.DEEPGRAM_API_KEY
      );
      if (transcribed) {
        transcript = transcribed;
      }
    } catch (err) {
      console.warn(
        JSON.stringify({
          event: 'turn_deepgram_fallback',
          sessionId,
          turn: session.current_turn,
          message: err instanceof Error ? err.message : 'unknown error',
        })
      );
    }
  }

  if (!transcript) {
    transcript = inputMode === 'silent' ? '(No typed answer submitted)' : '(Unclear audio response)';
  }

  const intake = safeParseJson<IntakePayload>(session.intake_json, DEFAULT_INTAKE);
  const officerMode = normalizeOfficerMode(session.officer_mode);
  const turns = safeParseJson<TurnRecord[]>(session.turns_json, []);
  const currentTurn = Math.max(1, session.current_turn);
  const now = new Date().toISOString();

  turns.push({
    turnNumber: currentTurn,
    role: 'applicant',
    text: transcript,
    hesitationSeconds,
    durationSeconds,
    timestamp: now,
  });

  // Persist applicant turn immediately so dropped connections never lose submitted answers
  await c.env.DB.prepare(`UPDATE sessions SET turns_json = ?, updated_at = ? WHERE id = ?`)
    .bind(JSON.stringify(turns), now, sessionId)
    .run();

  if (currentTurn >= 6) {
    const verdict = await generateVerdictReport(c.env, intake, officerMode, turns);
    const closingText = 'That is all I need. Your Section 214(b) evaluation is ready.';

    await c.env.DB.prepare(
      `UPDATE sessions
       SET status = 'completed', current_turn = 6, turns_json = ?, verdict_json = ?, readiness_score = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        JSON.stringify(turns),
        JSON.stringify(verdict),
        verdict.readiness_score,
        new Date().toISOString(),
        sessionId
      )
      .run();

    return c.json({
      sessionId,
      turn: 6,
      officerText: closingText,
      officerAudioBase64: null,
      endInterview: true,
      verdict,
      transcript,
    });
  }

  const nextTurnNumber = currentTurn + 1;
  const next = await generateNextTurn(c.env, intake, officerMode, turns, nextTurnNumber, false);

  turns.push({
    turnNumber: nextTurnNumber,
    role: 'officer',
    text: next.officer_reply,
    internalRiskNote: next.internal_risk_note,
    timestamp: new Date().toISOString(),
  });

  await c.env.DB.prepare(
    `UPDATE sessions SET current_turn = ?, input_mode = ?, turns_json = ?, updated_at = ? WHERE id = ?`
  )
    .bind(nextTurnNumber, inputMode, JSON.stringify(turns), new Date().toISOString(), sessionId)
    .run();

  const officerAudioBase64 =
    inputMode !== 'silent' && c.env.DEEPGRAM_API_KEY
      ? await synthesizeOfficerSpeech(next.officer_reply, c.env.DEEPGRAM_API_KEY, { officerMode })
      : null;

  return c.json({
    sessionId,
    turn: nextTurnNumber,
    officerText: next.officer_reply,
    officerAudioBase64,
    endInterview: false,
    internalRiskNote: next.internal_risk_note,
    transcript,
  });
});

interviewRoutes.get('/:sessionId', async (c) => {
  const sessionId = c.req.param('sessionId').trim();
  const email = (c.req.query('email') || '').trim().toLowerCase();

  const session = await c.env.DB.prepare(
    `SELECT id, anonymous_session_id, user_id, intake_json, risk_flag, officer_mode, input_mode, stage, status, current_turn, turns_json, verdict_json, readiness_score, created_at, updated_at
     FROM sessions WHERE id = ?`
  )
    .bind(sessionId)
    .first<SessionRow>();

  if (!session) {
    return c.json({ error: 'Session not found.' }, 404);
  }

  if (email && session.user_id) {
    const owner = await c.env.DB.prepare(`SELECT email FROM users WHERE id = ?`)
      .bind(session.user_id)
      .first<{ email: string }>();
    if (owner && owner.email.toLowerCase() !== email) {
      return c.json({ error: 'Session does not belong to this email.' }, 403);
    }
  }

  return c.json({
    id: session.id,
    officer_mode: normalizeOfficerMode(session.officer_mode),
    input_mode: normalizeInputMode(session.input_mode),
    stage: session.stage,
    status: session.status,
    current_turn: session.current_turn,
    readiness_score: session.readiness_score,
    risk_flag: session.risk_flag,
    verdict: safeParseJson<VerdictReport | null>(session.verdict_json, null),
    turns: safeParseJson<TurnRecord[]>(session.turns_json, []),
    intake: safeParseJson<IntakePayload>(session.intake_json, DEFAULT_INTAKE),
    created_at: session.created_at,
    updated_at: session.updated_at,
  });
});
