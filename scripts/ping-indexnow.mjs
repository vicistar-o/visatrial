#!/usr/bin/env node
/**
 * Submit canonical VisaTrial URLs from public/sitemap.xml to IndexNow (Bing / Copilot / Yandex / etc.).
 *
 * NOTE: Wait until your permanent domain (visatrial.com) is live and serving
 * `https://<host>/<INDEXNOW_KEY>.txt` before running in production.
 *
 * Usage:
 *   INDEXNOW_KEY=<your-hex-key> node scripts/ping-indexnow.mjs
 *   INDEXNOW_KEY=<your-hex-key> node scripts/ping-indexnow.mjs --host visatrial.com
 *   INDEXNOW_KEY=<your-hex-key> node scripts/ping-indexnow.mjs --dry-run
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sitemapPath = path.resolve(__dirname, '../public/sitemap.xml');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const hostFlagIdx = args.indexOf('--host');
const rawHost =
  hostFlagIdx !== -1 && args[hostFlagIdx + 1]
    ? args[hostFlagIdx + 1]
    : process.env.INDEXNOW_HOST || 'visatrial.com';

const host = rawHost.replace(/^https?:\/\//, '').replace(/\/+$/, '');
const key = process.env.INDEXNOW_KEY?.trim() || '';

if (!dryRun && !key) {
  console.error('Error: INDEXNOW_KEY environment variable is required (or pass --dry-run).');
  process.exit(1);
}

const xml = fs.readFileSync(sitemapPath, 'utf8');
const rawUrls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim()).filter(Boolean);

if (rawUrls.length === 0) {
  console.error(`Error: No <loc> URLs found in ${sitemapPath}`);
  process.exit(1);
}

const urlList = rawUrls.map((entry) => {
  const parsed = new URL(entry);
  return `https://${host}${parsed.pathname}`;
});

const payload = {
  host,
  key: key || '<INDEXNOW_KEY>',
  keyLocation: `https://${host}/${key || '<INDEXNOW_KEY>'}.txt`,
  urlList,
};

if (dryRun) {
  console.log('IndexNow dry run payload:');
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

const endpoint = 'https://api.indexnow.org/indexnow';
const res = await fetch(endpoint, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload),
});

const text = await res.text();
console.log(`IndexNow response: HTTP ${res.status}${text ? ` — ${text}` : ''}`);
if (!res.ok) {
  process.exit(1);
}
