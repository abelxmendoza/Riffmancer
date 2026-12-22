from __future__ import annotations

import json
import math
import os
import queue
import shutil
import subprocess
import threading
import uuid
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol, cast

import numpy as np

from app.schemas.analysis import (
    AnalysisJob,
    ChordEvent,
    KeyChordResult,
    ProjectAnalysis,
    SectionResult,
    SectionSegment,
    TempoResult,
)
from app.services.project_repository import ProjectRepository

ANALYSIS_SAMPLE_RATE = 22050
PROVIDER_NAME = "riffmancer-spectral-dsp"
PROVIDER_VERSION = "1.0.0"

NOTE_NAMES = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")

# Krumhansl-Schmuckler key profiles (permissive classic music-cognition weights).
MAJOR_PROFILE = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], dtype=np.float64)
MINOR_PROFILE = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17], dtype=np.float64)

MAJOR_TRIAD = np.array([1.0, 0.0, 0.0, 0.0, 0.85, 0.0, 0.0, 0.9, 0.0, 0.0, 0.0, 0.0], dtype=np.float64)
MINOR_TRIAD = np.array([1.0, 0.0, 0.0, 0.85, 0.0, 0.0, 0.0, 0.9, 0.0, 0.0, 0.0, 0.0], dtype=np.float64)


class AnalysisProvider(Protocol):
    name: str
    version: str

    def analyze_tempo(self, samples: np.ndarray, sample_rate: int) -> TempoResult: ...

    def analyze_harmony(
        self,
        samples: np.ndarray,
        sample_rate: int,
        bpm: float | None = None,
    ) -> KeyChordResult: ...

    def analyze_sections(
        self,
        samples: np.ndarray,
        sample_rate: int,
        duration_seconds: float,
    ) -> SectionResult: ...


