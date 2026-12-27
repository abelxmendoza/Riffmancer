# Riffmancer Trailer v3 — Antigravity

- **Length:** 36.0s (`1920×1080`, `30 fps`, H.264 `yuv420p` / `bt709`, stereo `48 kHz` AAC, `+faststart`)
- **100% self-contained & reproducible from the repo:** Mixed directly from the 6 official separated stems of `Borrowed Voice` (`frontend/public/sample/`) plus `song.json` real Bass & Guitar chorus notes and real kick-drum envelope — zero missing external WAV files.

## Scene List & Timestamps

| Time | Beat | Visual & Real Audio Proof |
| :--- | :--- | :--- |
| `0:00.0` | **Hook** | Full 6-stem mix of *Borrowed Voice* Verse 1 (*"I heard my name in a stranger's mouth"*). An AI song generator outputs a locked mix in 6s, then shatters into: **"AI CAN MAKE A SONG IN SECONDS. But it isn't yours. Not yet."** |
| `0:04.7` | **Split & Live Mute** | 3D-tilted 5-stem rack. Animated cursor clicks **MUTE** on *Lead Vocals (AI)* at `6.35s` — and `lead-vocals.mp3` **actually drops out of the audio mix** while drums, bass, guitar, and synth keep driving. |
| `0:09.5` | **Sing · Key Shift · Finish** | Pre-Chorus (*"A little rough, a little late / But every mark was mine to make"*). Cursor clicks **Key: -2 st** (`11.5s`) — `bass + guitar + synth` audibly drop 2 semitones while `drums.mp3` stay **untouched**. Then **Finish my vocal** (`13.45s`) snaps the wobbly raw mic pitch curve & lo-fi vocal cleanly into Toxic Green studio polish. |
| `0:15.3` | **3D Learn Road** | Chorus explosion (*"Give me that borrowed voice / I'll wear it till it tears"*). Real-time 3D perspective neon highway driven by **actual `Borrowed Voice` Bass & Guitar notes from `song.json`** racing from the kick-reactive notation-skull horizon (`skull.webp`) into spark bursts at the strike bar, above the unified Dock. |
| `0:22.3` | **Fret & 6 Genres** | Chorus Pt. 2 (*"I'll give it skin and bone"*). Fret writes a brand-new 5-section track live (*Midnight Voltage · 132 BPM · Drop D*) with a 129 BPM step playhead, flashing cleanly across 6 genre palettes (`Post-Punk`, `Metal`, `Drum & Bass`, `Punk`, `Reggaeton`, `Darkwave`) with real riffs/lanes instead of generic visualizers. |
| `0:28.1` | **Own It Everywhere** | Climactic lyric (*"It came to me a stranger / It's leaving as my own"*). Three studio handoff cards: **Live Mode**, **Back to Suno** (vocal stem only), and **Any DAW** (synced WAV + MIDI — plain names only). |
| `0:31.7` | **Hero End Card** | Final soaring chord into the notation-skull emblem (`emblem.png`), **"MAKE THE AI SONG YOURS."**, capability pills, `riffmancer.vercel.app`, and plain rights line. |

## What v3 Does Differently from v2-claude

1. **Shows Riffmancer's newest headline features (`v2-claude` missed both):** Real 3D Learn Road with the kick-reactive singing skull (PR #51) and live Key Shift with drums untouched (PR #50).
2. **Real audio proof on every claim:** Live stem muting, audible `-2 st` pitch-shift with drums untouched, raw lo-fi → studio vocal cleanup, and actual `song.json` notes & real kick energy driving the 3D highway.
3. **Zero generic audio visualizers:** Replaces v2's 15 seconds of oscilloscope/hyperspace/EQ screensavers with real musical controls, step lanes, 3D tablature, and Live/Suno/DAW handoff cards.
4. **100% reproducible right out of the repo:** Runs cleanly with `frontend/public/sample/` (`Borrowed Voice`), bundled OFL fonts (`Archivo Black`, `Inter`, `JetBrains Mono`), and native Node 24 Chrome CDP (`render.mjs`).
