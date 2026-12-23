"""Bass and guitar tab from a project: transcribe to notes, map them to frets, keep edits.

Separate from services/transcription.py (the queued stem-to-MIDI job). This one returns
quickly and, without Basic Pitch, falls back to a built-in one-note-at-a-time transcriber.
"""
from __future__ import annotations

import importlib.util
import json
import math
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

import numpy as np

from app.schemas.charts import ChartSourceAudio, ChartTarget, ProjectChart, TranscribedNote, UpdateChartRequest
from app.services.analysis import load_mono_audio
from app.services.project_repository import ProjectRepository
from app.services.separation import SeparationManager
from app.services.tablature import default_tuning_for, map_notes_to_fretboard

TARGET_FREQ_RANGE: dict[ChartTarget, tuple[float, float]] = {
    "bass": (30.0, 330.0),
    "guitar": (75.0, 1100.0),
}


def basic_pitch_available() -> bool:
    return importlib.util.find_spec("basic_pitch") is not None


class ChartProvider(Protocol):
    name: str
    model_version: str

    def transcribe(self, audio_path: Path, target: ChartTarget) -> list[TranscribedNote]: ...


class BasicPitchChartProvider:
    """
    Replaceable Spotify Basic Pitch provider (Apache-2.0) when the optional `basic_pitch`
    package is installed locally. Falls back cleanly to LocalSpectralNoteProvider when absent,
    always reporting the exact provider and basic_pitch_available flag honestly.
    """

    name = "basic-pitch"
    model_version = "icasp-2022"

    def transcribe(self, audio_path: Path, target: ChartTarget) -> list[TranscribedNote]:
        from basic_pitch.inference import predict

        min_hz, max_hz = TARGET_FREQ_RANGE[target]
        _, _, note_events = predict(
            str(audio_path),
            minimum_frequency=min_hz,
            maximum_frequency=max_hz,
        )
        notes: list[TranscribedNote] = []
        for idx, event in enumerate(sorted(note_events, key=lambda item: float(item[0])), start=1):
            start_s = round(max(0.0, float(event[0])), 3)
            end_s = round(max(start_s + 0.05, float(event[1])), 3)
            pitch_midi = max(21, min(108, int(round(float(event[2])))))
            amplitude = float(event[3]) if len(event) > 3 else 0.7
            notes.append(
                TranscribedNote(
                    id=f"n-{idx}",
                    start_seconds=start_s,
                    end_seconds=end_s,
                    pitch_midi=pitch_midi,
                    confidence=round(max(0.1, min(1.0, amplitude)), 3),
                    edited=False,
                )
            )
        return notes


