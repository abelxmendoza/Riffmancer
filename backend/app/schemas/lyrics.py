from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


LyricsSourceAudio = Literal["vocals_stem", "original_mix"]


class LyricWord(BaseModel):
    start_seconds: float = Field(ge=0.0)
    end_seconds: float = Field(ge=0.0)
    word: str
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)


class LyricLine(BaseModel):
    id: str
    start_seconds: float = Field(ge=0.0)
    end_seconds: float = Field(ge=0.0)
    text: str
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    edited: bool = False
    words: list[LyricWord] = Field(default_factory=list)


class ProjectLyrics(BaseModel):
    schema_version: Literal[1] = 1
    project_id: str
    extracted_at: datetime
    source_audio: LyricsSourceAudio
    provider: str
    model: str
    language: str | None = None
    edited: bool = False
    lines: list[LyricLine] = Field(default_factory=list)


class UpdateLyricsRequest(BaseModel):
    lines: list[LyricLine]
