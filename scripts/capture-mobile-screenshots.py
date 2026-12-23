#!/usr/bin/env python3
"""Capture mobile (390x844 @2x) screenshots of every implemented VisaTrial screen.

Serves the built static bundle in dist/client locally, mocks /api/* endpoints so
production D1 is never polluted, drives every screen/state/modal with Playwright,
saves PNGs into the target directory, and emits a Markdown gallery file.
"""

from __future__ import annotations

import functools
import http.server
import json
import mimetypes
import os
import socketserver
import sys
import threading
import time
from pathlib import Path
from typing import Any

from playwright.sync_api import Page, Route, sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = REPO_ROOT / "dist" / "client"

OUT_DIR = Path(os.environ.get("SCREENSHOT_DIR", str(REPO_ROOT / "docs" / "mobile_screenshots")))
MD_PATH = Path(os.environ.get("SCREENSHOT_MD", str(REPO_ROOT / "MOBILE_SCREENSHOTS.md")))

SAMPLE_INTAKE = {
    "visaType": "f1",
    "priorRefusal": True,
    "sponsor": "relative",
    "maritalStatus": "single_under_30",
    "workStatus": "unemployed_student",
    "travelHistory": "never",
    "appointmentWindow": "this_month",
    "moneyStakes": "535",
    "biggestWorry": "sponsor",
    "country": "NG",
}

GEO_PAYLOAD = {
    "country": "NG",
    "defaultCurrency": "USD",
    "pricing": {
        "step1": {"usd": 4.99, "ngn": 4900},
        "step2": {"usd": 14.99, "ngn": 14900},
    },
    "paymentMode": "sandbox",
    "paystackPublicKey": None,
}

REFUSED_VERDICT = {
    "verdict_status": "REFUSED_214B",
    "readiness_score": 46,
    "fatal_moment_turn": 5,
    "fatal_moment_summary": (
        "You hesitated on who actually funds your tuition and failed to tie your "
        "return to a concrete job or obligation in Lagos after graduation."
    ),
    "corrections": [
        {
            "turn_number": 3,
            "question": "Be straight with me. Why pay all this money for a degree you can get at home—and what stops you from just staying after graduation?",
            "what_you_said": "My parents live in Lagos and I plan to return to work in tech after graduating.",
            "what_officer_heard": "Vague intent to leave without a concrete employer, contract, or measurable return anchor.",
            "what_gets_approved": "My father runs an industrial automation firm in Ikeja with 18 staff. I am returning to lead their predictive-maintenance rollout after completing the 2-year degree.",
        },
        {
            "turn_number": 4,
            "question": "You said your uncle is sponsoring you. How much does he earn a year, and why is he paying instead of your parents?",
            "what_you_said": "He works in Houston and makes good money, so he agreed to handle everything for me.",
            "what_officer_heard": "A US-based uncle offering open-ended support increases 214(b) immigrant-intent risk.",
            "what_gets_approved": "My uncle is a licensed pharmacist earning $142,000 annually with $95,000 liquid in savings; he is funding only tuition for year one while my parents cover living expenses from our Lagos property income.",
        },
        {
            "turn_number": 5,
            "question": "How will you prove you are returning once your uncle stops paying?",
            "what_you_said": "I will definitely come back because Nigeria is my home and I love my family.",
            "what_officer_heard": "Generic emotional tie. Consular officers dismiss statements with no financial or legal obligation attached.",
            "what_gets_approved": "I hold a written return-employment offer from Interswitch Lagos contingent on completing this Data Science MS, and I co-own our family commercial lease in Yaba.",
        },
    ],
    "cheat_sheet_points": [
        "State your sponsor's exact occupation, annual income, and liquid savings in one sentence.",
        "Never answer 'why will you return' with family love alone — name a specific employer, property, or dated commitment.",
        "Keep every response under 20 seconds and stop speaking the moment your point lands.",
        "Address your prior 214(b) refusal directly by naming what materially changed since last time.",
    ],
}

