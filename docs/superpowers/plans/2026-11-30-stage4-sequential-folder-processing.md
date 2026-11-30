# Stage 4 Sequential Folder Processing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add folder selection, per-video setup and readiness review, then process eligible videos sequentially with continue-or-stop behavior.

**Architecture:** Main discovers and inspects videos and owns batch/job state. Renderer configures each video and reviews eligibility before starting. A sequential queue reuses the existing one-video VideoJobManager and reports per-video and aggregate outcomes.

**Tech Stack:** Electron, React, TypeScript, FFmpeg/FFprobe, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-stage4-sequential-folder-processing-design.md`

## Global Constraints

- Scan one folder level only; do not recurse.
- Process one video at a time in folder order.
- Preserve subtitle-first routing, audio transcription, consent, RAG, cancellation cleanup, and staged output publishing.
- Continue skips ineligible videos; Stop starts no jobs.
- A failed video does not stop later eligible videos; stopping the queue cancels the active job and starts no more.
- Paths, file inspection, and FFmpeg remain in main; IPC exposes only validated requests and sanitized metadata.
- Keep source videos untouched and detect output collisions before batch start.

## Review Focus

- Empty folder, unsupported files, and per-file probe failure: report clearly and still show the review for discovered supported candidates (Task 1 test: `reportsEmptyAndUninspectableFolderEntries`).
- Duplicate basenames or target-language-derived output collisions: mark all conflicting entries ineligible before processing (Task 2 test: `marksBatchOutputNameCollisionsIneligible`).
- User stops during a video: cancel active job, wait for terminal cleanup, and do not start another (Task 4 test: `stopsAfterCancellingActiveVideo`).
- A video fails: report failure and proceed to the next eligible video (Task 4 test: `continuesQueueAfterVideoFailure`).
- Qdrant library mutation during a batch: preserve existing per-video lock semantics and allow mutation between videos (Task 4 test: `releasesKnowledgeLockBetweenVideos`).

---

### Task 1: Folder Discovery and Batch Inspection

**Files:**

- Modify `src/shared/video-types.ts`
- Modify `src/main/index.ts`
- Modify `src/preload/index.ts` and `src/preload/index.d.ts`
- Create `src/main/jobs/batch-video-manager.ts`
- Create `src/main/jobs/__tests__/batch-video-manager.test.ts`
- Modify `src/main/media/probe.ts` only if inspection reuse requires a typed safe summary

**Interfaces:**

- `BatchVideoEntry = { entryId: string; displayName: string; inspection?: VideoInspection; issue?: string }`.
- `BatchInspection = { batchId: string; entries: BatchVideoEntry[] }`.
- Preload `chooseVideoFolder(): Promise<BatchInspection>`; main opens a folder picker, lists supported video extensions at the top level in deterministic filename order, probes each, and returns sanitized metadata with per-entry errors.
- Add a distinct `stopBatch(batchId: string): Promise<void>` API in a later task; do not expose paths.

- [x] **Step 1: Write failing tests** named `listsSupportedTopLevelVideosInFilenameOrder`, `doesNotScanNestedFolders`, and `reportsEmptyAndUninspectableFolderEntries`; assert extension filtering, stable ordering, and inspection errors represented per entry.
- [x] **Step 2: Run `pnpm test -- batch-video-manager.test.ts`** and confirm folder discovery is absent.
- [x] **Step 3: Implement folder selection and inspection** in main and the narrow typed preload API. Keep all selected paths in main under a generated batch ID and entry IDs.
- [x] **Step 4: Run focused tests and `pnpm typecheck`**; confirm sanitized summaries compile and the three behaviors pass.
- [x] **Step 5: Commit** as `feat: inspect videos from a selected folder`.

### Task 2: Per-Video Configuration and Readiness Review

**Files:**

- Modify `src/shared/video-types.ts`
- Modify `src/main/index.ts` and IPC authorization tests
- Modify `src/preload/index.ts` and `src/preload/index.d.ts`
- Modify `src/renderer/src/App.tsx` and `src/renderer/src/assets/main.css`
- Create `src/main/jobs/batch-video-selection.ts` and its tests

**Interfaces:**

- `BatchVideoSelection = { entryId: string; source: VideoSourceSelection; sourceSubtitleCodecs: string[]; targetLanguage: string; audioConsent: boolean }`.
- `BatchOutputPlan = { outputDirectoryId: string; outputDirectoryName: string }`; main stores the actual directory path.
- `BatchReadinessEntry = { entryId: string; displayName: string; eligible: boolean; reason?: string; sourceLabel?: string; targetLanguage?: string; outputName?: string }`.
- Renderer configures each video using its own inspected metadata. A batch output directory is selected once. Existing output files are detected during preflight and require an explicit per-output overwrite choice before Continue; duplicate planned output names are ineligible.
- Main validates each entry/source selection against stored inspection and computes safe output names; renderer cannot submit arbitrary paths.

- [x] **Step 1: Write failing readiness tests** named `requiresSupportedSubtitleOrSelectedAudio`, `requiresAudioConsentForAudioEntries`, `marksBatchOutputNameCollisionsIneligible`, `marksExistingOutputsForExplicitApproval`, and `rejectsSelectionsFromAnotherBatch`; assert exact eligibility and reason states.
- [x] **Step 2: Run the focused readiness tests** and confirm they fail before implementation.
- [x] **Step 3: Implement validated selection storage and readiness calculation** in main; keep output path derivation and collision checks in main.
- [x] **Step 4: Build renderer setup and review screens** with per-video track/language controls, audio consent, output folder selection, eligibility reasons, and Continue disabled when no entries are eligible.
- [x] **Step 5: Verify Stop-before-start** with a UI/controller test or pure orchestration test asserting no job API call occurs until Continue.
- [x] **Step 6: Run focused tests, `pnpm typecheck`, and `pnpm lint`**; confirm review data and IPC validation pass.
- [x] **Step 7: Commit** as `feat: configure and review video batches`.

### Task 3: Sequential Batch Queue

**Files:**

- Create `src/main/jobs/batch-video-manager.ts` and tests if not created in Task 1
- Modify `src/main/index.ts`
- Modify `src/shared/video-types.ts`
- Modify `src/preload/index.ts` and `src/preload/index.d.ts`
- Modify `src/renderer/src/App.tsx`

**Interfaces:**

- `BatchJobEvent = { batchId: string; entryId: string; phase: VideoJobPhase | 'queued' | 'skipped'; percent?: number; outcome?: 'completed' | 'failed' | 'cancelled'; outputName?: string; message?: string; completedCount: number; failedCount: number; skippedCount: number; remainingCount: number }`.
- `BatchVideoManager.start(batchId: string, selections: BatchVideoSelection[], readiness: BatchReadinessEntry[]): Promise<void>` starts eligible entries in original folder order; emits queued/skipped and forwarded `VideoJobEvent` updates.
- `BatchVideoManager.stop(batchId: string): Promise<void>` marks stop requested, cancels active job if any, and prevents later entries from starting.
- The manager invokes the existing `VideoJobManager` once per entry, preserving per-job cancellation and knowledge locking.

- [x] **Step 1: Write failing queue tests** named `processesEligibleVideosSequentiallyInFolderOrder`, `continuesQueueAfterVideoFailure`, `stopsAfterCancellingActiveVideo`, and `releasesKnowledgeLockBetweenVideos`; assert operation ordering, counts, and no subsequent starts after stop.
- [x] **Step 2: Run focused queue tests** and confirm the manager behavior is absent.
- [x] **Step 3: Implement sequential orchestration** using the existing one-video manager; hold no batch-wide knowledge lock, allowing the existing per-job lock to release between videos.
- [x] **Step 4: Add validated IPC start/stop/event channels**; bind batch, entry, selection, and output IDs to main-owned records.
- [x] **Step 5: Add renderer queue progress and summary** for current phase, completed/failed/skipped/not-started totals, per-video outcomes, and Stop processing.
- [x] **Step 6: Run focused tests, `pnpm typecheck`, and `pnpm lint`**; confirm sequential ordering, stop semantics, and sanitized events.
- [x] **Step 7: Commit** as `feat: process video batches sequentially`.

### Task 4: Documentation and Full Verification

**Files:**

- Modify `README.md`
- Modify `note.md`
- Modify this plan for completed checkboxes and handoff notes
- Add or update tests only within the existing Vitest setup

- [x] **Step 1: Update README** to document top-level folder scanning, per-video source/language setup, readiness review, skipped entries, output naming, sequential processing, and stop/failure behavior.
- [x] **Step 2: Update `note.md`** to mark Stage 4 only when its success criteria are verified.
- [x] **Step 3: Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check`**; confirm all commands exit 0.
- [ ] **Step 4: Manually verify in `pnpm dev`** using a folder containing subtitle, audio-only, invalid, and output-collision cases; verify readiness choices and sequential stop behavior.
- [x] **Step 5: Review `git status --short`** for generated output, temp media, credentials, and unintended changes.
- [x] **Step 6: Commit** as `feat: add sequential folder video processing`.

## Handoff Notes

Automated verification passed: 148 tests, typecheck, lint, production build, and `git diff --check`. Manual `pnpm dev` UI verification remains pending because the Computer Use bridge returned no app/window inventory; `note.md` reflects this and Stage 4 is not marked verified. Tasks 2 and 3 share the main IPC, renderer, and batch manager changes and were recorded in feature commit `c393c9b`. Fresh review found no Critical or Important issues; one Minor test improvement is deferred.
