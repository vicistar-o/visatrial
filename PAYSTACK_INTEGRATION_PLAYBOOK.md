# Paystack Integration Playbook (2026 Production Guide for Agents)

> **Purpose:** Complete, battle-tested implementation guide for integrating **Paystack** (InlineJS V2, Restricted Keys `rk_live_`, Modern `Paystack-Signature` Webhooks, Country-Native Direct Payment Channels, and International Payments from a Nigeria Starter/Registered Business) across Cloudflare Workers / web apps.
>
> **Security Rule:** Never hardcode, commit, or log real API keys (`rk_live_...`, `sk_live_...`, `whsec_...`). Always store them as encrypted environment secrets (`wrangler secret put` / `.env` gitignored).

---

## 1. Paystack Account & Multi-Currency Reality (Verified Live via API)

Before writing currency or channel logic, internalize how Paystack enforces currencies per merchant country (verified directly against `GET https://api.paystack.co/country` and `GET https://api.paystack.co/balance`):

| Merchant Registration Country | Supported Currencies on That Account | Native Local Rails Available on That Account |
| :--- | :--- | :--- |
| **Nigeria (`NG`)** | `NGN` (default), `USD` *(only after linking a USD domiciliary account, e.g., Zenith Bank USD dom + Paystack USD activation)* | `bank_transfer` (Pay with Transfer), `card`, `ussd`, `bank`, `qr`, `payattitude`, `apple_pay`, `google_pay` |
| **Ghana (`GH`)** | `GHS`, `USD` | `mobile_money` (MTN/Telecel/AirtelTigo), `bank_transfer`, `card`, `apple_pay` |
| **Kenya (`KE`)** | `KES`, `USD` | `mobile_money` (M-Pesa STK Push), `bank_transfer` (PesaLink), `card`, `apple_pay` |
| **South Africa (`ZA`)** | `ZAR` | `eft` (Instant EFT/Ozow), `capitec_pay`, `qr` (SnapScan), `card`, `apple_pay` |
| **Côte d'Ivoire (`CI`)** | `XOF` | `mobile_money` (MTN/Orange Money), `card` |
| **Egypt (`EG`)** | `EGP` | `card` (Meeza + Visa/Mastercard) |

### Crucial Traps to Avoid
1. **A Nigeria Paystack account CANNOT process `GHS`, `KES`, `ZAR`, `XOF`, or `EGP`.** Passing those currencies or `mobile_money` / `eft` / `capitec_pay` on a Nigeria account returns **HTTP `403` `unsupported_currency`** (or `400 No active channel`). Paystack requires a separate locally registered business in each of those countries to unlock their local rails.
2. **How `"Accept international payments"` works on a Nigeria Starter Business:**
   - Checking **Accept international payments** in **Paystack Dashboard → Settings → Preferences** enables global **Visa, Mastercard, American Express, Apple Pay, and Google Pay** from **all countries worldwide** — **billed in `NGN`** and settled into your Nigerian Naira bank account! The customer's foreign bank automatically converts the NGN amount on their statement.
   - Sending `currency: "USD"` on a Nigeria Starter account without a linked USD domiciliary account returns **HTTP `403` `code: "unsupported_currency"`** (NOT `400`!).
3. **Avoid the wasted ~250ms `USD` `403` round-trip:**
   - Expose an env var `PAYSTACK_SUPPORTED_CURRENCIES` (e.g., `"NGN"` on a Nigeria Starter account, `"NGN,USD"` once a USD domiciliary account is activated).
   - When `USD` is not in `PAYSTACK_SUPPORTED_CURRENCIES`, route non-Nigerian buyers straight to `currency: "NGN"` with international card/wallet channels (`['card', 'apple_pay', 'google_pay']`), skipping the `USD` `403` attempt completely.
   - Return `usdDirectSupported: boolean` from your `/api/geo` endpoint so the frontend can show a quiet 1-line notice when `currency === 'USD' && !usdDirectSupported`:
     > `Processed as ₦4,900 NGN · auto-converted by your card`

---

## 2. Country-Native Direct Payment Channels (`channels` Array)

Paystack accepts the following strings inside `channels` on `POST https://api.paystack.co/transaction/initialize`:

```
"card" | "bank" | "bank_transfer" | "ussd" | "qr" | "mobile_money" | "eft" | "capitec_pay" | "apple_pay" | "google_pay" | "payattitude"
```

### How `channels` Behaves in Paystack Checkout
- Passing **multiple** channels (e.g., `["bank_transfer", "card", "ussd"]`) shows a channel picker and usually defaults to Card first.
- Passing a **single** channel (e.g., `["bank_transfer"]`) opens Paystack **straight onto that payment screen** with zero clutter!

