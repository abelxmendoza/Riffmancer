from __future__ import annotations

import io
import math
import wave
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _make_bassline_wav(sample_rate: int = 22050) -> bytes:
    """Synthesize a clean 2-note bass line: E1 (41.20 Hz) for 1.0s, then A1 (55.00 Hz) for 1.0s."""
    seg = int(1.0 * sample_rate)
    t = np.arange(seg, dtype=np.float64) / sample_rate
    e1 = 0.45 * np.sin(2.0 * math.pi * 41.2034 * t) + 0.15 * np.sin(2.0 * math.pi * 82.4069 * t)
    gap = np.zeros(int(0.15 * sample_rate), dtype=np.float64)
    a1 = 0.45 * np.sin(2.0 * math.pi * 55.0 * t) + 0.15 * np.sin(2.0 * math.pi * 110.0 * t)
    signal = np.concatenate([e1, gap, a1])
    pcm = (np.clip(signal, -1.0, 1.0) * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(pcm.tobytes())
    return buf.getvalue()


def test_bass_transcription_fret_mapping_edit_and_midi_export(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    client = TestClient(app)

    upload = client.post("/api/projects", files={"file": ("bass_riff.wav", _make_bassline_wav(), "audio/wav")})
    assert upload.status_code == 201
    project_id = upload.json()["id"]

    assert client.get(f"/api/projects/{project_id}/charts/bass").status_code == 404

    transcribed = client.post(f"/api/projects/{project_id}/charts/bass?tuning_id=bass-standard")
    assert transcribed.status_code == 200
    chart = transcribed.json()

    assert chart["schema_version"] == 1
    assert chart["target"] == "bass"
    assert chart["tuning_id"] == "bass-standard"
    assert chart["edited"] is False
    assert len(chart["notes"]) >= 2

    midis = [n["pitch_midi"] for n in chart["notes"]]
    # E1 = MIDI 28 (open E string, index 3 fret 0), A1 = MIDI 33 (open A string, index 2 fret 0)
    assert 28 in midis
    assert 33 in midis
    e1_note = next(n for n in chart["notes"] if n["pitch_midi"] == 28)
    assert e1_note["string_index"] == 3
    assert e1_note["fret"] == 0

    # Edit first note up to G1 (MIDI 31 -> E string fret 3) and persist
    edited_notes = [
        {**chart["notes"][0], "pitch_midi": 31, "string_index": 3, "fret": 3, "edited": True},
        *chart["notes"][1:],
    ]
    saved = client.put(
        f"/api/projects/{project_id}/charts/bass",
        json={"tuning_id": "bass-standard", "notes": edited_notes},
    )
    assert saved.status_code == 200
    assert saved.json()["edited"] is True
    assert saved.json()["notes"][0]["pitch_midi"] == 31
    assert saved.json()["notes"][0]["fret"] == 3
    assert (tmp_path / "projects" / project_id / "derived" / "transcription" / "bass.json").is_file()

    # Export valid Standard MIDI File (.mid) starting with MThd and containing MTrk
    midi_resp = client.get(f"/api/projects/{project_id}/charts/bass/midi?bpm=128")
    assert midi_resp.status_code == 200
    assert midi_resp.headers["content-type"].startswith("audio/midi")
    assert midi_resp.content[:4] == b"MThd"
    assert b"MTrk" in midi_resp.content
