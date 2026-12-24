# projekty: nazev, zanr, premisa, osnova a pamet pribehu (docs/02)
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import current_user
from db import get_db
from styles import Id, own_style

router = APIRouter(prefix="/api")


class Project(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    style_id: int | None = Field(None, ge=-2**63, le=2**63 - 1)  # rozsah SQLite INTEGER jako u Id
    genre: str = ""
    premise: str = ""
    outline: str = ""
    memory: str = ""
    memory_up_to: int = Field(0, ge=0, le=2**63 - 1)
    blurb: str = ""  # anotace (bod 7)


def own_project(db, project_id, user):
    project = db.execute("SELECT * FROM projects WHERE id = ? AND user_id = ?", (project_id, user["id"])).fetchone()
    if project is None:
        raise HTTPException(404, "Project not found")
    return dict(project)


@router.get("/projects")
def list_projects(user=Depends(current_user), db=Depends(get_db)):
    rows = db.execute("SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC, id DESC", (user["id"],))
    return [dict(row) for row in rows]


@router.post("/projects", status_code=201)
def create_project(body: Project, user=Depends(current_user), db=Depends(get_db)):
    if body.style_id is not None:
        own_style(db, body.style_id, user)  # styl musi byt vlastni, cizi = 404
    sql = ("INSERT INTO projects (user_id, style_id, name, genre, premise, outline, memory, memory_up_to, blurb)"
           " VALUES (:user_id, :style_id, :name, :genre, :premise, :outline, :memory, :memory_up_to, :blurb)")
    project_id = db.execute(sql, {**body.model_dump(), "user_id": user["id"]}).lastrowid
    return own_project(db, project_id, user)


@router.get("/projects/{project_id}")
def get_project(project_id: Id, user=Depends(current_user), db=Depends(get_db)):
    return own_project(db, project_id, user)


@router.put("/projects/{project_id}")
def update_project(project_id: Id, body: Project, user=Depends(current_user), db=Depends(get_db)):
    own_project(db, project_id, user)
    if body.style_id is not None:
        own_style(db, body.style_id, user)
    sql = ("UPDATE projects SET style_id = :style_id, name = :name, genre = :genre, premise = :premise,"
           " outline = :outline, memory = :memory, memory_up_to = :memory_up_to, blurb = :blurb, updated_at = CURRENT_TIMESTAMP"
           " WHERE id = :id AND user_id = :user_id")  # updated_at radi prehled projektu
    db.execute(sql, {**body.model_dump(), "id": project_id, "user_id": user["id"]})
    return own_project(db, project_id, user)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: Id, user=Depends(current_user), db=Depends(get_db)):
    own_project(db, project_id, user)
    db.execute("DELETE FROM projects WHERE id = ? AND user_id = ?", (project_id, user["id"]))  # i s kapitolami a kartotekou
