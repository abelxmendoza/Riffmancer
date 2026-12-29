# Riffmancer

**Make your own music with your own AI. Sing it, play it, record it.**

Riffmancer is Abel Mendoza's personal music workstation, built first for his
own songs and garage live practice — real bass and synth first. The headline
is own-AI generation: we don't need Suno, because we should be able to make
our own music with our own AI too. Fret, the in-app helper, writes a whole
song from a description, and you sing it, play it, and record it. Importing a
song made elsewhere (for example in Suno) is supported, but secondary.

Live: https://riffmancer.vercel.app

## Status (Dec 26, 2026)

Early and actively being built on `main`. Recent work: a sample song to sing,
learn, and play live (#47), background note-reading on WebAssembly workers
(#48), guitar/keys notes lined up with real hits plus named chords (#49),
rehearsal practice-state sync with queued song analysis, and changing a
song's key by up to 6 semitones to fit your voice, drums untouched, with
Learn's tab moved to match (#50). Audio quality is **not verified** until
Abel's own headphone test passes — treat generated and processed sound as an
approximation, not a finished or cloned recording. No user or revenue
figures are claimed; none are documented in this repo.

> **🚧 Still being built.** Riffmancer is an early work in progress. Read
> [What's not done yet](#whats-not-done-yet) before relying on it. The same
> list is in the app at `#/status` (the **Beta** badge in the nav).

Whether Fret wrote the song here or you brought one in from an AI song
generator with someone else's voice on it, Riffmancer helps you take it over:

- **Sing it.** Bring the stems, take the AI singer out, and sing with the
  words and melody on screen. Every take is kept and the best one plays on
  each line. Change any words you don't like.
- **Play it.** Bass, guitar, drums and keys written out from the song's own
  stems, following the real track at any speed.
- **Record it.** Clean up your voice, match the original singer's sound, and
  export WAV, MIDI and stems.

No song yet? Fret writes one from a description across many genres. He
follows built-in rules and isn't connected to a live AI model unless you add
a key — so "own AI" today means Riffmancer's own generation rules plus,
optionally, a model key you supply. Riffmancer isn't a DAW: when it's time to mix and master, it
exports to one.

Local-first by design: the core runs in your browser and on your machine,
with no accounts; optional server features (live AI for Fret, sample search,
lyric inspiration, stem splitting) are off until configured — see
[What's not done yet](#whats-not-done-yet). Genre-native: built for actual
scenes — post punk, metal, punk, drum & bass, reggaeton, boom bap,
house — not generic pop presets. Synthesized drums need no sample packs or
sample licenses; the recorded instruments and drum kits that ship with the
app are credited in their folders.

Riffmancer is a local-first music workstation with seven pages, and Fret, a chat assistant, on all of them:

- **Create** writes a whole song from a request in any genre or style (metal comes in 10 kinds: thrash, death, black, doom, metalcore, djent, nu, groove, heavy, power), then changes anything you ask. **Next** writes a totally different song — for metal it rotates kinds. "Under the hood" has the manual controls, plus **Play along** for jamming on a MIDI keyboard with the song's own sounds (this was the Beat Maker described below).
- **Riff Lab** turns your playing, humming or a song into notes and tabs, cleans it up, and suggests variations and next parts.
- **Studio** records your vocals over an instrumental, with genre vocal presets, stacked takes, a master bus and WAV export.
- **Player** plays your songs with visuals, and has **Split into stems** (the old Stem Lab) when the local Python server is running.

- **Live** is the garage rehearsal screen: your songs as a setlist, your part muted, a count-in before each song, section loops for drilling, and live bass or mic monitoring while the band plays. See [docs/LIVE.md](docs/LIVE.md).
- **Keys** is a virtual workstation: a 49-key board, sound bank, arpeggiator and style band.
- **Library** keeps project snapshots, recordings, synthesized SFX presets and your own samples on this device.

**+ Add audio** in the nav takes an upload or a recording and asks what to do with it: make a song like it, notes and tabs, copy the vocal sound, or split into stems.

## What's not done yet

Riffmancer works, but it's early (as of December 26, 2026). Nothing here counts as verified audio quality until Abel's headphone test passes.

- **Real gear:** MIDI keyboards, instruments and phones have only been tested with simulated input. Real mics have barely been tried.
- **Real songs:** three real Suno songs have been through Sing and Learn. Everything else was tested on computer-made audio.
- **Estimates:** tempo, key, notes, tabs, lyric timing, pitch and copied sounds are worked out from audio. Trust your ears over them.
- **Sound:** instruments, amps, drums and effects haven't been balanced by ear, and Abel's headphone test is still the gate for calling any of it verified. Songs are notes played by built-in instruments, not AI audio.
- **Exports:** the DAW pack hasn't been opened in a real DAW yet.
- **Links:** audio from YouTube, SoundCloud and Bandcamp needs the local server with `pip install -e '.[links]'`, and was tested against a stand-in.
- **Suno lyrics:** sing mode reads the song's public Suno page (`frontend/api/suno.ts`), so it breaks if Suno changes it. Pasting them always works.
- **Best takes:** the pick for each line is an estimate from pitch, timing, noise and missing words, measured against the AI singer. You can swap any line. Takes are uncompressed, so many long ones fill the browser's storage; unused ones can be deleted.
- **Finish my vocal:** follows the AI singer, so it's only as good as that vocal's timing and melody. The numbers it shows are estimates. It has been tested on computer-altered singing, not yet on a real person's takes. It can't repair distortion. The time and pitch method follows the MIT-licensed [audiotsm](https://github.com/Muges/audiotsm).
- **Check my mix:** Riffmancer measures your stems (loudness, a buried or uneven voice, rumble, clipping, sharp S sounds, kick and bass, wide low end) and writes a message for the chat in Suno Studio. The measurements are estimates, and it hasn't been tried in Studio itself yet.
- **Run it with AI:** the button in the header opens Claude, ChatGPT/Codex or Muse with the whole job written out: Suno, Riffmancer and the DAW you pick. The AI checks the setup once and Riffmancer remembers it. While it works the page, it shows up as Fret, with a Stop button. Not tested with those apps yet.
- **Your songs:** every song you set up is kept in the Library with its takes, sound and words. Setting up another one never replaces it. Songs live in this browser only; **Song file** saves one, takes and all, to open on another computer.
- **Back to Suno:** export *My vocal*, open the song in Suno Studio as Multi-track, mute the AI singer and add that one file at bar 1. Riffmancer shows the steps. Timing was checked in Studio with a full-length test file, not yet with a real voice. Don't upload the stems again: Suno checks uploads against known recordings, and it refused three of five test files made from plain tones, so it could refuse a real vocal by mistake too. *Vocal and Suno's stems* zips everything for a DAW or a backup. Files Riffmancer saves say "(Riffmancer)" in the name and inside the WAV.
- **Make it with your AI:** on the "Make it in Suno" step, connect Suno to your AI once, then one button has it make the song through Suno's own connector and fetch the files. By hand, one button copies each box in turn.
- **Use your own AI:** Claude, ChatGPT, Muse or a coding agent can run the app for you. Paste `Read https://riffmancer.vercel.app/llms.txt, then help me make a song in Suno and sing it myself in Riffmancer.` In Claude Code: `/plugin install riffmancer --marketplace abelxmendoza/riffmancer`. Other agents: `npx skills add abelxmendoza/riffmancer`. MCP server: `https://riffmancer.vercel.app/api/mcp`. The page's own tools need a browser that supports WebMCP, or an assistant that can run a script on the page. They can't start a recording. For Suno, use its own MCP server (`https://api.suno.com/mcp`).
- **Changing words:** you can change any line, but the AI singer still sings the old one. Without live AI, Fret only suggests word swaps and rhymes.

**Needs setup.** These are off until someone adds them:

| Feature | Needs |
| --- | --- |
| Fret's live AI (answers anything, take the wheel, lyrics coach) | `ANTHROPIC_API_KEY` on the server |
| Real drum samples from Freesound | `FREESOUND_API_KEY` on the server |
| Lyric inspiration from artists (not yet tried on real pages) | `FIRECRAWL_API_KEY` on the server |
| Stem splitting, best-quality vocal mute | The local Python server; it does not run on Vercel |

**Limits.** Everything saves only in your browser on that device: no
accounts, no sync, and clearing site data deletes it. Send to BandLab is
a zip download (BandLab has no public API) and can take a minute or two.
Live and Keys are the newest pages and the least tested.

**Not built yet.** Pan and effect automation (volume automation is in), real mastering and an arrangement view, accounts and cloud
saves, and AI-generated audio (such as ElevenLabs).

Found something broken? Please open an issue with what you did, your
browser and what happened.

When something here gets tested or built, update both this section and
`frontend/src/lib/buildStatus.ts` (bump `STATUS_VERSION` so the in-app
banner shows again).

## Beat Maker (now Play along in Create)

The Beat Maker lives in Create under "Under the hood" → "🎹 Play along" (`#/beats` redirects there).

- Genre presets for **post punk, metal, punk, drum & bass, reggaeton, darkwave, EBM, and darksynth**, plus boom bap and house. Each preset includes drums, a bass line, a chord rhythm, a chord progression, a key, and its own sounds.
- **Band mode.** Keys below the split play chords, and the drums and bass follow you. Keys above the split play the synthesizer.
- **No wrong notes.** Synth notes snap to the song's key, and each chord key always gives a chord that fits.
- **Drum pads.** Use the on-screen pads, or switch the keyboard to drum mode. MIDI channel 10 always plays drums, and GM drum notes are supported.
- **Editable 16-step drum grid** with beat A/B, Fill (a drum fill followed by a crash), Mutate (genre-aware variations), and Reset.
- **Capture.** While the band plays, drum hits you play are written into the beat, and chords you play are written into the progression.
- **Synthesizer** for the melody, chord, and bass sounds. It has presets, waveform, brightness, resonance, pluck, ADSR, drive, chorus, echo, space, thickness, glide, and octave controls.
- **Record audio.** Records everything you hear to a downloadable file.
- No MIDI keyboard? Use the computer keyboard: 1–8 for drums, Z–M for chords, A–' for the synth, and Space to play or stop.
- Your work is saved in the browser automatically.

MIDI uses the browser's Web MIDI API (Chrome, Edge, Opera, and Firefox after a permission prompt). Sound is built on [Tone.js](https://tonejs.github.io/) (MIT). All drums are synthesized, so no sample packs or sample licenses are needed. The Beat Maker runs entirely in the browser and doesn't need the Python backend. See [docs/BEAT_MAKER.md](docs/BEAT_MAKER.md) for how it works and how to add a genre.

## Fret, the in-app assistant

Fret is Riffmancer's mascot: a skull-bot roadie with a guitar-headstock crest who lives in the chat bar at the bottom of every page. Type what you want in plain words, such as "make a metal beat at 165 bpm", "faster", "add a fill", "key of D minor", "make the synth darker", or "how do I play chords?", and Fret runs the band for you.

Fret's built-in brain runs entirely in the browser and needs no account or key. On the **Create** screen, Fret is also the producer: give it a prompt and it generates a whole song, which you can then take into the Studio or the Player. To let Fret answer open-ended questions too, set `ANTHROPIC_API_KEY` on the server (for example in the Vercel project's environment variables). The `frontend/api/chat.ts` function then answers questions the built-in brain doesn't know, using Claude. Without the key, nothing leaves the browser.

Real instruments ship with the app: 30 recorded instruments (bass guitars, guitars, piano, organs, strings, brass, sax, flute, choir, mallets) from the FluidR3 General MIDI soundfont via [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) (MIT) in `frontend/public/instruments`, and two recorded drum kits in `frontend/public/drums` (an acoustic kit from VCSL, CC0, and a TR-808). Every other General MIDI instrument (banjo, harp, tuba…) loads from the soundfont site when asked for. Credits are in each folder's `CREDITS.txt`. The **Next** button on the song card writes a totally different song in the same genre: new parts, a new band from the genre's palette, another tempo, key and song shape; for metal, Next rotates through the 10 kinds.

### Fret takes the wheel

Say "take the wheel: make a metal song, then sing over it" (or "do it for me", "autopilot: …") and Fret drives the app itself: a cursor glides to each button, slider, menu or text box and uses it while you watch, with a step bubble at the top and a Stop button (or Esc) to take control back. Fret reads the page as a numbered list of controls rather than screenshots, which is quicker and more reliable, and nothing but that text leaves the browser. With `ANTHROPIC_API_KEY` set, `frontend/api/pilot.ts` lets Claude pick one action at a time (click, type, set a value, press a key, open a page, wait, done) until the job is finished, so any request works. Without the key Fret runs built-in routines: make or change a song, next version, play, sing over it, mute a song's vocals, pick presets, export, record a riff, play a demo. It never presses buttons that throw work away unless you ask, and it can't pick files or sing for you, so it tells you when it's your turn. The code is in `frontend/src/assistant/pilot/`.

Real recorded drum hits come from [Freesound](https://freesound.org). Make a free API key at https://freesound.org/apiv2/apply and set it as `FREESOUND_API_KEY` in the same place. The key stays on the server: `frontend/api/sounds.ts` does the searching and the browser only gets sound previews, each with its licence and credit. Without the key, Fret says sample search is off and the synth drums keep playing.

The site opens on a landing page (`#/`), with Create at `#/create`, the Riff Lab at `#/riff`, the Studio at `#/studio`, the Player at `#/player`, Live at `#/live`, Keys at `#/workstation`, the Library at `#/library` and build status at `#/status`. Old `#/beats` and `#/stems` links go to Create and the Player.

## Studio

Import an instrumental, arm a vocal track, put on headphones and hit Record (or press R). You get a count-in and a click, then sing. Record again at the same spot and the new take stacks in the same clip; turn on Loop to record take after take. Each vocal track has an editable chain (gate, low/high cut, EQ, compressor, de-esser, drive, octave-down layer, doubler, chorus, tempo-synced delay, reverb) with presets for post punk, metal (clean, scream, guttural), punk, drum & bass, reggaeton, boom bap and house. Export a WAV mix through the master bus, a zip of stems, or a DAW export pack. Everything runs in the browser and saves locally in IndexedDB; nothing is uploaded. Fret can drive it ("record", "use the scream preset", "add a double track", "export for Ableton"). See [docs/STUDIO.md](docs/STUDIO.md).

## Works with every DAW

**DAW export pack** (Create screen and Studio, or ask Fret "export for Ableton / FL Studio / Reaper / my DAW"): one zip with the mix WAV (44.1 kHz/16-bit from Create), per-part/per-track WAV stems that are all the same length and line up at bar 1, MIDI files where note data exists (Create songs: drums GM-mapped, bass, chords/rhythm guitar, lead/solo — combined and per part), lyrics.txt when present, and a README with tempo, key, sections and import steps per DAW. Supported: **Ableton Live, FL Studio, Audacity, GarageBand, Reaper, Logic Pro, Cubase, Studio One, Bitwig, Cakewalk, BandLab** — and anything else that reads WAV and MIDI. Riffmancer does not generate proprietary project files (.als/.flp/.rpp are closed or undocumented); WAV + MIDI is the universal interchange every DAW reads.

**Make your own music with your own AI:** Fret generates whole songs in Create — no Suno needed. Full chain: **Riffmancer AI → stems/MIDI → any DAW**.

**Or bring songs from elsewhere (optional):** if you already have a song from Suno (or Udio, or any AI song generator), download it as WAV or MP3, import it into the Player for stem separation, rehearse in Live Mode with your part muted, turn stems into MIDI, sing along with lyrics in the Studio, then export the DAW pack. Only import songs you have the rights to use; your Suno plan terms govern commercial use of songs you generate there.

### Learn a Suno song with your band

**Learn → Your part** turns a song's stems into parts people can play. Drop in the stems zip (songs you set up to sing are already there), pick Bass, Guitar, Drums, Keys or Synth, and the tab, notes or drum grid scrolls with the real track. Turn the recorded player down or off, slow it to 50% at the same pitch, loop a section, and use your own recorded vocal in place of the AI singer. The notes come at you down a 3D road, with the Riffmancer skull singing at the far end, and **Setup** switches to a flat tab. Drag across the song at the bottom to loop any stretch. The band's chord is named beside the road. Tap a note to fix it. Print the part, or save it as text or MIDI.

It all runs in the browser. Notes come from Spotify's Basic Pitch (Apache-2.0), beats, drums and fingering from our own code in `frontend/src/rehearse/`. Everything it works out is an estimate.

### Try the sample song

No Suno song yet? **Try a sample song** on the front page opens "Borrowed Voice", a 2:27 post-punk song made with Suno for Riffmancer. It works everywhere: sing it with its words and melody in place, learn its bass, guitar, synth or drums with every part ready, or have Riffmancer's own band play it on **Learn → Live**. It downloads about 12 MB the first time you open it.

### Sing a Suno song

The page walks you through six steps: write, make it in Suno, add the files, check your mic, sing, export. **Start from an idea** gives you a prompt for any AI chatbot, then sorts its reply into the title, style and lyrics Suno asks for. You paste those into Suno, or copy the instructions for a Claude that can use your browser. **I have a Suno song** skips to the files. Setup starts by itself once the stems and lyrics are in, and one bar always shows the next thing to do.

Fret sits at the bottom and listens to each take: level, background noise, timing, pitch and harsh S sounds, all measured in your browser. **Match the original singer** plays your take through the effects, compares it with the same lines on the AI vocal, and adjusts tone, compression, reverb and level until they're close (the idea is from ST-ITO, Steinmetz et al., 2024; the code is ours). Noise removal learns the room from the quiet parts of your take. Tap a fix, or type "clean up my vocals", "fix my timing", "less reverb" or "undo". You can also attach a vocal you recorded somewhere else. Your original recording is never changed.

Running Riffmancer on your own computer, a `song/song.json` next to the app (`title`, `genre`, `files`, `lyrics`) loads that song by itself. Only looked for on localhost.

In the Studio, **Sing a Suno song** turns a finished Suno song into a singing session. Drop in the stems zip (WAV, "Follow tempo changes") and the full song: the band is mixed from the stems, the AI singer becomes a guide you can turn off, the lyrics come from the song's Suno page (the full song carries its id; a pasted link or pasted lyrics work too), and the melody scrolls toward a line with the words under it while a marker follows your pitch. Recording over a part replaces it, with Undo. Export your vocal alone, in time with the stems, or the finished song. **Full Studio** shows the same session on the timeline.

**Change the key** moves the song up to 6 semitones higher or lower at the same speed, so it fits your voice. It shows the singer's lowest and highest note, and suggests a key for a low, middle or high voice (a rule of thumb, not a measurement of you). Drums stay as they are, the AI singer keeps its tone, and Learn follows with the tab moved to the new frets. Once you've recorded, it offers a copy in another key, so your takes stay safe. The pitch shifting is Signalsmith Stretch (MIT), running in your browser.

### Lyrics and karaoke

The Studio's Lyrics panel helps you write words that fit the beat. **Write** counts syllables and bars per line at the session tempo, shows the stress pattern, the rhyme scheme (perfect and near rhymes), the hook, repeated and overused words, clichés, and how concrete your imagery is, with delivery tips per genre. **Brainstorm** has feeling banks (images, places, objects, verbs, questions), a metaphor generator, a rhyme finder (30,000 common words from the CMU Pronouncing Dictionary, offline), hook ideas, song shapes per genre and songwriting/poetry techniques; with `ANTHROPIC_API_KEY` set, a live coach answers questions about your lyrics (it never quotes existing songs). **Karaoke** shows the lyrics by the record button while you record, timed automatically from the bars each line needs, or tap the timing with Space. **Write to this beat** (in the Karaoke tab, or ask Fret "write lyrics for this beat") listens to the imported instrumental for its tempo, key and sections, plans each section (lines, syllables per line, where to repeat, delivery, effects) with draft lines to rewrite, and gives every line suggested notes in the key for your range, how many beats to hold each one, and effect tips; "Play guide notes" plays that melody softly while you sing. Ask Fret: "rhymes for fire", "metaphors for loneliness", "karaoke on", "help with my lyrics". Rebuild the word list with `node scripts/build-lyrics-words.mjs` in `frontend`.

## Split into stems (Player)

Start the backend (below) and run the frontend with `npm run dev`; the Player then shows "Split into stems". Songs brought in with + Add audio → Split into stems start splitting by themselves. A 2½-minute song took about 4½ minutes on a 4-core CPU with no GPU.

### Features

- Import WAV, MP3, FLAC, M4A, AAC, or OGG audio (up to 500 MB) — your own recordings, or optionally songs from elsewhere
- Validate the actual media with FFprobe rather than trusting the filename
- Store each import in an isolated local project directory
- Browse imported songs and inspect duration, format, sample rate, channels, and file size
- Play, pause, and seek on an interactive waveform
- Return useful errors for invalid or unsupported files
- Queue stem separation (Demucs by default, or Meta's Stem Fission) outside request handlers with one active worker
- Persist queued, running, completed, failed, and interrupted jobs
- Audition vocals, drums, bass, and other on one synchronized Web Audio transport
- Mute, multi-solo, change volume, seek, and switch safely between original and stems
- Download each WAV or all four stems as a ZIP
- Transcribe bass/vocals/other stems to editable MIDI with Basic Pitch (optional backend extra: `pip install -e '.[transcription]'`), with per-note timing and confidence preserved
- Send a transcribed bassline into Create as an imported pattern with estimated key/progression (labeled as an estimate)

## Prerequisites

- Python 3.11+
- Node.js 20+
- FFmpeg/FFprobe available on `PATH`

On macOS, FFmpeg can be installed with `brew install ffmpeg`.

## Run locally

In one terminal:

```bash
cd backend
python3.11 -m venv .venv
.venv/bin/pip install -e '.[dev]'
.venv/bin/uvicorn app.main:app --reload --port 8000
```

To enable real stem separation, install the optional Demucs dependency into the same environment:

```bash
cd backend
.venv/bin/pip install -e '.[dev,separation]'
```

The first separation downloads the `htdemucs` model into PyTorch's local cache and therefore needs internet access once. Python/Torch/Demucs can occupy several gigabytes. Audio working space scales with song duration because four uncompressed WAVs exist temporarily before atomic publication; keep at least 10 GB free for an hour-long source, plus space for the Python environment and model cache.

Alternatively, Meta's Stem Fission (MIT code and weights, run locally) can be the separation provider: install `.[dev,stem-fission]`, set `RIFFMANCER_SEPARATION_PROVIDER=stem-fission`, and optionally `RIFFMANCER_STEM_FISSION_DEREVERB=1` to publish a dry vocals stem with the reverb split out. v1-Small is the default (1.8 GB weights on first use, about 4 GB VRAM). See [docs/STEM_FISSION.md](docs/STEM_FISSION.md) and `NOTICE`. Meta's 12-stem DeFormer is CC-BY-NC (non-commercial), so it is not used.

Demucs uses an available supported accelerator through its normal device selection and otherwise runs on CPU. CPU separation is functional but can take substantially longer than the song. Hardware acceleration and memory use depend on the installed PyTorch build; Riffmancer does not claim a percentage because Demucs does not expose a stable machine-readable progress signal.

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Create/Play along works with just `npm run dev`. Stem splitting in the Player needs the backend, and Vite proxies `/api` and `/health` to the backend at port 8000.

Imported projects are stored under `data/projects` by default. Set `RIFFMANCER_DATA_DIR` to use a different local directory.

## Verify

```bash
cd backend && .venv/bin/pytest
cd frontend && npm test -- --run
cd frontend && npm run build
```

## API

- `GET /health` — service and FFprobe readiness
- `GET /api/projects` — newest-first project library
- `GET /api/projects/{project_id}` — project metadata
- `POST /api/projects` — multipart upload in the `file` field
- `GET /api/projects/{project_id}/audio` — seekable source audio
- `POST /api/projects/{project_id}/separation` — queue one separation job
- `GET /api/projects/{project_id}/separation` — persisted job status and stem metadata
- `GET /api/projects/{project_id}/separation/stems/{stem}` — seekable WAV; add `?download=true` for attachment
- `GET /api/projects/{project_id}/separation/download` — ZIP containing all four WAVs

`Other` is Demucs' combined remainder and commonly includes guitars, keyboards, and other instruments. Riffmancer does not promise separate lead/rhythm guitar tracks or perfect isolation.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for boundaries, [docs/ROADMAP.md](docs/ROADMAP.md) for the planned slices, and [docs/BRAND.md](docs/BRAND.md) for the Toxic Signal visual system.
