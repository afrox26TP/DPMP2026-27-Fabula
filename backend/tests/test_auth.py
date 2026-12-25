# ucty: registrace, prihlaseni, odhlaseni, zmena hesla a smazani uctu
from conftest import PASSWORD


def test_register_logs_in_and_stores_only_a_hash(client, register, sql):
    assert register().status_code == 201
    assert client.get("/api/auth/me").json() == {"id": 1, "username": "ann"}
    stored = sql("SELECT password_hash FROM users")[0][0]
    assert stored.startswith("$argon2id$") and PASSWORD not in stored


def test_register_rejects_short_password_and_taken_name(client, register):
    assert client.post("/api/auth/register", json={"username": "ann", "password": "short"}).status_code == 422
    register()
    assert register("ANN").status_code == 409  # velikost pismen ve jmene nerozhoduje


def test_login_and_logout(client, register):
    register()
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={"username": "ann", "password": PASSWORD + "x"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "ann", "password": PASSWORD}).status_code == 200
    assert client.get("/api/auth/me").status_code == 200


def test_session_expires_after_30_days(client, register, sql):
    register()
    sql("UPDATE sessions SET created_at = datetime('now', '-31 days')")
    assert client.get("/api/auth/me").status_code == 401


def test_password_change_ends_every_session(client, register):
    register()
    new = {"password": PASSWORD, "new_password": "another long password"}
    assert client.put("/api/auth/me", json={**new, "password": "wrong"}).status_code == 403
    assert client.put("/api/auth/me", json=new).status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json={"username": "ann", "password": "another long password"}).status_code == 200


def test_deleting_the_account_deletes_its_data(client, register, sql):
    register()
    client.post("/api/projects", json={"name": "Story"})
    client.post("/api/styles", json={"name": "Noir"})
    assert client.delete("/api/auth/me").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert sql("SELECT (SELECT count(*) FROM projects) + (SELECT count(*) FROM styles) + (SELECT count(*) FROM sessions)")[0][0] == 0