### Recommended Routing Matrix

| Visitor / Request Scenario | Default (`channelMode = 'native'`) | Escape Hatch (`channelMode = 'all'`) | Currency Rule |
| :--- | :--- | :--- | :--- |
| **Nigeria (`NG`) OR user explicitly chose `NGN`** *(handles Nigerians on a VPN!)* | `['bank_transfer']` *(opens straight to instant temporary Wema/Paystack-Titan account)* | `['card', 'bank_transfer', 'ussd', 'bank']` *(via a quiet `"Prefer card or USSD? Pay with all methods"` link)* | `NGN` |
| **International (`US`, `GB`, `CA`, `EU`, `IN`, or `GH`/`KE`/`ZA` on a Nigeria merchant)** | `['card', 'apple_pay', 'google_pay']` → fallback `['card', 'apple_pay']` → `['card']` | Same | `USD` if supported, else `NGN` (**NEVER** `bank_transfer` or `ussd`!) |
| **Kenya (`KE`) on a `KES`-enabled Paystack account** | `['mobile_money']` *(M-Pesa STK Push)* | `['mobile_money', 'card', 'bank_transfer', 'apple_pay']` | `KES` |
| **Ghana (`GH`) on a `GHS`-enabled Paystack account** | `['mobile_money']` *(MTN / Telecel / AirtelTigo MoMo)* | `['mobile_money', 'card', 'bank_transfer', 'apple_pay']` | `GHS` |
| **Côte d'Ivoire (`CI`) on an `XOF`-enabled account** | `['mobile_money']` *(MTN / Orange Money)* | `['mobile_money', 'card']` | `XOF` |
| **South Africa (`ZA`) on a `ZAR`-enabled account** | `['eft', 'capitec_pay', 'qr']` *(Instant EFT / Capitec Pay / SnapScan)* | `['eft', 'capitec_pay', 'qr', 'card', 'apple_pay']` | `ZAR` |
| **Egypt (`EG`) on an `EGP`-enabled account** | `['card']` *(Meeza + Visa/MC)* | `['card']` | `EGP` |

### Hard Invariants
1. **NEVER put `GH`, `KE`, or `ZA` into `NGN` default currency** in `/api/geo` — only `NG` should default to `NGN`. Non-NG visitors should display `USD` pricing (with the transparent NGN-conversion note if `usdDirectSupported === false`).
2. **NEVER include `bank_transfer` or `ussd` in international attempts** — foreign buyers cannot send a Nigerian NUBAN transfer.
3. **Always implement a progressive fallback ladder on `POST /transaction/initialize`:**
   - **Currency error detection** (MUST accept HTTP `403`, NOT just `400`!):
     - Reject only `status >= 500 || status === 401`.
     - Match `body.code === 'unsupported_currency' || body.code === 'invalid_currency'` OR message containing `'currency not supported'`, `'unsupported currency'`, `'invalid currency'`.
     - When caught, mark that currency as skipped and jump immediately to the next currency (e.g., `USD` → `NGN` international card/wallet channels).
   - **Channel error detection** (accept `status < 500 && status !== 401`):
     - Match `body.code === 'invalid_channel' || body.code === 'no_active_channels'` OR message containing `'no active channel'`, `'invalid channel'`, `'channel'` + (`'unavailable' | 'disabled' | 'not enabled' | 'not supported'`).
     - Degrade progressively: `['card', 'apple_pay', 'google_pay']` → `['card', 'apple_pay']` → `['card']`; or for NG: `['bank_transfer']` → `['bank_transfer', 'card', 'ussd', 'bank']` → omit `channels` (dashboard default).
   - **Duplicate reference safeguard:** If Paystack complains about a duplicate reference, generate a fresh unique reference and retry once.
   - **Only insert the `payments` DB row AFTER `/transaction/initialize` succeeds**, storing the **actual** `effectiveCurrency` and `effectiveAmountMinor` that Paystack accepted so subsequent verification always matches!

---

## 3. API Keys (`rk_live_` vs `sk_live_` vs `whsec_`) & Bulletproof Webhooks

### The 3 Different Paystack Secrets (Do NOT Confuse Them!)

| Secret Prefix | Name | Where Used | Signs Webhooks? |
| :--- | :--- | :--- | :--- |
| **`rk_live_...` / `rk_test_...`** | **Restricted API Key** *(Recommended for backend)* | Outbound API calls (`Authorization: Bearer rk_live_...`): `/transaction/initialize`, `/transaction/verify/:ref`, `/integration/webhooks/endpoints` | **NO! NEVER!** |
| **`sk_live_...` / `sk_test_...`** | **Standard Secret Key** *(Full account access)* | Outbound API calls + Legacy `X-Paystack-Signature` header | Legacy `x-paystack-signature` only |
| **`whsec_...`** | **Webhook Signing Secret** *(Paystack Dashboard → Developers → API Configuration)* | Inbound modern `Paystack-Signature` header verification | **YES (modern standard)** |

