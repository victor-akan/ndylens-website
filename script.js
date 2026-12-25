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
    // Photos: Banko Photography (his own published work, used with his OK).
    key: "birthday",
    tag: "Her birthday is coming up",
    msg: "Hi Amaka! 🎂 Your birthday is coming up. Would you like to book a birthday shoot to celebrate?",
    time: "Sent automatically · 9:02 AM",
    accent: 2,
  },
  {
    // The first dance at a white wedding. Three scenes, three clients on one
    // photographer's list.
    key: "wedding",
    tag: "One year on today",
    msg: "Hi Ifeoma! ❤️ It\u2019s almost a year since we shot your wedding. Would you like to book an anniversary shoot to celebrate?",
    time: "Sent automatically · 8:15 AM",
    accent: 0,
  },
  {
    // The picture is the traditional wedding already shot; the message is the
    // next booking it leads to: the white wedding, often weeks later. This is
    // NDYLens's wedding prompt, the window a photographer misses.
    key: "bride",
    tag: "Traditional done, white next",
    msg: "Hi Kemi! 🤍 Congratulations again on your traditional wedding! Shall we book your white wedding shoot too?",
    time: "Sent automatically \u00b7 8:40 AM",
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

  // Only the first scene's photo loads with the page; the other two wait until it has
  // finished loading (or until someone taps a dot), so a phone on mobile data gets the
  // headline and first photo sooner.
  const wake = (scene) => scene.querySelectorAll("[data-srcset],[data-src]").forEach((el) => {
    if (el.dataset.srcset) { el.setAttribute("srcset", el.dataset.srcset); el.removeAttribute("data-srcset"); }
    if (el.dataset.src) { el.setAttribute("src", el.dataset.src); el.removeAttribute("data-src"); }
  });
  const wakeAll = () => scenes.forEach(wake);
  if (document.readyState === "complete") window.setTimeout(wakeAll, 600);
  else window.addEventListener("load", () => window.setTimeout(wakeAll, 600));

  function show(next) {
    if (next === index) return;
    const from = scenes[index];
    const to = scenes[next];
    wake(to);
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
    } else {
      // Lead with how many photographers are already in: it is real (counted from the
      // Sheet) and it is the proof the 2026-12-21 review said the page lacked. A bare
      // "10 of 100 left" read as the usual fake countdown.
      const taken = Number.isFinite(Number(data.taken)) ? Number(data.taken) : data.total - data.remaining;
      const joined = taken > 0 ? taken + " photographers have joined. " : "";
      text = style === "long"
        ? joined + data.remaining + " of " + data.total + " early-access spots left."
        : joined + data.remaining + " spots left.";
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

    // Optional since 2026-12-21 (the design review: an Instagram visitor should not have to
    // answer a survey to get in). Still sent when answered: one need IS the top need; with two
    // or more, the pick is sent if they made one and left blank if they did not.
    const needs = formData.getAll("needs").map(String);
    const topNeed =
      needs.length === 1 ? needs[0] : String(formData.get("topNeed") || "");

    const attribution = getLeadAttribution();
    const payload = {
      timestamp: new Date().toISOString(),
      firstName: String(formData.get("firstName") || "").trim(),
      lastName: String(formData.get("lastName") || "").trim(),
      phoneNumber: String(formData.get("phoneNumber") || "").trim(),
      email: String(formData.get("email") || "").trim(),
      businessName: String(formData.get("businessName") || "").trim(),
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
      setLeadStatus("Still sending. This can take a few seconds, please don’t close the page.");
    }, 6000);

    const send = (mode) =>
      fetch(SHEETS_WEB_APP_URL, {
        method: "POST",
        ...(mode ? { mode } : {}),
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });

    const succeed = () => {
      formSubmitted = true;
      // The home page's sign-up sheet never opens by itself for someone who has signed up.
      try { localStorage.setItem("ndy_signed_up", "1"); } catch (e) { /* private mode */ }
      try { localStorage.removeItem("ndy_form_draft"); } catch (e) { /* private mode */ }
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
      try {
        if (typeof window.fbq === "function") {
          window.fbq("track", "Lead", {
            content_name: "early-access",
            content_category: payload.photographyType || "(not stated)",
          });
        }
      } catch {
        /* analytics is never worth breaking a submission over */
      }

      const inbox = payload.email ? " to " + payload.email : "";
      setLeadStatus(
        "Application received. We’ve sent a confirmation" + inbox +
          ". Check your inbox, and your spam folder if it isn’t there. " +
          "The NDYLens team will follow up on WhatsApp or by email.",
        "ok"
      );
      leadForm.reset();
      fetchSpots(); // the counter just moved
    };

    try {
      const response = await send();
      if (!response.ok) throw new Error("Primary request failed");
      succeed();
    } catch {
      try {
        await send("no-cors");
        succeed();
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


/* ── "How much are you losing to other photographers?" ─────────────────────────────
   Two sliders, one naira figure. The assumption is printed on the page (1 in 5 of
   last year's clients books one more shoot), so the number is honest about itself. */
(function moneyCalc() {
  const card = document.querySelector("[data-calc-card]");
  if (!card) return;
  const clients = card.querySelector('[data-calc="clients"]');
  const price = card.querySelector('[data-calc="price"]');
  const naira = (n) => "\u20a6" + Math.round(n).toLocaleString("en-NG");
  let tracked = false;
  const update = () => {
    const c = Number(clients.value), p = Number(price.value);
    card.querySelector('[data-calc-out="clients"]').textContent = String(c);
    card.querySelector('[data-calc-out="price"]').textContent = naira(p);
    card.querySelector("[data-calc-total]").textContent = naira(Math.round(c / 5) * p);
  };
  const touched = () => {
    update();
    if (!tracked && window.Track && typeof window.Track.send === "function") {
      tracked = true; window.Track.send("calc_used", "");
    }
  };
  clients.addEventListener("input", touched);
  price.addEventListener("input", touched);
  update();
})();


/* ── One client, one year: the line fills as the reader scrolls through it ─────── */
(function yearLine() {
  const line = document.querySelector("[data-year-line]");
  if (!line) return;
  let queued = false;
  const update = () => {
    queued = false;
    const r = line.getBoundingClientRect();
    const mid = window.innerHeight * 0.6;
    const p = Math.min(1, Math.max(0, (mid - r.top) / Math.max(1, r.height)));
    line.style.setProperty("--p", p.toFixed(3));
  };
  const onScroll = () => { if (!queued) { queued = true; window.requestAnimationFrame(update); } };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  update();
})();


/* ── The form remembers what was typed (on this phone only) ─────────────────────────
   Victor 2026-12-25: someone who stops halfway, or whose phone reloads the page while
   they are in WhatsApp getting the code, comes back to their answers, not an empty form.
   Kept on the device for 7 days, cleared the moment the form is sent. The page inside the
   sign-up sheet is this same page, so the sheet gets this too. */
(function formDraft() {
  const form = document.getElementById("lead-form");
  if (!form) return;
  const KEY = "ndy_form_draft", KEEP = 7 * 24 * 3600 * 1000, SKIP = new Set(["website"]);   // website = the bot trap
  const fields = () => Array.from(form.elements).filter((el) => el.name && !SKIP.has(el.name) && el.type !== "submit" && el.type !== "button" && el.type !== "hidden");
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "null");
    if (d && Date.now() - d.at < KEEP) {
      fields().forEach((el) => {
        const v = d.v[el.name];
        if (v === undefined) return;
        if (el.type === "checkbox" || el.type === "radio") {
          const on = Array.isArray(v) ? v.includes(el.value) : v === el.value;
          if (on && !el.checked) { el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true })); }
        } else if (!el.value && typeof v === "string") {
          el.value = v; el.dispatchEvent(new Event("input", { bubbles: true }));
        }
      });
    } else if (d) localStorage.removeItem(KEY);
  } catch (e) { /* private mode or a bad save: start empty */ }
  let t = null;
  const save = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const v = {};
      fields().forEach((el) => {
        if (el.type === "checkbox") { if (el.checked) (v[el.name] = v[el.name] || []).push(el.value); }
        else if (el.type === "radio") { if (el.checked) v[el.name] = el.value; }
        else if (el.value) v[el.name] = el.value;
      });
      try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), v })); } catch (e) { /* full or private */ }
    }, 300);
  };
  form.addEventListener("input", save);
  form.addEventListener("change", save);
})();

