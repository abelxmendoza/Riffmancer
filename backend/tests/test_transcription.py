from __future__ import annotations

import io
import shutil
import threading
import time
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.schemas import NoteEvent
from app.services.transcription import (
    BasicPitchProvider,
    StageReporter,
    TranscriptionDependencyError,
    TranscriptionError,
    parse_note_events_csv,
)


def wav_bytes(duration_seconds: float = 0.1, sample_rate: int = 8_000) -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(sample_rate)
        audio.writeframes(b"\x00\x00" * int(duration_seconds * sample_rate))
    return output.getvalue()


class FakeSeparator:
    name = "fake-separator"

    def separate(self, source: Path, output_dir: Path, report_stage: StageReporter) -> dict:
        output_dir.mkdir(parents=True, exist_ok=True)
        outputs = {}
        for stem_name in ("vocals", "drums", "bass", "other"):
            destination = output_dir / f"{stem_name}.wav"
            shutil.copyfile(source, destination)
            outputs[stem_name] = destination
        return outputs


class FakeTranscriber:
    name = "fake-transcriber"

    def __init__(self, failure: str | None = None) -> None:
        self.failure = failure

    def transcribe(self, source: Path, output_dir: Path, report_stage: StageReporter) -> tuple[Path, list[NoteEvent]]:
        report_stage("Fake provider is transcribing")
        if self.failure:
            raise TranscriptionError(self.failure)
        output_dir.mkdir(parents=True, exist_ok=True)
        midi = output_dir / "bass_basic_pitch.mid"
        midi.write_bytes(b"MThd\x00\x00\x00\x06\x00\x00\x00\x01\x01\xe0")
        notes = [
            NoteEvent(start_seconds=0.0, end_seconds=0.45, pitch_midi=33, amplitude=0.9),
            NoteEvent(start_seconds=0.5, end_seconds=0.95, pitch_midi=36, amplitude=0.7),
        ]
        return midi, notes


def separated_project(api: TestClient) -> dict:
    project = api.post("/api/projects", files={"file": ("song.wav", wav_bytes(), "audio/wav")}).json()
    assert api.post(f"/api/projects/{project['id']}/separation").status_code == 202
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        job = api.get(f"/api/projects/{project['id']}/separation").json()
        if job["status"] == "completed":
            return project
        time.sleep(0.02)
    raise AssertionError("Separation did not complete")


def wait_transcription(api: TestClient, project_id: str, stem: str, status: str, timeout: float = 5) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        response = api.get(f"/api/projects/{project_id}/transcription/{stem}")
        if response.status_code == 200 and response.json()["status"] == status:
            return response.json()
        time.sleep(0.02)
    raise AssertionError(f"Transcription did not reach {status}")


def test_transcription_flow_downloads_midi_with_notes(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path), FakeSeparator(), FakeTranscriber())
    with TestClient(app) as api:
        project = separated_project(api)
        started = api.post(f"/api/projects/{project['id']}/transcription/bass")
        assert started.status_code == 202
        assert started.json()["stem"] == "bass"
        completed = wait_transcription(api, project["id"], "bass", "completed")
        assert completed["note_count"] == 2
        assert completed["notes"][0]["pitch_midi"] == 33
        assert completed["notes"][0]["amplitude"] == 0.9
        assert "estimate" in completed["stage"]
        midi = api.get(f"/api/projects/{project['id']}/transcription/bass/midi")
        assert midi.status_code == 200
        assert midi.content.startswith(b"MThd")
        assert "bass.mid" in midi.headers["content-disposition"]


def test_transcription_requires_separated_stems(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path), FakeSeparator(), FakeTranscriber())
    with TestClient(app) as api:
        project = api.post("/api/projects", files={"file": ("song.wav", wav_bytes(), "audio/wav")}).json()
        response = api.post(f"/api/projects/{project['id']}/transcription/bass")
        assert response.status_code == 409
        assert "Stem Lab" in response.json()["detail"]


def test_drums_are_not_transcribed_and_unknown_stem_404s(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path), FakeSeparator(), FakeTranscriber())
    with TestClient(app) as api:
        project = separated_project(api)
        assert api.post(f"/api/projects/{project['id']}/transcription/drums").status_code == 422
        assert api.post(f"/api/projects/{project['id']}/transcription/nope").status_code == 404
        assert api.get(f"/api/projects/{project['id']}/transcription/vocals").status_code == 404


def test_provider_failure_is_persisted(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path), FakeSeparator(), FakeTranscriber(failure="Model exploded."))
    with TestClient(app) as api:
        project = separated_project(api)
        assert api.post(f"/api/projects/{project['id']}/transcription/vocals").status_code == 202
        failed = wait_transcription(api, project["id"], "vocals", "failed")
        assert failed["error_code"] == "transcription_failed"
        assert failed["error_message"] == "Model exploded."


def test_basic_pitch_provider_reports_missing_optional_dependency(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    provider = BasicPitchProvider()
    monkeypatch.setattr(provider, "available", lambda: False)
    with pytest.raises(TranscriptionDependencyError, match="optional transcription dependencies"):
        provider.transcribe(tmp_path / "bass.wav", tmp_path / "out", lambda _: None)


def test_parse_note_events_csv(tmp_path: Path) -> None:
    csv_path = tmp_path / "bass_basic_pitch.csv"
    csv_path.write_text(
        "start_time_s,end_time_s,pitch_midi,amplitude,pitch_bends\n"
        "0.5,0.95,36,0.7,[]\n"
        "0.0,0.45,33,0.9,[]\n"
        "bad,row,here,x,[]\n"
        "1.0,0.5,40,0.5,[]\n",
        encoding="utf-8",
    )
    notes = parse_note_events_csv(csv_path)
    assert [note.pitch_midi for note in notes] == [33, 36]
    assert notes[0].amplitude == 0.9
