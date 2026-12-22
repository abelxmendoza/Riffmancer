from __future__ import annotations

import io
import wave
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.schemas.lyrics import LyricLine, LyricWord


def _make_silent_wav(duration_seconds: float = 2.0, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(b"\x00\x00" * int(duration_seconds * sample_rate))
    return buf.getvalue()


class _StubLyricsProvider:
    name = "test-stub-lyrics"

    def __init__(self) -> None:
        self.seen_paths: list[Path] = []

    def transcribe(self, audio_path: Path, model_size: str = "base") -> tuple[str | None, list[LyricLine]]:
        self.seen_paths.append(audio_path)
        return "en", [
            LyricLine(
                id="line-1",
                start_seconds=0.5,
                end_seconds=2.0,
                text="midnight static in the hall",
                confidence=0.88,
                words=[
                    LyricWord(start_seconds=0.5, end_seconds=1.1, word="midnight", confidence=0.91),
                    LyricWord(start_seconds=1.1, end_seconds=2.0, word="static", confidence=0.85),
                ],
            )
        ]


def test_lyrics_extract_persist_and_edit_roundtrip(tmp_path: Path) -> None:
    provider = _StubLyricsProvider()
    app = create_app(Settings(data_dir=tmp_path), lyrics_provider=provider)
    client = TestClient(app)

    upload = client.post("/api/projects", files={"file": ("vocal_demo.wav", _make_silent_wav(), "audio/wav")})
    assert upload.status_code == 201
    project_id = upload.json()["id"]

    assert client.get(f"/api/projects/{project_id}/lyrics").status_code == 404

    extracted = client.post(f"/api/projects/{project_id}/lyrics?model=base")
    assert extracted.status_code == 200
    payload = extracted.json()
    assert payload["schema_version"] == 1
    assert payload["source_audio"] == "original_mix"
    assert payload["provider"] == "test-stub-lyrics"
    assert payload["edited"] is False
    assert payload["lines"][0]["text"] == "midnight static in the hall"

    # Persist musician correction without touching original source
    edited_lines = [
        {**payload["lines"][0], "text": "midnight static in the hallway", "edited": True},
    ]
    saved = client.put(f"/api/projects/{project_id}/lyrics", json={"lines": edited_lines})
    assert saved.status_code == 200
    assert saved.json()["edited"] is True
    assert saved.json()["lines"][0]["text"] == "midnight static in the hallway"

    fetched = client.get(f"/api/projects/{project_id}/lyrics")
    assert fetched.status_code == 200
    assert fetched.json()["lines"][0]["text"] == "midnight static in the hallway"
    assert (tmp_path / "projects" / project_id / "derived" / "lyrics" / "lyrics-v1.json").is_file()
