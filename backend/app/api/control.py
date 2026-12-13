"""External AI control surface: a local-only command queue.

Off by default. Enable with RIFFMANCER_AI_CONTROL=1 and bind the backend
to localhost only (uvicorn --host 127.0.0.1). Optionally require a shared
token via RIFFMANCER_AI_CONTROL_TOKEN (header X-Riffmancer-Token).

An outside agent POSTs commands (same vocabulary Fret uses); the
Workstation page polls /pending only while Abel has its AI-control
toggle on, validates each command in the frontend parser, and runs it.
The backend validates shape only — command semantics live in
frontend/src/workstation/commands.ts. See docs/AI_CONTROL.md.
"""

from __future__ import annotations

import os
import threading
from collections import deque
from typing import Any

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import JSONResponse

router = APIRouter(prefix="/api/control", tags=["control"])

MAX_QUEUED = 64
_queue: deque[dict[str, Any]] = deque()
_lock = threading.Lock()


def control_enabled() -> bool:
    return os.environ.get("RIFFMANCER_AI_CONTROL", "").strip() in ("1", "true", "yes")


def _check_access(token: str | None) -> None:
    if not control_enabled():
        raise HTTPException(
            status_code=404,
            detail="AI control is off. Start the backend with RIFFMANCER_AI_CONTROL=1 to enable it.",
        )
    expected = os.environ.get("RIFFMANCER_AI_CONTROL_TOKEN", "").strip()
    if expected and token != expected:
        raise HTTPException(status_code=401, detail="Missing or wrong X-Riffmancer-Token header.")


@router.get("/status")
def status(x_riffmancer_token: str | None = Header(default=None)) -> dict[str, Any]:
    if not control_enabled():
        return {"enabled": False, "queued": 0}
    _check_access(x_riffmancer_token)
    with _lock:
        return {"enabled": True, "queued": len(_queue)}


@router.post("", status_code=202)
async def enqueue(request: Request, x_riffmancer_token: str | None = Header(default=None)) -> JSONResponse:
    _check_access(x_riffmancer_token)
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=422, detail='Expected a JSON object like {"command": "play"}.')
    if not isinstance(body, dict) or not isinstance(body.get("command"), str):
        raise HTTPException(status_code=422, detail='Expected a JSON object with a "command" string.')
    with _lock:
        if len(_queue) >= MAX_QUEUED:
            raise HTTPException(status_code=503, detail="Control queue is full; is the Workstation page open with AI control on?")
        _queue.append(body)
        queued = len(_queue)
    return JSONResponse(status_code=202, content={"queued": queued, "command": body["command"]})


@router.get("/pending")
def pending(x_riffmancer_token: str | None = Header(default=None)) -> dict[str, Any]:
    _check_access(x_riffmancer_token)
    with _lock:
        commands = list(_queue)
        _queue.clear()
    return {"commands": commands}
