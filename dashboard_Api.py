from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List
from datetime import datetime, timedelta, timezone
from jose import JWTError, jwt
import pyodbc
import json

# --- SECURITY CONFIG ---
SECRET_KEY = "super_secret_cliniminds_key_change_in_production"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/token")

app = FastAPI(title="Dashboard API")

# Allow React (localhost:5173) to talk to this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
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
    
    # FOR PRODUCTION: Query SQL Server here to check if user exists
    if username != "admin":
        raise credentials_exception
    return User(username=username)

# --- AUTH ENDPOINTS ---
@app.post("/api/token", response_model=Token)
async def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends()):
    # FOR TESTING: We are using admin / admin123
    if form_data.username == "admin" and form_data.password == "admin123":
        access_token = create_access_token(data={"sub": form_data.username})
        return {"access_token": access_token, "token_type": "bearer"}
    
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Incorrect username or password",
        headers={"WWW-Authenticate": "Bearer"},
    )

# --- PROTECTED DATA ENDPOINT ---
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
        results = []
        
        for row in cursor.fetchall():
            row_dict = dict(zip(columns, row))
            try:
                row_dict["RawJSON"] = json.loads(row_dict["RawJSON"])
            except:
                row_dict["RawJSON"] = {}
            row_dict["RecordID"] = str(row_dict["RecordID"])
            results.append(row_dict)
            
        conn.close()
        return results
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)