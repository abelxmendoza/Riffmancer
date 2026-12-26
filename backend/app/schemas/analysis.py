from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


TaskStatus = Literal["completed", "failed"]


class TempoResult(BaseModel):
    status: TaskStatus
    bpm: float | None = Field(default=None, gt=0)
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    beats: list[float] = Field(default_factory=list)
    provider: str
    version: str
    error_message: str | None = None


class ChordEvent(BaseModel):
    start_seconds: float = Field(ge=0.0)
    end_seconds: float = Field(ge=0.0)
    label: str
    confidence: float = Field(ge=0.0, le=1.0)


class KeyChordResult(BaseModel):
    status: TaskStatus
    key: str | None = None
    root: str | None = None
    mode: Literal["major", "minor"] | None = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    chords: list[ChordEvent] = Field(default_factory=list)
    provider: str
    version: str
    error_message: str | None = None


class SectionSegment(BaseModel):
    id: str
    label: str
    start_seconds: float = Field(ge=0.0)
    end_seconds: float = Field(ge=0.0)
    confidence: float = Field(ge=0.0, le=1.0)


class SectionResult(BaseModel):
    status: TaskStatus
    sections: list[SectionSegment] = Field(default_factory=list)
    provider: str
    version: str
    error_message: str | None = None


class ProjectAnalysis(BaseModel):
    schema_version: Literal[1] = 1
    project_id: str
    analyzed_at: datetime
    duration_seconds: float = Field(ge=0.0)
    tempo: TempoResult
    harmony: KeyChordResult
    sections: SectionResult


AnalysisJobStatus = Literal["queued", "running", "completed", "failed", "interrupted"]


class AnalysisJob(BaseModel):
    id: str
    project_id: str
    provider: str
    status: AnalysisJobStatus
    stage: str
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    error_code: str | None = None
    error_message: str | None = None
    result: ProjectAnalysis | None = None
