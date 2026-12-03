# Processing Result Dialog Redesign

## Goal

Make single-video and batch processing results easier to scan and act on while preserving the current required-acknowledgment behavior and the dialog's existing actions.

## Scope

Redesign `ProcessingResultDialog` in `src/renderer/src/components/translation/processing-result-dialog.tsx` and update its focused component test. Keep its existing props and callers unchanged. Do not modify the current unrelated working-tree changes in the batch panel or media-tools card.

## Behavior and result states

The dialog remains an `AlertDialog`: users close it with the existing Close action, and Escape/outside-click behavior does not change. The output-folder action remains optional and appears only when the caller provides it. Folder-opening failures remain visible in the dialog and do not close it.

Derive the visual state from the existing content props without adding a caller-facing status prop:

| Props                                        | State                                              |
| -------------------------------------------- | -------------------------------------------------- |
| `successMessage` and no failures             | Success                                            |
| `successMessage` and one or more failures    | Partial success                                    |
| No `successMessage` and one or more failures | Failure                                            |
| Neither `successMessage` nor failures        | Informational, including cancellation-only results |

Keep the existing title and optional description as the source of the result's specific wording and batch counts. Do not infer success solely from title text.

## Visual design

Use a status-led, left-aligned layout inside the existing dialog primitive. Widen the desktop surface to about 32rem while retaining safe horizontal margins and a bounded height on small screens. The header pairs a restrained status icon and short state label with the supplied title and description. Use the existing semantic theme colors: primary for positive emphasis, destructive for errors, and muted foreground for informational state.

Place a success notice in a quiet, clearly readable status region. When failures exist, show an **Error log** section by default, including the number of failures and each item's label and message. Keep the list inside a vertically scrollable region with wrapped long text so the footer stays reachable. Present output-folder opening as the primary action when available and Close as the secondary action. Keep the folder-open loading state and inline error state legible and stable.

Do not add new theme tokens, caller props, dependencies, collapsible error details, or unrelated dialog changes.

## Component and state ownership

All layout and state presentation remain in `ProcessingResultDialog`. Keep the existing asynchronous `openFolder()` handling and local error/loading state. The single-video and batch panels continue supplying their current title, description, success message, failures, folder action, and close callback.

## Accessibility

Preserve the alert-dialog title/description semantics and the explicit Close action. Keep success feedback exposed as a status and failure details/folder-open errors exposed as alerts. Icons are decorative; the text label and supplied result copy convey state. Maintain keyboard focus handling from the existing Radix alert-dialog primitive.

## Validation

- Extend `src/renderer/src/components/translation/processing-result-dialog.test.ts` to cover partial success while preserving existing success and failure assertions.
- Run the focused Vitest test, `pnpm lint`, `pnpm typecheck`, and `pnpm build`.
- Check the success, failure, partial-success, informational, and folder-open-error render states at desktop and narrow dialog widths.
