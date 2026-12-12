#!/usr/bin/env python3
"""Convert LMMS .xpf instrument presets to Riffmancer synth-preset JSON.

An .xpf file is XML (an LMMS "instrumenttracksettings" document). This
script maps the parts that have a Riffmancer equivalent — oscillator
wave/detune, volume envelope, filter cutoff/resonance/envelope, and
effect-chain hints — onto the SynthPatch fields used by
frontend/src/beatmaker/genres/types.ts. Everything else (arpeggiator,
chord creator, LADSPA plugin internals, wavetables) is reported under
"_unmapped" so a human can hand-tune the rest.

Usage:
    python3 tools/xpf-convert.py preset.xpf [more.xpf ...] > presets.json
    python3 tools/xpf-convert.py --ts preset.xpf   # patch('Name', {...}) lines

Presets can be downloaded from the LMMS sharing platform at
https://lmms.io/lsp/<id>/download. Check each preset's license on its
page before shipping converted parameters (the platform mixes CC0 and
CC-BY uploads); this tool only converts files you already have.

Standard library only. No network access.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

# LMMS oscillator wave types (TripleOscillator / instrument wave enum).
WAVE_TYPES = {
    0: "sine",
    1: "triangle",
    2: "sawtooth",
    3: "square",
    4: "sawtooth",  # Moog-style saw
    5: "sawtooth",  # exponential wave, closest match
}

FAT_WAVES = {"sawtooth": "fatsawtooth", "square": "fatsquare", "triangle": "fattriangle"}

# Effect-name hints from the .xpf fxchain -> SynthPatch effect amounts.
FX_HINTS = [
    (("distort", "overdrive", "waveshaper", "amp"), "drive", 0.4),
    (("chorus", "flanger", "phaser"), "chorus", 0.5),
    (("delay", "echo"), "delay", 0.35),
    (("reverb",), "reverb", 0.45),
]


def _float(attrs: dict, key: str, default: float = 0.0) -> float:
    try:
        return float(attrs.get(key, default))
    except (TypeError, ValueError):
        return default


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def convert(path: Path) -> dict:
    root = ET.parse(path).getroot()
    if root.tag != "lmms-project":
        raise ValueError(f"{path}: not an LMMS preset (root element <{root.tag}>)")

    settings = root.find(".//instrumenttracksettings")
    track = root.find(".//instrumenttrack")
    instrument = root.find(".//instrument")
    unmapped: list[str] = []

    name = (settings.get("name") if settings is not None else None) or path.stem
    instrument_name = instrument.get("name") if instrument is not None else "unknown"

    patch: dict = {
        "name": name,
        "wave": "sawtooth",
        "spread": 20,
        "octave": 0,
        "attack": 0.005,
        "decay": 0.2,
        "sustain": 0.6,
        "release": 0.3,
        "cutoff": 2400,
        "resonance": 1,
        "filterEnv": 1.5,
        "filterDecay": 0.25,
        "drive": 0,
        "chorus": 0,
        "delay": 0,
        "reverb": 0.15,
        "glide": 0,
        "volume": -10,
    }

    # --- Oscillators (TripleOscillator is the common case) ---
    triple = root.find(".//tripleoscillator")
    if triple is not None:
        oscs = []
        for i in range(3):
            vol = _float(triple.attrib, f"vol{i}")
            if vol <= 0:
                continue
            oscs.append(
                {
                    "vol": vol,
                    "wave": int(_float(triple.attrib, f"wavetype{i}")),
                    "coarse": _float(triple.attrib, f"coarse{i}"),  # semitones
                    "fine": max(
                        abs(_float(triple.attrib, f"finel{i}")),
                        abs(_float(triple.attrib, f"finer{i}")),
                    ),  # cents
                }
            )
        if oscs:
            main = max(oscs, key=lambda osc: osc["vol"])
            wave = WAVE_TYPES.get(main["wave"])
            if wave is None:
                unmapped.append(f"oscillator wave type {main['wave']} (noise/user wave) approximated as sawtooth")
                wave = "sawtooth"
            spread = max(osc["fine"] for osc in oscs)
            # Several detuned oscillators of one wave -> the "fat" stacked wave.
            if len(oscs) > 1 and spread >= 3 and wave in FAT_WAVES:
                patch["wave"] = FAT_WAVES[wave]
                patch["spread"] = round(_clamp(spread, 3, 100))
            else:
                patch["wave"] = wave
            patch["octave"] = int(round(main["coarse"] / 12))
            sub = [osc for osc in oscs if osc["coarse"] <= main["coarse"] - 12]
            if sub:
                unmapped.append("sub-oscillator an octave+ below the main oscillator (no Riffmancer equivalent)")
    elif instrument_name not in ("tripleoscillator",):
        unmapped.append(
            f"instrument '{instrument_name}' has no direct oscillator mapping; wave/octave are defaults to hand-tune"
        )

    # --- Volume envelope (elvol) ---
    elvol = root.find(".//elvol")
    if elvol is not None and _float(elvol.attrib, "amt") > 0:
        patch["attack"] = round(_clamp(_float(elvol.attrib, "att"), 0.001, 4), 4)
        patch["decay"] = round(_clamp(_float(elvol.attrib, "dec"), 0.01, 8), 4)
        patch["sustain"] = round(_clamp(_float(elvol.attrib, "sustain"), 0, 1), 3)
        patch["release"] = round(_clamp(_float(elvol.attrib, "rel"), 0.01, 8), 4)
        if _float(elvol.attrib, "hold") > 0:
            unmapped.append("envelope hold stage (Riffmancer envelopes are ADSR only)")

    # --- Filter (eldata) and filter envelope (elcut) ---
    eldata = root.find(".//eldata")
    if eldata is not None and _float(eldata.attrib, "fwet") > 0:
        patch["cutoff"] = round(_clamp(_float(eldata.attrib, "fcut", 2400), 40, 18000))
        # LMMS resonance is 0-1; Tone.js filter Q is roughly 0.5-20.
        patch["resonance"] = round(_clamp(0.5 + _float(eldata.attrib, "fres") * 14, 0.5, 20), 2)
        if int(_float(eldata.attrib, "ftype")) != 0:
            unmapped.append("non-lowpass filter type approximated as low-pass")
    elcut = root.find(".//elcut")
    if elcut is not None and _float(elcut.attrib, "amt") != 0:
        # LMMS cutoff-envelope amount -1..1 -> octaves the filter opens.
        patch["filterEnv"] = round(_clamp(_float(elcut.attrib, "amt") * 4, -4, 6), 2)
        patch["filterDecay"] = round(_clamp(_float(elcut.attrib, "dec"), 0.01, 4), 4)

    # --- Effect chain hints ---
    for effect in root.iter("effect"):
        label = (effect.get("name") or "").lower()
        for needles, field, amount in FX_HINTS:
            if any(needle in label for needle in needles):
                patch[field] = max(patch[field], amount)
                break
        else:
            if label:
                unmapped.append(f"effect '{effect.get('name')}' not mapped")

    # --- Track volume (0-200 in LMMS, 100 = unity) -> dB ---
    if track is not None:
        vol = _float(track.attrib, "vol", 100)
        if vol > 0:
            patch["volume"] = round(_clamp(20 * math.log10(vol / 100) - 10, -30, 0), 1)

    result = {"source": {"file": path.name, "instrument": instrument_name}, "patch": patch}
    if unmapped:
        result["_unmapped"] = unmapped
    return result


def to_typescript(converted: dict) -> str:
    patch = dict(converted["patch"])
    name = patch.pop("name")
    fields = ", ".join(f"{key}: {json.dumps(value)}" for key, value in patch.items())
    lines = [f"patch({json.dumps(name)}, {{ {fields} }})"]
    for note in converted.get("_unmapped", []):
        lines.append(f"// hand-tune: {note}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("files", nargs="+", type=Path, help=".xpf preset files to convert")
    parser.add_argument("--ts", action="store_true", help="emit patch(...) TypeScript instead of JSON")
    args = parser.parse_args(argv)

    converted = []
    for path in args.files:
        try:
            converted.append(convert(path))
        except (ET.ParseError, ValueError, OSError) as error:
            print(f"error: {error}", file=sys.stderr)
            return 1

    if args.ts:
        print("\n".join(to_typescript(item) for item in converted))
    else:
        print(json.dumps(converted, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