### CRITICAL BUG IF YOU USE `rk_live_` NAIVELY
If your server sets `PAYSTACK_SECRET_KEY = rk_live_...` and your webhook route checks `hmacSha512(PAYSTACK_SECRET_KEY, rawBody) === req.header('x-paystack-signature')`, **100% of real Paystack webhooks will fail with `401 Invalid signature`**, because Paystack **never** signs webhooks with a restricted key!

### The 3-Tier Webhook Verification Pattern (Use This in Every Project)

Configure CORS to allow BOTH `'Paystack-Signature'` and `'X-Paystack-Signature'`, then implement `verifyPaystackSignatureHeader`:

1. **Tier 1 — Modern `Paystack-Signature` + `PAYSTACK_WEBHOOK_SECRET` (`whsec_...`):**
   - Header format:
     ```http
     Paystack-Signature: t=1760270400,v1=whk_3f9a1c2e:<128-char-lowercase-hmac-sha512-hex>
     ```
   - May include multiple `v1=` segments during key rotation — split by `,`, extract `t=` (Unix seconds) and all `v1=` hex strings (strip optional `whk_...:` prefix before `:`).
   - Verify replay window: `Math.abs(nowSeconds - t) <= 300` (5 minutes).
   - Compute `HMAC-SHA512(PAYSTACK_WEBHOOK_SECRET, "${t}.${rawBody}")` on the **exact raw request text** (never re-serialized JSON!).
   - Constant-time compare (`timingSafeEqual`) against each `v1` candidate.
2. **Tier 2 — Legacy `x-paystack-signature` + standard `sk_` key:**
   - Only when `secretKey` does **NOT** start with `rk_` (or using `webhookSecret`).
   - Compute `HMAC-SHA512(key, rawBody)` and constant-time compare against `x-paystack-signature`.
3. **Tier 3 — Restricted Key (`rk_`) Server-to-Server Verify Fallback (when `PAYSTACK_WEBHOOK_SECRET` is not set yet):**
   - Require at least one Paystack signature header (`Paystack-Signature` or `X-Paystack-Signature`) to be present (reject missing headers with `401`).
   - **NEVER trust the incoming webhook JSON payload directly.**
   - Look up `reference` in your `payments` table; if found, immediately call:
     ```
     GET https://api.paystack.co/transaction/verify/{encodeURIComponent(reference)}
     Authorization: Bearer {PAYSTACK_SECRET_KEY}
     ```
   - Grant value **ONLY** if Paystack's live API responds with:
     - `verifyData.status === true`
     - `verifyData.data.status === 'success'`
     - `typeof verifyData.data.amount === 'number' && verifyData.data.amount >= payment.amount` *(minor units!)*
     - `verifyData.data.currency.toUpperCase() === payment.currency.toUpperCase()`

### Mandatory Fulfillment Guardrails (Both `/verify` AND `/webhooks/paystack`)
- **Always validate `amount >= expectedMinor` AND `currency === expectedCurrency`** on BOTH `/verify` and `/webhooks/paystack`! (Never trust `event === 'charge.success'` without checking amount & currency.)
- **Always grant idempotently with an atomic conditional update** so concurrent webhook + frontend `/verify` calls can NEVER double-grant credits:
  ```sql
  UPDATE payments
  SET status = 'paid', user_id = ?, credits_granted = ?, raw_payload = ?
  WHERE reference = ? AND status != 'paid'
  ```
  If `changes === 0`, return the already-granted result without adding credits again.

---

## 4. Programmatic Webhook Setup (Paystack Webhook Endpoints API)

If your `rk_live_` key has **Webhooks** permissions (or using `sk_live_`), you can configure and test webhooks completely from the terminal without clicking through 12 event categories in the dashboard!

### Which Events to Subscribe To
For one-time checkout apps (no subscriptions, no DVA, no outbound transfers), subscribe **strictly** to:
```json
["charge.success"]
```
Leave all other categories (`subscriptions`, `invoices`, `transfers`, `refund`, `dispute`, `assigndedicatedaccount`, `directDebit*`, `preauthorization`, `paymentrequests`, `cardVerification`, `customeridentification`) unchecked to avoid noisy traffic.

### API Endpoints & Commands (PowerShell)

