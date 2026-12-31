"""Local launcher for the bundled frontend and API. Use Python 3.12."""

import hashlib
import os
import socket
import subprocess
import sys
import threading
import time
import venv
import webbrowser
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
ENV = ROOT / ".venv"
PYTHON = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REQ = ROOT / "api/requirements.txt"
MARK = ENV / ".scopewise-installed"


def open_when_ready(url):
    for _ in range(100):
        try:
            with urlopen(url + "/health", timeout=1) as res:
                if res.status == 200:
                    webbrowser.open(url)
                    return
        except OSError:
            time.sleep(0.3)


def frontend_digest(web):
    digest = hashlib.sha256()
    files = [p for d in ("src", "public") for p in (web / d).rglob("*") if p.is_file()]
    files.extend(p for p in web.iterdir() if p.is_file() and
                 (p.suffix in (".json", ".html", ".ts", ".js", ".mjs", ".css") or p.name.startswith(".env")))
    for p in sorted(files):
        digest.update(p.relative_to(web).as_posix().encode() + b"\0")
        digest.update(hashlib.sha256(p.read_bytes()).digest())
    return digest.hexdigest()


def build_frontend(web):
    stamp = web / "dist/.source-digest"
    index = web / "dist/index.html"
    signature = frontend_digest(web)
    if index.exists():
        if stamp.exists() and stamp.read_text() == signature:
            return
        # Bundled releases already ship with a build and can run without Node.
        if not stamp.exists() and not (web / "node_modules").exists():
            inputs = [p for p in web.rglob("*") if p.is_file() and web / "dist" not in p.parents]
            if all(p.stat().st_mtime_ns <= index.stat().st_mtime_ns for p in inputs):
                stamp.write_text(signature)
                return
    npm = "npm.cmd" if os.name == "nt" else "npm"
    if not (web / "node_modules").exists() or any(
        not index.exists() or (web / f).stat().st_mtime_ns > index.stat().st_mtime_ns
        for f in ("package.json", "package-lock.json")
    ):
        subprocess.run([npm, "ci"], cwd=web, check=True)
    subprocess.run([npm, "run", "build"], cwd=web, check=True)
    stamp.write_text(signature)


if __name__ == "__main__":
    if sys.version_info < (3, 11):
        raise SystemExit("Use Python 3.11 or newer to start ScopeWise. Python 3.12 is recommended.")
    build_frontend(ROOT / "web")
    if not PYTHON.exists():
        print("Setting up a local Python environment…", flush=True)
        venv.create(ENV, with_pip=True)
    if not MARK.exists() or MARK.read_bytes() != REQ.read_bytes():
        print("Installing the pinned Python dependencies…", flush=True)
        subprocess.run(
            [str(PYTHON), "-m", "pip", "install", "-r", str(REQ)], check=True
        )
        MARK.write_bytes(REQ.read_bytes())
    with socket.socket() as s:
        try:
            s.bind(("127.0.0.1", 8000))
        except OSError:
            s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    address = "http://127.0.0.1:" + str(port)
    print("Open", address, "in your browser. Press Ctrl+C to stop.", flush=True)
    threading.Thread(target=open_when_ready, args=(address,), daemon=True).start()
    try:
        sys.exit(
            subprocess.call(
                [
                    str(PYTHON),
                    "-m",
                    "uvicorn",
                    "app.main:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(port),
                    "--no-access-log",
                ],
                cwd=ROOT / "api",
            )
        )
    except KeyboardInterrupt:
        pass
