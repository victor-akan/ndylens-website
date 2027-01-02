"""Drives the early-access form's email + WhatsApp confirmation with a mocked app API.

    python3 tests/verify_contact.py [--shots DIR]

Serves the repo root on a free local port (the form page is plain static: eleventy only copies it),
opens early-access.html in Chromium at 390x844 (phone) and 1280x900 (desktop), and answers every
/api/v1/signup/* call itself, so nothing reaches the real app, the sales Sheet or Meta:
window.NDY_STAGING is forced on, and script.google.com / facebook are blocked.

Scenarios
  phone_full    email link -> polling -> confirmed; code boxes: typing, auto-advance, backspace,
                wrong code, paste; submit gated; after submit exactly ONE "Set up my studio".
  desktop_edges resend countdowns, code expiry, editing a confirmed email un-confirms it,
                Change number, invalid number (400 detail), network failure.
  old_api       verification routes 404 -> verification switches off, form works as before.
  live_site     no ?ndyenv (production: no app API) -> no verification UI, old flow, no duplicate.
  limits        429 countdowns (detail seconds, "an hour", Retry-After), 503 busy / not available (gate stays locked),
                502 email not sent, non-Nigerian number.
  refusals      /signup/start 4xx shows the detail and re-opens that field; stale proofs; 23h default.
  tab_discard   reload while waiting refills the field and resumes; retyping a confirmed value restores it.
Exit code 0 when every check passes.
"""
import argparse, functools, http.server, json, pathlib, re, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
API = re.compile(r"https://ndylens-api-staging-[^/]+/api/v1/signup/.*")
CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET,POST,OPTIONS"}
FAILS, PASSES = [], []


def check(cond, what):
    (PASSES if cond else FAILS).append(what)
    print(("  ok   " if cond else "  FAIL ") + what)


class MockApp:
    """The app's verification API, as the contract says it behaves."""
    def __init__(self, missing=False, resend_after=60, expires_in=600, email_usable_s=None):
        self.missing, self.resend_after, self.expires_in = missing, resend_after, expires_in
        self.email_usable_s = email_usable_s   # seconds until an email proof stops being usable
        self.next = {}             # path fragment -> (status, body, headers): answer once, then normal
        self.signup_refusal = None # (status, body) for /signup/start
        self.email_confirmed = False
        self.calls = []            # (method, path, body)
        self.offline = False       # abort the next verification call
        self.signup_body = None

    def handle(self, route, request):
        url, method = request.url, request.method
        if method == "OPTIONS":
            return route.fulfill(status=204, headers=CORS)
        path = url.split(".run.app", 1)[1]
        body = None
        try:
            body = json.loads(request.post_data or "null")
        except Exception:
            pass
        self.calls.append((method, path.split("?")[0], body))
        if "/verify/" in path and self.offline:
            self.offline = False
            return route.abort("internetdisconnected")
        def reply(status, data):
            route.fulfill(status=status, headers={**CORS, "content-type": "application/json"}, body=json.dumps(data))
        for frag, (st, data, hdrs) in list(self.next.items()):
            if frag in path:
                del self.next[frag]
                return route.fulfill(status=st, headers={**CORS, **hdrs, "content-type": "application/json"},
                                     body=json.dumps(data))
        if path.startswith("/api/v1/signup/start"):
            self.signup_body = body
            if self.signup_refusal:
                st, data = self.signup_refusal
                self.signup_refusal = None
                return reply(st, data)
            return reply(200, {"code": "TESTCODE"})
        if self.missing and "/verify/" in path:
            return reply(404, {"detail": "Not Found"})
        if path.startswith("/api/v1/signup/verify/email/start"):
            return reply(200, {"id": "ev_1", "sent": True, "resend_after": self.resend_after})
        if path.startswith("/api/v1/signup/verify/email/status"):
            data = {"confirmed": self.email_confirmed}
            if self.email_confirmed and self.email_usable_s is not None:
                data["usable_until"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + self.email_usable_s))
            return reply(200, data)
        if path.startswith("/api/v1/signup/verify/phone/start"):
            digits = re.sub(r"\D", "", (body or {}).get("phone", ""))
            if digits.startswith("44"):
                return reply(400, {"detail": "For now we can only send codes to Nigerian WhatsApp numbers."})
            if len(digits) < 10:
                return reply(400, {"detail": "That number does not look right. Use the number your WhatsApp is on."})
            return reply(200, {"id": "pv_1", "sent": True, "expires_in": self.expires_in, "resend_after": self.resend_after})
        if path.startswith("/api/v1/signup/verify/phone/check"):
            if (body or {}).get("code") == "123456":
                return reply(200, {"verified": True})
            return reply(400, {"detail": "That code is not right. Check WhatsApp and try again."})
        return reply(404, {"detail": "Not Found"})

    def count(self, frag):
        return sum(1 for c in self.calls if frag in c[1])


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(Quiet, directory=str(ROOT))
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def open_page(browser, port, mock, mobile, query="?ndyenv=staging"):
    vp = {"width": 390, "height": 844} if mobile else {"width": 1280, "height": 900}
    ctx = browser.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=2,
                              reduced_motion="reduce")
    ctx.add_init_script("window.NDY_STAGING = true; try { if (!sessionStorage.getItem('__t')) { sessionStorage.clear(); sessionStorage.setItem('__t', '1'); } } catch (e) {}")
    ctx.route(re.compile(r"https://(script\.google\.com|connect\.facebook\.net|www\.facebook\.com)/.*"),
              lambda r, q: r.fulfill(status=200, body="{}", headers=CORS))
    ctx.route(API, mock.handle)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{port}/early-access.html{query}")
    page.wait_for_load_state("networkidle")
    page.evaluate("document.querySelectorAll('.reveal').forEach(e => e.classList.add('in','visible','is-visible'))")
    return ctx, page, errors


