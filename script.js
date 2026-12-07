// The staging copy of the site (staging/build.sh sets window.NDY_STAGING) must never write to the
// sales Sheet or tell Meta about a lead: test sign-ups would pollute both. It still talks to the
// staging app, which is the point of it.
const NDY_STAGING = typeof window !== "undefined" && window.NDY_STAGING === true;

const SHEETS_WEB_APP_URL =
  "https://script.google.com/macros/s/AKfycbyGBXy3bwitRJQbPUbgDOUrdnjSdMdQy8WhsyFw-gBZBJvNmezr4jYylcze_EK_toGZ/exec";

/* Total early-access places. Used only as the no-JS / offline fallback —
   the live number comes from the Apps Script "spots" endpoint. Keep it
   in step with TOTAL_SPOTS in google-apps-script.gs. */
const TOTAL_SPOTS = 100;

const yearEl = document.getElementById("yr");
if (yearEl) yearEl.textContent = new Date().getFullYear();

const nav = document.getElementById("nav");
const burger = document.getElementById("burger");
const navLinks = document.getElementById("nav-links");

if (nav && !document.body.classList.contains("form-page")) {
  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 20);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

if (burger && navLinks) {
  burger.addEventListener("click", () => {
    const open = navLinks.classList.toggle("open");
    burger.setAttribute("aria-expanded", String(open));
  });
  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.classList.remove("open");
      burger.setAttribute("aria-expanded", "false");
    });
  });
}

const revealItems = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const delay = Number(entry.target.dataset.revealDelay || 0);
        window.setTimeout(() => entry.target.classList.add("in"), delay);
        revealObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );
  revealItems.forEach((item) => revealObserver.observe(item));
} else {
  revealItems.forEach((item) => item.classList.add("in"));
}

/* ===================================================================
   ROTATING HERO SCENES
   -------------------------------------------------------------------
   One client, three moments a photographer could be re-booked for. The
   picture and the WhatsApp message change together every 12 seconds.

   The message does not just swap text: the bubble shows a typing indicator
   first, then the new message lands. That beat is the whole point — it reads
   as a message arriving rather than a carousel advancing, which is exactly
   what the product does.
   =================================================================== */

/* The teal stays fixed on "to another photographer?" — the question is the
   line that has to land, and moving the colour off it every 12 seconds took
   the emphasis away from it. Each scene still carries an `accent` index, so
   flipping this back to true restores the rotation. */
const ROTATE_ACCENT = false;

const SCENES = [
  {
    key: "cake",
    tag: "His birthday is coming up",
    msg: "Hi Amaka! 🎂 Your son\u2019s birthday is coming up. Would you like to book a birthday shoot to celebrate?",
    time: "Sent automatically · 9:02 AM",
    accent: 2,
  },
  {
    // Zainab, not Amaka: this is a Northern/Hausa ceremony, and an Igbo name
    // on it would read wrong to the audience this page is for. The three
    // scenes are three clients on one photographer's list, which is closer to
    // how the product is actually used.
    key: "wedding",
    tag: "One year on today",
    msg: "Hi Zainab! ❤️ It\u2019s almost a year since we shot your wedding. Would you like to book an anniversary shoot to celebrate?",
    time: "Sent automatically · 8:15 AM",
    accent: 0,
  },
  {
    // The picture is the maternity session already shot; the message is the
    // next booking it leads to. Newborn sessions happen in the first two
    // weeks — exactly the window a photographer misses without tracking.
    key: "maternity",
    tag: "Baby has arrived",
    msg: "Hi Amaka! 🤍 Congratulations on your baby! Newborn shoots are best in the first two weeks — shall we book yours?",
    time: "Sent automatically · 8:40 AM",
    accent: 1,
  },
];

(function heroScenes() {
  const frame = document.querySelector(".portrait-frame");
  const scenes = Array.from(document.querySelectorAll(".portrait-frame .scene"));
  const body = document.querySelector(".wa-body");
  const msgEl = document.querySelector("[data-wa-msg]");
  const timeEl = document.querySelector("[data-wa-time]");
  const tagWrap = document.querySelector(".frame-tag");
  const tagEl = document.querySelector("[data-frame-tag]");
  const dots = Array.from(document.querySelectorAll(".scene-dots button"));
  if (scenes.length < 2 || !body || !msgEl) return;

  const HOLD = 12000;      // how long each scene rests
  const TYPING = 1100;     // how long the dots show before the message lands
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  let index = 0;
  let timer = null;
  let chain = [];

  const clearChain = () => {
    chain.forEach(window.clearTimeout);
    chain = [];
  };
  const later = (fn, ms) => chain.push(window.setTimeout(fn, ms));

  function show(next) {
    if (next === index) return;
    const from = scenes[index];
    const to = scenes[next];
    index = next;

    // picture: cross-fade, outgoing drifting further in as it leaves
    from.classList.remove("is-on");
    from.classList.add("is-out");
    to.classList.remove("is-out");
    to.classList.add("is-on");
    later(() => from.classList.remove("is-out"), 1600);

    dots.forEach((d, i) =>
      i === next ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")
    );

    const scene = SCENES[next] || SCENES[0];

    if (ROTATE_ACCENT) {
      const parts = document.querySelectorAll(".hero-title [data-hl]");
      parts.forEach((el, i) =>
        el.classList.toggle("ink-teal", i === (SCENES[next] || {}).accent)
      );
    }

    if (tagWrap && tagEl) {
      tagWrap.classList.add("is-swapping");
      later(() => {
        tagEl.textContent = scene.tag;
        tagWrap.classList.remove("is-swapping");
      }, 460);
    }

    if (reduce.matches) {
      msgEl.textContent = scene.msg;
      if (timeEl) timeEl.textContent = scene.time;
      return;
    }

    // typing dots, then the message lands
    clearChainMessagesOnly();
    body.classList.add("is-typing");
    later(() => {
      body.classList.remove("is-typing");
      body.classList.add("is-arriving");
      msgEl.textContent = scene.msg;
      if (timeEl) timeEl.textContent = scene.time;
      // next frame, so the browser paints the hidden state before releasing it
      requestAnimationFrame(() =>
        requestAnimationFrame(() => body.classList.remove("is-arriving"))
      );
    }, TYPING);
  }

  function clearChainMessagesOnly() {
    body.classList.remove("is-typing", "is-arriving");
  }

  const advance = () => show((index + 1) % scenes.length);

  function start() {
    stop();
    timer = window.setInterval(advance, HOLD);
  }
  function stop() {
    if (timer) window.clearInterval(timer);
    timer = null;
  }

  dots.forEach((d, i) =>
    d.addEventListener("click", () => {
      show(i);
      start();          // a manual pick resets the clock rather than cutting it short
    })
  );

  // Nothing rotates while the tab is hidden: the timer would keep firing into
  // a page nobody is looking at, and the viewer would return mid-transition.
  document.addEventListener("visibilitychange", () =>
    document.visibilityState === "hidden" ? stop() : start()
  );

  // Pause on hover so someone reading the message is not interrupted by it
  // changing under them.
  if (frame) {
    const card = document.querySelector(".wa-float");
    [frame, card].filter(Boolean).forEach((el) => {
      el.addEventListener("mouseenter", stop);
      el.addEventListener("mouseleave", start);
    });
  }

  if (!reduce.matches) start();
  reduce.addEventListener("change", () => (reduce.matches ? stop() : start()));
})();

