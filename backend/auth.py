# ucty: hesla v Argon2id, relace = nahodny token v cookie a v tabulce sessions (docs/02)
import secrets
import sqlite3

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from db import get_db

router = APIRouter(prefix="/api/auth")
hasher = PasswordHasher()  # vychozi typ je Argon2id
DAYS = 30                  # jak dlouho plati relace


class Account(BaseModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=15)  # bez dvoufaktoroveho overeni je kratsi heslo slabe (OWASP)


class NewPassword(BaseModel):
    password: str
    new_password: str = Field(min_length=15)


def current_user(session: str | None = Cookie(None), db=Depends(get_db)):
    user = db.execute("SELECT users.id, username FROM sessions JOIN users ON users.id = user_id"
                      " WHERE token = ? AND created_at > datetime('now', ?)", (session, f"-{DAYS} days")).fetchone()
    if user is None:
        raise HTTPException(401, "Not logged in")
    return dict(user)


def password_ok(password_hash, password):
    try:
        return hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def new_session(db, response, user_id):
    token = secrets.token_urlsafe(32)
    db.execute("INSERT INTO sessions (token, user_id) VALUES (?, ?)", (token, user_id))
    response.set_cookie("session", token, max_age=DAYS * 24 * 3600, httponly=True, samesite="strict")


@router.post("/register", status_code=201)
def register(body: Account, response: Response, db=Depends(get_db)):
    try:
        user_id = db.execute("INSERT INTO users (username, password_hash) VALUES (?, ?)",
                             (body.username, hasher.hash(body.password))).lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(409, "Username is taken")
    new_session(db, response, user_id)
    return {"id": user_id, "username": body.username}


@router.post("/login")
def login(body: Account, response: Response, db=Depends(get_db)):
    user = db.execute("SELECT * FROM users WHERE username = ?", (body.username,)).fetchone()
    if user is None or not password_ok(user["password_hash"], body.password):
        raise HTTPException(401, "Wrong username or password")
    db.execute("DELETE FROM sessions WHERE created_at <= datetime('now', ?)", (f"-{DAYS} days",))  # prosle relace
    new_session(db, response, user["id"])
    return {"id": user["id"], "username": user["username"]}


@router.post("/logout", status_code=204)
def logout(response: Response, session: str | None = Cookie(None), db=Depends(get_db)):
    db.execute("DELETE FROM sessions WHERE token = ?", (session,))
    response.delete_cookie("session")


@router.get("/me")
def me(user=Depends(current_user)):
    return user


@router.put("/me", status_code=204)
def change_password(body: NewPassword, user=Depends(current_user), db=Depends(get_db)):
    row = db.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
    if not password_ok(row["password_hash"], body.password):
        raise HTTPException(403, "Wrong password")  # ne 401, to by frontend bral jako odhlaseni
    db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hasher.hash(body.new_password), user["id"]))
    db.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))  # odhlasi vsechny relace, i tuto (OWASP)


@router.delete("/me", status_code=204)
def delete_account(response: Response, user=Depends(current_user), db=Depends(get_db)):
    db.execute("DELETE FROM users WHERE id = ?", (user["id"],))  # zbytek smaze ON DELETE CASCADE
    response.delete_cookie("session")
