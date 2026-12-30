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
