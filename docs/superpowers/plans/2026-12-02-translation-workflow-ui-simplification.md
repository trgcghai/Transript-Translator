# Translation Workflow UI Simplification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Simplify video translation setup with optional outputs, drag-and-drop single-video input, target-language selectors, removed data-sharing consent gates, and scrollable tabs.

**Architecture:** Preserve the existing single and batch workflows. Keep filesystem decisions and path resolution in the Electron main process, expose only narrow typed operations through preload, and reuse existing language options, output-name generation, and overwrite checks.

**Tech Stack:** Electron 44, React 19, TypeScript, shadcn/Radix UI, Vitest, Playwright.

---

## Files and responsibilities

- `src/shared/video-types.ts`: Remove consent data from video request/selection types and include the default batch output plan in batch inspection.
- `src/main/ipc/authorize.ts` and `src/main/jobs/batch-video-selection.ts`: Keep source/track validation while removing disclosure-consent requirements.
- `src/main/index.ts` and `src/main/jobs/batch-video-manager.ts`: Inspect dropped paths, share supported extensions, produce default output paths, register batch `result` output, and preserve overwrite checks.
- `src/preload/index.ts` and `src/preload/index.d.ts`: Expose typed dropped-file inspection without exposing Node APIs.
- `src/renderer/src/hooks/use-single-video-workflow.ts` and `use-batch-video-workflow.ts`: Remove consent state and make output overrides optional.
- `src/renderer/src/hooks/use-knowledge-library.ts`: Remove the Knowledge disclosure gate.
- `src/renderer/src/components/translation/single-video-panel.tsx`, `batch-video-panel.tsx`, and `workflow-fields.tsx`: Add target selectors and single-video drop interaction; retain the overwrite approval control.
- `src/renderer/src/components/knowledge/knowledge-tab.tsx`: Remove the Knowledge consent checkbox.
- `src/renderer/src/App.tsx`: Add scroll viewports for Translate and Knowledge while keeping the header fixed.
- `src/main/ipc/__tests__/authorize.test.ts`, `src/main/jobs/__tests__/batch-video-selection.test.ts`, and `e2e/video-translation.spec.ts`: Cover the revised request contracts and user flows.

## Task 1: Remove data-sharing consent gates

**Files:**

- Modify: `src/shared/video-types.ts`
- Modify: `src/main/ipc/authorize.ts`
- Modify: `src/main/index.ts`
- Modify: `src/main/jobs/batch-video-selection.ts`
- Modify: `src/renderer/src/hooks/use-single-video-workflow.ts`
- Modify: `src/renderer/src/hooks/use-batch-video-workflow.ts`
- Modify: `src/renderer/src/hooks/use-knowledge-library.ts`
- Modify: `src/renderer/src/components/translation/single-video-panel.tsx`
- Modify: `src/renderer/src/components/translation/batch-video-panel.tsx`
- Modify: `src/renderer/src/components/knowledge/knowledge-tab.tsx`
- Test: `e2e/video-translation.spec.ts`
- Test: `src/main/ipc/__tests__/authorize.test.ts`
- Test: `src/main/jobs/__tests__/batch-video-selection.test.ts`

- [x] **Step 1: Update authorization tests first**

Change audio source authorization tests to call `authorizeVideoSource(inspection, source)` with no consent argument. Add a passing-authorization case for a valid audio track and supported source language. In batch readiness tests, remove `subtitleConsent` and `audioConsent` from fixtures and assert valid subtitle/audio selections are eligible without disclosure approval. Keep the existing overwrite-approval tests unchanged.

The valid audio authorization assertion should have this shape:

```ts
expect(
  authorizeVideoSource(audioOnlyVideo, { kind: 'audio', streamIndex: 6, sourceLanguage: 'en' })
).toEqual({ kind: 'audio', streamIndex: 6, sourceLanguage: 'en' })
```

- [x] **Step 2: Run focused tests and verify the consent contract fails**

Run: `pnpm exec vitest run src/main/ipc/__tests__/authorize.test.ts src/main/jobs/__tests__/batch-video-selection.test.ts`

Expected: FAIL because production authorization and batch selection still require consent.

- [x] **Step 3: Remove consent state and validation**

