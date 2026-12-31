import base64
import io
import shutil

import pytest
from PIL import Image, ImageDraw, ImageFont

from app import intake


@pytest.mark.skipif(not (shutil.which("tesseract") and shutil.which("pdftoppm")), reason="OCR tools missing")
def test_scanned_pdf_is_read():
    image = Image.new("RGB", (900, 200), "white")
    ImageDraw.Draw(image).text((30, 70), "I need a bakery website", fill="black",
                               font=ImageFont.load_default(size=48))
    pdf = io.BytesIO()
    image.save(pdf, "PDF")
    upload = intake.Upload(filename="scan.pdf", content=base64.b64encode(pdf.getvalue()).decode())
    assert "need a bakery website" in intake.extract(upload, False)


@pytest.mark.parametrize("message,expected", [
    ("Can you add delivery tracking?", True),
    ("Add a Bengali version", True),
    ("Can we have a Bangla version?", True),
    ("No delivery tracking, please.", False),
    ("We don't need a Bengali version.", False),
    ("I am tracking the schedule.", False),
])
def test_additions_and_negation(message, expected):
    import json
    from pathlib import Path
    from app.contracts import ScopeCreepRequest
    from app.provider import _heuristic_creep

    saved = json.loads((Path(__file__).resolve().parents[2] / "fixtures/v3-check.json").read_text())
    request = ScopeCreepRequest(request_id="judge", current=saved["decisions"],
        messages=saved["messages"] + [{"id": "m3", "text": message}])
    alerts = _heuristic_creep(request)
    assert any(a.field == "pages" and a.evidence.quote in message for a in alerts) == expected


def test_ocr_pronoun_preserves_other_bars(monkeypatch):
    monkeypatch.setattr(intake, "run", lambda *args: "| want a website. Menu | About")
    assert intake.ocr(b"") == "I want a website. Menu | About"
