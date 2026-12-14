from __future__ import annotations

import sys
import types
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app
from app.config import Settings


def client(tmp_path: Path) -> TestClient:
    return TestClient(create_app(settings=Settings(data_dir=tmp_path)))


def test_rejects_non_links_and_drm(tmp_path: Path) -> None:
    api = client(tmp_path)
    assert api.post("/api/link-audio", json={"url": "file:///etc/passwd"}).status_code == 400
    response = api.post("/api/link-audio", json={"url": "https://open.spotify.com/track/abc"})
    assert response.status_code == 422
    assert "Spotify" in response.json()["detail"]


def test_downloads_with_ytdlp(tmp_path: Path, monkeypatch) -> None:
    fake = types.ModuleType("yt_dlp")

    class FakeYDL:
        def __init__(self, options):
            self.options = options

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def extract_info(self, url, download):
            Path(self.options["outtmpl"].replace("%(title).80s.%(ext)s", "My Song.m4a")).write_bytes(b"audio-bytes")
            return {"title": "My Song"}

    fake.YoutubeDL = FakeYDL
    fake.utils = types.SimpleNamespace(match_filter_func=lambda expression: None)
    monkeypatch.setitem(sys.modules, "yt_dlp", fake)
    api = client(tmp_path)
    assert api.get("/api/link-audio").json() == {"available": True}
    response = api.post("/api/link-audio", json={"url": "https://www.youtube.com/watch?v=abc"})
    assert response.status_code == 200
    assert response.content == b"audio-bytes"
    assert response.headers["x-riffmancer-title"] == "My Song"
