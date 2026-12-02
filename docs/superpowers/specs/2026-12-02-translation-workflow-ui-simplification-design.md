# Translation Workflow UI Simplification

## Goal

Reduce setup friction for single-video and batch translation while keeping file handling explicit and preserving overwrite protection.

## Approved behavior

- Remove data-sharing disclosure consent gates from single-video translation, batch translation, and Knowledge uploads. Remove their associated UI state and flow validation. Keep the separate batch “Replace existing output” approval.
- Replace free-text target language fields in single and batch workflows with a selector using the existing 21 language options. Store the selected language name, not its code, to preserve the translation prompt and output naming behavior.
- Add drag-and-drop for one video in the single-video workflow. Keep the existing file-picker button as a fallback. Do not change batch folder selection.
- Make output selection optional. Default a single-video output to the source video’s folder using the existing generated filename pattern. Default batch outputs to a `result` subfolder inside the source folder. Keep the current optional output path/folder override and existing collision safeguards.
- Use the shadcn `ScrollArea` for Translate and Knowledge tab content as well as Connections, keeping the application header fixed.

## Workflow details

### Single video

The empty state accepts one supported video by drop or by the existing browse action. After inspection, the user selects the source track and languages as applicable. The output path is generated from the source path and selected target language; the user may change it but does not have to open a save dialog. If the generated output already exists, retain the current replace confirmation.

### Batch

Folder selection, per-video configuration, readiness review, and sequential processing remain unchanged. The output directory defaults to `<source folder>/result`; the user can choose another directory. Existing per-video overwrite approvals and collision checks remain in effect.

### Consent and target language

Removing data-sharing consent means removing the translation and Knowledge disclosure checkboxes and all validation/state that blocks those workflows on those values. It does not remove checks that protect existing output files. Target-language selector values use the existing language names so translation prompts and output filenames continue receiving human-readable language labels.

### Scrolling

The Translate and Knowledge tab panels become full-height scroll areas using the existing shadcn component pattern. The tabs header remains outside the scroll viewport so it stays visible.

## Implementation approach

Use focused changes within the existing panels, workflow hooks, shared request types, IPC handlers, and output-selection managers. Add the single-video drop path through a narrow typed preload/main-process boundary; do not expose Node filesystem access to the renderer. Reuse existing language options, output-name generation, and overwrite checks rather than creating parallel implementations.

## Acceptance criteria

- Single and batch video workflows can start without data-sharing consent state; Knowledge uploads no longer require a disclosure checkbox.
- Existing output overwrite safeguards still prevent accidental replacement.
- Target language is selected from the existing supported language list in both workflows.
- A dropped supported video enters the single-video inspection flow; batch still uses its existing folder picker.
- Single and batch workflows can process using their generated output destinations without requiring an output dialog, while still allowing overrides.
- Translate, Knowledge, and Connections content scroll independently within the fixed application window.
