"""Stem-to-MIDI transcription behind a service interface.

The provider is Basic Pitch (Spotify, Apache-2.0), an optional dependency
(`pip install -e '.[transcription]'`) run as a subprocess like Demucs, so the
backend runs fine without it and the model never leaks into API/UI code.
Results are editable by design: a .mid file plus note events with source-audio
timing and per-note amplitude (confidence-like), never presented as certain.
"""

from __future__ import annotations

import csv
import json
import os
import queue
import shutil
import subprocess
import sys
import tempfile
import threading
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol, cast

from app.schemas import NoteEvent, StemName, TranscriptionJob
from app.services.project_repository import ProjectRepository
from app.services.separation import STEM_NAMES, SeparationManager

TRANSCRIBABLE_STEMS: tuple[StemName, ...] = ("bass", "vocals", "other")


class TranscriptionError(RuntimeError):
    code = "transcription_failed"


class TranscriptionDependencyError(TranscriptionError):
    code = "basic_pitch_unavailable"


class ActiveTranscriptionError(TranscriptionError):
    code = "transcription_already_active"


class TranscriptionQueueFullError(TranscriptionError):
    code = "transcription_queue_full"


class TranscriptionJobNotFoundError(LookupError):
    pass


class StemNotReadyError(TranscriptionError):
    code = "stem_not_ready"


StageReporter = Callable[[str], None]


class TranscriptionProvider(Protocol):
    name: str

    def transcribe(self, source: Path, output_dir: Path, report_stage: StageReporter) -> tuple[Path, list[NoteEvent]]: ...


def parse_note_events_csv(path: Path) -> list[NoteEvent]:
    """Basic Pitch note-events CSV: start_time_s, end_time_s, pitch_midi, amplitude, pitch_bends."""
    notes: list[NoteEvent] = []
    with path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            try:
                start = float(row["start_time_s"])
                end = float(row["end_time_s"])
                pitch = int(float(row["pitch_midi"]))
                amplitude = float(row.get("amplitude") or 0)
            except (KeyError, TypeError, ValueError):
                continue
            if end < start or not 0 <= pitch <= 127:
                continue
            notes.append(NoteEvent(
                start_seconds=start,
                end_seconds=end,
                pitch_midi=pitch,
                amplitude=min(1.0, max(0.0, amplitude)),
            ))
    notes.sort(key=lambda note: (note.start_seconds, note.pitch_midi))
    return notes


class BasicPitchProvider:
    name = "basic-pitch"

    def available(self) -> bool:
        try:
            result = subprocess.run(
                [sys.executable, "-c", "import basic_pitch"], capture_output=True, text=True, timeout=30, check=False
            )
        except (OSError, subprocess.TimeoutExpired):
            return False
        return result.returncode == 0

    def transcribe(self, source: Path, output_dir: Path, report_stage: StageReporter) -> tuple[Path, list[NoteEvent]]:
        if not self.available():
            raise TranscriptionDependencyError(
                "Basic Pitch is not installed in the backend environment. "
                "Install the optional transcription dependencies first: pip install -e '.[transcription]'"
            )
        output_dir.mkdir(parents=True, exist_ok=True)
        report_stage("Transcribing stem to MIDI with Basic Pitch")
        command = [
            sys.executable, "-m", "basic_pitch",
            "--save-midi", "--save-note-events",
            str(output_dir), str(source),
        ]
        try:
            result = subprocess.run(command, capture_output=True, text=True, timeout=60 * 30, check=False)
        except subprocess.TimeoutExpired as exc:
            raise TranscriptionError("Basic Pitch exceeded the 30-minute processing limit.") from exc
        except OSError as exc:
            raise TranscriptionDependencyError(f"Basic Pitch could not start: {exc}") from exc
        if result.returncode != 0:
            details = (result.stderr or result.stdout or "Basic Pitch exited without details.").strip()[-2000:]
            raise TranscriptionError(f"Basic Pitch failed: {details}")
        report_stage("Reading transcribed notes")
        midi_files = sorted(output_dir.glob("*.mid"))
        if len(midi_files) != 1:
            raise TranscriptionError("Basic Pitch did not produce exactly one MIDI file.")
        csv_files = sorted(output_dir.glob("*.csv"))
        notes = parse_note_events_csv(csv_files[0]) if csv_files else []
        return midi_files[0], notes


