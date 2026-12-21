import pyodbc
import requests
import time

# --- CONFIGURATION ---
CDIO_URL = "http://127.0.0.1:5000"
API_KEY = "cd95178378110c4bb9026c73cca0b29a"
WEBHOOK_URL = "json://127.0.0.1:8000/webhook"

DB_CONNECTION = (
    "Driver={ODBC Driver 17 for SQL Server};"
    "Server=tcp:localhost,63464;"
    "Database=ClinimindsRegIntel;"
    "Trusted_Connection=yes;"
    "TrustServerCertificate=yes;"
)

XPATH_FILTER = "xpath://main | //body[not(.//main)]"

# IQVIA Scope: Only national/federal priority authorities
ALLOWED_AUTHORITIES = {
    "US FDA",
    "Health Canada",
    "EMA",
    "CDSCO",
    "UK MHRA",
    "TGA",
    "PMDA",
    "WHO Prequalification",
}

headers = {
    "x-api-key": API_KEY,
    "Content-Type": "application/json",
}


def get_cdio_watches():
    """Fetch current watch URLs from changedetection.io to prevent duplicates."""
    try:
        res = requests.get(f"{CDIO_URL}/api/v1/watch", headers=headers, timeout=30)
        if res.status_code != 200:
            print(f"Could not list watches: HTTP {res.status_code}: {res.text}")
            return []
        existing_urls = []
        for uuid in res.json().keys():
            d = requests.get(f"{CDIO_URL}/api/v1/watch/{uuid}", headers=headers, timeout=30).json()
            existing_urls.append(d.get("url"))
        return existing_urls
    except Exception as e:
        print(f"Error connecting to changedetection.io: {e}")
        return []


def create_cdio_watch(source_id, authority, url):
    payload = {
        "url": url,
        "title": f"{authority} (SQL ID: {source_id})",
        "time_between_check": {"hours": 4},
        "fetch_backend": "html_webdriver",   # Chrome
        "webdriver_delay": 30,
        "include_filters": [XPATH_FILTER],
        "notification_urls": [WEBHOOK_URL],
    }
    res = requests.post(f"{CDIO_URL}/api/v1/watch", headers=headers, json=payload, timeout=30)
    if res.status_code != 201:
        print(f"   ↳ HTTP {res.status_code}: {res.text}")
        return False
    return True


def main():
    print("Connecting to SQL Server...")
    try:
        conn = pyodbc.connect(DB_CONNECTION)
        cursor = conn.cursor()
        print("Connected successfully!")
    except Exception as e:
        print(f"Database connection failed: {e}")
        return

    print("Fetching existing URLs from changedetection.io...")
    existing_urls = get_cdio_watches()

    # Query only active, allowed authorities
    placeholders = ",".join("?" for _ in ALLOWED_AUTHORITIES)
    query = f"""
        SELECT SourceID, AuthorityName, PageUrl
        FROM SourceRegistry
        WHERE IsActive = 1
          AND AuthorityName IN ({placeholders})
          AND (LastSyncedToCDIO IS NULL OR LastSyncedToCDIO < DATEADD(day, -1, GETDATE()))
    """
    cursor.execute(query, tuple(ALLOWED_AUTHORITIES))
    sources = cursor.fetchall()
    print(f"Found {len(sources)} in-scope sources to sync")

    # Optional: mark out-of-scope rows inactive so they are never synced
    cursor.execute(f"""
        UPDATE SourceRegistry
        SET IsActive = 0
        WHERE AuthorityName NOT IN ({placeholders})
    """, tuple(ALLOWED_AUTHORITIES))
    conn.commit()

    fail_count = 0
    for source in sources:
        s_id, authority, url = source.SourceID, source.AuthorityName, source.PageUrl

        if url in existing_urls:
            print(f"⏭️ Skipping (already in CDIO): {authority}")
            cursor.execute("UPDATE SourceRegistry SET LastSyncedToCDIO = GETDATE() WHERE SourceID = ?", s_id)
            conn.commit()
            continue

        print(f"➕ Creating new watch for: {authority} -> {url}")
        if create_cdio_watch(s_id, authority, url):
            cursor.execute("UPDATE SourceRegistry SET LastSyncedToCDIO = GETDATE() WHERE SourceID = ?", s_id)
            conn.commit()
            print("✅ Success!")
        else:
            fail_count += 1
            print(f"❌ Failed to add {authority}")
            if fail_count >= 3:
                print("Too many failures, stopping. Fix the error above first.")
                break

        time.sleep(1)

    cursor.close()
    conn.close()
    print("Sync complete")


if __name__ == "__main__":
    main()