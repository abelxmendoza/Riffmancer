#!/usr/bin/env python3
"""
Real-stem audio mixer + procedural studio SFX + audio-reactive metadata exporter
for Riffmancer trailer v3 (Antigravity).

Uses ONLY the 6 official repo stems of 'Borrowed Voice' (frontend/public/sample/)
plus 100% original numpy/scipy studio SFX — zero missing external WAV files.
Demonstrates real-time audio proof:
  - 0:00.0 - 0:06.35: Full 6-stem mix (Verse 1)
  - 0:06.35 - 0:09.50: Lead vocal ACTUALLY MUTED in real time on mixer click!
  - 0:09.50 - 0:15.30: Pre-Chorus with real -2 semitone key-shift preview (drums UNTOUCHED!)
                       + raw->studio vocal cleanup shimmer
  - 0:15.30 - 0:22.30: Full Chorus ('Give me that borrowed voice / I'll wear it till it tears')
                       with real Bass/Guitar solo boost for the 3D Learn Road
  - 0:22.30 - 0:28.10: Chorus pt. 2 ('Give me that borrowed voice / I'll give it skin and bone')
  - 0:28.10 - 0:31.70: Climax ('It came to me a stranger / It's leaving as my own')
  - 0:31.70 - 0:36.00: Outro chord sustain + warm sub-bloom fade
"""
import json
import os
import subprocess
import sys
import tempfile
import wave
import numpy as np
from scipy.signal import butter, filtfilt

SR = 48000
DUR = 36.0
N = int(SR * DUR)
SAMPLE_DIR = sys.argv[1]
OUT_WAV = sys.argv[2]
OUT_DATA_JS = sys.argv[3]

STEMS = ["drums", "bass", "guitar", "synth", "backing-vocals", "lead-vocals"]


def decode_mp3(path: str) -> np.ndarray:
    cmd = [
        "ffmpeg", "-v", "error", "-i", path,
        "-f", "f32le", "-acodec", "pcm_f32le", "-ar", str(SR), "-ac", "2", "-"
    ]
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)
    return arr


def slice_stem(arr: np.ndarray, t_src: float, dur: float, fi: float = 0.02, fo: float = 0.02) -> np.ndarray:
    i0 = int(round(t_src * SR))
    n = int(round(dur * SR))
    seg = np.zeros((n, 2), dtype=np.float64)
    avail = min(n, max(0, len(arr) - i0))
    if avail > 0:
        seg[:avail] = arr[i0:i0 + avail]
    n_fi = min(n, max(1, int(round(fi * SR))))
    n_fo = min(n, max(1, int(round(fo * SR))))
    seg[:n_fi] *= np.linspace(0.0, 1.0, n_fi)[:, None]
    seg[-n_fo:] *= np.linspace(1.0, 0.0, n_fo)[:, None]
    return seg


def pitch_shift_segment(seg: np.ndarray, semitones: float) -> np.ndarray:
    """High-quality pitch shift at preserved tempo using ffmpeg rubberband/asetrate+atempo."""
    ratio = 2.0 ** (semitones / 12.0)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f_in, \
         tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f_out:
        in_p, out_p = f_in.name, f_out.name
    try:
        pcm = np.int16(np.clip(seg, -1.0, 1.0) * 32767)
        with wave.open(in_p, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        # Shift pitch via asetrate then restore tempo via atempo
        af = f"asetrate={int(round(SR * ratio))},aresample={SR},atempo={1.0 / ratio:.6f}"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", in_p, "-af", af, "-ar", str(SR), "-ac", "2", out_p],
            check=True,
        )
        with wave.open(out_p, "rb") as wf:
            raw = wf.readframes(wf.getnframes())
        shifted = np.frombuffer(raw, dtype=np.int16).reshape(-1, 2).astype(np.float64) / 32768.0
        out = np.zeros_like(seg)
        n = min(len(out), len(shifted))
        out[:n] = shifted[:n]
        return out
    finally:
        for p in (in_p, out_p):
            if os.path.exists(p):
                os.unlink(p)


def bp(sig: np.ndarray, lo: float, hi: float) -> np.ndarray:
    b, a = butter(2, [lo / (SR / 2), min(hi / (SR / 2), 0.98)], btype="band")
    return filtfilt(b, a, sig)


def lp(sig: np.ndarray, cutoff: float) -> np.ndarray:
    b, a = butter(2, min(cutoff / (SR / 2), 0.98), btype="low")
    return filtfilt(b, a, sig)


