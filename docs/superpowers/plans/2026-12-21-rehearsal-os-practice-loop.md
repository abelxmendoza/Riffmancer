# Rehearsal OS Practice Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish Slice 2 as a reliable desktop-local practice workflow with authoritative project state, queued local analysis, synchronized looping/metronome/time controls, tuner and take comparison, responsive UI, and a clean optimized build.

**Architecture:** Keep the committed workstation shell and the current Slice 2 work, but move project-critical practice state from `localStorage` into a versioned backend workspace manifest with optimistic revisions. Run spectral analysis through a persisted single-worker job manager, and make the existing project transport the sole coordinator for loop, count-in, metronome, stems, waveform, and time/pitch state. Keep DSP/model boundaries replaceable and label native linked speed/pitch honestly.

**Tech Stack:** React 19, TypeScript, Vite, Vitest, Web Audio, WaveSurfer, Tone.js, FastAPI, Pydantic, NumPy, pytest

**Spec:** `docs/superpowers/specs/2026-12-20-rehearsal-os-hybrid-workstation-design.md`

## Global Constraints

- Release targets are current Chrome and Edge on macOS, Windows, and Linux with FastAPI bound to loopback.
- Safari and Firefox are best-effort; unavailable browser APIs degrade visibly.
- Project source audio is immutable; derived output and manifests publish atomically.
- Beat Maker musical decisions remain pure TypeScript; Tone.js stays behind audio-engine boundaries.
- Project-critical state is backend-authoritative and must not depend only on `localStorage`.
- Practice speed range is exactly `0.5x` through `1.5x`; pitch range is exactly `-6` through `+6` semitones.
- Native Web Audio does not claim independent pitch/time stretching; expose it as linked/experimental until an approved engine exists.
- Core local workflows require no account, telemetry, or external request.
- Preserve all unrelated and concurrent checkout edits; stage only task-owned file paths.

## Review Focus

- A stale browser revision must receive HTTP 409 and must never overwrite a newer workspace manifest (Task 1 tests).
- Silent, very short, corrupt, and non-WAV inputs must produce partial/failed analysis state without mutating source audio (Task 3 tests).
- Project switching during playback, analysis, metronome, or tuner use must stop old resources and prevent late results from entering the new project (Tasks 2, 3, and 4 tests).
- Microphone denial, browser interruption, and repeated stop must release tracks, AudioNodes, frames, and timers exactly once (Task 5 tests).
- Unsupported or overloaded audio processing must preserve playback/recordings, show an honest status, and avoid duplicated clocks (Tasks 4 and 6 tests).

---

### Task 1: Backend-authoritative workspace manifest

**Files:**
- Create: `backend/app/schemas/workspace.py`
- Create: `backend/app/services/workspace.py`
- Create: `backend/app/api/workspace.py`
- Create: `backend/tests/test_workspace.py`
- Modify: `backend/app/main.py`
- Modify: `backend/app/schemas/__init__.py`
- Modify: `backend/app/services/project_repository.py`

**Interfaces:**
- Consumes: `ProjectRepository.project_dir(project_id: str) -> Path`.
- Produces: `WorkspaceManifest`, `PracticeState`, `WorkspaceUpdate`, and `WorkspaceService.get/update`; `GET /api/projects/{project_id}/workspace`; `PUT /api/projects/{project_id}/workspace`.
- `WorkspaceManifest` fields: `schema_version: Literal[1]`, `revision: int`, `project_id: str`, `updated_at: datetime`, `practice: PracticeState`.
- `PracticeState` fields: `loop`, `markers`, `playback_rate`, `pitch_semitones`, `metronome_enabled`, `metronome_bpm`.
- `WorkspaceUpdate` contains `expected_revision: int` and the complete replacement `practice: PracticeState`.

- [ ] **Step 1: Write failing manifest tests**

Add tests named `test_workspace_defaults_for_existing_project`, `test_workspace_update_increments_revision_and_survives_restart`, `test_stale_workspace_update_returns_409`, `test_workspace_migration_preserves_unknown_project_metadata`, and `test_failed_workspace_write_keeps_previous_manifest`. Assert a new project lazily returns revision `0`, the first update returns revision `1`, stale `expected_revision=0` returns 409 after revision 1 exists, `project.json` is unchanged, and an interrupted atomic write leaves the last valid `workspace.json` readable.

