import re
import time
import random
import pyodbc
from collections import Counter
from urllib.parse import urljoin, urlparse, urldefrag
from playwright.sync_api import sync_playwright

# =====================================================================
# CONFIGURATION
# =====================================================================
DB_CONNECTION = (
    "Driver={ODBC Driver 17 for SQL Server};"
    "Server=tcp:localhost,63464;"
    "Database=ClinimindsRegIntel;"
    "Trusted_Connection=yes;"
    "TrustServerCertificate=yes;"
)
MAX_DEPTH = 3                 # how many clicks away from the start page we go
MAX_PAGES_PER_TARGET = 150    # safety cap per authority
PAGE_TIMEOUT_MS = 30000
SAVE_DIRECT_FILES = False    # False = save only pages (listing/section pages), skip .pdf and /media/.../download links
HEADLESS = False              # keep False while debugging so you can see blocks/captchas

# --- politeness / resilience (NEW) ---
PAGE_DELAY_SEC = (1.5, 3.5)       # random pause between pages so sites don't throttle you
LOAD_RETRIES = 3                  # attempts per page before giving up on it
RETRY_BACKOFF_SEC = (5, 15, 30)   # wait before retry 1, 2, 3
COOLDOWN_AFTER_FAILS = 5          # this many pages failing IN A ROW = network/site problem
COOLDOWN_SEC = 120                # pause this long, then carry on
MAX_COOLDOWNS_PER_TARGET = 3      # after this many cooldowns, give up on that authority
RETRY_FAILED_PAGES_AT_END = True  # one extra pass over pages that failed

# "allow"         = URL path must contain one of these (keeps crawler inside useful sections)
# "extra_domains" = other hosts where this authority stores its files (saved, never crawled)
# These prefixes are STARTING POINTS. Check the [Debug] output and adjust per site.
TARGETS = [
    {
        "name": "US FDA",
        "country": "United States",
        "tier": 1,
        "url": "https://www.fda.gov/regulatory-information/search-fda-guidance-documents",
        "allow": ["/regulatory-information", "/media/", "/files/", "/drugs",
                  "/safety", "/inspections-compliance-enforcement-and-criminal-investigations"],
        "extra_domains": [],
    },
    {
        "name": "European Medicines Agency (EMA)",
        "country": "European Union",
        "tier": 1,
        "url": "https://www.ema.europa.eu/en/human-regulatory-overview/research-development/scientific-guidelines",
        "allow": ["/en/human-regulatory-overview", "/en/documents/"],
        "extra_domains": [],
    },
  {
        "name": "UK MHRA",
        "country": "United Kingdom",
        "tier": 1,
        "url": "https://www.gov.uk/search/all?organisations%5B%5D=medicines-and-healthcare-products-regulatory-agency&order=updated-newest",
         "allow": ["/drug-safety-update", "/drug-device-alerts", "/mhra", "/medicines"],
        "extra_domains": ["assets.publishing.service.gov.uk"],
    },
    {
        "name": "Health Canada",
        "country": "Canada",
        "tier": 2,
        "url": "https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/drug-product-database.html",
        "allow": ["/en/health-canada/services/drugs-health-products",
                  "/en/health-canada/services/drug-health-product-review-approval",
                  "/content/dam/hc-sc"],
        "extra_domains": [],
    },
    {
        "name": "TGA",
        "country": "Australia",
        "tier": 1,
        "url": "https://www.tga.gov.au/publications",
        "allow": ["/publications", "/resources", "/how-we-regulate", "/safety", "/sites/default/files"],
        "extra_domains": [],
    },
    {
        "name": "PMDA",
        "country": "Japan",
        "tier": 1,
        "url": "https://www.pmda.go.jp/english/review-services/reviews/0001.html",
        "allow": ["/english/"],
        "extra_domains": [],
    },
    {
        "name": "WHO Prequalification",
        "country": "Global (WHO)",
        "tier": 1,
        "url": "https://extranet.who.int/prequal/medicines/prequalified-lists",
        "allow": ["/prequal/"],
        "extra_domains": [],
    },
]

FILE_EXTENSIONS = (".pdf", ".doc", ".docx", ".xls", ".xlsx", ".zip", ".csv")