class Shots:
    def __init__(self, d):
        self.d = pathlib.Path(d); self.d.mkdir(parents=True, exist_ok=True); self.n = 0
    def __call__(self, page, name, sel=None):
        self.n += 1
        path = self.d / f"{self.n:02d}-{name}.png"
        if sel:
            page.locator(sel).screenshot(path=str(path))
        else:
            page.screenshot(path=str(path))
        print("  shot", path)


def fill_rest(page):
    page.fill('input[name="firstName"]', "Ada")
    page.fill('input[name="lastName"]', "Okafor")
    page.fill('input[name="businessName"]', "Ada Lens Studio")
    page.fill('input[name="businessLocation"]', "Lagos")
    page.check('input[name="needs"][value="Gallery delivery"]')
    page.select_option('select[name="interestLevel"]', "Very interested")


def visible_buttons_named(page, text):
    return page.evaluate("""t => Array.from(document.querySelectorAll('button,a'))
        .filter(e => e.textContent.replace(/\\s+/g,' ').trim().startsWith(t))
        .filter(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e);
                       return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; })
        .length""", text)


def no_overflow(page, what):
    w = page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    check(w[0] <= w[1], f"{what}: no sideways scroll ({w[0]} <= {w[1]})")


def tap_targets(page, what):
    small = page.evaluate("""() => Array.from(document.querySelectorAll(
        '[data-verify] .vbtn, [data-verify] .vlink, [data-verify] .otp input, #lead-submit'))
        .filter(e => e.offsetParent !== null)
        .map(e => [e.textContent.trim() || e.getAttribute('aria-label'), Math.round(e.getBoundingClientRect().height),
                   Math.round(e.getBoundingClientRect().width)])
        .filter(([n, h, w]) => h < 44 || w < 40)""")
    check(not small, f"{what}: visible verify tap targets >= 44px tall, >= 40px wide {small or ''}")


