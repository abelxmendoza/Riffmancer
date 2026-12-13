from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import FileResponse

from app.schemas import TranscriptionJob
from app.services.project_repository import ProjectNotFoundError
from app.services.separation import SeparationJobNotFoundError
from app.services.transcription import (
    ActiveTranscriptionError,
    StemNotReadyError,
    TranscriptionJobNotFoundError,
    TranscriptionManager,
    TranscriptionQueueFullError,
)

router = APIRouter(prefix="/api/projects/{project_id}/transcription", tags=["transcription"])


def manager(request: Request) -> TranscriptionManager:
    return request.app.state.transcription


@router.post("/{stem_name}", response_model=TranscriptionJob, status_code=status.HTTP_202_ACCEPTED)
def start_transcription(project_id: str, stem_name: str, request: Request) -> TranscriptionJob:
    try:
        return manager(request).start(project_id, stem_name)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    except SeparationJobNotFoundError as exc:
        raise HTTPException(status_code=409, detail="Separate the song in Stem Lab first; stems are not ready.") from exc
    except StemNotReadyError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except TranscriptionJobNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Unknown stem.") from exc
    except ActiveTranscriptionError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except TranscriptionQueueFullError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/{stem_name}", response_model=TranscriptionJob)
def get_transcription(project_id: str, stem_name: str, request: Request) -> TranscriptionJob:
    try:
        return manager(request).get(project_id, stem_name)
    except StemNotReadyError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (ProjectNotFoundError, TranscriptionJobNotFoundError) as exc:
        raise HTTPException(status_code=404, detail="No transcription job exists for this stem.") from exc


@router.get("/{stem_name}/midi", response_class=FileResponse)
def download_midi(project_id: str, stem_name: str, request: Request) -> FileResponse:
    try:
        job, path = manager(request).midi_path(project_id, stem_name)
    except StemNotReadyError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (ProjectNotFoundError, TranscriptionJobNotFoundError) as exc:
        raise HTTPException(status_code=404, detail="Transcribed MIDI is not available.") from exc
    return FileResponse(path, media_type="audio/midi", filename=f"{job.stem}.mid")
