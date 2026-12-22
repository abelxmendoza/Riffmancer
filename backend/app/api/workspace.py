from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from pydantic import ValidationError

from app.schemas.workspace import WorkspaceManifest, WorkspaceUpdate
from app.services.project_repository import ProjectNotFoundError
from app.services.workspace import WorkspaceRevisionConflict, WorkspaceService

router = APIRouter(prefix="/api/projects", tags=["workspace"])


def service(request: Request) -> WorkspaceService:
    return request.app.state.workspace


@router.get("/{project_id}/workspace", response_model=WorkspaceManifest)
def get_workspace(project_id: str, request: Request) -> WorkspaceManifest:
    try:
        return service(request).get(project_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc


@router.put("/{project_id}/workspace", response_model=WorkspaceManifest)
def update_workspace(project_id: str, update: WorkspaceUpdate, request: Request) -> WorkspaceManifest:
    try:
        return service(request).update(project_id, update)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    except WorkspaceRevisionConflict as exc:
        raise HTTPException(
            status_code=409,
            detail="Workspace changed in another tab. Reload before saving.",
        ) from exc
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
