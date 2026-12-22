from __future__ import annotations

import json
import shutil
import threading
from datetime import UTC, datetime
from pathlib import Path

from app.schemas.workspace import WorkspaceManifest, WorkspaceUpdate
from app.services.project_repository import ProjectRepository


class WorkspaceRevisionConflict(RuntimeError):
    pass


class WorkspaceService:
    def __init__(self, repository: ProjectRepository) -> None:
        self.repository = repository
        self._lock = threading.RLock()

    def get(self, project_id: str) -> WorkspaceManifest:
        with self._lock:
            path = self._workspace_path(project_id)
            if not path.is_file():
                return WorkspaceManifest(project_id=project_id)
            return WorkspaceManifest.model_validate_json(path.read_text(encoding="utf-8"))

    def update(self, project_id: str, update: WorkspaceUpdate) -> WorkspaceManifest:
        with self._lock:
            current = self.get(project_id)
            if update.expected_revision != current.revision:
                raise WorkspaceRevisionConflict(project_id)

            manifest = WorkspaceManifest(
                revision=current.revision + 1,
                project_id=project_id,
                updated_at=datetime.now(UTC),
                practice=update.practice,
            )
            path = self._workspace_path(project_id)
            temporary = path.parent / ".workspace.next"
            backup = path.parent / "workspace.backup.json"
            temporary.write_text(
                json.dumps(manifest.model_dump(mode="json"), indent=2),
                encoding="utf-8",
            )
            if path.is_file():
                shutil.copy2(path, backup)
            temporary.replace(path)
            return manifest

    def _workspace_path(self, project_id: str) -> Path:
        return self.repository.project_dir(project_id) / "workspace.json"
