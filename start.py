"""Local Pickleball Replay launcher. Python 3.10+, standard library only."""
import argparse
import getpass
import http.client
import json
import os
from pathlib import Path
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
import webbrowser
import sys

from coach import MODEL, CoachError, coach, valid_summary
from vision import Vision

ROOT = Path(__file__).resolve().parent
FILES = ("core.js", "court.js", "tracking.js", "player.js", "extras.js", "boot.js")
STATIC = {"/web/" + name for name in (*FILES, "style.css")} | {"/index.html"}


def bundle():
    """Build a clean viewer template without data, current UI state or credentials."""
    page = (ROOT / "index.html").read_text(encoding="utf8")
    css = (ROOT / "web/style.css").read_text(encoding="utf8")
    page = re.sub(r'<link rel="stylesheet" href="web/style\.css"\s*/?>',
                  lambda _: "<style>" + css + "</style>", page)
    page = re.sub(r'(<script type="application/json" id="pack">)\s*null\s*(</script>)',
                  r"\1null\2", page)
    if '<style>' not in page:
        raise ValueError("Could not find stylesheet")
    for name in FILES:
        code = (ROOT / "web" / name).read_text(encoding="utf8")
        page = page.replace(f'<script src="web/{name}"></script>', "<script>" + code + "</script>")
    if 'src="web/' in page:
        raise ValueError("Missing inline scripts")
    license_text = (ROOT / "LICENSE").read_text(encoding="utf8")
    return page.replace("<head>", "<head>\n<!--\n" + license_text + "-->\n", 1).encode()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_bytes(self, status, data, mime):
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(data)

    def reply(self, status, **data):
        self.send_bytes(status, json.dumps(data).encode(), "application/json")

    def do_GET(self):
        if self.headers.get("Host") != self.server.host:
            return self.reply(403)
        route = "/index.html" if self.path == "/" else self.path
        if route == "/api/status":
            return self.reply(200, enabled=bool(self.server.key), model=self.server.model,
                              vision=self.server.vision.available)
        if route == "/bundle":
            return self.send_bytes(200, bundle(), "text/html")
        if route not in STATIC:
            return self.reply(404)
        file = ROOT / route[1:]
        mime = {".js": "text/javascript", ".css": "text/css", ".html": "text/html"}[file.suffix]
        self.send_bytes(200, file.read_bytes(), mime)

    def do_POST(self):
        if (self.headers.get("Host") != self.server.host or
                self.headers.get("Origin") != "http://" + self.server.host):
            return self.reply(403)
        if self.path == "/api/vision":
            if (not self.server.vision.available or
                    self.headers.get("Content-Type") != "image/jpeg" or
                    self.headers.get("X-Replay-Action") != "vision"):
                return self.reply(403)
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 4 * 1024 * 1024:
                    return self.reply(413)
                poses = self.server.vision.detect(self.rfile.read(size))
                return self.reply(200, poses=poses)
            except (ValueError, OSError):
                return self.reply(503, error="Проверь доступность Apple Vision и Swift на Mac.")
        if (self.headers.get("Content-Type") != "application/json" or
                self.headers.get("X-Replay-Action") != "coach"):
            return self.reply(403)
        if self.path != "/api/coach":
            return self.reply(404)
        if not self.server.key:
            return self.reply(409, error="Запусти программу с параметром --gpt.")
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                return self.reply(413)
            summary = json.loads(self.rfile.read(size))
            if not valid_summary(summary):
                return self.reply(400)
        except (ValueError, RecursionError):
            return self.reply(400)
        if not self.server.lock.acquire(blocking=False):
            return self.reply(409, error="Дождись окончания предыдущего запроса.")
        try:
            text = coach(summary, self.server.key, self.server.model)
            self.reply(200, text=text)
        except CoachError as exc:
            self.reply(502, error=str(exc))
        except (OSError, http.client.HTTPException, ValueError, KeyError, AttributeError, TypeError):
            self.reply(502, error="Не удалось получить ответ OpenAI. Проверь соединение.")
        finally:
            self.server.lock.release()


def make_server(port, key="", model=MODEL):
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    httpd.host = f"127.0.0.1:{httpd.server_port}"
    httpd.key, httpd.model, httpd.lock = key, model, Lock()
    httpd.vision = Vision()
    return httpd


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gpt", action="store_true", help="Use OPENAI_API_KEY or prompt in the terminal")
    parser.add_argument("--port", type=int, default=8775)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    model = os.environ.get("OPENAI_MODEL") or MODEL
    if not re.fullmatch(r"[a-zA-Z0-9_.-]{1,80}", model):
        parser.error("Неверное имя модели OPENAI_MODEL.")
    key = ""
    supplied = os.environ.pop("OPENAI_API_KEY", "").strip()
    if args.gpt:
        key = supplied
        if not key and sys.stdin.isatty():
            key = getpass.getpass("OpenAI API key (Enter — без GPT, ввод скрыт) > ").strip()
        if key and (not key.isascii() or not key.isprintable() or " " in key):
            parser.error("Проверь формат ключа.")
    try:
        server = make_server(args.port, key, model)
    except OSError:
        parser.error("Порт недоступен. Закрой предыдущий запуск или добавь --port 8776.")
    url = "http://" + server.host + "/"
    print(url, "·", "GPT доступен по кнопке" if key else "Локальный режим", "· Ctrl+C для выхода", flush=True)
    with server:
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.vision.close()


if __name__ == "__main__":
    main()
