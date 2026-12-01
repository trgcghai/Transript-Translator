# Renderer Architecture Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the React renderer into focused feature components and hooks, with reusable pure helpers centralized by concern, while preserving all current behavior.

**Architecture:** Keep `App` as the composition root and call the video, batch, and knowledge hooks there so their event listeners and background updates remain active while Radix tab panels are unmounted. Keep `useConnections` inside the Connections panel to preserve its current lazy-load timing. Components render the existing UI from hook models; renderer-only pure helpers live in small `lib` modules, and shared cross-process code stays in `src/shared`.

**Tech Stack:** Electron, React 19, TypeScript, Radix Tabs, Vitest, pnpm, ESLint, Prettier.

---

## File map

| File                                                                   | Responsibility                                                                         |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src\renderer\src\App.tsx`                                             | Root tab shell; call always-on feature hooks and pass their models to page components. |
| `src\renderer\src\components\translation\workflow-fields.tsx`          | Shared Select, Text, and Consent field presentation.                                   |
| `src\renderer\src\components\translation\translate-tab.tsx`            | Existing Translate heading and nested single/batch tabs.                               |
| `src\renderer\src\components\translation\single-video-panel.tsx`       | Existing single-video workflow markup.                                                 |
| `src\renderer\src\components\translation\batch-video-panel.tsx`        | Existing folder-batch workflow markup.                                                 |
| `src\renderer\src\components\knowledge\knowledge-tab.tsx`              | Existing Knowledge library markup.                                                     |
| `src\renderer\src\components\connections-tab.tsx`                      | Connections panel entry point and page composition.                                    |
| `src\renderer\src\components\connections\connection-setting-field.tsx` | Existing connection setting field.                                                     |
| `src\renderer\src\components\connections\service-connection-card.tsx`  | Existing per-service card and status presentation.                                     |
| `src\renderer\src\components\connections\media-tools-card.tsx`         | Existing FFmpeg/FFprobe status and download actions.                                   |
| `src\renderer\src\hooks\use-single-video-workflow.ts`                  | Single-video state, handlers, and video-job event subscription.                        |
| `src\renderer\src\hooks\use-batch-video-workflow.ts`                   | Batch state, handlers, and batch-event subscription.                                   |
| `src\renderer\src\hooks\use-knowledge-library.ts`                      | Knowledge loading, upload, deletion, and event subscription.                           |
| `src\renderer\src\hooks\use-connections.ts`                            | Connection settings, autosave, connection checks, and media checks.                    |
| `src\renderer\src\lib\errors.ts`                                       | Reused renderer error-to-message fallback helper.                                      |
| `src\renderer\src\lib\__tests__\errors.test.ts`                        | Focused tests for the pure error helper.                                               |

Do not modify `src\renderer\src\components\ui`, `src\main`, `src\preload`, or
`src\shared`. Keep existing JSX, text, control states, tab values, and
interactions intact while moving them.

## Task 1: Capture the current baseline

**Files:** None.

- [ ] **Step 1: Run the renderer and Node TypeScript checks**

  Run: `pnpm typecheck`

  Expected: both `typecheck:node` and `typecheck:web` exit successfully.

- [ ] **Step 2: Run lint**

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

- [ ] **Step 3: Run the production build**

  Run: `pnpm build`

  Expected: TypeScript checks and `electron-vite build` succeed.

- [ ] **Step 4: Run the existing tests using fork workers**

  Run: `pnpm exec vitest run --pool=forks`

  Expected: all 156 existing tests pass. Use the fork pool because the default
  local test process has crashed under the installed Windows Node 25 runtime.

## Task 2: Centralize repeated renderer error fallbacks

**Files:**

- Create: `src\renderer\src\lib\__tests__\errors.test.ts`
- Create: `src\renderer\src\lib\errors.ts`
- Modify: `src\renderer\src\App.tsx`
- Modify: `src\renderer\src\components\connections-tab.tsx`

- [ ] **Step 1: Write focused tests before adding the helper**

  Add this to `src\renderer\src\lib\__tests__\errors.test.ts`:

  ```ts
  import { describe, expect, it } from 'vitest'
  import { getErrorMessage } from '../errors'

  describe('getErrorMessage', () => {
    it('returns an Error message', () => {
      expect(getErrorMessage(new Error('operation failed'), 'fallback')).toBe('operation failed')
    })

    it('returns the fallback for a non-Error value', () => {
      expect(getErrorMessage('operation failed', 'fallback')).toBe('fallback')
    })
  })
  ```

- [ ] **Step 2: Run the focused test and confirm the intended failure**

  Run: `pnpm exec vitest run src\renderer\src\lib\__tests__\errors.test.ts --pool=forks`

  Expected: FAIL because `../errors` does not exist yet.

- [ ] **Step 3: Implement the smallest pure helper**

  Add `src\renderer\src\lib\errors.ts`:

  ```ts
  export function getErrorMessage(error: unknown, fallback: string): string {
    return error instanceof Error ? error.message : fallback
  }
  ```

- [ ] **Step 4: Run the focused test and confirm it passes**

  Run: `pnpm exec vitest run src\renderer\src\lib\__tests__\errors.test.ts --pool=forks`

  Expected: both tests pass.

- [ ] **Step 5: Replace only the matching duplicated ternaries**

  Import `getErrorMessage` from `@renderer/lib/errors` and replace the existing
  `error instanceof Error ? error.message : fallback` expressions in `App.tsx`
  and `connections-tab.tsx`. Keep each existing fallback string unchanged:

  - `Could not load the reference library.`
  - `Could not upload reference files.`
  - `Could not delete this reference source.`
  - `Could not select this video.`
  - `Could not inspect this folder.`
  - `Could not select an output folder.`
  - `Could not review this batch.`
  - `Could not start this batch.`
  - `Could not stop this batch.`
  - `Could not select an output file.`
  - `Could not start translation.`
  - `Could not load encrypted connection settings.`
  - `Could not save connection settings.`
  - `Could not check FFmpeg and FFprobe.`

  Leave catch blocks that intentionally use fixed generic error messages
  unchanged.

- [ ] **Step 6: Verify the helper and renderer types**

  Run: `pnpm exec vitest run src\renderer\src\lib\__tests__\errors.test.ts --pool=forks`

  Expected: both tests pass.

  Run: `pnpm typecheck`

  Expected: Node and web TypeScript checks pass.

- [ ] **Step 7: Commit the utility extraction**

  ```powershell
  git add -- src\renderer\src\lib\errors.ts src\renderer\src\lib\__tests__\errors.test.ts src\renderer\src\App.tsx src\renderer\src\components\connections-tab.tsx
  git commit -m "refactor: centralize renderer error messages"
  ```

## Task 3: Extract shared translation form components

**Files:**

- Create: `src\renderer\src\components\translation\workflow-fields.tsx`
- Modify: `src\renderer\src\App.tsx`

- [ ] **Step 1: Move the existing field definitions unchanged**

  Move `SelectOption`, `SelectField`, `TextField`, and `ConsentField` from
  `App.tsx` into `workflow-fields.tsx`. Preserve their prop types, labels,
  accessibility attributes, controlled values, and event conversions. Export
  the three components by moving each complete existing prop type and
  implementation:

  ```tsx
  export { SelectField, TextField, ConsentField }
  ```

- [ ] **Step 2: Import the extracted controls in `App.tsx`**

  Replace local definitions with:

  ```tsx
  import {
    ConsentField,
    SelectField,
    TextField
  } from '@renderer/components/translation/workflow-fields'
  ```

  Remove only the local component definitions and imports used exclusively by
  those definitions.

- [ ] **Step 3: Verify formatting, lint, and types**

  Run: `pnpm exec prettier --check src\renderer\src\components\translation\workflow-fields.tsx src\renderer\src\App.tsx`

  Expected: both files are formatted.

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

  Run: `pnpm typecheck`

  Expected: both TypeScript projects pass.

- [ ] **Step 4: Commit the field extraction**

  ```powershell
  git add -- src\renderer\src\components\translation\workflow-fields.tsx src\renderer\src\App.tsx
  git commit -m "refactor: extract translation form fields"
  ```

## Task 4: Move Connections state and effects into a hook

**Files:**

- Create: `src\renderer\src\hooks\use-connections.ts`
- Modify: `src\renderer\src\components\connections-tab.tsx`

- [ ] **Step 1: Create the hook and move its state and refs**

  Create `useConnections` in `use-connections.ts`. Move the current state
  declarations and `saveQueue` ref from `ConnectionsTab` without changing their
  initial values or types:

  ```ts
  const [draft, setDraft] = useState<ConnectionSettings>({ ...emptyConnectionSettings })
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saveError, setSaveError] = useState('')
  ```

- [ ] **Step 2: Move the load and autosave effects**

  Move the settings-load effect and debounced-save effect into `useConnections`.
  Preserve the `active` guards, 500 ms delay, `saveQueue` serialization, and
  success/error state updates exactly.

- [ ] **Step 3: Move media-tool checks into the hook**

  Move the `checkMediaTools` callback and its mount effect into the hook.
  Preserve the initial checking message, timer, status transitions, and the
  `Promise.allSettled` call made by `checkAllConnections`.

- [ ] **Step 4: Move connection and field actions**

  Move `updateSetting`, `toggleReveal`, `checkConnection`,
  `checkAllConnections`, and `openDownloadPage` into the hook. Preserve the
  same inputs, API calls, loading arrays, error messages, and cleanup behavior.

- [ ] **Step 5: Return the existing view model from the hook**

  Return every value and action the current JSX reads, then export its inferred
  type:

  ```ts
  export type ConnectionsModel = ReturnType<typeof useConnections>
  ```

  Include `disabled`, `mediaBadgeLabel`, and `mediaNeedsInstall` in the returned
  model because the current JSX derives and reads them. Keep
  `checkMediaTools` inside the hook because it is used by the hook's effect and
  `checkAllConnections`.

- [ ] **Step 6: Keep the hook mounted by the Connections tab only**

  In `connections-tab.tsx`, call `useConnections()` in `ConnectionsTab` and
  continue rendering the same markup from the returned model. Do not call this
  hook from `App`.

  ```tsx
  const model = useConnections()
  ```

- [ ] **Step 7: Verify the moved hook**

  Run: `pnpm typecheck`

  Expected: both TypeScript projects pass.

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

- [ ] **Step 8: Commit the Connections hook extraction**

  ```powershell
  git add -- src\renderer\src\hooks\use-connections.ts src\renderer\src\components\connections-tab.tsx
  git commit -m "refactor: move connection logic into hook"
  ```

## Task 5: Split Connections presentation into focused components

**Files:**

- Create: `src\renderer\src\components\connections\connection-setting-field.tsx`
- Create: `src\renderer\src\components\connections\service-connection-card.tsx`
- Create: `src\renderer\src\components\connections\media-tools-card.tsx`
- Modify: `src\renderer\src\components\connections-tab.tsx`

- [ ] **Step 1: Extract the connection setting field**

  Move the existing `ConnectionSettingField` JSX and exact props into
  `connection-setting-field.tsx`. Keep input type, autocomplete, spellcheck,
  reveal button labels, pressed state, disabled state, and callbacks unchanged.

- [ ] **Step 2: Extract the per-service card**

  Move the current service-card JSX and its status badge into
  `service-connection-card.tsx`. Pass the current service definition, status,
  checking/disabled state, draft values, reveal values, and callbacks as props.
  Keep `connectionGroups` data and the special 9router layout unchanged.

- [ ] **Step 3: Extract the media tools card**

  Move the FFmpeg/FFprobe card JSX into `media-tools-card.tsx`. Pass the existing
  media status/message, action error, disabled/install state, and download
  callback as props. Do not move media-check behavior out of `useConnections`.

- [ ] **Step 4: Compose the existing page from the extracted components**

  Keep `ConnectionsTab` responsible for calling `useConnections`, rendering the
  page heading and error messages, mapping service definitions into
  `ServiceConnectionCard`, and passing the same model values to
  `MediaToolsCard`.

- [ ] **Step 5: Verify the Connections extraction**

  Run: `pnpm typecheck`

  Expected: both TypeScript projects pass.

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

  Run: `pnpm exec vitest run --pool=forks`

  Expected: all existing tests pass.

- [ ] **Step 6: Commit the presentation split**

  ```powershell
  git add -- src\renderer\src\components\connections
  git add -- src\renderer\src\components\connections-tab.tsx
  git commit -m "refactor: split connection panel components"
  ```

## Task 6: Extract Knowledge state into a root-owned hook and page

**Files:**

- Create: `src\renderer\src\hooks\use-knowledge-library.ts`
- Create: `src\renderer\src\components\knowledge\knowledge-tab.tsx`
- Modify: `src\renderer\src\App.tsx`

- [ ] **Step 1: Create the hook and move Knowledge state and refs**

  Create `useKnowledgeLibrary` and move the Knowledge `useState` declarations,
  `fileInputRef`, `activeKnowledgeJobId`, `expectedKnowledgeFiles`, and
  `eventsByKnowledgeJob` from `App.tsx` without changing initial values.

- [ ] **Step 2: Move source refresh and initial loading**

  Move `refreshKnowledgeSources` and its `useCallback` into the hook. Keep its
  state updates, catch fallback, and loading reset unchanged.

- [ ] **Step 3: Move Knowledge event handling into the hook**

  Move the existing combined effect as one unit: its
  `Promise.resolve().then(refreshKnowledgeSources)` initial-load scheduling and
  `onKnowledgeJobEvent` subscription. Preserve event accumulation, active-job
  check, terminal-event count, completion refresh, dependency list, listener
  registration order, and cleanup.

- [ ] **Step 4: Move upload and delete actions into the hook**

  Move `ingestKnowledgeFiles` and `deleteKnowledgeSource` unchanged, preserving
  consent validation, upload preparation, `window.api` call order, confirmation
  text, error messages, busy transitions, and file input reset.

- [ ] **Step 5: Move inline Knowledge event handlers into the hook**

  Add hook actions for drag-over, drag-leave, drop, file-input change, and
  cancel-indexing. Keep `window.api.cancelKnowledgeIngestion` out of the page
  component. The handlers must preserve `preventDefault`, drop state reset,
  selected file lists, and the current behavior when no files are selected.

- [ ] **Step 6: Return the Knowledge view model**

  Return sources, event list, job id, loading/busy/consent/error/drop states,
  file input ref, and all page actions. Export
  the model type:

  ```ts
  export type KnowledgeLibraryModel = ReturnType<typeof useKnowledgeLibrary>
  ```

- [ ] **Step 7: Move the current Knowledge tab JSX into `KnowledgeTab`**

  Create `KnowledgeTab` with a `model: KnowledgeLibraryModel` prop and move the
  existing Knowledge `TabsContent` children unchanged. Keep its file input
  connected to `model.fileInputRef` and preserve drag/drop and click behavior.

- [ ] **Step 8: Keep the Knowledge hook at the App root**

  Call `useKnowledgeLibrary()` once in `App`, outside all `TabsContent`
  components, and pass the result to `KnowledgeTab`. Keep the Knowledge page
  component inside the same tab panel so only presentation unmounts.

  ```tsx
  const knowledge = useKnowledgeLibrary()
  ```

  In the existing Knowledge `TabsContent`, render
  `<KnowledgeTab model={knowledge} />`.

- [ ] **Step 9: Verify and commit Knowledge extraction**

  Run: `pnpm typecheck`

  Expected: both TypeScript projects pass.

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

  ```powershell
  git add -- src\renderer\src\hooks\use-knowledge-library.ts src\renderer\src\components\knowledge\knowledge-tab.tsx src\renderer\src\App.tsx
  git commit -m "refactor: extract knowledge library hook"
  ```

## Task 7: Extract single-video workflow state and presentation

**Files:**

- Create: `src\renderer\src\hooks\use-single-video-workflow.ts`
- Create: `src\renderer\src\components\translation\single-video-panel.tsx`
- Modify: `src\renderer\src\App.tsx`

- [ ] **Step 1: Create the hook and move single-video state and refs**

  Create `useSingleVideoWorkflow` and move its current state declarations,
  `jobIdRef`, and `lastEvents` from `App.tsx`. Preserve default languages,
  initial stream selection, consent flags, and all initial values.

- [ ] **Step 2: Move the video-job event subscription**

  Move the video-job event subscription into the hook. Preserve the `jobIdRef`
  filter, `lastEvents` cache, terminal phases, busy/error updates, dependency
  list, and unsubscribe behavior.

- [ ] **Step 3: Move video selection and output actions**

  Move `selectVideo` and `chooseOutput` unchanged, preserving stream defaults,
  output reset behavior, target-language checks, preload calls, and fallback
  messages.

- [ ] **Step 4: Move translation start and job actions**

  Move `startTranslation`, cancellation, and completed-output reveal into hook
  actions. Preserve consent/stream validation, job event replay, busy state,
  IPC call ordering, and error messages.

- [ ] **Step 5: Move inline field updates into hook actions**

  Add actions for changing subtitle/audio stream, source/target language,
  output invalidation, and consent. The component must not call `setState`
  directly for workflow values.

- [ ] **Step 6: Return the single-video view model**

  Return the current video, selected streams, languages, output, job/job id,
  consent flags, busy/error states, and all field/action callbacks. Export the
  model type:

  ```ts
  export type SingleVideoWorkflowModel = ReturnType<typeof useSingleVideoWorkflow>
  ```

- [ ] **Step 7: Move the current single-video panel JSX**

  Move the existing single-video section, empty state, fields, consent text,
  translation controls, progress state, and reveal-output action into
  `SingleVideoPanel`. Accept `model: SingleVideoWorkflowModel` and use the
  extracted `workflow-fields.tsx` controls. Preserve JSX text and prop values.

- [ ] **Step 8: Keep the hook at App root**

  Call `useSingleVideoWorkflow()` directly in `App` and pass its result to
  `SingleVideoPanel`. Do not call it from the nested single-video
  `TabsContent`.

  ```tsx
  const singleVideo = useSingleVideoWorkflow()
  ```

  Pass it to the moved panel as
  `<SingleVideoPanel model={singleVideo} />`.

- [ ] **Step 9: Verify and commit single-video extraction**

  Run: `pnpm typecheck`

  Expected: both TypeScript projects pass.

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

  ```powershell
  git add -- src\renderer\src\hooks\use-single-video-workflow.ts src\renderer\src\components\translation\single-video-panel.tsx src\renderer\src\App.tsx
  git commit -m "refactor: extract single video workflow"
  ```

## Task 8: Extract batch workflow state and presentation

**Files:**

- Create: `src\renderer\src\hooks\use-batch-video-workflow.ts`
- Create: `src\renderer\src\components\translation\batch-video-panel.tsx`
- Modify: `src\renderer\src\App.tsx`

- [ ] **Step 1: Create the hook and move batch state**

  Create `useBatchVideoWorkflow` and move the batch state declarations from
  `App.tsx`, preserving their initial values and types.

- [ ] **Step 2: Move the batch event subscription**

  Move the `onBatchJobEvent` subscription into the hook. Preserve event
  accumulation order, queue-active updates, dependency list, and unsubscribe
  behavior.

- [ ] **Step 3: Move folder selection and review actions**

  Move `chooseVideoFolder`, `chooseBatchOutput`, and `reviewBatch` into the
  hook. Preserve the default per-entry source selection, API request payloads,
  output reset behavior, readiness invalidation, and busy-state transitions.

- [ ] **Step 4: Move batch start, stop, and selection actions**

  Move `startVideoBatch`, `stopVideoBatch`, and `updateBatchSelection` into the
  hook. Preserve queue event reset, eligibility checks, stop handling, and
  readiness invalidation.

- [ ] **Step 5: Move inline batch state changes into hook actions**

  Return the current batch, output directory, selections, readiness,
  overwrite approvals, busy/queue/event state, and existing handlers. Move the
  inline overwrite approval updates and Stop setup state reset into hook
  actions. Include actions for folder selection, output selection, readiness
  review, batch start/stop, per-entry field updates, overwrite approval, and
  stopping setup. Export the model type:

  ```ts
  export type BatchVideoWorkflowModel = ReturnType<typeof useBatchVideoWorkflow>
  ```

- [ ] **Step 6: Move the existing batch panel JSX**

  Move the current batch section, entry fields, readiness review, overwrite
  controls, queue summary, and event list into `BatchVideoPanel`. Accept
  `model: BatchVideoWorkflowModel` and use the shared workflow fields. Preserve
  the exact field mapping, consent text, labels, and disabled conditions.

- [ ] **Step 7: Keep the hook at App root**

  Call `useBatchVideoWorkflow()` directly in `App` and pass its result to
  `BatchVideoPanel`. Derive the Translate active badge from the same
  single-video busy and batch queue-active values.

  ```tsx
  const batch = useBatchVideoWorkflow()
  ```

  Pass it to the moved panel as `<BatchVideoPanel model={batch} />`.

- [ ] **Step 8: Verify and commit batch extraction**

  Run: `pnpm typecheck`

  Expected: both TypeScript projects pass.

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

  ```powershell
  git add -- src\renderer\src\hooks\use-batch-video-workflow.ts src\renderer\src\components\translation\batch-video-panel.tsx src\renderer\src\App.tsx
  git commit -m "refactor: extract batch workflow"
  ```

## Task 9: Extract the Translate page and finish the composition root

**Files:**

- Create: `src\renderer\src\components\translation\translate-tab.tsx`
- Modify: `src\renderer\src\App.tsx`

- [ ] **Step 1: Move the Translate page heading and nested tabs**

  Create `TranslateTab` with `singleVideo` and `batch` model props. Move the
  existing Translate heading, description, nested Tabs, tab list, and tab
  panels into it without changing their order, default tab, styling classes,
  or content.

  ```tsx
  <TranslateTab singleVideo={singleVideo} batch={batch} />
  ```

- [ ] **Step 2: Reduce App to its composition responsibilities**

  Keep the root Tabs, header/navigation, Connections `TabsContent`, Translate
  `TabsContent`, and Knowledge `TabsContent` in `App`. Call the four feature
  hooks at the lifecycle-preserving locations specified in the design: call
  `useSingleVideoWorkflow`, `useBatchVideoWorkflow`, and `useKnowledgeLibrary`
  from `App`, while `ConnectionsTab` calls `useConnections` inside its panel.
  Pass the returned models to page components. Remove moved state, handlers,
  effects, imports, and JSX only after their replacements are wired.

- [ ] **Step 3: Check that hidden tabs do not own persistent subscriptions**

  Confirm in code that `useSingleVideoWorkflow`, `useBatchVideoWorkflow`, and
  `useKnowledgeLibrary` are called unconditionally by `App`, not by
  `TabsContent` children, and in the same order as their existing event
  subscriptions: single video, batch, then Knowledge. Confirm `useConnections`
  remains called only by `ConnectionsTab`.

- [ ] **Step 4: Confirm components do not call the preload API directly**

  Run: `rg -n "window\\.api\\." src\\renderer\\src\\components`

  Expected: no matches; renderer components call hook actions rather than the
  preload API directly.

- [ ] **Step 5: Verify and commit the page composition**

  Run: `pnpm typecheck`

  Expected: both TypeScript projects pass.

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

  ```powershell
  git add -- src\renderer\src\components\translation\translate-tab.tsx src\renderer\src\App.tsx
  git commit -m "refactor: compose renderer pages"
  ```

## Task 10: Final behavior-preservation verification

**Files:** No planned source changes.

- [ ] **Step 1: Run the complete test suite**

  Run: `pnpm exec vitest run --pool=forks`

  Expected: all existing tests and the focused error-helper tests pass.

- [ ] **Step 2: Run typecheck, lint, and production build**

  Run: `pnpm typecheck`

  Expected: Node and web TypeScript checks pass.

  Run: `pnpm lint`

  Expected: ESLint exits successfully.

  Run: `pnpm build`

  Expected: typecheck and Electron production build succeed.

- [ ] **Step 3: Smoke-test the Electron renderer**

  Run: `pnpm dev`

  In the app, switch through Translate, Knowledge, and Connections. Select
  Translate's single-video and batch panels. Confirm existing controls,
  connection checks, autosave, Knowledge loading, and visible status behavior
  remain unchanged. If a translation, batch, or indexing job is active, switch
  away from its tab and confirm its progress continues updating when the tab is
  revisited.

- [ ] **Step 4: Review the final diff and commit any test-only adjustments**

  Run: `git diff --check`

  Expected: no whitespace errors.

  Run: `git status --short`

  Expected: only changes from this refactor are present, with all completed
  work committed in focused commits.