APPROVED_VERDICT = {
    "verdict_status": "APPROVED_READY",
    "readiness_score": 91,
    "fatal_moment_turn": 6,
    "fatal_moment_summary": (
        "Minor follow-up pressure on exact travel dates, otherwise calm, concise, "
        "and backed by verifiable funding and home-tie commitments."
    ),
    "corrections": [
        {
            "turn_number": 6,
            "question": "What happens the exact day your program ends?",
            "what_you_said": "I return to Lagos to resume my senior analyst role with the firm holding my position.",
            "what_officer_heard": "Clear departure timeline tied to an established career anchor.",
            "what_gets_approved": "My approved study-leave letter requires me to report back to the Lagos office on June 15, 2028 to lead the analytics team.",
        }
    ],
    "cheat_sheet_points": [
        "Maintain the same 12–15 second pacing under hostile interruptions.",
        "Keep original leave letter and bank statement ready without volunteering unasked.",
    ],
}

DASHBOARD_PAYLOAD = {
    "user": {
        "id": "usr_preview_01",
        "email": "ada.okafor@example.com",
        "credits_remaining": 8,
        "tier": "full_training",
        "referral_code": "ADA214BX",
        "created_at": "2026-12-23T09:00:00Z",
    },
    "referralStats": {
        "count": 3,
        "totalCommission": 11.22,
        "currency": "USD",
    },
    "sessions": [
        {
            "id": "sess_prev_02",
            "officer_mode": "hostile_trap",
            "input_mode": "voice",
            "stage": "full_training",
            "status": "completed",
            "current_turn": 6,
            "readiness_score": 91,
            "risk_flag": "PRIOR_REFUSAL",
            "verdict": APPROVED_VERDICT,
            "turns": [],
            "intake": SAMPLE_INTAKE,
            "created_at": "2026-12-23T12:10:00Z",
            "updated_at": "2026-12-23T12:18:00Z",
        },
        {
            "id": "sess_prev_01",
            "officer_mode": "standard",
            "input_mode": "silent",
            "stage": "paid_q4_q6",
            "status": "completed",
            "current_turn": 6,
            "readiness_score": 46,
            "risk_flag": "PRIOR_REFUSAL",
            "verdict": REFUSED_VERDICT,
            "turns": [],
            "intake": SAMPLE_INTAKE,
            "created_at": "2026-12-23T10:00:00Z",
            "updated_at": "2026-12-23T10:09:00Z",
        },
    ],
}


class SpaHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self) -> None:
        req_path = self.path.split("?", 1)[0]
        candidate = (DIST_DIR / req_path.lstrip("/")).resolve()
        if req_path != "/" and str(candidate).startswith(str(DIST_DIR)) and candidate.is_file():
            return super().do_GET()
        # SPA fallback to index.html
        self.path = "/index.html"
        return super().do_GET()

    def log_message(self, format: str, *args: Any) -> None:
        pass