class TranscriptionManager:
    """One queued worker, persisted job state per project+stem, mirroring SeparationManager."""

    def __init__(
        self,
        projects: ProjectRepository,
        separation: SeparationManager,
        provider: TranscriptionProvider,
        queue_size: int = 8,
    ) -> None:
        self.projects = projects
        self.separation = separation
        self.provider = provider
        self._queue: queue.Queue[tuple[str, StemName, str] | None] = queue.Queue(maxsize=queue_size)
        self._lock = threading.RLock()
        self._closed = False
        self._recover_unfinished_jobs()
        self._worker = threading.Thread(target=self._work, name="riffmancer-transcription", daemon=True)
        self._worker.start()

    def start(self, project_id: str, stem: str) -> TranscriptionJob:
        project = self.projects.get(project_id)
        typed_stem = self._typed_stem(stem)
        # Raises SeparationJobNotFoundError when stems are not ready; the API maps it.
        self.separation.stem_path(project.id, typed_stem)
        with self._lock:
            current = self._read_job(project.id, typed_stem, required=False)
            if current and current.status in ("queued", "running"):
                raise ActiveTranscriptionError(f"A transcription job is already queued or running for the {typed_stem} stem.")
            job = TranscriptionJob(
                id=str(uuid.uuid4()), project_id=project.id, stem=typed_stem, provider=self.provider.name,
                status="queued", stage="Waiting for the transcription worker", created_at=datetime.now(UTC),
            )
            self._write_job(job)
            try:
                self._queue.put_nowait((project.id, typed_stem, job.id))
            except queue.Full as exc:
                job.status = "failed"
                job.stage = "Queue is full"
                job.error_code = TranscriptionQueueFullError.code
                job.error_message = "The local transcription queue is full. Try again after another job finishes."
                job.finished_at = datetime.now(UTC)
                self._write_job(job)
                raise TranscriptionQueueFullError(job.error_message) from exc
            return job

    def get(self, project_id: str, stem: str) -> TranscriptionJob:
        self.projects.get(project_id)
        return cast(TranscriptionJob, self._read_job(project_id, self._typed_stem(stem), required=True))

    def midi_path(self, project_id: str, stem: str) -> tuple[TranscriptionJob, Path]:
        job = self.get(project_id, stem)
        if job.status != "completed":
            raise TranscriptionJobNotFoundError(stem)
        output_dir = self.projects.project_dir(project_id) / "derived" / "transcription" / job.id
        path = (output_dir / f"{job.stem}.mid").resolve()
        if path.parent != output_dir.resolve() or not path.is_file():
            raise TranscriptionJobNotFoundError(stem)
        return job, path

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            self._queue.put_nowait(None)
        except queue.Full:
            return
        self._worker.join(timeout=2)

    def _typed_stem(self, stem: str) -> StemName:
        if stem not in STEM_NAMES:
            raise TranscriptionJobNotFoundError(stem)
        if stem not in TRANSCRIBABLE_STEMS:
            raise StemNotReadyError(f"The {stem} stem is not transcribed; bass, vocals, and other are.")
        return cast(StemName, stem)

    def _work(self) -> None:
        while True:
            item = self._queue.get()
            try:
                if item is None:
                    return
                self._run(*item)
            finally:
                self._queue.task_done()

    def _run(self, project_id: str, stem: StemName, job_id: str) -> None:
        with self._lock:
            job = cast(TranscriptionJob, self._read_job(project_id, stem, required=True))
            if job.id != job_id or job.status != "queued":
                return
            job.status = "running"
            job.stage = "Preparing stem audio"
            job.started_at = datetime.now(UTC)
            self._write_job(job)
        project_dir = self.projects.project_dir(project_id)
        staging_parent = project_dir / "derived"
        try:
            _, source = self.separation.stem_path(project_id, stem)
            with tempfile.TemporaryDirectory(prefix=".transcription-", dir=staging_parent) as temporary_name:
                temporary = Path(temporary_name)

                def report_stage(stage: str) -> None:
                    with self._lock:
                        current = cast(TranscriptionJob, self._read_job(project_id, stem, required=True))
                        if current.id == job_id and current.status == "running":
                            current.stage = stage
                            current.progress = None
                            self._write_job(current)

                midi_source, notes = self.provider.transcribe(source, temporary / "provider", report_stage)
                report_stage("Publishing MIDI and note events")
                published = staging_parent / "transcription" / job_id
                published.mkdir(parents=True, exist_ok=False)
                try:
                    resolved = midi_source.resolve()
                    if temporary.resolve() not in resolved.parents or not resolved.is_file():
                        raise TranscriptionError("The provider returned an unsafe MIDI output path.")
                    shutil.copyfile(resolved, published / f"{stem}.mid")
                    (published / "notes.json").write_text(
                        json.dumps([note.model_dump(mode="json") for note in notes], indent=2), encoding="utf-8"
                    )
                except Exception:
                    shutil.rmtree(published, ignore_errors=True)
                    raise
                with self._lock:
                    completed = cast(TranscriptionJob, self._read_job(project_id, stem, required=True))
                    completed.status = "completed"
                    completed.stage = f"{len(notes)} notes transcribed — an editable estimate, not ground truth"
                    completed.finished_at = datetime.now(UTC)
                    completed.note_count = len(notes)
                    completed.notes = notes
                    self._write_job(completed)
        except Exception as exc:
            with self._lock:
                failed = cast(TranscriptionJob, self._read_job(project_id, stem, required=True))
                failed.status = "failed"
                failed.stage = "Transcription failed"
                failed.finished_at = datetime.now(UTC)
                failed.error_code = exc.code if isinstance(exc, TranscriptionError) else "processing_failed"
                failed.error_message = str(exc) if isinstance(exc, TranscriptionError) else f"Transcription failed: {exc}"
                self._write_job(failed)

    def _job_path(self, project_id: str, stem: StemName) -> Path:
        return self.projects.project_dir(project_id) / "transcription" / stem / "job.json"

    def _read_job(self, project_id: str, stem: StemName, required: bool) -> TranscriptionJob | None:
        path = self._job_path(project_id, stem)
        if not path.is_file():
            if required:
                raise TranscriptionJobNotFoundError(stem)
            return None
        try:
            return TranscriptionJob.model_validate_json(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            if required:
                raise TranscriptionJobNotFoundError(stem) from exc
            return None

    def _write_job(self, job: TranscriptionJob) -> None:
        path = self._job_path(job.project_id, job.stem)
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".json.tmp")
        temporary.write_text(json.dumps(job.model_dump(mode="json"), indent=2), encoding="utf-8")
        os.replace(temporary, path)

    def _recover_unfinished_jobs(self) -> None:
        for project in self.projects.list():
            for stem in TRANSCRIBABLE_STEMS:
                job = self._read_job(project.id, stem, required=False)
                if job and job.status in ("queued", "running"):
                    job.status = "interrupted"
                    job.stage = "Interrupted when Riffmancer stopped"
                    job.error_code = "process_interrupted"
                    job.error_message = "The app stopped before transcription finished. Start the job again."
                    job.finished_at = datetime.now(UTC)
                    self._write_job(job)
