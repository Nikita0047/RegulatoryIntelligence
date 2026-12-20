from fastapi import FastAPI, BackgroundTasks
from typing import Optional
import pyodbc
import json
import os
import re
import hashlib
import requests
from pathlib import Path
from urllib.parse import urlparse
from docling.document_converter import DocumentConverter

app = FastAPI(title="Ingestion API")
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

    if not url:
        return {"status": "ignored", "reason": "no url found"}

    print(f"[webhook] Received change for: {url}")
    background_tasks.add_task(process_document, url)
    return {"status": "accepted"}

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

        print("[ai] Sending to Gemini...")
        analyze_with_ai(url, text, content_hash)

    except Exception as e:
        print(f"[error] Processing failed: {e}")

def analyze_with_ai(url: str, markdown: str, content_hash: str):
    env_path = Path(__file__).resolve().parent / ".env"
    if env_path.exists():
        for line in env_path.read_text().splitlines():
            if line.strip() and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())

    api_key = os.environ.get("AI_API_KEY", "").strip()
    api_url = os.environ.get("AI_API_URL", "").strip().rstrip("/")
    
    if not api_key or not api_url:
        return

    payload = {
        "model": os.environ.get("AI_MODEL", "gemini-1.5-flash"),
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "system",
                               "content": (
                    "You are an expert global pharmaceutical regulatory analyst. "
                    "Read the following text and extract key regulatory intelligence. "
                    
                    # ADD THESE STRICT RULES:
                    "ONLY process documents related to medicines, medical devices, clinical trials, vaccines, or healthcare regulations. "
                    "If the document is about immigration, visas, tax, driving, courts, education, or general government news, DO NOT process it. Return exactly: {\"is_regulatory\": false} "
                    
                    "Otherwise, return output STRICTLY as a JSON object with keys: "
                    "authority (You MUST choose from this exact list: US FDA, EMA, CDSCO, UK MHRA, TGA, PMDA, WHO Prequalification, or Other Regulatory Authority), "
                    "headline (15 words max), "
                    "summary (60-120 words), "
                    "categories (array from: Clinical Trials, Pharmaceuticals, Medical Devices, Biotechnology, Biosimilars, Biologics, Vaccines, GMP, GLP, Pharmacovigilance, Materiovigilance, Food, Animal Health), "
                    "impact_rating (High, Medium, Low, Informational), "
                    "document_type (Guidance, Regulation, Safety Alert, Notice, Enforcement, Approval), "
                    "recommended_action (What should a regulatory professional do?)."
                ),
            },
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
        
        # NEW: Check if the AI flagged it as junk
        if ai_data.get("is_regulatory") is False:
            print("[ai] Skipped: Not a regulatory document.")
            return
            
        save_to_sql(url, ai_data, content_hash)
        
    except Exception as e:
        print(f"[ai] API Error: {e}")

def save_to_sql(url: str, ai_data: dict, content_hash: str):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()
        
        # 1. Check if this URL has been processed before
        cursor.execute("SELECT RecordID, Version FROM UpdateRecords WHERE SourceUrl = ? ORDER BY CreatedAt DESC", url)
        existing_record = cursor.fetchone()
        
        version = 1
        previous_id = None
        
        if existing_record:
            # This is an update! Increment the version and link it to the previous record.
            previous_id = existing_record[0]
            version = (existing_record[1] or 1) + 1
            print(f"[sql] Found previous version. Updating to Version {version}.")
            
            # Optional: You could mark the old record as "Superseded"
            # cursor.execute("UPDATE UpdateRecords SET DocumentType = 'Superseded' WHERE RecordID = ?", previous_id)

        query = """
            INSERT INTO UpdateRecords (AuthorityName, Headline, AISummary, Categories, ImpactRating, DocumentType, SourceUrl, RawJSON, Version, PreviousVersionID)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """
        
        cursor.execute(query, 
            ai_data.get("authority", "Unknown"),
            ai_data.get("headline", "No Title"),
            ai_data.get("summary", ""),
            json.dumps(ai_data.get("categories", [])),
            ai_data.get("impact_rating", "Informational"),
            ai_data.get("document_type", "Notice"),
            url,
            json.dumps({"ai": ai_data, "url": url, "hash": content_hash}),
            version,
            previous_id
        )
        conn.commit()
        conn.close()
        print(f"[sql] ✅ Saved Version {version} to DB for: {url}")
    except Exception as e:
        print(f"[sql] ❌ DB Insert Failed: {e}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)