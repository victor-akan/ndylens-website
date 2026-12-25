# Early-access tracking

The site is static (GitHub Pages), so there is no server and no database.
The Google Apps Script Web App in `google-apps-script.gs` is both, writing to
one Google Sheet.

## One-time setup

1. Open the Sheet → **Extensions → Apps Script**.
2. Replace the script contents with `google-apps-script.gs`.
3. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Copy the `/exec` URL into `SHEETS_WEB_APP_URL` at the top of `script.js`.
5. Run `testSpots()` once from the editor to approve the permissions prompt.

**Re-deploy after every edit to the script** (Deploy → Manage deployments →
edit → New version). Saving alone does not update the live URL.

## What gets recorded

Three tabs, created automatically:

| Tab | Contents |
| --- | --- |
| `Leads` | One row per application. Unchanged from before, plus `sessionId`, `status`, `notes` appended at the end. |
| `Events` | One row per funnel event. |
| `Dashboard` | Funnel summary. Run `rebuildDashboard()` to refresh. |

Events captured:

| Event | Fires when |
| --- | --- |
| `page_view` | any page loads |
| `scroll_depth` | 25 / 50 / 75 / 100% of **any** page, application page included |
| `page_engaged` | 10 / 30 / 60 / 120 seconds of *visible* time on the page |
| `page_exit` | leaving — `detail` carries the exact seconds and furthest scroll |
| `cta_click` | any "Get early access" button — the `detail` column says which one |
| `form_view` | the application page loads — **on load**, not on reaching the form |
| `form_start` | first keystroke in any field |
| `form_step` | furthest section reached (1–3) |
| `form_validation_fail` | submit blocked — `detail` names the offending field |
| `form_abandon` | left without submitting — `detail` lists the still-empty required fields |
| `form_submit_ok` / `form_submit_error` | outcome of the submission |
| `verify_email_sent` / `verify_email_resent` / `verify_email_confirmed` | email link sent, sent again, tapped (app API on only) |
| `verify_phone_sent` / `verify_phone_resent` / `verify_phone_confirmed` | WhatsApp code sent, sent again, accepted |
| `verify_phone_wrong_code` | a code was refused; `detail` is the app's message |
| `verify_email_changed` / `verify_phone_changed` | a sent or confirmed value was edited or changed, so it is no longer confirmed |
| `verify_error` | a send failed; `detail` is `email start: network` or the HTTP status |
| `verify_unavailable` | the app has no verification routes (404/405), so the form fell back to no verification |

Every event carries the traffic source, device, viewport, and a random
session id, so the funnel can be split by where people came from.

**Reading these honestly.** `form_view` fires when the application page
*loads*, so for anyone who arrives straight on that page — which is where
the ads point — it is a duplicate of `page_view`, not evidence that someone
reached the form. `form_start` (first field focused) is the first event that
proves a human engaged with it. And until 2026-10-17 `scroll_depth` was
switched off on the application page, so no scroll data exists there before
that date; absent is not the same as zero.

## The early-access spots

`TOTAL_SPOTS` (currently 100) is set in **two** places and they must agree:
`google-apps-script.gs` (authoritative) and `script.js` (fallback text only).

The count is `Leads` rows with a unique email, excluding any row whose
`status` is `rejected`, `withdrawn`, `declined`, `duplicate`, or `test`.
So to free a spot back up, type one of those into the `status` column.

The number is read by the page at load and rendered into any element with a
`data-spots` attribute. It is cached server-side for 60 seconds. If the fetch
fails the hard-coded fallback text stays on screen, so a broken endpoint never
shows a blank or a zero.

## Pipeline

The `status` column starts at `applied`. Overwrite it as people move along —
e.g. `contacted`, `paid`, `onboarded`. Only the five statuses listed above
release a spot; everything else still counts as taken.

## Notes

- Events are queued in the browser and flushed in batches (every 4s, and on
  page exit via `sendBeacon`) to stay well inside Apps Script quotas.
- No cookies and no third-party analytics. Identifiers are random values in
  the visitor's own `localStorage` / `sessionStorage`. `privacy.html` describes
  this in section 2.
- Tracking is wrapped so that it can never throw or block a form submission.

## Where a visitor came from (rewritten 2026-12-07)

Every page load records two touches before anything is sent:

- **first touch** (`localStorage.ndy_first_touch`): where this visitor came from the very first time.
- **entry touch** (`sessionStorage.ndy_entry_touch`): where THIS visit came from. Walking from the homepage
  to the form never overwrites it; only a new tagged link or another site does.

Until 2026-12-07 the first touch was saved only when the form was SUBMITTED, so anyone who read the
homepage first was recorded as coming from "ndylens.com" (55 of the first 96 applications). The
dashboard shows those as "not recorded (before 7 Dec)".

Channels (`bucketFromSource` in script.js, `channelOf_` in the Apps Script; keep them in step):

| Channel | Means |
| --- | --- |
| `meta ads` | a Meta link ad: `utm_medium=paid` with a meta/facebook/instagram source |
| `instagram` | our Instagram profile or bio link (Instagram tags it `utm_source=ig&utm_medium=social&utm_content=link_in_bio`), organic OR after a profile-visit ad |
| `ai assistant` | ChatGPT, Perplexity, Claude, Gemini, Copilot |
| `direct` | no source at all |

Link ads must carry `utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}`.
The ad name (`utm_content`) is saved on every event and every application.

The application also asks **"Where did you hear about NDYLens?"** (`heardAbout`, Leads column AM),
the only way to tell a profile-visit-ad sign-up from an organic Instagram one.

The Dashboard adds: sign-ups by source (from Leads, one per email, tests and staging left out),
Meta link ads by campaign (visits, form starts, sign-ups, and which ad), and the answers to the question.
Staging and laptop traffic (any host that is not ndylens.com) is left out of every count.

