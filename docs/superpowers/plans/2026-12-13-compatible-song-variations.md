# Compatible Song Variations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add reversible whole-song and per-instrument variations that remain compatible with the current genre and arrangement, switch safely at bar boundaries, and play with cleaner gain staging.

**Architecture:** Extend genre data with curated phrase libraries and section templates, then use a pure seeded generator plus compatibility scorer to create immutable arrangements. Session version 2 owns active, pending, and recent arrangements; the conductor atomically activates pending work at a bar boundary, while Tone.js only renders the approved events through a dedicated riff channel.

**Tech Stack:** React, TypeScript, Vitest, Testing Library, Tone.js, browser localStorage.

**Spec:** `docs/superpowers/specs/2026-12-13-compatible-song-variations-design.md`

## Global Constraints

- Musical logic under `frontend/src/beatmaker/` must not import Tone.js; only `frontend/src/beatmaker/engine/` may import it.
- Generation must work locally with no cloud model or network dependency.
- Primary genres are post punk, metal, punk, drum & bass, and reggaeton; each must ship at least two compatible alternatives per generated part.
- A candidate must score at least 75 and have no hard compatibility failure before activation.
- Patterns remain sixteen sixteenth-note steps in 4/4.
- Intro and outro sections use two bars; verse, chorus, bridge, and break sections use four bars.
- Part-level Next preserves genre, tempo, key, scale, progression, section map, patches, and all other instruments.
- Changes during playback activate together at the next bar boundary; stopped changes apply immediately.
- History contains at most ten complete arrangements and resets on an unrelated genre change.
- Riffs use a backing channel separate from the playable lead.
- Never push to `main` without explicit action-time user confirmation.

## Review Focus

- Repeated Next clicks before activation must merge against the pending arrangement and create one history entry; Task 4 tests this queue behavior.
- A whole-song activation while `liveDegree` is held must clear the override exactly at the boundary; Task 5 tests the transition.
- Version-1, corrupt, and partially valid localStorage payloads must start safely without discarding mixer/keyboard settings; Task 4 tests all three inputs.
- A generator unable to find a candidate at or above 75 must preserve the current arrangement and return an actionable result; Task 3 tests bounded-search failure.
- Riff playback must never consume or release notes from the playable lead channel; Task 6 tests channel separation.

---

### Task 1: Arrangement and Phrase Contracts

**Files:**
- Create: `frontend/src/beatmaker/arrangement/types.ts`
- Create: `frontend/src/beatmaker/arrangement/validation.ts`
- Create: `frontend/src/beatmaker/arrangement/validation.test.ts`
- Modify: `frontend/src/beatmaker/genres/types.ts`
- Modify: `frontend/src/beatmaker/genres/index.ts`
- Modify: `frontend/src/beatmaker/genres/index.test.ts`

**Interfaces:**
- Produces: `Arrangement`, `ArrangementPart`, `SectionKind`, `SectionSpec`, `PhraseSelection`, `CompatibilityResult`, `GenreVariationLibrary`, and `validateVariationLibrary(genre: GenreDefinition): string[]`.
- Consumes: existing `DrumPatternText`, `SynthPatch`, `ScaleName`, and sixteen-step pattern formats.

- [ ] **Step 1: Write failing contract tests**

Add fixture-based tests asserting valid rich libraries pass while invalid length, unknown symbols, missing phrase references, and out-of-range scale degrees return specific validation messages. Add a registry test asserting every legacy genre normalizes to one structurally valid choice.

- [ ] **Step 2: Run the contract tests and verify failure**

Run: `cd frontend && npm test -- --run src/beatmaker/arrangement/validation.test.ts src/beatmaker/genres/index.test.ts`

Expected: FAIL because variation contracts and validation do not exist.

- [ ] **Step 3: Define the data contracts**

Define section kinds `intro | verse | chorus | bridge | break | outro`, arrangement parts `drums | bass | riff | chords`, named phrase records, section templates, a 0–100 compatibility result with hard failures/findings, and immutable arrangement snapshots. Add optional `variations` and `sounds.riff` to `GenreDefinition` so secondary genres can fall back to legacy fields.

- [ ] **Step 4: Implement structural validation and legacy normalization**

Add `variationLibraryFor(genre: GenreDefinition): GenreVariationLibrary` in `genres/index.ts`. It must normalize legacy `progression`, `drums`, `bass`, and `chords` into a valid one-choice library while `validateVariationLibrary` enforces the richer primary-genre requirement.

- [ ] **Step 5: Run tests**

