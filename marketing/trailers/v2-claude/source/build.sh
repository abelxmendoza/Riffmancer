#!/usr/bin/env bash
# Builds the Riffmancer trailer v2 ("One More Take"): motion-graphics scenes (render.js) intercut with
# real app footage, over one song sung in six genres. Each genre is a "take" and the cuts land on its
# "Make it mine, make it loud" line.
# Usage: build.sh <workDir> <footageDir> <audioDir> <out.mp4>
#   footageDir holds studio/ postpunk/ dnb/ punk/ reggaeton/ (capture.cjs output: .jpg frames + times.json).
#   audioDir holds the takes as WAV: metal-inst, metal-vox, raw (the rough vocal), postpunk, dnb, punk,
#   reggaeton, darkwave. They are not in the repo (see README).
set -euo pipefail
W="$1"; F="$2"; A="$3"; OUT="$4"
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$W"
[ -d "$W/frames/end" ] || node "$HERE/render.js" "$W/frames" 30

V="scale=1920:1080:flags=lanczos,fps=30,format=yuv420p,setsar=1"
enc=(-c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -an)

scene() { ffmpeg -v error -y -framerate 30 -i "$W/frames/$1/%04d.jpg" -vf "$V" "${enc[@]}" "$W/seg-$1.mp4"; }

# footage <name> <clip> <start> <dur> <overlayPng> [extra filter] [fade-in seconds]
footage() {
  local name=$1 clip=$2 start=$3 dur=$4 lt=$5 extra=${6:-null} fin=${7:-0}
  python3 - "$F/$clip" "$W/$name.txt" <<'PY'
import json, sys
d, out = sys.argv[1], sys.argv[2]
t = json.load(open(d + '/times.json'))
with open(out, 'w') as f:
    for (n, s), (_, s2) in zip(t, t[1:]):
        f.write(f"file '{d}/{n}'\nduration {s2 - s:.4f}\n")
    f.write(f"file '{d}/{t[-1][0]}'\n")
PY
  local fo; fo=$(echo "$dur - 0.35" | bc)
  local n; n=$(python3 -c "print(round($dur*30))")
  local vin="null"; [ "$fin" != "0" ] && vin="fade=t=in:st=0:d=$fin"
  ffmpeg -v error -y -f concat -safe 0 -i "$W/$name.txt" -loop 1 -t "$dur" -i "$W/frames/$lt.png" -filter_complex \
    "[0:v]fps=30,trim=start=$start:duration=$dur,setpts=PTS-STARTPTS,$extra,$V,tpad=stop_mode=clone:stop_duration=0.2,$vin[v];[1:v]format=rgba,fade=t=in:st=0.1:d=0.2:alpha=1,fade=t=out:st=$fo:d=0.3:alpha=1[o];[v][o]overlay=0:0,format=yuv420p" \
    -frames:v "$n" "${enc[@]}" "$W/seg-$name.mp4"
}

ZOOM="scale=3072:1728,crop=1920:1080:'1152-60*t/4.5':'648-30*t/4.5'"
scene hook                                                     #  0.00 -  6.00  metal, full mix
scene split                                                    #  6.00 -  8.50  metal, singer muted
footage sing      studio    9.4   5.0    lt1 null 0.2          #  8.50 - 13.50  raw take on the mic
footage clean     studio    19.0  4.5    lt2 "$ZOOM"           # 13.50 - 18.00  Cut the noise
footage postpunk  postpunk  0.5   3.2    s2  null              # 18.00 - 21.20
footage dnb       dnb       0.3   4.2    s3  null              # 21.20 - 25.40
footage punk      punk      0.5   2.5667 s4  null              # 25.40 - 27.97
footage reggaeton reggaeton 0.5   2.5333 s5  null  # 27.97 - 30.50
scene fret                                                     # 30.50 - 36.00  darkwave
scene end                                                      # 36.00 - 45.00

: > "$W/list.txt"
for s in hook split sing clean postpunk dnb punk reggaeton fret end; do echo "file '$W/seg-$s.mp4'" >> "$W/list.txt"; done
ffmpeg -v error -y -f concat -safe 0 -i "$W/list.txt" -c copy "$W/video.mp4"

# Soundtrack. seg <file> <songStart> <dur> <at> [gain dB] [fade in] [fade out]
python3 - "$A" "$W/audio.wav" <<'PY'
import subprocess, sys
A, out = sys.argv[1], sys.argv[2]
segs = [
  # metal: one continuous take, the singer muted, then a raw take, then cleaned up
  ('metal-inst', 9.5, 18.0, 0.0, 0, 0.3, 0.02),
  ('metal-vox',  9.5,  6.95, 0.0, 0, 0.3, 0.12),   # muted after "...static bite"
  ('raw',       17.9,  5.6, 8.4, 5, 0.05, 0.08),   # "Count it off, one more take tonight", rough and dry
  ('metal-vox', 23.0,  4.5, 13.5, 0, 0.05, 0.02),  # the same singer, cleaned up: "Make it mine, make it loud"
  # the other takes, each cut on its "Make it mine, make it loud"
  ('postpunk',  19.25, 3.2,    18.0,   0, 0.01, 0.02),
  ('dnb',       10.75, 4.2,    21.2,   0, 0.01, 0.02),
  ('punk',      19.5,  2.5667, 25.4,   0, 0.01, 0.02),
  ('reggaeton', 18.3,  2.5333, 27.9667, 0, 0.01, 0.02),
  ('darkwave',   9.0, 14.5,    30.5,   0, 0.01, 2.0),
]
args, fl, labels = ['ffmpeg', '-v', 'error', '-y'], [], []
for i, (f, s, d, at, g, fi, fo) in enumerate(segs):
    args += ['-i', f'{A}/{f}.wav']
    fl.append(f"[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim={s}:{s+d},asetpts=PTS-STARTPTS,volume={g}dB,"
              f"afade=t=in:st=0:d={fi},afade=t=out:st={d-fo:.4f}:d={fo},adelay={int(round(at*1000))}|{int(round(at*1000))}[a{i}]")
    labels.append(f'[a{i}]')
fl.append(''.join(labels) + f"amix=inputs={len(segs)}:normalize=0,alimiter=limit=0.95,afade=t=in:st=0:d=0.2[a]")
args += ['-filter_complex', ';'.join(fl), '-map', '[a]', '-t', '45', '-c:a', 'pcm_s16le', out]
subprocess.run(args, check=True)
PY

ffmpeg -v error -y -i "$W/video.mp4" -i "$W/audio.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -shortest -movflags +faststart "$OUT"
ffmpeg -v error -y -ss 39 -i "$OUT" -frames:v 1 -q:v 3 "${OUT%.mp4}-poster.jpg"
echo "built $OUT"