# Regex instead of plain substring matching, so "media" no longer kills
# "/media/12345/download" and "news" no longer kills "newsletter" etc.
EXCLUDE_RE = re.compile(
    r"press[-_ ]?release|/news\b|newsroom|/blog|\btender|vacanc|recruitment|careers|"
    r"advertis|sponsored|buy now|product demo|pricing plan|/opinion|editorial|"
    r"businessworld|economic times|hindustan times|according to reuters|"
    r"/core/|install\.php|/user/(login|register)|"
    # IQVIA exclusions:
    r"visa|immigration|hmrc|dvsa|companies-house|sic|standard-industrial|"
    r"state[-_ ]?law|senate[-_ ]?bill|assembly[-_ ]?bill|"
    r"pink[-_ ]?sheet|raps\b|\bdia\b|subscription[-_ ]?only|paid[-_ ]?access|"
    r"iec[-_ ]?standard|aami[-_ ]?standard|iso[-_ ]?full|astm[-_ ]?full|"
    r"full[-_ ]?monograph|usp[-_ ]?nf|bp[-_ ]?monograph|ph\.?\s?eur\.?",
    re.I,
)

RELEVANT_WORDS = [
    "regulation", "amendment", "gazette", "guidance", "guideline", "draft",
    "consultation", "notice", "circular", "order", "q&a", "safety", "alert",
    "labelling", "recall", "enforcement", "warning letter", "inspection",
    "import alert", "suspension", "committee", "agenda", "minutes",
    "recommendation", "pharmacopoeia", "standard", "form", "fee", "portal",
    "approval", "new drug", "pathway", "legislation", "act", "rule", "policy",
]

# First path segment that means "non-English version of the site"
SKIP_LANG_SEGMENTS = {
    "sl", "fi", "sv", "de", "fr", "es", "it", "pl", "pt", "bg", "cs", "da", "et",
    "el", "hr", "hu", "ga", "lv", "lt", "mt", "nl", "ro", "sk", "fra", "ja",
}

BLOCK_TITLES = ("access denied", "just a moment", "forbidden", "attention required", "captcha")
NOT_FOUND_TITLES = ("page not found", "404", "not found", "error 404", "no longer available")


# =====================================================================
# HELPERS
# =====================================================================
def norm_host(netloc):
    return netloc.lower().replace("www.", "", 1)


def clean_url(url):
    url, _ = urldefrag(url)
    return url.strip()


def is_file_url(url):
    return urlparse(url).path.lower().endswith(FILE_EXTENSIONS)


def skip_language(url):
    parts = [p for p in urlparse(url).path.split("/") if p]
    return bool(parts) and parts[0].lower() in SKIP_LANG_SEGMENTS


def in_scope(full_url, target, base_host):
    """Same site (or an allowed file host) AND inside an allowed section."""
    parsed = urlparse(full_url)
    host = norm_host(parsed.netloc)

    if host in [norm_host(d) for d in target["extra_domains"]]:
        return True  # file hosts: accept anything, we only save these

    if host != base_host:
        return False

    path = parsed.path.lower()
    return any(a in path for a in target["allow"])


def is_valid_regulatory_link(href, text):
    h = href.lower()
    t = (text or "").lower()

    # 1. Exclusions (news, press, tenders, ads...)
    if EXCLUDE_RE.search(h) or EXCLUDE_RE.search(t):
        return False

    # 2. Navigation junk
    if "skip to" in t or "here's how you know" in t:
        return False

    # 3. Direct files
    if is_file_url(h.split("?")[0]):
        return True

    # 4. Download endpoints (FDA /media/NNN/download, etc.)
    if "/media/" in h or "/download" in h:
        return True

    # 5. URL or link text mentions something regulatory
    if any(w in h for w in RELEVANT_WORDS):
        return True
    if len(t) > 15 and any(w in t for w in RELEVANT_WORDS):
        return True

    return False


def load_page(page, url):
    """
    Load a URL with retries. Returns (ok, error_text).
    - Retries network errors (ERR_ADDRESS_UNREACHABLE, DNS, timeouts) with a growing wait.
    - 'Navigation ... interrupted by another navigation' means the site is redirecting;
      we let the redirect finish and accept wherever the page landed.
    """
    last_err = ""
    for attempt in range(LOAD_RETRIES):
        try:
            page.goto(url, timeout=PAGE_TIMEOUT_MS, wait_until="domcontentloaded")
            return True, ""
        except Exception as e:
            msg = str(e)
            last_err = msg.split("\n")[0][:160]

            if "interrupted by another navigation" in msg:
                try:
                    page.wait_for_load_state("domcontentloaded", timeout=15000)
                    time.sleep(2)
                    if page.url and not page.url.startswith("about:"):
                        return True, ""      # redirect finished, page is usable
                except Exception:
                    pass

            if attempt < LOAD_RETRIES - 1:
                wait = RETRY_BACKOFF_SEC[min(attempt, len(RETRY_BACKOFF_SEC) - 1)]
                print(f"  ↻ load failed ({last_err[:80]}) - retry {attempt + 1}/{LOAD_RETRIES - 1} in {wait}s")
                time.sleep(wait)
    return False, last_err


