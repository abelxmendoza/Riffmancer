from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

ChartTarget = Literal["bass", "guitar"]
ChartSourceAudio = Literal["bass_stem", "other_stem", "original_mix"]


class TranscribedNote(BaseModel):
    id: str
    start_seconds: float = Field(ge=0.0)
    end_seconds: float = Field(ge=0.0)
    pitch_midi: int = Field(ge=21, le=108)
    confidence: float = Field(default=0.5, ge=0.0, le=1.0)
    edited: bool = False
    string_index: int | None = Field(default=None, ge=0, le=7)
    fret: int | None = Field(default=None, ge=0, le=24)


class ProjectChart(BaseModel):
    schema_version: Literal[1] = 1
    project_id: str
    target: ChartTarget
    tuning_id: str
    transcribed_at: datetime
    source_audio: ChartSourceAudio
    provider: str
    model_version: str
    basic_pitch_available: bool = False
    edited: bool = False
    notes: list[TranscribedNote] = Field(default_factory=list)


class UpdateChartRequest(BaseModel):
    tuning_id: str | None = None
    notes: list[TranscribedNote]