def start_server() -> tuple[socketserver.TCPServer, int]:
    handler = functools.partial(SpaHandler, directory=str(DIST_DIR))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def make_api_mock(verdict_ref: dict[str, Any]):
    def handle_route(route: Route) -> None:
        url = route.request.url
        path = "/" + url.split("://", 1)[1].split("/", 1)[1].split("?", 1)[0]

        def send_json(data: Any, status: int = 200) -> None:
            route.fulfill(
                status=status,
                content_type="application/json",
                body=json.dumps(data),
            )

        if path == "/api/geo":
            return send_json(GEO_PAYLOAD)
        if path == "/api/health":
            return send_json({"ok": True, "hasDeepgram": True, "hasAI": True, "paymentMode": "sandbox"})
        if path == "/api/leads":
            return send_json({"ok": True, "leadId": "lead_preview_01"})
        if path == "/api/payments/init":
            return send_json({
                "reference": "VT_SBX_PREVIEW_01",
                "provider": "sandbox",
                "email": "ada.okafor@example.com",
                "amount": 4.99,
                "amountMinor": 499,
                "currency": "USD",
                "plan": "step1_continue",
                "sessionId": "sess_prev_01",
                "paystackPublicKey": None,
            })
        if path == "/api/payments/verify":
            return send_json({
                "verified": True,
                "reference": "VT_SBX_PREVIEW_01",
                "plan": "step1_continue",
                "sessionId": "sess_prev_01",
                "user": DASHBOARD_PAYLOAD["user"],
            })
        if path == "/api/interview/resume-q4":
            return send_json({
                "sessionId": "sess_prev_01",
                "turn": 4,
                "officerText": "You said your uncle in Houston is sponsoring you. How much does he earn a year, and why is he paying instead of your parents?",
                "officerAudioBase64": None,
                "endInterview": False,
                "internalRiskNote": "Relative sponsor in US triggers 214(b) scrutiny.",
                "q3Transcript": "My parents live in Lagos and I plan to return to work in tech after graduating.",
            })
        if path == "/api/interview/turn":
            return send_json({
                "sessionId": "sess_prev_01",
                "turn": 6,
                "officerText": "",
                "officerAudioBase64": None,
                "endInterview": True,
                "verdict": verdict_ref["active"],
                "transcript": "I will return home after graduating.",
            })
        if path.startswith("/api/interview/"):
            sid = path.split("/")[-1]
            if sid == "sess_prev_02":
                return send_json(DASHBOARD_PAYLOAD["sessions"][0])
            if sid == "sess_active_q4":
                return send_json({
                    "id": "sess_active_q4",
                    "officer_mode": "standard",
                    "input_mode": "silent",
                    "stage": "paid_q4_q6",
                    "status": "active",
                    "current_turn": 4,
                    "readiness_score": None,
                    "risk_flag": "PRIOR_REFUSAL",
                    "verdict": None,
                    "turns": [
                        {
                            "turnNumber": 4,
                            "role": "officer",
                            "text": "You said your uncle in Houston is sponsoring you. How much does he earn a year, and why is he paying instead of your parents?",
                            "timestamp": "2026-12-23T10:05:00Z",
                        }
                    ],
                    "intake": SAMPLE_INTAKE,
                    "created_at": "2026-12-23T10:00:00Z",
                    "updated_at": "2026-12-23T10:05:00Z",
                })
            return send_json({
                "id": "sess_prev_01",
                "officer_mode": "standard",
                "input_mode": "silent",
                "stage": "paid_q4_q6",
                "status": "completed",
                "current_turn": 6,
                "readiness_score": verdict_ref["active"]["readiness_score"],
                "risk_flag": "PRIOR_REFUSAL",
                "verdict": verdict_ref["active"],
                "turns": [],
                "intake": SAMPLE_INTAKE,
                "created_at": "2026-12-23T10:00:00Z",
                "updated_at": "2026-12-23T10:09:00Z",
            })
        if path == "/api/dashboard":
            if "email=" in url and "empty@example.com" in url:
                return send_json({"error": "No account found"}, status=404)
            return send_json(DASHBOARD_PAYLOAD)
        if path == "/api/auth/magic-link":
            return send_json({"ok": True, "token": "tok_preview"})
        return send_json({"error": f"unmocked {path}"}, status=404)

    return handle_route


def wait_anim(page: Page, ms: int = 380) -> None:
    page.wait_for_timeout(ms)


def save_shot(records: list[dict[str, str]], page: Page, filename: str, title: str, section: str, notes: str, full_page: bool = False) -> None:
    wait_anim(page, 350)
    path = OUT_DIR / filename
    page.screenshot(path=str(path), full_page=full_page)
    records.append({
        "filename": filename,
        "path": str(path),
        "title": title,
        "section": section,
        "notes": notes,
    })
    print(f"Saved {filename} ({path.stat().st_size:,} bytes)")


