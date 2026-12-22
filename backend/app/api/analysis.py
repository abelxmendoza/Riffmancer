from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException, Request

from app.schemas.analysis import ProjectAnalysis
from app.services.analysis import AnalysisService
from app.services.project_repository import ProjectNotFoundError

router = APIRouter(prefix="/api/projects", tags=["analysis"])


def _service(request: Request) -> AnalysisService:
    return request.app.state.analysis


@router.get("/{project_id}/analysis", response_model=ProjectAnalysis)
def get_analysis(project_id: str, request: Request) -> ProjectAnalysis:
    try:
        analysis = _service(request).get(project_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    if analysis is None:
        raise HTTPException(status_code=404, detail="No analysis has been run for this project yet.")
    return analysis


@router.post("/{project_id}/analysis", response_model=ProjectAnalysis)
async def run_analysis(project_id: str, request: Request) -> ProjectAnalysis:
    try:
        return await asyncio.to_thread(_service(request).analyze_project, project_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
