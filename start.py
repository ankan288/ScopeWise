"""Local launcher for the bundled frontend and API. Use Python 3.12."""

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


if __name__ == "__main__":
    if sys.version_info < (3, 11):
        raise SystemExit("Use Python 3.11 or newer to start ScopeWise. Python 3.12 is recommended.")
    if not (ROOT / "web/dist/index.html").exists():
        npm = "npm.cmd" if os.name == "nt" else "npm"
        subprocess.run([npm, "ci"], cwd=ROOT / "web", check=True)
        subprocess.run([npm, "run", "build"], cwd=ROOT / "web", check=True)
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