Run: `cd frontend && npm test -- --run src/beatmaker/arrangement/validation.test.ts src/beatmaker/genres/index.test.ts`

Expected: PASS for fixture contracts and legacy normalization. The richer primary-genre minimum is added with its data in Task 2 so this task never commits a failing suite.

- [ ] **Step 6: Commit explicit files**

```bash
git add frontend/src/beatmaker/arrangement/types.ts frontend/src/beatmaker/arrangement/validation.ts frontend/src/beatmaker/arrangement/validation.test.ts frontend/src/beatmaker/genres/types.ts frontend/src/beatmaker/genres/index.ts frontend/src/beatmaker/genres/index.test.ts
git commit -m "define compatible arrangement contracts"
```

### Task 2: Primary Genre Phrase Libraries and Clean Defaults

**Files:**
- Create: `frontend/src/beatmaker/genres/variations.ts`
- Modify: `frontend/src/beatmaker/genres/postPunk.ts`
- Modify: `frontend/src/beatmaker/genres/metal.ts`
- Modify: `frontend/src/beatmaker/genres/punk.ts`
- Modify: `frontend/src/beatmaker/genres/drumAndBass.ts`
- Modify: `frontend/src/beatmaker/genres/reggaeton.ts`
- Modify: `frontend/src/beatmaker/genres/index.test.ts`

**Interfaces:**
- Consumes: `GenreVariationLibrary` and validators from Task 1.
- Produces: curated phrase libraries and `sounds.riff` for all five primary genres.

- [ ] **Step 1: Extend registry tests with musical invariants**

Assert every primary genre exposes at least two progressions, two section templates, and two named phrases for drums, bass, riff, and chords. Also assert unique phrase IDs, exact sixteen-step text, valid section durations (2 bars for intro/outro and 4 for all others), progression degrees 1–7, at least one verse and chorus per template, and cleaned patch constraints: non-metal default drive at most `0.7`, and no default patch with drive above `0.5` may also have both delay and reverb above `0.4`.

- [ ] **Step 2: Run tests and verify failure**

Run: `cd frontend && npm test -- --run src/beatmaker/genres/index.test.ts`

Expected: FAIL because primary variation libraries and riff patches are missing.

- [ ] **Step 3: Add reusable section templates and curated phrase data**

Create at least two complete alternatives for drums, bass, riff, and chords in each primary genre. Use named phrases that communicate intent in the UI. Add at least two progressions and two section templates per primary genre.

- [ ] **Step 4: Add separate riff patches and clean harsh defaults**

Add a genre-appropriate `sounds.riff` patch for each primary genre. Reduce only preset drive/effects that violate the test constraints; preserve metal's intentionally driven identity and do not alter user-edited patches at runtime.

- [ ] **Step 5: Run registry tests**

