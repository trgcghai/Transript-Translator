# Video Workflow Defaults, Exclusion, and Results Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Default single and batch translation to Vietnamese, permit excluding batch entries, and show actionable terminal result dialogs while clearing workflow setup.

**Architecture:** Keep the existing workflow hooks, batch readiness contract, job events, and main/preload IPC boundary. Filter excluded entries at review and start time, keep terminal result data separate from cleared workflow state, and open output directories through narrow IPC operations.

**Tech Stack:** Electron, React, TypeScript, Vitest, Radix AlertDialog, pnpm.

---

## File map

- `src/shared/video-types.ts`: shared default-language and batch review contracts.
- `src/renderer/src/lib/video-workflow-defaults.ts`: one pure default-selection function used by batch setup.
- `src/renderer/src/lib/__tests__/video-workflow-defaults.test.ts`: verifies Vietnamese defaults for subtitle and audio entries.
- `src/renderer/src/hooks/__tests__/use-single-video-workflow.test.ts`: verifies the single workflow starts with Vietnamese.
- `src/main/jobs/batch-video-selection.ts` and `src/main/jobs/__tests__/batch-video-selection.test.ts`: readiness filtering and its pure tests.
- `src/main/index.ts`: validate exclusions, build the queue from reviewed entries, and open output directories.
- `src/preload/index.ts` and `src/preload/index.d.ts`: type-safe batch review and open-folder methods.
- `src/renderer/src/hooks/use-single-video-workflow.ts` and `src/renderer/src/hooks/use-batch-video-workflow.ts`: defaults, exclusion state, terminal capture, and reset.
- `src/renderer/src/lib/video-workflow-results.ts` and `src/renderer/src/lib/__tests__/video-workflow-results.test.ts`: deterministic batch-result summary logic and tests.
- `src/renderer/src/components/translation/batch-video-panel.tsx` and `single-video-panel.tsx`: removal controls and result dialogs.
- `src/renderer/src/components/translation/processing-result-dialog.tsx`: shared modal presentation for success, failure, and mixed batch outcomes.
- `README.md`: document Vietnamese defaults, removal, and result actions.

### Task 1: Default target language and implement batch exclusion

**Files:**

- Modify: `src/shared/video-types.ts`
- Modify: `src/main/jobs/batch-video-selection.ts`
- Test: `src/main/jobs/__tests__/batch-video-selection.test.ts`
- Create: `src/renderer/src/lib/video-workflow-defaults.ts`
- Test: `src/renderer/src/lib/__tests__/video-workflow-defaults.test.ts`
- Test: `src/renderer/src/hooks/__tests__/use-single-video-workflow.test.ts`
- Modify: `src/main/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/preload/index.d.ts`
- Modify: `src/renderer/src/hooks/use-single-video-workflow.ts`
- Modify: `src/renderer/src/hooks/use-batch-video-workflow.ts`
- Modify: `src/renderer/src/components/translation/batch-video-panel.tsx`

- [ ] **Step 1: Add failing default and readiness tests.** Assert single-hook server-rendered initial target contains `Vietnamese`; test subtitle and audio cases for `createDefaultBatchSelection(entry)`. For readiness, exclude `b` from `clip.mp4` and `clip.vietnamese.mkv` in the same source folder; assert only `a` remains and is blocked from overwriting the excluded source. Also assert excluded inspection-failed entries are absent.
- [ ] **Step 2: Run the focused test and confirm it fails.**

  Run: `pnpm test src/main/jobs/__tests__/batch-video-selection.test.ts src/renderer/src/lib/__tests__/video-workflow-defaults.test.ts`

  Expected: both new cases fail because exclusion and the default selection helper are not implemented.

