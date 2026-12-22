from __future__ import annotations

import struct

from app.schemas.charts import TranscribedNote


def _vlq(value: int) -> bytes:
    """Encode a non-negative integer as a MIDI Variable-Length Quantity."""
    v = max(0, int(value))
    out = [v & 0x7F]
    v >>= 7
    while v > 0:
        out.append((v & 0x7F) | 0x80)
        v >>= 7
    out.reverse()
    return bytes(out)


def export_notes_to_midi(
    notes: list[TranscribedNote],
    bpm: float = 120.0,
    channel: int = 0,
    track_name: str = "Riffmancer Chart",
) -> bytes:
    """
    Generate a valid Standard MIDI File (SMF Type 0, 480 PPQ) from transcribed/edited note events.
    Zero external dependencies; compatible with Ableton, Logic, Reaper, Guitar Pro, and MuseScore.
    """
    ppq = 480
    safe_bpm = max(40.0, min(240.0, float(bpm)))
    tempo_us = int(round(60_000_000.0 / safe_bpm))
    ch = max(0, min(15, int(channel)))

    events: list[tuple[int, int, bytes]] = []
    for note in notes:
        start_tick = int(round(max(0.0, note.start_seconds) * safe_bpm / 60.0 * ppq))
        end_sec = max(note.start_seconds + 0.05, note.end_seconds)
        end_tick = max(start_tick + 12, int(round(end_sec * safe_bpm / 60.0 * ppq)))
        velocity = max(35, min(127, int(round(65 + note.confidence * 55))))
        pitch = max(0, min(127, int(note.pitch_midi)))
        # Order note-off (priority 0) before note-on (priority 1) on identical ticks
        events.append((start_tick, 1, bytes([0x90 | ch, pitch, velocity])))
        events.append((end_tick, 0, bytes([0x80 | ch, pitch, 0])))

    events.sort(key=lambda item: (item[0], item[1]))

    track_data = bytearray()
    # Meta: track name
    name_bytes = track_name.encode("ascii", errors="ignore")[:64]
    track_data += _vlq(0) + bytes([0xFF, 0x03, len(name_bytes)]) + name_bytes
    # Meta: set tempo
    track_data += _vlq(0) + bytes([0xFF, 0x51, 0x03]) + tempo_us.to_bytes(3, "big")

    last_tick = 0
    for tick, _, message in events:
        delta = max(0, tick - last_tick)
        track_data += _vlq(delta) + message
        last_tick = tick

    # Meta: end of track
    track_data += _vlq(0) + bytes([0xFF, 0x2F, 0x00])

    header = b"MThd" + struct.pack(">IHHH", 6, 0, 1, ppq)
    track_chunk = b"MTrk" + struct.pack(">I", len(track_data)) + bytes(track_data)
    return header + track_chunk
