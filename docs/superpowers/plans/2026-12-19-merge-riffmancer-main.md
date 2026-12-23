# Riffmancer Main-Branch Merge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Use superpowers:using-git-worktrees before creating the isolated merge checkout. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Safely integrate `feature/compatible-song-variations` into `main` after independently verifying the complete local workstation, Suno vocal-replacement workflow, and revised landing page.

**Architecture:** Treat the feature branch as one release candidate and perform the merge in a dedicated worktree so unrelated edits in the active checkout cannot leak into `main`. Refresh remote state first, verify the candidate before and after the merge commit, and stop for explicit user confirmation before pushing `main`.

**Tech Stack:** Git worktrees, Python 3.11/FastAPI/pytest, React 19/TypeScript/Vite/Vitest, existing repository pre-commit checks

**Spec:** `docs/superpowers/specs/2026-12-20-rehearsal-os-hybrid-workstation-design.md`; product boundary and verified capabilities are documented in `README.md` and `docs/ROADMAP.md`.

## Global Constraints

- Never push `main` or another shared/production branch without explicit confirmation immediately before the push.
- Never stage or commit the existing unrelated changes in `backend/app/services/audio.py`, `backend/tests/test_api.py`, `frontend/src/components/UploadPanel.tsx`, or the tuner draft documents unless a separate task owns them.
- Never use `git add -A`, `git add .`, `git reset --hard`, `git checkout --`, or `--no-verify`.
- Create the merge in an isolated worktree from freshly fetched `origin/main`; do not merge inside the dirty feature checkout.
- Report backend passes, frontend passes, failures, and skips separately; never count skips as passes.
- The main Vite entry must remain at or below `400000` minified bytes through `npm run build:verify`.
- Synthetic browser tests do not establish physical microphone, MIDI hardware, real Demucs model, or real faster-whisper validation.

## Review Focus

- Remote `main` may advance after this plan is written; Task 1 must fetch and recompute ancestry before any merge.
- The active feature checkout contains unrelated edits; Task 1 must prove that the candidate commit contains only committed branch history.
- Merge conflicts in shared workstation files may silently discard either side; Task 3 requires explicit conflict-file review and forbids blanket ours/theirs resolution.
- Optional Demucs and faster-whisper installations may be absent; Task 2 verifies graceful capability status while keeping real-model validation distinct.
- A passing source build can still violate the entry-size budget; Tasks 2 and 4 both run `build:verify`.

---

### Task 1: Freeze and inspect the release candidate

**Files:**
- Inspect: repository branch and commit graph
- Preserve: all uncommitted files in the active checkout

**Interfaces:**
- Consumes: `feature/compatible-song-variations` and current `origin/main`
- Produces: immutable `CANDIDATE_SHA`, refreshed `MAIN_SHA`, ancestry report, and isolated merge-worktree path

- [ ] **Step 1: Record the active checkout without modifying it**

Run:

```bash
git status --short
git branch --show-current
git rev-parse HEAD
```

Expected: branch is `feature/compatible-song-variations`; unrelated dirty paths remain unstaged; record `HEAD` as `CANDIDATE_SHA`.

- [ ] **Step 2: Refresh remote refs**

Run:

```bash
git fetch origin --prune
git rev-parse origin/main
git rev-list --left-right --count origin/main..."$CANDIDATE_SHA"
```

Expected: record `origin/main` as `MAIN_SHA`; any nonzero left count triggers a fresh diff/conflict review rather than assuming the branch is still strictly ahead.

- [ ] **Step 3: Inspect the complete candidate diff**

Run:

```bash
git diff --check origin/main..."$CANDIDATE_SHA"
git diff --stat origin/main..."$CANDIDATE_SHA"
git log --oneline --decorate origin/main.."$CANDIDATE_SHA"
```

Expected: no whitespace errors; history includes the rehearsal foundation, section arrangements, queued analysis, Suno vocal replacement, release verification, and landing-page refocus.

- [ ] **Step 4: Create an isolated candidate worktree**

Follow `superpowers:using-git-worktrees` to choose and verify an ignored worktree directory, then create a detached worktree at `CANDIDATE_SHA`.

Expected: the worktree is clean and contains no uncommitted files from the active checkout.

---

### Task 2: Verify the candidate independently

**Files:**
- Verify: `backend/tests/`
- Verify: `frontend/src/**/*.test.ts` and `frontend/src/**/*.test.tsx`
- Verify: `frontend/dist/.vite/manifest.json`

**Interfaces:**
- Consumes: clean candidate worktree from Task 1
- Produces: backend, frontend, type/build, and bundle-budget evidence tied to `CANDIDATE_SHA`

- [ ] **Step 1: Install only missing locked/project dependencies if required**