- [ ] **Step 3: Implement the shared review contract and filtering.** Add `excludedEntryIds: string[]` to `BatchVideoReviewRequest` and pass it through preload. Add the same optional final argument to `calculateBatchReadiness`; validate excluded IDs as unique strings that exist in the batch in `src/main/index.ts`. Omit excluded entries from readiness but retain all source filenames in source-overwrite conflict checks. Build queue items only for entries represented by reviewed readiness so excluded items produce no batch events. When removing an entry in the batch hook, remove its selection, add its ID to `excludedEntryIds`, clear readiness, and remove its overwrite approval.
- [ ] **Step 4: Add Vietnamese defaults.** Export `defaultTargetLanguage = 'Vietnamese'` from `video-types.ts`. Implement and test `createDefaultBatchSelection(entry)` in `video-workflow-defaults.ts`, returning `null` when no supported subtitle/audio source exists. Use it when initializing batch entries. Initialize the single workflow target and reset it to `defaultTargetLanguage` when a new video is selected. Keep spoken source language as English; only the target language changes.
- [ ] **Step 5: Add a per-entry Remove control.** Render a Remove button for every inspected batch entry, including inspection failures. Disable removal while the batch is active. Wire it to the hook’s removal action, show an empty-list message if every entry was removed, and disable readiness review in that state. Do not delete the source video or mutate the main-process folder inventory.
- [ ] **Step 6: Run focused readiness tests and typecheck.**

  Run: `pnpm test src/main/jobs/__tests__/batch-video-selection.test.ts src/renderer/src/lib/__tests__/video-workflow-defaults.test.ts src/renderer/src/hooks/__tests__/use-single-video-workflow.test.ts && pnpm typecheck`

  Expected: all readiness tests pass and both TypeScript projects typecheck.

- [ ] **Step 7: Commit the batch exclusion and target defaults.**

  ```sh
  git add src/shared/video-types.ts src/main/jobs/batch-video-selection.ts src/main/jobs/__tests__/batch-video-selection.test.ts src/renderer/src/lib/video-workflow-defaults.ts src/renderer/src/lib/__tests__/video-workflow-defaults.test.ts src/renderer/src/hooks/__tests__/use-single-video-workflow.test.ts src/main/index.ts src/preload/index.ts src/preload/index.d.ts src/renderer/src/hooks/use-single-video-workflow.ts src/renderer/src/hooks/use-batch-video-workflow.ts src/renderer/src/components/translation/batch-video-panel.tsx
  git commit -m "feat: default video targets to Vietnamese"
  ```

### Task 2: Capture single and batch terminal results before resetting

**Files:**

- Create: `src/renderer/src/lib/video-workflow-results.ts`
- Create: `src/renderer/src/lib/__tests__/video-workflow-results.test.ts`
- Modify: `src/renderer/src/hooks/use-single-video-workflow.ts`
- Modify: `src/renderer/src/hooks/use-batch-video-workflow.ts`

- [ ] **Step 1: Write failing batch summary tests.** Test that progress events are collapsed to the last event per entry, failure records keep the display filename and error message, and the final totals include completed, failed, cancelled, skipped, and not-started counts from the terminal event.
- [ ] **Step 2: Run the new test file and confirm it fails.**

  Run: `pnpm test src/renderer/src/lib/__tests__/video-workflow-results.test.ts`

  Expected: FAIL because the summary helper does not exist.

- [ ] **Step 3: Implement a pure result summarizer.** Export a typed `summarizeBatchResult(events, displayNames)` helper that returns `null` for no events and otherwise returns the final counters, successful-output flag, and one failure record per failed entry. Use only terminal outcome events for per-entry results; use the last event’s aggregate counters for totals.
- [ ] **Step 4: Add single terminal state capture and reset.** In the single workflow event handler, save the terminal event and job ID as a result, set `busy` false, then clear video, selected streams, output selection, job, job ID, and transient workflow errors. Preserve the target default for the next selected video. If the event arrived before `startTranslation` received its job ID, apply the same terminal handling when reading it from `lastEvents`.
- [ ] **Step 5: Add batch terminal state capture and reset.** On the final event (`remainingCount === 0` or a stopped batch with `notStartedCount > 0`), summarize the accumulated events including the current event, retain `batchId` for opening the directory, and clear batch inspection, output selection, selections, readiness, overwrite approvals, active state, and progress events.
- [ ] **Step 6: Run the helper tests and typecheck.**

  Run: `pnpm test src/renderer/src/lib/__tests__/video-workflow-results.test.ts && pnpm typecheck`

  Expected: summary tests pass; both TypeScript projects typecheck.