/* ===================================================================
   ATTRIBUTION
   =================================================================== */

function parseHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/* Which channel a visit came from. `source` is utm_source when the link carried one, otherwise
   the referring host. `medium` is utm_medium.

   Paid traffic is told apart by its MEDIUM, not its source: our Meta link ads are tagged
   utm_source=meta&utm_medium=paid, and "meta" matches none of the social words, so until
   2026-12-07 every ad visit and every ad sign-up was filed as "referral".

   Host checks are anchored. "t.co" used to be a bare substring test, so chatgpt.com (chatgp-T.CO-m)
   was counted as Twitter, and a bare "ig" would match any host containing those two letters. */
function bucketFromSource(source, medium) {
  const s = String(source || "").toLowerCase();
  const m = String(medium || "").toLowerCase();
  if (!s || s === "direct") return "direct";
  const paid = /^(paid|cpc|ppc|paid[_-]?social|ads?)$/.test(m);
  const meta = /meta|facebook|instagram|^fb$|^ig$/.test(s);
  if (paid && meta) return "meta ads";
  if (paid) return "paid other";
  if (/chatgpt|openai|perplexity|claude\.ai|gemini|copilot/.test(s)) return "ai assistant";
  if (/instagram/.test(s) || s === "ig") return "instagram";
  if (/facebook/.test(s) || s === "fb" || /(^|\.)fb\.(com|me)$/.test(s)) return "facebook";
  if (/whatsapp|(^|\.)wa\.me$/.test(s)) return "whatsapp";
  if (s === "t.co" || /twitter/.test(s) || /(^|\.)x\.com$/.test(s)) return "twitter";
  if (/tiktok/.test(s)) return "tiktok";
  if (/youtube/.test(s)) return "youtube";
  if (/google|bing|duckduckgo|yahoo|ecosia/.test(s)) return "search";
  return "referral";
}

/* Our own pages. A visitor clicking from the homepage to the form arrives with
   referrer www.ndylens.com, which says nothing about where they came from. */
function isOwnHost(host) {
  const h = String(host || "").toLowerCase();
  return !!h && (h === window.location.hostname.replace(/^www\./, "") || /(^|\.)ndylens\.com$/.test(h));
}

function currentTouch() {
  const params = new URLSearchParams(window.location.search);
  const utmSource = params.get("utm_source") || "";
  const utmMedium = params.get("utm_medium") || "";
  const refHost = parseHost(document.referrer);
  return {
    sourceBucket: bucketFromSource(utmSource || refHost, utmMedium),
    sourceDetail: utmSource || refHost || "direct",
    utmSource,
    utmMedium,
    utmCampaign: params.get("utm_campaign") || "",
    utmContent: params.get("utm_content") || "",
    utmTerm: params.get("utm_term") || "",
    referrer: document.referrer || "",
    landingPage: window.location.href,
    // A click from one of our own pages to another, with no campaign tag on the link.
    internal: !utmSource && isOwnHost(refHost),
  };
}

/* Re-derive the bucket from what a stored touch recorded. Browsers still hold first touches saved
   by the old rules (a Meta ad visit stored as "referral"), and this puts them in the right place. */
function rebucket(t) {
  if (!t) return t;
  return Object.assign({}, t, { sourceBucket: bucketFromSource(t.utmSource || t.sourceDetail, t.utmMedium) });
}

