# Riffmancer engineering guide

## Product boundary

Riffmancer's workspaces:

- **Create** (`#/create`, the main screen) is where people make songs by talking to Fret. Fret writes a whole song (sections, drums, chords, bass, melody) and edits it on request; every manual control sits in the closed "Under the hood" drawer. Keep this screen uncluttered: new abilities go through Fret first.
- The **Beat Maker** is folded into Create as "Play along" (`#/beats` redirects to `#/create`): it helps people without production knowledge make beats and instrumentals with a MIDI keyboard. Keep it guided and genre-driven: it should not grow into a full DAW timeline. The main genres are post punk, metal, punk, drum & bass, reggaeton, darkwave, EBM, and darksynth.
- **Riff Lab** (`#/riff`) turns the user's playing/humming into notes and tabs, Jam with Fret included; the 3D band view (Create/Keys) moves with every note.
- The **Studio** is where the multitrack timeline lives: record vocals over an imported instrumental, apply genre vocal chains, mix and export. It runs in the browser (Tone.js, Web Audio) with no backend.
- The **Player** (`#/player`) plays songs back and hosts stem splitting (the old Stem Lab; `#/stems` redirects here), turning finished songs into editable, verifiable rehearsal material for human musicians.
- **Library** (`#/library`) and the build **Status** page (`#/status`, "What's not done yet") are first-class pages; keep Status/README honest and in sync.
- **Live Mode** (`#/live`) is the garage rehearsal screen: setlist of separated songs, the player's stem muted, count-in, click, section loop, big type. Setlist/loop/count-in logic lives in `frontend/src/live/setlist.ts` (audio-free, tested); playback in `live/engine/`; Fret drives it through `LiveAction`s in `live/bus.ts`, parsed in `assistant/engine.ts`.

## Engineering rules

- Beat Maker musical logic (`frontend/src/beatmaker/{theory,pattern,conductor,session}.ts`, `input/keymap.ts`) stays free of audio code so it can be unit-tested. Only `beatmaker/engine/` imports Tone.js, and it is loaded lazily on the first user gesture.
- Song logic lives in `frontend/src/song/` (`spec.ts` the Song Spec, `generate.ts`, `edit.ts`, `player.ts`, `history.ts`, `tools.ts`) and stays free of audio code. Every change to a song is a `SongEdit` applied by `applyEdit`; the offline brain (`assistant/songBrain.ts`), the live AI tools (`song/tools.ts`, `api/fret.ts`) and the drawer all use it. A new kind of change gets a `SongEdit`, a tool in `SONG_TOOLS`, phrase parsing in `songBrain.ts`, and tests.
- New genres are data files in `frontend/src/beatmaker/genres/`, registered in `genres/index.ts`. The registry tests validate them.
- Fret, the assistant (`frontend/src/assistant/`), drives the Beat Maker only through the command bus in `assistant/bus.ts`. New Beat Maker features that Fret should control get a `BeatAction`, a handler in the Create/Play-along surface that owns it, and parsing plus tests in `assistant/engine.ts`. The offline brain must keep working without any network.
- The live AI (`frontend/api/chat.ts`, and `frontend/api/fret.ts` for song edits) is optional and only runs when `ANTHROPIC_API_KEY` is set on the server. Never call it from the client for things the offline brain can handle, and never put the key in client code.
- Studio logic (`frontend/src/studio/{project,presets,timing}.ts`) stays free of audio code. Only `studio/engine/` imports Tone.js, loaded lazily. Live playback and the offline mixdown share the same chain builders in `studio/engine/chain.ts`, so exports sound like playback. Recordings are stored dry; effects are applied on playback and export.
- New vocal presets are data in `studio/presets.ts`; the preset tests check their ranges. Fret drives the Studio only through `StudioAction`s in `assistant/bus.ts`, parsed in `assistant/studioBrain.ts`.
- Keep audio engines behind service interfaces. UI and API code must not depend directly on Demucs, Basic Pitch, or future model internals.
- Never present inferred musical information as certain. Preserve confidence and source-audio timing.
- Every generated transcription must remain editable.
- Keep original audio immutable after import. Derived files belong in project subdirectories.
- Prefer local processing and local storage. Do not add network uploads or telemetry without an explicit product decision.
- Reject unsupported or malformed media at the API boundary with actionable errors.
- Add focused tests for backend behavior and frontend logic with every slice.
- Do not begin a later milestone until the current slice's definition of done passes.

