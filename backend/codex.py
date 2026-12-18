# kartoteka projektu: postavy, mista a predmety, ktere se vkladaji do promptu (docs/02)
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import current_user
from chapters import touch
from db import get_db
from projects import own_project
from styles import Id

router = APIRouter(prefix="/api")


class Entry(BaseModel):
    kind: Literal["character", "place", "item"]  # jako CHECK ve schema.sql, jiny druh by skoncil chybou 500
    name: str = Field(min_length=1, max_length=100)
    description: str = ""
    in_context: bool = False  # zaskrtnute zaznamy se vkladaji do promptu (docs/03)


def own_entry(db, entry_id, user):
    entry = db.execute("SELECT codex.* FROM codex JOIN projects ON projects.id = project_id"
                       " WHERE codex.id = ? AND user_id = ?", (entry_id, user["id"])).fetchone()
    if entry is None:
        raise HTTPException(404, "Codex entry not found")
    return dict(entry)


@router.get("/projects/{project_id}/codex")
def list_codex(project_id: Id, user=Depends(current_user), db=Depends(get_db)):
    own_project(db, project_id, user)
    rows = db.execute("SELECT * FROM codex WHERE project_id = ? ORDER BY id", (project_id,))
    return [dict(row) for row in rows]


@router.post("/projects/{project_id}/codex", status_code=201)
def create_entry(project_id: Id, body: Entry, user=Depends(current_user), db=Depends(get_db)):
    own_project(db, project_id, user)
    entry_id = db.execute("INSERT INTO codex (project_id, kind, name, description, in_context) VALUES (?, ?, ?, ?, ?)",
                          (project_id, body.kind, body.name, body.description, body.in_context)).lastrowid
    touch(db, project_id)
    return own_entry(db, entry_id, user)


@router.get("/codex/{entry_id}")
def get_entry(entry_id: Id, user=Depends(current_user), db=Depends(get_db)):
    return own_entry(db, entry_id, user)


@router.put("/codex/{entry_id}")
def update_entry(entry_id: Id, body: Entry, user=Depends(current_user), db=Depends(get_db)):
    entry = own_entry(db, entry_id, user)
    db.execute("UPDATE codex SET kind = ?, name = ?, description = ?, in_context = ? WHERE id = ? AND project_id = ?",
               (body.kind, body.name, body.description, body.in_context, entry_id, entry["project_id"]))
    touch(db, entry["project_id"])
    return own_entry(db, entry_id, user)


@router.delete("/codex/{entry_id}", status_code=204)
def delete_entry(entry_id: Id, user=Depends(current_user), db=Depends(get_db)):
    entry = own_entry(db, entry_id, user)
    db.execute("DELETE FROM codex WHERE id = ? AND project_id = ?", (entry_id, entry["project_id"]))
    touch(db, entry["project_id"])
