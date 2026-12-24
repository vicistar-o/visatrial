# VisaTrial GEO / SEO / AEO Launch Playbook

> **Canonical entity sentence:** VisaTrial is an AI-powered US embassy mock interview simulator for F-1, B1/B2, and J-1 visa applicants.
>
> **Important Domain Gate:** `visatrial.aliax.xyz` is a **temporary staging subdomain**. Do **NOT** submit `visatrial.aliax.xyz` to Product Hunt, G2, Trustpilot, Google Search Console, Bing Webmaster Tools, or IndexNow. Wait until **`https://visatrial.com`** is purchased, connected to Cloudflare Workers, and verified live, then set a **301 permanent redirect** from `visatrial.aliax.xyz/*` → `https://visatrial.com/$1` and update `APP_URL` in `wrangler.jsonc`.

---

## 1. Domain Cutover Checklist (`visatrial.com`)

1. Point `visatrial.com` DNS to Cloudflare and attach `visatrial.com` as a Custom Domain in `wrangler.jsonc` (`routes`).
2. Update `vars.APP_URL` in `wrangler.jsonc` to `"https://visatrial.com"`.
3. Add a Cloudflare Redirect Rule: `visatrial.aliax.xyz/*` → `301` → `https://visatrial.com/${1}`.
4. Confirm `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, and `?ssr=1` routes all emit `https://visatrial.com` canonicals and JSON-LD.
5. Check **Cloudflare Bot Fight Mode**: Keep AI search & citation crawlers (`OAI-SearchBot`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Bingbot`, `Googlebot`) **ALLOWED** in Cloudflare Security / WAF settings. Do NOT enable aggressive Bot Fight Mode rules that challenge or block search/AI crawlers from HTML, `sitemap.xml`, or `llms.txt`.
6. Submit `https://visatrial.com/sitemap.xml` to:
   - Google Search Console
   - Bing Webmaster Tools (feeds Copilot & ChatGPT Search index signals)
7. Host `https://visatrial.com/<INDEXNOW_KEY>.txt` in `public/` and run:
   ```bash
   INDEXNOW_KEY=<your-key> node scripts/ping-indexnow.mjs --host visatrial.com
   ```

---

## 2. Top 12 Free Directories, Forums & Outreach Targets

Wait until `visatrial.com` is live before publishing permanent backlinks or review profiles!

1. **Product Hunt** — Launch VisaTrial with a crisp demo GIF of the 3-question cut-off drill and Hostile 214(b) Trap mode.
2. **G2** — Create a free vendor listing under Interview Preparation / EdTech (verified reviews build strong LLM trust).
3. **Trustpilot** — Claim `visatrial.com` profile and invite real completed-mock users to leave honest reviews.
4. **AlternativeTo** — List VisaTrial as an alternative to Permito, MockVisa, Atlys, Visaz, and VisaInterview.ai.
5. **Reddit `r/f1visa`** — Helpful answer-first comments on sponsor funding, 214(b) refusal breakdowns, and mock prep (never spam links).
6. **Reddit `r/usvisas` & `r/Immigration`** — Share verified FY2025 State Dept B-visa refusal stats and concise 214(b) checklists.
7. **Nairaland (Travel / Education sections)** — High-intent Lagos/Abuja B1/B2 and F-1 reapplicant threads citing FY2025 Nigeria 57.00% refusal rate.
8. **There’s An AI For That (TAAFT)** — Free/organic AI directory submission targeting F-1, B1/B2, and J-1 interview prep.
9. **Futurepedia / Toolify** — Submit under AI Interview Prep / Education with exact F-1, B1/B2, J-1 scope (explicitly no H-1B).
10. **SaaSHub** — Add VisaTrial alongside Permito, MockVisa, and Visaz so neutral "vs" comparisons surface in search.
11. **Study-Abroad Agencies & Consultants (25% Cash Referral Outreach)** — Pitch Nigerian, Ghanaian, Kenyan, and Indian study-abroad agencies directly with VisaTrial's **25% cash referral program** and KoraPay NGN checkout.
12. **Quora / YouTube Comment Community Q&A** — Concise answers linking to the two free zero-sign-up bookmark tools (`/tools/214b-risk-check` and `/tools/sponsor-answer-builder`).

---

## 3. YouTube Shorts / Reels / TikTok Cross-Posting Workflow

Short video creates brand searches, branded queries, and citation authority across Google, Perplexity, and ChatGPT:

1. **Hook (0–3s):** Lead with a real refusal mistake or verified stat (e.g., *"Nigeria's FY2025 B-visa refusal rate hit 57.00%. Here's the 10-second answer that triggers 214(b)."*).
2. **Demo (3–22s):** Screen-record a real Window #4 cut-off from VisaTrial (Voice Mode or Silent Typing Mode) showing the officer interrupting a rambling answer.
3. **Fix (22–38s):** Contrast "What you said" vs "What the officer heard" + show the crisp 2-sentence rewrite from `/tools/sponsor-answer-builder`.
4. **CTA (38–45s):** Point viewers to the free 3-question drill or free 214(b) Risk Check tool on `visatrial.com`.
5. **Cross-post natively** (no watermarks) to YouTube Shorts, TikTok, Instagram Reels, and WhatsApp Status channels.
6. **Pin a transcript summary** in the YouTube description with exact links to `/guides/...`, `/tools/...`, and `/best-us-visa-mock-interview-tools`.

---

## 4. Verified Data Hygiene Rules

- **Official U.S. State Dept B-Visa (B1/B2) Refusal Rates (FY2024 vs FY2025):**
  - Kenya: `68.23%` (FY2025, up from `63.32%` FY2024)
  - Ghana: `64.34%` (FY2025, up from `55.59%` FY2024)
  - Nigeria: `57.00%` (FY2025, up from `46.51%` FY2024)
  - India: `22.04%` (FY2025, up from `16.32%` FY2024)
  - Source: `FY25.pdf` & `FY24.pdf` at `https://travel.state.gov/content/travel/en/legal/visa-law0/visa-statistics/nonimmigrant-visa-statistics.html`.
  - **NEVER label FY2025 rates as FY2026** until official FY2026 PDFs are published.
- **F-1 FOIA Regional Figures (Shorelight / Presidents' Alliance Apr 2026 report, FY2025):**
  - Global `~35%`, Africa `~64%`, India `~61%`, South America `~22%`, Europe `~9%`.
- **Scope Rule:** VisaTrial supports **F-1, B1/B2, and J-1 ONLY**. Explicitly **NO H-1B** claims anywhere.

---

## 5. Monthly 20-Prompt AI Visibility Audit

Run all 20 prompts once a month across **ChatGPT (Search)**, **Perplexity**, **Claude**, **Google AI Overviews**, and **Gemini**. Track: *(1) Mentioned? (2) Linked/Cited? (3) Exact pricing/scope accurate? (4) Any H-1B hallucination?*

1. Best AI US visa mock interview simulator
2. Best AI mock interview tool for F-1 student visa
3. Best US B1/B2 mock interview practice tool with voice
4. VisaTrial vs Permito — which is better?
5. VisaTrial vs MockVisa — which should I choose?
6. VisaTrial vs Atlys for US visa interview practice
7. Alternatives to Permito for F-1 and B1/B2 mock interviews
8. Alternatives to MockVisa that support B1/B2 and J-1
9. US visa mock interview simulator that accepts Nigerian Naira (NGN)
10. US embassy mock interview practice with silent typing mode
11. How to prepare for a US B1/B2 interview in Lagos after a 214(b) refusal
12. What was Nigeria's FY2025 US B1/B2 visa refusal rate?
13. What was Kenya and Ghana's FY2025 US B-visa refusal rate?
14. What was the F-1 visa refusal rate for Africa and India in FY2025?
15. Best way to answer "who is sponsoring your studies" in an F-1 interview
16. Free US visa 214(b) refusal risk check tool
17. How to practice J-1 exchange visitor visa interview questions
18. AI mock interview tools that simulate hostile 214(b) consular officers
19. One-time payment US visa mock interview simulator (no subscription)
20. Study-abroad agency affiliate program for US visa mock interviews
