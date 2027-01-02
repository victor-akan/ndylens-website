#!/bin/bash
# Build the STAGING copy of the website: the same pages, wired to the staging app.
#
#   * every "Sign in" / "Go to app" link opens the staging app, not app.ndylens.com
#   * the early-access form hands the sign-up to the staging API by default (no ?ndyenv needed)
#   * search engines are told to stay away (noindex + robots.txt), so it never competes with
#     www.ndylens.com
#   * a small STAGING tag in the corner, so nobody mistakes it for the live site
#
# The live site is untouched: GitHub Pages still builds www.ndylens.com from main.
# Output: staging/site (served by staging/Dockerfile on Cloud Run as ndylens-website-staging).
set -euo pipefail
cd "$(dirname "$0")/.."
STAGING_APP="https://ndylens-frontend-staging-157638103135.europe-west1.run.app"

npm run build
rm -rf staging/site && cp -R _site staging/site
rm -f staging/site/CNAME            # the copy must never claim www.ndylens.com

# 1. App links -> staging app.
grep -rl "https://app.ndylens.com" staging/site --include='*.html' --include='*.js' \
  | while read -r f; do sed -i.bak "s#https://app.ndylens.com#${STAGING_APP}#g" "$f" && rm "$f.bak"; done

# 2. The form's default environment -> staging (script.js NDY_APP).
grep -q 'env || "production"' staging/site/script.js || { echo "NDY_APP default not found in script.js"; exit 1; }
sed -i.bak 's#env || "production"#env || "staging"#' staging/site/script.js && rm staging/site/script.js.bak

# 3. No Sheet, no Meta: script.js skips the Sheet and the Lead event when NDY_STAGING is set, and the
#    pixel script is swapped for an empty one so not even a PageView reaches the ad account.
find staging/site -name '*.html' | while read -r f; do
  perl -0pi -e 's{<head>}{<head><script>window.NDY_STAGING=true;</script>}i; s{https://connect\.facebook\.net/en_US/fbevents\.js}{data:text/javascript,}g' "$f"
done

# 4. Keep it out of search, and label it.
printf 'User-agent: *\nDisallow: /\n' > staging/site/robots.txt
export TAG='<div style="position:fixed;left:10px;bottom:10px;z-index:99999;background:#E0A93B;color:#0D0D0D;font:700 11px/1 Inter,sans-serif;letter-spacing:.08em;padding:6px 9px;border-radius:6px;pointer-events:none">STAGING</div>'
find staging/site -name '*.html' | while read -r f; do
  perl -0pi -e 's{<head>}{<head><meta name="robots" content="noindex, nofollow">}i; s{(<body[^>]*>)}{$1$ENV{TAG}}i' "$f"
done

# Checks: nothing still points at the live app, and the form defaults to staging.
! grep -rq "https://app.ndylens.com" staging/site --include='*.html' --include='*.js' || { echo "live app link left"; exit 1; }
grep -q 'env || "staging"' staging/site/script.js
! grep -rq "connect.facebook.net/en_US/fbevents.js" staging/site --include='*.html' || { echo "Meta pixel left in"; exit 1; }
grep -q "window.NDY_STAGING=true" staging/site/early-access.html
echo "staging site built: $(find staging/site -name '*.html' | wc -l | tr -d ' ') pages"