print("Decoding 6 Borrowed Voice stems...")
stems = {name: decode_mp3(os.path.join(SAMPLE_DIR, f"{name}.mp3")) for name in STEMS}

mix = np.zeros((N, 2), dtype=np.float64)


def place(t_dst: float, seg: np.ndarray, gain: float = 1.0):
    i0 = int(round(t_dst * SR))
    n = min(len(seg), N - i0)
    if n > 0:
        mix[i0:i0 + n] += seg[:n] * gain


# 1. HOOK + SPLIT (0.00s -> 9.65s): Verse 1 starting at 15.16s ("I heard my name in a stranger's mouth...")
#    Band plays continuously 0.00 -> 9.65s; Lead vocals play 0.00 -> 6.35s then MUTE HARD at 6.35s!
for name in ["drums", "bass", "guitar", "synth", "backing-vocals"]:
    place(0.0, slice_stem(stems[name], 15.16, 9.75, fi=0.20, fo=0.18), 0.88)
place(0.0, slice_stem(stems["lead-vocals"], 15.16, 6.35, fi=0.20, fo=0.06), 0.96)

# 2. SING + KEY CHANGE + CLEANUP (9.50s -> 15.45s): Pre-Chorus 36.45s -> 42.40s
#    ("A little rough, a little late / But every mark was mine to make")
#    - 9.50 -> 11.50: original key, dry/lo-fi band-limited raw vocal
#    - 11.50 -> 13.45: pitched DOWN -2 semitones on bass/guitar/synth while DRUMS STAY UNTOUCHED!
#    - 13.45 -> 15.45: back to original key with gleaming cleaned studio vocal into Chorus!
place(9.50, slice_stem(stems["drums"], 36.45, 5.95, fi=0.12, fo=0.12), 0.92)
for name in ["bass", "guitar", "synth"]:
    place(9.50, slice_stem(stems[name], 36.45, 2.05, fi=0.12, fo=0.06), 0.88)
    shifted = pitch_shift_segment(slice_stem(stems[name], 38.45, 2.05, fi=0.05, fo=0.06), -2.0)
    place(11.48, shifted, 0.92)
    place(13.45, slice_stem(stems[name], 40.40, 2.00, fi=0.06, fo=0.12), 0.92)

# Raw/lo-fi vocal (band-limited 450-3200Hz) -> cleaned crisp studio vocal at 13.45s!
raw_v = slice_stem(stems["lead-vocals"], 36.45, 4.00, fi=0.10, fo=0.06)
raw_mono = np.mean(raw_v, axis=1)
raw_lofi = bp(raw_mono, 450, 3200) * 1.15
place(9.50, np.stack([raw_lofi, raw_lofi], axis=1), 0.85)
place(13.45, slice_stem(stems["lead-vocals"], 40.40, 2.00, fi=0.05, fo=0.10), 1.02)

# 3. 3D LEARN ROAD — CHORUS EXPLOSION (15.30s -> 22.45s): 43.80s -> 50.95s
#    ("Give me that borrowed voice / I'll wear it till it tears / Turn up the beautiful noise")
for name in STEMS:
    g = 1.08 if name in ("bass", "guitar", "drums") else 0.92
    place(15.30, slice_stem(stems[name], 43.80, 7.15, fi=0.10, fo=0.14), g)

# 4. FRET + 6 GENRES — CHORUS PT 2 (22.30s -> 28.25s): 58.45s -> 64.40s
#    ("Give me that borrowed voice / I'll give it skin and bone")
for name in STEMS:
    g = 0.98 if name == "drums" else 0.92
    place(22.30, slice_stem(stems[name], 58.45, 5.95, fi=0.12, fo=0.14), g)

# 5. OWN IT + END CARD (28.10s -> 36.00s): 65.85s -> 73.75s
#    ("It came to me a stranger / It's leaving as my own" -> soaring outro fade)
for name in STEMS:
    place(28.10, slice_stem(stems[name], 65.85, 7.90, fi=0.12, fo=2.10), 0.96)

# === PROCEDURAL STUDIO SFX LAYER ===
rng = np.random.default_rng(7)


def add_sfx(t0: float, sig: np.ndarray, gain: float = 1.0):
    i0 = int(round(t0 * SR))
    n = min(len(sig), N - i0)
    if n > 0:
        if sig.ndim == 1:
            mix[i0:i0 + n, 0] += sig[:n] * gain
            mix[i0:i0 + n, 1] += sig[:n] * gain
        else:
            mix[i0:i0 + n] += sig[:n] * gain


