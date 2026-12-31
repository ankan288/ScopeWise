"""Browser-test server only. No credentials or external requests."""
from io import BytesIO
from pathlib import Path
import os
import secrets
import sys

import httpx
import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api"))
from app.main import app, files, mail
from app import main, provider
from app.contracts import Analysis
from app.review import reconcile
from er_cases import CASES


def fixture(data):
    if data.base_version == 0 and data.messages[0].text in {case[0] for case in CASES}:
        empty = Analysis(request_id=data.request_id, base_version=0, changes=[], warnings=[])
        return reconcile(empty, {"m0": data.messages[0].text}, "m0", {})
    return provider.fixture(data)


class Objects:
    def __init__(self):
        self.objects = {}

    def put_object(self, Key, Body, **kwargs):
        self.objects[Key] = Body

    def get_object(self, Key, **kwargs):
        return {"Body": BytesIO(self.objects[Key])}

    def delete_object(self, Key, **kwargs):
        self.objects.pop(Key, None)


def acknowledge(url, headers, json, **kwargs):
    assert url == "https://api.resend.com/emails"
    if "invitation" in json["subject"]:
        assert json["to"] == ["asha@example.org"]
        assert "https://ui.example.org/?portal=" in json["text"]
    return httpx.Response(200, json={"id": "fixture"})


if __name__ == "__main__":
    # Keep one private session key for the lifetime of this PostgreSQL browser fixture.
    os.environ["SESSION_SECRET"] = secrets.token_urlsafe(32)
    os.environ.update({name:"fixture" for name in files.SETTINGS})
    os.environ.update(RESEND_API_KEY="fixture", RESEND_FROM="demo@example.org",
                      PUBLIC_APP_URL="https://ui.example.org")
    main.fixture = fixture
    objects = Objects()
    files.client = lambda: objects
    mail.httpx.post = acknowledge
    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]), access_log=False)
