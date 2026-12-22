from __future__ import annotations

import io
import json
import wave
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.schemas.workspace import PracticeState, WorkspaceUpdate
from app.services.workspace import WorkspaceService


def _wav_bytes(duration_seconds: float = 0.5, sample_rate: int = 8000) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(b"\x00\x00" * int(duration_seconds * sample_rate))
    return buffer.getvalue()


def _create_project(client: TestClient, filename: str = "practice.wav") -> dict[str, object]:
    response = client.post(
        "/api/projects",
        files={"file": (filename, _wav_bytes(), "audio/wav")},
    )
    assert response.status_code == 201
    return response.json()


def _practice_payload() -> dict[str, object]:
    return {
        "loop": {"enabled": True, "start_seconds": 1.0, "end_seconds": 4.0},
        "markers": [{"id": "verse", "label": "Verse", "time_seconds": 1.0}],
        "playback_rate": 1.25,
        "pitch_semitones": -2,
        "metronome_enabled": True,
        "metronome_bpm": 126,
    }


def test_workspace_defaults_for_existing_project(tmp_path: Path) -> None:
    client = TestClient(create_app(Settings(data_dir=tmp_path)))
    project = _create_project(client)

    response = client.get(f"/api/projects/{project['id']}/workspace")

    assert response.status_code == 200
    assert response.json() == {
        "schema_version": 1,
        "revision": 0,
        "project_id": project["id"],
        "updated_at": None,
        "practice": {
            "loop": None,
            "markers": [],
            "playback_rate": 1.0,
            "pitch_semitones": 0,
            "metronome_enabled": False,
            "metronome_bpm": 120,
        },
    }


def test_workspace_update_increments_revision_and_survives_restart(tmp_path: Path) -> None:
    settings = Settings(data_dir=tmp_path)
    client = TestClient(create_app(settings))
    project = _create_project(client)
    project_id = str(project["id"])

    response = client.put(
        f"/api/projects/{project_id}/workspace",
        json={"expected_revision": 0, "practice": _practice_payload()},
    )

    assert response.status_code == 200
    assert response.json()["revision"] == 1
    assert response.json()["practice"] == _practice_payload()

    restarted = TestClient(create_app(settings))
    restored = restarted.get(f"/api/projects/{project_id}/workspace")
    assert restored.status_code == 200
    assert restored.json()["revision"] == 1
    assert restored.json()["practice"] == _practice_payload()


def test_stale_workspace_update_returns_409(tmp_path: Path) -> None:
    client = TestClient(create_app(Settings(data_dir=tmp_path)))
    project_id = str(_create_project(client)["id"])
    first = client.put(
        f"/api/projects/{project_id}/workspace",
        json={"expected_revision": 0, "practice": _practice_payload()},
    )
    assert first.status_code == 200

    stale_payload = _practice_payload()
    stale_payload["metronome_bpm"] = 180
    stale = client.put(
        f"/api/projects/{project_id}/workspace",
        json={"expected_revision": 0, "practice": stale_payload},
    )

    assert stale.status_code == 409
    assert stale.json() == {"detail": "Workspace changed in another tab. Reload before saving."}
    current = client.get(f"/api/projects/{project_id}/workspace")
    assert current.json()["revision"] == 1
    assert current.json()["practice"]["metronome_bpm"] == 126


def test_workspace_migration_preserves_unknown_project_metadata(tmp_path: Path) -> None:
    client = TestClient(create_app(Settings(data_dir=tmp_path)))
    project_id = str(_create_project(client)["id"])
    metadata_path = tmp_path / "projects" / project_id / "project.json"
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    metadata["future_field"] = {"keep": True}
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    before = metadata_path.read_bytes()

    response = client.put(
        f"/api/projects/{project_id}/workspace",
        json={"expected_revision": 0, "practice": _practice_payload()},
    )

    assert response.status_code == 200
    assert metadata_path.read_bytes() == before
    assert json.loads(metadata_path.read_text(encoding="utf-8"))["future_field"] == {"keep": True}


def test_failed_workspace_write_keeps_previous_manifest(tmp_path: Path, monkeypatch) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    client = TestClient(app)
    project_id = str(_create_project(client)["id"])
    repository = app.state.projects
    service = WorkspaceService(repository)
    original = service.update(
        project_id,
        WorkspaceUpdate(expected_revision=0, practice=PracticeState.model_validate(_practice_payload())),
    )
    assert original.revision == 1

    original_replace = Path.replace

    def fail_next_publish(path: Path, target: Path) -> Path:
        if path.name == ".workspace.next":
            raise OSError("disk interrupted")
        return original_replace(path, target)

    monkeypatch.setattr(Path, "replace", fail_next_publish)
    changed = _practice_payload()
    changed["metronome_bpm"] = 90

    try:
        service.update(
            project_id,
            WorkspaceUpdate(expected_revision=1, practice=PracticeState.model_validate(changed)),
        )
    except OSError as exc:
        assert str(exc) == "disk interrupted"
    else:
        raise AssertionError("expected the simulated atomic publish failure")

    restored = service.get(project_id)
    assert restored.revision == 1
    assert restored.practice.metronome_bpm == 126
