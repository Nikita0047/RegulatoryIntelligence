from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime, timedelta, timezone
from jose import JWTError, jwt
import pyodbc
import json
import os
import requests
from pathlib import Path

# --- SECURITY CONFIG ---
SECRET_KEY = "super_secret_cliniminds_key_change_in_production"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 120

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/token")

app = FastAPI(title="Production Dashboard API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_CONNECTION = (
    "Driver={ODBC Driver 17 for SQL Server};"
    "Server=NIKITA_PC\\SQLEXPRESS;"
    "Database=ClinimindsRegIntel;"
    "Trusted_Connection=yes;"
)

# --- MODELS ---
class User(BaseModel):
    username: str
    disabled: bool = False

class Token(BaseModel):
    access_token: str
    token_type: str

class UpdateRecord(BaseModel):
    RecordID: str
    AuthorityName: str
    Headline: str
    AISummary: str
    Categories: str
    ImpactRating: str
    DocumentType: str
    SourceUrl: str
    CreatedAt: datetime
    RawJSON: dict

class ContactMessage(BaseModel):
    user_name: str
    user_email: str
    message: str

# --- HELPER FUNCTIONS ---
def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(token: str = Depends(oauth2_scheme)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    
    if username != "admin":
        raise credentials_exception
    return User(username=username)

def row_to_dict(columns, row):
    row_dict = dict(zip(columns, row))
    try:
        row_dict["RawJSON"] = json.loads(row_dict["RawJSON"])
    except Exception:
        row_dict["RawJSON"] = {}
    row_dict["RecordID"] = str(row_dict["RecordID"])
    return row_dict

# --- AUTH ENDPOINTS ---
@app.post("/api/token", response_model=Token)
async def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends()):
    if form_data.username == "admin" and form_data.password == "admin123":
        access_token = create_access_token(data={"sub": form_data.username})
        return {"access_token": access_token, "token_type": "bearer"}
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Incorrect username or password",
        headers={"WWW-Authenticate": "Bearer"},
    )

