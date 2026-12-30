"""Serve build-time compressed, fingerprinted public frontend assets."""
from pathlib import Path
import mimetypes
import re

from starlette.datastructures import Headers
from starlette.staticfiles import StaticFiles

IMMUTABLE = "public, max-age=31536000, immutable"
# Vite emits content-hashed files inside dist/assets, never user attachments.
FINGERPRINTED = re.compile(r"^[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|svg|webp|png|jpe?g)$")


def encodings(value: str) -> list[str]:
    """Order supported encodings by client quality, preferring br on a tie."""
    qualities = {}
    for part in value.lower().split(","):
        encoding, *parameters = part.strip().split(";")
        quality = 1.0
        for parameter in parameters:
            key, _, raw = parameter.strip().partition("=")
            if key == "q":
                try:
                    quality = float(raw)
                    if not 0 <= quality <= 1:
                        quality = 0
                except ValueError:
                    quality = 0
        qualities[encoding.strip()] = quality
    candidates = [(e, qualities.get(e, qualities.get("*", 0))) for e in ("br", "gzip")]
    return [e for e, q in sorted(candidates, key=lambda item: -item[1]) if q > 0]


class FrontendAssets(StaticFiles):
    def file_response(self, full_path, stat_result, scope, status_code=200):
        original = Path(full_path)
        if status_code != 200 or original.parent.name != "assets" or not FINGERPRINTED.fullmatch(original.name):
            return super().file_response(full_path, stat_result, scope, status_code)

        headers = Headers(scope=scope)
        eligible = original.suffix in {".js", ".css"}
        if eligible and "range" not in headers:
            for encoding in encodings(headers.get("accept-encoding", "")):
                sidecar = original.with_name(original.name + (".br" if encoding == "br" else ".gz"))
                if sidecar.is_file():
                    response = super().file_response(sidecar, sidecar.stat(), scope, status_code)
                    response.headers["Content-Encoding"] = encoding
                    mime = mimetypes.guess_type(str(original))[0] or "application/octet-stream"
                    response.headers["Content-Type"] = mime + ("; charset=utf-8" if mime.startswith("text/") else "")
                    response.headers["Accept-Ranges"] = "none"
                    break
            else:
                response = super().file_response(full_path, stat_result, scope, status_code)
        else:
            response = super().file_response(full_path, stat_result, scope, status_code)
        if eligible:
            response.headers.add_vary_header("Accept-Encoding")
        response.headers["Cache-Control"] = IMMUTABLE
        return response
