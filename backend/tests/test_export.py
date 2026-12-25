# export rukopisu do Markdownu a DOCX, prevod dat z prototypu
import json
import os
import subprocess
import sys
import zipfile
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree

import db

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def story(client, register):
    register()
    project = client.post("/api/projects", json={"name": "Stín & <moře>"}).json()["id"]
    client.post(f"/api/projects/{project}/chapters", json={"title": "Storm", "text": "Rain fell.\n\nMara listened."})
    client.post(f"/api/projects/{project}/chapters", json={"text": "The radio hissed.\x07"})  # bez nazvu a se znakem, ktery XML nepovoluje
    return project


def test_markdown(client, register):
    reply = client.get(f"/api/projects/{story(client, register)}/export.md")
    assert reply.text == "# Stín & <moře>\n\n## Storm\n\nRain fell.\n\nMara listened.\n\n## Chapter 2\n\nThe radio hissed.\x07\n"
    assert "filename*=UTF-8''St%C3%ADn" in reply.headers["content-disposition"]


def test_docx_is_a_valid_package(client, register):
    docx = zipfile.ZipFile(BytesIO(client.get(f"/api/projects/{story(client, register)}/export.docx").content))
    assert {"[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml"} <= set(docx.namelist())
    parts = {name: ElementTree.fromstring(docx.read(name)) for name in docx.namelist()}  # kazda cast je spravne utvorene XML
    paragraphs = ["".join(t.text or "" for t in p.iter(W + "t")) for p in parts["word/document.xml"].iter(W + "p")]
    assert paragraphs == ["Stín & <moře>", "Storm", "Rain fell.", "Mara listened.", "Chapter 2", "The radio hissed."]


def test_migration_from_prototype_json(client, register, tmp_path):
    register()
    files = [("styles/noir", {"name": "Noir", "description": "Short.", "samples": "It rained."}),
             ("projects/a", {"name": "Solveig", "style": "noir", "genre": "Mystery", "text": "Mara listened.", "memory": "notes", "memoryUpTo": "6000"}),
             ("projects/b", {"text": "Old.", "memory": "stale notes", "memoryUpTo": "12000", "memoryStale": "true"})]
    for name, data in files:  # JSON lezi vedle databaze jako v data/
        (tmp_path / name).parent.mkdir(exist_ok=True)
        (tmp_path / f"{name}.json").write_text(json.dumps(data), encoding="utf-8")
    migrate = [sys.executable, "-B", str(Path(__file__).parent.parent / "migrate.py")]
    run = subprocess.run([*migrate, "ann"], env={**os.environ, "FABULA_DB": str(db.DB)}, capture_output=True, text=True)
    assert "prevedeno 1 stylu a 2 projektu" in run.stdout, run.stderr
    projects = {p["name"]: p for p in client.get("/api/projects").json()}
    solveig, style = projects["Solveig"], client.get("/api/styles").json()[0]
    assert (solveig["style_id"], solveig["genre"], solveig["memory_up_to"]) == (style["id"], "Mystery", 6000)
    assert (projects["b"]["memory"], projects["b"]["memory_up_to"]) == ("", 0)  # jmeno podle souboru, zastarala pamet se nepouzije
    assert [c["text"] for c in client.get(f"/api/projects/{solveig['id']}/chapters").json()] == ["Mara listened."]
    assert subprocess.run([*migrate, "nobody"], env={**os.environ, "FABULA_DB": str(db.DB)}, capture_output=True).returncode == 1
