# VisaTrial — Complete Mobile Screenshot Gallery (390×844 @2x)

Generated via headless Chromium script (`scripts/capture-mobile-screenshots.py`) against the production `dist/client` build — **27 screens & states** captured with mocked `/api/*` responses so production D1 remains untouched.

## Quick Index

| # | Screen | Section |
|---:|---|---|
| 1 | [Landing Page](#1-01-landing) | Entry & Intake |
| 2 | [Intake 1/6 — Visa Type](#2-02-intake-1-visa-type) | Entry & Intake |
| 3 | [Intake 2/6 — Prior Refusal](#3-03-intake-2-refusal) | Entry & Intake |
| 4 | [Intake 2/6 — Scrutiny Mode Flash](#4-04-intake-2-refusal-flash) | Entry & Intake |
| 5 | [Intake 3/6 — Sponsor](#5-05-intake-3-sponsor) | Entry & Intake |
| 6 | [Intake 4/6 — Home Ties](#6-06-intake-4-home-ties) | Entry & Intake |
| 7 | [Intake 5/6 — Appointment Date](#7-07-intake-5-appointment) | Entry & Intake |
| 8 | [Intake 6/6 — Stakes](#8-08-intake-6-stakes) | Entry & Intake |
| 9 | [Dread Screen — Scanning](#9-09-dread-scanning) | Pre-Interview |
| 10 | [Dread Screen — Ready at Booth 4](#10-10-dread-ready) | Pre-Interview |
| 11 | [Window #4 — Free Q1 (Voice Mode)](#11-11-window-free-q1-voice) | Window #4 Free Stage |
| 12 | [Window #4 — Free Q1 (Silent + Hesitation Warning)](#12-12-window-free-q1-silent-hesitation) | Window #4 Free Stage |
| 13 | [Window #4 — Free Q2 (Prior Refusal Attack)](#13-13-window-free-q2-prior-refusal) | Window #4 Free Stage |
| 14 | [Window #4 — Free Q3 (F-1 Return Trap)](#14-14-window-free-q3-return-trap) | Window #4 Free Stage |
| 15 | [Freeze Paywall Modal ($4.99 USD)](#15-15-freeze-paywall-usd) | Conversion & Paywall |
| 16 | [Freeze Paywall Modal (₦4,900 NGN)](#16-16-freeze-paywall-ngn) | Conversion & Paywall |
| 17 | [Freeze Paywall Modal — Save Risk File Exit](#17-17-freeze-paywall-lead-exit) | Conversion & Paywall |
| 18 | [TikTok In-App Browser Gate](#18-18-in-app-browser-gate) | Pre-Interview |
| 19 | [Window #4 — Paid Live Q4 Resume](#19-19-window-paid-q4) | Paid Interview & Debrief |
| 20 | [Corrections Report — Refused 214(b) (46/100)](#20-20-corrections-report-refused) | Paid Interview & Debrief |
| 21 | [9:16 Verdict Slip Modal (Refused)](#21-21-slip-card-modal-refused) | Paid Interview & Debrief |
| 22 | [Reality Check — "Honestly? No." (< 75)](#22-22-reality-check-no) | Paid Interview & Debrief |
| 23 | [Corrections Report — Approved (91/100)](#23-23-corrections-report-approved) | Paid Interview & Debrief |
| 24 | [Reality Check — "Not yet." (>= 75)](#24-24-reality-check-not-yet) | Paid Interview & Debrief |
| 25 | [Dashboard — Signed-Out Lookup](#25-25-dashboard-signed-out) | Dashboard & Referrals |
| 26 | [Dashboard — Populated (Full View)](#26-26-dashboard-populated) | Dashboard & Referrals |
| 27 | [9:16 Verdict Slip Modal (Approved)](#27-27-slip-card-modal-approved) | Dashboard & Referrals |

## Entry & Intake

<a id="1-01-landing"></a>
### 1. Landing Page

Cold consular terminal hero, live 2026 refusal rate ticker, Window #4 preview card, and primary CTA.

![Landing Page](./docs/mobile_screenshots/01_landing.png)

<a id="2-02-intake-1-visa-type"></a>
### 2. Intake 1/6 — Visa Type

F-1 Student, B1/B2 Visitor/Business, J-1 Exchange (no H-1B in v1).

![Intake 1/6 — Visa Type](./docs/mobile_screenshots/02_intake_1_visa_type.png)

<a id="3-03-intake-2-refusal"></a>
### 3. Intake 2/6 — Prior Refusal

Asks prior refusal status before sponsor selection.

![Intake 2/6 — Prior Refusal](./docs/mobile_screenshots/03_intake_2_refusal.png)

<a id="4-04-intake-2-refusal-flash"></a>
### 4. Intake 2/6 — Scrutiny Mode Flash

Red RE-APPLICATION SCRUTINY MODE ACTIVATED flash after tapping Yes.

![Intake 2/6 — Scrutiny Mode Flash](./docs/mobile_screenshots/04_intake_2_refusal_flash.png)

<a id="5-05-intake-3-sponsor"></a>
### 5. Intake 3/6 — Sponsor

Myself, Parents, Relative / Friend, Scholarship / Company.

![Intake 3/6 — Sponsor](./docs/mobile_screenshots/05_intake_3_sponsor.png)

<a id="6-06-intake-4-home-ties"></a>
### 6. Intake 4/6 — Home Ties

Three chip groups selected: marital status, work status, and travel history.

![Intake 4/6 — Home Ties](./docs/mobile_screenshots/06_intake_4_home_ties.png)

<a id="7-07-intake-5-appointment"></a>
### 7. Intake 5/6 — Appointment Date

Real urgency deadline selector mirrored at paywall.

![Intake 5/6 — Appointment Date](./docs/mobile_screenshots/07_intake_5_appointment.png)

<a id="8-08-intake-6-stakes"></a>
### 8. Intake 6/6 — Stakes

Money already spent ($535+) and biggest fear mirrored in the freeze modal.

![Intake 6/6 — Stakes](./docs/mobile_screenshots/08_intake_6_stakes.png)

## Pre-Interview

<a id="9-09-dread-scanning"></a>
### 9. Dread Screen — Scanning

Animated 3-second consular file compilation with progressive red scan sweep and 214(b) flags.

![Dread Screen — Scanning](./docs/mobile_screenshots/09_dread_scanning.png)

<a id="10-10-dread-ready"></a>
### 10. Dread Screen — Ready at Booth 4

All 3 flags revealed, mandatory audio-unlock CTA, and Silent Typing Mode link.

![Dread Screen — Ready at Booth 4](./docs/mobile_screenshots/10_dread_ready.png)

<a id="11-18-in-app-browser-gate"></a>
### 11. TikTok In-App Browser Gate

Detects TikTok/Instagram/Facebook webview after intake and offers link copy (?p= dossier preserved) or Silent Typing Mode.

![TikTok In-App Browser Gate](./docs/mobile_screenshots/18_in_app_browser_gate.png)

## Window #4 Free Stage

<a id="12-11-window-free-q1-voice"></a>
### 12. Window #4 — Free Q1 (Voice Mode)

Frosted booth UI, live intercom visualizer, subtitle caption, push-to-talk mic, and silent mode toggle.

![Window #4 — Free Q1 (Voice Mode)](./docs/mobile_screenshots/11_window_free_q1_voice.png)

<a id="13-12-window-free-q1-silent-hesitation"></a>
### 13. Window #4 — Free Q1 (Silent + Hesitation Warning)

25s red draining bar and OFFICER WAITING... HESITATION DETECTED flash after 4s idle.

![Window #4 — Free Q1 (Silent + Hesitation Warning)](./docs/mobile_screenshots/12_window_free_q1_silent_hesitation.png)

<a id="14-13-window-free-q2-prior-refusal"></a>
### 14. Window #4 — Free Q2 (Prior Refusal Attack)

Top-down priority tree triggers q2_refusal clip attacking the prior 214(b) refusal.

![Window #4 — Free Q2 (Prior Refusal Attack)](./docs/mobile_screenshots/13_window_free_q2_prior_refusal.png)

<a id="15-14-window-free-q3-return-trap"></a>
### 15. Window #4 — Free Q3 (F-1 Return Trap)

Triggers q3_f1_return clip probing why applicant will return home after graduation.

![Window #4 — Free Q3 (F-1 Return Trap)](./docs/mobile_screenshots/14_window_free_q3_return_trap.png)

## Conversion & Paywall

<a id="16-15-freeze-paywall-usd"></a>
### 16. Freeze Paywall Modal ($4.99 USD)

Frosted overlay directly over dimmed Window #4. Shows Q2 metric, Q3 trigger attribution, unblurred flag, and single $4.99 CTA (no bundle table).

![Freeze Paywall Modal ($4.99 USD)](./docs/mobile_screenshots/15_freeze_paywall_usd.png)

<a id="17-16-freeze-paywall-ngn"></a>
### 17. Freeze Paywall Modal (₦4,900 NGN)

Localized Naira checkout mode with single ₦4,900 CTA.

![Freeze Paywall Modal (₦4,900 NGN)](./docs/mobile_screenshots/16_freeze_paywall_ngn.png)

<a id="18-17-freeze-paywall-lead-exit"></a>
### 18. Freeze Paywall Modal — Save Risk File Exit

Quiet bottom exit flow expanded for hesitant users to save their risk file via email.

![Freeze Paywall Modal — Save Risk File Exit](./docs/mobile_screenshots/17_freeze_paywall_lead_exit.png)

## Paid Interview & Debrief

<a id="19-19-window-paid-q4"></a>
### 19. Window #4 — Paid Live Q4 Resume

Live AI Officer quotes the applicant's exact Q3 sponsor details after instant checkout unlock.

![Window #4 — Paid Live Q4 Resume](./docs/mobile_screenshots/19_window_paid_q4.png)

<a id="20-20-corrections-report-refused"></a>
### 20. Corrections Report — Refused 214(b) (46/100)

Cold confidential debrief with stamp, readiness score, fatal moment, and 3 turn-by-turn correction cards.

![Corrections Report — Refused 214(b) (46/100)](./docs/mobile_screenshots/20_corrections_report_refused.png)

<a id="21-21-slip-card-modal-refused"></a>
### 21. 9:16 Verdict Slip Modal (Refused)

1080x1920 shareable TikTok/IG Story/WhatsApp Status PNG generated client-side.

![9:16 Verdict Slip Modal (Refused)](./docs/mobile_screenshots/21_slip_card_modal_refused.png)

<a id="22-22-reality-check-no"></a>
### 22. Reality Check — "Honestly? No." (< 75)

Stark dark screen after first trial when score < 75. Single $14.99 full-training CTA.

![Reality Check — "Honestly? No." (< 75)](./docs/mobile_screenshots/22_reality_check_no.png)

<a id="23-23-corrections-report-approved"></a>
### 23. Corrections Report — Approved (91/100)

Green APPROVED — READY stamp shown when user legitimately scores high.

![Corrections Report — Approved (91/100)](./docs/mobile_screenshots/23_corrections_report_approved.png)

<a id="24-24-reality-check-not-yet"></a>
### 24. Reality Check — "Not yet." (>= 75)

Honest high-scorer branch warning about hostile/impatient officers before risking the fee.

![Reality Check — "Not yet." (>= 75)](./docs/mobile_screenshots/24_reality_check_not_yet.png)

## Dashboard & Referrals

<a id="25-25-dashboard-signed-out"></a>
### 25. Dashboard — Signed-Out Lookup

Returning-user email lookup screen before loading saved trials.

![Dashboard — Signed-Out Lookup](./docs/mobile_screenshots/25_dashboard_signed_out.png)

<a id="26-26-dashboard-populated"></a>
### 26. Dashboard — Populated (Full View)

Credits counter, officer/input mode launcher, past trials (expanded), printable DS-160 cheat sheet, and unclipped 25% referral card.

![Dashboard — Populated (Full View)](./docs/mobile_screenshots/26_dashboard_populated.png)

<a id="27-27-slip-card-modal-approved"></a>
### 27. 9:16 Verdict Slip Modal (Approved)

Green APPROVED — READY 1080x1920 vertical share card generated client-side.

![9:16 Verdict Slip Modal (Approved)](./docs/mobile_screenshots/27_slip_card_modal_approved.png)
