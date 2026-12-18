# prevod dat z prototypu (JSON v data/styles a data/projects) do SQLite pod jeden ucet
# spustit jednou: python backend/migrate.py <uzivatel>, ucet uz musi existovat
import json
import sys

from db import DB, connect, init

if len(sys.argv) != 2:
    sys.exit("pouziti: python backend/migrate.py <uzivatel>")
init()
db = connect()
user = db.execute("SELECT id FROM users WHERE username = ?", (sys.argv[1],)).fetchone()
if user is None:
    sys.exit(f"ucet {sys.argv[1]} neexistuje, nejdriv ho zaloz v aplikaci (Create account) nebo na /docs")

ids = {}  # stare id stylu (nazev souboru) -> nove id v databazi
projects = sorted((DB.parent / "projects").glob("*.json"))  # JSON lezi vedle databaze v data/
with db:
    db.execute("BEGIN IMMEDIATE")  # prevede se bud vsechno, nebo nic
    for path in sorted((DB.parent / "styles").glob("*.json")):
        d = json.loads(path.read_text(encoding="utf-8"))
        ids[path.stem] = db.execute("INSERT INTO styles (user_id, name, description, samples) VALUES (?, ?, ?, ?)",
                                    (user["id"], d.get("name") or path.stem, d.get("description", ""),
                                     d.get("samples", ""))).lastrowid
    for path in projects:
        d = json.loads(path.read_text(encoding="utf-8"))  # language, instruction, maxTokens apod. nova aplikace nepouziva
        stale = d.get("memoryStale") == "true"  # zastaralou pamet prototyp nepouzival; vynuluje se a pri pokracovani se spocita znovu
        project_id = db.execute("INSERT INTO projects (user_id, style_id, name, genre, premise, outline, memory, memory_up_to,"
                                " updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(?, 'unixepoch'))",
                                (user["id"], ids.get(d.get("style")), d.get("name") or path.stem, d.get("genre", ""),
                                 d.get("premise", ""), d.get("outline", ""), "" if stale else d.get("memory", ""),
                                 0 if stale else int(d.get("memoryUpTo") or 0), path.stat().st_mtime)).lastrowid
        # cely text projektu bude jeho prvni kapitola
        db.execute("INSERT INTO chapters (project_id, position, text) VALUES (?, 1, ?)", (project_id, d.get("text", "")))
print(f"prevedeno {len(ids)} stylu a {len(projects)} projektu")
