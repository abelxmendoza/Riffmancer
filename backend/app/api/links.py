"""Audio from a link (YouTube, SoundCloud, Bandcamp, a direct file…), for the local server only.

Uses yt-dlp when it is installed (`pip install -e '.[links]'`). Only for audio you have the
rights to use: your own uploads, royalty-free or licensed tracks. Runs on the user's own
computer, so the file never passes through anyone else's server.
"""

from __future__ import annotations

import shutil
import tempfile
from pathlib import Path
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from starlette.background import BackgroundTask

router = APIRouter(prefix="/api/link-audio", tags=["links"])

MAX_SECONDS = 20 * 60
MAX_BYTES = 200 * 1024 * 1024
NO_DRM = ("open.spotify.com", "music.apple.com", "tidal.com", "deezer.com", "music.amazon.com")


class LinkRequest(BaseModel):
    url: str


def ytdlp_available() -> bool:
    try:
        import yt_dlp  # noqa: F401
    except ImportError:
        return False
    return True


@router.get("")
def status() -> dict[str, bool]:
    return {"available": ytdlp_available()}


def check_url(url: str) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise HTTPException(status_code=400, detail="That doesn't look like a web link.")
    host = parsed.netloc.lower()
    if any(host == blocked or host.endswith("." + blocked) for blocked in NO_DRM):
        raise HTTPException(status_code=422, detail="Streaming services like Spotify and Apple Music protect their audio, so it can't be pulled from a link. Upload a file you own instead.")
    return url.strip()


@router.post("", response_class=FileResponse)
def fetch_link_audio(request: LinkRequest) -> FileResponse:
    url = check_url(request.url)
    if not ytdlp_available():
        raise HTTPException(status_code=501, detail="Getting audio from links needs yt-dlp on the Riffmancer server: pip install -e '.[links]'.")
    import yt_dlp

    folder = Path(tempfile.mkdtemp(prefix="riffmancer-link-"))
    options = {
        "format": "bestaudio/best",
        "outtmpl": str(folder / "%(title).80s.%(ext)s"),
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "max_filesize": MAX_BYTES,
        "match_filter": yt_dlp.utils.match_filter_func(f"duration < {MAX_SECONDS}"),
    }
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=True)
    except Exception as error:  # yt-dlp raises many kinds; the message is what the person needs
        shutil.rmtree(folder, ignore_errors=True)
        raise HTTPException(status_code=422, detail=f"Couldn't get audio from that link: {str(error)[:200]}") from error
    files = [path for path in folder.iterdir() if path.is_file()]
    if not files:
        shutil.rmtree(folder, ignore_errors=True)
        raise HTTPException(status_code=422, detail="That link had no audio I could get (it may be too long, too big, or private).")
    path = files[0]
    title = str((info or {}).get("title") or path.stem)[:120]
    return FileResponse(
        path,
        filename=path.name,
        headers={"X-Riffmancer-Title": title.encode("ascii", "ignore").decode() or "audio"},
        background=BackgroundTask(shutil.rmtree, folder, ignore_errors=True),
    )
