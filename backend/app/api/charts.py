from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response

from app.schemas.charts import ChartTarget, ProjectChart, UpdateChartRequest
from app.services.export import export_notes_to_midi
from app.services.project_repository import ProjectNotFoundError
from app.services.transcription import ChartService

router = APIRouter(prefix="/api/projects", tags=["charts"])


def _service(request: Request) -> ChartService:
    return request.app.state.charts


@router.get("/{project_id}/charts/{target}", response_model=ProjectChart)
def get_chart(project_id: str, target: ChartTarget, request: Request) -> ProjectChart:
    try:
        chart = _service(request).get(project_id, target)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    if chart is None:
        raise HTTPException(status_code=404, detail=f"No {target} chart has been transcribed yet.")
    return chart


@router.post("/{project_id}/charts/{target}", response_model=ProjectChart)
async def transcribe_chart(
    project_id: str,
    target: ChartTarget,
    request: Request,
    tuning_id: str | None = Query(default=None),
) -> ProjectChart:
    try:
        return await asyncio.to_thread(_service(request).transcribe, project_id, target, tuning_id)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.put("/{project_id}/charts/{target}", response_model=ProjectChart)
def update_chart(
    project_id: str,
    target: ChartTarget,
    payload: UpdateChartRequest,
    request: Request,
) -> ProjectChart:
    try:
        return _service(request).update(project_id, target, payload)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc


@router.get("/{project_id}/charts/{target}/midi")
def download_chart_midi(
    project_id: str,
    target: ChartTarget,
    request: Request,
    bpm: float = Query(default=120.0, ge=40.0, le=240.0),
) -> Response:
    try:
        chart = _service(request).get(project_id, target)
    except ProjectNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Project not found.") from exc
    if chart is None:
        raise HTTPException(status_code=404, detail=f"No {target} chart exists to export.")
    midi_bytes = export_notes_to_midi(
        chart.notes,
        bpm=bpm,
        channel=1 if target == "bass" else 0,
        track_name=f"Riffmancer {target.title()} Chart",
    )
    return Response(
        content=midi_bytes,
        media_type="audio/midi",
        headers={"Content-Disposition": f'attachment; filename="{target}-chart.mid"'},
    )