Remove `subtitleConsent` and `audioConsent` from `BatchVideoSelection`, and remove `audioConsent` from `VideoStartRequest`. Update `authorizeVideoSource` to accept only inspection and source, then remove its consent guard. Remove consent validation/fields from the `video:start` and `video:batch-review` IPC handlers and batch readiness. Remove the corresponding state, setters, resets, and disabled/start checks from the single and batch hooks and panels. Remove `knowledgeConsent` state and the upload gate from `useKnowledgeLibrary`; remove its checkbox from `KnowledgeTab`. Keep the batch overwrite `ConsentField` and its `overwriteApprovedEntryIds` flow.

- [x] **Step 4: Add UI assertions for disclosure removal**

In the E2E test, assert the Translate and Knowledge tabs have no disclosure-consent checkbox. Keep the existing unit assertions that an existing batch output is marked for explicit approval and an output replacement is not allowed without confirmation.

- [x] **Step 5: Run focused unit and E2E tests**

Run: `pnpm exec vitest run src/main/ipc/__tests__/authorize.test.ts src/main/jobs/__tests__/batch-video-selection.test.ts`

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "consent|translates an embedded subtitle|transcribes and translates an audio-only video"`

Expected: PASS for removed disclosure gates and preserved overwrite protection.

## Task 2: Use selectors for target language

**Files:**

- Modify: `src/renderer/src/components/translation/single-video-panel.tsx`
- Modify: `src/renderer/src/components/translation/batch-video-panel.tsx`
- Test: `e2e/video-translation.spec.ts`

- [x] **Step 1: Add Playwright coverage for target selection**

In the single-video flow, assert the Target language control is a combobox, select Vietnamese, and verify the translation starts with that selection. In the batch setup, select a target language from the same dropdown and verify readiness uses the selected language.

- [x] **Step 2: Run the targeted E2E cases and verify they fail**

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "target language"`

Expected: FAIL because the target language controls are currently text inputs.

- [x] **Step 3: Replace free-text targets with the existing options**

Use `SelectField` in both panels. Build options from `sourceLanguageOptions` with `value: language.name` and `label: language.name`; keep the human-readable string as the value because translation prompts and output naming currently use language names. Keep the source-language selector on its existing ISO code values.

Use the same option mapping in both panels:

```ts
sourceLanguageOptions.map(({ name }) => ({ value: name, label: name }))
```

- [x] **Step 4: Run the targeted E2E cases**

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "target language"`

Expected: PASS; both workflows select from the same 21 languages and the selected name reaches readiness/translation.

## Task 3: Add single-video drag-and-drop

**Files:**

- Modify: `src/preload/index.ts`
- Modify: `src/preload/index.d.ts`
- Modify: `src/main/index.ts`
- Modify: `src/renderer/src/hooks/use-single-video-workflow.ts`
- Modify: `src/renderer/src/components/translation/single-video-panel.tsx`
- Test: `e2e/video-translation.spec.ts`

- [x] **Step 1: Add a failing dropped-video E2E test**

Drop one supported video fixture onto the single-video drop target and assert the inspected filename and track selectors appear. Also assert that the existing browse button remains available. Keep the batch-folder selection test unchanged.

- [x] **Step 2: Run the focused E2E test**

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "drop"`

Expected: FAIL because the single-video workflow has no drop target or dropped-path IPC.

- [x] **Step 3: Add a narrow preload/main inspection path**

Expose a preload method that receives a `File`, obtains its filesystem path with Electron `webUtils.getPathForFile(file)`, and invokes a dedicated `video:inspect-dropped` IPC handler. In main, authorize the frame, validate the dropped path is a supported regular video file, then reuse the existing FFprobe inspection/session registration logic used by `video:select`. Keep `video:select` and its native file dialog as the fallback.

The preload bridge stays narrow:

```ts
selectDroppedVideo: (file: File) =>
  ipcRenderer.invoke('video:inspect-dropped', webUtils.getPathForFile(file))
```

- [x] **Step 4: Add the single-video drop target**

Add drag-over, drag-leave, and drop handlers to the single-video empty state. Accept exactly one supported video, show the existing workflow error for unsupported or multiple files, and pass valid drops to the new preload method. Do not add drop handling to the batch workflow.

The drop handler must cancel browser navigation before reading files:

```ts
event.preventDefault()
const files = Array.from(event.dataTransfer.files)
if (files.length !== 1) {
  setWorkflowError('Drop one video file at a time.')
  return
}
void inspectDroppedVideo(files[0])
```