def phone_full(browser, port, shot):
    print("\n[phone_full] 390x844")
    mock = MockApp()
    ctx, page, errors = open_page(browser, port, mock, mobile=True)
    fill_rest(page)
    page.locator('[data-verify="email"]').scroll_into_view_if_needed()
    shot(page, "phone-start")
    check(page.is_disabled("#lead-submit"), "submit disabled before confirming")
    check(page.inner_text("#verify-need") == "Confirm your email and WhatsApp number to continue.", "need line names both")
    check(page.inner_text("#lead-submit").startswith("Send my details"), "submit renamed to 'Send my details'")

    check(page.inner_text('[data-verify="email"] [data-v-start]') == "Send link", "email action reads 'Send link'")
    geo = page.evaluate("""() => { const i = document.querySelector('#lead-email').getBoundingClientRect(),
        b = document.querySelector('[data-verify="email"] [data-v-start]').getBoundingClientRect();
        return [i.bottom, b.top, i.width, b.width]; }""")
    check(geo[1] >= geo[0] and abs(geo[2] - geo[3]) < 2 and geo[2] > 300,
          f"phone: Send link sits under the field, full width (field {geo[2]:.0f}px, button {geo[3]:.0f}px)")
    page.click('[data-verify="email"] [data-v-start]')
    check("type your email address first" in page.inner_text('[data-verify="email"] [data-v-err]').lower(), "empty email -> asks for it")
    page.fill("#lead-email", "ada@gmail.com")
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_selector('[data-verify="email"] [data-v-panel]:not([hidden])')
    msg = page.inner_text('[data-verify="email"] .vmsg')
    check(msg == "We sent a link to ada@gmail.com. Open it and tap Confirm my email, then come back here.", f"email sent copy: {msg!r}")
    check("Not there? Check spam or Promotions." in page.inner_text('[data-verify="email"] [data-v-panel]'), "spam hint shown")
    st = mock.calls[-1][2] or {}
    check(st.get("website") == "" and st.get("email") == "ada@gmail.com", f"email/start sends the empty honeypot: {st}")
    resend = page.inner_text('[data-verify="email"] [data-v-resend]')
    check(re.fullmatch(r"Resend link in 0:(59|60|58)|Resend link in 1:00", resend) is not None, f"resend countdown: {resend!r}")
    check(page.is_disabled('[data-verify="email"] [data-v-resend]'), "resend disabled during countdown")
    shot(page, "phone-email-sent", '[data-verify="email"]')
    tap_targets(page, "email sent")
    page.wait_for_timeout(3600)
    check(mock.count("/verify/email/status") >= 1, f"polls status (~3s): {mock.count('/verify/email/status')} calls")
    mock.email_confirmed = True
    page.wait_for_selector('[data-verify="email"] [data-v-ok]:not([hidden])', timeout=6000)
    check(page.inner_text('[data-verify="email"] .vok').replace("\n", " ").strip() == "Email confirmed ✓", "email confirmed copy")
    check(page.inner_text("#verify-need") == "Confirm your WhatsApp number to continue.", "need line: number only")
    n = mock.count("/verify/email/status"); page.wait_for_timeout(3500)
    check(mock.count("/verify/email/status") == n, "polling stops once confirmed")
    shot(page, "phone-email-confirmed", '[data-verify="email"]')

    page.fill("#lead-phone", "0803 508 3260")
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-panel]:not([hidden])')
    check(page.inner_text('[data-verify="phone"] .vmsg') == "We sent a 6-digit code to 0803 508 3260 on WhatsApp. Type it here.", "code sent copy")
    st = mock.calls[-1][2] or {}
    check(st.get("website") == "" and st.get("phone") == "0803 508 3260", f"phone/start sends the empty honeypot: {st}")
    check(page.inner_text('[data-verify="phone"] [data-v-expiry]') == "The code expires in 10 minutes.", "expiry copy")
    check(page.evaluate("document.activeElement === document.querySelector('[data-v-code] input')"), "first box focused")
    attrs = page.evaluate("""Array.from(document.querySelectorAll('[data-v-code] input')).map(i => [i.inputMode, i.autocomplete])""")
    check(all(a[0] == "numeric" for a in attrs) and attrs[0][1] == "one-time-code", "inputmode numeric + one-time-code")
    shot(page, "phone-code-sent", '[data-verify="phone"]')
    tap_targets(page, "code sent")
    no_overflow(page, "code sent")
    page.keyboard.type("12")
    idx = page.evaluate("Array.from(document.querySelectorAll('[data-v-code] input')).indexOf(document.activeElement)")
    check(idx == 2, f"auto-advance: focus on box 3 after 2 digits (got {idx + 1})")
    page.keyboard.press("Backspace")
    vals = page.evaluate("Array.from(document.querySelectorAll('[data-v-code] input')).map(i => i.value).join('')")
    idx = page.evaluate("Array.from(document.querySelectorAll('[data-v-code] input')).indexOf(document.activeElement)")
    check(vals == "1" and idx == 1, f"backspace on empty box clears and moves back (value {vals!r}, box {idx + 1})")
    shot(page, "phone-code-typing", '[data-verify="phone"]')
    page.keyboard.type("99999")
    page.wait_for_selector('[data-verify="phone"] [data-v-err]:not([hidden])')
    check(page.inner_text('[data-verify="phone"] [data-v-err]') == "That code is not right. Check WhatsApp and try again.", "wrong code shows detail")
    vals = page.evaluate("Array.from(document.querySelectorAll('[data-v-code] input')).map(i => i.value).join('')")
    check(vals == "", "wrong code clears the boxes")
    check(page.is_disabled("#lead-submit"), "submit still disabled after a wrong code")
    shot(page, "phone-code-wrong", '[data-verify="phone"]')
    page.evaluate("""() => { const dt = new DataTransfer(); dt.setData('text/plain', ' 123-456 ');
        document.querySelector('[data-v-code] input:nth-child(3)').dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true})); }""")
    page.wait_for_selector('[data-verify="phone"] [data-v-ok]:not([hidden])', timeout=5000)
    check(mock.calls[-1][2] == {"id": "pv_1", "code": "123456"}, f"paste fills all 6 and auto-checks: {mock.calls[-1][2]}")
    check(page.inner_text('[data-verify="phone"] .vok').replace("\n", " ").strip() == "Number confirmed ✓", "number confirmed copy")
    shot(page, "phone-both-confirmed", '[data-verify="email"]')
    check(not page.is_disabled("#lead-submit"), "submit enabled once both confirmed")
    check(page.is_hidden("#verify-need"), "need line hidden once both confirmed")
    page.locator("#lead-submit").scroll_into_view_if_needed()
    shot(page, "phone-ready-to-send")
    tap_targets(page, "both confirmed")

    page.click("#lead-submit")
    page.wait_for_selector("#setup-studio", timeout=8000)
    page.wait_for_timeout(600)
    b = mock.signup_body or {}
    check(b.get("emailVerificationId") == "ev_1" and b.get("phoneVerificationId") == "pv_1",
          "signup/start carries emailVerificationId + phoneVerificationId")
    n = visible_buttons_named(page, "Set up my studio")
    check(n == 1, f"after submit exactly ONE visible 'Set up my studio' (got {n})")
    check(page.is_hidden("#lead-submit"), "form submit button hidden after success")
    check(page.is_visible("#lead-summary"), "filled form folded into a summary")
    summ = page.inner_text("#lead-summary")
    check("Ada Okafor" in summ and "ada@gmail.com ✓" in summ, f"summary text: {summ!r}")
    lines = page.evaluate("""() => { const s = document.querySelector('#lead-summary .nw');
        return s ? [s.textContent, s.getClientRects().length] : null; }""")
    check(lines is not None and lines[1] == 1, f"summary keeps the number on one line: {lines}")
    page.locator(".application-card").scroll_into_view_if_needed()
    shot(page, "phone-after-submit")
    shot(page, "phone-after-submit-card", ".application-card")
    no_overflow(page, "after submit")
    check(not errors, f"no page errors {errors}")
    ctx.close()