function readTouch(store, key) {
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeTouch(store, key, t) {
  try {
    store.setItem(key, JSON.stringify(t));
  } catch {
    /* blocked storage: the current page's touch is still used */
  }
}

/* A stored touch that only says "came from our own site" is not a source. Until 2026-12-07 the
   first touch was saved at the moment of SUBMITTING, so anyone who read the homepage and then
   opened the form was saved as "ndylens.com" (55 of the first 96 applications). */
/* A touch that names a real source: a tagged link or another site. "direct" is a valid first
   touch, but it must never REPLACE a source within a visit: a reload, a typed address or an in-app
   browser that drops the referrer would otherwise wipe out the ad click that started the visit. */
function hasSource(t) {
  return isUsefulTouch(t) && !!t.sourceDetail && t.sourceDetail !== "direct";
}

function isUsefulTouch(t) {
  if (!t) return false;
  if (t.internal) return false;
  return !(!t.utmSource && isOwnHost(t.sourceDetail));
}

/* Run on EVERY page load, before anything is sent:
   - first touch (localStorage): where this visitor came from the very first time; kept forever.
   - entry touch (sessionStorage): where THIS visit came from. Set on the first page of a visit,
     and replaced only by a page that brings a genuinely new source (a tagged link or another
     site), so clicking around our own pages never overwrites an ad click.
   A visit that has no real source (typed address, bookmark) still counts as direct. */
function recordTouches() {
  const t = currentTouch();
  if (!readTouch(sessionStorage, "ndy_entry_touch") || hasSource(t)) {
    writeTouch(sessionStorage, "ndy_entry_touch", t);
  }
  const entry = readTouch(sessionStorage, "ndy_entry_touch") || t;
  const first = readTouch(localStorage, "ndy_first_touch");
  if (isUsefulTouch(first)) return;
  if (isUsefulTouch(entry)) writeTouch(localStorage, "ndy_first_touch", entry);
  else {
    // No source at all (typed address, bookmark, or an old "ndylens.com" record): plain direct.
    writeTouch(localStorage, "ndy_first_touch",
      Object.assign({}, entry, { sourceBucket: "direct", sourceDetail: "direct", internal: false }));
  }
}

function getLeadAttribution() {
  const now = currentTouch();
  const entry = readTouch(sessionStorage, "ndy_entry_touch");
  const lastTouch = rebucket(hasSource(now) || !entry ? now : entry);
  const first = readTouch(localStorage, "ndy_first_touch");
  const firstTouch = rebucket(first || lastTouch);
  return { firstTouch, lastTouch };
}

recordTouches();

/* ===================================================================
   FUNNEL TRACKING
   -------------------------------------------------------------------
   No cookies, no third party, no personal data — a random session id
   plus a random visitor id in the browser's own storage. Events are
   queued and flushed in batches so a busy day doesn't spend the Apps
   Script execution quota one request at a time.

   Nothing here is allowed to throw: tracking must never break the page
   or block a form submission.
   =================================================================== */

const Track = (function () {
  const QUEUE = [];
  const FLUSH_MS = 4000;
  let flushTimer = null;
  let started = false;

  function rid() {
    return (
      Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
    );
  }

  function readStore(store, key) {
    try {
      return store.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStore(store, key, value) {
    try {
      store.setItem(key, value);
    } catch {
      /* private mode, blocked storage — carry on without persistence */
    }
  }

  let isNewVisitor = false;
  let visitorId = readStore(localStorage, "ndy_vid");
  if (!visitorId) {
    visitorId = rid();
    isNewVisitor = true;
    writeStore(localStorage, "ndy_vid", visitorId);
  }

  let sessionId = readStore(sessionStorage, "ndy_sid");
  if (!sessionId) {
    sessionId = rid();
    writeStore(sessionStorage, "ndy_sid", sessionId);
  }

  function device() {
    const w = window.innerWidth || 0;
    if (w < 640) return "mobile";
    if (w < 1024) return "tablet";
    return "desktop";
  }

  function context() {
    const a = getLeadAttribution();
    const t = a.lastTouch;
    const first = a.firstTouch;
    // sourceBucket/sourceDetail are FIRST touch, from localStorage, so every
    // event a visitor ever fires is attributed to where they originally came
    // from. The utm* and lastTouch* fields are where THIS visit came from (the
    // first page of the visit, not the page the event fired on, so walking from
    // the homepage to the form keeps the ad click). first touch answers "which
    // channel found this person", last touch "which channel brought them back today".
    return {
      sessionId,
      visitorId,
      isNewVisitor: isNewVisitor ? "yes" : "no",
      page: window.location.pathname.replace(/\/$/, "") || "/",
      host: window.location.hostname,
      sourceBucket: first.sourceBucket || t.sourceBucket,
      sourceDetail: first.sourceDetail || t.sourceDetail,
      utmSource: t.utmSource,
      utmMedium: t.utmMedium,
      utmCampaign: t.utmCampaign,
      utmContent: t.utmContent || "",   // the ad's name on our Meta link ads
      referrer: document.referrer || "",
      device: device(),
      viewport: (window.innerWidth || 0) + "x" + (window.innerHeight || 0),
      lastTouchBucket: t.sourceBucket,
      lastTouchDetail: t.sourceDetail,
      firstTouchUtmSource: first.utmSource || "",
      firstTouchUtmMedium: first.utmMedium || "",
      firstTouchUtmCampaign: first.utmCampaign || "",
      landingPage: first.landingPage || "",
    };
  }

  function flush(useBeacon) {
    if (!QUEUE.length) return;
    const batch = QUEUE.splice(0, QUEUE.length);
    if (NDY_STAGING) return; // no visit events from the staging copy
    const body = JSON.stringify({ type: "events", batch });

    try {
      if (useBeacon && navigator.sendBeacon) {
        // text/plain keeps this a "simple" request, so no CORS preflight —
        // which Apps Script cannot answer.
        const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
        if (navigator.sendBeacon(SHEETS_WEB_APP_URL, blob)) return;
      }
      fetch(SHEETS_WEB_APP_URL, {
        method: "POST",
        mode: "no-cors",
        keepalive: true,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body,
      }).catch(() => {});
    } catch {
      /* swallow — analytics is never worth an error */
    }
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = window.setTimeout(() => {
      flushTimer = null;
      flush(false);
    }, FLUSH_MS);
  }

  function send(event, detail, immediate) {
    try {
      QUEUE.push(
        Object.assign({ timestamp: new Date().toISOString(), event }, context(), {
          detail: detail === undefined ? "" : detail,
        })
      );
      // Anything that signals intent goes out immediately; the rest waits.
      if (immediate) {
        flush(immediate === "beacon");
      } else if (event === "form_submit_ok" || event === "form_submit_error") {
        flush(false);
      } else {
        scheduleFlush();
      }
    } catch {}
  }

  function start() {
    if (started) return;
    started = true;

    // Flush whatever is queued when the page goes away.
    window.addEventListener("pagehide", () => flush(true));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush(true);
    });
  }

  return { send, start, flush, sessionId, visitorId };
})();

Track.start();
Track.send("page_view", document.title);

/* ── CTA clicks ─────────────────────────────────────────────────────
   Anything that points at the application, plus anything explicitly
   tagged with data-track-cta. */
document.addEventListener(
  "click",
  (event) => {
    const link = event.target.closest("a,button");
    if (!link) return;

    const tagged = link.getAttribute("data-track-cta");
    const href = link.getAttribute("href") || "";

    if (tagged) {
      Track.send("cta_click", tagged);
      return;
    }
    if (/early-access\.html/.test(href)) {
      const label = (link.textContent || "").trim().slice(0, 60);
      const section = link.closest("section");
      // Links inside a blog article are named after the article, so the
      // Events sheet shows which posts send people to the application.
      const where = link.closest("article.post")
        ? "blog" + window.location.pathname.replace(/^\/blog/, "").replace(/\/$/, "")
        : section && section.className.split(" ")[0];
      Track.send("cta_click", (where || "page") + " · " + label);
    } else if (/app\.ndylens\.com/.test(href)) {
      Track.send("cta_click", "sign-in");
    }
  },
  true
);

/* ── Scroll depth, on EVERY page ────────────────────────────────────
   Tells you how far people actually get before they leave.

   This block used to be wrapped in `if (!form-page)`, which quietly meant
   the one page the ads send everyone to was the one page nobody was
   watching. Two days of paid traffic duly reported "0 of 581 scrolled" —
   not because nobody scrolled, but because nothing was measuring. A sensor
   that is switched off reads EXACTLY like a visitor who did nothing, and
   that is the most expensive kind of wrong: it points the fix at the page
   when the problem might be the ad, or the other way round. */
let maxScrollPct = 0;

(() => {
  const marks = [25, 50, 75, 100];
  const hit = {};
  let ticking = false;

  const measure = () => {
    ticking = false;
    const doc = document.documentElement;
    const scrollable = doc.scrollHeight - window.innerHeight;
    if (scrollable <= 0) return;
    const pct = Math.min(100, Math.round((window.scrollY / scrollable) * 100));
    if (pct > maxScrollPct) maxScrollPct = pct;
    marks.forEach((m) => {
      if (pct >= m && !hit[m]) {
        hit[m] = true;
        Track.send("scroll_depth", m + "%");
      }
    });
  };

  window.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(measure);
    },
    { passive: true }
  );
})();

