"""Read-only public blog verification (no credentials, no publishing, no email)."""
import argparse
import datetime as dt
import json
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo

BASE = "https://www.ndylens.com"
LAGOS = ZoneInfo("Africa/Lagos")
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
RETRY_SECONDS = (0, 15, 30)


def stamp():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def normalized(text):
    return " ".join(unicodedata.normalize("NFKC", text).translate(
        str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"'})).split())


def select_posts(day, slug=None):
    result = []
    for path in sorted(Path("blog/posts").glob("*.md")):
        parts = path.read_text(encoding="utf-8").split("---", 2)
        if len(parts) != 3 or parts[0].strip():
            continue
        fields = {}
        for key, value in re.findall(r"^(title|slug|status|date):[ \t]*(.+)$", parts[1], re.M):
            value = value.strip()
            if value.startswith('"') and value.endswith('"'):
                try:
                    value = json.loads(value)
                except ValueError:
                    value = value[1:-1]
            elif value.startswith("'") and value.endswith("'"):
                value = value[1:-1].replace("''", "'")
            fields[key] = value
        if fields.get("status") != "published":
            continue
        current = fields.get("slug", path.stem)
        if not SLUG.fullmatch(current):
            continue
        if slug:
            if current != slug:
                continue
        elif not fields.get("date", "").startswith(day):
            continue
        result.append({"slug": current, "title": fields.get("title", ""), "date": fields.get("date", "")})
    return result


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.h1 = []
        self.body = []
        self.main = False
        self.in_h1 = False
        self.ld = None
        self.schemas = []
        self.canonical = ""
        self.meta = {}
        self.images = []
        self.links = []

    def handle_starttag(self, tag, pairs):
        a = dict(pairs)
        if tag == "main":
            self.main = True
        if tag == "h1":
            self.in_h1 = True
        if tag == "link" and "canonical" in a.get("rel", "").split():
            self.canonical = a.get("href", "")
        if tag == "meta":
            self.meta[a.get("name") or a.get("property")] = a.get("content", "")
        if tag == "script" and a.get("type") == "application/ld+json":
            self.ld = []
        if self.main and tag == "img" and a.get("src"):
            self.images.append(a["src"])
        if self.main and tag == "a" and a.get("href"):
            self.links.append(a["href"])

    def handle_endtag(self, tag):
        if tag == "main":
            self.main = False
        if tag == "h1":
            self.in_h1 = False
        if tag == "script" and self.ld is not None:
            try:
                self.schemas.append(json.loads("".join(self.ld)))
            except ValueError:
                pass
            self.ld = None

    def handle_data(self, data):
        if self.in_h1:
            self.h1.append(data)
        if self.main:
            self.body.append(data)
        if self.ld is not None:
            self.ld.append(data)


def postings(obj):
    if isinstance(obj, dict):
        if obj.get("@type") == "BlogPosting" or (
            isinstance(obj.get("@type"), list) and "BlogPosting" in obj["@type"]
        ):
            yield obj
        for child in obj.values():
            yield from postings(child)
    elif isinstance(obj, list):
        for item in obj:
            yield from postings(item)


def fetch(url):
    if urllib.parse.urlparse(url).hostname not in {"www.ndylens.com", "ndylens.com"}:
        return {"kind": "unavailable", "url": url, "error": "unexpected host"}
    request = urllib.request.Request(url, headers={
        "User-Agent": "NDYLens-Public-Blog-Verifier/1.0",
        "Cache-Control": "no-cache", "Accept-Encoding": "identity",
    })
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return {"kind": "ok", "url": url, "final_url": response.geturl(), "status": response.status,
                    "type": response.headers.get_content_type(), "robots": response.headers.get("X-Robots-Tag", ""),
                    "body": response.read(8_000_000)}
    except urllib.error.HTTPError as exc:
        # Permission and rate limit errors describe observer access, not public absence.
        return {"kind": "http", "url": url, "status": exc.code}
    except (urllib.error.URLError, OSError, TimeoutError) as exc:
        return {"kind": "unavailable", "url": url, "error": str(exc)}


def summarize(response):
    return {key: value for key, value in response.items() if key != "body"}


def check(post, request=fetch):
    url = f"{BASE}/blog/{post['slug']}/"
    expected = normalized(post["title"])
    checks = {}
    requests = {}
    def get(label, target):
        response = request(target)
        requests[label] = summarize(response)
        return response

    article = get("article", url)
    if article["kind"] != "ok":
        return {"checks": checks, "requests": requests, "state": "UNAVAILABLE" if (
            article["kind"] == "unavailable" or article.get("status") in {401, 403, 429}
        ) else "HTTP_FAILURE_CANDIDATE"}
    if article.get("type") != "text/html":
        return {"checks": checks, "requests": requests, "state": "UNAVAILABLE"}
    page = Page()
    page.feed(article["body"].decode("utf-8", errors="replace"))
    schema = list(postings(page.schemas))
    checks.update({
        "correct_title": bool(expected) and normalized("".join(page.h1)) == expected,
        "article_body": len(normalized(" ".join(page.body))) >= 300,
        "canonical": page.canonical == url,
        "indexable": "noindex" not in (page.meta.get("robots", "") + article.get("robots", "")).lower(),
        "og_title": normalized(page.meta.get("og:title", "")) == expected,
        "og_description": bool(page.meta.get("og:description")),
        "og_image": bool(page.meta.get("og:image")),
        "blogposting": any(normalized(item.get("headline", "")) == expected and
                           item.get("datePublished") for item in schema),
        "cta": any("/early-access.html" in link for link in page.links),
    })
    for label, raw in [("featured_image", page.images[0] if page.images else ""),
                       ("og_image_http", page.meta.get("og:image", ""))]:
        if not raw:
            checks[label] = False
            continue
        image = get(label, urllib.parse.urljoin(url, raw))
        checks[label] = image["kind"] == "ok" and image.get("type", "").startswith("image/") and bool(image.get("body"))
    for label, target, tag in [("sitemap", BASE + "/sitemap.xml", "loc"),
                                ("feed", BASE + "/blog/feed.xml", "link")]:
        response = get(label, target)
        if response["kind"] != "ok":
            checks[label] = False
            continue
        try:
            root = ET.fromstring(response["body"])
            checks[label] = any(element.tag.rsplit("}", 1)[-1] == tag and
                                (element.text or "").strip() == url for element in root.iter())
        except ET.ParseError:
            checks[label] = False
    if all(checks.values()):
        state = "VERIFIED_LIVE"
    elif any(r["kind"] == "unavailable" or r.get("status") in {401, 403, 429} for r in requests.values()):
        state = "UNAVAILABLE"
    else:
        state = "PUBLIC_CHECK_FAILED_CANDIDATE"
    return {"checks": checks, "requests": requests, "state": state}


def verdict(attempts):
    if any(a["state"] == "VERIFIED_LIVE" for a in attempts):
        return "VERIFIED_LIVE"
    if len(attempts) != len(RETRY_SECONDS):
        return "VERIFICATION_UNAVAILABLE"
    if all(a["state"] == "HTTP_FAILURE_CANDIDATE" for a in attempts):
        codes = [a["requests"]["article"].get("status") for a in attempts]
        if all(code in {404, 410} for code in codes) or all(code and 500 <= code < 600 for code in codes):
            return "REPEATED_ARTICLE_HTTP_FAILURE"
    if all(a["state"] == "PUBLIC_CHECK_FAILED_CANDIDATE" for a in attempts):
        common = set(k for k, v in attempts[0]["checks"].items() if not v)
        for attempt in attempts[1:]:
            common &= {k for k, v in attempt["checks"].items() if not v}
        if common:
            return "REPEATED_PUBLIC_CHECK_FAILURE"
    return "VERIFICATION_UNAVAILABLE"


def self_test():
    live = {"state": "VERIFIED_LIVE"}
    unavailable = {"state": "UNAVAILABLE"}
    missing = {"state": "HTTP_FAILURE_CANDIDATE", "requests": {"article": {"status": 404}}}
    forbidden = {"state": "HTTP_FAILURE_CANDIDATE", "requests": {"article": {"status": 403}}}
    defect = {"state": "PUBLIC_CHECK_FAILED_CANDIDATE", "checks": {"sitemap": False}}
    assert verdict([unavailable] * 3) == "VERIFICATION_UNAVAILABLE"
    assert verdict([forbidden] * 3) == "VERIFICATION_UNAVAILABLE"
    assert verdict([missing] * 3) == "REPEATED_ARTICLE_HTTP_FAILURE"
    assert verdict([missing, unavailable, live]) == "VERIFIED_LIVE"
    assert verdict([missing, unavailable, missing]) == "VERIFICATION_UNAVAILABLE"
    assert verdict([defect] * 3) == "REPEATED_PUBLIC_CHECK_FAILURE"
    print("Classification tests passed.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--slug", default="")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if args.slug and not SLUG.fullmatch(args.slug):
        parser.error("Invalid slug")
    day = dt.datetime.now(LAGOS).date().isoformat()
    posts = select_posts(day, args.slug or None)
    if not posts:
        print(json.dumps({"date_lagos": day, "checked_at": stamp(), "result": "NO_EXPECTED_SOURCE",
                          "detail": "No matching published source on this checkout. Consult the calendar."}))
        return
    for post in posts:
        attempts = []
        for delay in RETRY_SECONDS:
            if delay:
                time.sleep(delay)
            observed = check(post)
            observed["checked_at"] = stamp()
            attempts.append(observed)
            print(json.dumps({"date_lagos": day, "post": post, "attempt": observed}), flush=True)
            if observed["state"] == "VERIFIED_LIVE":
                break
        print("BLOG_VERIFICATION_RESULT " + json.dumps({"date_lagos": day, "checked_at": stamp(),
              "post": post, "result": verdict(attempts), "attempt_count": len(attempts)}), flush=True)


if __name__ == "__main__":
    main()
