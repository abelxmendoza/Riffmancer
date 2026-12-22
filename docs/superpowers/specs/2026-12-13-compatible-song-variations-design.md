# Compatible Song Variations Design

## Intent

Riffmancer's Beat Maker should feel like a responsive band rather than a single loop with different sounds. A player must be able to request a new whole song or replace only the drums, bass line, riff, or chord rhythm and immediately hear a coherent alternative that still belongs to the chosen genre and fits the other instruments.

The feature exists to reduce musical repetition and harsh, cluttered playback while preserving the Beat Maker's guided, local-first character. It is not an unrestricted generative DAW.

## Goals

- Add `Next Song` and `Previous Song` controls.
- Add independent `Next Drums`, `Next Bass`, `Next Riff`, and `Next Chords` controls.
- Preserve key, scale, progression, meter, section length, and active genre when changing one part.
- Give whole-song variations a genre-valid tempo, progression, structure, and mutually compatible parts.
- Change a playing arrangement at a bar boundary rather than halfway through a beat.
- Score compatibility before publishing a candidate and explain the result in plain language.
- Avoid immediate repeats and retain enough history to reverse an accidental change.
- Improve default gain staging and reduce harsh distortion/effect combinations without erasing genre character.
- Keep musical generation pure and independent of Tone.js so it remains deterministic and unit-testable.

## Non-goals

- No cloud model or network dependency.
- No arbitrary audio generation, sample generation, or stem synthesis.
- No full DAW timeline, clip launcher, piano roll, or automation lanes.
- No promise that a generated variation is subjectively perfect; compatibility means it satisfies explicit musical constraints.
- No transcription, karaoke, or vocal-recording work in this feature.

## Anti-goals

- A `Next` button that merely changes synth patches while replaying the same notes.
- Random mutations that can remove the rhythmic backbone or introduce out-of-key notes.
- Changing a single part by silently changing the song's key, tempo, or chord structure.
- Applying changes mid-bar and causing audible timing discontinuities.
- Inflating the app with heavyweight AI dependencies for a problem that can be solved locally.

## Current constraints

- Beat Maker musical logic lives under `frontend/src/beatmaker/` and must not import audio code.
- Only `frontend/src/beatmaker/engine/` may import Tone.js.
- Genres remain data-driven under `frontend/src/beatmaker/genres/` and registry tests must validate new variation data.
- Fret may control new features only through the existing assistant command bus.
- Session state persists in local storage and must safely migrate from version 1.
- The existing meter is 4/4 with sixteen sixteenth-note steps per bar.

## Approaches considered

### 1. Curated phrase pools with compatibility rules

Each genre supplies several section templates, progressions, drum grooves, bass patterns, riff rhythms, and chord rhythms. The generator selects from these pools and rejects combinations that violate explicit rules.

This is fast, offline, explainable, and predictable, but a fixed library eventually becomes familiar.

### 2. Fully procedural generation

Algorithms create notes and rhythms from theory constraints. This can produce many candidates but is harder to tune for genre identity and risks mechanical or unnatural results.

### 3. Curated hybrid with controlled transformations — selected

Genre phrase pools provide the musical backbone. Seeded transformations may change density, rotate non-backbone hits, substitute chord tones, alter octaves, or simplify a phrase. Every candidate is compatibility-scored before it enters the session.

This combines dependable genre identity with substantially more variation, stays local, and makes failures reproducible in tests.

## User experience

The transport panel gains an arrangement strip:

```text
Post Punk · Song 4                    Previous Song  Next Song
Intro · Verse · Chorus · Verse · Chorus · Outro
Compatibility 94% · All parts fit

Drums   Driving eighths          Next Drums
Bass    Descending pulse         Next Bass
Riff    Chorus hook              Next Riff
Chords  Dark syncopation         Next Chords
```

`Next Song` generates a new arrangement for the selected genre. The genre remains selected. Tempo may move within that genre's declared range, and the new song may choose a different genre-valid key, scale, progression, and section template.

A part-level `Next` changes that instrument across the complete arrangement, not only the currently playing section. Key, scale, tempo, progression, meter, section map, and every other instrument remain unchanged. The candidate is generated against the current arrangement and must meet the compatibility threshold before it replaces the old part.

When playback is active, the UI immediately previews the pending selection but labels it `Changes next bar`; the conductor atomically activates it when step zero begins. Multiple part changes before that boundary merge into one pending arrangement and are rescored together. `Next Song` replaces the complete pending arrangement; later part changes modify that pending song. The activation creates one history entry. When stopped, changes apply immediately.

`Previous Song` restores the preceding complete arrangement. Part changes also enter the same bounded history so a mistaken click is reversible. History stores at most ten complete arrangements and is not persisted across unrelated genre changes.

## Musical model

### Arrangement

A session owns an `Arrangement` containing:

