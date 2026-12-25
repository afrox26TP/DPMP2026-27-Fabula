# kapitoly a kartoteka projektu
import pytest


@pytest.fixture
def project(client, register):
    register()
    return client.post("/api/projects", json={"name": "Story"}).json()["id"]


def titles(client, project):
    return [c["title"] for c in client.get(f"/api/projects/{project}/chapters").json()]


def test_new_chapters_go_to_the_end_and_can_be_reordered(client, project):
    ids = {title: client.post(f"/api/projects/{project}/chapters", json={"title": title}).json()["id"] for title in "ABC"}
    assert [c["position"] for c in client.get(f"/api/projects/{project}/chapters").json()] == [1, 2, 3]
    for position, title in enumerate("CAB", 1):  # nove poradi posila editor, backend ostatni kapitoly neposouva
        client.put(f"/api/chapters/{ids[title]}", json={"position": position, "title": title})
    assert titles(client, project) == ["C", "A", "B"]


def test_split_puts_the_new_chapter_right_after(client, project):
    _, b = (client.post(f"/api/projects/{project}/chapters", json={"title": title}).json()["id"] for title in "AB")
    client.post(f"/api/projects/{project}/chapters", json={"position": 2, "title": "A2", "text": "rest"})
    assert titles(client, project) == ["A", "B", "A2"]  # stejna position, rozhodne id; editor hned posle nove poradi
    client.put(f"/api/chapters/{b}", json={"position": 3, "title": "B"})
    assert titles(client, project) == ["A", "A2", "B"]


def test_put_without_position_keeps_it(client, project):
    chapter = client.post(f"/api/projects/{project}/chapters", json={"position": 5}).json()
    saved = client.put(f"/api/chapters/{chapter['id']}", json={"text": "It was raining.", "summary": "Rain."}).json()
    assert (saved["position"], saved["text"], saved["summary"]) == (5, "It was raining.", "Rain.")
    assert client.delete(f"/api/chapters/{chapter['id']}").status_code == 204
    assert client.get(f"/api/chapters/{chapter['id']}").status_code == 404


def test_codex(client, project):
    entry = client.post(f"/api/projects/{project}/codex", json={"kind": "character", "name": "Mara", "in_context": True}).json()
    assert (entry["in_context"], entry["description"]) == (1, "")
    assert client.post(f"/api/projects/{project}/codex", json={"kind": "animal", "name": "Rex"}).status_code == 422  # jen postava, misto a predmet
    changed = client.put(f"/api/codex/{entry['id']}", json={"kind": "place", "name": "Harbour", "description": "Cold."}).json()
    assert (changed["kind"], changed["in_context"]) == ("place", 0)
    assert client.delete(f"/api/codex/{entry['id']}").status_code == 204
    assert client.get(f"/api/projects/{project}/codex").json() == []


def test_deleting_a_project_deletes_its_chapters_and_codex(client, project, sql):
    client.post(f"/api/projects/{project}/chapters", json={})
    client.post(f"/api/projects/{project}/codex", json={"kind": "item", "name": "Key"})
    client.delete(f"/api/projects/{project}")
    assert sql("SELECT (SELECT count(*) FROM chapters) + (SELECT count(*) FROM codex)")[0][0] == 0
