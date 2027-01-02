// The staging copy of the site (staging/build.sh sets window.NDY_STAGING) must never write to the
// sales Sheet or tell Meta about a lead: test sign-ups would pollute both. It still talks to the
// staging app, which is the point of it.
const NDY_STAGING = typeof window !== "undefined" && window.NDY_STAGING === true;

const SHEETS_WEB_APP_URL =
  "https://script.google.com/macros/s/AKfycbyGBXy3bwitRJQbPUbgDOUrdnjSdMdQy8WhsyFw-gBZBJvNmezr4jYylcze_EK_toGZ/exec";

/* Total early-access places. Used only as the no-JS / offline fallback —
   the live number comes from the Apps Script "spots" endpoint. Keep it
   in step with TOTAL_SPOTS in google-apps-script.gs. */
const TOTAL_SPOTS = 300;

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
   AD ANGLES: one first line per ad
   -------------------------------------------------------------------
   An ad can link to ?angle=portfolio | ratecard | retention | bookings.
   The angle swaps ONLY the hero headline and the line under it; the page's
   own HTML is the default, so no angle, an unknown angle, or no JavaScript
   all show today's hero exactly. "retention" IS today's hero (it is already
   about past clients coming back), so it changes nothing on screen but is
   still remembered and counted.

   The angle is kept in sessionStorage so it survives index -> early-access
   in the same tab. On early-access.html the h1 is the offer itself (6 weeks
   free), so only the paragraph under it changes there.

   Runs before the typewriter: once the headline is replaced, the typewriter
   finds nothing to animate and stays off.
   =================================================================== */
const ANGLES = {
  portfolio: {
    head: ["Show clients your best work,", "as a story"],
    sub: "Turn a past shoot into a magazine-style story on your own booking page. Clients see your work, then book you.",
  },
  ratecard: {
    head: ["Your prices,", "clear on one page"],
    sub: "Snap your rate card and we turn it into a booking page clients can pick a package from and pay a deposit.",
  },
  retention: null, // today's hero, unchanged
  bookings: {
    head: ["Get booked", "without the back and forth"],
    sub: "One link for bookings, deposits and invoices, so clients can book you any time, even while you shoot.",
  },
};

const NDY_ANGLE = (function () {
  let angle = null;
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("angle");
    if (fromUrl !== null) {
      const key = fromUrl.trim().toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(ANGLES, key)) return null; // unknown: today's hero
      angle = key;
      sessionStorage.setItem("ndy_angle", angle);
    } else {
      const stored = sessionStorage.getItem("ndy_angle");
      if (stored && Object.prototype.hasOwnProperty.call(ANGLES, stored)) angle = stored;
    }
  } catch {
    /* blocked storage: the URL alone still works on this page */
  }
  return angle;
})();

(function applyAngle() {
  const copy = NDY_ANGLE && ANGLES[NDY_ANGLE];
  document.documentElement.setAttribute("data-angle", NDY_ANGLE || "default");
  if (!copy) return;

  // Home page hero.
  const title = document.querySelector(".hero .hero-title");
  if (title) {
    title.textContent = copy.head[0] + " ";
    const teal = document.createElement("span");
    teal.className = "ink-teal";
    teal.textContent = copy.head[1];
    title.append(teal);
  }
  const heroSub = document.querySelector(".hero .hero-sub");
  if (heroSub) heroSub.textContent = copy.sub;

  // Early-access page: the offer headline stays, the line under it follows the ad.
  const offerSub = document.querySelector("[data-angle-sub]");
  if (offerSub) offerSub.textContent = copy.sub;
})();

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
// The ad angle rides in the existing detail column (the Events sheet has no angle column).
Track.send("page_view", document.title + (NDY_ANGLE ? " · angle:" + NDY_ANGLE : ""));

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

/* ── Straight into setup: the form's answers become the studio ─────────────
   The Sheet stays the sales team's record. After it succeeds, the same answers
   also go to the NDYLens app, which hands back a one-time code. The "Set up my
   studio now" button carries that code, so after Google sign-in the setup
   screen opens already filled in and nothing is typed twice.

   Live on www.ndylens.com since the onboarding go-live (Jan 2027). A visit with
   ?ndyenv=staging points the tab at the staging app instead. If the app cannot
   be reached the visitor sees exactly the old confirmation, nothing worse. */
