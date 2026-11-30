# Full-Width Tabbed Workspace Design

## Intent

Reshape Transcript Translator from a narrow, vertically stacked page into a full-width desktop workspace organized around three top-level tabs. The goal is to make video translation the clear primary task while keeping knowledge management and connection checks easy to find.

## Goals

- Use the available Electron window width and provide a persistent header with three top-level tabs: **Translate**, **Knowledge**, and **Connections**.
- Keep both current video workflows: folder batch processing and single-video translation.
- Make active processing and its progress discoverable while the user visits another tab.
- Improve scanability and hierarchy in each tab, with controls grouped by task.
- Compose existing shadcn/ui components and use Lucide React icons with visible text labels.
- Preserve current functionality, consent requirements, messages, and service behavior.

## Non-goals

- Changing translation, batch scheduling, indexing, connection, or IPC behavior.
- Adding new settings, services, dashboards, or workflow features.
- Replacing the project's existing shadcn theme or adding another component library.

## Constraints

- Electron + React + TypeScript; renderer must continue to use only the typed preload API for privileged operations.
- The project already has shadcn/ui components, Radix Nova configuration, Lucide icons, Tailwind CSS, and semantic theme tokens.
- Current window starts at 900×760 with a 700px minimum width; the current renderer centers a 680px `.welcome` card.
- `App.tsx` currently owns all workflow data and event listeners. Moving tab content must preserve active job state, queue events, and user selections.
- Keep the existing dark visual character and semantic zinc/blue theme tokens. New UI should use token-based shadcn variants, not one-off hard-coded colors.

## Approaches Considered

1. **Three top-level tabs with a Batch / Single switch in Translate — selected.** This matches the requested three-tab navigation and gives each video mode room without hiding the single-video workflow. It keeps all major capabilities one click away.
2. **A Translate dashboard with batch and single-video panels visible together.** This is immediately discoverable, but consumes vertical space and repeats controls competing for attention.
3. **Batch-first Translate with single-video in a drawer or expandable panel.** This is visually focused for batch work, but makes the existing single-video path less apparent.

Approach 1 was selected in discussion because it balances clear navigation with equal discoverability of the two existing translation workflows.

## Proposed Structure and Behavior

### Application shell

- Replace the narrow centered card with a full-width, full-height workspace.
- Use a persistent header containing the product identity, three labeled top-level tabs, and an active-work status badge when translation is underway.
- Keep the selected top-level tab and content scroll area inside the workspace. On narrower windows, tabs and content must remain usable without horizontal overflow.
- Set a roomier Electron default window size of 1200×860 and minimum size of 900×680; treat these exact dimensions as an implementation call that can be adjusted to fit the existing shell.

### Translate tab

- Default to a **Batch / Single** mode switch, using shadcn `ToggleGroup` or nested `Tabs` according to the installed components' behavior.
- **Batch** retains folder selection, output-folder selection, per-video stream/language settings, overwrite review, readiness review, sequential start/stop, and per-item/queue progress and summaries.
- **Single** retains video selection, subtitle/audio selection, target language, output selection, privacy consent, translation start/cancel, and job progress/errors.
- Switching top-level tabs or the inner mode must not cancel jobs or discard selected inputs, approvals, or progress. Keep event subscriptions alive and surface active work in the Translate tab badge/status.
- Preserve mutual-exclusion and busy-state behavior between single and batch processing.

### Knowledge tab

- Group reference file drop/select, supported-format/size guidance, processing disclosure, and required consent in an “Add references” card.
- Show indexing activity/events and cancellation while a job runs.
- Show indexed-source count and source rows with chunk/fact counts, refresh, delete, empty, loading, and error states.
- Preserve ingestion and deletion APIs and all existing privacy wording.

### Connections tab

- Show PostgreSQL, Qdrant, and 9router in separate cards with service name, current state badge, explanatory status text, and an icon.
- Provide one clear **Check all connections** action with disabled/loading feedback.
- Preserve the current connection check API and sanitized status messages.

## Component and Visual Direction

- Compose `Tabs`, `Card`, `Button`, `Badge`, `Progress`, `Field`/`FieldGroup`, `Checkbox`, `Alert`, `Empty`, `Separator`, and `ScrollArea` where they fit. Reuse installed components before adding any; add a shadcn component only if the required primitive is missing.
- Use Lucide React icons for the three areas and relevant actions (for example, video/film, library/book, and plugs); keep visible text labels and accessible names.
- Keep the current dark look and semantic theme tokens. Use a restrained zinc surface hierarchy with the existing blue accent, consistent spacing, and clear headings rather than adding decorative chrome.
- Convert existing raw controls to shadcn components as each surface is refactored; do not change their business semantics.

## Acceptance Criteria

- At desktop sizes, the app fills the available renderer width instead of appearing as a centered 680px card.
- Exactly three top-level tabs appear in the header and navigate to Translate, Knowledge, and Connections.
- Translate exposes Batch and Single modes and retains all current controls and states in both.
- A running video job continues if the user switches tabs; its active state remains discoverable and returning to Translate shows its progress.
- Knowledge retains upload, required disclosure/consent, progress, refresh, source details, and deletion.
- Connections retains checks for all three configured services and represents loading, success, and failure clearly.
- UI controls are composed from shadcn components and icons come from Lucide React; labels remain visible and keyboard navigation remains available.
- Renderer layout remains usable at the configured minimum window size without horizontal overflow.

## Calls Left to the Builder

- Choose component boundaries that preserve the existing event listeners and App-level state without changing workflow logic.
- Choose exact responsive breakpoints and card column proportions after inspecting rendered content.
- Choose the installed shadcn primitives/variants that best fit the implementation while preserving Radix Nova conventions.
- Determine whether status badges should show only an active state or a compact count, while keeping the wording clear.