Run: `cd frontend && npm test -- --run src/beatmaker/genres/index.test.ts src/beatmaker/arrangement/validation.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit explicit files**

```bash
git add frontend/src/beatmaker/genres/variations.ts frontend/src/beatmaker/genres/postPunk.ts frontend/src/beatmaker/genres/metal.ts frontend/src/beatmaker/genres/punk.ts frontend/src/beatmaker/genres/drumAndBass.ts frontend/src/beatmaker/genres/reggaeton.ts frontend/src/beatmaker/genres/index.test.ts
git commit -m "add curated genre variation libraries"
```

### Task 3: Seeded Generator and Compatibility Scorer

**Files:**
- Create: `frontend/src/beatmaker/arrangement/random.ts`
- Create: `frontend/src/beatmaker/arrangement/compatibility.ts`
- Create: `frontend/src/beatmaker/arrangement/compatibility.test.ts`
- Create: `frontend/src/beatmaker/arrangement/generator.ts`
- Create: `frontend/src/beatmaker/arrangement/generator.test.ts`

**Interfaces:**
- Consumes: Task 1 contracts and Task 2 phrase libraries.
- Produces: `scoreArrangement(genre: GenreDefinition, arrangement: Arrangement): CompatibilityResult`, `generateSong(genre: GenreDefinition, seed: number, recentIds?: readonly string[]): GenerationResult`, and `generatePart(genre: GenreDefinition, base: Arrangement, part: ArrangementPart, seed: number, recentIds?: readonly string[]): GenerationResult`.

- [ ] **Step 1: Write scorer tests**

Test every hard failure from the spec and score behavior for kick/bass alignment, overcrowded simultaneous attacks, register overlap, chorus-versus-verse density, stable cadence, and recent-candidate similarity. Assert scores are clamped from 0 to 100 and hard failures always set `compatible` false.

- [ ] **Step 2: Run scorer tests and verify failure**

Run: `cd frontend && npm test -- --run src/beatmaker/arrangement/compatibility.test.ts`

Expected: FAIL because the scorer does not exist.

- [ ] **Step 3: Implement scorer**

Keep each scored rule a named pure function returning points and one finding. `compatible` is true only when hard failures are empty and score is at least 75.

- [ ] **Step 4: Run scorer tests**

Run: `cd frontend && npm test -- --run src/beatmaker/arrangement/compatibility.test.ts`

Expected: PASS.

- [ ] **Step 5: Write generator tests**

Assert identical seeds produce deeply equal arrangements, consecutive seeds produce distinct IDs, recent IDs are skipped, `generatePart` changes only the requested phrase selections, generated tempos remain within genre bounds, all generated structures obey section lengths, and a deliberately impossible library returns `{ ok: false, reason: 'No compatible alternative found' }` without altering the base arrangement.

- [ ] **Step 6: Run generator tests and verify failure**

Run: `cd frontend && npm test -- --run src/beatmaker/arrangement/generator.test.ts`

Expected: FAIL because seeded selection is missing.

- [ ] **Step 7: Implement bounded seeded selection**

Implement `mulberry32(seed: number): () => number`; search at most 32 candidates, score each, exclude recent IDs and the current part selection, and return the highest compatible result. Whole-song generation may select genre-valid tempo, key, scale, progression, and structure; part generation must preserve every non-target field exactly.

- [ ] **Step 8: Run arrangement tests**

Run: `cd frontend && npm test -- --run src/beatmaker/arrangement`

Expected: PASS.

- [ ] **Step 9: Commit explicit files**

```bash
git add frontend/src/beatmaker/arrangement/random.ts frontend/src/beatmaker/arrangement/compatibility.ts frontend/src/beatmaker/arrangement/compatibility.test.ts frontend/src/beatmaker/arrangement/generator.ts frontend/src/beatmaker/arrangement/generator.test.ts
git commit -m "generate and score compatible arrangements"
```

### Task 4: Session Version 2, Pending Changes, and History

**Files:**
- Modify: `frontend/src/beatmaker/session.ts`
- Modify: `frontend/src/beatmaker/session.test.ts`

**Interfaces:**
- Consumes: `Arrangement`, `ArrangementPart`, `generateSong`, and `generatePart` from Tasks 1 and 3.
- Produces: session version 2 with `arrangement`, `pendingArrangement`, `history`, `seed`, `queueSongVariation(session: Session): VariationUpdate`, `queuePartVariation(session: Session, part: ArrangementPart): VariationUpdate`, `activatePending(session: Session): Session`, and `previousArrangement(session: Session): Session`.

- [ ] **Step 1: Write migration and state-transition tests**

Test version-1 migration preserving levels, patches, enabled parts, keyboard settings, key, scale, progression, and custom grids; corrupt storage fallback; partial version-2 fallback; stopped immediate activation; playing pending state; merged multiple part requests; Next Song replacement of pending work; part-after-song modification; one history entry on activation; Previous restoration; ten-entry history bound; and genre change history reset.

- [ ] **Step 2: Run tests and verify failure**

Run: `cd frontend && npm test -- --run src/beatmaker/session.test.ts`

Expected: FAIL because version 2 and variation transitions do not exist.

- [ ] **Step 3: Implement version-2 session state and migration**

Make state helpers pure. `VariationUpdate` must carry the next session plus an error message when generation fails, allowing the UI to preserve the current arrangement and explain why.

- [ ] **Step 4: Run session tests**

Run: `cd frontend && npm test -- --run src/beatmaker/session.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit explicit files**

```bash
git add frontend/src/beatmaker/session.ts frontend/src/beatmaker/session.test.ts
git commit -m "persist pending arrangements and history"
```

### Task 5: Section-Aware Conductor and Atomic Activation

**Files:**
- Modify: `frontend/src/beatmaker/pattern.ts`
- Modify: `frontend/src/beatmaker/pattern.test.ts`
- Modify: `frontend/src/beatmaker/conductor.ts`
- Modify: `frontend/src/beatmaker/conductor.test.ts`

**Interfaces:**
- Consumes: active `Arrangement` and phrase lookup from prior tasks.
- Produces: riff `BandEvent`, section-aware `Tick` fields (`section`, `sectionBar`), `Conductor.queueArrangement(arrangement: Arrangement, clearLiveDegree: boolean)`, and `Conductor.consumeActivatedArrangement(): Arrangement | undefined`.

