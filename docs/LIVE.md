# Live Mode — garage rehearsal

Live Mode (`#/live`) is the rehearsal screen: your own songs as a setlist,
your part muted, Riffmancer playing the rest of the band while you perform
over it. It exists for practicing live performances at home — big type you
can read across the garage, count-in before every song, and a section loop
for drilling the hard part.

## How it works

1. Import a song in **Stem Lab** and separate it (vocals / drums / bass / other).
2. In **Live**, add separated songs to the setlist. Order them with ↑/↓.
3. Mute the stem you play ("You play this"). Set the song's tempo and key
   label yourself — Riffmancer does not detect them from stems yet, so it
   never pretends to. Tempo drives the count-in and click track.
4. Press play (or Space). You get a count-in (default one bar), then the
   band starts on the beat. When the song ends, the next setlist song loads
   and counts in automatically.

## Controls

- **Space** play/pause · **←/→** previous/next song · **L** section loop · **C** click track
- **Section loop:** play to the section, tap **Set A**, play to its end, tap
  **Set B**, turn the loop on. It wraps until you turn it off.
- **Click track:** metronome clicks on the beat grid from song start, accent
  on each bar. Assumes the song starts on a downbeat at your set tempo.
- **Stem controls:** mute/solo/volume per stem, saved per song in the setlist.
- **Fret:** "play", "next song", "loop this section", "mute the bass",
  "click on", "count in 8" all work on the Live page.

The setlist (order, per-song stem settings, tempo, loop) saves in the
browser's local storage. Nothing is uploaded.

## Live input

The **Your instrument** panel monitors a real bass or microphone through
Riffmancer while the band plays: pick the input device (audio interface),
choose a bass preset (clean/drive) or a Studio vocal preset, set gain, and
play. Use headphones — monitoring through speakers next to an open mic or a
loud bass will feed back, and the panel warns until you confirm headphones.
The latency readout is an estimate from the browser's reported output/base
latency, not a measurement.

## Honest limits

- Tempo/key are manual. Wrong tempo = click drifts from the song.
- The click grid starts at song position 0; songs with pickup intros need
  the loop/seek to line up by ear.
- Stem quality is Demucs quality: bleed between stems is normal.

## Effects rack (Phase D)

`frontend/src/fx/params.ts` (audio-free parameters + presets) and
`frontend/src/fx/engine/nodes.ts` (Tone.js nodes). Faust-to-WASM was
considered and rejected for now: no faust toolchain here, and
`@grame/faustwasm` is ~34 MB of in-browser DSP compiler — too heavy for
a local-first app. The parameter interface is the seam a Faust node
would occupy later.

- **Acid ladder** — saturation into two cascaded 24 dB lowpass stages
  (4 poles) with resonance up to Q14 and an envelope follower sweeping
  cutoff up to 3 octaves. Wired into the Beat Maker bass synth
  (`SynthPatch.acid`; EBM acid bass uses 0.85) and the live Industrial
  bass preset. A/B difference: bypassed, the EBM bass is a plain saw
  through its filter envelope; engaged, each note's attack squelches —
  resonant peak riding the envelope, harmonics folding as it closes.
- **Gated reverb send** — reverb (decay up to 2.4 s, 22 ms pre-delay)
  through a gate at −30 dB, so the room blooms then chops. Mic
  monitoring slider in the input panel; FX bypass kills the send.
- **Drive stage** — high-pass tighten (110 Hz) → 4x-oversampled
  distortion → cab low-pass (4.2 kHz), blended 65% against clean dry so
  industrial bass keeps its fundamental. Metal vocal preset parameters
  exist in `fx/params.ts` for Studio use.

CPU: node budgets are small (acid 7, gated reverb 5, drive 6 Web Audio
nodes; distortion oversampling is the main cost). Not measured in a
browser here — Abel: watch for crackle with Industrial bass + gated
reverb + stems together; that combination is the worst case.