- [ ] **Step 2: Run the focused backend test and verify RED**

Run: `cd backend && .venv/bin/pytest tests/test_workspace.py -q`

Expected: FAIL because workspace schemas/routes do not exist.

- [ ] **Step 3: Implement the workspace schemas and service**

Implement `WorkspaceService.get(project_id: str) -> WorkspaceManifest` and `WorkspaceService.update(project_id: str, update: WorkspaceUpdate) -> WorkspaceManifest`. Store `<project>/workspace.json`, write `<project>/.workspace.next`, copy the previous valid file to `<project>/workspace.backup.json`, then atomically replace. Raise `WorkspaceRevisionConflict` when revisions differ. Clamp BPM to `40..240`, playback rate to `0.5..1.5`, pitch to `-6..6`, and reject loops shorter than `0.25` seconds.

- [ ] **Step 4: Register REST routes and stable errors**

Register `WorkspaceService` on `app.state.workspace`. Return 404 for a missing project, 409 with `detail: "Workspace changed in another tab. Reload before saving."` for a stale revision, and 422 for invalid practice state.

- [ ] **Step 5: Run backend tests and verify GREEN**

Run: `cd backend && .venv/bin/pytest tests/test_workspace.py tests/test_api.py -q`

Expected: PASS.

- [ ] **Step 6: Commit only Task 1 files**

```bash
git add -- backend/app/schemas/workspace.py backend/app/services/workspace.py backend/app/api/workspace.py backend/tests/test_workspace.py backend/app/main.py backend/app/schemas/__init__.py backend/app/services/project_repository.py
git commit -m "persist rehearsal workspace state"
```

### Task 2: Frontend workspace synchronization

**Files:**
- Create: `frontend/src/practice/repository.ts`
- Create: `frontend/src/practice/repository.test.ts`
- Create: `frontend/src/practice/usePracticeProject.ts`
- Create: `frontend/src/practice/usePracticeProject.test.tsx`
- Modify: `frontend/src/practice/types.ts`
- Modify: `frontend/src/practice/store.ts`
- Modify: `frontend/src/components/workstation/PracticeWorkspace.tsx`
- Modify: `frontend/src/services/api.ts`
- Modify: `frontend/src/types.ts`

**Interfaces:**
- Consumes: Task 1 `WorkspaceManifest` API.
- Produces: `getWorkspace(projectId): Promise<WorkspaceManifest>`, `saveWorkspace(projectId, update): Promise<WorkspaceManifest>`, and `usePracticeProject(projectId, durationSeconds)` returning `{state, setState, revision, saveStatus, conflict, reload}`.

- [ ] **Step 1: Write failing repository and hook tests**

Test default loading, clamping `1.7` to `1.5`, debounced save using the last revision, 409 conflict exposure without retrying or overwriting, corrupt legacy `localStorage` fallback, migration of one valid legacy practice record, project switch cancellation, and ignoring a late save response from the previous project.

- [ ] **Step 2: Run the focused frontend tests and verify RED**

Run: `cd frontend && npm test -- --run src/practice/repository.test.ts src/practice/usePracticeProject.test.tsx`

Expected: FAIL because the repository and hook do not exist.

- [ ] **Step 3: Implement API types and repository**

Add camelCase frontend types matching the backend JSON contract through explicit conversion functions. `saveWorkspace` sends the complete practice state plus `expected_revision`. Preserve `loadPracticeState` only as a one-time legacy migration helper; new saves go to the backend.

- [ ] **Step 4: Implement `usePracticeProject`**

Use an abortable load per project, a 300 ms debounced save, and a monotonically increasing request token. Do not auto-merge a 409. Set `conflict` and expose `reload()`.

- [ ] **Step 5: Connect `PracticeWorkspace` and conflict UI**