```powershell
# Load key into env first (never commit or paste into scripts):
# $env:PAYSTACK_SECRET_KEY = "rk_live_..."
$h = @{ Authorization = "Bearer $env:PAYSTACK_SECRET_KEY"; 'Content-Type' = 'application/json' }

# 1. List existing webhook endpoints
Invoke-RestMethod -Method Get 'https://api.paystack.co/integration/webhooks/endpoints' -Headers $h | ConvertTo-Json -Depth 5

# 2. Create a new live webhook endpoint
$body = @{
  name   = 'MyApp Production'
  url    = 'https://yourdomain.com/api/payments/webhooks/paystack'
  events = @('charge.success')
} | ConvertTo-Json
$created = Invoke-RestMethod -Method Post 'https://api.paystack.co/integration/webhooks/endpoints' -Headers $h -Body $body
$code = $created.data.webhook_url_code   # e.g. WHK_4572210a

# 3. Send a live test ping (expects HTTP 200 from your endpoint)
Invoke-RestMethod -Method Post "https://api.paystack.co/integration/webhooks/endpoints/$code/ping" -Headers $h | ConvertTo-Json -Depth 5

# 4. Update webhook URL later (e.g. staging subdomain -> final .com domain)
$updateBody = @{
  name   = 'MyApp Production'
  url    = 'https://newdomain.com/api/payments/webhooks/paystack'
  events = @('charge.success')
} | ConvertTo-Json
Invoke-RestMethod -Method Put "https://api.paystack.co/integration/webhooks/endpoints/$code" -Headers $h -Body $updateBody | ConvertTo-Json -Depth 5
```

> **Note:** Your webhook handler should return `200 { "received": true }` for `event: "ping"` (any valid signed non-`charge.success` event) so Paystack's ping verification passes cleanly.

---

## 5. Frontend: Paystack InlineJS V2 (`resumeTransaction`) + Redirect Fallback

**Stop using deprecated `https://js.paystack.co/v1/inline.js` and `PaystackPop.setup({ key, amount, ... })`!**

### Why InlineJS V2 (`https://js.paystack.co/v2/inline.js`) Is Strictly Superior
1. **No `PAYSTACK_PUBLIC_KEY` needed on the frontend** — your backend calls `POST /transaction/initialize` (using `rk_live_` / `sk_live_`) and returns `{ accessCode, checkoutUrl, reference }`.
2. **Server-enforced `channels`, `amount`, `currency`, `callback_url`, and `metadata`** — cannot be tampered with in DevTools.
3. **Built-in resilience:** If an ad-blocker, strict in-app webview, or slow 3G network prevents `v2/inline.js` from loading, seamlessly redirect to `checkoutUrl` (`data.authorization_url`) which carries the exact same `access_code` and `channels`!

### Frontend Implementation Checklist
1. **Load V2 in `index.html`:**
   ```html
   <script src="https://js.paystack.co/v2/inline.js" async></script>
   ```
2. **Unified `launchPaystackCheckout()` helper (`src/lib/paystack.ts`):**
   - Dynamically wait up to ~4.5s for `window.PaystackPop` (injecting the `<script>` tag if missing).
   - Mark `document.documentElement.setAttribute('data-checkout-open', 'true')` before opening (so Android hardware Back closes the overlay instead of navigating away from the checkout page).
   - Call:
     ```ts
     const popup = new window.PaystackPop();
     popup.resumeTransaction(accessCode, {
       onSuccess: (resp) => {
         document.documentElement.removeAttribute('data-checkout-open');
         void verifyPayment(resp.reference || resp.trxref || reference);
       },
       onCancel: fireCancelOnce,
       onClose: fireCancelOnce,
       onError: () => {
         if (checkoutUrl) window.location.href = checkoutUrl;
       },
     });
     ```
   - Guard `onCancel`/`onClose` with a boolean so closing the modal never fires twice.
   - If `window.PaystackPop` isn't available or throws, fall back to `window.location.href = checkoutUrl`.
3. **Mobile Bank-App Switching & Tab-Kill Recovery (Critical for Nigeria Bank Transfer!):**
   - Nigerian buyers copy the temporary account number, switch to **OPay / Kuda / GTBank / PalmPay**, send the transfer, and switch back — Android/iOS frequently kills the browser tab in the background!
   - **Before opening Paystack**, save `{ pendingRef, email, plan }` to `localStorage`.
   - Always pass `callback_url: "${origin}/?payment_ref=${ref}&plan=${plan}"` to Paystack `/transaction/initialize`. Paystack appends `&trxref=${ref}&reference=${ref}` on hosted redirect return.
   - On app boot, parse `payment_ref || reference || trxref` (and strip all 3 from the URL via `history.replaceState`), OR recover from `localStorage.pendingPayment`, and auto-run `POST /api/payments/verify` with 2–3 retries (1.5s apart) to catch settling bank transfers.
   - Keep an `"I already paid · Check again"` button visible whenever `pendingRef` exists and the user dismissed the popup.

