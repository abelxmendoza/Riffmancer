from __future__ import annotations

import io
import shutil
import subprocess
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services.audio import _parse_duration_tag


def wav_bytes(duration_seconds: float = 0.1, sample_rate: int = 8_000) -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(sample_rate)
        audio.writeframes(b"\x00\x00" * int(duration_seconds * sample_rate))
    return output.getvalue()


def client(tmp_path: Path, max_upload_bytes: int = 1024 * 1024) -> TestClient:
    return TestClient(create_app(Settings(data_dir=tmp_path, max_upload_bytes=max_upload_bytes)))


def test_health_reports_ffprobe(tmp_path: Path) -> None:
    response = client(tmp_path).get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "ffprobe": True}


def test_upload_lists_and_streams_audio(tmp_path: Path) -> None:
    api = client(tmp_path)
    upload = api.post("/api/projects", files={"file": ("First Song.wav", wav_bytes(), "audio/wav")})
    assert upload.status_code == 201
    project = upload.json()
    assert project["title"] == "First Song"
    assert project["audio"]["channels"] == 1
    assert project["audio"]["sample_rate"] == 8_000

    library = api.get("/api/projects")
    assert library.status_code == 200
    assert [item["id"] for item in library.json()] == [project["id"]]

    audio = api.get(f"/api/projects/{project['id']}/audio")
    assert audio.status_code == 200
    assert audio.content.startswith(b"RIFF")

    partial = api.get(f"/api/projects/{project['id']}/audio", headers={"Range": "bytes=0-15"})
    assert partial.status_code == 206
    assert partial.headers["content-range"].startswith("bytes 0-15/")
    assert len(partial.content) == 16


def test_invalid_audio_is_rejected_without_leaving_a_project(tmp_path: Path) -> None:
    api = client(tmp_path)
    response = api.post("/api/projects", files={"file": ("fake.mp3", b"not audio", "audio/mpeg")})
    assert response.status_code == 422
    assert "not readable audio" in response.json()["detail"]
    assert api.get("/api/projects").json() == []


def test_unsupported_extension_is_rejected(tmp_path: Path) -> None:
    response = client(tmp_path).post(
        "/api/projects", files={"file": ("notes.txt", b"hello", "text/plain")}
    )
    assert response.status_code == 422
    assert "Unsupported file type" in response.json()["detail"]


def test_upload_limit_is_enforced(tmp_path: Path) -> None:
    response = client(tmp_path, max_upload_bytes=32).post(
        "/api/projects", files={"file": ("large.wav", wav_bytes(), "audio/wav")}
    )
    assert response.status_code == 413
    assert client(tmp_path).get("/api/projects").json() == []


def test_parse_duration_tag_reads_matroska_timestamps() -> None:
    assert _parse_duration_tag("00:01:23.450000000") == pytest.approx(83.45)
    assert _parse_duration_tag("00:00:00.000") is None
    assert _parse_duration_tag("N/A") is None


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")
def test_upload_accepts_a_phone_video_of_a_gig(tmp_path: Path) -> None:
    source_wav = tmp_path / "gig.wav"
    target = tmp_path / "gig.mp4"
    source_wav.write_bytes(wav_bytes(duration_seconds=0.5, sample_rate=44_100))
    conversion = subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=0.5", "-i", str(source_wav), "-shortest", "-c:v", "libx264", "-c:a", "aac", str(target)],
        capture_output=True,
        check=False,
    )
    assert conversion.returncode == 0, conversion.stderr.decode(errors="ignore")
    api = client(tmp_path / "store")
    upload = api.post("/api/projects", files={"file": ("live-at-the-garage.mp4", target.read_bytes(), "video/mp4")})
    assert upload.status_code == 201, upload.text
    project = upload.json()
    assert project["audio"]["duration_seconds"] > 0
    assert project["audio"]["codec_name"] == "aac"


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")
def test_upload_accepts_browser_recorded_webm_take(tmp_path: Path) -> None:
    source_wav = tmp_path / "take.wav"
    target_webm = tmp_path / "take.webm"
    source_wav.write_bytes(wav_bytes(duration_seconds=0.35, sample_rate=48_000))
    conversion = subprocess.run(
        ["ffmpeg", "-y", "-i", str(source_wav), "-c:a", "libopus", str(target_webm)],
        capture_output=True,
        check=False,
    )
    assert conversion.returncode == 0, conversion.stderr.decode(errors="ignore")

    api = client(tmp_path / "store")
    upload = api.post(
        "/api/projects",
        files={"file": ("post-punk-142bpm-take-1.webm", target_webm.read_bytes(), "audio/webm")},
    )
    assert upload.status_code == 201
    project = upload.json()
    assert project["title"] == "post-punk-142bpm-take-1"
    assert project["audio"]["duration_seconds"] > 0
    assert project["audio"]["channels"] == 1
    assert project["audio"]["codec_name"] == "opus"

    stream = api.get(f"/api/projects/{project['id']}/audio")
    assert stream.status_code == 200
    assert len(stream.content) == target_webm.stat().st_size