def desktop_edges(browser, port, shot):
    print("\n[desktop_edges] 1280x900")
    mock = MockApp(resend_after=2, expires_in=65)
    ctx, page, errors = open_page(browser, port, mock, mobile=False)
    page.locator('[data-verify="email"]').scroll_into_view_if_needed()
    shot(page, "desktop-start", ".application-card")
    # network failure
    page.fill("#lead-email", "ada@gmail.com")
    mock.offline = True
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_selector('[data-verify="email"] [data-v-err]:not([hidden])')
    check(page.inner_text('[data-verify="email"] [data-v-err]') == "We couldn’t reach NDYLens. Check your connection and try again.", "network failure copy")
    shot(page, "desktop-email-offline", '[data-verify="email"]')
    # Enter in the field sends the link
    page.focus("#lead-email"); page.keyboard.press("Enter")
    page.wait_for_selector('[data-verify="email"] [data-v-panel]:not([hidden])')
    check(True, "Enter in the email field sends the link")
    page.wait_for_timeout(2300)
    check(page.inner_text('[data-verify="email"] [data-v-resend]') == "Resend link" and
          page.is_enabled('[data-verify="email"] [data-v-resend]'), "resend enabled after countdown")
    n = mock.count("/verify/email/start")
    page.click('[data-verify="email"] [data-v-resend]')
    page.wait_for_timeout(300)
    check(mock.count("/verify/email/start") == n + 1, "resend sends again")
    check(page.inner_text('[data-verify="email"] [data-v-resend]').startswith("Resend link in"), "countdown restarts")
    mock.email_confirmed = True
    page.wait_for_selector('[data-verify="email"] [data-v-ok]:not([hidden])', timeout=6000)
    # edit a confirmed email -> un-confirmed
    page.fill("#lead-email", "ada2@gmail.com")
    check(page.is_hidden('[data-verify="email"] [data-v-ok]') and page.is_visible('[data-verify="email"] [data-v-start]'),
          "editing a confirmed email un-confirms it")
    check(page.inner_text("#verify-need") == "Confirm your email and WhatsApp number to continue.", "need line back to both")
    shot(page, "desktop-email-edited", '[data-verify="email"]')
    # invalid number: server 400 detail
    page.fill("#lead-phone", "0801 234")
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-err]:not([hidden])')
    check(page.inner_text('[data-verify="phone"] [data-v-err]') == "That number does not look right. Use the number your WhatsApp is on.", "invalid number shows detail")
    shot(page, "desktop-phone-invalid", '[data-verify="phone"]')
    page.fill("#lead-phone", "+234 801 234 5678")
    check(page.is_hidden('[data-verify="phone"] [data-v-err]'), "typing clears the error")
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-panel]:not([hidden])')
    t0 = page.inner_text('[data-verify="phone"] [data-v-expiry]')
    check(t0 == "The code expires in 2 minutes.", f"expiry from expires_in=65 rounds up: {t0!r}")
    page.wait_for_timeout(6200)
    t1 = page.inner_text('[data-verify="phone"] [data-v-expiry]')
    check(re.fullmatch(r"The code expires in 0:5\d\.", t1) is not None, f"expiry counts down (mm:ss under a minute): {t1!r}")
    page.wait_for_timeout(59500)
    check(page.inner_text('[data-verify="phone"] [data-v-expiry]') == "This code has expired. Tap Resend code for a new one.", "expiry message")
    check(page.inner_text('[data-verify="phone"] [data-v-resend]') == "Resend code", "resend code available")
    shot(page, "desktop-code-expired", ".application-card")
    page.click('[data-verify="phone"] [data-v-panel] [data-v-change]')
    check(page.is_hidden('[data-verify="phone"] [data-v-panel]') and
          page.evaluate("document.activeElement.id") == "lead-phone", "Change number resets and focuses the field")
    check(not errors, f"no page errors {errors}")
    ctx.close()


