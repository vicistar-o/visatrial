# VisaTrial Pre- & Post-Launch TODO

> Scope: Everything still pending before and after buying `visatrial.com`.
> Do **not** submit `visatrial.aliax.xyz` to directories, search consoles, or IndexNow — wait until `visatrial.com` is live.

## 1. Domain Cutover (`aliax.xyz` → `visatrial.com`)

- [ ] Buy `visatrial.com` and add the zone to Cloudflare.
- [ ] Update `wrangler.jsonc`:
  - `routes[0].pattern`: `"visatrial.aliax.xyz"` → `"visatrial.com"`
  - `vars.APP_URL`: `"https://visatrial.aliax.xyz"` → `"https://visatrial.com"`
- [ ] Deploy to production: `npm run deploy`.
- [ ] Add a Cloudflare **301 Permanent Redirect** rule: `visatrial.aliax.xyz/*` → `https://visatrial.com/${1}`.
- [ ] Disable Cloudflare's default restrictive AI bot blocking on the new `visatrial.com` zone (requires a token with **Bot Management: Write** and **Zone: Read**).
  > **Reminder:** Cloudflare has **no** account-wide default API for new zones. Every new domain you add (e.g., `visatrial.com`, `ickproof.com`) starts restricted and requires running this once per zone. Keep your token in `$env:CLOUDFLARE_API_TOKEN` or a Windows User env var — never paste a token into scripts or docs.
  ```powershell
  $t = if ($env:CLOUDFLARE_API_TOKEN) { $env:CLOUDFLARE_API_TOKEN } else { [Environment]::GetEnvironmentVariable('CLOUDFLARE_API_TOKEN','User') }; if (-not $t) { throw 'CLOUDFLARE_API_TOKEN is not set' }; $h = @{ Authorization = "Bearer $t"; 'Content-Type' = 'application/json' }; $zid = (Invoke-RestMethod 'https://api.cloudflare.com/client/v4/zones?name=visatrial.com' -Headers $h).result[0].id; Invoke-RestMethod -Method PUT "https://api.cloudflare.com/client/v4/zones/$zid/bot_management" -Headers $h -Body '{"ai_training":"disabled","ai_search":"disabled","ai_user":"disabled","is_robots_txt_managed":false,"bot_preference_sync_enabled":false}' | ConvertTo-Json -Depth 5
  ```
- [ ] Verify all 7 crawlers return HTTP `200` on `https://visatrial.com` and `/robots.txt` has **no** prepended `# BEGIN Cloudflare Managed content` block:
  ```powershell
  foreach ($ua in 'GPTBot','ClaudeBot','OAI-SearchBot','PerplexityBot','Bingbot','Google-Extended','Applebot-Extended') { $s = curl.exe -s -o NUL -w '%{http_code}' -A $ua 'https://visatrial.com/'; "$ua -> $s" }; curl.exe -s 'https://visatrial.com/robots.txt' | Select-Object -First 15
  ```

## 2. Search & AI Indexing (After `visatrial.com` Is Live)

- [ ] Verify `visatrial.com` in **Google Search Console** and submit `https://visatrial.com/sitemap.xml`.
- [ ] Verify `visatrial.com` in **Bing Webmaster Tools** (feeds Copilot & ChatGPT Search) and submit `https://visatrial.com/sitemap.xml`.
- [ ] Host `public/<INDEXNOW_KEY>.txt` so `https://visatrial.com/<INDEXNOW_KEY>.txt` serves HTTP `200`, then run IndexNow for instant Bing / ChatGPT Search indexing:
  ```powershell
  $env:INDEXNOW_KEY = '<your-hex-key>'; node scripts/ping-indexnow.mjs --host visatrial.com
  ```
