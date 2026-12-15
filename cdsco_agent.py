import argparse
import asyncio
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from urllib.parse import urljoin

import pyodbc

# Windows consoles default to cp1252
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(errors="replace")

# --- SQL SERVER CONNECTION ---
DB_CONNECTION = (
    "Driver={ODBC Driver 17 for SQL Server};"
    "Server=NIKITA_PC\\SQLEXPRESS;"
    "Database=ClinimindsRegIntel;"
    "Trusted_Connection=yes;"
)

# Always crawled, in addition to the active rows in SourceRegistry
CDSCO_TARGETS = [
    {"name": "CDSCO - Gazette Notifications", "url": "https://cdsco.gov.in/opencms/opencms/en/Notifications/Gazette-Notifications"},
    {"name": "CDSCO - Circulars", "url": "https://cdsco.gov.in/opencms/opencms/en/Notifications/Circulars/"},
    {"name": "CDSCO - Public Notices", "url": "https://cdsco.gov.in/opencms/opencms/en/Notifications/Public-Notices/"},
    {"name": "CDSCO - Committee Recommendations (SEC)", "url": "https://www.cdsco.gov.in/opencms/opencms/en/Committees/SEC/"},
]

INCLUDE_KEYWORDS = [
    "gazette", "notification", "amendment", "rule", "regulation", "g.s.r", "s.o.",
    "guidance", "guideline", "draft", "consultation", "comment",
    "circular", "notice", "office order", "q&a", "faq",
    "safety communication", "alert", "labelling", "labeling", "recall", "field safety", "advisory",
    "enforcement", "warning letter", "inspection", "import alert", "suspension", "cancellation", "prohibition",
    "committee", "meeting", "minutes", "agenda", "recommendation",
    "pharmacopoeia", "standard", "specification",
    "fee", "form", "procedure", "portal", "sugam",
    "approval", "new drug", "pathway",
]

EXCLUDE_KEYWORDS = [
    "press release", "media", "news", "reported", "according to reuters",
    "businessworld", "economic times", "hindustan times",
    "sponsored", "advertisement", "buy now", "product demo", "pricing plan",
    "opinion", "editorial", "analysis", "commentary", "blog",
    "recruitment", "vacancy", "quotation", "tender", "hiring",
]

DOCUMENT_EXTENSIONS = [".pdf", ".doc", ".docx", ".xls", ".xlsx"]

PAGE_TIMEOUT_MS = 90000
CRAWL_ATTEMPTS = 3
BATCH_SIZE = 40  # links sent to the model per request
DEFAULT_MODEL = "gemini-3.8-flash"

ROOT = Path(__file__).resolve().parent
STATE_FILE = ROOT / "cdsco_agent_state.json"
REVIEWS_DIR = ROOT / "store" / "reviews"


def load_state() -> dict:
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    return {"seen_hashes": [], "last_run": None}


def save_state(seen: set):
    state = {"seen_hashes": sorted(seen), "last_run": datetime.now().isoformat()}
    STATE_FILE.write_text(json.dumps(state, indent=2), encoding="utf-8")


def load_env():
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def load_targets() -> list[dict]:
    """CDSCO pages plus active SourceRegistry rows, without duplicate URLs."""
    targets = list(CDSCO_TARGETS)
    conn = pyodbc.connect(DB_CONNECTION)
    try:
        cursor = conn.execute("SELECT * FROM SourceRegistry")
        columns = [c[0].lower() for c in cursor.description]
        rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
    finally:
        conn.close()

    url_col = next((c for c in ("url", "sourceurl", "pageurl") if c in columns), None)
    if not url_col:
        raise RuntimeError(f"No URL column found in SourceRegistry. Columns: {columns}")
    name_col = next((c for c in ("sourcename", "name", "authorityname", "authority") if c in columns), None)

    known = {t["url"].rstrip("/").lower() for t in targets}
    for row in rows:
        if "isactive" in columns and not row["isactive"]:
            continue
        url = (row[url_col] or "").strip()
        if not url.startswith("http") or url.rstrip("/").lower() in known:
            continue
        known.add(url.rstrip("/").lower())
        name = str(row[name_col]) if name_col and row[name_col] else url
        targets.append({"name": name, "url": url})
    return targets


def excerpt_for_model(markdown: str) -> str:
    keywords = ("gazette", "circular", "notice", "g.s.r", "guidance", "committee", "alert", "recall")
    kept = []
    for line in markdown.splitlines():
        lower = line.lower()
        if any(ext in lower for ext in DOCUMENT_EXTENSIONS) or any(kw in lower for kw in keywords):
            kept.append(line.strip())
    text = "\n".join(kept) if kept else markdown[-8000:]
    return text[:12000]


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", errors="ignore")).hexdigest()[:16]


def doc_id(item: dict) -> str:
    return content_hash(item["url"] + item["label"])