- [ ] **Step 1: Write pattern tests for riffs**

Test relative scale-degree riff symbols, octave markers, holds, rests, playable register normalization, and rejection of out-of-scale/invalid symbols.

- [ ] **Step 2: Run pattern tests and verify failure**

Run: `cd frontend && npm test -- --run src/beatmaker/pattern.test.ts`

Expected: FAIL because riff events do not exist.

- [ ] **Step 3: Implement riff-event parsing**

Extend `BandEvent` with `{ part: 'riff'; notes: number[]; steps: number; velocity: number }` and add riff input to `eventsForStep` without changing playable-lead behavior.

- [ ] **Step 4: Write conductor transition tests**

Assert automatic traversal through 2-bar intro, 4-bar verse/chorus, then looping; per-section phrase use; pending arrangement inactivity before step zero; atomic activation at step zero; merged part data arriving together; Next Song clearing `liveDegree`; part activation preserving it; and Tick reporting section position.

- [ ] **Step 5: Run conductor tests and verify failure**

Run: `cd frontend && npm test -- --run src/beatmaker/conductor.test.ts`

Expected: FAIL because section traversal and pending snapshots do not exist.

- [ ] **Step 6: Implement section traversal and activation**

Keep a private immutable active snapshot in `Conductor`; perform one pending swap before computing the first tick of a bar. Resolve phrase IDs through the active genre library and advance section counters only after a complete bar.

- [ ] **Step 7: Run pattern and conductor tests**

Run: `cd frontend && npm test -- --run src/beatmaker/pattern.test.ts src/beatmaker/conductor.test.ts`

Expected: PASS.

- [ ] **Step 8: Commit explicit files**

```bash
git add frontend/src/beatmaker/pattern.ts frontend/src/beatmaker/pattern.test.ts frontend/src/beatmaker/conductor.ts frontend/src/beatmaker/conductor.test.ts
git commit -m "play section-aware compatible arrangements"
```

### Task 6: Dedicated Riff Audio Channel and Gain Staging

**Files:**
- Modify: `frontend/src/beatmaker/engine/types.ts`
- Modify: `frontend/src/beatmaker/engine/AudioEngine.ts`
- Create: `frontend/src/beatmaker/engine/AudioEngine.test.ts`
- Modify: `frontend/src/beatmaker/session.ts`

**Interfaces:**
- Consumes: riff `BandEvent`, `sounds.riff`, arrangement activation, and version-2 mix state.
- Produces: `SynthPart` including `riff`, `MixPart` including `riff`, and `AudioEngine.queueArrangement(arrangement: Arrangement, clearLiveDegree: boolean)`.

- [ ] **Step 1: Write audio integration tests with Tone mocks**

Assert riff events call only the riff channel, lead press/release calls only the lead channel, the default master is `-6 dB`, version-2 default linear gains are drums `0.72`, bass `0.68`, chords `0.58`, riff `0.55`, lead `0.65`, and queue calls reach the conductor without mid-step mutation.

- [ ] **Step 2: Run tests and verify failure**

Run: `cd frontend && npm test -- --run src/beatmaker/engine/AudioEngine.test.ts`

Expected: FAIL because riff routing and cleaned levels are missing.

- [ ] **Step 3: Add riff routing and cleaned headroom**

Create a fourth backing `SynthChannel` for riff, a separate mixer node, patch application, disposal, and event routing. Keep the limiter at `-1 dB` only as protection and set normal summed headroom through the master/part defaults.

- [ ] **Step 4: Run engine and session tests**

Run: `cd frontend && npm test -- --run src/beatmaker/engine/AudioEngine.test.ts src/beatmaker/session.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit explicit files**

```bash
git add frontend/src/beatmaker/engine/types.ts frontend/src/beatmaker/engine/AudioEngine.ts frontend/src/beatmaker/engine/AudioEngine.test.ts frontend/src/beatmaker/session.ts
git commit -m "route backing riffs with cleaner gain staging"
```

### Task 7: Variation Controls and Bar-Boundary Feedback

**Files:**
- Create: `frontend/src/components/beatmaker/VariationStrip.tsx`
- Create: `frontend/src/components/beatmaker/VariationStrip.test.tsx`
- Modify: `frontend/src/components/beatmaker/BeatMaker.tsx`

**Interfaces:**
- Consumes: Task 4 session transitions and Task 5 activation notification.
- Produces: accessible Next/Previous controls, compatibility status, structure summary, pending-bar feedback, and a riff band toggle/level control.

- [ ] **Step 1: Write component tests**

Test visible structure and compatibility copy; each Next button dispatches the correct callback; pending state reads `Changes next bar`; Previous disables with empty history and restores when available; generation failure uses `role="alert"`; all controls have unique accessible names; and no progress-bar semantics are used for compatibility.

- [ ] **Step 2: Run component tests and verify failure**

Run: `cd frontend && npm test -- --run src/components/beatmaker/VariationStrip.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Build `VariationStrip`**