Replace direct `localStorage` persistence with the hook. Show “Saved locally,” “Saving…,” “Could not save,” or “Changed in another tab” beside the Practice heading. The conflict action reloads backend state after confirmation and does not discard silently.

- [ ] **Step 6: Run focused and existing practice tests**

Run: `cd frontend && npm test -- --run src/practice src/components/workstation/WorkstationShell.test.tsx`

Expected: PASS.

- [ ] **Step 7: Commit only Task 2 files**

```bash
git add -- frontend/src/practice/repository.ts frontend/src/practice/repository.test.ts frontend/src/practice/usePracticeProject.ts frontend/src/practice/usePracticeProject.test.tsx frontend/src/practice/types.ts frontend/src/practice/store.ts frontend/src/components/workstation/PracticeWorkspace.tsx frontend/src/services/api.ts frontend/src/types.ts
git commit -m "sync practice state with local backend"
```

### Task 3: Persisted background analysis jobs

**Files:**
- Modify: `backend/app/schemas/analysis.py`
- Modify: `backend/app/services/analysis.py`
- Modify: `backend/app/api/analysis.py`
- Modify: `backend/app/main.py`
- Modify: `backend/tests/test_analysis.py`
- Modify: `frontend/src/services/api.ts`
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/components/workstation/SongMapPanel.tsx`

**Interfaces:**
- Consumes: current `AnalysisProvider` methods and `ProjectRepository`.
- Produces: `AnalysisManager.start/get/close`; `AnalysisJob` with statuses `queued | running | completed | failed | interrupted`, stage, timestamps, optional result, and stable error fields.
- `POST /api/projects/{id}/analysis` returns HTTP 202 and an `AnalysisJob`; `GET` returns the current persisted job or 404.

- [ ] **Step 1: Extend failing analysis tests**

Add tests for non-blocking 202 response, queued-to-running-to-completed persistence, one active job per project, queue-full response, restart recovery to `interrupted`, independent tempo failure with harmony/sections preserved, silent/short input, corrupt input, and source SHA/file bytes unchanged.

- [ ] **Step 2: Run analysis tests and verify RED**

Run: `cd backend && .venv/bin/pytest tests/test_analysis.py -q`

Expected: FAIL because analysis currently completes inside the POST lifecycle and has no persisted job state.

- [ ] **Step 3: Implement `AnalysisManager`**

Follow the existing `SeparationManager` pattern with one daemon worker and bounded queue size `4`. Persist `<project>/analysis/job.json` on every transition and publish `analysis-v1.json` atomically. `close()` marks active work interrupted. Keep tempo, harmony, and section provider calls independently guarded.

- [ ] **Step 4: Update API and app lifespan**

Register the manager, call `close()` during application shutdown, and translate active/queue/provider failures into stable 409/429/503 responses.

- [ ] **Step 5: Add frontend polling and stale-project cancellation**

`SongMapPanel` polls every 800 ms only while queued/running. It cancels polling on project switch, shows honest stage text, renders partial completed results, and never displays a late result for a different project.

- [ ] **Step 6: Run backend and frontend analysis tests**

Run: `cd backend && .venv/bin/pytest tests/test_analysis.py tests/test_separation.py -q`

Run: `cd frontend && npm test -- --run src/components/workstation/SongMapPanel.test.tsx`

Expected: PASS.

- [ ] **Step 7: Commit only Task 3 files**

```bash
git add -- backend/app/schemas/analysis.py backend/app/services/analysis.py backend/app/api/analysis.py backend/app/main.py backend/tests/test_analysis.py frontend/src/services/api.ts frontend/src/types.ts frontend/src/components/workstation/SongMapPanel.tsx frontend/src/components/workstation/SongMapPanel.test.tsx
git commit -m "queue local song analysis"
```

### Task 4: One coordinated practice transport

**Files:**
- Create: `frontend/src/audio/Metronome.test.ts`
- Create: `frontend/src/audio/TimePitchProcessor.test.ts`
- Create: `frontend/src/components/workstation/PracticeControlsBar.test.tsx`
- Modify: `frontend/src/audio/Metronome.ts`
- Modify: `frontend/src/audio/TimePitchProcessor.ts`
- Modify: `frontend/src/audio/SharedStemTransport.ts`
- Modify: `frontend/src/audio/SharedStemTransport.test.ts`
- Modify: `frontend/src/workstation/transport.ts`
- Modify: `frontend/src/workstation/transport.test.ts`
- Modify: `frontend/src/components/workstation/PracticeControlsBar.tsx`
- Modify: `frontend/src/components/StemMixer.tsx`
- Modify: `frontend/src/components/WaveformPlayer.tsx`

**Interfaces:**
- Consumes: Task 2 practice state.
- Produces: extended `TransportAdapter` optional `seek`, `setLoop`, and `setTimePitch` methods; `ProjectTransport.play()` count-in coordination; `PracticeMetronome` scheduling through an injected clock/context for deterministic tests.

- [ ] **Step 1: Write failing coordination tests**

Test exactly one active source, one/two-bar count-in before project playback, cancellation of count-in on stop/project switch, loop propagation to waveform and stems, `0.5..1.5` rate clamping, `±6` pitch clamping, repeated loop math, no duplicated metronome timers, and clean disposal after rapid start/stop.

- [ ] **Step 2: Run focused transport tests and verify RED**

Run: `cd frontend && npm test -- --run src/workstation/transport.test.ts src/audio/Metronome.test.ts src/audio/TimePitchProcessor.test.ts src/audio/SharedStemTransport.test.ts`

Expected: FAIL on missing coordinated count-in and the current `1.25` maximum.

- [ ] **Step 3: Extend transport interfaces and metronome injection**

Add optional adapter methods without moving audio ownership into React components. Inject timer and AudioContext factories into `PracticeMetronome`; production defaults use browser APIs. `ProjectTransport.stop()` invalidates a pending count-in token before stopping adapters.

- [ ] **Step 4: Make speed/pitch status honest**

Set the native processor label to “Linked speed/pitch · experimental.” If independent pitch is unavailable, the control explains that pitch changes also affect effective playback speed. Do not label it studio-quality time stretching.

- [ ] **Step 5: Wire waveform and stem adapters to the project transport**

Register one active project adapter for the visible playback mode, unregister on unmount/project change, and propagate position/duration/playing state back to `ProjectTransport`. Never run original waveform and stem clocks simultaneously.

- [ ] **Step 6: Run focused tests and build**

Run: `cd frontend && npm test -- --run src/workstation src/audio src/components/workstation/PracticeControlsBar.test.tsx`

Run: `cd frontend && npm run build`

Expected: PASS; build contains no TypeScript error.

- [ ] **Step 7: Commit only Task 4 files**

```bash
git add -- frontend/src/audio/Metronome.ts frontend/src/audio/Metronome.test.ts frontend/src/audio/TimePitchProcessor.ts frontend/src/audio/TimePitchProcessor.test.ts frontend/src/audio/SharedStemTransport.ts frontend/src/audio/SharedStemTransport.test.ts frontend/src/workstation/transport.ts frontend/src/workstation/transport.test.ts frontend/src/components/workstation/PracticeControlsBar.tsx frontend/src/components/workstation/PracticeControlsBar.test.tsx frontend/src/components/StemMixer.tsx frontend/src/components/WaveformPlayer.tsx
git commit -m "coordinate rehearsal transport"
```

### Task 5: Tuner and take lifecycle hardening

**Files:**
- Create: `frontend/src/components/workstation/TakeComparisonPanel.test.tsx`
- Modify: `frontend/src/audio/MicTuner.ts`
- Modify: `frontend/src/audio/MicTuner.test.ts`
- Modify: `frontend/src/components/beatmaker/InstrumentTuner.tsx`
- Modify: `frontend/src/components/beatmaker/InstrumentTuner.test.tsx`
- Modify: `frontend/src/components/workstation/TakeComparisonPanel.tsx`
- Modify: `frontend/src/takes/store.ts`
- Modify: `frontend/src/takes/store.test.ts`

**Interfaces:**
- Consumes: stabilized `MicTuner`, existing `RecordedTake`, and Task 2 selected-project lifecycle.
- Produces: tuner/take panels that cancel resources on unmount/project switch and never ingest or audition the wrong project.

- [ ] **Step 1: Add failing lifecycle and comparison tests**

Cover permission denial, ended microphone track, detector failure, repeated stop, component unmount while permission is pending, changing tuning while listening, deleting the active audition take, object URL revocation, A/B selection after a take disappears, and project switch while ingestion is pending.

- [ ] **Step 2: Run focused tests and verify RED where coverage is missing**

Run: `cd frontend && npm test -- --run src/audio/MicTuner.test.ts src/components/beatmaker/InstrumentTuner.test.tsx src/components/workstation/TakeComparisonPanel.test.tsx src/takes/store.test.ts`

Expected: new tests expose any missing cancellation/object-URL cleanup.

- [ ] **Step 3: Implement minimal lifecycle fixes**

Use abort/request generation tokens for pending starts and ingests. Revoke only URLs owned by the component/store. Preserve the dry recording blob and selected tuning metadata.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run the Step 2 command.

Expected: PASS.

- [ ] **Step 5: Commit only Task 5 files**

```bash
git add -- frontend/src/audio/MicTuner.ts frontend/src/audio/MicTuner.test.ts frontend/src/components/beatmaker/InstrumentTuner.tsx frontend/src/components/beatmaker/InstrumentTuner.test.tsx frontend/src/components/workstation/TakeComparisonPanel.tsx frontend/src/components/workstation/TakeComparisonPanel.test.tsx frontend/src/takes/store.ts frontend/src/takes/store.test.ts
git commit -m "harden rehearsal input lifecycle"
```

### Task 6: Practice UX, accessibility, and capability truth

**Files:**
- Create: `frontend/src/components/workstation/PracticeWorkspace.test.tsx`
- Create: `frontend/src/components/workstation/SongMapPanel.test.tsx`
- Modify: `frontend/src/components/workstation/PracticeWorkspace.tsx`
- Modify: `frontend/src/components/workstation/SongMapPanel.tsx`
- Modify: `frontend/src/components/workstation/StatusBadge.tsx`
- Modify: `frontend/src/components/workstation/WorkstationShell.test.tsx`
- Modify: `frontend/src/lib/features.ts`
- Modify: `frontend/src/lib/features.test.ts`

**Interfaces:**
- Consumes: Tasks 2–5 state/job/transport surfaces.
- Produces: task-oriented Practice UI with non-obscuring docks, keyboard-accessible controls, mobile Performance mode, and accurate capability statuses.

- [ ] **Step 1: Write failing interaction/accessibility tests**

Test empty/imported/analyzing/partial/ready/conflict states; keyboard navigation; visible focus; status labels; loop/marker selection; mobile Performance mode hiding nonessential inspectors; recorder/Fret docks not covering the active transport; unavailable mic/MIDI/audio APIs; and project switch cleanup.

- [ ] **Step 2: Run component tests and verify RED**

Run: `cd frontend && npm test -- --run src/components/workstation/PracticeWorkspace.test.tsx src/components/workstation/SongMapPanel.test.tsx src/components/workstation/WorkstationShell.test.tsx src/lib/features.test.ts`

Expected: FAIL on missing state-specific and mobile assertions.

- [ ] **Step 3: Implement progressive disclosure and status copy**

Keep song map, active playback, loop, tuner, and recording actions visible. Move analysis details and advanced controls into disclosures. Status text must use the design vocabulary: Ready locally, Optional component not installed, Model download required, Processing locally, Cloud-assisted, External service, Experimental.

- [ ] **Step 4: Run component and full frontend tests**

Run: `cd frontend && npm test -- --run`

Expected: all tests PASS with separate test/file counts and no skipped tests counted as passes.

- [ ] **Step 5: Commit only Task 6 files**

```bash
git add -- frontend/src/components/workstation/PracticeWorkspace.tsx frontend/src/components/workstation/PracticeWorkspace.test.tsx frontend/src/components/workstation/SongMapPanel.tsx frontend/src/components/workstation/SongMapPanel.test.tsx frontend/src/components/workstation/StatusBadge.tsx frontend/src/components/workstation/WorkstationShell.test.tsx frontend/src/lib/features.ts frontend/src/lib/features.test.ts
git commit -m "refine rehearsal practice UX"
```

### Task 7: Code splitting, release verification, and documentation

**Files:**
- Create: `frontend/scripts/check-bundle-size.mjs`
- Modify: `frontend/package.json`
- Modify: `frontend/vite.config.ts`
- Modify: `frontend/src/components/workstation/WorkstationShell.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `README.md`
- Modify: `docs/ROADMAP.md`

