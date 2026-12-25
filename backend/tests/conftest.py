# testy backendu, spusteni z korene repa: python -m pytest backend/tests
# kazdy test ma vlastni prazdnou databazi v docasne slozce, data/fabula.db se nikdy neotevre
import os
import sys
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TMP = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["FABULA_DB"] = str(Path(TMP.name) / "import.db")  # musi byt driv, nez se nacte db.py
sys.path.insert(0, str(Path(__file__).parent.parent))  # moduly backendu se importuji naprimo (import db)
import db  # noqa: E402
from main import app  # noqa: E402

PASSWORD = "a long test password"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DB", tmp_path / "fabula.db")
    db.init()
    with TestClient(app, base_url="http://127.0.0.1") as client:  # jiny Host backend odmitne
        yield client


@pytest.fixture
def register(client):
    # zalozi ucet a necha ho prihlaseny (cookie zustane v klientovi)
    return lambda username="ann": client.post("/api/auth/register", json={"username": username, "password": PASSWORD})


@pytest.fixture
def sql():
    # dotaz primo do testovaci databaze
    def run(query):
        con = db.connect()
        try:
            return con.execute(query).fetchall()
        finally:
            con.close()
    return run
