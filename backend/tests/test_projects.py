# projekty a styly: zakladni operace a to, ze uzivatel nevidi cizi data
def test_project_crud(client, register):
    register()
    project = client.post("/api/projects", json={"name": "Story", "genre": "Mystery"}).json()
    assert (project["genre"], project["memory_up_to"], project["style_id"]) == ("Mystery", 0, None)
    body = {"name": "Renamed", "blurb": "A blurb.", "memory": "notes", "memory_up_to": 6000}
    changed = client.put(f"/api/projects/{project['id']}", json=body).json()
    assert (changed["name"], changed["genre"], changed["blurb"], changed["memory_up_to"]) == ("Renamed", "", "A blurb.", 6000)  # PUT nahradi vsechna pole
    assert client.post("/api/projects", json={"name": ""}).status_code == 422
    assert client.delete(f"/api/projects/{project['id']}").status_code == 204
    assert client.get(f"/api/projects/{project['id']}").status_code == 404


def test_projects_are_listed_by_last_change(client, register, sql):
    register()
    first, second = (client.post("/api/projects", json={"name": name}).json()["id"] for name in ("first", "second"))
    assert [p["id"] for p in client.get("/api/projects").json()] == [second, first]
    sql("UPDATE projects SET updated_at = '2020-01-01 00:00:00'")
    client.post(f"/api/projects/{first}/chapters", json={})  # zmena kapitoly je i zmena projektu
    assert [p["id"] for p in client.get("/api/projects").json()] == [first, second]


def test_other_users_data_look_missing(client, register):
    register()
    project = client.post("/api/projects", json={"name": "Story"}).json()["id"]
    chapter = client.post(f"/api/projects/{project}/chapters", json={"text": "secret"}).json()["id"]
    entry = client.post(f"/api/projects/{project}/codex", json={"kind": "character", "name": "Mara"}).json()["id"]
    style = client.post("/api/styles", json={"name": "Noir"}).json()["id"]
    register("bob")
    assert client.get("/api/projects").json() == [] and client.get("/api/styles").json() == []
    for path in (f"/api/projects/{project}", f"/api/projects/{project}/chapters", f"/api/projects/{project}/codex",
                 f"/api/chapters/{chapter}", f"/api/codex/{entry}", f"/api/styles/{style}", f"/api/projects/{project}/export.md"):
        assert client.get(path).status_code == 404, path
    assert client.put(f"/api/chapters/{chapter}", json={"text": "changed"}).status_code == 404
    assert client.delete(f"/api/projects/{project}").status_code == 404
    assert client.post("/api/projects", json={"name": "Mine", "style_id": style}).status_code == 404  # cizi styl nejde pouzit


def test_styles(client, register):
    register()
    style = client.post("/api/styles", json={"name": "Noir", "description": "Short sentences."}).json()
    project = client.post("/api/projects", json={"name": "Story", "style_id": style["id"]}).json()
    assert client.put(f"/api/styles/{style['id']}", json={"name": "Noir", "samples": "It rained."}).json()["samples"] == "It rained."
    assert client.delete(f"/api/styles/{style['id']}").status_code == 204
    assert client.get(f"/api/projects/{project['id']}").json()["style_id"] is None  # projekt zustane, jen bez stylu