/* ── Sign-up sheet (home page) ─────────────────────────────────────────────────────
   Expert panel 2026-12-25: no pop-up on landing, scroll or a timer (Google and Meta
   punish those on phones). The sheet opens when the visitor asks: any "Claim my 6 free
   weeks" button, or once a visit after they move the calculator and see their number.
   It shows the real form page (early-access.html?sheet=1) in a frame, so there is ONE
   form and every change to it reaches the sheet. "Not now" keeps it from opening by
   itself for 7 days; buttons still open it; never by itself after a sign-up. */
(function signupSheet() {
  if (new URLSearchParams(location.search).get("sheet") === "1") {
    document.documentElement.classList.add("in-sheet");
    return;
  }
  const sheet = document.querySelector("[data-signup-sheet]");
  if (!sheet) return;
  const frame = sheet.querySelector("iframe");
  const title = sheet.querySelector("[data-sheet-title]");
  const total = document.querySelector("[data-calc-total]");
  const KEY = "ndy_sheet_not_now";
  const WEEK = 7 * 24 * 3600 * 1000;
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  let calcMoved = false, autoShown = false, lastFocus = null;
  const track = (ev, d) => { try { Track.send(ev, d); } catch (e) { /* tracking never blocks */ } };

  function open(trigger) {
    title.textContent = calcMoved && total ? `You are losing ${total.textContent} every year.` : "Claim your 6 free weeks.";
    if (!frame.getAttribute("src")) frame.setAttribute("src", "early-access.html?sheet=1");
    lastFocus = document.activeElement;
    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add("open"));
    document.documentElement.classList.add("sheet-lock");
    sheet.querySelector(".signup-sheet-panel").focus({ preventScroll: true });
    track("sheet_open", trigger);
  }
  function close(why) {
    sheet.classList.remove("open");
    document.documentElement.classList.remove("sheet-lock");
    setTimeout(() => { sheet.hidden = true; }, 250);
    if (why === "not_now") put(KEY, String(Date.now()));
    if (lastFocus) lastFocus.focus({ preventScroll: true });
    track("sheet_close", why);
  }

  document.querySelectorAll('a[href="early-access.html"]').forEach((a) => {
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;   // new tab still works
      e.preventDefault();
      open("button:" + (a.dataset.trackCta || "link"));
    });
  });
  document.querySelectorAll("[data-calc]").forEach((r) => {
    r.addEventListener("input", () => { calcMoved = true; });
    r.addEventListener("change", () => {
      if (autoShown || get("ndy_signed_up")) return;
      if (Date.now() - Number(get(KEY) || 0) < WEEK) return;
      autoShown = true;
      setTimeout(() => { if (sheet.hidden) open("calculator"); }, 1200);
    });
  });
  sheet.querySelector("[data-sheet-close]").addEventListener("click", () => close("not_now"));
  sheet.querySelector("[data-sheet-backdrop]").addEventListener("click", () => close("backdrop"));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) close("escape"); });
})();
