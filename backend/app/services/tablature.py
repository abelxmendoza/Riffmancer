from __future__ import annotations

from dataclasses import dataclass

from app.schemas.charts import TranscribedNote

# Open string MIDI notes ordered from highest pitch string (top line of TAB) to lowest (bottom line).
TUNING_STRINGS: dict[str, tuple[int, ...]] = {
    "guitar-standard": (64, 59, 55, 50, 45, 40),   # e B G D A E
    "guitar-drop-d": (64, 59, 55, 50, 45, 38),     # e B G D A D
    "guitar-drop-c": (62, 57, 53, 48, 43, 36),     # d A F C G C
    "bass-standard": (43, 38, 33, 28),             # G D A E
    "bass-drop-d": (43, 38, 33, 26),               # G D A D
    "bass-5-string": (43, 38, 33, 28, 23),         # G D A E B
}

MAX_FRET = 20


@dataclass(frozen=True)
class FretPosition:
    string_index: int
    fret: int


def default_tuning_for(target: str) -> str:
    return "bass-standard" if target == "bass" else "guitar-standard"


def candidate_positions(pitch_midi: int, tuning_id: str, max_fret: int = MAX_FRET) -> list[FretPosition]:
    strings = TUNING_STRINGS.get(tuning_id) or TUNING_STRINGS["bass-standard"]
    candidates: list[FretPosition] = []
    for idx, open_midi in enumerate(strings):
        fret = pitch_midi - open_midi
        if 0 <= fret <= max_fret:
            candidates.append(FretPosition(string_index=idx, fret=fret))
    return candidates


def map_notes_to_fretboard(notes: list[TranscribedNote], tuning_id: str) -> list[TranscribedNote]:
    """
    Riffmancer-owned fretboard mapper: chooses ergonomic string/fret positions by minimizing
    left-hand position jumps while preserving any musician-edited string/fret assignments.
    """
    strings = TUNING_STRINGS.get(tuning_id) or TUNING_STRINGS["bass-standard"]
    mapped: list[TranscribedNote] = []
    last_fret = 3
    last_string = len(strings) - 1

    for note in notes:
        # Preserve explicit valid string/fret assignments if already present.
        if (
            note.string_index is not None
            and note.fret is not None
            and 0 <= note.string_index < len(strings)
            and 0 <= note.fret <= MAX_FRET
            and strings[note.string_index] + note.fret == note.pitch_midi
        ):
            mapped.append(note)
            if note.fret > 0:
                last_fret = note.fret
            last_string = note.string_index
            continue

        options = candidate_positions(note.pitch_midi, tuning_id)
        if not options:
            mapped.append(note.model_copy(update={"string_index": None, "fret": None}))
            continue

        def cost(pos: FretPosition) -> float:
            # Open strings are comfortable; otherwise prefer staying near the previous hand position and lower frets.
            fret_jump = 0.6 if pos.fret == 0 else abs(pos.fret - last_fret)
            string_jump = abs(pos.string_index - last_string) * 0.45
            high_fret_penalty = max(0, pos.fret - 12) * 0.65
            return fret_jump + string_jump + high_fret_penalty + pos.fret * 0.08

        best = min(options, key=cost)
        if best.fret > 0:
            last_fret = best.fret
        last_string = best.string_index
        mapped.append(note.model_copy(update={"string_index": best.string_index, "fret": best.fret}))

    return mapped
