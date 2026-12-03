# Vietnamese Defaults, Workflow Results, and PostgreSQL Removal

## Goal

Make Vietnamese the default target language in single-video and batch processing, let users exclude unwanted videos from a batch, provide clear completion/failure results, and remove PostgreSQL from the active application.

## Scope and behavior

### Single-video workflow

- New video selections default the target language to Vietnamese for subtitle and audio workflows.
- When processing completes, fails, or is cancelled, capture the terminal result for a modal and clear the selected video, job, output selection, progress, and setup state.
- A successful result shows a success notice and an **Open output folder** action. A failed result shows the processing error and a **Close** action. Cancellation is reported as a terminal outcome without an output action.
- The result modal remains available independently of the cleared workflow state.

### Batch workflow

- Every newly inspected video defaults to Vietnamese.
- Each entry can be removed from the review list. Removal only excludes that entry from readiness and processing; it never deletes or changes the source file.
- Readiness and batch-start data must consistently reflect the remaining entries so removed entries cannot be queued or processed.
- At terminal completion, retain a summary of completed, failed, cancelled, skipped, and not-started items, plus the filename and error message for every failure. Clear batch setup and progress state while keeping the result modal open.
- Show a success notice when at least one video completed. Show failure details for failed videos, including in mixed outcomes. Offer **Open output folder** only when at least one video succeeded.

### Output-folder action

- Add a narrow main-process/preload operation that opens the containing output directory for a single result and the selected output directory for a batch result.
- Do not expose filesystem paths to renderer code.

### PostgreSQL removal

- Remove PostgreSQL from active connection settings, UI, connection checks, main-process clients, IPC types, and tests.
- Remove the `pg` runtime dependency and `@types/pg` development dependency and update the lockfile.
- Migrate legacy encrypted settings by validating the remaining supported settings, discarding the saved `databaseUrl`, and persisting a clean settings object. Keep Qdrant and 9router behavior unchanged.
- Update current user-facing documentation and security guidance. Preserve dated design and implementation-plan documents as historical records.

## Architecture

Keep the existing single and batch workflow hooks and terminal events. Store terminal result data separately from the active workflow model so the UI can reset immediately without losing the information needed by the modal. Batch exclusion must be represented in the review/start contract, not implemented as a visual-only removal.

The renderer requests output-folder opening through the typed preload bridge. The main process resolves the directory using its existing job/output registries and performs the shell operation; no raw path crosses IPC.

PostgreSQL removal follows the current main/preload/renderer boundaries: remove the service and its setting throughout the connection model, retain Qdrant and 9router checks, and normalize legacy persisted settings during migration.

## Error handling and edge cases

- Preserve clear error messages for failed single jobs and per-video batch failures.
- A batch can contain both successful and failed items; show both the success state and failure log in the same result.
- Removed entries must be absent from readiness and batch-start processing, including entries that failed inspection.
- A result with no successful outputs must not offer an output-folder action.
- Settings that are unreadable, undecryptable, or invalid continue to fail explicitly; migration must not silently report success if clean settings cannot be persisted.
- Cancellation and stopped batches are terminal results and include cancelled/not-started counts.

## Validation

- Add focused tests for Vietnamese defaults, batch removal through readiness and processing, terminal summaries and reset state, and legacy settings migration.
- Run targeted tests, then `pnpm typecheck`, `pnpm lint`, and `pnpm build`.
- Manually verify the single and batch result dialogs and output-folder actions in the Electron app.