/* ── Time actually spent on the page ────────────────────────────────
   The missing sensor. Without it, someone who bounced in two seconds and
   someone who read the whole pitch and decided against it leave an
   IDENTICAL record — one page_view and nothing after it — and those two
   need opposite fixes (change the ad vs change the page). The site has
   never been able to tell them apart.

   VISIBLE time, not wall-clock. Nearly all of this traffic arrives in the
   Instagram/Facebook in-app browser, where people flick back to the feed
   constantly; a plain setTimeout would happily count a page parked in the
   background as reading. The clock stops whenever the page is hidden and
   resumes when it comes back.

   Two shapes on purpose. The marks fire as they are passed, so even if the
   exit beacon is dropped there is still evidence of how long someone
   stayed; page_exit then carries the exact seconds and how far they got. */
(() => {
  const MARKS = [10, 30, 60, 120];
  let visibleMs = 0;
  let since = document.visibilityState === "visible" ? performance.now() : null;
  let next = 0;
  let timer = null;

  const seconds = () =>
    Math.round(
      (visibleMs + (since === null ? 0 : performance.now() - since)) / 1000
    );

  const tick = () => {
    timer = null;
    while (next < MARKS.length && seconds() >= MARKS[next]) {
      Track.send("page_engaged", MARKS[next] + "s");
      next++;
    }
    arm();
  };

  // Only ever one pending timer, and none at all once the last mark is past
  // or while the page is hidden — otherwise a long session in a background
  // tab wakes up once a second forever for nothing.
  const arm = () => {
    if (timer !== null || next >= MARKS.length || since === null) return;
    timer = window.setTimeout(tick, 1000);
  };
  arm();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (since !== null) {
        visibleMs += performance.now() - since;
        since = null;
      }
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    } else if (since === null) {
      since = performance.now();
      arm();
    }
  });

  // One row per visit carrying the real figures. pagehide is the only
  // "leaving" event the mobile in-app browsers fire reliably, and it can
  // fire more than once, so this sends at most once.
  //
  // Deliberately NOT also sent on visibilitychange→hidden: on a phone that
  // fires every time someone switches app, so the dwell figure would be
  // frozen at the first interruption rather than the real total. The marks
  // above are the safety net if a pagehide beacon is ever lost; Track's own
  // visibilitychange handler already flushes them.
  let sent = false;
  window.addEventListener("pagehide", () => {
    if (sent) return;
    sent = true;
    Track.send(
      "page_exit",
      seconds() + "s · " + maxScrollPct + "% scrolled",
      "beacon"
    );
  });
})();

/* ===================================================================
   LIVE SPOTS COUNTER
   JSONP, because Apps Script /exec redirects and that breaks a plain
   cross-origin fetch from a static host like GitHub Pages.
   =================================================================== */

