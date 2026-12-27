#!/usr/bin/env python3
"""BoomKick bench: a local page with the SRC page's knobs that plays the
module's own C engine, rendered on this Mac by bench/render.

    python3 bench/bench.py        then open http://127.0.0.1:8765

It compiles bench/render from src/ on every start, so the page always plays
the engine as it is in the module folder. It listens on this computer only.
"""
import http.server
import subprocess
import sys
import urllib.parse
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "src"
BIN = HERE / "render"
PORT = 8765
ORDER = ["note", "pnch", "tone", "tght", "dcay", "swep", "swtm", "clik", "vel", "len"]


def build():
    subprocess.run(["cc", "-std=c99", "-O2", "-Wall", "-Wextra", "-I", str(SRC),
                    "-o", str(BIN), str(HERE / "render.c"), str(SRC / "boomkick.c")],
                   check=True)


class Handler(http.server.BaseHTTPRequestHandler):
    def send(self, code, kind, body):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path == "/":
            return self.send(200, "text/html; charset=utf-8", (HERE / "bench.html").read_bytes())
        if url.path == "/render":
            q = urllib.parse.parse_qs(url.query)
            try:
                args = [str(int(q[k][0])) for k in ORDER]
            except (KeyError, ValueError):
                return self.send(400, "text/plain", b"missing or bad parameter")
            wav = subprocess.run([str(BIN), *args], capture_output=True, check=True).stdout
            return self.send(200, "audio/wav", wav)
        return self.send(404, "text/plain", b"not found")

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    build()
    print("BoomKick bench: http://127.0.0.1:%d  (Ctrl+C to stop)" % PORT)
    try:
        http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)