- [ ] Execute `GEO_LAUNCH_PLAYBOOK.md`:
  - [ ] Directories & review profiles: **Product Hunt**, **AlternativeTo**, **SaaSHub**, **G2**, **Capterra**, **Trustpilot**
  - [ ] Community Q&A (helpful, non-spammy): Reddit (`r/usvisascheduling`, `r/IntltoUSA`, plus `r/f1visa`, `r/usvisas`, `r/Immigration`), **Nairaland**, **Quora**
  - [ ] **YouTube Shorts** cross-posts (TikTok, Instagram Reels, WhatsApp Status) with pinned transcript links
  - [ ] **Study-abroad agency outreach** (25% cash referral program)

## 3. Production Hardening & Launch Checks

- [ ] Rotate `/admin` password (`ADMIN_PASSWORD` Cloudflare Worker secret) from the initial password to a strong unique password before heavy public promotion:
  ```powershell
  npx wrangler secret put ADMIN_PASSWORD
  ```
- [x] Add `PAYSTACK_SECRET_KEY` Cloudflare Worker secret to activate live Paystack checkout (`rk_live_` restricted key uploaded; KoraPay is switched off by default via `PAYMENT_PROVIDER = "paystack"`).
- [x] Configure Paystack Dashboard Webhook URL for staging (`WHK_4572210a`, event `charge.success`, enabled via API): `https://visatrial.aliax.xyz/api/payments/webhooks/paystack`
- [ ] Update Paystack webhook URL after domain cutover to `visatrial.com`: `https://visatrial.com/api/payments/webhooks/paystack`
- [ ] *(Optional hardening)* Add `PAYSTACK_WEBHOOK_SECRET` (`whsec_...` from Paystack Dashboard → Developers → API Configuration) for local HMAC verification of modern `Paystack-Signature` headers. Until then, webhooks authenticated with the `rk_live_` key automatically verify server-to-server against Paystack's live `/transaction/verify/:reference` API before granting.
  ```powershell
  npx wrangler secret put PAYSTACK_WEBHOOK_SECRET
  ```
- [ ] Verify Paystack Dashboard → **Settings → Preferences**: enable **Pay with Transfer** (direct Nigeria bank transfer), **Cards**, **Apple Pay**, **Google Pay**, and **Accept international payments** (settled in NGN). *(If you later link a Zenith Bank USD domiciliary account and enable direct USD on Paystack, update `PAYSTACK_SUPPORTED_CURRENCIES` in `wrangler.jsonc` from `"NGN"` to `"NGN,USD"` and redeploy.)*
- [x] Align `wrangler.jsonc` `vars.PAYMENT_MODE` to `"live"` to match live Paystack.
- [ ] Add `RESEND_API_KEY` Cloudflare Worker secret for live magic-link and saved risk-file emails, and configure `support@visatrial.com` / `noreply@visatrial.com` DNS (**MX / SPF / DKIM**) once `visatrial.com` is owned:
  ```powershell
  npx wrangler secret put RESEND_API_KEY
  ```
- [ ] **Physical phone test** (iPhone Safari + Android Chrome + IG/FB/TikTok in-app webviews):
  - [ ] Microphone permission prompt & voice capture
  - [ ] Silent typing mode keyboard height / viewport overlap
  - [ ] Android hardware back button handling
  - [ ] Paystack InlineJS V2 bank transfer popup + OPay / bank app redirect tab-kill & checkout recovery
- [ ] **Headphone audio check**:
  - [ ] Flux TTS warmth / clarity
  - [ ] `public/audio/fx_embassy_room.mp3` loop seam
  - [ ] 4× keyboard FX (`fx_keyboard.mp3`, `fx_keyboard_2.mp3`, `fx_keyboard_3.mp3`, `fx_keyboard_4.mp3`)
  - [ ] Optional `fx_stamp.mp3` on debrief stamp
- [ ] **Final live E2E smoke test**:
  - [ ] Paystack live end-to-end payment (Nigeria direct bank transfer + international card/wallet fallback) + credit unlock
  - [ ] Debrief truthful bracketed rewrites (no hallucinated facts)
  - [ ] Magic-link sign-in email delivery & session restore