def run() -> None:
    if not DIST_DIR.is_dir():
        print(f"ERROR: {DIST_DIR} does not exist. Run npm run build first.", file=sys.stderr)
        sys.exit(1)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    httpd, port = start_server()
    base_url = f"http://127.0.0.1:{port}"
    print(f"Serving {DIST_DIR} at {base_url}")

    records: list[dict[str, str]] = []
    verdict_ref: dict[str, Any] = {"active": REFUSED_VERDICT}

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-setuid-sandbox", "--autoplay-policy=no-user-gesture-required"],
        )

        def new_mobile_context(user_agent: str | None = None):
            ua = user_agent or (
                "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) "
                "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1"
            )
            ctx = browser.new_context(
                viewport={"width": 390, "height": 844},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
                user_agent=ua,
            )
            # Block external Paystack CSS/JS noise during offline captures
            ctx.route("https://js.paystack.co/**", lambda r: r.abort())
            ctx.route("**/api/**", make_api_mock(verdict_ref))
            return ctx

        # --- MAIN FLOW: Landing -> Intake 1..6 -> Dread -> Window Free -> Freeze Modal ---
        ctx = new_mobile_context()
        page = ctx.new_page()
        page.goto(base_url, wait_until="networkidle")
        save_shot(records, page, "01_landing.png", "Landing Page", "Entry & Intake", "Cold consular terminal hero, live 2026 refusal rate ticker, Window #4 preview card, and primary CTA.", full_page=True)

        # Intake Step 1
        page.get_by_role("button", name="Start free 90s test").click()
        page.get_by_text("Which visa are you interviewing for?").wait_for()
        save_shot(records, page, "02_intake_1_visa_type.png", "Intake 1/6 — Visa Type", "Entry & Intake", "F-1 Student, B1/B2 Visitor/Business, J-1 Exchange (no H-1B in v1).")

        # Intake Step 2 (default)
        page.get_by_role("button", name="F-1 Student").click()
        page.get_by_text("Have you been refused before?").wait_for()
        save_shot(records, page, "03_intake_2_refusal.png", "Intake 2/6 — Prior Refusal", "Entry & Intake", "Asks prior refusal status before sponsor selection.")

        # Intake Step 2 (Yes flash)
        page.get_by_role("button", name="Yes PRIOR 214(b)").click()
        page.get_by_text("RE-APPLICATION SCRUTINY MODE ACTIVATED").wait_for()
        save_shot(records, page, "04_intake_2_refusal_flash.png", "Intake 2/6 — Scrutiny Mode Flash", "Entry & Intake", "Red RE-APPLICATION SCRUTINY MODE ACTIVATED flash after tapping Yes.")

        # Intake Step 3 (Sponsor)
        page.get_by_text("Who is paying for this trip or study?").wait_for(timeout=4000)
        save_shot(records, page, "05_intake_3_sponsor.png", "Intake 3/6 — Sponsor", "Entry & Intake", "Myself, Parents, Relative / Friend, Scholarship / Company.")

        # Intake Step 4 (Home Ties)
        page.get_by_role("button", name="Relative / Friend").click()
        page.get_by_text("Your home ties").wait_for()
        page.get_by_role("button", name="Single (Under 30)").click()
        page.get_by_role("button", name="Student / Unemployed").click()
        page.get_by_role("button", name="Never traveled abroad").click()
        save_shot(records, page, "06_intake_4_home_ties.png", "Intake 4/6 — Home Ties", "Entry & Intake", "Three chip groups selected: marital status, work status, and travel history.", full_page=True)

        # Intake Step 5 (Appointment Date)
        page.get_by_role("button", name="Continue").click()
        page.get_by_text("When is your embassy appointment?").wait_for()
        save_shot(records, page, "07_intake_5_appointment.png", "Intake 5/6 — Appointment Date", "Entry & Intake", "Real urgency deadline selector mirrored at paywall.")

        # Intake Step 6 (Stakes)
        page.get_by_role("button", name="This month").click()
        page.get_by_text("What is on the line?").wait_for()
        page.get_by_role("button", name="$535+").click()
        page.get_by_role("button", name="Explaining my sponsor").click()
        save_shot(records, page, "08_intake_6_stakes.png", "Intake 6/6 — Stakes", "Entry & Intake", "Money already spent ($535+) and biggest fear mirrored in the freeze modal.", full_page=True)

        # Dread Screen (scanning state)
        page.get_by_role("button", name="Compile my consular file").click()
        page.get_by_text("Scanning DS-160 profile...").wait_for()
        page.wait_for_timeout(1550)
        save_shot(records, page, "09_dread_scanning.png", "Dread Screen — Scanning", "Pre-Interview", "Animated 3-second consular file compilation with progressive red scan sweep and 214(b) flags.")

        # Dread Screen (ready state)
        page.get_by_text("File loaded. Officer is waiting.").wait_for(timeout=4000)
        save_shot(records, page, "10_dread_ready.png", "Dread Screen — Ready at Booth 4", "Pre-Interview", "All 3 flags revealed, mandatory audio-unlock CTA, and Silent Typing Mode link.")

        # Enter Window #4 Free — Voice Mode UI
        page.get_by_role("button", name="Step up to Window #4 (Enable Audio)").click()
        page.get_by_text("WINDOW 4").wait_for()
        save_shot(records, page, "11_window_free_q1_voice.png", "Window #4 — Free Q1 (Voice Mode)", "Window #4 Free Stage", "Frosted booth UI, live intercom visualizer, subtitle caption, push-to-talk mic, and silent mode toggle.")

        # Switch to Silent Typing Mode on Q1
        page.get_by_role("button", name="Switch to Silent Typing Mode").click()
        page.locator("textarea").wait_for()
        page.wait_for_timeout(4300)  # Let 4s hesitation warning flash appear!
        save_shot(records, page, "12_window_free_q1_silent_hesitation.png", "Window #4 — Free Q1 (Silent + Hesitation Warning)", "Window #4 Free Stage", "25s red draining bar and OFFICER WAITING... HESITATION DETECTED flash after 4s idle.")

        # Answer Q1 -> Q2
        page.locator("textarea").fill("I am going to Texas Tech University for a Master's in Data Science for two years.")
        page.get_by_role("button", name="Submit Answer").click()
        page.get_by_text("prior refusal on your file").wait_for(timeout=5000)
        save_shot(records, page, "13_window_free_q2_prior_refusal.png", "Window #4 — Free Q2 (Prior Refusal Attack)", "Window #4 Free Stage", "Top-down priority tree triggers q2_refusal clip attacking the prior 214(b) refusal.")

        # Answer Q2 -> Q3
        page.locator("textarea").fill("I was nervous last time and now my uncle in Houston is formally sponsoring my tuition.")
        page.get_by_role("button", name="Submit Answer").click()
        page.get_by_text("degree you can get at home").wait_for(timeout=5000)
        save_shot(records, page, "14_window_free_q3_return_trap.png", "Window #4 — Free Q3 (F-1 Return Trap)", "Window #4 Free Stage", "Triggers q3_f1_return clip probing why applicant will return home after graduation.")

        # Answer Q3 (include danger word "work" to trigger cut_hesitate) -> Freeze Paywall Modal
        page.locator("textarea").fill("My parents live in Lagos and I plan to return to work in tech after graduating.")
        page.get_by_role("button", name="Submit Answer").click()
        page.get_by_text("The officer didn't buy that.").wait_for(timeout=6000)
        save_shot(records, page, "15_freeze_paywall_usd.png", "Freeze Paywall Modal ($4.99 USD)", "Conversion & Paywall", "Frosted overlay directly over dimmed Window #4. Shows Q2 metric, Q3 trigger attribution, unblurred flag, and single $4.99 CTA (no bundle table).", full_page=False)

        # Freeze Paywall Modal switched to NGN
        page.get_by_role("button", name="₦ NGN").click()
        page.get_by_text("₦4,900").wait_for()
        save_shot(records, page, "16_freeze_paywall_ngn.png", "Freeze Paywall Modal (₦4,900 NGN)", "Conversion & Paywall", "Localized Naira checkout mode with single ₦4,900 CTA.")

        # Freeze Paywall Modal with Save-for-Later Email Lead expanded
        page.get_by_role("button", name="Can't finish right now? Save my risk file to email").click()
        page.get_by_placeholder("Save dossier to email").wait_for()
        save_shot(records, page, "17_freeze_paywall_lead_exit.png", "Freeze Paywall Modal — Save Risk File Exit", "Conversion & Paywall", "Quiet bottom exit flow expanded for hesitant users to save their risk file via email.")

        ctx.close()

        # --- TIKTOK IN-APP BROWSER GATE ---
        ctx_tt = new_mobile_context(
            user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 BytedanceWebview/d8a21c6 Musical_ly_37.1.0"
        )
        page_tt = ctx_tt.new_page()
        page_tt.goto(base_url, wait_until="networkidle")
        page_tt.evaluate("(intake) => localStorage.setItem('visatrial_intake', JSON.stringify(intake))", SAMPLE_INTAKE)
        page_tt.evaluate("""(intake) => {
            const bytes = new TextEncoder().encode(JSON.stringify(intake));
            let bin = '';
            bytes.forEach(b => bin += String.fromCharCode(b));
            const b64 = btoa(bin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
            window.location.href = '/?p=' + b64;
        }""", SAMPLE_INTAKE)
        page_tt.get_by_text("TikTok blocks microphones.").wait_for(timeout=6000)
        save_shot(records, page_tt, "18_in_app_browser_gate.png", "TikTok In-App Browser Gate", "Pre-Interview", "Detects TikTok/Instagram/Facebook webview after intake and offers link copy (?p= dossier preserved) or Silent Typing Mode.")
        ctx_tt.close()

        # --- PAID WINDOW #4 (Active Q4) ---
        ctx_paid = new_mobile_context()
        page_paid = ctx_paid.new_page()
        page_paid.goto(base_url, wait_until="networkidle")
        page_paid.evaluate("() => localStorage.setItem('visatrial_user_email', 'ada.okafor@example.com')")
        page_paid.goto(f"{base_url}/?session=sess_active_q4", wait_until="networkidle")
        page_paid.get_by_text("uncle in Houston is sponsoring you").wait_for(timeout=5000)
        save_shot(records, page_paid, "19_window_paid_q4.png", "Window #4 — Paid Live Q4 Resume", "Paid Interview & Debrief", "Live AI Officer quotes the applicant's exact Q3 sponsor details after instant checkout unlock.")
        ctx_paid.close()

        # --- CORRECTIONS REPORT (Refused) + SLIP MODAL + REALITY CHECK ("Honestly? No.") ---
        ctx_cor = new_mobile_context()
        page_cor = ctx_cor.new_page()
        page_cor.goto(base_url, wait_until="networkidle")
        page_cor.evaluate("""(intake) => {
            localStorage.setItem('visatrial_intake', JSON.stringify(intake));
            localStorage.setItem('visatrial_user_email', 'ada.okafor@example.com');
        }""", SAMPLE_INTAKE)
        # Drive from freeze via paid resume straight to corrections or ?session=sess_prev_01
        page_cor.goto(f"{base_url}/?session=sess_prev_01", wait_until="networkidle")
        page_cor.get_by_text("CONFIDENTIAL DEBRIEF").wait_for(timeout=5000)
        save_shot(records, page_cor, "20_corrections_report_refused.png", "Corrections Report — Refused 214(b) (46/100)", "Paid Interview & Debrief", "Cold confidential debrief with stamp, readiness score, fatal moment, and 3 turn-by-turn correction cards.", full_page=True)

        # Open 9:16 Refused Slip Modal
        page_cor.get_by_role("button", name="Save 9:16 Slip").click()
        page_cor.locator("canvas, img[alt*='Slip'], img[alt*='slip']").first.wait_for(timeout=5000)
        wait_anim(page_cor, 500)
        save_shot(records, page_cor, "21_slip_card_modal_refused.png", "9:16 Verdict Slip Modal (Refused)", "Paid Interview & Debrief", "1080x1920 shareable TikTok/IG Story/WhatsApp Status PNG generated client-side.")
        ctx_cor.close()

        # Reality Check ("Honestly? No." — score 46 < 75)
        ctx_rc1 = new_mobile_context()
        verdict_ref["active"] = REFUSED_VERDICT
        page_rc1 = ctx_rc1.new_page()
        page_rc1.goto(base_url, wait_until="networkidle")
        page_rc1.evaluate("""(intake) => {
            localStorage.setItem('visatrial_intake', JSON.stringify(intake));
            localStorage.setItem('visatrial_user_email', 'ada.okafor@example.com');
            const bytes = new TextEncoder().encode(JSON.stringify(intake));
            let bin = '';
            bytes.forEach(b => bin += String.fromCharCode(b));
            const b64 = btoa(bin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
            window.location.href = '/?p=' + b64;
        }""", SAMPLE_INTAKE)
        page_rc1.get_by_text("File loaded. Officer is waiting.").wait_for(timeout=5000)
        page_rc1.get_by_role("button", name="Can't talk right now? Use Silent Typing Mode").click()
        page_rc1.locator("textarea").wait_for()
        # Run quick Q1-Q3 -> Freeze -> Sandbox pay -> Q4 -> Turn (mock ends with REFUSED_VERDICT) -> Corrections (isFirstTrial=true) -> Reality Check
        for ans in [
            "Going to Texas Tech for a Masters in Data Science for two years.",
            "Last time I was nervous and my uncle is now sponsoring me.",
            "My parents live in Lagos and I will return to work in tech.",
        ]:
            page_rc1.locator("textarea").fill(ans)
            page_rc1.get_by_role("button", name="Submit Answer").click()
            page_rc1.wait_for_timeout(350)
        page_rc1.get_by_text("The officer didn't buy that.").wait_for(timeout=6000)
        page_rc1.get_by_role("button", name="Continue the test & get corrected").click()
        page_rc1.get_by_text("uncle in Houston is sponsoring you").wait_for(timeout=6000)
        page_rc1.locator("textarea").fill("He is a pharmacist and pays my first year.")
        page_rc1.get_by_role("button", name="Submit Answer").click()
        page_rc1.get_by_text("Am I ready for the real embassy? →").wait_for(timeout=6000)
        page_rc1.get_by_role("button", name="Am I ready for the real embassy? →").click()
        page_rc1.get_by_text("Honestly? No.").wait_for(timeout=5000)
        save_shot(records, page_rc1, "22_reality_check_no.png", "Reality Check — \"Honestly? No.\" (< 75)", "Paid Interview & Debrief", "Stark dark screen after first trial when score < 75. Single $14.99 full-training CTA.")
        ctx_rc1.close()

        # Reality Check ("Not yet." — score 91 >= 75)
        ctx_rc2 = new_mobile_context()
        verdict_ref["active"] = APPROVED_VERDICT
        page_rc2 = ctx_rc2.new_page()
        page_rc2.goto(base_url, wait_until="networkidle")
        page_rc2.evaluate("""(intake) => {
            localStorage.setItem('visatrial_intake', JSON.stringify(intake));
            localStorage.setItem('visatrial_user_email', 'ada.okafor@example.com');
            const bytes = new TextEncoder().encode(JSON.stringify(intake));
            let bin = '';
            bytes.forEach(b => bin += String.fromCharCode(b));
            const b64 = btoa(bin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
            window.location.href = '/?p=' + b64;
        }""", SAMPLE_INTAKE)
        page_rc2.get_by_text("File loaded. Officer is waiting.").wait_for(timeout=5000)
        page_rc2.get_by_role("button", name="Can't talk right now? Use Silent Typing Mode").click()
        page_rc2.locator("textarea").wait_for()
        for ans in [
            "Going to Texas Tech for a Masters in Data Science for two years.",
            "Last time I was nervous and my uncle is now sponsoring me.",
            "My parents live in Lagos and I will return to work in tech.",
        ]:
            page_rc2.locator("textarea").fill(ans)
            page_rc2.get_by_role("button", name="Submit Answer").click()
            page_rc2.wait_for_timeout(350)
        page_rc2.get_by_text("The officer didn't buy that.").wait_for(timeout=6000)
        page_rc2.get_by_role("button", name="Continue the test & get corrected").click()
        page_rc2.get_by_text("uncle in Houston is sponsoring you").wait_for(timeout=6000)
        page_rc2.locator("textarea").fill("He is a licensed pharmacist earning $142,000 a year.")
        page_rc2.get_by_role("button", name="Submit Answer").click()
        page_rc2.get_by_text("Am I ready for the real embassy? →").wait_for(timeout=6000)
        save_shot(records, page_rc2, "23_corrections_report_approved.png", "Corrections Report — Approved (91/100)", "Paid Interview & Debrief", "Green APPROVED — READY stamp shown when user legitimately scores high.", full_page=True)
        page_rc2.get_by_role("button", name="Am I ready for the real embassy? →").click()
        page_rc2.get_by_text("Not yet.").wait_for(timeout=5000)
        save_shot(records, page_rc2, "24_reality_check_not_yet.png", "Reality Check — \"Not yet.\" (>= 75)", "Paid Interview & Debrief", "Honest high-scorer branch warning about hostile/impatient officers before risking the fee.")
        ctx_rc2.close()

        # --- DASHBOARD (Signed-out & Populated + Approved Slip Modal) ---
        ctx_db1 = new_mobile_context()
        page_db1 = ctx_db1.new_page()
        page_db1.goto(base_url, wait_until="networkidle")
        page_db1.get_by_role("button", name="Dashboard").click()
        page_db1.get_by_text("Enter the email used at checkout").wait_for(timeout=5000)
        save_shot(records, page_db1, "25_dashboard_signed_out.png", "Dashboard — Signed-Out Lookup", "Dashboard & Referrals", "Returning-user email lookup screen before loading saved trials.")
        ctx_db1.close()

        ctx_db2 = new_mobile_context()
        page_db2 = ctx_db2.new_page()
        page_db2.goto(base_url, wait_until="networkidle")
        page_db2.evaluate("""(intake) => {
            localStorage.setItem('visatrial_intake', JSON.stringify(intake));
            localStorage.setItem('visatrial_user_email', 'ada.okafor@example.com');
        }""", SAMPLE_INTAKE)
        page_db2.reload(wait_until="networkidle")
        page_db2.get_by_role("button", name="My Dashboard").click()
        page_db2.get_by_text("8 credits remaining").wait_for(timeout=5000)
        # Expand the refused trial card to show inline corrections in dashboard
        page_db2.get_by_text("46/100").first.click()
        save_shot(records, page_db2, "26_dashboard_populated.png", "Dashboard — Populated (Full View)", "Dashboard & Referrals", "Credits counter, officer/input mode launcher, past trials (expanded), printable DS-160 cheat sheet, and unclipped 25% referral card.", full_page=True)

        # Open Approved 9:16 Slip Modal from the 91/100 session
        page_db2.get_by_text("91/100").first.click()
        wait_anim(page_db2, 300)
        page_db2.get_by_role("button", name="Save 9:16 Slip").first.click()
        page_db2.locator("canvas, img[alt*='Slip'], img[alt*='slip']").first.wait_for(timeout=5000)
        wait_anim(page_db2, 500)
        save_shot(records, page_db2, "27_slip_card_modal_approved.png", "9:16 Verdict Slip Modal (Approved)", "Dashboard & Referrals", "Green APPROVED — READY 1080x1920 vertical share card generated client-side.")
        ctx_db2.close()

        browser.close()

    httpd.shutdown()

    # Build Markdown gallery artifact
    sections_order: list[str] = []
    by_section: dict[str, list[dict[str, str]]] = {}
    for rec in records:
        sec = rec["section"]
        if sec not in by_section:
            by_section[sec] = []
            sections_order.append(sec)
        by_section[sec].append(rec)

    lines: list[str] = [
        "# VisaTrial — Complete Mobile Screenshot Gallery (390×844 @2x)",
        "",
        f"Generated via headless Chromium script (`scripts/capture-mobile-screenshots.py`) against the production `dist/client` build — **{len(records)} screens & states** captured with mocked `/api/*` responses so production D1 remains untouched.",
        "",
        "## Quick Index",
        "",
        "| # | Screen | Section |",
        "|---:|---|---|",
    ]
    for idx, rec in enumerate(records, start=1):
        lines.append(f"| {idx} | [{rec['title']}](#{idx}-{rec['filename'].replace('.png', '').replace('_', '-')}) | {rec['section']} |")
    lines.append("")

    counter = 1
    for sec in sections_order:
        lines.append(f"## {sec}")
        lines.append("")
        for rec in by_section[sec]:
            anchor = f"{counter}-{rec['filename'].replace('.png', '').replace('_', '-')}"
            lines.append(f'<a id="{anchor}"></a>')
            lines.append(f"### {counter}. {rec['title']}")
            lines.append("")
            lines.append(rec["notes"])
            lines.append("")
            rel_img = os.path.relpath(rec["path"], start=MD_PATH.parent).replace("\\", "/")
            if not rel_img.startswith("."):
                rel_img = f"./{rel_img}"
            lines.append(f"![{rec['title']}]({rel_img})")
            lines.append("")
            counter += 1

    MD_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"\nWrote Markdown gallery with {len(records)} screenshots to {MD_PATH}")


if __name__ == "__main__":
    run()