const NDY_APP = (function () {
  const ENVS = {
    staging: {
      api: "https://ndylens-api-staging-157638103135.europe-west1.run.app",
      app: "https://ndylens-frontend-staging-157638103135.europe-west1.run.app",
    },
    production: {
      api: "https://ndylens-api-decmf5oiqq-ew.a.run.app",
      app: "https://app.ndylens.com",
    },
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
        ...Verify.ids(), // emailVerificationId / phoneVerificationId; absent when verification is off
      }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    if (!res.ok) {
      // A refusal with a reason (a confirmation used up, too old, or for another value) must never
      // look like success: the submit handler shows it and re-opens the field it is about.
      if (res.status >= 400 && res.status < 500 && Verify.on) {
        let body = null;
        try { body = await res.json(); } catch {}
        const d = body && body.detail;
        const detail = typeof d === "string" ? d.trim()
          : Array.isArray(d) && d[0] && d[0].msg ? String(d[0].msg)
          : d && typeof d === "object" && d.message ? String(d.message) : "";
        if (detail) {
          return { refused: true, status: res.status, detail,
                   field: (d && typeof d === "object" && !Array.isArray(d) && d.field) || (body && body.field) || "" };
        }
      }
      return null;
    }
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
  if (window.top !== window) a.target = "_top";   // inside the home page's sign-up sheet: open setup full screen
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

/* ── Prove the email and the WhatsApp number before sending ─────────────────────
   Victor, 2026-12-17: the person confirms both on this page, without leaving it.
     Email     "Send link" emails a link. It opens a page with a "Confirm my email" button.
               This page asks the app every 3 seconds whether that happened, and straight
               away when they come back to the tab.
     WhatsApp  "Send code" sends a 6-digit code. Six boxes, checked as the 6th digit lands.
   The submit button stays disabled until both are confirmed. Editing a confirmed field
   un-confirms it. A confirmation is only good until the app says (usable_until; 23h if it
   does not say), after which it has to be done again.

   Only on when the app API is on (NDY_APP, staging today). The live site has no API, so it
   shows none of this and submits exactly as before.

   Answers it handles:
     404/405 with no detail or FastAPI's own "Not Found"/"Method Not Allowed" on a verify call
             = an app that predates verification: switch it off for the visit, form as before.
     429/503 = wait (per number/email, per network, busy, or not switched on yet): show the detail,
               and run the send/resend countdown from Retry-After, else from the detail ("Wait 42
               seconds", "in an hour", "in a few minutes"). Submit stays locked: a 503 is NOT the
               old-API fallback.
     other   = (400 non-Nigerian number, 502 email not sent, …) show the app's detail text as it is.
   State is kept on the device (localStorage), keyed by the value, because a phone often throws the
   tab away while the person is in their email or WhatsApp app. Victor 2026-12-25: a confirmed code
   is kept with the other typed answers (formDraft), so a closed tab does not lose it either; the
   app's usableUntil still decides how long a confirmation counts. */
const Verify = (function () {
  const fields = {
    email: leadForm ? leadForm.querySelector('[data-verify="email"]') : null,
    phone: leadForm ? leadForm.querySelector('[data-verify="phone"]') : null,
  };
  const need = document.getElementById("verify-need");
  let enabled = !!(NDY_APP && fields.email && fields.phone && leadSubmit);
  let submitting = false;
  const POLL_MS = 3000;
  const POLL_FOR_MS = 20 * 60 * 1000;
  const DEFAULT_USABLE_MS = 23 * 60 * 60 * 1000;
  const STORE = "ndy_verify";
  const NETWORK_MSG = "We couldn’t reach NDYLens. Check your connection and try again.";
  const STALE_MSG = "Your confirmation expired. Confirm again.";
  const LABEL = {
    email: { start: "Send link", resend: "Resend link" },
    phone: { start: "Send code", resend: "Resend code" },
  };
  const fresh = () => ({ status: "idle", id: null, value: "", raw: "", resendAt: 0, waitUntil: 0, expiresAt: 0,
    expiresIn: 0, usableUntil: 0, busy: false, poll: null, polling: false, pollUntil: 0 });
  const S = { email: fresh(), phone: fresh() };
  let ticker = null;

  const q = (kind, sel) => fields[kind].querySelector(sel);
  const qa = (kind, sel) => Array.from(fields[kind].querySelectorAll(sel));
  const inputOf = (kind) => q(kind, "[data-v-input]");
  const boxes = () => qa("phone", "[data-v-code] input");
  const norm = (kind, v) =>
    kind === "email" ? String(v || "").trim().toLowerCase() : String(v || "").replace(/[^\d+]/g, "");
  const mmss = (sec) => Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  const honeypot = () => {
    const hp = leadForm ? leadForm.querySelector('input[name="website"]') : null;
    return hp ? String(hp.value || "") : "";
  };
  const usableFrom = (data) => {
    const t = Date.parse((data && data.usable_until) || "");
    return Number.isFinite(t) ? t : Date.now() + DEFAULT_USABLE_MS;
  };

  async function api(method, path, body) {
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? window.setTimeout(() => ctrl.abort(), 15000) : null;
    try {
      const res = await fetch(NDY_APP.api + path, {
        method,
        ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      let data = null;
      try { data = await res.json(); } catch { /* not JSON */ }
      let retryAfter = 0;
      try { retryAfter = parseInt(res.headers.get("Retry-After") || "", 10) || 0; } catch {}
      return { ok: res.ok, status: res.status, data, retryAfter };
    } finally {
      if (timer) window.clearTimeout(timer);
    }
  }

  function detailOf(data, fallback) {
    const d = data && data.detail;
    if (typeof d === "string" && d.trim()) return d.trim();
    if (Array.isArray(d) && d[0] && d[0].msg) return String(d[0].msg);
    return fallback;
  }

  // Seconds to wait after a 429: the Retry-After header if the browser may read it, else the
  // number in the detail ("Wait 42 seconds before asking again").
  function waitSeconds(r) {
    if (r.retryAfter > 0) return r.retryAfter;
    const t = detailOf(r.data, "");
    let m = t.match(/(\d+)\s*(seconds?|secs?|s)\b/i);
    if (m) return parseInt(m[1], 10);
    m = t.match(/(\d+)\s*minutes?/i);
    if (m) return parseInt(m[1], 10) * 60;
    if (/\b(an|one)\s+hour\b/i.test(t)) return 3600;
    m = t.match(/(\d+)\s*hours?/i);
    if (m) return parseInt(m[1], 10) * 3600;
    if (/few minutes/i.test(t)) return 300;
    return 60;
  }

  // The route itself is missing (an app that predates verification), not a real answer from it.
  function routeMissing(r) {
    if (r.status !== 404 && r.status !== 405) return false;
    const d = r.data && r.data.detail;
    return !d || d === "Not Found" || d === "Method Not Allowed";
  }

  // ── Kept per tab, by value: { email: { last, byValue: { value: snapshot } }, phone: … } ──
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE) || "null");
      if (v && v.email && v.phone) return v;
    } catch {}
    return { email: { last: "", byValue: {} }, phone: { last: "", byValue: {} } };
  }
  function save() {
    if (!enabled) return;
    const store = load();
    ["email", "phone"].forEach((kind) => {
      const s = S[kind];
      if (s.status !== "sent" && s.status !== "checking" && s.status !== "confirmed") return;
      store[kind].byValue[s.value] = {
        id: s.id, value: s.value, raw: s.raw, status: s.status === "checking" ? "sent" : s.status,
        resendAt: s.resendAt, expiresAt: s.expiresAt, expiresIn: s.expiresIn, usableUntil: s.usableUntil,
      };
      store[kind].last = s.value;
    });
    try { localStorage.setItem(STORE, JSON.stringify(store)); } catch { /* private mode */ }
  }
  function forget(kind, value) {
    const store = load();
    delete store[kind].byValue[value];
    if (store[kind].last === value) store[kind].last = "";
    try { localStorage.setItem(STORE, JSON.stringify(store)); } catch {}
  }
  // Bring back what this tab already did for this exact value. False if there is nothing usable.
  function adopt(kind, snap) {
    if (!snap || !snap.id) return false;
    if (snap.status === "confirmed" && snap.usableUntil && Date.now() >= snap.usableUntil) {
      forget(kind, snap.value);
      return false;
    }
    Object.assign(S[kind], fresh(), {
      id: snap.id, value: snap.value, raw: snap.raw || snap.value, status: snap.status,
      resendAt: snap.resendAt || 0, expiresAt: snap.expiresAt || 0, expiresIn: snap.expiresIn || 0,
      usableUntil: snap.usableUntil || 0,
    });
    q(kind, "[data-v-to]").textContent = S[kind].raw;
    if (kind === "phone") clearCode();
    return true;
  }
  function adoptKnown(kind) {
    const snap = load()[kind].byValue[norm(kind, inputOf(kind).value)];
    if (!adopt(kind, snap)) return false;
    setErr(kind, "");
    render(kind);
    if (kind === "email" && S.email.status === "sent") startPolling();
    Track.send("verify_" + kind + "_restored", S[kind].status);
    return true;
  }

  function setErr(kind, msg) {
    const el = q(kind, "[data-v-err]");
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function render(kind) {
    const s = S[kind];
    const waiting = s.status === "sent" || s.status === "checking";
    if (leadForm) leadForm.classList.toggle("is-verifying", enabled);
    fields[kind].classList.toggle("is-confirmed", enabled && s.status === "confirmed");
    const start = q(kind, "[data-v-start]");
    start.hidden = !enabled || waiting || s.status === "confirmed";
    if (kind === "phone") {
      const code = q("phone", "[data-v-code]");
      code.classList.toggle("is-busy", s.status === "checking");
      boxes().forEach((b) => { b.readOnly = s.status === "checking"; });
    }
    q(kind, "[data-v-panel]").hidden = !enabled || !waiting;
    q(kind, "[data-v-ok]").hidden = !enabled || s.status !== "confirmed";
    tick();
    gate();
    save();
  }

  function gate() {
    if (!leadSubmit || !need) return;
    const e = S.email.status === "confirmed";
    const p = S.phone.status === "confirmed";
    if (!enabled) {
      need.hidden = true;
      if (!submitting) leadSubmit.disabled = false;
      return;
    }
    leadSubmit.disabled = submitting || !(e && p);
    need.hidden = e && p;
    need.textContent = !e && !p ? "Confirm your email and WhatsApp number to continue."
      : !e ? "Confirm your email to continue."
      : "Confirm your WhatsApp number to continue.";
  }

  // One clock for the send/resend countdowns and the code's expiry.
  function tick() {
    const now = Date.now();
    let running = false;
    ["email", "phone"].forEach((kind) => {
      const s = S[kind];
      const start = q(kind, "[data-v-start]");
      if (s.status === "idle" || s.status === "sending") {
        const wait = Math.ceil((s.waitUntil - now) / 1000);
        if (s.status === "sending") {
          start.disabled = true;
          start.textContent = "Sending…";
        } else if (wait > 0) {
          start.disabled = true;
          start.textContent = LABEL[kind].start + " in " + mmss(wait);
          running = true;
        } else {
          start.disabled = false;
          start.textContent = LABEL[kind].start;
        }
        return;
      }
      if (s.status !== "sent" && s.status !== "checking") return;
      const btn = q(kind, "[data-v-resend]");
      const left = Math.ceil((Math.max(s.resendAt, s.waitUntil) - now) / 1000);
      if (left > 0) {
        btn.disabled = true;
        btn.textContent = LABEL[kind].resend + " in " + mmss(left);
        running = true;
      } else {
        btn.disabled = s.busy;
        btn.textContent = s.busy ? "Sending…" : LABEL[kind].resend;
      }
      if (kind === "phone" && s.expiresAt) {
        const exp = q("phone", "[data-v-expiry]");
        const secs = Math.ceil((s.expiresAt - now) / 1000);
        if (secs <= 0) {
          exp.textContent = "This code has expired. Tap Resend code for a new one.";
        } else {
          const mins = Math.ceil(secs / 60);
          exp.textContent = secs < 60 ? "The code expires in " + mmss(secs) + "."
            : "The code expires in " + mins + (mins === 1 ? " minute." : " minutes.");
          running = true;
        }
      }
    });
    if (running && !ticker) ticker = window.setInterval(tick, 1000);
    if (!running && ticker) { window.clearInterval(ticker); ticker = null; }
  }

  // A confirmation is only good until the app's usable_until. After that, ask again.
  function expireStale() {
    if (!enabled) return;
    const now = Date.now();
    ["email", "phone"].forEach((kind) => {
      const s = S[kind];
      if (s.status === "confirmed" && s.usableUntil && now >= s.usableUntil) {
        const value = s.value;
        reset(kind, "expired");
        forget(kind, value);
        setErr(kind, STALE_MSG);
      }
    });
  }

  function turnOff(why) {
    enabled = false;
    stopPolling();
    ["email", "phone"].forEach((kind) => { S[kind] = fresh(); setErr(kind, ""); render(kind); });
    try { localStorage.removeItem(STORE); } catch {}
    Track.send("verify_unavailable", why);
  }

  async function start(kind, again) {
    const s = S[kind];
    const el = inputOf(kind);
    const raw = String(el.value || "").trim();
    setErr(kind, "");
    if (kind === "email" && (!raw || !el.checkValidity())) {
      setErr(kind, "Type your email address first, like ada@gmail.com.");
      el.focus();
      return;
    }
    if (kind === "phone" && raw.replace(/\D/g, "").length < 7) {
      setErr(kind, "Type your WhatsApp number first, like 0801 234 5678.");
      el.focus();
      return;
    }
    if (s.busy || s.waitUntil > Date.now()) return;
    if (!again && adoptKnown(kind)) return; // already sent or confirmed in this tab
    s.busy = true;
    if (!again) s.status = "sending";
    render(kind);
    let r;
    try {
      r = await api("POST", "/api/v1/signup/verify/" + kind + "/start",
        kind === "email" ? { email: raw, website: honeypot() } : { phone: raw, website: honeypot() });
    } catch {
      s.busy = false;
      if (!again) s.status = "idle";
      setErr(kind, NETWORK_MSG);
      render(kind);
      Track.send("verify_error", kind + " start: network");
      return;
    }
    s.busy = false;
    if (S[kind] !== s) return; // reset meanwhile
    if (routeMissing(r)) { turnOff(kind + " start " + r.status); return; }
    if (norm(kind, el.value) !== norm(kind, raw)) {
      // They changed the field while we were sending: that send is for an old value.
      if (!again) s.status = "idle";
      render(kind);
      return;
    }
    if (!r.ok || !r.data || !r.data.id) {
      if (!again) s.status = "idle";
      if (r.status === 429 || r.status === 503) s.waitUntil = Date.now() + waitSeconds(r) * 1000;
      setErr(kind, detailOf(r.data, r.status === 429 ? "Please wait a moment, then try again."
        : kind === "email" ? "We couldn’t send the link. Please try again."
        : "We couldn’t send the code. Please try again."));
      render(kind);
      Track.send("verify_error", kind + " start: " + r.status);
      return;
    }
    s.id = String(r.data.id);
    s.value = norm(kind, raw);
    s.raw = raw;
    s.status = "sent";
    s.waitUntil = 0;
    s.resendAt = Date.now() + (Number(r.data.resend_after) || 60) * 1000;
    q(kind, "[data-v-to]").textContent = raw;
    Track.send("verify_" + kind + (again ? "_resent" : "_sent"), "");
    if (kind === "phone") {
      s.expiresIn = Number(r.data.expires_in) || 600;
      s.expiresAt = Date.now() + s.expiresIn * 1000;
      clearCode();
      render(kind);
      boxes()[0].focus();
    } else {
      setWaitText("Waiting for you to confirm");
      render(kind);
      startPolling();
    }
  }

  // ── Email: ask the app whether the link was confirmed ──
  function setWaitText(t) {
    const el = q("email", "[data-v-wait-text]");
    if (el) el.textContent = t;
    const spin = q("email", ".vspin");
    if (spin) spin.hidden = !t.startsWith("Waiting");
  }
  function stopPolling() {
    if (S.email.poll) window.clearTimeout(S.email.poll);
    S.email.poll = null;
  }
  function startPolling() {
    stopPolling();
    S.email.pollUntil = Date.now() + POLL_FOR_MS;
    S.email.poll = window.setTimeout(pollOnce, POLL_MS);
  }
  async function pollOnce() {
    const s = S.email;
    s.poll = null;
    if (s.status !== "sent" || s.polling) return;
    if (Date.now() > s.pollUntil) {
      setWaitText("Still waiting. Open the link in your email, or resend it.");
      return; // picks up again when they come back to this tab
    }
    const id = s.id;
    s.polling = true;
    try {
      const r = await api("GET", "/api/v1/signup/verify/email/status?id=" + encodeURIComponent(id));
      if (S.email !== s || s.id !== id || s.status !== "sent") return;
      if (r.ok && r.data && r.data.confirmed) { confirm("email", r.data); return; }
    } catch {
      /* a moment offline: keep asking */
    } finally {
      s.polling = false;
    }
    if (S.email === s && s.status === "sent" && s.id === id && !s.poll) s.poll = window.setTimeout(pollOnce, POLL_MS);
  }
  // Back from the email app: check now, not in up to 3 seconds.
  function checkNow() {
    if (!enabled || document.visibilityState === "hidden") return;
    expireStale();
    const s = S.email;
    if (s.status !== "sent") return;
    stopPolling();
    s.pollUntil = Date.now() + POLL_FOR_MS;
    setWaitText("Waiting for you to confirm");
    pollOnce();
  }

  function confirm(kind, data) {
    const s = S[kind];
    s.status = "confirmed";
    s.usableUntil = usableFrom(data);
    if (kind === "email") stopPolling();
    setErr(kind, "");
    Track.send("verify_" + kind + "_confirmed", "");
    render(kind);
  }

  function reset(kind, why) {
    if (kind === "email") stopPolling();
    const was = S[kind].status;
    const waitUntil = S[kind].waitUntil; // a 429 wait still stands after a reset
    S[kind] = fresh();
    S[kind].waitUntil = waitUntil;
    if (kind === "phone") clearCode();
    setErr(kind, "");
    render(kind);
    if (was !== "idle" && why) Track.send("verify_" + kind + "_changed", why);
  }

  // ── WhatsApp: the six boxes ──
  function clearCode() {
    boxes().forEach((b) => { b.value = ""; });
    q("phone", "[data-v-code]").classList.remove("is-wrong");
  }
  function fill(digits, from) {
    const bs = boxes();
    let j = digits.length >= 6 ? 0 : from;
    for (const ch of digits) {
      if (j > 5) break;
      bs[j].value = ch;
      j += 1;
    }
    bs[Math.min(j, 5)].focus();
  }
  function codeTyped() {
    const c = boxes().map((b) => b.value).join("");
    if (/^\d{6}$/.test(c)) check(c);
  }
  async function check(code) {
    const s = S.phone;
    if (s.status !== "sent") return;
    s.status = "checking";
    setErr("phone", "");
    render("phone");
    let r;
    try {
      r = await api("POST", "/api/v1/signup/verify/phone/check", { id: s.id, code });
    } catch {
      if (S.phone !== s) return;
      s.status = "sent";
      setErr("phone", NETWORK_MSG);
      render("phone");
      return;
    }
    if (S.phone !== s) return; // they changed the number meanwhile
    if (r.ok && r.data && r.data.verified) { confirm("phone", r.data); return; }
    if (routeMissing(r)) { turnOff("phone check " + r.status); return; }
    if (r.status === 429 || r.status === 503) s.waitUntil = Date.now() + waitSeconds(r) * 1000;
    s.status = "sent";
    const msg = detailOf(r.data, "That code is not right. Check WhatsApp and try again.");
    setErr("phone", msg);
    render("phone");
    clearCode();
    q("phone", "[data-v-code]").classList.add("is-wrong");
    boxes()[0].focus();
    Track.send("verify_phone_wrong_code", r.status + ": " + msg);
  }

  // /signup/start said no (a 4xx with a detail): a proof used up, too old, or not matching.
  // Reset the field it is about, so the person can confirm it again right there.
  function refused(r) {
    if (!enabled) return;
    const t = String(r.detail || "").toLowerCase();
    const named = r.field === "email" || r.field === "phone" ? [r.field] : null;
    const isEmail = /e-?mail|link/.test(t);
    const isPhone = /number|whatsapp|phone|code/.test(t);
    const kinds = named || (isEmail && !isPhone ? ["email"] : isPhone && !isEmail ? ["phone"]
      : isEmail || isPhone || /confirm|proof|verif/.test(t) ? ["email", "phone"] : []);
    kinds.forEach((kind) => {
      const value = S[kind].value;
      reset(kind, "signup refused");
      if (value) forget(kind, value);
      setErr(kind, r.detail);
    });
    const first = kinds[0] && fields[kinds[0]];
    if (first && first.scrollIntoView) first.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function wire(kind) {
    const el = inputOf(kind);
    q(kind, "[data-v-start]").addEventListener("click", () => start(kind, false));
    q(kind, "[data-v-resend]").addEventListener("click", () => start(kind, true));
    qa(kind, "[data-v-change]").forEach((b) => b.addEventListener("click", () => {
      reset(kind, "change button");
      el.focus();
      try { el.select(); } catch {}
    }));
    el.addEventListener("input", () => {
      const s = S[kind];
      if (s.status === "sending") return;
      if (s.status !== "idle" && norm(kind, el.value) !== s.value) reset(kind, "edited");
      if (S[kind].status === "idle") {
        setErr(kind, "");
        adoptKnown(kind); // typed back a value this tab already sent or confirmed
      }
    });
    // Enter in the field sends the link or code, instead of trying to submit a locked form.
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !enabled || S[kind].status === "confirmed") return;
      e.preventDefault();
      if (S[kind].status === "idle") start(kind, false);
    });
  }

  // On load: the tab may have been thrown away while they were in their email or WhatsApp app.
  // Refill an empty field from what was saved, and take back its state.
  function restore() {
    const store = load();
    ["email", "phone"].forEach((kind) => {
      const el = inputOf(kind);
      const snap = !String(el.value || "").trim() ? store[kind].byValue[store[kind].last]
        : store[kind].byValue[norm(kind, el.value)];
      if (!snap) return;
      if (!String(el.value || "").trim()) el.value = snap.raw || snap.value;
      if (adopt(kind, snap)) Track.send("verify_" + kind + "_restored", snap.status);
    });
  }

  if (enabled) {
    wire("email");
    wire("phone");
    boxes().forEach((b, i) => {
      b.addEventListener("input", () => {
        const digits = b.value.replace(/\D/g, "");
        q("phone", "[data-v-code]").classList.remove("is-wrong");
        setErr("phone", "");
        if (digits.length > 1) {
          fill(digits, i); // the phone's own code suggestion lands all six in one box
        } else {
          b.value = digits;
          if (digits && i < 5) boxes()[i + 1].focus();
        }
        codeTyped();
      });
      b.addEventListener("keydown", (e) => {
        const bs = boxes();
        if (e.key === "Backspace" && !b.value && i > 0) {
          e.preventDefault();
          bs[i - 1].value = "";
          bs[i - 1].focus();
        } else if (e.key === "ArrowLeft" && i > 0) {
          e.preventDefault();
          bs[i - 1].focus();
        } else if (e.key === "ArrowRight" && i < 5) {
          e.preventDefault();
          bs[i + 1].focus();
        } else if (e.key === "Enter") {
          e.preventDefault();
        }
      });
      b.addEventListener("paste", (e) => {
        const text = (e.clipboardData || window.clipboardData).getData("text") || "";
        const digits = text.replace(/\D/g, "");
        e.preventDefault();
        if (!digits) return;
        fill(digits, i);
        codeTyped();
      });
      b.addEventListener("focus", () => { try { b.select(); } catch {} });
    });
    document.addEventListener("visibilitychange", checkNow);
    window.addEventListener("focus", checkNow);
    window.setInterval(expireStale, 10000);
    restore();
    render("email");
    render("phone");
    expireStale();
    if (S.email.status === "sent") startPolling();
  }

  return {
    get on() { return enabled; },
    ready() {
      expireStale();
      return !enabled || (S.email.status === "confirmed" && S.phone.status === "confirmed");
    },
    missing: () => (need ? need.textContent : ""),
    ids: () => (enabled ? {
      emailVerificationId: S.email.status === "confirmed" ? S.email.id : undefined,
      phoneVerificationId: S.phone.status === "confirmed" ? S.phone.id : undefined,
    } : {}),
    confirmed: (kind) => enabled && S[kind].status === "confirmed",
    refused,
    setSubmitting(v) { submitting = v; gate(); },
    done() {
      stopPolling();
      try { localStorage.removeItem(STORE); } catch {}
    },
  };
})();