function renderSpots(data) {
  const nodes = document.querySelectorAll("[data-spots]");
  if (!nodes.length) return;

  nodes.forEach((node) => {
    const style = node.getAttribute("data-spots");
    let text;

    if (data.soldOut) {
      text =
        style === "long"
          ? "All " + data.total + " early-access spots have been taken."
          : "All " + data.total + " spots taken";
    } else if (style === "long") {
      text =
        data.remaining +
        " of " +
        data.total +
        " early-access spots still available.";
    } else {
      text = data.remaining + " of " + data.total + " spots left";
    }

    node.textContent = text;
    node.setAttribute("data-spots-live", "true");
  });

  document.querySelectorAll("[data-spots-bar]").forEach((bar) => {
    const filled = Math.round((data.taken / data.total) * 100);
    bar.setAttribute("data-spots-live", "true");
    bar.setAttribute("aria-valuenow", String(data.taken));
    bar.setAttribute("aria-valuemax", String(data.total));
    // Set the width after the reveal so the fill animates from zero.
    window.requestAnimationFrame(() =>
      bar.style.setProperty("--fill", filled + "%")
    );
  });

  if (data.soldOut) document.body.classList.add("spots-sold-out");
}

async function fetchSpots() {
  if (!document.querySelector("[data-spots]")) return;

  // A plain cross-origin fetch, not JSONP. Apps Script used to need the
  // script-tag trick because its /exec redirect broke CORS, but the redirect
  // now carries `access-control-allow-origin: *` on both hops — verified
  // against this deployment from a real browser. fetch gives real error
  // handling and an abortable timeout, neither of which JSONP can offer.
  //
  // The timeout matters: Apps Script cold-starts, and the first request after
  // an idle period can hang for 20s+. Better to give up and leave the
  // hardcoded fallback text than to leave the counter pending forever.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(
      SHEETS_WEB_APP_URL + "?action=spots&_=" + Date.now(),
      { signal: controller.signal }
    );
    if (!response.ok) return;
    const data = await response.json();
    if (data && data.ok) renderSpots(data);
  } catch {
    // Aborted, offline, or the endpoint is down. The fallback text in the
    // markup stays exactly as it is, so the page never shows a blank count.
  } finally {
    window.clearTimeout(timer);
  }
}

fetchSpots();

/* ===================================================================
   EARLY-ACCESS FORM
   =================================================================== */

/* ── Straight into setup: the form's answers become the studio ─────────────
   The Sheet stays the sales team's record. After it succeeds, the same answers
   also go to the NDYLens app, which hands back a one-time code. The "Set up my
   studio now" button carries that code, so after Google sign-in the setup
   screen opens already filled in and nothing is typed twice.

   Off on the live site until the app side is live there: only a visit with
   ?ndyenv=staging turns it on (and it sticks for that tab). If the app cannot
   be reached the visitor sees exactly the old confirmation, nothing worse. */
const NDY_APP = (function () {
  const ENVS = {
    staging: {
      api: "https://ndylens-api-staging-157638103135.europe-west1.run.app",
      app: "https://ndylens-frontend-staging-157638103135.europe-west1.run.app",
    },
    production: null, // switch on once the sign-up handoff is live in the app
  };
  let env = null;
  try {
    env = new URLSearchParams(window.location.search).get("ndyenv") || sessionStorage.getItem("ndyenv");
    if (env) sessionStorage.setItem("ndyenv", env);
  } catch {
    /* private mode: query string only */
  }
  return ENVS[env || "production"] || null;
})();

/* "@ade.lens", "ade.lens", "instagram.com/ade.lens/" and a full URL all mean the same account.
   Kept as the bare handle so the team can search it and the app can link it. */
