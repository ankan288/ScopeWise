import base64
from io import BytesIO
from zipfile import ZipFile
from fastapi.testclient import TestClient
from app.main import app


def test_import(tmp_path, monkeypatch):
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "import.db"))
    monkeypatch.setenv("APP_MODE", "fixture")
    client = TestClient(app)

    def send(name, data):
        return client.post("/v1/intake", json={"filename": name, "content": base64.b64encode(data).decode()})

    monkeypatch.setenv("REQUIRE_AUTH", "true")
    assert send("test.txt", b"Hello").status_code == 401
    assert client.post("/v1/auth/register", json={
        "full_name": "Fixture User", "email": "fixture@example.com", "password": "FixturePass123"
    }).status_code == 201
    assert send("chat.txt", "বাংলা".encode()).json()["text"] == "বাংলা"
    assert send("email.eml", b"Subject: Test\n\nRevised scope").json()["text"] == "Revised scope"
    stream = BytesIO()
    with ZipFile(stream, "w") as doc:
        doc.writestr("word/document.xml", "<doc><p><t>Brief</t></p></doc>")
    assert send("file.docx", stream.getvalue()).json()["text"] == "Brief"
    for filename in ["bad.pdf", "bad.png", "bad.zip", "audio.wav"]:
        assert send(filename, b"bad").status_code == 422


def test_audio_upload_requires_consent_and_transcribes(tmp_path, monkeypatch):
    import wave
    from types import SimpleNamespace
    from google import genai
    monkeypatch.setenv("SCOPEWISE_DB_PATH", str(tmp_path / "audio.db"))
    monkeypatch.setenv("APP_MODE", "live")
    monkeypatch.setenv("GEMINI_API_KEY", "mock-only")
    client = TestClient(app)
    assert client.post("/v1/auth/register", json={
        "full_name": "Audio Tester", "email": "audio@example.com", "password": "FixturePass123"
    }).is_success
    audio = BytesIO()
    with wave.open(audio, "wb") as wav:
        wav.setparams((1, 2, 8000, 0, "NONE", ""))
        wav.writeframes(bytes(1600))
    payload = {"filename": "brief.wav", "content": base64.b64encode(audio.getvalue()).decode()}
    calls = []

    class FakeClient:
        def __enter__(self):
            return SimpleNamespace(models=self)

        def __exit__(self, *args):
            pass

        def generate_content(self, model, contents):
            calls.append(contents[1].inline_data)
            return SimpleNamespace(text="Add a menu")

    monkeypatch.setattr(genai, "Client", lambda **kw: FakeClient())
    assert client.post("/v1/intake", json=payload).status_code == 422
    assert not calls
    result = client.post("/v1/intake", json=dict(payload, audio_consent=True))
    assert result.json()["text"] == "Add a menu"
    assert len(calls) == 1 and calls[0].data == audio.getvalue()
    assert calls[0].mime_type == "audio/wav"
