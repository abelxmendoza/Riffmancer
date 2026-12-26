# Riffmancer trailer iterations

Every trailer version lives here so we can compare them and pick the parts we like.

Each version folder has `riffmancer-trailer.mp4`, `poster.jpg`, `contact-sheet.jpg` (one frame every 2 s) and, for generated cuts, `source/` with the exact code used to build it. `versions.json` lists each version with its scene timings.

| Version | Made with | Status | What it is |
| --- | --- | --- | --- |
| [v2-claude](v2-claude/) | Claude | candidate | "One More Take": one song in six genres, each a take. A raw vocal gets cleaned up in Sing mode, then every genre sings the same line, in that genre's app colours |
| [v1-claude](v1-claude/) | Claude | dropped | AI writes the song → take the AI singer out → sing, learn, play it → Fret makes new ones → "Make the AI song yours" |

## Rebuild v2

The v2 music was made in Suno for the trailer, so the audio and the finished video stay out of the repo (the repo only carries the sample song). The video is kept in the project files.

1. Run the app (`npm run dev -- --port 5179` in `frontend`).
2. Put the takes in a folder as WAV: `metal-inst`, `metal-vox` (the metal take split into instrumental and vocals), `raw` (a rough copy of the vocal: mono, band-limited, a little room noise), `postpunk`, `dnb`, `punk`, `reggaeton`, `darkwave`. Put the Sing-mode files in `$MEDIA`: `One More Take - Vocals.wav`, `- Instrumental.wav`, `- Lyrics.txt`, plus each genre take named `One More Take (Genre).wav`.
3. Capture the footage (`FOOTAGE=<dir> MEDIA=<dir>`):
   - `MIC=<raw.wav> node source/capture.cjs studio blood`
   - `SONG="One More Take (Post Punk).wav" VIS=Oscilloscope COL=Coldwave SEEK=17 NAME=postpunk node source/capture.cjs player coldwave`
   - `SONG="One More Take (Drum and Bass).wav" VIS=Hyperspace COL="Neon Rave" SEEK=10 NAME=dnb node source/capture.cjs player neon`
   - `GENRE=Punk NAME=punk node source/capture.cjs drums riot`
   - `SONG="One More Take (Reggaeton).wav" VIS=Spectrum COL=Fuego SEEK=16 NAME=reggaeton node source/capture.cjs player fuego`
4. `bash source/build.sh <workDir> <footageDir> <audioDir> <out.mp4>`

## Rebuild v1

1. Run the app (`npm run dev -- --port 5179` in `frontend`).
2. Capture the footage: `node source/capture.cjs sing`, then `learn` and `live` (frames go to `source/foot/`, or to `$FOOTAGE` if set).
3. `bash source/build.sh <workDir> <footageDir> <out.mp4>`

Needs Node with Playwright (Chromium) and ffmpeg. The motion-graphics scenes are HTML/CSS in `source/trailer.html`; edit text or timing there. The soundtrack is the "Borrowed Voice" sample song in `frontend/public/sample`, with its lead vocal muted from 0:07 to 0:15 to match the "take the AI singer out" scene.
