from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException, Query, Request

from app.schemas.lyrics import ProjectLyrics, UpdateLyricsRequest
from app.services.lyrics import DEFAULT_WHISPER_MODEL, LyricsService, LyricsUnavailableError
from app.services.project_repository import ProjectNotFoundError

router = APIRouter(prefix="/api/projects", tags=["lyrics"])


def _service(request: Request) -> LyricsService:
    return request.app.state.lyrics


@router.get("/{project_id}/lyrics", response_model=ProjectLyrics)
def get_lyrics(project_id: str, request: Request) -> ProjectLyrics:
    try:
        lyrics = _service(request).get(project_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    if lyrics is None:
        raise HTTPException(status_code=404, detail="No lyrics have been extracted for this project yet.")
    return lyrics


@router.post("/{project_id}/lyrics", response_model=ProjectLyrics)
async def extract_lyrics(
    project_id: str,
    request: Request,
    model: str = Query(default=DEFAULT_WHISPER_MODEL),
) -> ProjectLyrics:
    try:
        return await asyncio.to_thread(_service(request).extract, project_id, model)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    except LyricsUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.put("/{project_id}/lyrics", response_model=ProjectLyrics)
def update_lyrics(project_id: str, payload: UpdateLyricsRequest, request: Request) -> ProjectLyrics:
    try:
        return _service(request).update(project_id, payload)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