---

## 6. Clean Gateway Switching (Retiring an Old Gateway Safely)

When migrating from another gateway (e.g. KoraPay) to Paystack:
- Add `PAYMENT_PROVIDER = "paystack"` (default `'paystack'`) in `wrangler.jsonc`.
- Compute `activeGateway` strictly from `PAYMENT_PROVIDER` + its matching secret key (`PAYSTACK_SECRET_KEY`), **never** letting an inactive gateway's leftover secret key (`KORAPAY_SECRET_KEY`) force `paymentMode = "live"` or hijack new checkouts!
- Keep the old gateway's `/webhooks/<old>` and `payment.provider === '<old>'` branch in `/verify` alive so any in-flight historical references still verify cleanly.
- Reject `sandbox` verification with `403` whenever `activeGateway !== 'sandbox'`.

---

## 7. Pre-Launch Checklist for Any New Paystack App

- [ ] **Paystack Dashboard → Settings → Preferences:**
  - [ ] **Pay with Transfer** enabled (Nigeria direct bank transfer)
  - [ ] **Cards** enabled
  - [ ] **Apple Pay** and **Google Pay** enabled
  - [ ] **Accept international payments** checked ON
- [ ] **Secrets uploaded (never committed):**
  - [ ] `npx wrangler secret put PAYSTACK_SECRET_KEY` (`rk_live_...` with `Transactions` + optional `Webhooks` scope)
  - [ ] *(Optional)* `npx wrangler secret put PAYSTACK_WEBHOOK_SECRET` (`whsec_...` from Developers → API Configuration)
- [ ] **Environment vars (`wrangler.jsonc`):**
  - [ ] `"PAYMENT_MODE": "live"`
  - [ ] `"PAYMENT_PROVIDER": "paystack"`
  - [ ] `"PAYSTACK_ACCOUNT_COUNTRY": "NG"`
  - [ ] `"PAYSTACK_SUPPORTED_CURRENCIES": "NGN"` *(change to `"NGN,USD"` only after USD domiciliary account is approved)*
- [ ] **Live Webhook registered & pinged:**
  - [ ] `POST /integration/webhooks/endpoints` with `events: ["charge.success"]`
  - [ ] `POST /integration/webhooks/endpoints/:code/ping` returns `{"ok": true}`
- [ ] **Unit & Live Verification:**
  - [ ] Test `NG` + `NGN` → `channels: ['bank_transfer']`
  - [ ] Test `NG` on VPN (`US` IP + `NGN`) → `channels: ['bank_transfer']`
  - [ ] Test `NG` + `channelMode: 'all'` → `['card', 'bank_transfer', 'ussd', 'bank']`
  - [ ] Test non-NG (`US`, `GB`, `GH`, `KE`, `ZA`) → `['card', 'apple_pay', 'google_pay']`, NEVER `bank_transfer`
  - [ ] Test `403 unsupported_currency` fallback + `400 Invalid channel` fallback
  - [ ] Test modern `Paystack-Signature` v1 (`t=...,v1=...`, ±300s replay), legacy `x-paystack-signature`, and `rk_live_` server-to-server verify fallback
  - [ ] Test amount underpayment & currency mismatch rejection on BOTH webhook and `/verify`
  - [ ] Verify `/api/health` and `/api/geo` live after `wrangler deploy`

---

### Reference Implementation Files in This Repo
- Country-native channel & gateway resolver: [worker/lib/paystackChannels.ts](file:///c:/Users/Vicistar/Documents/Projects/visatrial/worker/lib/paystackChannels.ts)
- Server init, fallback ladder, 3-tier webhook & verify: [worker/routes/payments.ts](file:///c:/Users/Vicistar/Documents/Projects/visatrial/worker/routes/payments.ts)
- Geo currency/method profile endpoint: [worker/routes/geo.ts](file:///c:/Users/Vicistar/Documents/Projects/visatrial/worker/routes/geo.ts)
- Frontend InlineJS V2 launcher + redirect fallback: [src/lib/paystack.ts](file:///c:/Users/Vicistar/Documents/Projects/visatrial/src/lib/paystack.ts)
- Full automated payment test suite: [tests/payments.test.ts](file:///c:/Users/Vicistar/Documents/Projects/visatrial/tests/payments.test.ts)
