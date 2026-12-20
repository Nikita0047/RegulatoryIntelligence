from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime, timedelta, timezone
from jose import JWTError, jwt
import pyodbc
import json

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

# --- NEW: CROSS-COUNTRY COMPARISON (CCT) ENDPOINT ---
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

        # Keep only the latest update per authority for the CCT matrix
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