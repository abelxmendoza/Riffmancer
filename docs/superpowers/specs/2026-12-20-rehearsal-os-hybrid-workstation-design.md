# Riffmancer Rehearsal OS Hybrid Workstation Design

**Date:** 2026-12-20  
**Status:** Approved  
**Product direction:** Rehearsal OS with native backing-band and focused DAW capabilities, plus explicit external-tool integrations

## Intent

Riffmancer should become the place where a musician turns a finished or generated song into something they can understand, rehearse, reshape, perform, record, and hand to a band. It should keep its existing instant backing-band experience and grow a focused multitrack editor, without trying to reproduce every feature of a mature general-purpose DAW.

The product should use proven open-source components for expensive audio, transcription, notation, and playback work when their licenses and quality fit. It should also acknowledge external creation tools such as Suno and provide clear handoffs to and from them. The result remains recognizably Riffmancer: local-first, instrument-friendly, fast to start, and understandable without production expertise.

## Goals

- Make one continuous workflow from song creation/import through rehearsal and export.
- Preserve the current browser Beat Maker, Fret assistant, project import, waveform playback, Demucs separation, and synchronized stem mixing.
- Make guitar, bass, voice, keyboard, and drum practice first-class rather than treating every user as a producer.
- Provide the backing-band abilities needed to create and rearrange practice material.
- Provide the DAW operations most relevant to rehearsal and musician-led arrangement.
- Let users move work between Riffmancer, Suno, and conventional DAWs using ordinary audio, stem, and MIDI files.
- Keep the core useful without an account, telemetry, or a hosted processing service.
- Present optional models, cloud assistance, and external services honestly.

## Non-goals

- Reproducing every feature of Ableton Live, Logic, BandLab, Soundtrap, or Suno Studio.
- Hosting real-time multi-user collaboration in the initial architecture.
- Supporting VST, AU, or AAX plugins in the browser.
- Scraping Suno or automating its authenticated UI.
- Claiming that stem separation or transcription is perfect.
- Hiding third-party attribution, licensing requirements, or subscription requirements.
- Replacing users' existing DAWs when export and handoff is the better experience.

## Anti-goals

The design has failed if it creates another wall of production controls, makes practice slower than opening the original audio file, requires an account for local work, silently sends audio to a third party, or advertises incomplete model-backed features as working.

## Constraints

- The current application is React/TypeScript/Vite with Tone.js and WaveSurfer on the frontend and FastAPI with filesystem-backed projects on the backend.
- Beat Maker musical decisions remain pure TypeScript; Tone.js stays behind the audio-engine boundary.
- Heavy model dependencies such as Demucs and Basic Pitch remain optional and report availability explicitly.
- The current checkout contains concurrent in-progress tuner, fretboard, recording, and arrangement work. Delivery must preserve those edits and stabilize them before expanding the product.
- Local project sources remain immutable. Derived outputs are versioned and replaceable.
- Browser microphone and MIDI permissions are requested only at the moment the user invokes the corresponding feature.
- External services open through explicit user actions and never receive project audio automatically.

## Initial release topology

The first release is a desktop-local web application:

- Supported release targets are current Chrome and Edge on macOS, Windows, and Linux.
- The React frontend connects only to the FastAPI service running on the same machine. The backend owns project files, model jobs, exports, and authoritative project metadata.
- The local launcher and packaging may be improved later, but the initial architecture does not require an Electron/Tauri wrapper or a hosted Riffmancer account.
- Safari and Firefox are best-effort where browser APIs permit them. Missing Web MIDI or media features must degrade visibly rather than fail silently.
- Mobile layouts remain responsive for the browser-only Beat Maker and future remote-control work, but opening the desktop project library from a phone or tablet is not part of the initial release.
- The backend binds to loopback by default. Exposing it to a LAN requires a separate security design and is not an implicit feature of mobile Performance mode.

## Approaches considered

### 1. Build every capability natively

This provides maximum control and offline operation, but duplicates mature DAW, notation, time-stretching, and model infrastructure. It would delay the musician workflow and increase DSP and compatibility risk.

### 2. Make Riffmancer an external-tool launcher

This is fast to ship, but fragments projects across websites and weakens Riffmancer's identity. It does not deliver a coherent rehearsal workflow or reliable local ownership.

### 3. Hybrid Rehearsal OS — selected