def old_api(browser, port, shot):
    print("\n[old_api] verification routes 404, 390x844")
    mock = MockApp(missing=True)
    ctx, page, errors = open_page(browser, port, mock, mobile=True)
    fill_rest(page)
    page.fill("#lead-email", "ada@gmail.com")
    page.fill("#lead-phone", "0801 234 5678")
    check(page.is_disabled("#lead-submit"), "gated before we know the API is old")
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_function("!document.querySelector('#lead-submit').disabled")
    check(page.is_hidden('[data-verify="email"] [data-v-start]') and page.is_hidden('[data-verify="phone"] [data-v-start]')
          and page.is_hidden("#verify-need"), "404 -> verification UI gone, gate open")
    page.locator("#lead-submit").scroll_into_view_if_needed()
    shot(page, "oldapi-fallback")
    page.click("#lead-submit")
    page.wait_for_selector("#setup-studio", timeout=8000)
    b = mock.signup_body or {}
    check("emailVerificationId" not in b and "phoneVerificationId" not in b, "no verification ids sent to an old API")
    check(visible_buttons_named(page, "Set up my studio") == 1, "one 'Set up my studio'")
    check(not errors, f"no page errors {errors}")
    ctx.close()


def live_site(browser, port, shot):
    print("\n[live_site] no ?ndyenv (production, no app API), 390x844")
    mock = MockApp()
    ctx, page, errors = open_page(browser, port, mock, mobile=True, query="")
    fill_rest(page)
    page.fill("#lead-email", "ada@gmail.com")
    page.fill("#lead-phone", "0801 234 5678")
    check(page.evaluate("Array.from(document.querySelectorAll('[data-verify] .vbtn,[data-v-panel],[data-v-ok],#verify-need')).every(e => e.offsetParent === null)"),
          "no verification UI on the live site")
    check(not page.is_disabled("#lead-submit"), "submit enabled on the live site")
    page.locator('[data-verify="email"]').scroll_into_view_if_needed()
    shot(page, "live-form")
    page.click("#lead-submit")
    page.wait_for_selector("#lead-status.ok", timeout=8000)
    page.wait_for_timeout(400)
    check(not mock.calls, "live site makes no app API calls")
    check(page.is_hidden("#lead-submit") and visible_buttons_named(page, "Set up my studio") == 0, "no second button after a live submit")
    check(page.inner_text("#lead-status").startswith("Got it."), "live confirmation unchanged")
    shot(page, "live-after-submit", ".application-card")
    check(not errors, f"no page errors {errors}")
    ctx.close()


