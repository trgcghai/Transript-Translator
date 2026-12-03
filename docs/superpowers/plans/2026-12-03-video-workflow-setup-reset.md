# Video Workflow Setup Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Return batch setup to the empty-folder state when its final item is removed, and let users reset an idle single-video setup without selecting another video.

**Architecture:** Keep reset behavior inside the existing workflow hooks. The batch hook will reuse its existing `stopSetup()` when removing the final visible item; the single-video hook will expose a reset action that restores its initial setup state. Panels only invoke these actions, and Electron Playwright tests will cover the user-visible workflow transitions.

**Tech Stack:** React, TypeScript, Electron, Playwright, Vitest, pnpm.

---

## File map

- `src/renderer/src/hooks/use-batch-video-workflow.ts` — detect final visible-item removal and reuse the existing reset.
- `src/renderer/src/hooks/use-single-video-workflow.ts` — expose a single-workflow `stopSetup()` that clears setup state and active job references.
- `src/renderer/src/components/translation/single-video-panel.tsx` — render the single-video Stop setup action beside Choose another video.
- `e2e/video-translation.spec.ts` — cover final/non-final batch removal and resetting single-video configuration.

The existing single-hook Vitest test only server-renders the hook’s default language; it cannot exercise interactions. Use the existing Electron Playwright suite for these state transitions rather than adding a renderer-testing dependency.

### Task 1: Add regression coverage for batch item removal

**Files:**

- Modify: `e2e/video-translation.spec.ts`

- [x] **Step 1: Add the batch removal regression test**

Add `copyFile` to the existing `node:fs/promises` imports, then add this test after the existing batch folder tests:

```ts
test('removing batch entries resets setup only after the final entry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-batch-remove-'))
  const sourceFolder = join(root, 'source')
  let app: ElectronApplication | undefined
  try {
    const fixture = await createSubtitleVideoFixture(sourceFolder)
    await copyFile(fixture.inputPath, join(sourceFolder, 'second.mkv'))
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: sourceFolder,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('tab', { name: 'Folder batch' }).click()
    await page.getByRole('button', { name: 'Choose video folder' }).click()
    await expect(page.getByText('2 supported videos found')).toBeVisible()

    await page.getByRole('button', { name: 'Review readiness' }).click()
    await expect(page.getByText('Readiness review', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Remove input.mkv from batch' }).click()
    await expect(page.getByText('1 supported video found')).toBeVisible()
    await expect(page.getByText('second.mkv')).toBeVisible()
    await expect(page.getByText('Readiness review', { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Remove second.mkv from batch' }).click()
    await expect(page.getByText('No folder selected')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Choose video folder' })).toBeVisible()
  } finally {
    try {
      await app?.close()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
})
```

- [x] **Step 2: Run the focused test and confirm the final-removal assertion fails**

Run: `pnpm test:e2e --grep "removing batch entries resets setup only after the final entry"`

Expected: The test reaches the final removal, then fails because the current implementation still renders an open batch with no visible entries instead of the empty-folder state.

- [x] **Step 3: Reset batch setup when removal leaves no visible entries**

In `removeBatchEntry()` in `src/renderer/src/hooks/use-batch-video-workflow.ts`, replace its body with:

```ts
const remainingEntries =
  batch?.entries.filter(
    (entry) => entry.entryId !== entryId && !excludedEntryIds.includes(entry.entryId)
  ) ?? []
if (remainingEntries.length === 0) {
  stopSetup()
  return
}
setExcludedEntryIds((current) => (current.includes(entryId) ? current : [...current, entryId]))
setBatchSelections((current) => current.filter((selection) => selection.entryId !== entryId))
setOverwriteApproved((current) => current.filter((id) => id !== entryId))
setBatchReadiness(null)
```

Keep the existing function declaration for `stopSetup()`; function declarations are available to `removeBatchEntry()` before their textual definition. Determine the remaining count from currently visible entries so removing the final non-excluded entry also resets when earlier entries were excluded.

- [x] **Step 4: Re-run the focused batch regression**

Run: `pnpm test:e2e --grep "removing batch entries resets setup only after the final entry"`

Expected: PASS. The assertion after the first removal confirms the other item remains and readiness is invalidated; the final removal shows the empty-folder state.

### Task 2: Add regression coverage for single-video Stop setup

**Files:**

- Modify: `e2e/video-translation.spec.ts`

- [x] **Step 1: Add the single-video reset regression test**

Add this test after the existing single-video selection/drop tests:

