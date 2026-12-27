#!/usr/bin/env bash
# Builds Riffmancer trailer v3 (Antigravity): 100% self-contained from repo sample stems.
# Usage: bash marketing/trailers/v3-antigravity/source/build.sh <workDir> <sampleDir> <out.mp4>
set -euo pipefail

W="$1"
SAMPLE="$2"
OUT="$3"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT_DIR="$(dirname "$OUT")"

mkdir -p "$W/frames" "$OUT_DIR"

echo "[1/4] Mixing real Borrowed Voice stems + SFX & exporting songData.js..."
python3 "$HERE/mix.py" "$SAMPLE" "$W/audio.wav" "$HERE/songData.js"

if [[ "${SKIP_RENDER:-0}" != "1" ]]; then
  echo "[2/4] Rendering 1920x1080 30fps frames via headless Chrome CDP..."
  node "$HERE/render.mjs" "$W/frames" 30
else
  echo "[2/4] Using pre-rendered frames in $W/frames (SKIP_RENDER=1)"
fi

V="scale=1920:1080:flags=lanczos:in_range=full:out_range=tv,fps=30,format=yuv420p,setsar=1"
ENC=(-c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -an)

echo "[3/4] Encoding scene segments..."
for s in hook split sing_key learn_road fret_genres own_it end; do
  ffmpeg -v error -y -framerate 30 -i "$W/frames/$s/%04d.jpg" -vf "$V" "${ENC[@]}" "$W/seg-$s.mp4"
done

echo "[4/4] Assembling 36.0s beat-synced xfade timeline, poster & contact sheet..."
# Exact offsets (0.25s crossfades, total = 36.00s):
#   4.95 -> 4.70 (+5.05 -> 9.50) -> (+6.05 -> 15.30) -> (+7.25 -> 22.30)
#   -> (+6.05 -> 28.10) -> (+3.85 -> 31.70) -> (+4.30 = 36.00s)
ffmpeg -v error -y \
  -i "$W/seg-hook.mp4" \
  -i "$W/seg-split.mp4" \
  -i "$W/seg-sing_key.mp4" \
  -i "$W/seg-learn_road.mp4" \
  -i "$W/seg-fret_genres.mp4" \
  -i "$W/seg-own_it.mp4" \
  -i "$W/seg-end.mp4" \
  -i "$W/audio.wav" \
  -filter_complex "\
[0:v][1:v]xfade=transition=fade:duration=0.25:offset=4.70[v01];\
[v01][2:v]xfade=transition=fade:duration=0.25:offset=9.50[v02];\
[v02][3:v]xfade=transition=fade:duration=0.25:offset=15.30[v03];\
[v03][4:v]xfade=transition=fade:duration=0.25:offset=22.30[v04];\
[v04][5:v]xfade=transition=fade:duration=0.25:offset=28.10[v05];\
[v05][6:v]xfade=transition=fade:duration=0.25:offset=31.70,format=yuv420p[vout]" \
  -map "[vout]" -map 7:a \
  -c:v libx264 -preset slow -crf 19 -maxrate 3600k -bufsize 7200k -pix_fmt yuv420p \
  -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 192k -ar 48000 -ac 2 \
  -t 36.0 -movflags +faststart "$OUT"

ffmpeg -v error -y -ss 33.8 -i "$OUT" -frames:v 1 -q:v 2 "$OUT_DIR/poster.jpg"
ffmpeg -v error -y -i "$OUT" -vf "fps=1/2,scale=320:-1,tile=6x3" -frames:v 1 -q:v 3 "$OUT_DIR/contact-sheet.jpg"

ls -lh "$OUT" "$OUT_DIR/poster.jpg" "$OUT_DIR/contact-sheet.jpg"
echo "Done: $OUT"