def layout_desktop(browser, port, shot):
    print("\n[layout_desktop] email + number row at 1280: side by side live, stacked with verification")
    for query, want, name in (("", "side by side", "desktop-live-row"), ("?ndyenv=staging", "stacked", "desktop-verify-row")):
        mock = MockApp()
        ctx, page, errors = open_page(browser, port, mock, mobile=False, query=query)
        tops = page.evaluate("""() => ['#lead-email', '#lead-phone'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().top))""")
        got = "side by side" if tops[0] == tops[1] else "stacked"
        check(got == want, f"{query or 'live'}: email and number {want} ({tops})")
        page.locator('[data-verify="email"]').scroll_into_view_if_needed()
        shot(page, name, "fieldset >> nth=0")
        ctx.close()


def limits(browser, port, shot):
    print("\n[limits] 429 waits, 503, non-Nigerian number, 390x844")
    mock = MockApp()
    ctx, page, errors = open_page(browser, port, mock, mobile=True)
    fill_rest(page)
    page.fill("#lead-email", "ada@gmail.com")
    mock.next["/verify/email/start"] = (429, {"detail": "Wait 42 seconds before asking for another link."}, {})
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_selector('[data-verify="email"] [data-v-err]:not([hidden])')
    btn = page.inner_text('[data-verify="email"] [data-v-start]')
    check(page.inner_text('[data-verify="email"] [data-v-err]') == "Wait 42 seconds before asking for another link.", "429 detail shown")
    check(re.fullmatch(r"Send link in 0:4[12]", btn) is not None and page.is_disabled('[data-verify="email"] [data-v-start]'),
          f"429: countdown from the seconds in detail: {btn!r}")
    page.locator('[data-verify="email"]').scroll_into_view_if_needed()
    shot(page, "limits-429-email", '[data-verify="email"]')
    page.fill("#lead-phone", "+44 7700 900123")
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-err]:not([hidden])')
    check(page.inner_text('[data-verify="phone"] [data-v-err]') == "For now we can only send codes to Nigerian WhatsApp numbers.", "non-Nigerian number: detail shown")
    shot(page, "limits-non-nigerian", '[data-verify="phone"]')
    page.fill("#lead-phone", "0803 508 3260")
    mock.next["/verify/phone/start"] = (429, {"detail": "Too many codes. Try again soon."},
                                        {"Retry-After": "30", "access-control-expose-headers": "Retry-After"})
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-err]:not([hidden])')
    btn = page.inner_text('[data-verify="phone"] [data-v-start]')
    check(re.fullmatch(r"Send code in 0:(30|29)", btn) is not None, f"429: countdown from Retry-After: {btn!r}")
    ctx.close()

    mock = MockApp()
    ctx, page, errors2 = open_page(browser, port, mock, mobile=True)
    fill_rest(page)
    page.fill("#lead-email", "ada@gmail.com")
    page.fill("#lead-phone", "0803 508 3260")
    # "Not available yet" on the FIRST verify call is not the old-API fallback
    mock.next["/verify/email/start"] = (503, {"detail": "Not available yet. Try again later."}, {})
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_selector('[data-verify="email"] [data-v-err]:not([hidden])')
    check(page.inner_text('[data-verify="email"] [data-v-err]') == "Not available yet. Try again later.", "503 not-available detail shown")
    check(page.is_visible('[data-verify="phone"] [data-v-start]') and page.is_disabled("#lead-submit")
          and page.inner_text("#verify-need") == "Confirm your email and WhatsApp number to continue.",
          "503 on first call: verification stays on, submit stays locked (not the old-API fallback)")
    mock.next["/verify/phone/start"] = (503, {"detail": "We are getting a lot of sign-ups right now. Try again in a few minutes."},
                                        {"Retry-After": "600", "access-control-expose-headers": "Retry-After"})
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-err]:not([hidden])')
    btn = page.inner_text('[data-verify="phone"] [data-v-start]')
    check(page.inner_text('[data-verify="phone"] [data-v-err]') == "We are getting a lot of sign-ups right now. Try again in a few minutes."
          and re.fullmatch(r"Send code in (10:00|9:59)", btn) is not None, f"503 busy: detail + countdown from Retry-After: {btn!r}")
    check(page.is_editable("#lead-phone") and page.is_editable('input[name="businessName"]'), "503: the rest of the form stays usable")
    page.locator('[data-verify="email"]').scroll_into_view_if_needed()
    shot(page, "limits-503")
    ctx.close()

    mock = MockApp()
    ctx, page, errors3 = open_page(browser, port, mock, mobile=True)
    page.fill("#lead-email", "ada@gmail.com")
    mock.next["/verify/email/start"] = (502, {"detail": "We could not send the email right now. Try again in a minute."}, {})
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_selector('[data-verify="email"] [data-v-err]:not([hidden])')
    check(page.inner_text('[data-verify="email"] [data-v-err]') == "We could not send the email right now. Try again in a minute."
          and page.is_enabled('[data-verify="email"] [data-v-start]'), "502: detail shown, can try again")
    mock.next["/verify/email/start"] = (429, {"detail": "Too many requests from your network. Try again in an hour."}, {})
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_timeout(300)
    btn = page.inner_text('[data-verify="email"] [data-v-start]')
    check(re.fullmatch(r"Send link in (60:00|59:59)", btn) is not None, f"per-network 429 'in an hour' with no header: {btn!r}")
    check(not errors and not errors2 and not errors3, f"no page errors {errors + errors2 + errors3}")
    ctx.close()


