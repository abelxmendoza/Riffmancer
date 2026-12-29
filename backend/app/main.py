from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.control import router as control_router
from app.api.links import router as links_router
from app.api.projects import router as projects_router
from app.api.separation import router as separation_router
from app.api.transcription import router as transcription_router
from app.api.analysis import router as analysis_router
from app.api.charts import router as charts_router
from app.api.lyrics import router as lyrics_router
from app.api.workspace import router as workspace_router
from app.config import Settings
from app.services.analysis import AnalysisManager, AnalysisProvider
from app.services.audio import ffprobe_available
from app.services.lyrics import LyricsProvider, LyricsService
from app.services.project_repository import ProjectRepository
from app.services.separation import SeparationManager, SeparationProvider, separation_provider_from_environment
from app.services.charts import ChartProvider, ChartService
from app.services.transcription import BasicPitchProvider, TranscriptionManager, TranscriptionProvider
from app.services.workspace import WorkspaceService


def create_app(
    settings: Settings | None = None,
    separation_provider: SeparationProvider | None = None,
    transcription_provider: TranscriptionProvider | None = None,
    chart_provider: ChartProvider | None = None,
    analysis_provider: AnalysisProvider | None = None,
    lyrics_provider: LyricsProvider | None = None,
) -> FastAPI:
    active_settings = settings or Settings.from_environment()
    projects = ProjectRepository(active_settings.data_dir, active_settings.max_upload_bytes)
    separation = SeparationManager(
        projects,
        separation_provider or separation_provider_from_environment(),
        active_settings.separation_queue_size,
    )
    analysis = AnalysisManager(projects, analysis_provider, queue_size=4)
    lyrics = LyricsService(projects, separation, lyrics_provider)
    workspace = WorkspaceService(projects)

    transcription = TranscriptionManager(
        projects,
        separation,
        transcription_provider or BasicPitchProvider(),
        active_settings.separation_queue_size,
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        yield
        analysis.close()
        separation.close()
        transcription.close()

    app = FastAPI(title="Riffmancer API", version="0.2.0", lifespan=lifespan)
    app.state.projects = projects
    app.state.separation = separation
    app.state.transcription = transcription
    app.state.analysis = analysis
    app.state.lyrics = lyrics
    app.state.charts = ChartService(projects, separation, chart_provider)
    app.state.workspace = workspace
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Riffmancer-Title"],
    )
    app.include_router(projects_router)
    app.include_router(separation_router)
    app.include_router(transcription_router)
    app.include_router(control_router)
    app.include_router(links_router)
    app.include_router(analysis_router)
    app.include_router(lyrics_router)
    app.include_router(charts_router)
    app.include_router(workspace_router)

    @app.get("/health")
    def health() -> dict[str, str | bool]:
        available = ffprobe_available()
        return {"status": "ok" if available else "degraded", "ffprobe": available}

    return app


app = create_app()