def is_relevant(text: str, url: str = "") -> bool:
    lower = (text + " " + url).lower()
    # Exclude words are checked against the link text only: URL paths on
    # other regulators' sites (e.g. FDA /news-events/, /media/<id>/download) contain them
    text_lower = text.lower()
    if any(kw in text_lower for kw in EXCLUDE_KEYWORDS):
        strong = ["gazette", "g.s.r", "s.o.", "amendment", "circular", "guidance", "alert"]
        if not any(si in lower for si in strong):
            return False
    return any(kw in lower for kw in INCLUDE_KEYWORDS)


def is_document_url(url: str) -> bool:
    lower = url.lower()
    if any(ext in lower for ext in DOCUMENT_EXTENSIONS):
        return True
    return "/media/" in lower and "/download" in lower  # FDA style


def extract_document_links(markdown: str, base_url: str) -> list[dict]:
    docs = []
    for match in re.finditer(r"\[([^\]]+)\]\(([^)]+)\)", markdown):
        label, href = match.group(1).strip(), match.group(2).strip()
        # Markdown links may carry a title: [label](url "title")
        href = href.split(" ", 1)[0]
        if href.startswith(("mailto:", "tel:", "javascript:", "#")):
            continue
        href = urljoin(base_url, href)
        if not href.startswith("http"):
            continue
        is_doc = is_document_url(href)
        if is_doc or is_relevant(label, href):
            docs.append({"label": label, "url": href, "is_document": is_doc})
    return docs


def collect_new_findings(source_name: str, source_url: str, markdown: str, seen: set) -> list[dict]:
    """Return unseen links. Nothing is marked as seen here."""
    docs = extract_document_links(markdown, source_url or "https://cdsco.gov.in/")
    print(f"   Found {len(docs)} candidate document links")
    findings, picked = [], set()
    for doc in docs:
        key = doc_id(doc)
        if key in seen or key in picked or len(doc["label"]) < 5 or not is_relevant(doc["label"], doc["url"]):
            continue
        picked.add(key)
        findings.append({
            "source_page": source_name,
            "label": doc["label"],
            "url": doc["url"],
            "is_pdf": doc["is_document"],
            "found_at": datetime.now().isoformat(),
        })
    return findings


def save_to_sql(authority, headline, summary, categories, impact, doc_type, source_url, raw_json) -> bool:
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        try:
            conn.execute(
                """
                INSERT INTO UpdateRecords
                    (AuthorityName, Headline, AISummary, Categories, ImpactRating, DocumentType, SourceUrl, RawJSON)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                authority, headline, summary, categories, impact, doc_type, source_url, raw_json,
            )
            conn.commit()
        finally:
            conn.close()
        print(f"   ✅ Saved to SQL Server: {headline[:40]}...")
        return True
    except Exception as e:
        print(f"   ❌ Failed to save to SQL: {e}")
        return False


def ai_review(source_name: str, source_url: str, findings: list[dict], excerpt: str) -> dict:
    """Return the model's brief, or {} if the request or its output failed."""
    load_env()
    api_key = os.environ.get("AI_API_KEY", "").strip()
    api_url = os.environ.get("AI_API_URL", "").strip().rstrip("/")
    model = os.environ.get("AI_MODEL", DEFAULT_MODEL).strip()
    if not api_key or not api_url:
        print("   AI skipped: AI_API_KEY or AI_API_URL is not set")
        return {}

    # Accept either the base URL or the full endpoint
    endpoint = api_url if api_url.endswith("/chat/completions") else api_url + "/chat/completions"

    system_prompt = (
        "You are an expert global pharmaceutical regulatory analyst. "
        "Read the following text and extract the key regulatory intelligence. "
        "Use only what is in the supplied text. "
        "Return the output STRICTLY as a JSON object. Do not include markdown formatting. "
        "JSON keys required: "
        "authority (e.g., US FDA, EMA, CDSCO), "
        "headline (15 words max), "
        "summary (60-120 words), "
        "categories (array of strings from: Clinical Trials, Pharmaceuticals, Medical Devices, "
        "Biotechnology, Biosimilars, Biologics, Vaccines, GMP, GLP, Pharmacovigilance, "
        "Materiovigilance, Food, Animal Health), "
        "impact_rating (High, Medium, Low, Informational), "
        "document_type (Guidance, Regulation, Safety Alert, Notice, Enforcement, Approval), "
        "recommended_action (What should a regulatory professional do?)."
    )
    payload = {
        "model": model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps({
                "source_page": source_name,
                "source_url": source_url,
                "new_links": findings,
                "page_excerpt": excerpt,
            }, ensure_ascii=False)},
        ],
    }
    request = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            body = json.loads(response.read().decode("utf-8"))
        content = body["choices"][0]["message"]["content"].strip()
        if content.startswith("```"):
            content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.IGNORECASE)
        review = json.loads(content)
    except urllib.error.HTTPError as e:
        print(f"   AI request failed: HTTP {e.code} at {endpoint} (model: {model})")
        print(f"   Server says: {e.read().decode(errors='replace')[:500]}")
        return {}
    except Exception as e:
        print(f"   AI request failed: {e}")
        return {}

    if not isinstance(review, dict) or not review.get("summary"):
        print("   AI returned an unusable response")
        return {}
    return review