- [x] **Step 5: Run the focused E2E test**

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "drop"`

Expected: PASS; dropped files enter the same inspection state as files selected through the dialog.

## Task 4: Default output locations with optional overrides

**Files:**

- Modify: `src/shared/video-types.ts`
- Modify: `src/main/index.ts`
- Modify: `src/renderer/src/hooks/use-single-video-workflow.ts`
- Modify: `src/renderer/src/hooks/use-batch-video-workflow.ts`
- Modify: `src/renderer/src/components/translation/single-video-panel.tsx`
- Modify: `src/renderer/src/components/translation/batch-video-panel.tsx`
- Test: `e2e/video-translation.spec.ts`

- [x] **Step 1: Add failing default-output coverage**

Add E2E assertions that a single video can start without opening the output picker and writes the generated filename beside its source. Add batch coverage that folder inspection defaults the output plan to `result` under the selected source folder and review can proceed without opening the output-folder picker. Keep tests for custom output overrides and replacement approval.

- [x] **Step 2: Run the focused E2E tests**

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "default output"`

Expected: FAIL because single start requires `outputId` and batch review requires an explicitly selected output directory.

- [x] **Step 3: Make single output overrides optional**

Make `VideoStartRequest.outputId` optional. In `video:start`, use the registered override when supplied; otherwise derive the path with `dirname(video.path)` and `buildDefaultOutputName(video.displayName, targetLanguage)`. Before starting, reject a source-path collision and preserve the existing replace confirmation for an existing output. In the renderer, enable start without `output`, describe the default beside-source location, and retain the output picker as an optional override.

The default path derivation must reuse the existing name helper:

```ts
const outputOverride = input.outputId ? outputSelections.get(input.outputId) : undefined
if (input.outputId && !outputOverride) {
  throw new Error('Video or output selection expired. Select them again.')
}
const outputPath =
  outputOverride?.path ??
  join(dirname(video.path), buildDefaultOutputName(video.displayName, input.targetLanguage))
```

- [x] **Step 4: Register the batch default directory**

Add a default output plan to `BatchInspection` when the main process inspects a folder. Register `<source folder>/result` in `batchOutputDirectories`, and initialize the batch workflow’s output state from that plan. Treat a missing default directory as empty during readiness and create it recursively when batch processing starts. Keep `chooseBatchOutputDirectory` as the optional override and retain readiness collision/overwrite checks.

The shared response should carry the existing batch output-plan type:

```ts
export interface BatchInspection {
  batchId: string
  entries: BatchVideoEntry[]
  message?: string
  defaultOutput: BatchOutputPlan
}
```

- [x] **Step 5: Run the focused E2E tests**

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "default output"`

Expected: PASS; default output paths work without dialogs, custom overrides still work, and existing-file collisions still require approval.

## Task 5: Make every tab content scrollable

**Files:**

- Modify: `src/renderer/src/App.tsx`
- Test: `e2e/video-translation.spec.ts`

- [x] **Step 1: Add a tab-scroll E2E assertion**

Verify the Translate and Knowledge tab content expose a full-height shadcn scroll-area viewport after selecting each tab. Also verify the Connections tab remains scrollable.

- [x] **Step 2: Run the focused E2E test and verify it fails**

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "scroll"`

Expected: FAIL for Translate and Knowledge because their current `TabsContent` elements use native `overflow-y-auto` instead of `ScrollArea`.

- [x] **Step 3: Wrap Translate and Knowledge content in ScrollArea**

Follow the existing Connections tab structure: keep the header outside the viewport, give each tab content `min-h-0 flex-1 overflow-hidden p-0`, wrap its child in `<ScrollArea className="h-full w-full">`, and place responsive padding inside the viewport. Remove the old `overflow-y-auto` from those tab contents.

The Translate tab wrapper should follow this shape; use the same structure for Knowledge:

```tsx
<TabsContent value="translate" className="min-h-0 flex-1 overflow-hidden p-0">
  <ScrollArea className="h-full w-full">
    <div className="p-4 sm:p-6 lg:p-8">
      <TranslateTab singleVideo={singleVideo} batch={batch} />
    </div>
  </ScrollArea>
</TabsContent>
```

- [x] **Step 4: Run the focused E2E test**

Run: `pnpm build && pnpm exec playwright test --config=playwright.config.ts e2e/video-translation.spec.ts -g "scroll"`

Expected: PASS for Translate, Knowledge, and Connections.

## Final verification

- [x] Run `pnpm test`.
- [x] Run `pnpm lint`.
- [x] Run `pnpm test:e2e` (includes typecheck and production build).
- [x] Run `git diff --check`.
- [x] Smoke-start `pnpm dev`; verify drop, output defaults/overrides, and tab scrolling with Electron E2E coverage.
