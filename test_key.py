import os, requests
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env", override=True)
key = os.environ.get("AI_API_KEY", "").strip()
print("Starts with:", key[:3], "| length:", len(key))

r = requests.post(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent",
    headers={"x-goog-api-key": key},
    json={"contents": [{"parts": [{"text": "Reply OK"}]}]},
    timeout=30,
)
print(r.status_code, r.text[:500])