Riffmancer owns the workflow, project model, live backing band, practice experience, focused editing, assistant, recording, and export. It embeds suitable open-source engines behind replaceable interfaces and links to external creation tools through an integrations workspace. This balances speed, differentiation, privacy, and capability.

## Product information architecture

Every selected project opens into a persistent workstation shell:

```text
Project header: title | save state | model/service status | export
Global transport: play | stop | position | loop | tempo | key | count-in | record

CREATE     PRACTICE     MIX     TOOLS
```

### Create

Create contains three views:

1. **Backing Band** — the current genre-driven Beat Maker, MIDI/computer-keyboard input, guitar/bass surfaces, drum pads, scale lock, Fret control, and variation generation.
2. **Arrangement** — song sections, section order, per-part variations, transitions, and an undoable history. A generated variation is always previewed before replacing the active arrangement.
3. **Tracks** — a focused multitrack timeline for recorded takes, generated parts, imported audio, and stems. Initial editing includes move, trim, split, duplicate, loop, fade, gain, mute, solo, pan, and basic automation. It does not initially include third-party plugin hosting or arbitrary routing.

### Practice

Practice is the primary product surface:

1. **Song map** — waveform, detected tempo/key, named sections, chord timeline, and loop regions.
2. **Stem focus** — original or stem playback with presets such as “mute my part,” “solo bass,” and “vocals down.”
3. **Chart** — chords, bass/guitar tablature, standard notation when available, confidence indicators, and musician corrections synchronized to the transport.
4. **Practice controls** — A/B loop, speed, pitch/key, count-in, metronome, and saved practice markers.
5. **Instrument setup** — tuner, tuning selection, input level, input-device choice where the browser permits it, and latency guidance.
6. **Takes** — record microphone or band mix against the active loop, compare takes, rename them, and promote one into the project timeline.

### Mix

Mix provides a channel view for stems, generated parts, and takes. It owns volume, pan, mute/solo, a small curated effect set, master limiting, and export. Advanced sound design remains under Create rather than being duplicated here.

### Tools

Tools makes external and embedded capabilities explicit:

- **Create with Suno** opens `https://suno.com/create` in a new browser tab.
- **Explore Suno Studio** opens `https://suno.com/studio-welcome` and states that Studio access may require a paid Suno plan.
- **Import from Suno** initially means downloading audio or stems from Suno and importing those files into Riffmancer. No API or account connection is implied.
- **Continue in another DAW** exports full mix, individual stems, MIDI, and rehearsal metadata using open formats.
- Additional cards may link BandLab, Soundtrap, or other tools, but each must explain what leaves Riffmancer and what the user must manually import or export.
- Embedded open-source engines appear as capabilities, not as brands the user must learn.

## Interaction design

### Progressive disclosure

The workstation no longer renders every editor in one long page. Each workspace shows the transport and the controls for the current task. Advanced controls open in inspectors or drawers. Recorder and Fret are collapsible docks and never cover primary controls.

### Fret

Fret becomes a workspace-aware command surface. It can navigate, explain, and prepare changes across Create, Practice, and Mix. Mutating commands produce a preview or a concise change summary with undo. Local deterministic commands stay in the browser. Optional cloud answers are visibly labeled before any request is sent.

### Status language

Every capability displays one of these states where relevant:

- Ready locally
- Optional component not installed
- Model download required
- Processing locally
- Cloud-assisted
- External service
- Experimental

The UI never treats a fake provider or fixture as a real model result.

## Project and data model

The existing filesystem project remains the source of truth for imported audio and heavy derived assets. The project manifest becomes versioned and records:

```text
project
  source audio (immutable)
  derived stems (versioned by separation job)
  analysis
    tempo map
    key changes
    sections
    chords
    note transcription
  charts
    corrected notes
    fret positions and tuning
  arrangement
    sections and part variations
  tracks
    generated parts, imported files, promoted takes
  takes
    source, timing, loop context, and ingest state
  practice
    loop regions, markers, preferred speed, count-in
  exports
  provenance
    manual source label such as Suno, recording, or file import
```

Small browser-only settings may live in IndexedDB, but project-critical metadata must be exportable and must not depend only on `localStorage`. All migrations are versioned and tested. Unknown future fields are preserved when practical.

