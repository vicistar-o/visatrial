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

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  Pragma: 'no-cache',
  Expires: '0',
} as const;

function withHeaders(response: Response, headers: Record<string, string>): Response {
  const next = new Response(response.body, response);
  for (const [key, value] of Object.entries(headers)) {
    next.headers.set(key, value);
  }
  return next;
}

// Guard /version.json, /sw.js, and /assets/* directly at the Worker layer so
// Cloudflare SPA fallback never masks deleted chunks with index.html (MIME trap).
app.get('/version.json', async (c) => {
  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  const ct = assetRes.headers.get('content-type') || '';
  if (!assetRes.ok || !ct.includes('application/json')) {
    return c.json({ error: 'version.json not found' }, 404, NO_STORE_HEADERS);
  }
  return withHeaders(assetRes, NO_STORE_HEADERS);
});

app.get('/sw.js', async (c) => {
  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  if (!assetRes.ok) {
    return new Response('Not found', { status: 404, headers: NO_STORE_HEADERS });
  }
  return withHeaders(assetRes, NO_STORE_HEADERS);
});

app.get('/assets/*', async (c) => {
  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  const ct = assetRes.headers.get('content-type') || '';
  if (!assetRes.ok || ct.includes('text/html')) {
    return new Response('Asset not found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        ...NO_STORE_HEADERS,
      },
    });
  }
  const clean = withHeaders(assetRes, {
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  clean.headers.delete('CDN-Cache-Control');
  clean.headers.delete('Pragma');
  clean.headers.delete('Expires');
  return clean;
});

app.notFound(async (c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'API route not found.' }, 404);
  }
  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  const ct = assetRes.headers.get('content-type') || '';
  if (ct.includes('text/html')) {
    return withHeaders(assetRes, NO_STORE_HEADERS);
  }
  return assetRes;
});

export default app satisfies ExportedHandler<Env>;
