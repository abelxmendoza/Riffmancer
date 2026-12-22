from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

from app.schemas import AudioMetadata


class AudioValidationError(ValueError):
    pass


# Video files (a phone recording of a gig) are fine: only their audio track is used.
SUPPORTED_EXTENSIONS = {".wav", ".mp3", ".flac", ".m4a", ".aac", ".ogg", ".webm", ".mp4", ".mov"}
_DURATION_TAG_RE = re.compile(r"^(?P<h>\d+):(?P<m>\d{2}):(?P<s>\d{2}(?:\.\d+)?)$")


def ffprobe_available() -> bool:
    return shutil.which("ffprobe") is not None


def _parse_positive_float(value: object) -> float | None:
    if value is None:
        return None
    try:
        parsed = float(str(value))
    except (TypeError, ValueError):
        return None
    return parsed if parsed > 0 else None


def _parse_duration_tag(value: object) -> float | None:
    if not isinstance(value, str):
        return None
    match = _DURATION_TAG_RE.match(value.strip())
    if not match:
        return None
    seconds = int(match.group("h")) * 3600 + int(match.group("m")) * 60 + float(match.group("s"))
    return seconds if seconds > 0 else None


def _probe_packet_duration(path: Path) -> float | None:
    """Fallback duration probe for streams (like MediaRecorder WebM) that omit header duration."""
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "packet=pts_time,duration_time",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if result.returncode != 0:
        return None
    try:
        packets = json.loads(result.stdout).get("packets", [])
    except (json.JSONDecodeError, AttributeError):
        return None
    end_time = 0.0
    total_duration = 0.0
    for packet in packets:
        pts = _parse_positive_float(packet.get("pts_time"))
        dur = _parse_positive_float(packet.get("duration_time"))
        if dur is not None:
            total_duration += dur
        if pts is not None:
            end_time = max(end_time, pts + (dur or 0.0))
    best = max(end_time, total_duration)
    return best if best > 0 else None


def inspect_audio(path: Path) -> AudioMetadata:
    if not ffprobe_available():
        raise RuntimeError("FFprobe is not installed or not available on PATH.")

    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration,format_name,bit_rate,size:format_tags=DURATION,duration:stream=codec_type,codec_name,sample_rate,channels,duration:stream_tags=DURATION,duration",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if result.returncode != 0:
        raise AudioValidationError("The file is not readable audio or its media container is damaged.")

    try:
        payload = json.loads(result.stdout)
        stream = next(item for item in payload.get("streams", []) if item.get("codec_type") == "audio")
        media_format = payload["format"]
        channels = int(stream.get("channels", 0))
    except (json.JSONDecodeError, KeyError, StopIteration, TypeError, ValueError) as exc:
        raise AudioValidationError("No valid audio stream was found in this file.") from exc

    stream_tags = stream.get("tags") or {}
    format_tags = media_format.get("tags") or {}
    duration = (
        _parse_positive_float(media_format.get("duration"))
        or _parse_positive_float(stream.get("duration"))
        or _parse_duration_tag(stream_tags.get("DURATION") or stream_tags.get("duration"))
        or _parse_duration_tag(format_tags.get("DURATION") or format_tags.get("duration"))
        or _probe_packet_duration(path)
        or 0.0
    )

    if duration <= 0 or channels <= 0:
        raise AudioValidationError("The audio stream has no playable duration or channels.")

    bit_rate_raw = media_format.get("bit_rate")
    return AudioMetadata(
        duration_seconds=round(duration, 3),
        format_name=str(media_format.get("format_name", "unknown")),
        codec_name=str(stream.get("codec_name", "unknown")),
        sample_rate=int(stream.get("sample_rate") or 0),
        channels=channels,
        bit_rate=int(bit_rate_raw) if bit_rate_raw and str(bit_rate_raw).isdigit() else None,
        size_bytes=path.stat().st_size,
    )