def check_table(cursor):
    """Print SourceRegistry columns so insert problems are obvious. Returns PageUrl max length."""
    cursor.execute(
        "SELECT COLUMN_NAME, IS_NULLABLE, COLUMN_DEFAULT, CHARACTER_MAXIMUM_LENGTH "
        "FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'SourceRegistry'"
    )
    rows = cursor.fetchall()
    if not rows:
        raise RuntimeError("Table SourceRegistry not found in this database.")

    print("SourceRegistry columns:")
    page_url_len = None
    for name, nullable, default, max_len in rows:
        print(f"  - {name:<20} nullable={nullable:<3} default={default} maxlen={max_len}")
        if name.lower() == "pageurl":
            page_url_len = max_len
    print("  (Any NOT NULL column without a default, other than an identity column,"
          " will make the INSERT fail.)\n")
    return page_url_len


# =====================================================================
# MAIN
# =====================================================================
def discover_and_save():
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()
        page_url_maxlen = check_table(cursor)
    except Exception as e:
        print(f"Database setup failed: {e}")
        return

    # Load existing URLs once instead of one SELECT per link
    cursor.execute("SELECT PageUrl FROM SourceRegistry")
    known_urls = {row[0] for row in cursor.fetchall()}
    consecutive_fail = 0
    print(f"{len(known_urls)} URLs already in SourceRegistry.\n")

    summary = []   # (name, pages_ok, load_errors, new_links)

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=HEADLESS,
            args=["--disable-blink-features=AutomationControlled", "--start-maximized"],
        )
        context = browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1920, "height": 1080},
        )

        for target in TARGETS:
            print(f"\n🕷️  Deep scanning: {target['name']}")
            base_host = norm_host(urlparse(target["url"]).netloc)

            # fresh tab per authority so a half-finished redirect can't poison the next site
            page = context.new_page()

            queue = [(target["url"], 0)]
            visited = set()
            failed_urls = []
            retried_failed = False
            found_count = 0
            stats = Counter()
            consec_load_fail = 0
            cooldowns = 0
            gave_up = False

            while True:
                while queue:
                    current_url, depth = queue.pop(0)
                    current_url = clean_url(current_url)

                    if current_url in visited:
                        continue
                    if depth > MAX_DEPTH or len(visited) >= MAX_PAGES_PER_TARGET:
                        continue
                    visited.add(current_url)

                    time.sleep(random.uniform(*PAGE_DELAY_SEC))   # be polite

                    ok, err = load_page(page, current_url)
                    if not ok:
                        print(f"  ⚠️ Could not load {current_url[:70]}: {err[:90]}")
                        stats["load_error"] += 1
                        failed_urls.append((current_url, depth))
                        consec_load_fail += 1
                        if consec_load_fail >= COOLDOWN_AFTER_FAILS:
                            cooldowns += 1
                            if cooldowns > MAX_COOLDOWNS_PER_TARGET:
                                print(f"  ⛔ Giving up on {target['name']}: too many cooldowns. "
                                      "Check your internet/DNS/VPN, then run again.")
                                gave_up = True
                                queue.clear()
                                break
                            print(f"  ⏸️  {consec_load_fail} pages failed in a row - "
                                  f"cooling down {COOLDOWN_SEC}s (cooldown {cooldowns}/{MAX_COOLDOWNS_PER_TARGET})")
                            time.sleep(COOLDOWN_SEC)
                            consec_load_fail = 0
                        continue

                    consec_load_fail = 0
                    stats["pages_ok"] += 1

                    try:
                        try:
                            page.wait_for_selector("table, .datatable, #datatable, .view-content, main a",
                                                   timeout=10000)
                        except Exception:
                            time.sleep(3)

                        # trigger lazy-loaded content
                        try:
                            page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                            time.sleep(1)
                        except Exception:
                            pass

                        title = page.title() or ""
                        landed_url = page.url or current_url
                        print(f"  [Depth {depth}] {title[:50]!r} | {landed_url[:70]}")

                        tl = title.lower()
                        if any(b in tl for b in BLOCK_TITLES):
                            print("  ⛔ Looks like the site blocked the bot (title above). Skipping page.")
                            stats["blocked_page"] += 1
                            continue

                        if any(tl.startswith(n) or tl.startswith("error " + n) for n in NOT_FOUND_TITLES) \
                                or "page not found" in tl:
                            print("  ↷ 404 / page-not-found page - not scanning its links.")
                            stats["not_found_page"] += 1
                            continue

                        links = page.eval_on_selector_all(
                            "a[href]",
                            "els => els.map(e => ({href: e.href, text: (e.innerText || '').trim()}))",
                        )
                        print(f"  [Debug] {len(links)} raw links")

                        for link in links:
                            href = link.get("href", "")
                            text = (link.get("text") or "").strip()

                            if not href or href.lower().startswith(("javascript", "mailto", "tel")):
                                stats["junk_scheme"] += 1
                                continue

                            full_url = clean_url(urljoin(landed_url, href))

                            if skip_language(full_url):
                                stats["other_language"] += 1
                                continue

                            if not in_scope(full_url, target, base_host):
                                stats["out_of_scope"] += 1
                                continue

                            valid = is_valid_regulatory_link(full_url, text)

                            # ---- SAVE ----
                            is_direct_file = (is_file_url(full_url)
                                              or "/download" in full_url.lower()
                                              or "/media/" in full_url.lower())
                            if valid and is_direct_file and not SAVE_DIRECT_FILES:
                                stats["skipped_direct_file"] += 1
                            elif valid:
                                if full_url in known_urls:
                                    stats["already_saved"] += 1
                                elif page_url_maxlen and page_url_maxlen > 0 and len(full_url) > page_url_maxlen:
                                    stats["url_too_long_for_column"] += 1
                                else:
                                    try:
                                        cursor.execute(
                                            "INSERT INTO SourceRegistry (AuthorityName, Country, Tier, PageUrl) VALUES (?, ?, ?, ?)",
                                            target["name"], target["country"], target["tier"], full_url,
                                        )
                                        conn.commit()
                                        known_urls.add(full_url)
                                        found_count += 1
                                        consecutive_fail = 0
                                        print(f"  ✅ Saved: {full_url[:90]}")
                                    except Exception as e:
                                        conn.rollback()
                                        stats["insert_failed"] += 1
                                        consecutive_fail += 1
                                        print(f"  ❌ INSERT FAILED for {full_url[:60]}: {str(e)[:250]}")
                                        if consecutive_fail >= 5:
                                            print("\n⛔ 5 inserts in a row failed - fix the error above, then re-run.")
                                            raise SystemExit(1)
                            else:
                                stats["not_regulatory"] += 1

                            # ---- QUEUE for deeper crawling (HTML pages only, never files) ----
                            if (depth < MAX_DEPTH
                                    and not is_file_url(full_url)
                                    and not EXCLUDE_RE.search(full_url)
                                    and norm_host(urlparse(full_url).netloc) == base_host
                                    and full_url not in visited):
                                queue.append((full_url, depth + 1))

                        print(f"  [Debug] stats so far: {dict(stats)}")

                    except SystemExit:
                        raise
                    except Exception as e:
                        print(f"  ⚠️ Error processing {current_url[:60]}: {str(e)[:100]}")
                        stats["process_error"] += 1

                # queue is empty - one extra pass over pages that failed to load
                if (RETRY_FAILED_PAGES_AT_END and failed_urls and not retried_failed
                        and not gave_up):
                    retried_failed = True
                    print(f"\n  🔁 Retrying {len(failed_urls)} pages that failed to load "
                          f"(waiting 60s first)...")
                    time.sleep(60)
                    for u, d in failed_urls:
                        visited.discard(u)
                        queue.append((u, d))
                    stats["load_error_first_pass"] = stats["load_error"]
                    stats["load_error"] = 0
                    failed_urls = []
                    continue
                break

            try:
                page.close()
            except Exception:
                pass

            pages_ok = stats.get("pages_ok", 0)
            print(f"  Done. {found_count} new links saved for {target['name']} "
                  f"({len(visited)} pages visited, {pages_ok} loaded OK).")
            print(f"  Final stats: {dict(stats)}")
            if pages_ok == 0:
                print(f"  ❗ NO PAGE LOADED for {target['name']}. '0 new links' here means the scan "
                      f"FAILED, not that the site has nothing new.")
            summary.append((target["name"], pages_ok, stats.get("load_error", 0), found_count))

        browser.close()

    cursor.close()
    conn.close()

    print("\n" + "=" * 70)
    print("SUMMARY")
    print("=" * 70)
    for name, ok_pages, load_errs, new_links in summary:
        flag = "OK    " if ok_pages > 0 else "FAILED"
        print(f"  [{flag}] {name:<34} pages loaded: {ok_pages:<4} "
              f"load errors: {load_errs:<3} new links: {new_links}")
    failed = [s[0] for s in summary if s[1] == 0]
    if failed:
        print(f"\n⚠️ These authorities were NOT scanned (nothing loaded): {', '.join(failed)}")
        print("   Open one of their URLs in your normal browser, check VPN/DNS/internet, and re-run.")
    print("\nDiscovery complete!")


if __name__ == "__main__":
    discover_and_save()