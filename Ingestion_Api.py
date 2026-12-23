from fastapi import FastAPI, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
import pyodbc
import json
import os
import re
import hashlib
import requests
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse
from docling.document_converter import DocumentConverter

app = FastAPI(title="Production Ingestion API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

STORE_DIR = "./store"
os.makedirs(f"{STORE_DIR}/originals", exist_ok=True)
os.makedirs(f"{STORE_DIR}/texts", exist_ok=True)

DB_CONNECTION = (
    "Driver={ODBC Driver 17 for SQL Server};"
    "Server=NIKITA_PC\\SQLEXPRESS;"
    "Database=ClinimindsRegIntel;"
    "Trusted_Connection=yes;"
)

converter = DocumentConverter()

# --- IQVIA SCOPE RULES: ALLOWED / EXCLUDED ---
ALLOWED_AUTHORITIES = {
    "US FDA",
    "Health Canada",
    "EMA",
    "CDSCO",
    "UK MHRA",
    "TGA",
    "PMDA",
    "WHO Prequalification"
}

# Alias mapping so long watch titles / AI outputs normalize to allowed names
AUTHORITY_ALIASES = {
    "European Medicines Agency (EMA)": "EMA",
    "European Medicines Agency": "EMA",
    "EMA": "EMA",
    "MHRA": "UK MHRA",
    "Medicines and Healthcare products Regulatory Agency": "UK MHRA",
    "UK MHRA": "UK MHRA",
    "Therapeutic Goods Administration": "TGA",
    "Therapeutic Goods Administration (TGA)": "TGA",
    "TGA": "TGA",
    "Pharmaceuticals and Medical Devices Agency": "PMDA",
    "Pharmaceuticals and Medical Devices Agency (PMDA)": "PMDA",
    "PMDA": "PMDA",
    "WHO": "WHO Prequalification",
    "WHO Prequalification": "WHO Prequalification",
    "Health Canada": "Health Canada",
    "US FDA": "US FDA",
    "FDA": "US FDA",
    "CDSCO": "CDSCO",
    "Central Drugs Standard Control Organization": "CDSCO",
}

EXCLUDED_URL_PATTERNS = re.compile(
    r"visa|immigration|hmrc|dvsa|company|companies-house|sic|standard-industrial|"
    r"state[-_ ]?law|senate[-_ ]?bill|assembly[-_ ]?bill|"
    r"pink[-_ ]?sheet|raps\b|\bdia\b|subscription[-_ ]?only|"
    r"iec[-_ ]?standard|aami[-_ ]?standard|iso[-_ ]?full|astm[-_ ]?full|"
    r"full[-_ ]?monograph|usp[-_ ]?nf|bp[-_ ]?monograph",
    re.I
)

EXCLUDED_LABEL_PATTERNS = re.compile(
    r"skip to|accessibility|british sign language|back to top|in this section|"
    r"vacancy|recruitment|tender|privacy notice|contact us|feedback|"
    r"sign up|subscribe|newsletter|follow us|social media",
    re.I
)

# --- HELPERS ---
def is_excluded_url(url: str) -> bool:
    if not url:
        return True
    if "#" in url:
        return True
    return bool(EXCLUDED_URL_PATTERNS.search(url))

def is_excluded_label(label: str) -> bool:
    if not label:
        return True
    return bool(EXCLUDED_LABEL_PATTERNS.search(label))

def clean_findings(findings: list) -> list:
    cleaned = []
    seen = set()
    for f in findings:
        url = f.get("url", "")
        label = f.get("label", "")
        if is_excluded_url(url) or is_excluded_label(label):
            continue
        if url in seen:
            continue
        seen.add(url)
        cleaned.append(f)
    return cleaned

def normalize_authority(name: str) -> str:
    if not name:
        return ""
    cleaned = name.strip()
    if cleaned in AUTHORITY_ALIASES:
        return AUTHORITY_ALIASES[cleaned]
    # Try case-insensitive match
    for k, v in AUTHORITY_ALIASES.items():
        if k.lower() == cleaned.lower():
            return v
    return cleaned

def row_exists(content_hash: str) -> bool:
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM UpdateRecords WHERE RawJSON LIKE ?", f"%{content_hash}%")
        exists = cursor.fetchone() is not None
        conn.close()
        return exists
    except Exception:
        return False

# --- WEBHOOK ---
@app.post("/webhook")
async def receive_webhook(payload: dict, background_tasks: BackgroundTasks):
    url = None
    if "title" in payload and "http" in payload["title"]:
        parts = payload["title"].split("-")
        for part in parts:
            if part.strip().startswith("http"):
                url = part.strip()
                break

    if not url and "message" in payload and "http" in payload["message"]:
        match = re.search(r'https?://[^\s<]+', payload["message"])
        if match:
            url = match.group(0)

    if not url:
        url = payload.get("source_url") or payload.get("url")

    if not url or is_excluded_url(url):
        return {"status": "ignored", "reason": "no url or excluded url"}

    print(f"[webhook] Received change for: {url}")
    background_tasks.add_task(process_document, url)
    return {"status": "accepted"}

# --- DOCUMENT PROCESSING ---
def process_document(url: str):
    try:
        resp = requests.get(url, timeout=60, headers={"User-Agent": "Mozilla/5.0"})
        resp.raise_for_status()
        raw = resp.content
        content_hash = hashlib.sha256(raw).hexdigest()

        parsed_url = urlparse(url)
        ext = os.path.splitext(parsed_url.path)[1].lower() or ".html"
        original_path = f"{STORE_DIR}/originals/{content_hash}{ext}"

        if os.path.exists(original_path):
            print(f"[skip] Already processed: {content_hash}")
            return

        with open(original_path, "wb") as f:
            f.write(raw)

        print("[docling] Extracting text...")
        result = converter.convert(original_path)
        text = result.document.export_to_markdown()

        with open(f"{STORE_DIR}/texts/{content_hash}.md", "w", encoding="utf-8") as f:
            f.write(text)

        print("[ai] Sending to Gemini with IQVIA scope rules...")
        analyze_with_ai(url, text, content_hash)

    except Exception as e:
        print(f"[error] Processing failed: {e}")

# --- AI ANALYSIS WITH IQVIA SCOPE ---
def analyze_with_ai(url: str, markdown: str, content_hash: str):
    env_path = Path(__file__).resolve().parent / ".env"
    if env_path.exists():
        for line in env_path.read_text().splitlines():
            if line.strip() and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())

    api_key = os.environ.get("AI_API_KEY", "").strip()
    api_url = os.environ.get("AI_API_URL", "").strip().rstrip("/")
    model = os.environ.get("AI_MODEL", "gemini-1.5-flash").strip()

    if not api_key or not api_url:
        print("[ai] Error: AI_API_KEY or AI_API_URL missing in .env")
        return

    system_prompt = """
You are an expert global pharmaceutical regulatory analyst following IQVIA Regulatory Intelligence scope rules.

SCOPE COVERAGE (Allowed Product Domains):
- Human Drugs (prescription, OTC, homeopathic, small molecules, generics, APIs, cell & gene therapies)
- Medical Devices (devices, surgical instruments, implants, SaMD, OTC, combination products)
- Biologics (biologics, biosimilars, vaccines, large molecules, cell/gene therapies)
- In Vitro Diagnostics (IVDs, OTC diagnostics, combination products)
- Extended categories: GMP, GLP, Pharmacovigilance, Materiovigilance, Food & Nutraceuticals, Animal Health.

SOURCES NOT INCLUDED (MUST REJECT — return {"is_regulatory": false}):
1. Unofficial drafts or guidance not officially released for public consultation.
2. State-level / sub-national legislation (only national/federal rules).
3. Full standard documents (ISO, ASTM, IEC, AAMI); only ISO/ASTM news is allowed.
4. Non-publicly available docs (paywalls, public opinion, industry association responses).
5. Commercial publications (Pink Sheet, RAPS, DIA, paid subscriptions).
6. Full pharmacopoeia monographs (USP-NF, BP, Ph. Eur.); only public draft monographs/decrees/announcements.

INCLUDED DRAFTS RULE:
- Official drafts released for public consultation ARE allowed. Set document_type to "Draft Guidance" and extract comment_deadline if present.

CATEGORY RULES:
- "categories" MUST ONLY contain values from this exact list:
  ["Clinical Trials", "Pharmaceuticals", "Medical Devices & IVDs", "Biotechnology", "Biosimilars", "Biologics", "Vaccines", "GMP", "GLP", "Pharmacovigilance", "Materiovigilance", "Food & Nutraceuticals", "Animal Health"]

RETURN STRICT JSON:
{
  "is_regulatory": true/false,
  "authority": "US FDA | Health Canada | EMA | CDSCO | UK MHRA | TGA | PMDA | WHO Prequalification",
  "headline": "15 words max",
  "summary": "60-120 words",
  "categories": ["..."],
  "impact_rating": "High | Medium | Low | Informational",
  "document_type": "Guidance | Draft Guidance | Regulation | Safety Alert | Notice | Enforcement | Approval | Committee Output",
  "lifecycle_stage": "R&D | Clinical Trials | Post-Market",
  "product_domain": "Human Drugs | Medical Devices | Biologics | IVDs | Extended",
  "comment_deadline": "YYYY-MM-DD or null",
  "effective_date": "YYYY-MM-DD or null",
  "recommended_action": "What a regulatory professional should do."
}
"""

    payload = {
        "model": model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": markdown[:15000]},
        ],
    }

    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

    try:
        response = requests.post(f"{api_url}/chat/completions", json=payload, headers=headers, timeout=60)
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        content = content.strip()
        if content.startswith("```"):
            content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.IGNORECASE)

        ai_data = json.loads(content)

        if ai_data.get("is_regulatory") is False:
            print(f"[ai] Rejected by IQVIA scope filter: {url}")
            return

        # --- FIX: Normalize authority via alias mapping ---
        raw_authority = ai_data.get("authority", "")
        authority = normalize_authority(raw_authority)
        ai_data["authority"] = authority

        if authority not in ALLOWED_AUTHORITIES:
            print(f"[ai] Authority '{raw_authority}' -> '{authority}' not in allowed regulatory list. Skipping.")
            return

        # Enforce exact category names
        allowed_categories = {
            "Clinical Trials", "Pharmaceuticals", "Medical Devices & IVDs",
            "Biotechnology", "Biosimilars", "Biologics", "Vaccines",
            "GMP", "GLP", "Pharmacovigilance", "Materiovigilance",
            "Food & Nutraceuticals", "Animal Health"
        }
        ai_data["categories"] = [
            c for c in ai_data.get("categories", []) if c in allowed_categories
        ]
        if not ai_data["categories"]:
            ai_data["categories"] = ["Pharmaceuticals"]

        save_to_sql(url, ai_data, content_hash)

    except Exception as e:
        print(f"[ai] API Error: {e}")

def save_to_sql(url: str, ai_data: dict, content_hash: str):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()

        query = """
            INSERT INTO UpdateRecords (AuthorityName, Headline, AISummary, Categories, ImpactRating, DocumentType, SourceUrl, RawJSON)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """

        raw_json = json.dumps({
            "ai": ai_data,
            "url": url,
            "hash": content_hash,
            "lifecycle_stage": ai_data.get("lifecycle_stage"),
            "product_domain": ai_data.get("product_domain"),
            "comment_deadline": ai_data.get("comment_deadline"),
            "effective_date": ai_data.get("effective_date"),
        })

        cursor.execute(query,
            ai_data.get("authority", "Unknown"),
            ai_data.get("headline", "No Title"),
            ai_data.get("summary", ""),
            json.dumps(ai_data.get("categories", [])),
            ai_data.get("impact_rating", "Informational"),
            ai_data.get("document_type", "Notice"),
            url,
            raw_json
        )
        conn.commit()
        conn.close()
        print(f"[sql] ✅ Saved to DB: {ai_data.get('headline')}")
    except Exception as e:
        print(f"[sql] ❌ DB Insert Failed: {e}")

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)