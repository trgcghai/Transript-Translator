# Video Workflow Setup Reset Design

## Goal

Let users return to the empty workflow state without choosing a replacement file or folder: automatically when the last batch entry is removed, and explicitly through a Stop setup action in the single-video workflow.

## Batch behavior

- When the user removes a batch entry and no non-excluded entries remain, immediately call the batch workflow's existing `stopSetup()` behavior.
- Reset the batch inspection, output selection, readiness, selections, exclusions, overwrite approvals, queued events, display-name registry, and batch result. Render the existing empty-folder state and drop target.
- Removing an entry while other entries remain keeps the batch open, removes only that entry's selection and overwrite approval, and invalidates readiness as it does now.
- Removal remains unavailable while the batch is busy or processing, so reset does not cancel active work.

## Single-video behavior

- Add a `stopSetup()` action to the single-video workflow and a **Stop setup** button beside **Choose another video** while a video is selected.
- Stop setup clears the selected video, subtitle/audio selections, output selection, job/progress state, job ID, and workflow error; it resets source and target languages to their defaults and clears the active job reference.
- The button is disabled while a single job is active or batch processing is active. The existing **Cancel** action remains the only way to cancel active single-video processing.
- Stop setup does not choose another file, start or cancel a job, open the result dialog, or change terminal-result behavior.

## State ownership and UI

Each workflow hook remains responsible for resetting its own state. The batch hook reuses its existing `stopSetup()` function when its final entry is removed. The single-video hook adds a parallel `stopSetup()` action that restores its initial empty selection state. Panels only invoke these actions and render the corresponding controls; no generic reset abstraction is introduced across the two workflows.

## Validation

- Verify removing a non-final batch item leaves the remaining batch active and invalidates readiness.
- Verify removing the final remaining batch item clears setup state and shows the empty-folder state.
- Verify single-video Stop setup returns to the empty state and clears selected streams, output, progress, and workflow errors.
- Verify Stop setup is not usable during active single or batch processing and does not replace the existing Cancel behavior.
- Run the focused Vitest cases, `pnpm typecheck`, `pnpm lint`, and `pnpm build`.

## Existing implementation context

`useBatchVideoWorkflow` already exposes `stopSetup()`, which clears batch state and its result. `removeBatchEntry()` currently removes an entry and invalidates readiness but does not close an empty batch. `useSingleVideoWorkflow` owns the selected video, streams, languages, output, job, and terminal result but has no explicit setup reset action. `SingleVideoPanel` shows **Choose another video** while a video is selected and **Cancel** while processing; the new control should fit beside the former and leave the latter unchanged.

## Success criteria

- Removing the final active batch item immediately returns the UI to the empty-folder state with no stale setup or result state.
- Removing a non-final item preserves all remaining setup and its current exclusion/readiness behavior.
- Users can abandon an idle single-video setup with **Stop setup** and return to the empty state.
- Active processing is not canceled by Stop setup; the current Cancel interaction remains unchanged.
