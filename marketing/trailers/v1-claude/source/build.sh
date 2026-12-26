#!/usr/bin/env bash
# Builds the Riffmancer trailer: motion-graphics scenes (render.js) intercut with real app
# footage (frames captured from the running app), over the "Borrowed Voice" sample song.
# Usage: build.sh <workDir> <footageDir> <out.mp4>
#   footageDir holds sing/ learn/ live/, each with numbered .jpg frames and times.json ([file, seconds]).
set -euo pipefail
W="$1"; F="$2"; OUT="$3"
HERE="$(cd "$(dirname "$0")" && pwd)"
SAMPLE="$HERE/../../../../frontend/public/sample"
mkdir -p "$W"
node "$HERE/render.js" "$W/frames" 30

V="scale=1920:1080:flags=lanczos,fps=30,format=yuv420p,setsar=1"
enc=(-c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -an)

scene() { ffmpeg -v error -y -framerate 30 -i "$W/frames/$1/%04d.jpg" -vf "$V" "${enc[@]}" "$W/seg-$1.mp4"; }

# footage <name> <clip> <start> <dur> <overlayPng> [extra filter]
footage() {
  local name=$1 clip=$2 start=$3 dur=$4 lt=$5 extra=${6:-null}
  python3 - "$F/$clip" "$W/$name.txt" <<'PY'
import json, sys
d, out = sys.argv[1], sys.argv[2]
t = json.load(open(d + '/times.json'))
with open(out, 'w') as f:
    for (n, s), (_, s2) in zip(t, t[1:]):
        f.write(f"file '{d}/{n}'\nduration {s2 - s:.4f}\n")
    f.write(f"file '{d}/{t[-1][0]}'\n")
PY
  local fo; fo=$(echo "$dur - 0.8" | bc)
  ffmpeg -v error -y -f concat -safe 0 -i "$W/$name.txt" -loop 1 -t "$dur" -i "$W/frames/$lt.png" -filter_complex \
    "[0:v]fps=30,trim=start=$start:duration=$dur,setpts=PTS-STARTPTS,$extra,$V,fade=t=in:st=0:d=0.25[v];[1:v]format=rgba,fade=t=in:st=0.45:d=0.35:alpha=1,fade=t=out:st=$fo:d=0.35:alpha=1[o];[v][o]overlay=0:0:shortest=1,format=yuv420p" \
    "${enc[@]}" "$W/seg-$name.mp4"
}

scene hook                                   # 0.0  - 6.0
scene split                                  # 6.0  - 10.5
footage sing  sing  5.2 4.5 lt1              # 10.5 - 15.0  (song 39.5 - 44.0)
footage learn learn 0.1 4.0 lt2              # 15.0 - 19.0  (song 44.0 - 48.0)
footage live  live  1.0 3.5 lt3 "scale=2496:1404,crop=1920:1080:54:'200+124*t/3.5'"  # 19.0 - 22.5
scene fret                                   # 22.5 - 29.5
scene control                                # 29.5 - 33.0
scene end                                    # 33.0 - 42.5

: > "$W/list.txt"
for s in hook split sing learn live fret control end; do echo "file '$W/seg-$s.mp4'" >> "$W/list.txt"; done
ffmpeg -v error -y -f concat -safe 0 -i "$W/list.txt" -c copy "$W/video.mp4"

# Soundtrack: the sample song from 0:29. The AI singer drops out when the trailer mutes it (7.0 s)
# and comes back for the chorus (15.0 s).
ffmpeg -v error -y \
  -i "$SAMPLE/lead-vocals.mp3" -i "$SAMPLE/backing-vocals.mp3" -i "$SAMPLE/drums.mp3" \
  -i "$SAMPLE/bass.mp3" -i "$SAMPLE/guitar.mp3" -i "$SAMPLE/synth.mp3" -filter_complex \
  "[0:a]atrim=29:72,asetpts=PTS-STARTPTS,volume='if(lt(t,6.7),1,if(lt(t,7.0),(7.0-t)/0.3,if(lt(t,14.85),0,min(1,(t-14.85)/0.15))))':eval=frame[lv];\
   [1:a]atrim=29:72,asetpts=PTS-STARTPTS[bv];[2:a]atrim=29:72,asetpts=PTS-STARTPTS[dr];[3:a]atrim=29:72,asetpts=PTS-STARTPTS[ba];\
   [4:a]atrim=29:72,asetpts=PTS-STARTPTS[gt];[5:a]atrim=29:72,asetpts=PTS-STARTPTS[sy];\
   [lv][bv][dr][ba][gt][sy]amix=inputs=6:normalize=0,alimiter=limit=0.95,afade=t=in:st=0:d=0.3,afade=t=out:st=40.6:d=1.9[a]" \
  -map "[a]" -t 42.5 -c:a pcm_s16le "$W/audio.wav"

ffmpeg -v error -y -i "$W/video.mp4" -i "$W/audio.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "$OUT"
ffmpeg -v error -y -ss 36 -i "$OUT" -frames:v 1 -q:v 3 "${OUT%.mp4}-poster.jpg"
echo "built $OUT"
