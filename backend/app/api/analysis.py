from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, status

from app.schemas.analysis import AnalysisJob
from app.services.analysis import (
    ActiveAnalysisError,
    AnalysisJobNotFoundError,
    AnalysisManager,
    AnalysisQueueFullError,
)
from app.services.project_repository import ProjectNotFoundError

router = APIRouter(prefix="/api/projects", tags=["analysis"])


def _service(request: Request) -> AnalysisManager:
    return request.app.state.analysis


@router.get("/{project_id}/analysis", response_model=AnalysisJob)
def get_analysis(project_id: str, request: Request) -> AnalysisJob:
    try:
        analysis = _service(request).get(project_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    except AnalysisJobNotFoundError as exc:
        raise HTTPException(status_code=404, detail="No analysis has been run for this project yet.")
    return analysis


@router.post("/{project_id}/analysis", response_model=AnalysisJob, status_code=status.HTTP_202_ACCEPTED)
def run_analysis(project_id: str, request: Request) -> AnalysisJob:
    try:
        return _service(request).start(project_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    except ActiveAnalysisError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except AnalysisQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
