# Riffmancer trailer

The Riffmancer trailer. The one on the landing page (`frontend/public/trailer/riffmancer-trailer.mp4`) is v5-claude-torque: "One hook. Six genres." It is the v2 "One More Take" cut with v3's 3D Learn Road re-themed per genre (v4), intercut with Torque's (Muse) garage-rehearsal footage of a bass player. `v5-claude-torque/EDIT-LIST.md` lists every shot and its source time; `v5-claude-torque/source/` renders the Learn Road and export-card scenes. Torque's source clips are not in the repo.

`v2-claude/source/` has the exact code used to build it, and `versions.json` has its scene timings. "One More Take": one song in six genres, each a take. A raw vocal gets cleaned up in Sing mode, then every genre sings the same line, in that genre's app colours.

## Rebuild v2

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