// After a successful send, the filled form folds into a short summary. The only button left
// on the card is then the next step ("Set up my studio"), never two of them.
function foldForm(payload) {
  const summary = document.getElementById("lead-summary");
  if (!leadForm || !summary) return;
  const tick = (kind) => (Verify.confirmed(kind) ? " ✓" : "");
  const who = [payload.firstName, payload.lastName].filter(Boolean).join(" ");
  summary.replaceChildren();
  const small = document.createElement("small");
  small.textContent = "Your details";
  const p1 = document.createElement("p");
  const b = document.createElement("b");
  b.textContent = who;
  p1.append(b, document.createTextNode(payload.businessName ? " · " + payload.businessName : ""));
  const p2 = document.createElement("p");
  const nw = (text) => {
    const span = document.createElement("span");
    span.className = "nw";
    span.textContent = text;
    return span;
  };
  p2.append(document.createTextNode(payload.email + tick("email") + " · "), nw(payload.phoneNumber + tick("phone")));
  summary.append(small, p1, p2);
  summary.hidden = false;
  leadForm.classList.add("is-done");
  const heading = document.getElementById("form-heading");
  if (heading) {
    const h2 = heading.querySelector("h2");
    const p = heading.querySelector("p");
    if (h2) h2.textContent = "Got your details.";
    if (p) p.hidden = true;
    const eyebrow = heading.querySelector(".eyebrow");
    if (eyebrow) eyebrow.hidden = true; // "Ready to get started?" no longer fits
  }
  const card = leadForm.closest(".application-card") || leadForm;
  if (card.getBoundingClientRect().top < 0 && card.scrollIntoView) {
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }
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

    if (!Verify.ready()) {
      Track.send("form_validation_fail", "verify");
      setLeadStatus(Verify.missing() || "Confirm your email and WhatsApp number to continue.", "err");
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
    Verify.setSubmitting(true);
    leadSubmit.disabled = true;
    leadSubmit.textContent = "Sending…";
    setLeadStatus("Sending your details…");

    // Apps Script cold-starts, and the first request after an idle period can
    // take 20-30 seconds. A status line frozen on "Sending…" for that long
    // reads as a hung page, so acknowledge the wait rather than leave them
    // guessing. Cleared in `finally` whichever way the request ends.
    const slowNotice = window.setTimeout(() => {
      setLeadStatus("Still sending. This can take a few seconds, so please keep this page open.");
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
        "Got it. We’ve sent a confirmation" + inbox +
          ": check your inbox, and your spam folder if it isn’t there. " +
          "Stuck at any point? A real person helps on WhatsApp at +234 803 069 9700.",
        "ok"
      );
      foldForm(payload);
      Verify.done();
      leadForm.reset();
      fetchSpots(); // the counter just moved
    };
    const honeypot = String(formData.get("website") || "");
    const setupPending = startStudioSetup(payload, honeypot).catch(() => null);

    try {
      // With confirmation on, the app answers first: a refusal stops here, before the Sheet, so the
      // person never sees a success that did not happen.
      if (Verify.on) {
        const first = await setupPending;
        if (first && first.refused) {
          Verify.refused(first);
          Track.send("form_submit_error", "refused " + first.status + ": " + first.detail);
          setLeadStatus(first.detail, "err");
          return;
        }
      }
      // Tell the Sheet what the app said, so its script emails the person only when the app did not
      // (expert panel 2026-12-17: one email per person, never two). Bounded by the app call's own
      // 8-second timeout; anything but an answer counts as "none" and they get the fallback email.
      const setup = await setupPending;
      payload.appSetup = !setup || setup.refused ? "none"
        : setup.hasStudio ? "has-studio" : setup.returning ? "returning" : "new";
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
        setLeadStatus("We couldn’t send your details. Please try again, or message us on WhatsApp at +234 803 069 9700.", "err");
      }
    } finally {
      window.clearTimeout(slowNotice);
      leadSubmit.innerHTML = previousLabel;
      Verify.setSubmitting(false); // re-opens the button only if both are still confirmed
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
  const sub = sheet.querySelector("[data-sheet-sub]");
  const IDLE = 5000;       // opens only after the sliders sit still this long
  let calcMoved = false, autoShown = false, lastFocus = null, idleTimer = 0;
  const track = (ev, d) => { try { Track.send(ev, d); } catch (e) { /* tracking never blocks */ } };

  function open(trigger) {
    const lost = calcMoved && total;
    if (lost) {
      const amt = document.createElement("span");
      amt.className = "sheet-amount";
      amt.textContent = total.textContent;
      title.replaceChildren("You are losing ", amt, " every year.");
    } else {
      title.textContent = "Claim your 6 free weeks.";
    }
    if (sub) sub.textContent = lost ? "Start your 6 free weeks. No card needed." : "No card needed.";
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
    // Every touch of a slider restarts the clock; the sheet comes up only
    // once they have left the sliders alone for IDLE ms.
    const restart = () => {
      clearTimeout(idleTimer);
      if (autoShown || get("ndy_signed_up")) return;
      if (get(KEY)) return;   // said "Not now" once: never comes up by itself again
      idleTimer = setTimeout(() => {
        if (autoShown || !sheet.hidden) return;
        autoShown = true;
        open("calculator");
      }, IDLE);
    };
    r.addEventListener("input", () => { calcMoved = true; restart(); });
    r.addEventListener("change", restart);
    r.addEventListener("pointerdown", () => clearTimeout(idleTimer));
  });
  sheet.querySelector("[data-sheet-close]").addEventListener("click", () => close("not_now"));
  sheet.querySelector("[data-sheet-backdrop]").addEventListener("click", () => close("backdrop"));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) close("escape"); });
})();
