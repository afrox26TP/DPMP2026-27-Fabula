# pripojeni k SQLite: soubor data/fabula.db, jiny jde nastavit pres FABULA_DB (testy)
import os
import sqlite3
from pathlib import Path

HERE = Path(__file__).parent
DB = Path(os.environ.get("FABULA_DB", HERE.parent / "data" / "fabula.db"))


def connect():
    # isolation_level=None = autocommit, kazdy prikaz se hned ulozi
    # check_same_thread=False: FastAPI muze pustit zavislost a endpoint v ruznych vlaknech
    db = sqlite3.connect(DB, isolation_level=None, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")  # bez toho SQLite cizi klice nehlida
    return db


def init():
    DB.parent.mkdir(parents=True, exist_ok=True)
    db = connect()
    db.executescript((HERE / "schema.sql").read_text(encoding="utf-8"))
    # sloupce pridane pozdeji: CREATE TABLE IF NOT EXISTS je do starsi databaze neprida
    for table, column, kind in [("chapters", "summary", "TEXT NOT NULL DEFAULT ''"),
                                ("codex", "in_context", "INTEGER NOT NULL DEFAULT 0"),
                                ("projects", "blurb", "TEXT NOT NULL DEFAULT ''")]:
        if column not in {row["name"] for row in db.execute(f"PRAGMA table_info({table})")}:
            db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
    db.close()


def get_db():
    # zavislost pro endpointy, kazdy pozadavek ma vlastni spojeni
    db = connect()
    try:
        yield db
    finally:
        db.close()
