from __future__ import annotations

import json
import math
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

from app.schemas.lyrics import LyricLine, LyricWord, LyricsSourceAudio, ProjectLyrics, UpdateLyricsRequest
from app.services.project_repository import ProjectRepository
from app.services.separation import SeparationManager

ALLOWED_WHISPER_MODELS = {"tiny", "base", "small"}
DEFAULT_WHISPER_MODEL = "base"


class LyricsUnavailableError(RuntimeError):
    pass


class LyricsProvider(Protocol):
    name: str

    def transcribe(
        self,
        audio_path: Path,
        model_size: str = DEFAULT_WHISPER_MODEL,
    ) -> tuple[str | None, list[LyricLine]]: ...


class FasterWhisperLyricsProvider:
    """Local MIT-licensed faster-whisper transcription provider (lazy-loaded on demand)."""

    name = "faster-whisper"

    def __init__(self) -> None:
        self._models: dict[str, object] = {}

    def _get_model(self, model_size: str):
        if model_size not in ALLOWED_WHISPER_MODELS:
            model_size = DEFAULT_WHISPER_MODEL
        if model_size not in self._models:
            try:
                from faster_whisper import WhisperModel
            except ImportError as exc:
                raise LyricsUnavailableError(
                    "faster-whisper is not installed in the local backend environment."
                ) from exc
            try:
                self._models[model_size] = WhisperModel(model_size, device="cpu", compute_type="int8")
            except Exception as exc:
                raise LyricsUnavailableError(
                    f"Could not load local Whisper '{model_size}' model: {exc}"
                ) from exc
        return self._models[model_size]

    def transcribe(
        self,
        audio_path: Path,
        model_size: str = DEFAULT_WHISPER_MODEL,
    ) -> tuple[str | None, list[LyricLine]]:
        model = self._get_model(model_size)
        segments, info = model.transcribe(
            str(audio_path),
            word_timestamps=True,
            vad_filter=True,
            beam_size=3,
        )
        lines: list[LyricLine] = []
        for idx, seg in enumerate(segments, start=1):
            text = (seg.text or "").strip()
            if not text:
                continue
            words: list[LyricWord] = []
            for item in getattr(seg, "words", None) or []:
                w_text = (getattr(item, "word", "") or "").strip()
                if not w_text:
                    continue
                prob = float(getattr(item, "probability", 0.5) or 0.5)
                words.append(
                    LyricWord(
                        start_seconds=round(max(0.0, float(item.start)), 2),
                        end_seconds=round(max(float(item.start), float(item.end)), 2),
                        word=w_text,
                        confidence=round(max(0.0, min(1.0, prob)), 3),
                    )
                )
            avg_logprob = getattr(seg, "avg_logprob", None)
            if words:
                conf = sum(w.confidence for w in words) / len(words)
            elif avg_logprob is not None:
                conf = max(0.0, min(1.0, math.exp(float(avg_logprob))))
            else:
                conf = 0.5
            start_s = round(max(0.0, float(seg.start)), 2)
            end_s = round(max(start_s + 0.1, float(seg.end)), 2)
            lines.append(
                LyricLine(
                    id=f"line-{idx}",
                    start_seconds=start_s,
                    end_seconds=end_s,
                    text=text,
                    confidence=round(conf, 3),
                    edited=False,
                    words=words,
                )
            )
        language = getattr(info, "language", None)
        return language, lines


class LyricsService:
    """Manages local lyrics extraction, vocals-stem preference, and persistent musician edits."""

    def __init__(
        self,
        repository: ProjectRepository,
        separation: SeparationManager | None = None,
        provider: LyricsProvider | None = None,
    ) -> None:
        self.repository = repository
        self.separation = separation
        self.provider: LyricsProvider = provider or FasterWhisperLyricsProvider()

    def get(self, project_id: str) -> ProjectLyrics | None:
        path = self._lyrics_path(project_id)
        if not path.is_file():
            return None
        try:
            return ProjectLyrics.model_validate_json(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    def extract(self, project_id: str, model_size: str = DEFAULT_WHISPER_MODEL) -> ProjectLyrics:
        project = self.repository.get(project_id)
        chosen_model = model_size if model_size in ALLOWED_WHISPER_MODELS else DEFAULT_WHISPER_MODEL
        audio_path, source_audio = self._resolve_audio_source(project.id)

        language, lines = self.provider.transcribe(audio_path, model_size=chosen_model)
        lyrics = ProjectLyrics(
            project_id=project.id,
            extracted_at=datetime.now(UTC),
            source_audio=source_audio,
            provider=self.provider.name,
            model=chosen_model,
            language=language,
            edited=False,
            lines=lines,
        )
        self._write(project.id, lyrics)
        return lyrics

    def update(self, project_id: str, payload: UpdateLyricsRequest) -> ProjectLyrics:
        project = self.repository.get(project_id)
        existing = self.get(project.id)
        normalized_lines = [
            LyricLine(
                id=line.id,
                start_seconds=round(max(0.0, line.start_seconds), 2),
                end_seconds=round(max(line.start_seconds + 0.05, line.end_seconds), 2),
                text=line.text.strip(),
                confidence=line.confidence,
                edited=line.edited,
                words=line.words,
            )
            for line in payload.lines
            if line.text.strip()
        ]
        updated = ProjectLyrics(
            project_id=project.id,
            extracted_at=existing.extracted_at if existing else datetime.now(UTC),
            source_audio=existing.source_audio if existing else "original_mix",
            provider=existing.provider if existing else "manual",
            model=existing.model if existing else "manual",
            language=existing.language if existing else None,
            edited=True,
            lines=normalized_lines,
        )
        self._write(project.id, updated)
        return updated

    def _resolve_audio_source(self, project_id: str) -> tuple[Path, LyricsSourceAudio]:
        if self.separation is not None:
            try:
                vocals_path = self.separation.stem_path(project_id, "vocals")
                if vocals_path.is_file():
                    return vocals_path, "vocals_stem"
            except Exception:
                pass
        project = self.repository.get(project_id)
        return self.repository.audio_path(project), "original_mix"

    def _lyrics_path(self, project_id: str) -> Path:
        return self.repository.project_dir(project_id) / "derived" / "lyrics" / "lyrics-v1.json"

    def _write(self, project_id: str, lyrics: ProjectLyrics) -> None:
        path = self._lyrics_path(project_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(lyrics.model_dump(mode="json"), indent=2), encoding="utf-8")