function cleanInstagram(raw) {
  let v = String(raw || "").trim();
  const m = v.match(/instagram\.com\/([^/?#\s]+)/i);
  if (m) v = m[1];
  return v.replace(/^@+/, "").replace(/\/+$/, "").trim().slice(0, 60);
}

async function startStudioSetup(payload, honeypot) {
  if (!NDY_APP) return null;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? window.setTimeout(() => ctrl.abort(), 8000) : null;
  try {
    const res = await fetch(NDY_APP.api + "/api/v1/signup/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: payload.firstName,
        lastName: payload.lastName,
        email: payload.email,
        phoneNumber: payload.phoneNumber,
        businessName: payload.businessName,
        instagram: payload.instagram,
        city: payload.businessLocation,
        photographyType: payload.photographyType,
        website: honeypot,
      }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.code) return null;
    // The visitor id rides along so the app's steps (link opened, Google, studio created) join this
    // visit's own events: one person, read end to end.
    const v = Track.visitorId ? "&v=" + encodeURIComponent(Track.visitorId) : "";
    return {
      url: NDY_APP.app + "/?signup=" + encodeURIComponent(data.code) + v,
      signIn: NDY_APP.app + "/",
      returning: !!data.returning,
      hasStudio: !!data.has_studio,
    };
  } catch {
    return null;
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

// Never throws: it runs after the Sheet write succeeded, inside the block whose catch would
// otherwise send the application to the Sheet a second time.
// `pending` is the startStudioSetup promise, started alongside the Sheet write so the button does
// not wait for the Sheet's cold start AND the app one after the other.
async function offerSetup(payload, pending) {
  try {
    showSetupButton(await pending, payload.firstName);
  } catch {
    /* the old confirmation stays on screen */
  }
}

// What the visitor sees after submitting, when the app handoff is on (UX panel, 2026-12-07).
// Honest about a repeat: studios are public businesses, so "you have signed up before" hides nothing
// and saves a real person from wondering. No "free", no "3 minutes": plans are paid, and the time
// has never been measured.
function setupCopy(setup, firstName) {
  const name = firstName ? ", " + firstName : "";
  if (setup.hasStudio) {
    return {
      lines: ["Welcome back" + name + ". You already have a studio on NDYLens.",
              "Sign in with the Google account you used to open it."],
      button: "Sign in", href: setup.signIn, small: "",
    };
  }
  if (setup.returning) {
    return {
      lines: ["Welcome back" + name + ". You have signed up before.",
              "Tap below to carry on setting up your studio. We have also emailed you the link again."],
      button: "Set up my studio", href: setup.url, small: "Takes a few minutes. You can pause anytime.",
    };
  }
  return {
    lines: ["Thanks" + name + ". Your studio is ready to set up.",
            "Tap below and sign in with Google. We have filled in what you told us."],
    button: "Set up my studio", href: setup.url,
    small: "Takes a few minutes. You can pause anytime. We have also emailed you this link.",
  };
}

function showSetupButton(setup, firstName) {
  if (!leadStatus || !setup || !setup.url) return;
  const c = setupCopy(setup, firstName);
  leadStatus.textContent = "";
  leadStatus.className = "form-status ok";
  c.lines.forEach((line, i) => {
    const p = document.createElement("p");
    p.style.margin = i === c.lines.length - 1 ? "0 0 12px" : "0 0 6px";
    if (i === 0) p.style.fontWeight = "600";
    p.textContent = line;
    leadStatus.append(p);
  });
  const a = document.createElement("a");
  a.className = "btn btn-primary full";
  a.href = c.href;
  a.id = "setup-studio";
  a.innerHTML = c.button + ' <span class="arr">→</span>';
  const kind = setup.hasStudio ? "has-studio" : setup.returning ? "returning" : "new";
  a.addEventListener("click", () => Track.send("setup_handoff_click", kind, true));
  leadStatus.append(a);
  if (c.small) {
    const s = document.createElement("p");
    s.style.margin = "10px 0 0";
    s.style.fontSize = "13px";
    s.style.opacity = "0.75";
    s.textContent = c.small;
    leadStatus.append(s);
  }
  if (leadSubmit) leadSubmit.hidden = true; // one button, not two: the application is already in
}

const leadForm = document.getElementById("lead-form");
const leadSubmit = document.getElementById("lead-submit");
const leadStatus = document.getElementById("lead-status");

function setLeadStatus(message, kind = "") {
  if (!leadStatus) return;
  leadStatus.textContent = message;
  leadStatus.className = `form-status${kind ? ` ${kind}` : ""}`;
}

let formStarted = false;
let formSubmitted = false;
let abandonReported = false;
let furthestStep = 0;

if (leadForm) {
  Track.send("form_view", "early-access");

  const fieldsets = Array.from(leadForm.querySelectorAll("fieldset"));

  const stepOf = (el) => {
    const fs = el.closest("fieldset");
    const idx = fieldsets.indexOf(fs);
    return idx === -1 ? 0 : idx + 1;
  };

  // First real interaction with any field = the form was started.
  const markStarted = (event) => {
    if (formStarted) return;
    if (!event.target.matches("input,select,textarea")) return;
    if (event.target.classList.contains("hpot")) return;
    formStarted = true;
    Track.send("form_start", "field: " + (event.target.name || "unknown"));

    // Meta gets the same moment as a custom event. While applications are still a
    // trickle, a Leads campaign has almost nothing to learn from - a handful of Lead
    // events a week is below what the algorithm needs - so FormStart gives it a far
    // more frequent upper-funnel signal pointing at the same intent.
    //
    // Hooked HERE rather than on its own input listener, so it inherits the two
    // guards this handler already has: it cannot fire twice, and it never fires for
    // the honeypot field - which only a bot ever touches, and which would otherwise
    // teach Meta that bots are the audience to find.
    try {
      if (typeof window.fbq === "function") window.fbq("trackCustom", "FormStart");
    } catch {
      /* analytics is never worth breaking the form over */
    }
  };
  leadForm.addEventListener("input", markStarted, true);
  leadForm.addEventListener("change", markStarted, true);

  // How far down the form people get.
  leadForm.addEventListener(
    "focusin",
    (event) => {
      const step = stepOf(event.target);
      if (step > furthestStep) {
        furthestStep = step;
        Track.send("form_step", "step " + step + " of " + fieldsets.length);
      }
    },
    true
  );

  // Which fields were left empty when someone gives up.
  const emptyRequiredFields = () => {
    const missing = [];
    leadForm.querySelectorAll("[required]").forEach((field) => {
      if (!String(field.value || "").trim()) missing.push(field.name);
    });
    return missing;
  };

  const reportAbandon = () => {
    if (!formStarted || formSubmitted || abandonReported) return;
    abandonReported = true;
    // Sent with an immediate beacon flush — the page is going away, and
    // Track's own pagehide flush has already run by this point.
    Track.send(
      "form_abandon",
      {
        furthestStep,
        totalSteps: fieldsets.length,
        missing: emptyRequiredFields().slice(0, 12),
      },
      "beacon"
    );
  };

  window.addEventListener("pagehide", reportAbandon);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") reportAbandon();
  });
}

/* ── The forced-choice question ────────────────────────────────────────────────
   "What would you most like NDYLens to help you with?" is a multi-select, and a
   multi-select cannot rank anything: people tick four or five, so it reports what
   they recognise rather than what they would pay for. This asks them to spend their
   one choice, and offers only what they already ticked, so it reads as a follow-up
   instead of a second shopping list.

   Rules:
     0 ticked  → hidden, nothing to answer
     1 ticked  → hidden, and that single need IS the answer (see the submit handler);
                 asking someone to pick one of one is noise
     2+ ticked → shown, one radio per ticked option, and required by the handler

   Re-rendered on every change so unticking an option removes it here too, and a
   selection that is still valid survives the re-render.                            */
const topNeedGroup = document.getElementById("top-need-group");
const topNeedLabel = document.getElementById("top-need-label");
const topNeedOptions = document.getElementById("top-need-options");

function checkedNeeds() {
  if (!leadForm) return [];
  return Array.from(
    leadForm.querySelectorAll('input[name="needs"]:checked')
  ).map((box) => box.value);
}

function renderTopNeed() {
  if (!topNeedGroup || !topNeedOptions || !topNeedLabel) return;
  const needs = checkedNeeds();

  // Remember the current pick so re-rendering does not silently clear a valid answer.
  const previous = String(
    (leadForm.querySelector('input[name="topNeed"]:checked') || {}).value || ""
  );

  if (needs.length < 2) {
    topNeedGroup.hidden = true;
    topNeedOptions.replaceChildren();
    return;
  }

  topNeedLabel.textContent =
    "You picked " + needs.length +
    ". If you could only have one of them on day one, which would it be?*";

  topNeedOptions.replaceChildren(
    ...needs.map((value) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "topNeed";
      input.value = value;
      if (value === previous) input.checked = true;
      label.append(input, document.createTextNode(" " + value));
      return label;
    })
  );
  topNeedGroup.hidden = false;
}

if (leadForm) {
  leadForm.addEventListener("change", (event) => {
    if (event.target && event.target.name === "needs") renderTopNeed();
  });
  renderTopNeed();   // in case a browser restored ticked boxes on a back-navigation
}

if (leadForm && leadSubmit) {
  leadForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const formData = new FormData(leadForm);
    if (String(formData.get("website") || "").trim()) {
      leadForm.reset();
      return;
    }

    Track.send("form_submit_attempt", "");

    if (!leadForm.reportValidity()) {
      const firstInvalid = leadForm.querySelector(":invalid");
      Track.send(
        "form_validation_fail",
        firstInvalid ? firstInvalid.name || firstInvalid.id : "unknown"
      );
      return;
    }

    const needs = formData.getAll("needs").map(String);
    if (!needs.length) {
      Track.send("form_validation_fail", "needs");
      setLeadStatus("Please select at least one way you would like NDYLens to help.", "err");
      return;
    }

    // With a single need there is no choice to make, so that need IS the answer and the
    // question was never shown. With two or more, the pick is required.
    const topNeed =
      needs.length === 1 ? needs[0] : String(formData.get("topNeed") || "");
    if (!topNeed) {
      Track.send("form_validation_fail", "topNeed");
      setLeadStatus("Please choose the one thing you would want first.", "err");
      if (topNeedOptions) {
        const first = topNeedOptions.querySelector("input");
        if (first) first.focus();
      }
      return;
    }

    const attribution = getLeadAttribution();
    const payload = {
      timestamp: new Date().toISOString(),
      firstName: String(formData.get("firstName") || "").trim(),
      lastName: String(formData.get("lastName") || "").trim(),
      phoneNumber: String(formData.get("phoneNumber") || "").trim(),
      email: String(formData.get("email") || "").trim(),
      businessName: String(formData.get("businessName") || "").trim(),
      instagram: cleanInstagram(formData.get("instagram")),
      businessLocation: String(formData.get("businessLocation") || "").trim(),
      businessAge: String(formData.get("businessAge") || ""),
      photographyType: formData.getAll("photographyType").map(String).join(", "),
      clientCount: String(formData.get("clientCount") || ""),
      currentWorkflow: String(formData.get("currentWorkflow") || ""),
      needs: needs.join(", "),
      topNeed: topNeed,
      interestLevel: String(formData.get("interestLevel") || ""),
      heardAbout: String(formData.get("heardAbout") || ""),
      message: needs.join(", "),
      pageUrl: window.location.href,
      sessionId: Track.sessionId,
      visitorId: Track.visitorId,
      status: "applied",
      sourceBucket: attribution.firstTouch.sourceBucket,
      sourceDetail: attribution.firstTouch.sourceDetail,
      firstTouchUtmSource: attribution.firstTouch.utmSource,
      firstTouchUtmMedium: attribution.firstTouch.utmMedium,
      firstTouchUtmCampaign: attribution.firstTouch.utmCampaign,
      lastTouchSourceBucket: attribution.lastTouch.sourceBucket,
      lastTouchSourceDetail: attribution.lastTouch.sourceDetail,
      lastTouchUtmSource: attribution.lastTouch.utmSource,
      lastTouchUtmMedium: attribution.lastTouch.utmMedium,
      lastTouchUtmCampaign: attribution.lastTouch.utmCampaign,
      lastTouchUtmContent: attribution.lastTouch.utmContent,
      lastTouchUtmTerm: attribution.lastTouch.utmTerm,
      referrer: attribution.lastTouch.referrer,
      landingPage: attribution.firstTouch.landingPage,
    };

    const previousLabel = leadSubmit.innerHTML;
    leadSubmit.disabled = true;
    leadSubmit.textContent = "Sending…";
    setLeadStatus("Sending your application…");

    // Apps Script cold-starts, and the first request after an idle period can
    // take 20-30 seconds. A status line frozen on "Sending…" for that long
    // reads as a hung page, so acknowledge the wait rather than leave them
    // guessing. Cleared in `finally` whichever way the request ends.
    const slowNotice = window.setTimeout(() => {
      setLeadStatus("Still sending — this can take a few seconds. Please don’t close the page.");
    }, 6000);

    const send = (mode) => NDY_STAGING ? Promise.resolve({ ok: true }) :
      fetch(SHEETS_WEB_APP_URL, {
        method: "POST",
        ...(mode ? { mode } : {}),
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });

    const succeed = () => {
      formSubmitted = true;
      Track.send("form_submit_ok", payload.photographyType || "(not stated)");

      // Tell Meta an application actually happened. This is the ONLY place it fires -
      // on a confirmed success, never on pressing the button - so a validation failure
      // or a dead request never counts as a lead.
      //
      // Why it matters: the pixel's PageView tells Meta that someone arrived, which it
      // can already see. It cannot tell Meta WHICH click became an application, so a
      // campaign has nothing to optimise toward except the cheapest possible tap. On
      // 16-17 Oct that produced 581 ad visitors and one application, while 147 organic
      // visitors produced nine. `Lead` is the signal that closes that loop.
      //
      // Guarded: an ad blocker (or Meta's script simply failing) must never take the
      // confirmation message down with it - fbq is absent far more often than not.
      const fireLead = () => {
        try {
          if (!NDY_STAGING && typeof window.fbq === "function") {
            window.fbq("track", "Lead", {
              content_name: "early-access",
              content_category: payload.photographyType || "(not stated)",
            });
          }
        } catch {
          /* analytics is never worth breaking a submission over */
        }
      };
      // A repeat is not a new lead (UX panel, 2026-12-07): counting it again teaches the ads that
      // people who re-submit are the audience. With the app handoff on we know, so wait for it;
      // if the app cannot be reached, count it as before.
      if (NDY_APP) {
        setupPending.then((r) => { if (!(r && (r.returning || r.hasStudio))) fireLead(); });
      } else {
        fireLead();
      }

      const inbox = payload.email ? " to " + payload.email : "";
      setLeadStatus(
        "Application received. We’ve sent a confirmation" + inbox +
          " — check your inbox, and your spam folder if it isn’t there. " +
          "The NDYLens team will follow up on WhatsApp or by email.",
        "ok"
      );
      leadForm.reset();
      fetchSpots(); // the counter just moved
    };
    const honeypot = String(formData.get("website") || "");
    const setupPending = startStudioSetup(payload, honeypot).catch(() => null);

    try {
      const response = await send();
      if (!response.ok) throw new Error("Primary request failed");
      succeed();
      await offerSetup(payload, setupPending);
    } catch {
      try {
        await send("no-cors");
        succeed();
        await offerSetup(payload, setupPending);
      } catch {
        Track.send("form_submit_error", "network");
        setLeadStatus("We couldn’t send your application. Please try again, or message us on WhatsApp at +234 803 069 9700.", "err");
      }
    } finally {
      window.clearTimeout(slowNotice);
      leadSubmit.disabled = false;
      leadSubmit.innerHTML = previousLabel;
    }
  });
}

