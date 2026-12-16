"""Local desktop entry point. A release ZIP includes a prebuilt web client."""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import venv
import webbrowser

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
ENV = ROOT / ".venv"


def prepare():
    if not (FRONTEND / "dist/index.html").is_file():
        npm = shutil.which("npm")
        if not npm:
            raise SystemExit(
                "Install Node 22 to build the client or use a prebuilt release."
            )
        print("Building the web client...", flush=True)
        for args in [["ci"], ["run", "build"]]:
            subprocess.run([npm, *args], cwd=FRONTEND, check=True)
    exe = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not exe.exists():
        print("Creating a private Python environment...", flush=True)
        venv.create(ENV, with_pip=True)
    requirements = BACKEND / "requirements.txt"
    marker = ENV / "waypoint-installed.txt"
    if not marker.exists() or marker.read_bytes() != requirements.read_bytes():
        print("Installing the server dependencies...", flush=True)
        subprocess.run(
            [
                str(exe),
                "-m",
                "pip",
                "install",
                "--disable-pip-version-check",
                "-r",
                str(requirements),
            ],
            check=True,
        )
        marker.write_bytes(requirements.read_bytes())
    return exe


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--port", type=int, default=8031)
    parser.add_argument(
        "--use-current-env", action="store_true", help="Dependencies already installed"
    )
    parser.add_argument(
        "--check", action="store_true", help="Verify this installation, then exit"
    )
    options = parser.parse_args()
    if sys.version_info < (3, 11):
        raise SystemExit("WAYPOINT needs Python 3.11 or newer.")
    if not options.use_current_env:
        exe = prepare()
        return subprocess.call(
            [str(exe), str(ROOT / "launch.py"), "--use-current-env", *sys.argv[1:]]
        )
    sys.path.insert(0, str(BACKEND))
    from waitress import create_server
    from wsgi import application

    if not (FRONTEND / "dist/index.html").is_file():
        raise SystemExit("Build the frontend before using --use-current-env.")
    if options.check:
        from django.test import Client

        client = Client()
        for url in ("/", "/api/health", "/demo.json"):
            response = client.get(url, HTTP_HOST="127.0.0.1")
            if response.status_code != 200:
                raise SystemExit(f"Failed local check at {url}.")
            response.close()
        print("Installation verified.")
        return 0
    try:
        server = create_server(
            application, host="127.0.0.1", port=options.port, threads=6
        )
    except OSError:
        # Another local project may already be on this port.
        server = create_server(application, host="127.0.0.1", port=0, threads=6)
    url = f"http://127.0.0.1:{server.effective_port}/"
    print(
        f"WAYPOINT is running at {url}\nKeep this window open. Press Ctrl+C to stop.",
        flush=True,
    )
    if not options.no_browser:
        threading.Timer(0.4, webbrowser.open, args=(url,)).start()
    try:
        server.run()
    except KeyboardInterrupt:
        pass
    finally:
        server.close()
    return 0


if __name__ == "__main__":
    sys.exit(run())