def click(t0: float, freq: float = 1400.0, gain: float = 0.22):
    t = np.linspace(0, 0.045, int(SR * 0.045), endpoint=False)
    s = np.sin(2 * np.pi * freq * t) * np.exp(-t * 120) + bp(rng.standard_normal(len(t)), 1500, 6000) * np.exp(-t * 190) * 0.45
    add_sfx(t0, s, gain)


def sub_drop(t0: float, freq: float = 54.0, gain: float = 0.34):
    t = np.linspace(0, 0.9, int(SR * 0.9), endpoint=False)
    f = freq + 75 * np.exp(-t * 16)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 3.8) * np.minimum(1.0, t / 0.005)
    add_sfx(t0, s, gain)


def riser(t0: float, dur: float = 1.1, gain: float = 0.20):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    env = (t / dur) ** 2.4
    noise = bp(rng.standard_normal(len(t)), 600, 4200) * env
    add_sfx(t0, noise, gain)


def shimmer(t0: float, gain: float = 0.14):
    t = np.linspace(0, 1.0, int(SR * 1.0), endpoint=False)
    s = sum(np.sin(2 * np.pi * f * t) * np.exp(-t * 3.8) for f in (587.33, 880.0, 1174.66, 1760.0)) * 0.25
    add_sfx(t0, s, gain)


# Precision SFX cues aligned to visual events
sub_drop(3.35, 50, 0.28)        # "BUT IT ISN'T YOURS. NOT YET."
click(6.34, 920, 0.30)          # MUTE Lead Vocals click!
click(11.48, 1280, 0.24)        # Key: -2 st click!
click(13.44, 1520, 0.25)        # Finish my vocal click!
shimmer(13.46, 0.14)            # Studio vocal polish chime
riser(14.35, 0.95, 0.18)        # Riser into 3D Learn Road chorus drop!
sub_drop(15.30, 52, 0.34)       # Chorus explosion drop!
for idx in range(6):            # 6 genre flash clicks in Fret scene
    click(25.1 + idx * 0.45, 1100 + idx * 90, 0.16)
sub_drop(28.10, 56, 0.24)       # "Own it everywhere" hit
sub_drop(31.70, 48, 0.32)       # Emblem end card hit
shimmer(31.76, 0.13)

# Broadcast-clean soft limiting & normalize
peak = np.max(np.abs(mix))
if peak > 0.94:
    mix *= 0.94 / peak
pcm = np.int16(np.clip(mix, -1.0, 1.0) * 32767)
with wave.open(OUT_WAV, "wb") as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SR)
    wf.writeframes(pcm.tobytes())
print(f"Wrote {OUT_WAV} ({DUR}s, peak={peak:.3f})")

# Export real Borrowed Voice chorus notes + 30fps kick energy for 3D Learn Road visuals!
song = json.load(open(os.path.join(SAMPLE_DIR, "song.json")))
# Compute low-passed kick energy per 30fps frame of the chorus window (43.80s -> 51.20s)
drums_chorus = np.mean(slice_stem(stems["drums"], 43.80, 7.50, fi=0.0, fo=0.0), axis=1)
kick_band = lp(drums_chorus, 130.0)
fps = 30
hop = SR // fps
kick_env = []
for f in range(int(7.35 * fps)):
    seg = kick_band[f * hop:(f + 1) * hop]
    kick_env.append(round(float(np.sqrt(np.mean(seg ** 2) + 1e-10)), 4))
max_k = max(kick_env) or 1.0
kick_env = [round(v / max_k, 3) for v in kick_env]

bass_notes = [
    {"t": round(n["start"] - 43.80, 3), "midi": n["midi"]}
    for n in song["parts"]["Bass"]["notes"]
    if 43.80 <= n["start"] <= 51.30
]
guitar_notes = [
    {"t": round(n["start"] - 43.80, 3), "midi": n["midi"]}
    for n in song["parts"]["Guitar"]["notes"]
    if 43.80 <= n["start"] <= 51.30
]

with open(OUT_DATA_JS, "w") as f:
    f.write("window.SONG_DATA = " + json.dumps({
        "bpm": song["bpm"],
        "kick": kick_env,
        "bass": bass_notes,
        "guitar": guitar_notes,
    }) + ";\n")
print(f"Wrote {OUT_DATA_JS} ({len(bass_notes)} bass notes, {len(guitar_notes)} guitar notes, {len(kick_env)} kick frames)")
