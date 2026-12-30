"""Browser-test server only. No credentials or external requests."""
from io import BytesIO
from pathlib import Path
import os
import sys

import httpx
import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api"))
from app.main import app, files, mail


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
    os.environ.update({name:"fixture" for name in files.SETTINGS})
    os.environ.update(RESEND_API_KEY="fixture", RESEND_FROM="demo@example.org",
                      PUBLIC_APP_URL="https://ui.example.org")
    objects = Objects()
    files.client = lambda: objects
    mail.httpx.post = acknowledge
    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]), access_log=False)
