from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.separation import JobStatus, StemName


class NoteEvent(BaseModel):
    """One transcribed note. Timing is source-audio time; amplitude is the model's
    confidence-like strength (0-1), preserved so nothing looks more certain than it is."""

    start_seconds: float = Field(ge=0)
    end_seconds: float = Field(ge=0)
    pitch_midi: int = Field(ge=0, le=127)
    amplitude: float = Field(ge=0, le=1)


class TranscriptionJob(BaseModel):
    id: str
    project_id: str
    stem: StemName
    provider: str
    status: JobStatus
    stage: str
    progress: float | None = None
    error_code: str | None = None
    error_message: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    finished_at: datetime | None = None
    note_count: int | None = None
    notes: list[NoteEvent] = Field(default_factory=list)
