from __future__ import annotations

import io
import math
import time
import wave
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.schemas.analysis import KeyChordResult, SectionResult, TempoResult
from app.services.analysis import LocalSpectralAnalysisProvider


def _wait_for_analysis(client: TestClient, project_id: str, timeout: float = 5.0) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        response = client.get(f"/api/projects/{project_id}/analysis")
        if response.status_code == 200:
            payload = response.json()
            if payload["status"] not in ("queued", "running"):
                return payload
        time.sleep(0.02)
    raise AssertionError("analysis did not finish")


def _make_wav_bytes(samples: np.ndarray, sample_rate: int = 22050) -> bytes:
    clipped = np.clip(samples, -1.0, 1.0)
    pcm = (clipped * 32767.0).astype(np.int16)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(pcm.tobytes())
    return buffer.getvalue()


def _make_click_and_chord_wav(bpm: float = 120.0, duration_seconds: float = 8.0, sample_rate: int = 22050) -> bytes:
    t = np.arange(int(duration_seconds * sample_rate), dtype=np.float64) / sample_rate
    # A minor triad (A3=220, C4=261.63, E4=329.63)
    signal = 0.2 * np.sin(2.0 * math.pi * 220.0 * t)
    signal += 0.18 * np.sin(2.0 * math.pi * 261.63 * t)
    signal += 0.18 * np.sin(2.0 * math.pi * 329.63 * t)

    # Periodic percussive clicks at exact BPM
    period = 60.0 / bpm
    click_len = int(0.03 * sample_rate)
    click_t = np.arange(click_len) / sample_rate
    click = 0.55 * np.exp(-click_t * 90.0) * np.sin(2.0 * math.pi * 1200.0 * click_t)
    beat_time = 0.0
    while beat_time < duration_seconds:
        idx = int(beat_time * sample_rate)
        end = min(signal.size, idx + click_len)
        signal[idx:end] += click[: end - idx]
        beat_time += period

    return _make_wav_bytes(signal, sample_rate)


def test_local_dsp_detects_tempo_and_harmony_and_persists(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    client = TestClient(app)

    wav_bytes = _make_click_and_chord_wav(bpm=120.0, duration_seconds=8.0)
    upload = client.post("/api/projects", files={"file": ("rehearsal_am.wav", wav_bytes, "audio/wav")})
    assert upload.status_code == 201
    project_id = upload.json()["id"]

    before = client.get(f"/api/projects/{project_id}/analysis")
    assert before.status_code == 404

    source = tmp_path / "projects" / project_id / "source" / upload.json()["stored_filename"]
    source_before = source.read_bytes()
    run = client.post(f"/api/projects/{project_id}/analysis")
    assert run.status_code == 202
    assert run.json()["status"] in ("queued", "running")
    assert client.post(f"/api/projects/{project_id}/analysis").status_code == 409
    job = _wait_for_analysis(client, project_id)
    assert job["status"] == "completed"
    payload = job["result"]

    assert payload["schema_version"] == 1
    assert payload["project_id"] == project_id
    assert payload["tempo"]["status"] == "completed"
    assert payload["tempo"]["bpm"] is not None
    assert abs(payload["tempo"]["bpm"] - 120.0) <= 2.5
    assert payload["tempo"]["confidence"] > 0.25

    assert payload["harmony"]["status"] == "completed"
    assert payload["harmony"]["root"] == "A"
    assert payload["harmony"]["mode"] == "minor"
    assert len(payload["harmony"]["chords"]) >= 1
    assert any(event["label"] == "Am" for event in payload["harmony"]["chords"])

    assert payload["sections"]["status"] == "completed"
    assert len(payload["sections"]["sections"]) >= 1

    # Persisted manifest can be read back via GET without mutating source audio
    after = client.get(f"/api/projects/{project_id}/analysis")
    assert after.status_code == 200
    assert after.json()["result"]["tempo"]["bpm"] == payload["tempo"]["bpm"]
    assert (tmp_path / "projects" / project_id / "derived" / "analysis" / "analysis-v1.json").is_file()
    assert source.read_bytes() == source_before


class _PartialFailureProvider(LocalSpectralAnalysisProvider):
    def analyze_tempo(self, samples: np.ndarray, sample_rate: int) -> TempoResult:
        raise RuntimeError("tempo detector unavailable")


def test_independent_analysis_jobs_preserve_partial_results(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path), analysis_provider=_PartialFailureProvider())
    client = TestClient(app)

    wav_bytes = _make_click_and_chord_wav(bpm=120.0, duration_seconds=6.0)
    upload = client.post("/api/projects", files={"file": ("partial.wav", wav_bytes, "audio/wav")})
    assert upload.status_code == 201
    project_id = upload.json()["id"]

    response = client.post(f"/api/projects/{project_id}/analysis")
    assert response.status_code == 202
    payload = _wait_for_analysis(client, project_id)["result"]

    # Tempo failed independently, while harmony and sections still succeeded
    assert payload["tempo"]["status"] == "failed"
    assert "tempo detector unavailable" in payload["tempo"]["error_message"]
    assert payload["harmony"]["status"] == "completed"
    assert payload["harmony"]["key"] == "A minor"
    assert payload["sections"]["status"] == "completed"
