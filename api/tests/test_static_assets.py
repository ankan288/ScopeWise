import gzip

from starlette.applications import Starlette
from starlette.testclient import TestClient

from app.static_assets import FrontendAssets, IMMUTABLE, encodings


def test_encoding_negotiation():
    assert encodings("gzip, br") == ["br", "gzip"]
    assert encodings("br;q=0, gzip;q=0.5") == ["gzip"]
    assert encodings("br;q=0.2, gzip;q=1") == ["gzip", "br"]
    assert encodings("br;q=0, *;q=0.5") == ["gzip"]
    assert encodings("br;q=bogus, gzip;q=0") == []


def test_public_assets_compression_and_cache(tmp_path):
    folder = tmp_path / "assets"
    folder.mkdir()
    data = b"const example = 1;" * 100
    js = folder / "index-Abcdef12.js"
    js.write_bytes(data)
    (folder / "index-Abcdef12.js.gz").write_bytes(gzip.compress(data))
    (tmp_path / "index.html").write_text("<!doctype html><title>ScopeWise</title>")
    app = Starlette()
    app.mount("/", FrontendAssets(directory=tmp_path, html=True))
    with TestClient(app) as client:
        plain = client.get("/assets/index-Abcdef12.js", headers={"Accept-Encoding": "identity"})
        assert plain.content == data
        assert plain.headers["Cache-Control"] == IMMUTABLE
        assert plain.headers["Vary"] == "Accept-Encoding"
        assert "Content-Encoding" not in plain.headers
        packed = client.get("/assets/index-Abcdef12.js", headers={"Accept-Encoding": "br, gzip"})
        assert packed.content == data
        assert packed.headers["Content-Encoding"] == "gzip"
        assert packed.headers["Content-Type"] == plain.headers["Content-Type"]
        assert packed.headers["Cache-Control"] == IMMUTABLE
        assert packed.headers["ETag"] != plain.headers["ETag"]
        head = client.head("/assets/index-Abcdef12.js", headers={"Accept-Encoding": "gzip"})
        assert head.headers["Content-Encoding"] == "gzip"
        assert not head.content
        unchanged = client.get("/assets/index-Abcdef12.js", headers={
            "Accept-Encoding": "gzip", "If-None-Match": packed.headers["ETag"],
        })
        assert unchanged.status_code == 304
        assert unchanged.headers["Vary"] == "Accept-Encoding"
        partial = client.get("/assets/index-Abcdef12.js", headers={
            "Accept-Encoding": "gzip", "Range": "bytes=0-10",
        })
        assert partial.status_code == 206
        assert "Content-Encoding" not in partial.headers
        assert client.get("/").headers.get("Cache-Control") != IMMUTABLE
        assert client.get("/assets/missing-Abcdef12.js").status_code == 404


def test_brotli_variant_head_request(tmp_path):
    # A HEAD request exercises negotiation without requiring a Python decoder.
    folder = tmp_path / "assets"
    folder.mkdir()
    path = folder / "style-Abcdef12.css"
    path.write_text("body { color: black; }")
    (folder / "style-Abcdef12.css.br").write_bytes(b"encoded")
    app = Starlette()
    app.mount("/", FrontendAssets(directory=tmp_path))
    with TestClient(app) as client:
        response = client.head("/assets/style-Abcdef12.css", headers={"Accept-Encoding": "gzip, br"})
        assert response.headers["Content-Encoding"] == "br"
        assert response.headers["Content-Type"].startswith("text/css")
        assert response.headers["Content-Length"] == "7"
        assert response.headers["Vary"] == "Accept-Encoding"
        assert response.headers["Cache-Control"] == IMMUTABLE
        assert not response.content