def load_mono_audio(path: Path, target_rate: int = ANALYSIS_SAMPLE_RATE) -> tuple[np.ndarray, int]:
    """Decode local audio file to normalized mono float32 PCM without modifying the source."""
    if path.suffix.lower() == ".wav":
        try:
            with wave.open(str(path), "rb") as wav_file:
                channels = wav_file.getnchannels()
                sample_width = wav_file.getsampwidth()
                sample_rate = wav_file.getframerate()
                frames = wav_file.readframes(wav_file.getnframes())
            if sample_width == 2:
                raw = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
            elif sample_width == 4:
                raw = np.frombuffer(frames, dtype=np.int32).astype(np.float32) / 2147483648.0
            elif sample_width == 1:
                raw = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
            else:
                raw = None
            if raw is not None and raw.size > 0 and channels >= 1:
                if channels > 1:
                    raw = raw[: (raw.size // channels) * channels].reshape(-1, channels).mean(axis=1)
                if sample_rate != target_rate and sample_rate > 0:
                    target_len = max(1, int(round(raw.size * target_rate / sample_rate)))
                    x_old = np.linspace(0.0, 1.0, num=raw.size, endpoint=False)
                    x_new = np.linspace(0.0, 1.0, num=target_len, endpoint=False)
                    raw = np.interp(x_new, x_old, raw).astype(np.float32)
                    sample_rate = target_rate
                return raw, sample_rate
        except (wave.Error, OSError, ValueError):
            pass

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("FFmpeg is required to decode non-WAV audio for local analysis.")

    result = subprocess.run(
        [
            ffmpeg,
            "-v",
            "error",
            "-i",
            str(path),
            "-ac",
            "1",
            "-ar",
            str(target_rate),
            "-f",
            "f32le",
            "pipe:1",
        ],
        capture_output=True,
        timeout=60,
        check=False,
    )
    if result.returncode != 0 or not result.stdout:
        raise RuntimeError("Could not decode audio stream for local analysis.")
    samples = np.frombuffer(result.stdout, dtype=np.float32)
    return samples, target_rate


def _frame_chromagram(samples: np.ndarray, sample_rate: int, frame_size: int = 4096, hop_size: int = 2048) -> np.ndarray:
    if samples.size < frame_size:
        padded = np.pad(samples, (0, frame_size - samples.size))
        frames = padded[np.newaxis, :]
    else:
        num_frames = 1 + (samples.size - frame_size) // hop_size
        indices = np.arange(frame_size)[None, :] + (np.arange(num_frames) * hop_size)[:, None]
        frames = samples[indices]

    window = np.hanning(frame_size).astype(np.float32)
    spectrum = np.abs(np.fft.rfft(frames * window[None, :], axis=1))
    freqs = np.fft.rfftfreq(frame_size, d=1.0 / sample_rate)

    valid = (freqs >= 65.0) & (freqs <= 2093.0)
    valid_freqs = freqs[valid]
    valid_spec = spectrum[:, valid] ** 2

    midi_bins = np.round(69.0 + 12.0 * np.log2(valid_freqs / 440.0)).astype(np.int32)
    pitch_classes = midi_bins % 12

    chroma = np.zeros((frames.shape[0], 12), dtype=np.float64)
    for pc in range(12):
        mask = pitch_classes == pc
        if np.any(mask):
            chroma[:, pc] = valid_spec[:, mask].sum(axis=1)
    return chroma


def _cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    norm_a = float(np.linalg.norm(a))
    norm_b = float(np.linalg.norm(b))
    if norm_a <= 1e-12 or norm_b <= 1e-12:
        return 0.0
    return float(np.dot(a, b) / (norm_a * norm_b))


class LocalSpectralAnalysisProvider:
    """Permissively licensed NumPy DSP analyzer for local tempo, key/chords, and section boundaries."""

    name = PROVIDER_NAME
    version = PROVIDER_VERSION

    def analyze_tempo(self, samples: np.ndarray, sample_rate: int) -> TempoResult:
        frame_size = 1024
        hop_size = 512
        if samples.size < frame_size * 4:
            return TempoResult(
                status="completed",
                bpm=None,
                confidence=0.0,
                beats=[],
                provider=self.name,
                version=self.version,
                error_message="Audio clip is too short for reliable tempo estimation.",
            )

        num_frames = 1 + (samples.size - frame_size) // hop_size
        indices = np.arange(frame_size)[None, :] + (np.arange(num_frames) * hop_size)[:, None]
        window = np.hanning(frame_size).astype(np.float32)
        mag = np.abs(np.fft.rfft(samples[indices] * window[None, :], axis=1))
        flux = np.maximum(0.0, np.diff(mag, axis=0)).sum(axis=1)
        if flux.size < 8 or float(np.max(flux)) <= 1e-9:
            return TempoResult(
                status="completed",
                bpm=None,
                confidence=0.0,
                beats=[],
                provider=self.name,
                version=self.version,
                error_message="No clear rhythmic transients detected.",
            )

        envelope = flux - np.mean(flux)
        envelope = np.maximum(0.0, envelope)
        # Smooth slightly so fractional-frame beat lags (e.g. 21.5 frames at 120 BPM) retain peak energy.
        kernel = np.array([0.25, 0.5, 0.25], dtype=np.float64)
        envelope = np.convolve(envelope, kernel, mode="same")
        fps = sample_rate / hop_size

        min_lag = max(1, int(math.floor(fps * 60.0 / 200.0)))
        max_lag = min(envelope.size // 2, int(math.ceil(fps * 60.0 / 60.0)))
        if max_lag <= min_lag + 2:
            return TempoResult(
                status="completed",
                bpm=None,
                confidence=0.0,
                beats=[],
                provider=self.name,
                version=self.version,
                error_message="Audio duration is too short for tempo autocorrelation.",
            )

        acf = np.correlate(envelope, envelope, mode="full")[envelope.size - 1 :]
        zero_energy = float(acf[0]) if acf.size > 0 else 0.0
        if zero_energy <= 1e-12:
            return TempoResult(
                status="completed",
                bpm=None,
                confidence=0.0,
                beats=[],
                provider=self.name,
                version=self.version,
            )

        lags = np.arange(min_lag, max_lag + 1)
        scores = acf[lags] / zero_energy
        # Combine fundamental lag with its 2x subharmonic when in bounds to prevent half-time octave errors.
        harmonic_scores = scores.copy()
        for idx, lag in enumerate(lags):
            double_lag = int(lag * 2)
            if double_lag < acf.size:
                harmonic_scores[idx] = 0.65 * scores[idx] + 0.35 * (acf[double_lag] / zero_energy)
        bpms = 60.0 * fps / lags
        prior = np.exp(-0.5 * ((np.log2(bpms / 120.0)) / 0.55) ** 2)
        weighted = harmonic_scores * (0.55 + 0.45 * prior)

        best_idx = int(np.argmax(weighted))
        best_lag = float(lags[best_idx])
        if 0 < best_idx < len(scores) - 1:
            y0, y1, y2 = float(scores[best_idx - 1]), float(scores[best_idx]), float(scores[best_idx + 1])
            denom = y0 - 2.0 * y1 + y2
            if abs(denom) > 1e-9:
                best_lag += 0.5 * (y0 - y2) / denom

        bpm = round(float(60.0 * fps / best_lag), 1)
        raw_conf = float(np.clip(scores[best_idx] * 1.4, 0.0, 0.98))

        # Estimate phase offset for beat timestamps.
        beat_period = 60.0 / bpm
        duration = samples.size / sample_rate
        phase_steps = max(1, int(round(best_lag)))
        phase_scores = [float(envelope[p::phase_steps].sum()) for p in range(min(phase_steps, envelope.size))]
        first_beat = (int(np.argmax(phase_scores)) * hop_size) / sample_rate
        beats: list[float] = []
        t = first_beat
        while t <= duration:
            beats.append(round(t, 3))
            t += beat_period

        return TempoResult(
            status="completed",
            bpm=bpm,
            confidence=round(raw_conf, 3),
            beats=beats[:512],
            provider=self.name,
            version=self.version,
        )

    def analyze_harmony(
        self,
        samples: np.ndarray,
        sample_rate: int,
        bpm: float | None = None,
    ) -> KeyChordResult:
        chroma = _frame_chromagram(samples, sample_rate)
        global_chroma = chroma.sum(axis=0)
        if float(global_chroma.sum()) <= 1e-9:
            return KeyChordResult(
                status="completed",
                key=None,
                root=None,
                mode=None,
                confidence=0.0,
                chords=[],
                provider=self.name,
                version=self.version,
                error_message="No pitched harmonic content detected.",
            )

        best_score = -1.0
        second_score = -1.0
        best_root = 0
        best_mode: str = "major"

        for root in range(12):
            for mode, profile in (("major", MAJOR_PROFILE), ("minor", MINOR_PROFILE)):
                rotated = np.roll(profile, root)
                score = _cosine_similarity(global_chroma, rotated)
                if score > best_score:
                    second_score = best_score
                    best_score = score
                    best_root = root
                    best_mode = mode
                elif score > second_score:
                    second_score = score

        margin = max(0.0, best_score - max(0.0, second_score))
        key_conf = round(float(np.clip(best_score * 0.65 + margin * 2.5, 0.0, 0.96)), 3)
        root_name = NOTE_NAMES[best_root]
        key_label = f"{root_name} {best_mode}"

        # Windowed chord estimation aligned to ~4 beats (or 2.0s if tempo unavailable).
        hop_seconds = 2048.0 / sample_rate
        window_seconds = (240.0 / bpm) if bpm and 50.0 <= bpm <= 220.0 else 2.0
        window_seconds = float(np.clip(window_seconds, 1.0, 4.0))
        frames_per_window = max(1, int(round(window_seconds / hop_seconds)))
        duration_seconds = samples.size / sample_rate

        raw_chords: list[ChordEvent] = []
        for start_frame in range(0, chroma.shape[0], frames_per_window):
            end_frame = min(chroma.shape[0], start_frame + frames_per_window)
            seg_chroma = chroma[start_frame:end_frame].sum(axis=0)
            if float(seg_chroma.sum()) <= 1e-9:
                continue

            c_best = -1.0
            c_label = "N"
            for root in range(12):
                maj_score = _cosine_similarity(seg_chroma, np.roll(MAJOR_TRIAD, root))
                if maj_score > c_best:
                    c_best = maj_score
                    c_label = NOTE_NAMES[root]
                min_score = _cosine_similarity(seg_chroma, np.roll(MINOR_TRIAD, root))
                if min_score > c_best:
                    c_best = min_score
                    c_label = f"{NOTE_NAMES[root]}m"

            start_sec = round(start_frame * hop_seconds, 2)
            end_sec = round(min(duration_seconds, end_frame * hop_seconds), 2)
            if end_sec <= start_sec:
                continue
            conf = round(float(np.clip(c_best, 0.0, 0.95)), 3)

            if raw_chords and raw_chords[-1].label == c_label:
                prev = raw_chords[-1]
                raw_chords[-1] = ChordEvent(
                    start_seconds=prev.start_seconds,
                    end_seconds=end_sec,
                    label=prev.label,
                    confidence=round((prev.confidence + conf) / 2.0, 3),
                )
            else:
                raw_chords.append(
                    ChordEvent(start_seconds=start_sec, end_seconds=end_sec, label=c_label, confidence=conf)
                )

        return KeyChordResult(
            status="completed",
            key=key_label,
            root=root_name,
            mode="minor" if best_mode == "minor" else "major",
            confidence=key_conf,
            chords=raw_chords[:256],
            provider=self.name,
            version=self.version,
        )

    def analyze_sections(
        self,
        samples: np.ndarray,
        sample_rate: int,
        duration_seconds: float,
    ) -> SectionResult:
        if duration_seconds <= 0.1 or samples.size == 0:
            return SectionResult(status="completed", sections=[], provider=self.name, version=self.version)

        if duration_seconds < 12.0:
            return SectionResult(
                status="completed",
                sections=[
                    SectionSegment(
                        id="sec-1",
                        label="Full Take",
                        start_seconds=0.0,
                        end_seconds=round(duration_seconds, 2),
                        confidence=0.65,
                    )
                ],
                provider=self.name,
                version=self.version,
            )

        # Compute 2-second RMS + normalized chroma descriptors and find structural novelty peaks.
        step_sec = 2.0
        step_samples = max(1, int(round(step_sec * sample_rate)))
        num_blocks = max(1, samples.size // step_samples)
        energies = np.array(
            [
                float(np.sqrt(np.mean(samples[i * step_samples : (i + 1) * step_samples] ** 2) + 1e-12))
                for i in range(num_blocks)
            ],
            dtype=np.float64,
        )
        max_e = float(np.max(energies)) or 1.0
        norm_e = energies / max_e

        boundaries = [0.0]
        min_gap_blocks = 4  # At least 8 seconds per section
        last_boundary = 0
        diffs = np.abs(np.diff(norm_e))
        threshold = float(np.mean(diffs) + 0.85 * np.std(diffs)) if diffs.size > 0 else 1.0

        for idx in range(min_gap_blocks, num_blocks - min_gap_blocks):
            if diffs[idx - 1] >= threshold and (idx - last_boundary) >= min_gap_blocks:
                boundaries.append(round(idx * step_sec, 2))
                last_boundary = idx
                if len(boundaries) >= 8:
                    break

        boundaries.append(round(duration_seconds, 2))

        sections: list[SectionSegment] = []
        total = len(boundaries) - 1
        for i in range(total):
            start_s, end_s = boundaries[i], boundaries[i + 1]
            b_start = min(num_blocks - 1, int(start_s // step_sec))
            b_end = max(b_start + 1, min(num_blocks, int(math.ceil(end_s / step_sec))))
            seg_energy = float(np.mean(norm_e[b_start:b_end]))
            if i == 0 and total > 2 and seg_energy < 0.65:
                label = "Intro"
            elif i == total - 1 and total > 2 and seg_energy < 0.65:
                label = "Outro"
            elif seg_energy >= 0.72:
                label = f"Chorus {i}" if i > 0 else "Main Groove"
            else:
                label = f"Verse {i + 1}"
            sections.append(
                SectionSegment(
                    id=f"sec-{i + 1}",
                    label=label,
                    start_seconds=start_s,
                    end_seconds=end_s,
                    confidence=round(float(np.clip(0.45 + 0.35 * seg_energy, 0.35, 0.82)), 3),
                )
            )

        return SectionResult(
            status="completed",
            sections=sections,
            provider=self.name,
            version=self.version,
        )


class AnalysisError(RuntimeError):
    code = "analysis_failed"


class ActiveAnalysisError(AnalysisError):
    code = "analysis_already_active"


class AnalysisQueueFullError(AnalysisError):
    code = "analysis_queue_full"


class AnalysisJobNotFoundError(LookupError):
    pass


class AnalysisManager:
    """Persists and runs bounded, single-worker local analysis jobs."""

    def __init__(
        self,
        repository: ProjectRepository,
        provider: AnalysisProvider | None = None,
        queue_size: int = 4,
    ) -> None:
        self.repository = repository
        self.provider: AnalysisProvider = provider or LocalSpectralAnalysisProvider()
        self._queue: queue.Queue[tuple[str, str] | None] = queue.Queue(maxsize=queue_size)
        self._lock = threading.RLock()
        self._closed = False
        self._recover_unfinished_jobs()
        self._worker = threading.Thread(target=self._work, name="riffmancer-analysis", daemon=True)
        self._worker.start()

    def start(self, project_id: str) -> AnalysisJob:
        project = self.repository.get(project_id)
        with self._lock:
            current = self._read_job(project.id, required=False)
            if current and current.status in ("queued", "running"):
                raise ActiveAnalysisError("An analysis job is already queued or running for this project.")
            job = AnalysisJob(
                id=str(uuid.uuid4()),
                project_id=project.id,
                provider=self.provider.name,
                status="queued",
                stage="Waiting for the analysis worker",
                created_at=datetime.now(UTC),
            )
            self._write_job(job)
            try:
                self._queue.put_nowait((project.id, job.id))
            except queue.Full as exc:
                job.status = "failed"
                job.stage = "Queue is full"
                job.error_code = AnalysisQueueFullError.code
                job.error_message = "The local analysis queue is full. Try again after another job finishes."
                job.finished_at = datetime.now(UTC)
                self._write_job(job)
                raise AnalysisQueueFullError(job.error_message) from exc
            return job

    def get(self, project_id: str) -> AnalysisJob:
        self.repository.get(project_id)
        return cast(AnalysisJob, self._read_job(project_id, required=True))

    def close(self) -> None:
        with self._lock:
            if self._closed:
                return
            self._closed = True
            self._interrupt_unfinished_jobs("The app stopped before analysis finished. Start the job again.")
        try:
            self._queue.put_nowait(None)
        except queue.Full:
            pass
        self._worker.join(timeout=2)

    def _work(self) -> None:
        while True:
            item = self._queue.get()
            try:
                if item is None:
                    return
                self._run(*item)
            finally:
                self._queue.task_done()

    def _run(self, project_id: str, job_id: str) -> None:
        with self._lock:
            job = cast(AnalysisJob, self._read_job(project_id, required=True))
            if job.id != job_id or job.status != "queued" or self._closed:
                return
            job.status = "running"
            job.stage = "Decoding source audio"
            job.started_at = datetime.now(UTC)
            self._write_job(job)
        try:
            result = self._analyze_project(project_id, job_id)
            with self._lock:
                current = cast(AnalysisJob, self._read_job(project_id, required=True))
                if current.id != job_id or current.status != "running" or self._closed:
                    return
                current.status = "completed"
                current.stage = "Tempo, key, chords, and sections are ready"
                current.finished_at = datetime.now(UTC)
                current.result = result
                self._write_job(current)
        except Exception as exc:
            with self._lock:
                current = cast(AnalysisJob, self._read_job(project_id, required=True))
                if current.id != job_id or current.status == "interrupted":
                    return
                current.status = "failed"
                current.stage = "Analysis failed"
                current.finished_at = datetime.now(UTC)
                current.error_code = exc.code if isinstance(exc, AnalysisError) else "processing_failed"
                current.error_message = str(exc) or "Local analysis failed."
                self._write_job(current)

    def _analyze_project(self, project_id: str, job_id: str) -> ProjectAnalysis:
        project = self.repository.get(project_id)
        audio_path = self.repository.audio_path(project)
        samples, sample_rate = load_mono_audio(audio_path)
        duration_seconds = project.audio.duration_seconds or (samples.size / sample_rate if sample_rate else 0.0)

        self._set_stage(project_id, job_id, "Estimating tempo")
        try:
            tempo = self.provider.analyze_tempo(samples, sample_rate)
        except Exception as exc:
            tempo = TempoResult(
                status="failed",
                provider=self.provider.name,
                version=self.provider.version,
                error_message=str(exc) or "Tempo analysis failed.",
            )

        self._set_stage(project_id, job_id, "Estimating key and chords")
        try:
            harmony = self.provider.analyze_harmony(samples, sample_rate, bpm=tempo.bpm)
        except Exception as exc:
            harmony = KeyChordResult(
                status="failed",
                provider=self.provider.name,
                version=self.provider.version,
                error_message=str(exc) or "Key and chord analysis failed.",
            )

        self._set_stage(project_id, job_id, "Finding song sections")
        try:
            sections = self.provider.analyze_sections(samples, sample_rate, duration_seconds)
        except Exception as exc:
            sections = SectionResult(
                status="failed",
                provider=self.provider.name,
                version=self.provider.version,
                error_message=str(exc) or "Section analysis failed.",
            )

        analysis = ProjectAnalysis(
            project_id=project.id,
            analyzed_at=datetime.now(UTC),
            duration_seconds=round(float(duration_seconds), 3),
            tempo=tempo,
            harmony=harmony,
            sections=sections,
        )
        analysis_path = self._analysis_path(project.id)
        analysis_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = analysis_path.with_suffix(".json.tmp")
        temporary.write_text(json.dumps(analysis.model_dump(mode="json"), indent=2), encoding="utf-8")
        os.replace(temporary, analysis_path)
        return analysis

    def _set_stage(self, project_id: str, job_id: str, stage: str) -> None:
        with self._lock:
            job = cast(AnalysisJob, self._read_job(project_id, required=True))
            if job.id == job_id and job.status == "running" and not self._closed:
                job.stage = stage
                self._write_job(job)

    def _analysis_path(self, project_id: str) -> Path:
        return self.repository.project_dir(project_id) / "derived" / "analysis" / "analysis-v1.json"

    def _job_path(self, project_id: str) -> Path:
        return self.repository.project_dir(project_id) / "analysis" / "job.json"

    def _read_job(self, project_id: str, required: bool) -> AnalysisJob | None:
        path = self._job_path(project_id)
        if not path.is_file():
            if required:
                raise AnalysisJobNotFoundError(project_id)
            return None
        try:
            return AnalysisJob.model_validate_json(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            if required:
                raise AnalysisJobNotFoundError(project_id) from exc
            return None

    def _write_job(self, job: AnalysisJob) -> None:
        path = self._job_path(job.project_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".json.tmp")
        temporary.write_text(json.dumps(job.model_dump(mode="json"), indent=2), encoding="utf-8")
        os.replace(temporary, path)

    def _interrupt_unfinished_jobs(self, message: str) -> None:
        for project in self.repository.list():
            job = self._read_job(project.id, required=False)
            if job and job.status in ("queued", "running"):
                job.status = "interrupted"
                job.stage = "Interrupted when Riffmancer stopped"
                job.error_code = "process_interrupted"
                job.error_message = message
                job.finished_at = datetime.now(UTC)
                self._write_job(job)

    def _recover_unfinished_jobs(self) -> None:
        self._interrupt_unfinished_jobs("Riffmancer restarted before analysis finished. Start the job again.")
