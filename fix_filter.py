import requests

CDIO_URL = "http://127.0.0.1:5000"
API_KEY = "cd95178378110c4bb9026c73cca0b29a"   # same key as in Sync_sql_registery.py
NEW_FILTER = "xpath://main | //body[not(.//main)]"

headers = {"x-api-key": API_KEY, "Content-Type": "application/json"}

r = requests.get(f"{CDIO_URL}/api/v1/watch", headers=headers, timeout=60)
print("Status:", r.status_code)
data = r.json()

if not isinstance(data, dict):
    print("Unexpected response:", data)
    raise SystemExit(1)

uuids = list(data.keys())
print(f"Updating {len(uuids)} watches...")

for i, uuid in enumerate(uuids, 1):
    r = requests.put(
        f"{CDIO_URL}/api/v1/watch/{uuid}",
        headers=headers,
        json={
            "include_filters": [NEW_FILTER],
            "fetch_backend": "html_webdriver",
            "webdriver_delay": 30,
        },
        timeout=60,
    )
    if r.status_code != 200:
        print(f"{uuid}: HTTP {r.status_code} {r.text}")
        break
    if i % 20 == 0:
        print(f"{i} done")

print("Finished")