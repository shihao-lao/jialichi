"""Anonymous feedback collector. Bind only to loopback behind Caddy."""
import json
import os
import re
import sqlite3
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

origin = os.environ.get("SITE_ORIGIN", "https://kamid.me")
db = sqlite3.connect("inbox.sqlite3")
db.execute("""CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP,
    kind TEXT NOT NULL, message TEXT NOT NULL)""")
limits = {}


class Inbox(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, data=None):
        body = json.dumps(data or {}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/api/feedback" or self.headers.get("Origin") != origin:
            return self.reply(403)
        if self.headers.get_content_type() != "application/json":
            return self.reply(415)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 8192:
                return self.reply(413)
            data = json.loads(self.rfile.read(size).decode())
            uid, kind, message = data["id"], data["kind"], data["message"]
            if not re.fullmatch("[a-f0-9]{32}", uid):
                return self.reply(400)
            if kind not in ("使用问题", "功能建议", "其他") or not isinstance(message, str):
                return self.reply(400)
            message = message.strip()
            if not 0 < len(message) <= 1000 or re.search(r"[\x00-\x08\x0b-\x1f\x7f]", message):
                return self.reply(400)
            message.encode()
        except (ValueError, TypeError, KeyError, RecursionError):
            return self.reply(400)
        now = time.monotonic()
        for key in list(limits):
            if limits[key][0] <= now:
                del limits[key]
        client = self.headers.get("X-Inbox-Client", self.client_address[0])
        if len(limits) >= 2500:
            return self.reply(429)
        try:
            found = db.execute("SELECT kind,message FROM notes WHERE id=?", (uid,)).fetchone()
            if found:
                if found != (kind, message):
                    return self.reply(409)
                return self.reply(200, {"id": uid})
            for key, maximum in [(client, 5), ("global", 300)]:
                bucket = limits.setdefault(key, [now + 600, 0])
                if bucket[1] >= maximum:
                    return self.reply(429)
            with db:
                db.execute("INSERT INTO notes(id,kind,message) VALUES(?,?,?)", (uid, kind, message))
            limits[client][1] += 1
            limits["global"][1] += 1
        except sqlite3.Error:
            return self.reply(503)
        self.reply(201, {"id": uid})


class Server(HTTPServer):
    def get_request(self):
        conn, addr = super().get_request()
        conn.settimeout(5)
        return conn, addr


if __name__ == "__main__":
    Server(("127.0.0.1", int(os.environ.get("INBOX_PORT", 18762))), Inbox).serve_forever()
