import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { getAiModelTier } from './lib/ai';
import { resolveActiveGateway, resolvePaymentMode } from './lib/paystackChannels';
import {
  DEFAULT_APP_URL,
  GEO_SSR_PATHS,
  isBotOrSsrRequest,
  normalizeAppUrl,
  normalizeGeoPath,
  renderGeoSsrPage,
} from './lib/geoSsr';
import type { RuntimeEnv } from './lib/prompts';
import { adminRoutes } from './routes/admin';
import { dashboardRoutes } from './routes/dashboard';
import { geoRoutes } from './routes/geo';
import { interviewRoutes } from './routes/interview';
import { leadsRoutes } from './routes/leads';
import { paymentRoutes } from './routes/payments';
import { telemetryRoutes } from './routes/telemetry';

const app = new Hono<{ Bindings: RuntimeEnv }>();

app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'Paystack-Signature',
      'X-Paystack-Signature',
      'X-Korapay-Signature',
      'X-Admin-Password',
    ],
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
  const activeGateway = resolveActiveGateway(c.env);
  const paymentMode = resolvePaymentMode(c.env);
  const aiModelTier = await getAiModelTier(c.env);

  return c.json({
    ok: true,
    service: 'visatrial',
    timestamp: new Date().toISOString(),
    hasDeepgram: Boolean(c.env.DEEPGRAM_API_KEY),
    hasOpenRouter: Boolean(c.env.OPENROUTER_API_KEY),
    hasPaystack: Boolean(c.env.PAYSTACK_SECRET_KEY),
    hasKorapay: Boolean(c.env.KORAPAY_SECRET_KEY),
    hasAI: Boolean(c.env.AI),
    aiModelTier,
    activeGateway,
    paymentMode,
  });
});

app.route('/api/admin', adminRoutes);
app.route('/api/telemetry', telemetryRoutes);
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

const CRAWLER_PUBLIC_CACHE = 'public, max-age=3600, must-revalidate';

function resolveRequestOrigin(c: Context<{ Bindings: RuntimeEnv }>): string {
  const configured = c.env.APP_URL?.trim();
  if (configured) {
    return normalizeAppUrl(configured);
  }
  try {
    return normalizeAppUrl(new URL(c.req.url).origin);
  } catch {
    return DEFAULT_APP_URL;
  }
}

function rewriteBrandOrigin(body: string, origin: string): string {
  if (origin === 'https://visatrial.com') {
    return body.replaceAll('https://visatrial.aliax.xyz', origin);
  }
  return body
    .replaceAll('https://visatrial.com', origin)
    .replaceAll('https://visatrial.aliax.xyz', origin);
}

async function serveCrawlerAsset(
  c: Context<{ Bindings: RuntimeEnv }>,
  contentType: string,
): Promise<Response> {
  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  const ct = assetRes.headers.get('content-type') || '';
  if (!assetRes.ok || ct.includes('text/html')) {
    return new Response('Not found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        ...NO_STORE_HEADERS,
      },
    });
  }

  const origin = resolveRequestOrigin(c);
  const body = rewriteBrandOrigin(await assetRes.text(), origin);

  const headers = new Headers(assetRes.headers);
  headers.set('Content-Type', contentType);
  headers.set('Cache-Control', CRAWLER_PUBLIC_CACHE);
  headers.delete('CDN-Cache-Control');
  headers.delete('Pragma');
  headers.delete('Expires');
  return new Response(body, { status: assetRes.status, headers });
}

async function serveGeoOrSpa(c: Context<{ Bindings: RuntimeEnv }>): Promise<Response> {
  const normalizedPath = normalizeGeoPath(c.req.path);
  const origin = resolveRequestOrigin(c);
  if (isBotOrSsrRequest(c.req.raw)) {
    const ssrRes = renderGeoSsrPage(normalizedPath, origin);
    if (ssrRes) {
      return ssrRes;
    }
  }
  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  const ct = assetRes.headers.get('content-type') || '';
  if (ct.includes('text/html')) {
    const rewritten = rewriteBrandOrigin(await assetRes.text(), origin);
    const headers = new Headers(assetRes.headers);
    for (const [key, value] of Object.entries(NO_STORE_HEADERS)) {
      headers.set(key, value);
    }
    headers.set('Vary', 'User-Agent');
    headers.delete('Content-Length');
    return new Response(rewritten, { status: assetRes.status, headers });
  }
  return assetRes;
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

app.get('/robots.txt', (c) => serveCrawlerAsset(c, 'text/plain; charset=utf-8'));
app.get('/sitemap.xml', (c) => serveCrawlerAsset(c, 'application/xml; charset=utf-8'));
app.get('/llms.txt', (c) => serveCrawlerAsset(c, 'text/plain; charset=utf-8'));
app.get('/llms-full.txt', (c) => serveCrawlerAsset(c, 'text/plain; charset=utf-8'));

app.get('/', serveGeoOrSpa);

for (const geoPath of GEO_SSR_PATHS) {
  app.get(geoPath, serveGeoOrSpa);
}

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
  if (c.req.method === 'GET' || c.req.method === 'HEAD') {
    return serveGeoOrSpa(c);
  }
  const assetRes = await c.env.ASSETS.fetch(c.req.raw);
  const ct = assetRes.headers.get('content-type') || '';
  if (ct.includes('text/html')) {
    return withHeaders(assetRes, NO_STORE_HEADERS);
  }
  return assetRes;
});

export default app satisfies ExportedHandler<Env>;
