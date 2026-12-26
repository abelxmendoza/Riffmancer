# Riffmancer trailer iterations

Every trailer version lives here so we can compare them and pick the parts we like.

Each version folder has `riffmancer-trailer.mp4`, `poster.jpg`, `contact-sheet.jpg` (one frame every 2 s) and, for generated cuts, `source/` with the exact code used to build it. `versions.json` lists each version with its scene timings.

| Version | Made with | Status | What it is |
| --- | --- | --- | --- |
| [v1-claude](v1-claude/) | Claude | candidate | AI writes the song → take the AI singer out → sing, learn, play it → Fret makes new ones → "Make the AI song yours" |

## Rebuild v1

1. Run the app (`npm run dev -- --port 5179` in `frontend`).
2. Capture the footage: `node source/capture.cjs sing`, then `learn` and `live` (frames go to `source/foot/`, or to `$FOOTAGE` if set).
3. `bash source/build.sh <workDir> <footageDir> <out.mp4>`

Needs Node with Playwright (Chromium) and ffmpeg. The motion-graphics scenes are HTML/CSS in `source/trailer.html`; edit text or timing there. The soundtrack is the "Borrowed Voice" sample song in `frontend/public/sample`, with its lead vocal muted from 0:07 to 0:15 to match the "take the AI singer out" scene.