The backend manifest is authoritative when browser cache and filesystem state disagree. Every manifest has a monotonically increasing revision. Browser saves include the revision they read; a stale write is rejected and the UI offers reload or explicit reconciliation instead of silently overwriting newer state. IndexedDB is a cache for UI responsiveness and recoverable drafts, not an alternate project database. Existing manifests remain readable. A migration writes a backup and publishes the upgraded manifest atomically; it does not destructively rewrite source audio or derived assets.

## Processing architecture

### Separation

Keep the replaceable `SeparationProvider` boundary and current single bounded worker. Add provider/model identity and output version to the job metadata. Cancellation can be added later without changing the output contract.

### Analysis

Introduce independent jobs for tempo/beat, key/chord, section, and note transcription. Each job can succeed or fail independently; users can practice with whatever results exist. Results carry confidence and model/version metadata.

### Transcription and notation

Use Basic Pitch as the first transcription provider, preferably on isolated bass or guitar-oriented stems. Keep the provider interface replaceable. Map note events to playable fret positions in Riffmancer-owned logic. Use alphaTab for synchronized tablature/notation if its attribution and MPL requirements are accepted; otherwise use VexFlow for a narrower custom renderer.

### Time and pitch manipulation

Prototype SoundTouchJS AudioWorklets for independent speed and pitch control. Adoption requires an explicit LGPL distribution review and browser-quality testing. A replaceable processing boundary prevents the project format from depending on this library.

The initial supported practice range is 0.5x–1.5x speed and ±6 semitones. Wider ranges may be exposed experimentally after quality testing. If SoundTouchJS is not approved, the first release may ship linked speed/pitch controls only after a permissively licensed or Riffmancer-owned implementation meets the same interface and acceptance tests.

### Audio graph

One project transport owns clock, position, loop, tempo, and count-in state. Beat Maker, stems, tracks, charts, metronome, and recording subscribe to that transport. Views do not create competing clocks. Heavy analysis runs outside the audio rendering thread and outside request handlers.

For supported desktop browsers, transport acceptance targets are:

- stem/chart/metronome drift remains below 20 ms during a ten-minute playback test;
- repeated loop boundaries land within 10 ms of the requested boundary after the first scheduled loop;
- a calibrated microphone take aligns within 20 ms of its intended transport position;
- play, seek, loop, tempo, and key changes never create NaN state, orphaned AudioNodes, or duplicated clocks;
- speed/pitch processing is auditioned with bass, guitar, drums, vocals, and full mixes before being marked ready.

These are product test targets, not claims about every device. When a machine cannot sustain them, the UI reports a performance warning and preserves the recording.

## Recording and monitoring

- The initial take workflow records one selected source at a time: dry microphone input or the Riffmancer band mix.
- Microphone takes are recorded dry and aligned to the project transport so later effects or mixing do not destroy the original performance.
- The musician hears project playback while recording a microphone take. Direct microphone monitoring is off by default to avoid feedback and doubled hardware monitoring.
- A low-latency software-monitor option may be enabled explicitly on supported devices, with a visible latency/feedback warning.
- A short calibration flow measures round-trip offset and stores it per input/output device pair when the browser exposes stable device identifiers.
- Simultaneous isolated microphone and band-mix capture, punch-in recording, and destructive comping are deferred. The project model must not prevent adding them later.

## Focused editor automation

The first multitrack editor supports track-level gain and pan breakpoint envelopes. Users can add, move, and remove envelope points, and every edit participates in undo/history. Clip automation, effect-parameter automation, and recording knob movements in real time are deferred. The manifest names automation targets so later parameters can be added without changing the envelope shape contract.

## Open-source policy

- Prefer permissive or weak-copyleft libraries with clear obligations.
- Record library version, license, attribution, model provenance, and optional runtime size before adoption.
- Keep model and DSP dependencies behind interfaces.
- Do not embed AGPL components such as Essentia.js into a closed distribution without an explicit product licensing decision.
- Do not embed GPL/commercial components such as Rubber Band WASM or GPL ChordSheetJS without an explicit decision.
- Preserve alphaTab attribution unless written permission says otherwise.

Before adopting alphaTab or SoundTouchJS, record a written repository decision covering distribution obligations and attribution placement. Until that decision exists, planning treats alphaTab and SoundTouchJS as conditional. VexFlow remains the permissively licensed notation fallback; time/pitch shipping waits for an approved implementation rather than quietly importing an incompatible dependency.

## Privacy and external services