Use the repository's existing Python virtual environment and frontend lockfile. Do not upgrade dependencies during merge preparation.

- [ ] **Step 2: Run the backend suite**

Run: `cd backend && .venv/bin/pytest -q`

Expected: all backend tests pass; report pass/fail/skip counts separately.

- [ ] **Step 3: Run the frontend suite**

Run: `cd frontend && npm test -- --run`

Expected: all frontend test files pass with no skipped tests represented as passes.

- [ ] **Step 4: Run production build verification**

Run: `cd frontend && npm run build:verify`

Expected: TypeScript and Vite pass; `check-bundle-size.mjs` reports the main entry at or below `400000` bytes.

- [ ] **Step 5: Record capability-validation limits**

Document whether Demucs, faster-whisper, microphone permission, and physical MIDI were exercised. Missing optional components are `SKIP`/not physically verified, not `PASS`.

---

### Task 3: Create and review the local merge commit

**Files:**
- Modify through Git merge only: files changed by `origin/main` and the candidate branch
- Do not modify: unrelated active-checkout files listed in Global Constraints

**Interfaces:**
- Consumes: verified `CANDIDATE_SHA` and refreshed `MAIN_SHA`
- Produces: local merge commit on `main`, not yet pushed

- [ ] **Step 1: Create a dedicated `main` worktree**

Follow `superpowers:using-git-worktrees`, check out local `main` in a separate worktree, then run:

```bash
git pull --ff-only origin main
git rev-parse HEAD
```

Expected: local `main` exactly matches refreshed `origin/main` before merging.

- [ ] **Step 2: Merge the immutable candidate**

Run:

```bash
git merge --no-ff "$CANDIDATE_SHA" -m "merge Riffmancer rehearsal and Suno workflow"
```

Expected: a local merge commit. If conflicts occur, stop and list each file; resolve each hunk by preserving both valid behaviors and run its focused tests before continuing. Never use blanket `--ours` or `--theirs`.

- [ ] **Step 3: Review the merge result**

Run:

```bash
git status --short
git diff --check HEAD^1..HEAD
git show --stat --oneline --decorate HEAD
```

Expected: clean worktree, no whitespace errors, and a merge diff consistent with the reviewed candidate.

---

### Task 4: Verify the exact merge commit

**Files:**
- Verify the same backend, frontend, and bundle surfaces as Task 2

**Interfaces:**
- Consumes: unpushed local merge commit from Task 3
- Produces: final release-gate evidence and merge commit SHA

- [ ] **Step 1: Run backend tests on the merge commit**

Run: `cd backend && .venv/bin/pytest -q`

Expected: same or better pass/fail/skip result as Task 2.

- [ ] **Step 2: Run frontend tests on the merge commit**

Run: `cd frontend && npm test -- --run`

Expected: same or better pass/fail/skip result as Task 2.

- [ ] **Step 3: Re-run production bundle verification**

Run: `cd frontend && npm run build:verify`

Expected: build passes and main entry remains at or below `400000` bytes.

- [ ] **Step 4: Present the release gate to the user**

Report `MAIN_SHA`, `CANDIDATE_SHA`, merge commit SHA, changed-file summary, backend results, frontend results, bundle bytes, unresolved limitations, and any merge conflicts resolved.

Expected: stop and request explicit approval to run `git push origin main`.

---

### Task 5: Push only after explicit confirmation

**Files:**
- Remote ref only: `origin/main`

**Interfaces:**
- Consumes: explicit user approval and verified local merge commit
- Produces: updated `origin/main` and post-push evidence

- [ ] **Step 1: Reconfirm the remote has not moved**

Run:

```bash
git fetch origin main
git rev-parse origin/main
```

Expected: `origin/main` still equals the `MAIN_SHA` merged in Task 3. If it moved, do not push; repeat Tasks 3–4 on the new head.

- [ ] **Step 2: Push the verified merge commit**

Only after explicit confirmation, run: `git push origin main`

Expected: push succeeds without force.

- [ ] **Step 3: Verify the remote result**

Run:

```bash
git ls-remote --heads origin main
git status --short
```

Expected: remote `main` points to the verified merge commit; active feature checkout's unrelated files remain untouched.

- [ ] **Step 4: Report completion and cleanup options**

Report the remote commit and CI status if available. Offer to remove only the dedicated merge worktrees after confirmation; do not delete the feature branch automatically.

## Self-review results

- Coverage: includes remote drift, isolated worktrees, full candidate and merge verification, explicit push approval, and post-push verification.
- Type/command consistency: `CANDIDATE_SHA` and `MAIN_SHA` are defined once and reused throughout.
- Proportion: integration steps contain exact gates and commands without restating feature implementation.
- Known limitation: real-model and physical-device checks remain separate from automated release gates unless the execution environment supports them.