def confirm_both(page, mock, phone="0803 508 3260"):
    page.fill("#lead-email", "ada@gmail.com")
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_selector('[data-verify="email"] [data-v-panel]:not([hidden])')
    mock.email_confirmed = True
    page.wait_for_selector('[data-verify="email"] [data-v-ok]:not([hidden])', timeout=6000)
    page.fill("#lead-phone", phone)
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-panel]:not([hidden])')
    page.keyboard.type("123456")
    page.wait_for_selector('[data-verify="phone"] [data-v-ok]:not([hidden])', timeout=5000)


def refusals(browser, port, shot):
    print("\n[refusals] /signup/start says no, stale confirmations, 390x844")
    mock = MockApp()
    ctx, page, errors = open_page(browser, port, mock, mobile=True)
    fill_rest(page)
    confirm_both(page, mock)
    detail = "That email confirmation was already used. Confirm your email again."
    mock.signup_refusal = (400, {"detail": detail})
    page.click("#lead-submit")
    page.wait_for_selector("#lead-status.err", timeout=8000)
    page.wait_for_timeout(500)
    check(page.inner_text("#lead-status") == detail, "refusal: status line shows the API detail")
    check(not page.inner_text("#lead-status").startswith("Got it") and page.is_hidden("#lead-summary")
          and page.locator("#setup-studio").count() == 0, "refusal: never the success state")
    check(page.is_visible('[data-verify="email"] [data-v-start]') and
          page.inner_text('[data-verify="email"] [data-v-err]') == detail, "refusal: email field re-opened with the detail")
    check(page.is_visible('[data-verify="phone"] [data-v-ok]'), "refusal: the number (not named) stays confirmed")
    check(page.is_disabled("#lead-submit"), "refusal: submit locked until re-confirmed")
    page.locator('[data-verify="email"]').scroll_into_view_if_needed()
    shot(page, "refusal-email-reopened")
    # confirm again, then a used-up number proof
    mock.email_confirmed = False
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_selector('[data-verify="email"] [data-v-panel]:not([hidden])')
    mock.email_confirmed = True
    page.wait_for_selector('[data-verify="email"] [data-v-ok]:not([hidden])', timeout=6000)
    mock.signup_refusal = (400, {"detail": "That WhatsApp confirmation was already used. Confirm your number again."})
    page.click("#lead-submit")
    page.wait_for_selector('[data-verify="phone"] [data-v-err]:not([hidden])', timeout=8000)
    check(page.is_visible('[data-verify="phone"] [data-v-start]') and page.is_visible('[data-verify="email"] [data-v-ok]'),
          "used number proof: only the number re-opens")
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-panel]:not([hidden])')
    page.keyboard.type("123456")
    page.wait_for_selector('[data-verify="phone"] [data-v-ok]:not([hidden])', timeout=5000)
    mock.signup_refusal = (400, {"detail": "Confirm your WhatsApp number first. Type the code we sent you."})
    page.click("#lead-submit")
    page.wait_for_selector('[data-verify="phone"] [data-v-err]:not([hidden])', timeout=8000)
    check(page.inner_text('[data-verify="phone"] [data-v-err]') == "Confirm your WhatsApp number first. Type the code we sent you."
          and page.is_visible('[data-verify="phone"] [data-v-start]'), "'confirm your number first': number re-opens")
    ctx.close()

    # stale: the email proof stops being usable 4s after confirming
    mock = MockApp(email_usable_s=4)
    ctx, page, errors2 = open_page(browser, port, mock, mobile=True)
    fill_rest(page)
    confirm_both(page, mock)
    snap = page.evaluate("JSON.parse(sessionStorage.getItem('ndy_verify'))")
    pu = snap["phone"]["byValue"]["08035083260"]["usableUntil"] / 1000 - time.time()
    check(22.9 * 3600 < pu < 23.1 * 3600, f"number proof without usable_until is kept 23h ({pu / 3600:.2f}h)")
    page.wait_for_timeout(4600)
    n = mock.count("/api/v1/signup/start")
    page.click("#lead-submit", force=True)
    page.wait_for_timeout(400)
    check(page.inner_text('[data-verify="email"] [data-v-err]') == "Your confirmation expired. Confirm again.", "stale email proof: asks again")
    check(mock.count("/api/v1/signup/start") == n and page.is_disabled("#lead-submit"), "stale proof: nothing sent, submit locked")
    page.locator('[data-verify="email"]').scroll_into_view_if_needed()
    shot(page, "stale-email", '[data-verify="email"]')
    check(not errors and not errors2, f"no page errors {errors + errors2}")
    ctx.close()


