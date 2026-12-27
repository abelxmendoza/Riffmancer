# Riffmancer trailers

Compare trailer versions side by side by serving `marketing/trailers/` (or opening `index.html` from a local server):

| Version | Made with | Status | What it is |
| --- | --- | --- | --- |
| [v2-claude](v2-claude/) | Claude | on the landing page | "One More Take" — six genre takes, raw vocal cleaned up (45s) |
| [v3-antigravity](v3-antigravity/) | Antigravity | candidate | 100% repo-reproducible 36s cut with real Borrowed Voice stem muting, audible -2 st key shift (drums untouched), 3D Learn Road driven by real `song.json` notes & kick drum, Fret 6-genre stage, and Live/Suno/DAW handoff |

## Rebuild v3 (Antigravity)

```bash
bash marketing/trailers/v3-antigravity/source/build.sh /tmp/rm-v3 frontend/public/sample marketing/trailers/v3-antigravity/riffmancer-trailer.mp4
```

Requires local Chrome/Chromium, Node 24, Python 3 (`numpy`, `scipy`), and `ffmpeg`. Uses only `frontend/public/sample/` stems — no external audio needed.

## Rebuild v2 (Claude)

The music was made in Suno for the trailer. The finished video is in `frontend/public/trailer/`; the separate song files are not in the repo.

1. Run the app (`npm run dev -- --port 5179` in `frontend`).
2. Put the takes in a folder as WAV: `metal-inst`, `metal-vox` (the metal take split into instrumental and vocals), `raw` (a rough copy of the vocal: mono, band-limited, a little room noise), `postpunk`, `dnb`, `punk`, `reggaeton`, `darkwave`. Put the Sing-mode files in `$MEDIA`: `One More Take - Vocals.wav`, `- Instrumental.wav`, `- Lyrics.txt`, plus each genre take named `One More Take (Genre).wav`.
3. Capture the footage (`FOOTAGE=<dir> MEDIA=<dir>`):
   - `MIC=<raw.wav> node source/capture.cjs studio blood`
   - `SONG="One More Take (Post Punk).wav" VIS=Oscilloscope COL=Coldwave SEEK=17 NAME=postpunk node source/capture.cjs player coldwave`
   - `SONG="One More Take (Drum and Bass).wav" VIS=Hyperspace COL="Neon Rave" SEEK=10 NAME=dnb node source/capture.cjs player neon`
   - `GENRE=Punk NAME=punk node source/capture.cjs drums riot`
   - `SONG="One More Take (Reggaeton).wav" VIS=Spectrum COL=Fuego SEEK=16 NAME=reggaeton node source/capture.cjs player fuego`
4. `bash source/build.sh <workDir> <footageDir> <audioDir> <out.mp4>`
