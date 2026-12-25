# ochrana API (jen mistni adresa, jen vlastni stranka, jen prihlaseny) a brana na KoboldCpp
import json

import httpx

import gateway


def fake_kobold(monkeypatch, handler):
    # misto KoboldCpp odpovida funkce, zadny port se neotevre
    monkeypatch.setattr(gateway, "kobold", httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://127.0.0.1:5001"))


def test_only_local_host_and_own_page(client):
    assert client.get("/api/auth/me", headers={"host": "evil.example"}).status_code == 400
    assert client.get("/api/auth/me", headers={"sec-fetch-site": "cross-site"}).status_code == 403
    assert client.get("/api/auth/me", headers={"sec-fetch-site": "same-site"}).status_code == 403  # stranka z jineho portu localhostu
    assert client.get("/api/auth/me", headers={"sec-fetch-site": "same-origin"}).status_code == 401  # projde, jen neni prihlasena


def test_api_needs_login(client):
    for path in ("/api/projects", "/api/styles", "/api/projects/1/chapters", "/api/codex/1", "/api/projects/1/export.docx",
                 "/api/llm/api/extra/true_max_context_length"):
        assert client.get(path).status_code == 401, path


def test_gateway_forwards_only_what_the_editor_uses(client, register, monkeypatch):
    seen = []

    async def chunks():  # odpoved prichazi po kouscich jako z KoboldCpp
        yield b'data: {"choices": []}\n\n'

    def kobold(request):
        seen.append((request.method, request.url.path, json.loads(request.content)))
        return httpx.Response(200, content=chunks(), headers={"content-type": "text/event-stream"})

    fake_kobold(monkeypatch, kobold)
    register()
    reply = client.post("/api/llm/v1/chat/completions", json={"messages": [], "stream": True})
    assert reply.text == 'data: {"choices": []}\n\n' and reply.headers["content-type"].startswith("text/event-stream")
    assert seen == [("POST", "/v1/chat/completions", {"messages": [], "stream": True})]
    assert client.get("/api/llm/v1/chat/completions").status_code == 404  # jina metoda
    assert client.post("/api/llm/api/extra/abort", json={}).status_code == 404  # jina cesta
    assert len(seen) == 1


def test_gateway_says_when_koboldcpp_is_not_running(client, register, monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("refused")

    fake_kobold(monkeypatch, refuse)
    register()
    assert client.get("/api/llm/api/extra/true_max_context_length").status_code == 502