Render current or pending arrangement names, a compact section list, `Compatibility NN%` with the top finding, Previous/Next Song, and Next buttons for all four generated parts. Use normal buttons and text status rather than misleading progress bars.

- [ ] **Step 4: Integrate session transitions with Beat Maker**

Wire stopped changes to immediate activation and playing changes through `AudioEngine.queueArrangement`. On conductor activation, call `activatePending` once. Update `bandSong`, genre switching, reset, patches, levels, and band toggles for the version-2 arrangement and riff part.

- [ ] **Step 5: Run component and existing Beat Maker tests**

Run: `cd frontend && npm test -- --run src/components/beatmaker/VariationStrip.test.tsx src/beatmaker`

Expected: PASS.

- [ ] **Step 6: Commit explicit files**

```bash
git add frontend/src/components/beatmaker/VariationStrip.tsx frontend/src/components/beatmaker/VariationStrip.test.tsx frontend/src/components/beatmaker/BeatMaker.tsx
git commit -m "add compatible next-song controls"
```

### Task 8: Fret Commands, Documentation, and Full Verification

**Files:**
- Modify: `frontend/src/assistant/bus.ts`
- Modify: `frontend/src/assistant/engine.ts`
- Modify: `frontend/src/assistant/engine.test.ts`
- Modify: `README.md`
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/ROADMAP.md`

**Interfaces:**
- Consumes: Beat Maker handlers from Task 7.
- Produces: `BeatAction` variants `{ type: 'nextSong' }`, `{ type: 'previousSong' }`, and `{ type: 'nextPart'; part: ArrangementPart }`, plus documented behavior.

- [ ] **Step 1: Write assistant parsing tests**

Assert `next song`, `another song`, `previous song`, `another bass line`, `change the drums`, `new riff`, and `different chords` produce exactly one intended action and do not collide with mute/unmute, beat A/B, synth-tweak, or `surprise me` behavior.

- [ ] **Step 2: Run assistant tests and verify failure**

Run: `cd frontend && npm test -- --run src/assistant/engine.test.ts`

Expected: FAIL because variation actions are not recognized.

- [ ] **Step 3: Add command-bus actions and offline parsing**

Handle the three new action shapes in `BeatMaker.tsx`. Update suggestion chips so the feature is discoverable without requiring live AI.

- [ ] **Step 4: Update product documentation**

Document local seeded generation, phrase-library extension, compatibility meaning/limitations, history, section traversal, and the fact that Next Part changes composition while preserving sound patches.

- [ ] **Step 5: Run the complete automated suite**

Run:

```bash
cd frontend && npm test -- --run
cd frontend && npm run build
cd backend && .venv/bin/pytest
```

Expected: frontend tests PASS with zero failures, production build PASS, backend tests PASS. Report skips separately from passes.

- [ ] **Step 6: Verify the browser flow**

Open the local Beat Maker and verify genre selection, initial playback, Next Song, each Next Part, simultaneous pending changes, next-bar activation, audible section traversal, Previous, riff toggle/level, compatibility feedback, localStorage reload, and no browser-console errors. Record exact observed results; do not call synthetic Tone mocks audible verification.

- [ ] **Step 7: Review scope and diff**

Run `git status --short`, `git diff --check`, and inspect every changed file. Confirm there is no transcription, karaoke, DAW timeline, network AI, or unrelated repository work in the diff.

- [ ] **Step 8: Commit explicit files**

```bash
git add frontend/src/assistant/bus.ts frontend/src/assistant/engine.ts frontend/src/assistant/engine.test.ts frontend/src/components/beatmaker/BeatMaker.tsx README.md docs/ARCHITECTURE.md docs/ROADMAP.md docs/superpowers/specs/2026-12-13-compatible-song-variations-design.md docs/superpowers/plans/2026-12-13-compatible-song-variations.md
git commit -m "complete compatible song variation workflow"
```

Do not push. Ask the user for explicit confirmation immediately before `git push origin main`.