# --- PROTECTED DATA ENDPOINT (Dashboard + Category Details) ---
@app.get("/api/updates", response_model=List[UpdateRecord])
def get_updates(current_user: User = Depends(get_current_user)):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()
        
        cursor.execute("""
            SELECT RecordID, AuthorityName, Headline, AISummary, Categories, ImpactRating, DocumentType, SourceUrl, CreatedAt, RawJSON 
            FROM UpdateRecords 
            ORDER BY CreatedAt DESC
        """)
        
        columns = [column[0] for column in cursor.description]
        results = [row_to_dict(columns, row) for row in cursor.fetchall()]
            
        conn.close()
        return results
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# --- CROSS-COUNTRY COMPARISON (CCT) ENDPOINT ---
@app.get("/api/cct")
def get_cct_matrix(
    category: Optional[str] = None,
    doc_type: Optional[str] = None,
    authority: Optional[str] = None,
    days: Optional[int] = None,
    current_user: User = Depends(get_current_user)
):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()

        query = """
            SELECT RecordID, AuthorityName, Headline, AISummary, Categories,
                   ImpactRating, DocumentType, SourceUrl, CreatedAt, RawJSON
            FROM UpdateRecords
            WHERE 1=1
        """
        params = []

        if category:
            query += " AND Categories LIKE ?"
            params.append(f"%{category}%")
        if doc_type:
            query += " AND DocumentType = ?"
            params.append(doc_type)
        if authority:
            query += " AND AuthorityName = ?"
            params.append(authority)
        if days:
            query += " AND CreatedAt >= DATEADD(day, -?, GETDATE())"
            params.append(days)

        query += " ORDER BY CreatedAt DESC"

        cursor.execute(query, params)
        columns = [c[0] for c in cursor.description]
        rows = [row_to_dict(columns, row) for row in cursor.fetchall()]

        latest_by_authority = {}
        for r in rows:
            auth = r["AuthorityName"]
            if auth not in latest_by_authority:
                latest_by_authority[auth] = r

        conn.close()
        return {
            "matrix": latest_by_authority,
            "total_matched": len(rows),
            "authorities_found": list(latest_by_authority.keys())
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# --- EXPERT INSIGHT MODELS ---
class ExpertInsight(BaseModel):
    RecordID: str
    AuthorityName: str
    Headline: str
    AISummary: str
    Categories: str
    ImpactRating: str
    DocumentType: str
    SourceUrl: str
    CreatedAt: datetime
    RecommendedAction: str
    LifecycleStage: Optional[str] = None
    ProductDomain: Optional[str] = None
    CommentDeadline: Optional[str] = None
    EffectiveDate: Optional[str] = None
    Tags: List[str] = []
    RawJSON: dict

class AskRequest(BaseModel):
    question: str

class TagsRequest(BaseModel):
    tags: List[str]


def row_to_insight(row_dict: dict) -> dict:
    raw = row_dict.get("RawJSON") or {}
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except Exception:
            raw = {}
    ai = raw.get("ai", {}) if isinstance(raw, dict) else {}

    tags_raw = row_dict.get("Tags")
    tags = []
    if tags_raw:
        try:
            parsed = json.loads(tags_raw)
            if isinstance(parsed, list):
                tags = [str(t).strip() for t in parsed if str(t).strip()]
        except Exception:
            tags = [t.strip() for t in str(tags_raw).split(",") if t.strip()]

    return {
        "RecordID": str(row_dict["RecordID"]),
        "AuthorityName": row_dict.get("AuthorityName", ""),
        "Headline": row_dict.get("Headline", ""),
        "AISummary": row_dict.get("AISummary", ""),
        "Categories": row_dict.get("Categories", "[]"),
        "ImpactRating": row_dict.get("ImpactRating", "Informational"),
        "DocumentType": row_dict.get("DocumentType", "Notice"),
        "SourceUrl": row_dict.get("SourceUrl", ""),
        "CreatedAt": row_dict["CreatedAt"],
        "RecommendedAction": ai.get("recommended_action") or ai.get("action") or "Review the official regulatory document for applicability to your product portfolio.",
        "LifecycleStage": ai.get("lifecycle_stage") or raw.get("lifecycle_stage"),
        "ProductDomain": ai.get("product_domain") or raw.get("product_domain"),
        "CommentDeadline": ai.get("comment_deadline") or raw.get("comment_deadline"),
        "EffectiveDate": ai.get("effective_date") or raw.get("effective_date"),
        "Tags": tags,
        "RawJSON": raw,
    }


# --- EXPERT INSIGHT: LIST ---
@app.get("/api/expert-insights", response_model=List[ExpertInsight])
def get_expert_insights(
    category: Optional[str] = None,
    authority: Optional[str] = None,
    days: Optional[int] = None,
    tag: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()

        query = """
            SELECT RecordID, AuthorityName, Headline, AISummary, Categories,
                   ImpactRating, DocumentType, SourceUrl, CreatedAt, Tags, RawJSON
            FROM UpdateRecords
            WHERE 1=1
        """
        params = []

        if category:
            query += " AND Categories LIKE ?"
            params.append(f"%{category}%")
        if authority:
            query += " AND AuthorityName = ?"
            params.append(authority)
        if days:
            query += " AND CreatedAt >= DATEADD(day, -?, GETDATE())"
            params.append(days)
        if tag:
            query += " AND Tags LIKE ?"
            params.append(f'%"{tag}"%')

        query += " ORDER BY CreatedAt DESC"

        cursor.execute(query, params)
        columns = [c[0] for c in cursor.description]
        rows = []
        for row in cursor.fetchall():
            d = dict(zip(columns, row))
            rows.append(row_to_insight(d))

        conn.close()
        return rows
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# --- EXPERT INSIGHT: SINGLE DETAIL ---
@app.get("/api/expert-insights/{record_id}", response_model=ExpertInsight)
def get_expert_insight_detail(record_id: str, current_user: User = Depends(get_current_user)):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()

        cursor.execute("""
            SELECT RecordID, AuthorityName, Headline, AISummary, Categories,
                   ImpactRating, DocumentType, SourceUrl, CreatedAt, Tags, RawJSON
            FROM UpdateRecords
            WHERE RecordID = ?
        """, (record_id,))
        row = cursor.fetchone()
        if not row:
            conn.close()
            raise HTTPException(status_code=404, detail="Expert insight not found")

        columns = [c[0] for c in cursor.description]
        d = dict(zip(columns, row))
        conn.close()
        return row_to_insight(d)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# --- EXPERT INSIGHT: UPDATE TAGS ---
@app.put("/api/expert-insights/{record_id}/tags")
def update_expert_insight_tags(
    record_id: str,
    req: TagsRequest,
    current_user: User = Depends(get_current_user),
):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()

        cursor.execute("SELECT 1 FROM UpdateRecords WHERE RecordID = ?", (record_id,))
        if not cursor.fetchone():
            conn.close()
            raise HTTPException(status_code=404, detail="Record not found")

        cleaned = sorted({str(t).strip() for t in req.tags if str(t).strip()})

        cursor.execute(
            "UPDATE UpdateRecords SET Tags = ? WHERE RecordID = ?",
            (json.dumps(cleaned), record_id),
        )
        conn.commit()
        conn.close()
        return {"status": "success", "tags": cleaned}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# --- EXPERT INSIGHT: AI Q&A FOR A SPECIFIC DOCUMENT ---
@app.post("/api/expert-insights/{record_id}/ask")
def ask_expert_insight(record_id: str, req: AskRequest, current_user: User = Depends(get_current_user)):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()

        cursor.execute("""
            SELECT AuthorityName, Headline, AISummary, Categories, ImpactRating,
                   DocumentType, SourceUrl, CreatedAt, RawJSON
            FROM UpdateRecords
            WHERE RecordID = ?
        """, (record_id,))
        row = cursor.fetchone()
        conn.close()

        if not row:
            raise HTTPException(status_code=404, detail="Document not found")

        authority, headline, summary, categories, impact, doc_type, source_url, created_at, raw_json = row
        raw = json.loads(raw_json) if isinstance(raw_json, str) else (raw_json or {})
        ai = raw.get("ai", {})
        recommended = ai.get("recommended_action") or ai.get("action") or "Review the official document."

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
            return {
                "answer": f"Regarding \"{headline}\" ({authority}): {summary} Recommended action: {recommended}",
            }

        system_prompt = (
            f"You are an expert regulatory affairs assistant. Answer the user's question strictly based on the following official document context.\n\n"
            f"Authority: {authority}\n"
            f"Headline: {headline}\n"
            f"Document Type: {doc_type}\n"
            f"Impact: {impact}\n"
            f"Summary: {summary}\n"
            f"Recommended Action: {recommended}\n"
            f"Source URL: {source_url}\n\n"
            f"If the answer is not in the document, say so clearly and do not invent details. Keep answers concise and professional."
        )

        payload = {
            "model": model,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": req.question},
            ],
        }

        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

        try:
            resp = requests.post(f"{api_url}/chat/completions", json=payload, headers=headers, timeout=45)
            resp.raise_for_status()
            answer = resp.json()["choices"][0]["message"]["content"].strip()
            return {"answer": answer}
        except Exception as e:
            return {
                "answer": f"(AI unavailable: {e}) Regarding \"{headline}\" ({authority}): {summary} Recommended action: {recommended}",
            }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# --- CONTACT US ENDPOINT ---
@app.post("/api/contact")
def receive_contact(msg: ContactMessage):
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()
        cursor.execute("""
            IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='ContactMessages' and xtype='U')
            CREATE TABLE ContactMessages (
                MessageID INT IDENTITY(1,1) PRIMARY KEY,
                UserName NVARCHAR(255),
                UserEmail NVARCHAR(255),
                Message NVARCHAR(MAX),
                CreatedAt DATETIME DEFAULT GETDATE()
            )
        """)
        cursor.execute(
            "INSERT INTO ContactMessages (UserName, UserEmail, Message) VALUES (?, ?, ?)",
            msg.user_name, msg.user_email, msg.message
        )
        conn.commit()
        conn.close()
        return {"status": "success", "message": "Contact message received"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database error: {e}")

@app.get("/")
def read_root():
    return {"status": "Production Dashboard API is running"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)