/* ── Hero headline: the last phrase deletes itself and retypes ───────────────
   The question never changes. Only what the client is being lost TO does, and
   every phrase is one of the occasions NDYLens exists to catch, so the headline
   makes the argument instead of just moving.

   Three things keep it from being annoying. The page at rest shows the sentence
   exactly as written, and the effect only begins after a long first hold, so a
   screenshot or a quick visitor sees the real headline. The block's height is
   pinned to its tallest phrase, so nothing below it ever jumps. And it stops
   entirely when the tab is hidden or the hero is scrolled past. */
(function heroTypewriter() {
  const live  = document.querySelector('.hero-title [data-hl="2"] .type-live');
  const ask   = document.querySelector(".hero-ask");
  const title = document.querySelector(".hero-title");
  if (!live || !ask || !title) return;

  const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const FIRST = live.textContent.trim();
  const PHRASES = [
    FIRST,
    "at their next birthday?",
    "on their anniversary?",
    "when the baby arrives?",
    "for their next shoot?",
  ];
  // Never longer than what ships in the HTML, so the question can never take an
  // extra line on a narrow phone.
  const LONGEST = PHRASES.reduce((a, b) => (b.length > a.length ? b : a), "");

  // Paced to be read, not watched. A finished phrase sits for nearly five
   // seconds, which is long enough to read the whole headline and look away,
   // and the caret fades out while it rests so the hero is completely still
   // most of the time. One phrase every eight seconds or so, not every three.
  // Timed against the longest phrase, 24 characters: 4.0s resting, 0.8s to
  // delete, 0.3s beat, 1.8s to type the next one. A 6.9s cycle.
  const HOLD = 4000;    // how long a finished phrase sits there
  const GAP  = 300;     // beat between deleting and typing
  const DEL  = 33;      // ms per character removed  -> 0.8s
  const TYPE = 64;      // ms per character added, plus jitter -> 75ms avg, 1.8s

  let i = 0, timer = null, running = false;

  // Pin the block to its tallest phrase so the paragraph below never moves.
  function pin() {
    const keep = live.textContent;
    ask.style.minHeight = "";
    live.textContent = LONGEST;
    const h = ask.getBoundingClientRect().height;
    live.textContent = keep;
    ask.style.minHeight = h + "px";
  }

  const wait = (ms, fn) => { timer = setTimeout(fn, ms); };

  function erase(done) {
    title.classList.remove("is-resting");
    const t = live.textContent;
    if (!t.length) return void wait(GAP, done);
    live.textContent = t.slice(0, -1);
    wait(DEL, () => erase(done));
  }

  function write(word, done) {
    const t = live.textContent;
    if (t.length >= word.length) {
      title.classList.add("is-resting");   // phrase complete: go completely still
      return void wait(HOLD, done);
    }
    live.textContent = word.slice(0, t.length + 1);
    // A little jitter stops it sounding like a machine.
    wait(TYPE + Math.random() * 22, () => write(word, done));
  }

  function cycle() {
    if (!running) return;
    erase(() => {
      if (!running) return;
      i = (i + 1) % PHRASES.length;
      write(PHRASES[i], cycle);
    });
  }

  function start() {
    if (running || reduceMq.matches) return;
    running = true;
    title.classList.add("is-typing");
    title.classList.add("is-resting");
    wait(HOLD + 3000, cycle);   // let the real headline be read first
  }

  function stop(restore) {
    running = false;
    clearTimeout(timer);
    if (restore) { live.textContent = FIRST; i = 0; title.classList.remove("is-typing"); }
  }

  pin();
  let rz;
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(pin, 180); });

  // Only while it is actually on screen, and only while the tab is in front.
  let onScreen = true;
  document.addEventListener("visibilitychange", () => {
    document.hidden ? stop(false) : (onScreen && start());
  });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries[0].isIntersecting;
      onScreen && !document.hidden ? start() : stop(false);
    }, { threshold: 0.2 }).observe(title);
  } else {
    start();
  }

  reduceMq.addEventListener("change", () => (reduceMq.matches ? stop(true) : start()));
})();