def save_review(source_name: str, source_url: str, findings: list[dict], review: dict) -> bool:
    REVIEWS_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    path = REVIEWS_DIR / f"{stamp}.json"
    record = {
        "source_page": source_name,
        "source_url": source_url,
        "reviewed_at": datetime.now().isoformat(),
        "findings": findings,
        "ai": review,
    }
    path.write_text(json.dumps(record, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"   Brief saved to: {path}")

    return save_to_sql(
        review.get("authority") or source_name,
        str(review.get("headline") or "No Title"),
        str(review.get("summary") or ""),
        json.dumps(review.get("categories") or []),
        review.get("impact_rating") or "Informational",
        review.get("document_type") or "Notice",
        source_url,
        json.dumps(record),
    )


def review_findings(source_name: str, source_url: str, markdown: str, findings: list[dict], seen: set) -> bool:
    """Brief the findings in batches. Mark links as seen only after they are saved."""
    if not findings:
        print("   No new regulatory documents on this page.")
        return True

    print(f"   {len(findings)} new document(s). Asking the model for a brief.")
    excerpt = excerpt_for_model(markdown)
    for start in range(0, len(findings), BATCH_SIZE):
        batch = findings[start:start + BATCH_SIZE]
        review = ai_review(source_name, source_url, batch, excerpt)
        if not review or not save_review(source_name, source_url, batch, review):
            return False  # unsaved links are retried on the next run
        print(review["summary"])
        seen.update(doc_id(f) for f in batch)
        save_state(seen)
    return True


async def crawl_with_retry(crawler, url: str, config):
    for attempt in range(1, CRAWL_ATTEMPTS + 1):
        try:
            result = await crawler.arun(url=url, config=config)
            if result.success:
                return result
            error = result.error_message or "unknown error"
        except Exception as e:
            error = str(e)
        print(f"   Attempt {attempt} failed: {error.strip().splitlines()[0][:200]}")
        if attempt < CRAWL_ATTEMPTS:
            await asyncio.sleep(5 * attempt)
    return None


async def run_agent(limit: int = 0) -> list[str]:
    from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig, CacheMode

    seen = set(load_state().get("seen_hashes") or [])
    targets = load_targets()
    if limit > 0:
        targets = targets[:limit]
    print(f"{len(targets)} page(s) to check")

    browser_config = BrowserConfig(headless=True, verbose=False)
    run_config = CrawlerRunConfig(
        cache_mode=CacheMode.BYPASS,
        word_count_threshold=10,
        excluded_tags=["nav", "footer", "header", "script", "style"],
        wait_for="body",
        wait_until="domcontentloaded",
        page_timeout=PAGE_TIMEOUT_MS,
    )

    failed = []
    async with AsyncWebCrawler(config=browser_config) as crawler:
        for number, target in enumerate(targets, 1):
            print(f"\n🔍 [{number}/{len(targets)}] {target['name']}")
            try:
                result = await crawl_with_retry(crawler, target["url"], run_config)
                if result is None:
                    failed.append(target["url"])
                    continue
                markdown = str(result.markdown or "")
                print(f"   ✅ Fetched {len(markdown)} chars")
                found = collect_new_findings(target["name"], target["url"], markdown, seen)
                if not review_findings(target["name"], target["url"], markdown, found, seen):
                    failed.append(target["url"])
            except Exception as e:
                print(f"   ⚠️ Error: {e}")
                failed.append(target["url"])

    save_state(seen)
    return failed


def run_on_extracted_file(markdown_path: Path, source_url: str, watch_id: str) -> bool:
    markdown = markdown_path.read_text(encoding="utf-8", errors="replace")
    source_name = source_url or watch_id or markdown_path.name
    print(f"Reviewing extracted page: {source_name}")

    seen = set(load_state().get("seen_hashes") or [])
    findings = collect_new_findings(source_name, source_url, markdown, seen)
    return review_findings(source_name, source_url, markdown, findings, seen)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", help="Markdown already extracted from a changed page")
    parser.add_argument("--url", default="", help="Page URL that changed")
    parser.add_argument("--watch", default="", help="changedetection.io watch id")
    parser.add_argument("--limit", type=int, default=0, help="Check only the first N pages (for testing)")
    args = parser.parse_args()

    if args.file:
        sys.exit(0 if run_on_extracted_file(Path(args.file), args.url, args.watch) else 2)

    failed_pages = asyncio.run(run_agent(args.limit))
    if failed_pages:
        print("\n⚠️ Pages not fully processed:", *failed_pages, sep="\n  ")
        sys.exit(2)