**Interfaces:**
- Consumes: completed Slice 2 workspaces.
- Produces: lazy-loaded heavy workspaces and `npm run build:verify` enforcing a main entry chunk below `400 kB` minified and reporting gzip sizes.

- [ ] **Step 1: Write the bundle-budget check first**

Enable `build.manifest: true` in `vite.config.ts`. Implement the script contract test as a fixture-driven Node test or direct script self-test: it resolves the `isEntry` asset from Vite's manifest, exits 0 when that file is `399999` bytes, exits 1 when it is `400001` bytes, and ignores lazy AudioEngine/workspace chunks.

- [ ] **Step 2: Run the bundle check and verify the current build fails the budget**

Run: `cd frontend && npm run build && node scripts/check-bundle-size.mjs dist/.vite/manifest.json`

Expected: FAIL because the current main entry is approximately `504 kB` minified.

- [ ] **Step 3: Lazy-load heavyweight workspaces**

Use `React.lazy` and `Suspense` at workspace boundaries. Preserve selected workspace and transport state outside lazy components. Keep loading copy accessible and do not lazy-load the small global header/transport.

- [ ] **Step 4: Add `build:verify` and update product documentation**

`build:verify` runs `npm run build` followed by the bundle check. README documents desktop-local topology, supported browsers, analysis/practice features, linked speed/pitch limitation, optional microphone permission, and local data behavior. ROADMAP marks only verified Slice 2 capabilities complete.