## Commands

- Backend tests: `cd backend && .venv/bin/pytest`
- Optional Demucs install: `cd backend && .venv/bin/pip install -e '.[separation]'`
- Backend dev: `cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000`
- Frontend tests: `cd frontend && npm test -- --run`
- Frontend dev: `cd frontend && npm run dev`
- Frontend build: `cd frontend && npm run build`

- Effects rack: parameters audio-free in `frontend/src/fx/params.ts`; Tone.js nodes only in `frontend/src/fx/engine/`. Faust WASM was rejected (34 MB compiler, no toolchain); the params interface is the swap seam.
- Virtual Workstation (`#/workstation`): presets/arp/command schema audio-free in `frontend/src/workstation/`; engine in `workstation/engine/` reuses Beat Maker AudioEngine/conductor — do not duplicate band logic. External AI control is localhost-only, off by default (`RIFFMANCER_AI_CONTROL=1`), frontend polls only with Abel's toggle on; see docs/AI_CONTROL.md.

- Metal kinds: ten non-primary genres with `family: 'metal'` (thrash…power) under the Metal card; each carries tuning/amp metadata, `bassDoublesRiff`, and a `soloStyle`. Solo generation is audio-free in `beatmaker/solo.ts`; the conductor queues 4-bar solos, bends are pitch data the engine glides. "Next" logic is audio-free in `beatmaker/nextSong.ts` (metal rotates kinds; other genres vary patterns/sister style) and as the `next_song` SongEdit.
- Lyrics live on the Studio project as plain text; placement in `studio/lyrics.ts` is estimated and labeled as such until the singer taps or pastes line times (`[01:23.4] words`); the sing-along view and the karaoke strip share those times. Never present estimates as detected timing. Offline lyric edits in `studio/lyricEdit.ts` are rule-based and Fret says so.
- Sing mode (Studio, "Sing a Suno song") is a view on the same `StudioProject` (`project.sing`), not a second engine. Import and stem sorting live in `studio/sunoImport.ts` and `sunoSong.ts`, session logic in `studio/singMode.ts`, line timing in `practice/voiceTiming.ts`, the melody in `studio/melody.ts` and `voiceNotes.ts`. Everything it works out from audio is an estimate: label it and keep it fixable. Audio stays in the browser; only a song id or share code goes to `/api/suno`.
- Fret in sing mode: `studio/vocalCheck.ts` measures a take and parses vocal requests (audio-free of Tone, pure); `Studio.tsx` applies fixes to the track, never to the recording, and every fix goes on the same undo list as takes. Only offer fixes still needed (`fixesLeft`).
- Takes in sing mode: every recording is kept in `track.passes`; `track.clips` is only the lines picked from them, so never read clips to find what was sung (use `passesOf`). `studio/bestLines.ts` cuts the song into line windows, scores each take per line and rebuilds the clips; `track.picks` are the person's own choices and always win. Anything that changes a take must go through `changeTake` or `moveTake` so both copies stay the same. Changed words live in `studio/lineWords.ts`: a line keeps its index and time, `sing.was` holds the song's own words, and takes of old words are never picked over new ones.
- Finish my vocal (`studio/finish/`): pure DSP that runs in a worker (`run.ts`). `align.ts` finds the timing against the guide singer (dynamic time warping), `overtones.ts` reads pitch to a few cents through grit, and `wsola.ts` moves timing and pitch in one pass without needing to track the note, so don't swap in `tune/psola.ts` here: it skips most of a distorted voice. The result is `track.finish`, a separate recording. Anything that plays or exports a track must use `soundingClips(track)`; editing uses `track.clips`. A finish goes stale by itself when the clips change (`clipsKey`). GPL/AGPL audio code (Rubber Band, Essentia) can't be used.
- Sing and Learn a Suno song come first in the nav, the landing page and new work; Fret-made songs come after. Learn a song (`#/learn`) lives in `frontend/src/rehearse/`: `parts.ts`, `beats.ts`, `drums.ts` and `paper.ts` are pure and work in seconds, not grid steps, so drifting songs line up. Playback is one three-channel file (band, part, singer) so parts can't drift apart. Notes stay editable and are called estimates.
- `studio/analysis/singerMatch.ts` is render, compare, adjust; keep it free of Tone (the caller passes `render`). Matchering is GPL and DeepAFx-ST's licence is research-only: take ideas, never code.
- Library (`#/library`): project snapshots, recordings, synthesized SFX presets (`library/catalog.ts` data, `library/engine/` renders), user samples in IndexedDB. No sample packs; nothing uploads.
- DAW export pack: universal interchange only (WAV stems same length/start + Standard MIDI + README), never proprietary project files. Logic/MIDI/README audio-free in `frontend/src/export/dawPack.ts`; offline rendering in `export/engine/dawPackAudio.ts`. Positioning (the owner's call, December 2026): singing and learning a Suno song is the headline, songs made with Fret come next. Keep a plain rights line in copy, and never make Suno a requirement: Fret can still write the whole song.
- Riffmancer isn't a DAW yet (the owner's call, December 2026): don't rebuild what DAWs already do well. Hand people over with clean exports and the guide in `frontend/src/lib/daws.ts` (landing page and the Export menus). Use plain names and our own tiles, never other companies' logos, and don't imply a partnership.
- Outside AIs (`frontend/src/agent/`): `pageTools.ts` is the one list of actions for AI assistants, offered through WebMCP (`document.modelContext`) and `window.riffmancer`. They go through the same `StudioAction` bus as Fret and read state from `registerStudioView`. While `ask_fret` runs, `holdMic` in the bus blocks anything that would record. Never add a tool that starts the microphone, spends Suno credits, publishes or deletes. A song from an AI arrives as a link (`songLink.ts`, after the #, so it never reaches a server) and sets aside the person's own draft. `frontend/api/mcp.ts` is the public MCP server: no sign-in, stores nothing, can't see anyone's session. `guide.ts` is the text AIs read; `public/llms.txt` and `plugins/riffmancer/skills/riffmancer/SKILL.md` must match it (a test checks). Set `VITE_WEBMCP_TOKEN` to a Chrome origin trial token to switch WebMCP on in Chrome.
- Mix check (`frontend/src/mix/`): `listen.ts` turns a track into loudness and ten bands per 0.1 s (BS.1770 weighting, checked against ffmpeg), `mixCheck.ts` turns tracks into findings and the message for Suno Studio's chat. Both are pure and run in `worker.ts`, one track at a time for memory. With the person's vocal in the song, the AI singer is only the reference. A good mix must give no findings, so add a test for both sides of any new rule. Fixes only touch level, EQ, compression and automation. Suno's docs say Studio may stretch a vocal added alone, so keep the step that checks its right edge and turns stretch off.
- AI sessions (`agent/session.ts`, `components/ui/AiSession.tsx`): the header button writes the job and opens the person's AI by its published link (`claude://cowork/new?q=`, `codex://new?prompt=`; Muse has none, so the text is copied). The setup check runs once: `remember_setup` and any page tool call mark that AI as working. `agent/guest.ts` and `GuestFret.tsx` show the AI as Fret while it works. His Stop must keep blocking every page tool until the person lets it go on.
- The landing page's hand on the deck is `stage/handDeck.ts` (three.js, loaded when near, asleep off screen, one still picture with reduced motion, a flat drawing without WebGL). The hand never presses Record: keep it that way, it's what the feature promises.
- Online functions (`frontend/api/`) run on Vercel as plain ES modules: every import they reach, however deep, must end in `.js` or the function crashes there and nowhere else. `api/imports.test.ts` follows them all.
- Back to Suno (`studio/backToSuno.ts`): only the vocal goes up. Never tell people to upload Suno's stems again, because Suno's copyright check can refuse them.
- Songs (`studio/storage.ts`): `project:current` is the open song, and `saveProject` also keeps any song with audio in the Library. Never prune audio without counting every kept song, and never replace the open song without saving it first (`storage.test.ts`). The Studio remounts for each song. On localhost, `song/songs.json` lists folders of songs to load once.
- Files we save (`studio/signature.ts`, `studio/pack.ts`): use `signedName` and `signWav` for anything exported, and never put a Suno link or anything about the person in the note. Suno's own files are kept with each song as `source:<id>` and must go back unchanged. Vocal chains are 12 ms late, so clips start through `clipTiming`; a new node that looks ahead changes `CHAIN_DELAY`.

## The sample song

`frontend/public/sample/` holds "Borrowed Voice": six MP3 stems and `song.json`. It was made with Suno for Riffmancer, and it is the only song allowed in this repo, apart from the trailer video in `frontend/public/trailer/` (its song, "One More Take", was made in Suno for the trailer, and the owner asked for it on the landing page). Never commit anyone's own songs, lyrics or Suno links.

- `song.json` has the timed lyrics, the beats, the parts Learn shows (`parts`) and the arrangement the live band plays (`band`). Bass, guitar and synth were read from the stems and checked against them; every note sits on a 16th of the measured beats. `src/sample/sample.test.ts` checks that they still agree.
- The live band plays at a steady 129 BPM and the recording drifts between 128 and 130, so don't play them over each other.
- `Section.chordNotes` and `SongSpec.sung` hold written-out chords and the real sung melody. They only fit the song as it came, so `src/song/stale.ts` drops them from whatever an edit changes.
- Recorded instrument notes start with up to 70 ms of silence. Load them with `loadNotes` (`src/beatmaker/engine/trimStart.ts`), which cuts it, or the band drags behind its drums.

## Reading notes

Basic Pitch runs on WebAssembly in up to four workers (`frontend/src/riff/pitch/`), never on the page or the graphics chip: WebGL froze the page while it compiled, and took minutes without a good chip. `windows.ts` cuts and joins the song exactly as Basic Pitch's own code does, so the notes come out the same. The three `@tensorflow/*` packages must stay on the version `@spotify/basic-pitch` uses. Learn reads the chosen part first, then the others ahead (`readOnce` in `SongLearn.tsx`).

Guitar and keys notes are then lined up with real attacks in the stem (`src/rehearse/attacks.ts`), and chord names come from the whole band without the drums (`src/rehearse/chords.ts`). Both were tuned on "Borrowed Voice" alone. Two ideas were measured there and dropped, because they removed or added as many wrong notes as right ones: filling in missing chord notes from nearby strums, and deleting notes with no clear peak of their own.

## Changing the key

`sing.key` is semitones from the key the song came in. Each recording's `take.original` is the untouched audio, and every new key is made from that, never from an already moved copy (`src/studio/songKey.ts`, `keyAudio.ts`). The band's drums are taken out first and put back as they were. `src/audio/key/stretch.ts` borrows the processor out of the `signalsmith-stretch` audio node, because the package has no offline mode, so check it again before upgrading. Learn moves the stems as it opens them and copies the parts across by the same amount (`fromOriginal` in `src/rehearse/store.ts`). A key can't change once there are takes, and a song in a new key no longer fits its Suno project, so the Suno Studio steps are hidden.

## The stage

Learn is one screen: the 3D road (`frontend/src/stage/road/`) fills the window down to a `Dock`, and Sing uses the same dock. `layout.ts` places every note once, in seconds; `road.ts` moves them on the graphics chip from the player's clock, so never animate notes with their own timers. What reacts to the music comes from the real stems (`src/rehearse/feel.ts`): the singer moves the skull's jaw, the drums' low end is the kick. `PartHighway` is the flat view, kept for people who prefer it and for browsers without 3D, so a change to what a part shows belongs in both. With reduced motion there are no sparks, shakes or camera moves. Fret sits in the dock through `ui/seat.ts` and keeps his own bar on every other page. Menus with `steps-aside` fade while a song plays untouched.
