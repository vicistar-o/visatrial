import {
  CANONICAL_ENTITY,
  DEFAULT_APP_URL,
  DISCLAIMER_TEXT,
  GEO_PAGES,
  GEO_SSR_PATHS,
  LAST_UPDATED,
  LAST_UPDATED_ISO,
  isGeoSsrPath,
  type GeoFaqItem,
  type GeoPageSpec,
  type GeoSection,
  type GeoSsrPath,
  type GeoTableData,
} from '../../src/content/geoPages';

export { CANONICAL_ENTITY, DEFAULT_APP_URL, DISCLAIMER_TEXT, GEO_SSR_PATHS, LAST_UPDATED, isGeoSsrPath };
export type { GeoSsrPath };

const BOT_UA_PATTERN =
  /OAI-SearchBot|GPTBot|PerplexityBot|ClaudeBot|Googlebot|Bingbot|Applebot|DuckDuckBot|Slurp|facebookexternalhit|Twitterbot|LinkedInBot|WhatsApp|curl/i;

export function normalizeAppUrl(appUrl?: string): string {
  const raw = (appUrl || DEFAULT_APP_URL).trim();
  return (raw || DEFAULT_APP_URL).replace(/\/+$/, '');
}

export function normalizeGeoPath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

export function isBotOrSsrRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    if (url.searchParams.get('ssr') === '1') {
      return true;
    }
  } catch {
    // Ignore malformed URLs and fall back to User-Agent matching
  }
  const ua = request.headers.get('user-agent') || '';
  return BOT_UA_PATTERN.test(ua);
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function buildJsonLd(spec: GeoPageSpec, baseUrl: string): Record<string, unknown> {
  const pageUrl = `${baseUrl}${spec.path}`;
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': `${baseUrl}/#organization`,
      name: 'VisaTrial',
      url: baseUrl,
      logo: `${baseUrl}/icon.svg`,
      email: 'support@visatrial.com',
      description: CANONICAL_ENTITY,
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${baseUrl}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: spec.navLabel,
          item: pageUrl,
        },
      ],
    },
  ];

  if (spec.schemaType === 'Article') {
    graph.push({
      '@type': 'Article',
      headline: spec.h1,
      description: spec.metaDescription,
      url: pageUrl,
      dateModified: LAST_UPDATED_ISO,
      datePublished: LAST_UPDATED_ISO,
      author: {
        '@id': `${baseUrl}/#organization`,
      },
      publisher: {
        '@id': `${baseUrl}/#organization`,
      },
    });
  } else if (spec.schemaType === 'WebApplication') {
    graph.push({
      '@type': 'WebApplication',
      name: spec.h1,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      url: pageUrl,
      description: spec.metaDescription,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      provider: {
        '@id': `${baseUrl}/#organization`,
      },
    });
  } else {
    graph.push({
      '@type': spec.schemaType,
      name: spec.title,
      description: spec.metaDescription,
      url: pageUrl,
      dateModified: LAST_UPDATED_ISO,
      isPartOf: {
        '@type': 'WebSite',
        name: 'VisaTrial',
        url: baseUrl,
      },
    });
  }

  if (spec.path === '/pricing') {
    graph.push({
      '@type': 'SoftwareApplication',
      name: 'VisaTrial',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      url: baseUrl,
      description: CANONICAL_ENTITY,
      offers: [
        {
          '@type': 'Offer',
          name: 'Free Cut-Off Drill',
          price: '0',
          priceCurrency: 'USD',
        },
        {
          '@type': 'Offer',
          name: 'Single Trial (Continue Q4–Q6)',
          price: '4.99',
          priceCurrency: 'USD',
        },
        {
          '@type': 'Offer',
          name: 'Full Training Bundle',
          price: '14.99',
          priceCurrency: 'USD',
        },
      ],
    });
  }

  if (spec.faqs && spec.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: spec.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

function renderTable(table: GeoTableData): string {
  const head = table.headers.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('');
  const body = table.rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<table><caption>${escapeHtml(table.caption)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function renderSection(section: GeoSection): string {
  const parts: string[] = [`<section><h2>${escapeHtml(section.heading)}</h2>`];
  if (section.directAnswer) {
    parts.push(`<p>${escapeHtml(section.directAnswer)}</p>`);
  }
  if (section.paragraphs) {
    for (const p of section.paragraphs) {
      parts.push(`<p>${escapeHtml(p)}</p>`);
    }
  }
  if (section.bullets) {
    parts.push(`<ul>${section.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`);
  }
  if (section.table) {
    parts.push(renderTable(section.table));
  }
  if (section.sourceNote) {
    if (section.sourceNote.url) {
      parts.push(
        `<p class="source"><a href="${escapeHtml(section.sourceNote.url)}" rel="noopener noreferrer">${escapeHtml(section.sourceNote.label)}</a></p>`,
      );
    } else {
      parts.push(`<p class="source">${escapeHtml(section.sourceNote.label)}</p>`);
    }
  }
  parts.push('</section>');
  return parts.join('');
}

function renderFaqSection(faqs: GeoFaqItem[]): string {
  const items = faqs
    .map(
      (faq) =>
        `<div class="faq-item"><h3>${escapeHtml(faq.question)}</h3><p>${escapeHtml(faq.answer)}</p></div>`,
    )
    .join('');
  return `<section><h2>Frequently Asked Questions</h2>${items}</section>`;
}

export function renderGeoSsrPage(pathname: string, appUrl?: string): Response | null {
  const normalized = normalizeGeoPath(pathname);
  if (!isGeoSsrPath(normalized)) {
    return null;
  }

  const baseUrl = normalizeAppUrl(appUrl);
  const spec = GEO_PAGES[normalized];
  const canonicalUrl = `${baseUrl}${spec.path}`;
  const jsonLd = serializeJsonLd(buildJsonLd(spec, baseUrl));

  const navLinks = [
    `<a href="/">Home</a>`,
    ...GEO_SSR_PATHS.map((p) => {
      const item = GEO_PAGES[p];
      const ariaCurrent = p === spec.path ? ' aria-current="page"' : '';
      return `<a href="${escapeHtml(p)}"${ariaCurrent}>${escapeHtml(item.navLabel)}</a>`;
    }),
  ].join(' ');

  const sectionsHtml = spec.sections.map(renderSection).join('');
  const faqHtml = spec.faqs && spec.faqs.length > 0 ? renderFaqSection(spec.faqs) : '';
  const relatedHtml = spec.related
    .map(
      (item) =>
        `<li><a href="${escapeHtml(item.path)}">${escapeHtml(item.label)}</a>${item.hint ? ` — ${escapeHtml(item.hint)}` : ''}</li>`,
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(spec.title)}</title>
    <meta name="description" content="${escapeHtml(spec.metaDescription)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta property="og:type" content="${spec.schemaType === 'Article' ? 'article' : 'website'}" />
    <meta property="og:site_name" content="VisaTrial" />
    <meta property="og:title" content="${escapeHtml(spec.title)}" />
    <meta property="og:description" content="${escapeHtml(spec.metaDescription)}" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtml(`${baseUrl}/icon.svg`)}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${escapeHtml(spec.title)}" />
    <meta name="twitter:description" content="${escapeHtml(spec.metaDescription)}" />
    <meta name="twitter:image" content="${escapeHtml(`${baseUrl}/icon.svg`)}" />
    <link rel="icon" type="image/svg+xml" href="/icon.svg" />
    <script type="application/ld+json">${jsonLd}</script>
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; font-family: Inter, system-ui, -apple-system, sans-serif; background: #050507; color: #f5f5f7; line-height: 1.6; }
      header, main, footer { max-width: 880px; margin: 0 auto; padding: 1.25rem 1.5rem; }
      header { border-bottom: 1px solid #22232b; display: flex; flex-direction: column; gap: 0.75rem; }
      .brand-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
      .brand { font-weight: 800; color: #f5f5f7; text-decoration: none; font-size: 1.125rem; letter-spacing: -0.02em; }
      nav { display: flex; flex-wrap: wrap; gap: 0.55rem 0.9rem; font-size: 0.84rem; }
      nav a { color: #b8bac4; text-decoration: none; }
      nav a[aria-current="page"], nav a:hover { color: #fbbf24; }
      .cta { display: inline-block; background: #f59e0b; color: #050507; font-weight: 700; text-decoration: none; padding: 0.65rem 1.15rem; border-radius: 0.5rem; }
      h1 { font-size: 1.9rem; line-height: 1.2; margin: 0.5rem 0 0.75rem; letter-spacing: -0.02em; }
      h2 { font-size: 1.25rem; margin: 1.75rem 0 0.6rem; color: #fde68a; }
      h3 { font-size: 1.02rem; margin: 1rem 0 0.25rem; color: #f5f5f7; }
      p, li, td, th { color: #d8dae2; }
      a { color: #fbbf24; }
      .summary { font-size: 1.05rem; color: #f5f5f7; background: #101013; border: 1px solid #262732; border-radius: 0.75rem; padding: 1rem 1.15rem; }
      .updated { font-size: 0.85rem; color: #9ca3af; }
      .source { font-size: 0.82rem; color: #9ca3af; }
      table { width: 100%; border-collapse: collapse; margin: 0.9rem 0; font-size: 0.9rem; }
      caption { text-align: left; font-weight: 600; color: #f5f5f7; margin-bottom: 0.45rem; }
      th, td { border: 1px solid #262732; padding: 0.65rem 0.75rem; text-align: left; vertical-align: top; }
      th { background: #111218; color: #f5f5f7; }
      .faq-item { border-top: 1px solid #1f2029; padding-top: 0.5rem; margin-top: 0.75rem; }
      .callout { margin: 2rem 0 1rem; padding: 1.15rem 1.25rem; border: 1px solid #3a2e14; background: #12100a; border-radius: 0.65rem; }
      footer { border-top: 1px solid #22232b; font-size: 0.85rem; color: #9ca3af; }
      footer a { color: #d1d5db; }
    </style>
  </head>
  <body>
    <header>
      <div class="brand-row">
        <a class="brand" href="/">VisaTrial</a>
        <a class="cta" href="/intake/1">Try VisaTrial</a>
      </div>
      <nav aria-label="Primary">${navLinks}</nav>
    </header>
    <main>
      <article>
        <h1>${escapeHtml(spec.h1)}</h1>
        <p class="updated">${escapeHtml(spec.category)} · Last updated: ${LAST_UPDATED}</p>
        <p class="summary">${escapeHtml(spec.summary)}</p>
        ${sectionsHtml}
        ${faqHtml}
        <section class="callout">
          <h2>Ready to Practice?</h2>
          <p>Start a free 3-question simulated F-1, B1/B2, or J-1 embassy interview with instant cut-off diagnosis — voice or silent typing, no account required.</p>
          <p><a class="cta" href="/intake/1">${escapeHtml(spec.ctaLabel)}</a></p>
        </section>
        <section>
          <h2>Related Pages</h2>
          <ul>${relatedHtml}</ul>
        </section>
      </article>
    </main>
    <footer>
      <p>Disclaimer: ${escapeHtml(DISCLAIMER_TEXT)}</p>
      <p><a href="/terms">Terms &amp; Conditions</a> · <a href="/privacy">Privacy Policy</a> · <a href="/refund-policy">Cancellation &amp; Refund Policy</a></p>
      <p>Support: <a href="mailto:support@visatrial.com">support@visatrial.com</a> · <a href="/llms.txt">llms.txt</a> · <a href="/llms-full.txt">llms-full.txt</a> · <a href="/sitemap.xml">sitemap.xml</a></p>
    </footer>
  </body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300, must-revalidate',
      'CDN-Cache-Control': 'no-store',
      Vary: 'User-Agent',
      'X-VisaTrial-SSR': '1',
    },
  });
}
