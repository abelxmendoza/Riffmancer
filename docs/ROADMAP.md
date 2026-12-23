# Roadmap

## Beat Maker

MIDI keyboard beat making for people without production knowledge.

Status: first version complete. It includes genre presets (post punk, metal, punk, drum & bass, reggaeton, boom bap, house), band mode with chord-following drums and bass, scale lock, drum pads, an editable drum grid with variations, fills and capture, a synthesizer, a mixer, and audio recording.

Next ideas: song sections (intro/verse/chorus) and song arrangement, a loop recorder for synth melodies, MIDI file export, sample-based drum kits, and more genres.


## Slice 1 — Audio workstation foundation

Import and validate songs, persist a project library, display metadata, and provide waveform playback and seeking.

Status: complete.

## Slice 2 — Stem separation

Run Demucs as a cancellable background job, retain job progress, and mix four independently controlled stems.

Status: complete for persisted asynchronous jobs, restart interruption recovery, synchronized playback, controls, and downloads. Cancellation is deferred; closing the app records active work as interrupted on the next start.

## Rehearsal practice loop

Status: verified for backend-authoritative loops and markers, optimistic revision conflicts, queued local tempo/key/chord/section analysis, one coordinated project transport, `0.5x`–`1.5x` speed, linked experimental pitch, metronome/count-in, microphone tuner lifecycle, vocal overdubs, and take comparison.

## Suno vocal replacement workflow

Status: in progress. Riffmancer already links honestly to Suno, imports downloaded audio, separates a vocals stem locally, mutes/solos synchronized stems, extracts timed lyrics when the optional local model is installed, and records aligned vocal overdubs. The next product slice turns those pieces into one guided **Suno song → remove original vocal → karaoke → record my vocal** flow with readiness checks and a simpler handoff.

## Slice 3 — Bass transcription

Transcribe isolated bass to time-linked, confidence-bearing notes and editable MIDI.

## Slice 4 — Playable tablature

Optimize fretboard positions for playability, alternate tunings, and musician corrections.

## Slice 5 — Band rehearsal export

Package stems, tempo/section charts, corrected tabs, MIDI, and MusicXML for rehearsal.