- [ ] **Step 7: Commit terminal result capture.**

  ```sh
  git add src/renderer/src/lib/video-workflow-results.ts src/renderer/src/lib/__tests__/video-workflow-results.test.ts src/renderer/src/hooks/use-single-video-workflow.ts src/renderer/src/hooks/use-batch-video-workflow.ts
  git commit -m "feat: capture video processing results"
  ```

### Task 3: Add typed output-folder actions and result dialogs

**Files:**

- Create: `src/renderer/src/components/translation/processing-result-dialog.tsx`
- Modify: `src/main/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/preload/index.d.ts`
- Modify: `src/renderer/src/components/translation/single-video-panel.tsx`
- Modify: `src/renderer/src/components/translation/batch-video-panel.tsx`

- [ ] **Step 1: Add the typed folder-opening methods.** Add `openOutputFolder(jobId)` and `openBatchOutputFolder(batchId)` to both preload API declarations and implementations. In main, resolve the single output’s parent directory from `jobOutputs`; resolve the batch directory from the reviewed batch’s output-directory ID. Call `shell.openPath(directory)`, and throw if it returns a non-empty error string.
- [ ] **Step 2: Create the shared result dialog.** Use the existing AlertDialog primitives. Render a success notification when a successful output exists, a readable error log when failures exist, and a Close action in all cases. Render Open output folder only when there is a successful output. Pass an async folder action and surface its rejection as an explicit dialog error.
- [ ] **Step 3: Wire the single dialog.** Show success text and the output filename for a completed job; show the terminal message for failure; show cancellation status for cancellation. Open the output’s containing directory only after success. Remove the old inline progress/result card and reveal-output button once terminal state is represented in the dialog.
- [ ] **Step 4: Wire the batch dialog.** Show completed/failed/cancelled/skipped/not-started totals, list failed filenames with their error messages, and show a success notice when any output completed. Open the selected output directory only when at least one output completed.
- [ ] **Step 5: Run all focused tests and typecheck.**

  Run: `pnpm test src/main/jobs/__tests__/batch-video-selection.test.ts src/renderer/src/lib/__tests__/video-workflow-results.test.ts && pnpm typecheck`

  Expected: focused tests pass and both TypeScript projects typecheck.

- [ ] **Step 6: Commit dialogs and output actions.**

  ```sh
  git add src/renderer/src/components/translation/processing-result-dialog.tsx src/main/index.ts src/preload/index.ts src/preload/index.d.ts src/renderer/src/components/translation/single-video-panel.tsx src/renderer/src/components/translation/batch-video-panel.tsx
  git commit -m "feat: show video processing result dialogs"
  ```

### Task 4: Update workflow documentation and verify end to end

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Document the user-visible workflow.** State that Vietnamese is the initial target for single and batch processing, batch rows can be removed without deleting source files, terminal dialogs show errors/success, and successful results can open the output folder.
- [ ] **Step 2: Run the complete verification set.**

  Run: `pnpm test && pnpm typecheck && pnpm lint && pnpm build`

  Expected: all tests and checks pass.

- [ ] **Step 3: Manually verify the Electron flows.** In `pnpm dev`, verify Vietnamese is initially selected for a single video and each batch row, single subtitle success, single failure, batch removal before review, batch mixed success/failure, all-failed batch, stopped batch, output-folder actions, and that each terminal result leaves the workflow setup cleared.

- [ ] **Step 4: Commit the README update.**

  ```sh
  git add README.md
  git commit -m "docs: describe video processing results"
  ```