class LocalSpectralNoteProvider:
    """
    Zero-extra-dependency NumPy YIN/autocorrelation pitch-event transcriber (BSD-3-Clause).
    Provides real local monophonic bass/lead note extraction when optional `basic_pitch` is not installed.
    """

    name = "riffmancer-spectral-monophonic"
    model_version = "1.0.0"

    def transcribe(self, audio_path: Path, target: ChartTarget) -> list[TranscribedNote]:
        samples, sample_rate = load_mono_audio(audio_path, target_rate=22050)
        if samples.size < 2048 or sample_rate <= 0:
            return []

        min_hz, max_hz = TARGET_FREQ_RANGE[target]
        win_size = 4096 if target == "bass" else 2048
        hop_size = 1024 if target == "bass" else 512
        min_lag = max(2, int(math.floor(sample_rate / max_hz)))
        max_lag = min(win_size // 2 - 1, int(math.ceil(sample_rate / min_hz)))
        if max_lag <= min_lag + 2 or samples.size < win_size:
            return []

        raw_frames: list[tuple[float, int | None, float]] = []
        hop_seconds = hop_size / sample_rate

        for start in range(0, samples.size - win_size + 1, hop_size):
            frame = samples[start : start + win_size].astype(np.float64)
            frame = frame - np.mean(frame)
            rms = float(np.sqrt(np.mean(frame * frame)))
            t = start / sample_rate
            if rms < 0.015:
                raw_frames.append((t, None, 0.0))
                continue

            # Normalized autocorrelation over target lag window (fast FFT-based correlation)
            n_fft = 1 << (win_size * 2 - 1).bit_length()
            spec = np.fft.rfft(frame, n=n_fft)
            acf = np.fft.irfft(spec * np.conj(spec), n=n_fft)[: max_lag + 2]
            energy = float(acf[0])
            if energy <= 1e-12:
                raw_frames.append((t, None, 0.0))
                continue

            windowed = acf[min_lag : max_lag + 1] / energy
            # Pick the first strong local peak above 0.45 (or highest peak) to avoid octave doubling
            best_rel = int(np.argmax(windowed))
            peak_val = float(windowed[best_rel])
            if peak_val < 0.38:
                raw_frames.append((t, None, 0.0))
                continue

            lag = float(min_lag + best_rel)
            if 0 < best_rel < windowed.size - 1:
                y0, y1, y2 = float(windowed[best_rel - 1]), float(windowed[best_rel]), float(windowed[best_rel + 1])
                denom = y0 - 2.0 * y1 + y2
                if abs(denom) > 1e-9:
                    lag += 0.5 * (y0 - y2) / denom

            freq = sample_rate / lag
            if not (min_hz <= freq <= max_hz):
                raw_frames.append((t, None, 0.0))
                continue
            midi = int(round(69.0 + 12.0 * math.log2(freq / 440.0)))
            conf = round(float(np.clip(peak_val, 0.1, 0.95)), 3)
            raw_frames.append((t, max(21, min(108, midi)), conf))

        # Merge contiguous frames of the same MIDI pitch into clean note events
        notes: list[TranscribedNote] = []
        active_midi: int | None = None
        active_start = 0.0
        active_confs: list[float] = []

        def flush(end_t: float) -> None:
            nonlocal active_midi, active_confs
            if active_midi is None:
                return
            dur = end_t - active_start
            if dur >= 0.09:
                notes.append(
                    TranscribedNote(
                        id=f"n-{len(notes) + 1}",
                        start_seconds=round(active_start, 3),
                        end_seconds=round(end_t, 3),
                        pitch_midi=active_midi,
                        confidence=round(sum(active_confs) / len(active_confs), 3),
                        edited=False,
                    )
                )
            active_midi = None
            active_confs = []

        for t, midi, conf in raw_frames:
            if midi is None:
                flush(t)
                continue
            if active_midi is None:
                active_midi = midi
                active_start = t
                active_confs = [conf]
            elif midi == active_midi:
                active_confs.append(conf)
            else:
                flush(t)
                active_midi = midi
                active_start = t
                active_confs = [conf]

        if raw_frames:
            flush(raw_frames[-1][0] + hop_seconds)

        return notes[:512]


class ChartService:
    """Coordinates replaceable transcription providers, fretboard mapping, and persistent edits."""

    def __init__(
        self,
        repository: ProjectRepository,
        separation: SeparationManager | None = None,
        provider: ChartProvider | None = None,
    ) -> None:
        self.repository = repository
        self.separation = separation
        self._explicit_provider = provider

    def _active_provider(self) -> ChartProvider:
        if self._explicit_provider is not None:
            return self._explicit_provider
        if basic_pitch_available():
            return BasicPitchChartProvider()
        return LocalSpectralNoteProvider()

    def get(self, project_id: str, target: ChartTarget = "bass") -> ProjectChart | None:
        path = self._chart_path(project_id, target)
        if not path.is_file():
            return None
        try:
            return ProjectChart.model_validate_json(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    def transcribe(
        self,
        project_id: str,
        target: ChartTarget = "bass",
        tuning_id: str | None = None,
    ) -> ProjectChart:
        project = self.repository.get(project_id)
        chosen_tuning = tuning_id or default_tuning_for(target)
        audio_path, source_audio = self._resolve_audio_source(project.id, target)
        provider = self._active_provider()

        raw_notes = provider.transcribe(audio_path, target)
        mapped = map_notes_to_fretboard(raw_notes, chosen_tuning)

        chart = ProjectChart(
            project_id=project.id,
            target=target,
            tuning_id=chosen_tuning,
            transcribed_at=datetime.now(UTC),
            source_audio=source_audio,
            provider=provider.name,
            model_version=provider.model_version,
            basic_pitch_available=basic_pitch_available(),
            edited=False,
            notes=mapped,
        )
        self._write(project.id, target, chart)
        return chart

    def update(self, project_id: str, target: ChartTarget, payload: UpdateChartRequest) -> ProjectChart:
        project = self.repository.get(project_id)
        existing = self.get(project.id, target)
        chosen_tuning = payload.tuning_id or (existing.tuning_id if existing else default_tuning_for(target))
        sorted_notes = sorted(payload.notes, key=lambda n: (n.start_seconds, n.pitch_midi))
        mapped = map_notes_to_fretboard(sorted_notes, chosen_tuning)

        updated = ProjectChart(
            project_id=project.id,
            target=target,
            tuning_id=chosen_tuning,
            transcribed_at=existing.transcribed_at if existing else datetime.now(UTC),
            source_audio=existing.source_audio if existing else "original_mix",
            provider=existing.provider if existing else "manual",
            model_version=existing.model_version if existing else "1.0.0",
            basic_pitch_available=basic_pitch_available(),
            edited=True,
            notes=mapped,
        )
        self._write(project.id, target, updated)
        return updated

    def _resolve_audio_source(self, project_id: str, target: ChartTarget) -> tuple[Path, ChartSourceAudio]:
        if self.separation is not None:
            stem_name = "bass" if target == "bass" else "other"
            try:
                stem_path = self.separation.stem_path(project_id, stem_name)
                if stem_path.is_file():
                    source_label: ChartSourceAudio = "bass_stem" if target == "bass" else "other_stem"
                    return stem_path, source_label
            except Exception:
                pass
        project = self.repository.get(project_id)
        return self.repository.audio_path(project), "original_mix"

    def _chart_path(self, project_id: str, target: ChartTarget) -> Path:
        return self.repository.project_dir(project_id) / "derived" / "charts" / f"{target}.json"

    def _write(self, project_id: str, target: ChartTarget, chart: ProjectChart) -> None:
        path = self._chart_path(project_id, target)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(chart.model_dump(mode="json"), indent=2), encoding="utf-8")