- stable generated identifier and integer seed;
- genre, tempo, root, scale, and chord progression;
- section map made from `intro`, `verse`, `chorus`, `bridge`, `break`, and `outro` section kinds;
- selected phrase identifiers for drums, bass, riff, and chords per section role;
- compatibility score and human-readable findings.

The first implementation keeps the current one-bar pattern unit while automatically traversing and looping the full section structure. Intro and outro sections use two bars; verse, chorus, bridge, and break sections use four bars. Sections select compatible patterns over that multi-bar structure without introducing a free-form timeline.

### Phrase pools

Each genre adds named arrays for:

- chord progressions;
- section templates;
- drum phrases, expressed with the current drum-pattern format;
- bass phrases, expressed with the existing relative chord symbols;
- riff phrases, expressed as relative scale-degree symbols with rhythm and octave information;
- chord-rhythm phrases, expressed with the existing chord symbols.

The existing `progression`, `drums`, `bass`, and `chords` fields remain accepted as the default phrase set during migration. Registry validation requires at least two complete compatible alternatives for primary genres.

### Compatibility rules

Compatibility is a deterministic score from 0 to 100. A candidate must score at least 75 and must have no hard failure.

Hard failures:

- pattern length differs from sixteen steps;
- an unknown pattern symbol, scale degree, drum voice, or section role is present;
- a riff note is outside the active scale;
- a bass or riff note resolves outside its declared playable register;
- a section references a missing phrase.

Scored checks:

- strong-beat bass notes favor the chord root, third, or fifth;
- kick and bass attacks align often enough to feel intentional without matching every hit;
- bass, riff, and chord attacks do not all occupy nearly every step;
- riff and bass registers retain separation;
- chorus density is not lower than its paired verse unless the template explicitly marks a breakdown;
- cadential sections end on a stable chord degree;
- consecutive candidates are sufficiently different from recent history.

The UI reports the total and the most important positive or warning finding. It never calls the score an objective measure of song quality.

## Determinism and selection

Generation uses a small seeded pseudo-random number generator supplied to pure selection functions. The same genre state and seed produce the same arrangement. `Next` increments the seed and searches a bounded candidate set, choosing the highest-scoring candidate not present in recent history. If no candidate clears 75, the current arrangement remains active and the UI reports that no compatible alternative was found.

## Playback integration

The conductor reads a complete immutable arrangement snapshot. `AudioEngine` exposes a queue method that stores one pending arrangement. The conductor swaps the snapshot only at the start of a bar. Drum, bass, riff, and chord events for a tick always come from the same snapshot, preventing cross-part races.

Riffs use a dedicated backing channel, genre patch, mixer level, and band enable toggle rather than the existing user-played lead channel. The playable lead remains controlled by the keyboard and is never regenerated by `Next Riff`.

If a whole-song change activates while the player has a live chord override, the override is cleared at the same bar boundary so it cannot carry an old harmonic choice into a new key. Part-level changes preserve the override because harmony remains unchanged.

## Mix cleanup

- Lower default part gains to leave at least 6 dB of summed headroom before the limiter.
- Keep the master limiter as protection rather than using it as the normal mix level.
- Cap default distortion wetness for non-metal genres and reduce effects when a patch combines high drive, delay, and reverb.
- Preserve the user's later manual synth edits; `Next Part` changes composition, not patch settings.
- `Next Song` loads the selected genre's cleaned defaults because it represents a new complete arrangement.

## Persistence and migration

Session schema advances to version 2. Loading a version-1 session creates a compatible default arrangement from its current genre, key, scale, progression, and grids while preserving levels, patches, keyboard settings, and enabled parts. Corrupt or incomplete arrangement data falls back to the genre default without breaking audio startup.

## Assistant integration

The command bus adds explicit actions for next song, previous song, and next part. The offline assistant recognizes phrases such as `next song`, `another bass line`, `change the drums`, and `give me a new riff`. Live AI remains optional and routes through the same actions.

## Verification

- Pure tests cover deterministic generation, candidate diversity, compatibility hard failures, scoring, section validity, bounded history, and version-1 migration.
- Conductor tests prove whole arrangements and part changes switch only at bar boundaries.
- Assistant tests prove every new phrase maps to the correct command-bus action.
- Component tests verify button behavior, pending labels, compatibility copy, and Previous restoration.
- Audio integration tests verify the riff backing channel is distinct from the playable lead and cleaned gain values reach the engine.
- Production build and all existing frontend/backend tests must pass.
- Browser verification covers genre selection, play, Next Song, each Next Part control, bar-boundary activation, Previous, compatibility feedback, and audible playback without console errors.

## Delivery boundary

This slice is complete when primary genres have multiple real phrase alternatives, Next/Previous works during stopped and active playback, compatibility failures cannot enter the session, the mix defaults have safer headroom, and the behavior is verified in the browser. Expanding every secondary genre to the same phrase depth may follow after the engine and primary genre experience are proven.