def tab_discard(browser, port, shot):
    print("\n[tab_discard] reload while in the email app, retyping a confirmed number, 390x844")
    mock = MockApp()
    ctx, page, errors = open_page(browser, port, mock, mobile=True)
    page.fill("#lead-email", "Ada@Gmail.com")
    page.click('[data-verify="email"] [data-v-start]')
    page.wait_for_selector('[data-verify="email"] [data-v-panel]:not([hidden])')
    starts = mock.count("/verify/email/start")
    page.goto(page.url)            # the phone threw the tab away; it reloads with empty fields
    page.wait_for_load_state("networkidle")
    check(page.input_value("#lead-email") == "Ada@Gmail.com", "empty email field refilled from the saved value")
    check(page.is_visible('[data-verify="email"] [data-v-panel]'), "waiting panel back without sending again")
    mock.email_confirmed = True
    page.wait_for_selector('[data-verify="email"] [data-v-ok]:not([hidden])', timeout=6000)
    check(mock.count("/verify/email/start") == starts, "no second link sent after the reload")
    page.locator('[data-verify="email"]').scroll_into_view_if_needed()
    shot(page, "discard-restored", '[data-verify="email"]')
    page.fill("#lead-phone", "0803 508 3260")
    page.click('[data-verify="phone"] [data-v-start]')
    page.wait_for_selector('[data-verify="phone"] [data-v-panel]:not([hidden])')
    page.keyboard.type("123456")
    page.wait_for_selector('[data-verify="phone"] [data-v-ok]:not([hidden])', timeout=5000)
    sends = mock.count("/verify/phone/start")
    page.fill("#lead-phone", "0803 508 326")
    check(page.is_hidden('[data-verify="phone"] [data-v-ok]'), "editing the number un-confirms it")
    page.fill("#lead-phone", "0803 508 3260")
    check(page.is_visible('[data-verify="phone"] [data-v-ok]') and mock.count("/verify/phone/start") == sends,
          "typing the confirmed number back restores it, no new code")
    check(not errors, f"no page errors {errors}")
    ctx.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default=str(ROOT / "tests" / "shots"))
    args = ap.parse_args()
    shot = Shots(args.shots)
    httpd, port = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for scenario in (phone_full, desktop_edges, old_api, live_site, layout_desktop, limits, refusals, tab_discard):
            try:
                scenario(browser, port, shot)
            except Exception as e:  # a timeout is a failure, not a crash of the whole run
                check(False, f"{scenario.__name__} crashed: {e}")
        browser.close()
    httpd.shutdown()
    print(f"\n{len(PASSES)} passed, {len(FAILS)} failed")
    for f in FAILS:
        print("  FAIL", f)
    sys.exit(1 if FAILS else 0)


if __name__ == "__main__":
    main()
