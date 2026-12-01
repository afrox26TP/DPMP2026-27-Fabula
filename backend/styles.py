# styly psani: popis a ukazky textu, ktere se vkladaji do promptu (docs/02)
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, Field

from auth import current_user
from db import get_db

router = APIRouter(prefix="/api")
Id = Annotated[int, Path(ge=-2**63, le=2**63 - 1)]  # rozsah SQLite INTEGER, jine cislo by skoncilo chybou 500


class Style(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = ""
    samples: str = ""


def own_style(db, style_id, user):
    style = db.execute("SELECT * FROM styles WHERE id = ? AND user_id = ?", (style_id, user["id"])).fetchone()
    if style is None:
        raise HTTPException(404, "Style not found")  # cizi styl jako neexistujici (docs/02)
    return dict(style)


@router.get("/styles")
def list_styles(user=Depends(current_user), db=Depends(get_db)):
    rows = db.execute("SELECT * FROM styles WHERE user_id = ? ORDER BY id", (user["id"],))
    return [dict(row) for row in rows]


@router.post("/styles", status_code=201)
def create_style(body: Style, user=Depends(current_user), db=Depends(get_db)):
    style_id = db.execute("INSERT INTO styles (user_id, name, description, samples) VALUES (?, ?, ?, ?)",
                          (user["id"], body.name, body.description, body.samples)).lastrowid
    return own_style(db, style_id, user)


@router.get("/styles/{style_id}")
def get_style(style_id: Id, user=Depends(current_user), db=Depends(get_db)):
    return own_style(db, style_id, user)


@router.put("/styles/{style_id}")
def update_style(style_id: Id, body: Style, user=Depends(current_user), db=Depends(get_db)):
    own_style(db, style_id, user)
    db.execute("UPDATE styles SET name = ?, description = ?, samples = ? WHERE id = ? AND user_id = ?",
               (body.name, body.description, body.samples, style_id, user["id"]))
    return own_style(db, style_id, user)


@router.delete("/styles/{style_id}", status_code=204)
def delete_style(style_id: Id, user=Depends(current_user), db=Depends(get_db)):
    own_style(db, style_id, user)
    db.execute("DELETE FROM styles WHERE id = ? AND user_id = ?", (style_id, user["id"]))  # projektum se style_id vynuluje
