# retrieval_webhook.py
import hashlib
import json
import os
import re
import sys
import threading
import subprocess
from datetime import datetime, timezone
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, unquote
import requests

# Write each print() to the log immediately (stdout is block-buffered when redirected to a file)
sys.stdout.reconfigure(line_buffering=True)
sys.stderr.reconfigure(line_buffering=True)
from docling.document_converter import DocumentConverter

# ---------- 配置 ----------
STORE_DIR = "./store"
PORT = 8888
os.makedirs(f"{STORE_DIR}/originals", exist_ok=True)
os.makedirs(f"{STORE_DIR}/texts", exist_ok=True)

# Docling 转换器（全局复用，避免每次加载模型）
converter = DocumentConverter()

# ---------- 核心处理逻辑 ----------
def process(url: str, source_id: str):
    print(f"[start] {source_id} -> {url}")

    # 1. 下载原始文件
    try:
        resp = requests.get(url, timeout=60, headers={
            "User-Agent": "Mozilla/5.0 (compatible; MonitorAgent/1.0)"
        })
        resp.raise_for_status()
    except requests.RequestException as exc:
        response = exc.response
        if response is not None:
            print(
                f"[error] Download failed for {url}: HTTP {response.status_code} "
                f"(final URL: {response.url})"
            )
        else:
            print(f"[error] Download failed for {url}: {exc}")
        return

    raw = resp.content

    # 2. 计算 SHA-256
    content_hash = hashlib.sha256(raw).hexdigest()
    print(f"[hash] {content_hash}")

    # 3. 去重：同哈希已存在则跳过
    ext = ".pdf" if raw.startswith(b"%PDF") else ".html"
    original_path = f"{STORE_DIR}/originals/{content_hash}{ext}"
    md_path = f"{STORE_DIR}/texts/{content_hash}.md"

    if os.path.exists(md_path):          # skip only if extraction succeeded
        print(f"[skip] already processed: {content_hash}")
        return

    with open(original_path, "wb") as f:
        f.write(raw)

    # 5. 保存元数据
    meta = {
        "source_id": source_id,
        "url": url,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "content_hash": content_hash,
        "file_size": len(raw),
        "content_type": resp.headers.get("Content-Type", ""),
    }
    with open(f"{STORE_DIR}/originals/{content_hash}.meta.json", "w") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)

   
    # 6. Docling 提取文本（自动 OCR 扫描件）
    try:
        result = converter.convert(original_path)
        text = result.document.export_to_markdown()
        md_path = f"{STORE_DIR}/texts/{content_hash}.md"
        
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(text)
            
        print(f"[ok] extracted {len(text)} chars -> texts/{content_hash}.md")

        agent = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cdsco_agent.py")
        print("[agent] Reviewing the extracted page")
        subprocess.run(
            [sys.executable, agent, "--file", md_path, "--url", url, "--watch", source_id],
            check=True,
            cwd=os.path.dirname(agent),
        )
        print("[agent] Finished processing.")
        
    except Exception as e:
        print(f"[warn] extraction or agent failed: {e}")
# ---------- HTTP 服务 ----------


class WebhookHandler(BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length)

            try:
                payload = json.loads(body)
            except json.JSONDecodeError:
                self.send_response(400)
                self.end_headers()
                return

            # --- NEW: Extract URL from title or message ---
            url = payload.get("source_url") or payload.get("url")
            
            # 1. Look in 'title' (e.g., "ChangeDetection.io Notification - https://...")
            # Use a regex so URLs containing hyphens are kept whole
            if not url and "title" in payload:
                match = re.search(r"https?://[^\s<>\"']+", str(payload["title"]))
                if match:
                    url = match.group(0)
            
            # 2. Look in 'message' if not found in title
            if not url and "message" in payload:
                message = payload["message"]
                # Regex to find the first URL
                match = re.search(r"https?://[^\s<>\"']+", str(message))
                if match:
                    url = match.group(0)

            # 3. Fallback for standard keys
            if not url:
                url = payload.get("source_url") or payload.get("url")
                
            if not url and "body" in payload and isinstance(payload["body"], str):
                try:
                    inner_payload = json.loads(payload["body"])
                    url = inner_payload.get("source_url") or inner_payload.get("url")
                except json.JSONDecodeError:
                    pass

            watch_uuid = payload.get("watch_uuid") or payload.get("id", "unknown")

            if not url:
                print(f"[warn] No URL found in payload: {payload}")
                self.send_response(400)
                self.end_headers()
                return

            # 异步处理，避免 webhook 超时
            threading.Thread(target=process, args=(url, watch_uuid), daemon=True).start()

            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"status":"accepted"}')

        def log_message(self, fmt, *args):
                # 简化日志输出
                print(f"[http] {self.address_string()} - {fmt % args}")


if __name__ == "__main__":
    print(f"Retrieval webhook listening on 0.0.0.0:{PORT}")
    print(f"Storage: {os.path.abspath(STORE_DIR)}")
    HTTPServer(("0.0.0.0", PORT), WebhookHandler).serve_forever()