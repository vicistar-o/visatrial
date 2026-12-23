import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getAiModelTier } from './lib/ai';
import type { RuntimeEnv } from './lib/prompts';
import { dashboardRoutes } from './routes/dashboard';
import { geoRoutes } from './routes/geo';
import { interviewRoutes } from './routes/interview';
import { leadsRoutes } from './routes/leads';
import { paymentRoutes } from './routes/payments';

const app = new Hono<{ Bindings: RuntimeEnv }>();

app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Paystack-Signature', 'X-Korapay-Signature'],
    maxAge: 86400,
  })
);

app.use('/api/*', async (c, next) => {
  const startedAt = Date.now();
  const requestId = c.req.header('cf-ray') || crypto.randomUUID().slice(0, 12);
  await next();
  console.log(
    JSON.stringify({
      event: 'api_request',
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Date.now() - startedAt,
    })
  );
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      event: 'worker_unhandled_error',
      method: c.req.method,
      path: c.req.path,
      message: err instanceof Error ? err.message : 'Unknown error',
    })
  );
  return c.json({ error: 'Internal server error. Please try again.' }, 500);
});

app.get('/api/health', async (c) => {
  const paymentMode =
    c.env.KORAPAY_SECRET_KEY || c.env.PAYSTACK_SECRET_KEY
      ? 'live'
      : c.env.PAYMENT_MODE === 'live'
        ? 'live'
        : 'sandbox';
  const aiModelTier = await getAiModelTier(c.env);

  return c.json({
    ok: true,
    service: 'visatrial',
    timestamp: new Date().toISOString(),
    hasDeepgram: Boolean(c.env.DEEPGRAM_API_KEY),
    hasOpenRouter: Boolean(c.env.OPENROUTER_API_KEY),
    hasKorapay: Boolean(c.env.KORAPAY_SECRET_KEY),
    hasAI: Boolean(c.env.AI),
    aiModelTier,
    paymentMode,
  });
});

app.route('/api/geo', geoRoutes);
app.route('/api/leads', leadsRoutes);
app.route('/api/payments', paymentRoutes);
app.route('/api/interview', interviewRoutes);
app.route('/api/dashboard', dashboardRoutes);
app.route('/api/auth', dashboardRoutes);

app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'API route not found.' }, 404);
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app satisfies ExportedHandler<Env>;
