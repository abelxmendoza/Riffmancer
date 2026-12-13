from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.delenv("RIFFMANCER_AI_CONTROL", raising=False)
    monkeypatch.delenv("RIFFMANCER_AI_CONTROL_TOKEN", raising=False)
    app = create_app(settings=Settings(data_dir=tmp_path))
    with TestClient(app) as test_client:
        yield test_client


def test_control_off_by_default(client):
    assert client.get("/api/control/status").json() == {"enabled": False, "queued": 0}
    assert client.post("/api/control", json={"command": "play"}).status_code == 404
    assert client.get("/api/control/pending").status_code == 404


def test_enqueue_and_drain(client, monkeypatch):
    monkeypatch.setenv("RIFFMANCER_AI_CONTROL", "1")
    assert client.get("/api/control/status").json()["enabled"] is True
    response = client.post("/api/control", json={"command": "genre", "genre": "phonk"})
    assert response.status_code == 202
    client.post("/api/control", json={"command": "play"})
    pending = client.get("/api/control/pending").json()["commands"]
    assert pending == [{"command": "genre", "genre": "phonk"}, {"command": "play"}]
    # Drained: second poll is empty.
    assert client.get("/api/control/pending").json()["commands"] == []


def test_rejects_malformed(client, monkeypatch):
    monkeypatch.setenv("RIFFMANCER_AI_CONTROL", "1")
    assert client.post("/api/control", json={"nope": 1}).status_code == 422
    assert client.post("/api/control", content="not json", headers={"Content-Type": "application/json"}).status_code == 422


def test_token_required_when_set(client, monkeypatch):
    monkeypatch.setenv("RIFFMANCER_AI_CONTROL", "1")
    monkeypatch.setenv("RIFFMANCER_AI_CONTROL_TOKEN", "secret-token")
    assert client.post("/api/control", json={"command": "play"}).status_code == 401
    ok = client.post("/api/control", json={"command": "play"}, headers={"X-Riffmancer-Token": "secret-token"})
    assert ok.status_code == 202