```ts
test('stops single-video setup and restores its default selections', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-single-stop-'))
  let app: ElectronApplication | undefined
  try {
    const fixture = await createAudioVideoFixture(root)
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: fixture.inputPath,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('button', { name: 'Choose video' }).click()
    await expect(page.getByLabel('Audio track for transcription')).toBeVisible()

    await page.getByLabel('Spoken source language').click()
    await page.getByRole('option', { name: 'Japanese' }).click()
    await page.getByRole('combobox', { name: 'Target language' }).click()
    await page.getByRole('option', { name: 'English' }).click()
    await page.getByRole('button', { name: 'Choose output file (optional)' }).click()
    await expect(page.getByRole('button', { name: 'audio-output.mkv' })).toBeVisible()

    await page.getByRole('button', { name: 'Stop setup' }).click()
    await expect(page.getByText('No video selected')).toBeVisible()
    await page.getByRole('button', { name: 'Choose video' }).click()

    await expect(page.getByLabel('Spoken source language')).toHaveText('English')
    await expect(page.getByRole('combobox', { name: 'Target language' })).toHaveText('Vietnamese')
    await expect(page.getByRole('button', { name: 'Choose output file (optional)' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop setup' })).toBeEnabled()
  } finally {
    try {
      await app?.close()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
})
```

- [x] **Step 2: Run the focused test and confirm it fails because Stop setup is not yet available**

Run: `pnpm test:e2e --grep "stops single-video setup and restores its default selections"`

Expected: FAIL because the selected-video action row does not yet contain a Stop setup button.

### Task 3: Implement single-video setup reset

**Files:**

- Modify: `src/renderer/src/hooks/use-single-video-workflow.ts`
- Modify: `src/renderer/src/components/translation/single-video-panel.tsx`

- [x] **Step 1: Add the hook reset action**

Add this function inside `useSingleVideoWorkflow()`:

```ts
function stopSetup(): void {
  setVideo(null)
  setSelectedStream(null)
  setSelectedAudioStream(null)
  setSourceLanguage('en')
  setTargetLanguage(defaultTargetLanguage)
  setOutput(null)
  setJob(null)
  setJobId(null)
  setWorkflowError('')
  setBusy(false)
  jobIdRef.current = null
  lastEvents.current.clear()
}
```

Return `stopSetup` from the hook alongside `selectVideo`. Do not clear `terminalResult`; the action is only rendered while a video is selected, and existing terminal-result lifecycle behavior must remain unchanged.

- [x] **Step 2: Render the idle-only button beside Choose another video**

Destructure `stopSetup` from `model` in `SingleVideoPanel`. Change the selected-video action row to render both buttons:

```tsx
<div className="flex items-center justify-end gap-2">
  {video && (
    <>
      <Button
        type="button"
        variant="default"
        onClick={() => void selectVideo()}
        disabled={busy || batchQueueActive}
      >
        Choose another video
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={stopSetup}
        disabled={busy || batchQueueActive}
      >
        Stop setup
      </Button>
    </>
  )}
</div>
```

Leave the active-job Cancel button and behavior unchanged.

- [x] **Step 3: Run the focused single-video regression**

Run: `pnpm test:e2e --grep "stops single-video setup and restores its default selections"`

Expected: PASS. After reselecting the audio-only fixture, source language is English, target language is Vietnamese, and no output override remains selected.

### Task 4: Run final verification

**Files:**

- No additional files.

- [x] **Step 1: Run the renderer unit tests**

Run: `pnpm test`

Expected: PASS.

- [x] **Step 2: Run lint and type checks**

Run: `pnpm lint`

Expected: PASS.

Run: `pnpm typecheck`

Expected: PASS, including the Electron E2E TypeScript project.

- [x] **Step 3: Run the production build**

Run: `pnpm build`

Expected: PASS and production output is generated in `out/`.

- [x] **Step 4: Run the two focused Electron regression tests together**

Run: `pnpm exec playwright test --config=playwright.config.ts --grep "removing batch entries resets setup only after the final entry|stops single-video setup and restores its default selections"`

Expected: Both tests PASS.

- [x] **Step 5: Commit the combined workflow reset changes**

```powershell
git add docs/superpowers/plans/2026-12-03-video-workflow-setup-reset.md e2e/video-translation.spec.ts src/renderer/src/hooks/use-batch-video-workflow.ts src/renderer/src/hooks/use-single-video-workflow.ts src/renderer/src/components/translation/single-video-panel.tsx
git commit -m "feat: add video workflow setup reset actions"
```
