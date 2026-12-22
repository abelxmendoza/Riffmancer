from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class PracticeLoop(BaseModel):
    enabled: bool = True
    start_seconds: float = Field(ge=0.0)
    end_seconds: float = Field(ge=0.0)

    @model_validator(mode="after")
    def validate_span(self) -> "PracticeLoop":
        if self.end_seconds - self.start_seconds < 0.25:
            raise ValueError("Practice loops must be at least 0.25 seconds long.")
        return self


class PracticeMarker(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    label: str = Field(min_length=1, max_length=200)
    time_seconds: float = Field(ge=0.0)


class PracticeState(BaseModel):
    loop: PracticeLoop | None = None
    markers: list[PracticeMarker] = Field(default_factory=list)
    playback_rate: float = 1.0
    pitch_semitones: int = 0
    metronome_enabled: bool = False
    metronome_bpm: int = 120

    @field_validator("playback_rate", mode="before")
    @classmethod
    def clamp_playback_rate(cls, value: object) -> float:
        try:
            parsed = float(value)
        except (TypeError, ValueError):
            return 1.0
        return round(max(0.5, min(1.5, parsed)), 2)

    @field_validator("pitch_semitones", mode="before")
    @classmethod
    def clamp_pitch(cls, value: object) -> int:
        try:
            parsed = round(float(value))
        except (TypeError, ValueError):
            return 0
        return max(-6, min(6, parsed))

    @field_validator("metronome_bpm", mode="before")
    @classmethod
    def clamp_bpm(cls, value: object) -> int:
        try:
            parsed = round(float(value))
        except (TypeError, ValueError):
            return 120
        return max(40, min(240, parsed))


class WorkspaceManifest(BaseModel):
    schema_version: Literal[1] = 1
    revision: int = Field(default=0, ge=0)
    project_id: str
    updated_at: datetime | None = None
    practice: PracticeState = Field(default_factory=PracticeState)


class WorkspaceUpdate(BaseModel):
    expected_revision: int = Field(ge=0)
    practice: PracticeState