- Local audio stays local unless the user explicitly uploads or exports it.
- Opening Suno sends no Riffmancer project data.
- Initial Suno integration is link plus file handoff, not OAuth or scraping.
- If a future provider API is added, it requires a separate design covering credentials, scopes, retention, upload confirmation, error recovery, and deletion.
- Optional Fret cloud requests must show that text is leaving the device; project audio is not included by default.

## Responsive and accessible behavior

- Desktop uses visible workspace tabs rather than hamburger-only navigation.
- Mobile defaults to Performance mode: transport, active instrument/chart, loop, tuner, and record.
- Editors with dense timelines or fretboards use horizontal zoom and deliberate touch targets rather than shrinking all controls.
- Recorder and Fret collapse to one dock button each.
- All transport and mixer controls retain accessible names, keyboard operation, visible focus, and state announcements.
- Reduced-motion settings disable nonessential animation while preserving transport feedback.

## Failure and recovery behavior

- Project imports validate media and preserve the original on every downstream failure.
- Long-running jobs persist queued/running/completed/failed/interrupted status and can be retried without duplicating successful outputs.
- Missing optional dependencies explain exactly what to install and leave other workspaces usable.
- Audio permission denial leaves the tuner/recorder stopped and releases every acquired resource.
- Browser refresh restores the active project, workspace, loop, and unsaved arrangement changes where safe.
- External-tool links failing or requiring payment never block local Riffmancer work.

## Export contracts

“Continue in another DAW” creates ordinary files without requiring a Riffmancer plugin:

- full mix and stems as 24-bit, 48 kHz WAV when the source pipeline can provide that quality;
- all exported stems share the same zero point and duration so they line up when dropped into a DAW;
- Standard MIDI File type 1 for tempo map and separate musical parts;
- MusicXML for notation when a corrected chart exists;
- a UTF-8 JSON manifest containing project title, sample rate, tempo map, key, section markers, track labels, source provenance, and relative file paths.

The band rehearsal package is a ZIP with this stable top-level layout:

```text
<project>-rehearsal/
  README.txt
  manifest.json
  mix/
  stems/
  midi/
  charts/
  takes/
```

`README.txt` explains contents in musician language. `manifest.json` is versioned. Optional folders are omitted when no corresponding asset exists. Export never re-encodes the immutable source in place.

## Delivery slices

### Slice 0 — Stabilization

Finish tuner cleanup, resolve the `riff` channel typing, restore a passing frontend suite and production build, preserve current unrelated edits, and feature-flag incomplete surfaces.

### Slice 1 — Workstation shell

Add project/workspace navigation, global transport, collapsible Fret/recorder docks, responsive Performance mode, status badges, and progressive disclosure of existing Beat Maker and Stem Lab features.

### Slice 2 — Practice loop

Add regions, tempo/key/chord analysis, loop/count-in/metronome, speed and pitch controls, stem-focus presets, tuner integration, and take comparison.

### Slice 3 — Charts

Add Basic Pitch provider, editable note events, fret mapping, synchronized tablature, MIDI export, and correction persistence.

### Slice 4 — Backing-band arrangement

Finish section-aware arrangement generation, part variations, previews, history, and Fret commands.

### Slice 5 — Focused multitrack editor

Add timeline tracks and the bounded edit/mix operations defined under Create and Mix.

### Slice 6 — Integrations and rehearsal export

Add Suno cards and documented file handoffs, open-format exports, and the band rehearsal package.

## Acceptance criteria

- A first-time user can import a song and reach a useful practice loop without reading production documentation.
- A user can create or modify backing material, practice a part, record a take, and export it without leaving the project.
- The workstation has one synchronized transport across stems, charts, metronome, tracks, and takes.
- Desktop and mobile primary controls are never obscured by Fret or recording UI.
- Core local workflows require no account and make no external request except model downloads the user initiates.
- Suno links are visible, honest about the external handoff, and do not imply a native API connection.
- Optional dependencies fail independently and preserve the original project.
- Every shipped slice has passing unit tests, focused integration tests, production build verification, and browser smoke tests.

## Builder-owned decisions

- Exact component names and file boundaries within the established architecture.
- Whether small UI state uses IndexedDB directly or a thin storage adapter, provided exportable project metadata remains authoritative.
- The first permissively licensed tempo/key/chord detector after a measured quality and license spike.
- Exact breakpoints and animation details within the responsive/accessibility rules.