- [ ] **Step 5: Run complete automated verification**

Run: `cd backend && .venv/bin/pytest -q`

Run: `cd frontend && npm test -- --run`

Run: `cd frontend && npm run build:verify`

Expected: backend and frontend PASS counts reported separately; build passes the `400 kB` main-entry budget.

- [ ] **Step 6: Run desktop-local browser smoke tests**

Start FastAPI on `127.0.0.1:8000` and Vite on `127.0.0.1:5173`. In Chrome/Edge-equivalent browser automation, verify: import a WAV; start and poll analysis; create A/B loop; change speed; toggle metronome; deny then grant tuner permission using browser fixtures; switch projects while stopped and playing; compare two takes; resize to mobile Performance mode; open Suno links only by explicit click. Record browser console errors separately from expected permission warnings.

- [ ] **Step 7: Commit only Task 7 files**

```bash
git add -- frontend/scripts/check-bundle-size.mjs frontend/package.json frontend/vite.config.ts frontend/src/components/workstation/WorkstationShell.tsx frontend/src/App.tsx README.md docs/ROADMAP.md
git commit -m "verify rehearsal practice release"
```

## Self-review results

- **Spec coverage:** This plan completes the Slice 2 practice loop, desktop-local persistence, processing/error truth, transport ownership, tuner/takes, responsive UX, and verification. Charts/transcription, arrangement completion, multitrack editing, integrations, and rehearsal export remain separate future plans by design.
- **Step scan:** Each implementation step names one interface or one bounded UI/test change; current in-progress files are modified rather than recreated.
- **Type consistency:** Backend workspace uses snake_case JSON matching Pydantic; frontend conversion functions own camelCase. `WorkspaceManifest.revision` is the only optimistic-concurrency token. Analysis status belongs to `AnalysisJob`; per-result status stays completed/failed.
- **Review Focus:** Each of the five listed risks has explicit tests in Tasks 1, 3, 4, 5, and 6.
- **Proportion:** The plan specifies public contracts, test assertions, and task boundaries without transcribing DSP or component bodies.
