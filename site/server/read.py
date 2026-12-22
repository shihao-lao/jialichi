"""Run on the host with sudo python3 /opt/jlc-inbox/read.py."""
import json
import sqlite3

db = sqlite3.connect("file:/var/lib/jlc-inbox/inbox.sqlite3?mode=ro", uri=True)
for created, ref, kind, text in db.execute(
    "SELECT created,upper(substr(id,1,12)),kind,message FROM notes ORDER BY rowid DESC LIMIT 50"
):
    print(created, "UTC", ref, kind, json.dumps(text, ensure_ascii=False))
