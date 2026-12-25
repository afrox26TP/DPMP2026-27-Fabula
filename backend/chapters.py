# kapitoly projektu: rukopis = kapitoly za sebou podle position (docs/02)
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import current_user
from db import get_db
from projects import own_project
from styles import Id

router = APIRouter(prefix="/api")


class Chapter(BaseModel):
    position: int | None = Field(None, ge=1, le=2**63 - 1)  # POST bez position = na konec, PUT bez ni = beze zmeny
    title: str = ""
    text: str = ""
    summary: str = ""


def own_chapter(db, chapter_id, user):
    chapter = db.execute("SELECT chapters.* FROM chapters JOIN projects ON projects.id = project_id"
                         " WHERE chapters.id = ? AND user_id = ?", (chapter_id, user["id"])).fetchone()
    if chapter is None:
        raise HTTPException(404, "Chapter not found")
    return dict(chapter)


def write(db, project_id, sql, values):
    # zmena kapitoly je i zmena projektu (podle updated_at se radi prehled projektu). Oba zapisy jsou jedna transakce:
    # plati oba, nebo zadny, a na disk se ceka jednou misto dvakrat
    with db:  # na konci commit, pri chybe rollback
        db.execute("BEGIN IMMEDIATE")
        cursor = db.execute(sql, values)
        db.execute("UPDATE projects SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (project_id,))
    return cursor


@router.get("/projects/{project_id}/chapters")
def list_chapters(project_id: Id, user=Depends(current_user), db=Depends(get_db)):
    own_project(db, project_id, user)
    rows = db.execute("SELECT * FROM chapters WHERE project_id = ? ORDER BY position, id", (project_id,))
    return [dict(row) for row in rows]


@router.post("/projects/{project_id}/chapters", status_code=201)
def create_chapter(project_id: Id, body: Chapter, user=Depends(current_user), db=Depends(get_db)):
    own_project(db, project_id, user)
    chapter_id = write(db, project_id, "INSERT INTO chapters (project_id, position, title, text, summary)"
                       " SELECT ?, coalesce(?, max(position) + 1, 1), ?, ?, ? FROM chapters WHERE project_id = ?",
                       (project_id, body.position, body.title, body.text, body.summary, project_id)).lastrowid
    return own_chapter(db, chapter_id, user)


@router.get("/chapters/{chapter_id}")
def get_chapter(chapter_id: Id, user=Depends(current_user), db=Depends(get_db)):
    return own_chapter(db, chapter_id, user)


@router.put("/chapters/{chapter_id}")
def update_chapter(chapter_id: Id, body: Chapter, user=Depends(current_user), db=Depends(get_db)):
    chapter = own_chapter(db, chapter_id, user)
    sql = "UPDATE chapters SET position = coalesce(?, position), title = ?, text = ?, summary = ? WHERE id = ? AND project_id = ?"
    write(db, chapter["project_id"], sql, (body.position, body.title, body.text, body.summary, chapter_id, chapter["project_id"]))
    return own_chapter(db, chapter_id, user)


@router.delete("/chapters/{chapter_id}", status_code=204)
def delete_chapter(chapter_id: Id, user=Depends(current_user), db=Depends(get_db)):
    chapter = own_chapter(db, chapter_id, user)
    write(db, chapter["project_id"], "DELETE FROM chapters WHERE id = ? AND project_id = ?", (chapter_id, chapter["project_id"]))
