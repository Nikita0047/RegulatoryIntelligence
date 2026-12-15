
import requests
from unittest.mock import patch

from changedetectionio.notification.apprise_plugin.custom_handlers import (
    apprise_http_custom_handler
)

html = "<html><body><span>HTML TEST</span></body></html>"

captured = {}

class FakeResponse:
    status_code = 200
    text = "OK"

    def raise_for_status(self):
        pass

def fake_request(method, url, **kwargs):
    captured["method"] = method
    captured["url"] = url
    captured["kwargs"] = kwargs

    print("\n--- MOCK HTTP REQUEST ---")
    print("Method:", method)
    print("URL:", url)
    print("Headers:", kwargs.get("headers"))
    print("Data:", repr(kwargs.get("data")))
    print("JSON:", repr(kwargs.get("json")))

    return FakeResponse()

meta = {
    "url": "http://example.com/webhook",
    "schema": "post",
}

print("Calling actual apprise_http_custom_handler()...")

with patch.object(requests, "request", side_effect=fake_request):
    result = apprise_http_custom_handler(
        body=html,
        title="HTML Test",
        notify_type="info",
        meta=meta,
        body_format="html"
    )

print("\n--- TEST RESULTS ---")
print("Handler result:", result)
print("Request captured:", bool(captured))

sent_data = captured.get("kwargs", {}).get("data")

print("Sent data type:", type(sent_data).__name__)
print("HTML preserved:", sent_data == html.encode("utf-8"))
print("Decoded HTML:", sent_data.decode("utf-8") if isinstance(sent_data, bytes) else sent_data)