import { Hono } from 'hono';
import { generateId } from '../lib/crypto';
import type { RuntimeEnv } from '../lib/prompts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface LeadRequestBody {
  email?: string;
  anonymousSessionId?: string;
  intake?: unknown;
  riskFlag?: string;
  appointmentWindow?: string;
}

export async function sendResendEmail(
  apiKey: string,
  to: string,
  subject: string,
  text: string
): Promise<void> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'VisaTrial <noreply@visatrial.com>',
        to: [to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.warn(
        JSON.stringify({
          event: 'resend_email_error',
          status: res.status,
        })
      );
    }
  } catch (err) {
    console.warn(
      JSON.stringify({
        event: 'resend_email_exception',
        message: err instanceof Error ? err.message : 'unknown error',
      })
    );
  }
}

export const leadsRoutes = new Hono<{ Bindings: RuntimeEnv }>();

leadsRoutes.post('/', async (c) => {
  let body: LeadRequestBody;
  try {
    body = (await c.req.json()) as LeadRequestBody;
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) {
    return c.json({ error: 'Please provide a valid email address.' }, 400);
  }

  const leadId = generateId('lead');
  const now = new Date().toISOString();
  const intakeJson = body.intake ? JSON.stringify(body.intake) : null;
  const anonymousSessionId =
    typeof body.anonymousSessionId === 'string' ? body.anonymousSessionId.slice(0, 128) : null;
  const riskFlag = typeof body.riskFlag === 'string' ? body.riskFlag.slice(0, 128) : null;
  const appointmentWindow =
    typeof body.appointmentWindow === 'string' ? body.appointmentWindow.slice(0, 64) : null;

  await c.env.DB.prepare(
    `INSERT INTO email_leads (id, email, anonymous_session_id, intake_json, risk_flag, appointment_window, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(leadId, email, anonymousSessionId, intakeJson, riskFlag, appointmentWindow, now)
    .run();

  if (c.env.RESEND_API_KEY) {
    const appUrl = (c.env.APP_URL || new URL(c.req.url).origin || 'https://visatrial.com').replace(/\/+$/, '');
    c.executionCtx.waitUntil(
      sendResendEmail(
        c.env.RESEND_API_KEY,
        email,
        'Your VisaTrial risk file is saved',
        [
          'Your VisaTrial consular risk profile has been saved.',
          riskFlag ? `Active flag: ${riskFlag}` : '',
          `Return to finish your interview simulation anytime: ${appUrl}`,
          '',
          'Practice simulator only. Not affiliated with any embassy or government.',
        ]
          .filter(Boolean)
          .join('\n')
      )
    );
  }

  return c.json({ ok: true, leadId });
});
