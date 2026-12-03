# Processing Result Dialog Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give processing results a clear status hierarchy, readable error details, and a more usable responsive layout without changing their actions or acknowledgment behavior.

**Architecture:** Keep `ProcessingResultDialog` as the single owner of result presentation and local folder-open state. Derive a small presentation state from the existing `successMessage` and `failures` props, then render the redesigned header, message/log content, and actions inside the existing `AlertDialog`; callers remain unchanged.

**Tech Stack:** React, TypeScript, Radix AlertDialog, Tailwind CSS, Vitest, Playwright, Electron.

---

## File map

- `src/renderer/src/components/translation/processing-result-dialog.tsx` — derive the result state and implement the wider status-led layout while preserving folder-opening behavior.
- `src/renderer/src/components/translation/processing-result-dialog.test.ts` — test partial and informational presentation in addition to existing success/failure content checks.
- `e2e/video-translation.spec.ts` — exercise the actual success dialog at a narrow viewport and verify its folder-open error state; do not modify panel callers.

Do not edit the existing uncommitted changes in `src/renderer/src/components/translation/batch-video-panel.tsx` or `src/renderer/src/components/connections/media-tools-card.tsx`.

### Task 1: Add failing result-state and responsive-dialog coverage

**Files:**

- Modify: `src/renderer/src/components/translation/processing-result-dialog.test.ts`
- Modify: `e2e/video-translation.spec.ts`

- [x] **Step 1: Add Vitest cases for partial and informational states**

In the existing failure test, also assert the `Failed` state label:

```ts
expect(markup).toContain('Failed')
```

Add these cases inside `describe('ProcessingResultDialog', ...)`:

```ts
it('identifies a mixed outcome as partial success and counts failures', () => {
  const markup = renderToStaticMarkup(
    createElement(ProcessingResultDialog, {
      open: true,
      title: 'Batch processing finished',
      successMessage: '1 video completed successfully.',
      failures: [{ label: 'broken.mkv', message: 'Translation failed.' }],
      onClose: () => {}
    })
  )

  expect(markup).toContain('Partial success')
  expect(markup).toContain('1 error')
  expect(markup).toContain('broken.mkv')
  expect(markup).toContain('1 video completed successfully.')
})

it('identifies a result without successes or failures as informational', () => {
  const markup = renderToStaticMarkup(
    createElement(ProcessingResultDialog, {
      open: true,
      title: 'Video processing cancelled',
      description: 'The video processing job was cancelled.',
      onClose: () => {}
    })
  )

  expect(markup).toContain('Processing finished')
  expect(markup).toContain('The video processing job was cancelled.')
})
```

- [x] **Step 2: Run the focused component tests and confirm the new cases fail**

Run: `pnpm exec vitest run src/renderer/src/components/translation/processing-result-dialog.test.ts`

Expected: The existing success test passes. The failure test fails on the new `Failed` label assertion, and the partial and informational tests fail because the dialog does not render their state labels yet.

- [x] **Step 3: Add a dedicated responsive success-dialog Electron test**

Add this test after `translates an embedded subtitle and writes it to a new video` in `e2e/video-translation.spec.ts`. Keeping it separate avoids unrelated pre-existing heading and media-metadata assertions in that test:

```ts
test('shows the processing result dialog responsively and keeps folder errors visible', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-result-dialog-'))
  let app: ElectronApplication | undefined
  let mock: Mock9router | undefined
  try {
    const fixture = await createSubtitleVideoFixture(root)
    mock = await startMock9router()
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: fixture.inputPath,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await configureMockRouter(page, mock)
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('button', { name: 'Choose video' }).click()
    await expect(page.getByLabel('Subtitle track')).toBeVisible()
    await page.getByRole('combobox', { name: 'Target language' }).click()
    await page.getByRole('option', { name: 'Vietnamese' }).click()
    await page.getByRole('button', { name: 'Translate video' }).click()
    await expect(page.getByRole('status')).toContainText('Completed: input.vietnamese.mkv', {
      timeout: 60_000
    })

    const resultDialog = page.getByRole('alertdialog')
    await expect(resultDialog.getByText('Completed', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 420, height: 720 })
    await expect(resultDialog).toBeVisible()
    await expect(resultDialog.getByRole('button', { name: 'Open output folder' })).toBeVisible()
    await expect(resultDialog.getByRole('button', { name: 'Close' })).toBeVisible()

    await app.evaluate(({ shell }) => {
      shell.openPath = async () => 'Simulated folder-open failure'
    })
    await resultDialog.getByRole('button', { name: 'Open output folder' }).click()
    await expect(resultDialog.getByRole('alert')).toContainText('Could not open the output folder.')
    await expect(resultDialog).toBeVisible()
  } finally {
    try {
      await app?.close()
    } finally {
      try {
        await mock?.close()
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    }
  }
})
```

- [x] **Step 4: Run the focused Electron test and confirm it fails on the new status label**

Run: `pnpm test:e2e --grep "shows the processing result dialog responsively and keeps folder errors visible"`

Expected: The app builds and processes the fixture; the test fails because the current dialog does not render the exact `Completed` state label.

### Task 2: Implement the status-led result dialog

**Files:**

- Modify: `src/renderer/src/components/translation/processing-result-dialog.tsx`

- [x] **Step 1: Derive the visual state from existing props**

Import `CircleAlert`, `CircleCheck`, `CircleX`, `FolderOpen`, and `Info` from `lucide-react`. Inside `ProcessingResultDialog`, before `openFolder()`, add:

```ts
const resultState = successMessage
  ? failures.length > 0
    ? 'partial'
    : 'success'
  : failures.length > 0
    ? 'failure'
    : 'info'
const stateLabel = {
  success: 'Completed',
  partial: 'Partial success',
  failure: 'Failed',
  info: 'Processing finished'
}[resultState]
const StateIcon = {
  success: CircleCheck,
  partial: CircleAlert,
  failure: CircleX,
  info: Info
}[resultState]
const stateIconClassName = {
  success: 'text-primary',
  partial: 'text-destructive',
  failure: 'text-destructive',
  info: 'text-muted-foreground'
}[resultState]
```

- [x] **Step 2: Replace the dialog content with the status-led layout**

Keep the current `AlertDialog` and its `onOpenChange` callback. Replace the existing `AlertDialogContent` children with:

```tsx
<AlertDialogContent
  size="default"
  className="max-h-[85vh] w-[calc(100%-2rem)] max-w-lg overflow-hidden sm:max-w-lg"
>
  <AlertDialogHeader className="place-items-start gap-2 text-left">
    <div className="flex items-center gap-2">
      <StateIcon aria-hidden="true" className={`size-4 shrink-0 ${stateIconClassName}`} />
      <p className="text-sm font-semibold text-muted-foreground">{stateLabel}</p>
    </div>
    <div className="min-w-0 space-y-1">
      <AlertDialogTitle className="text-lg font-semibold text-balance">{title}</AlertDialogTitle>
      {description && (
        <AlertDialogDescription className="text-base text-pretty sm:text-sm">
          {description}
        </AlertDialogDescription>
      )}
    </div>
  </AlertDialogHeader>
  <div className="min-h-0 space-y-4 overflow-y-auto pr-1">
    {successMessage && (
      <p className="rounded-lg bg-primary/5 p-3 text-base sm:text-sm" role="status">
        {successMessage}
      </p>
    )}
    {failures.length > 0 && (
      <div className="max-h-56 overflow-y-auto rounded-lg bg-muted/30 p-3" role="alert">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">Error log</h3>
          <span className="shrink-0 text-xs text-muted-foreground">
            {failures.length} {failures.length === 1 ? 'error' : 'errors'}
          </span>
        </div>
        <ul className="divide-y divide-border/50" role="list">
          {failures.map((failure, index) => (
            <li className="grid gap-1 py-2 first:pt-0 last:pb-0" key={`${failure.label}-${index}`}>
              <p className="wrap-break-word text-base font-semibold sm:text-sm">{failure.label}</p>
              <p className="wrap-break-word text-base text-muted-foreground sm:text-sm">
                {failure.message}
              </p>
            </li>
          ))}
        </ul>
      </div>
    )}
    {folderError && (
      <p
        className="wrap-break-word rounded-lg bg-destructive/5 p-3 text-base text-destructive sm:text-sm"
        role="alert"
      >
        {folderError}
      </p>
    )}
  </div>
  <AlertDialogFooter className="gap-2 sm:flex-row-reverse">
    {onOpenOutputFolder && (
      <Button
        type="button"
        className="min-w-44 justify-center pl-2 pr-3"
        onClick={() => void openFolder()}
        disabled={openingFolder}
      >
        <FolderOpen aria-hidden="true" />
        {openingFolder ? 'Opening…' : 'Open output folder'}
      </Button>
    )}
    <AlertDialogCancel variant="outline">Close</AlertDialogCancel>
  </AlertDialogFooter>
</AlertDialogContent>
```

Preserve `openFolder()` unchanged so failures still pass through `getErrorMessage`, clear on retry, and leave the dialog open. The result-state label and icon are decorative hierarchy; keep the success message, errors, title, and description as the accessible text.

- [x] **Step 3: Run the focused component tests**

Run: `pnpm exec vitest run src/renderer/src/components/translation/processing-result-dialog.test.ts`

Expected: All four component tests pass, including the new partial and informational states.

- [x] **Step 4: Run the focused Electron test**

Run: `pnpm test:e2e --grep "shows the processing result dialog responsively and keeps folder errors visible"`

Expected: PASS at the 420px viewport; the dialog remains visible, both actions remain reachable, and a simulated folder-open failure appears as an alert without dismissing the dialog.

### Task 3: Verify and commit the dialog redesign

**Files:**

- Modify: `src/renderer/src/components/translation/processing-result-dialog.tsx`
- Modify: `src/renderer/src/components/translation/processing-result-dialog.test.ts`
- Modify: `e2e/video-translation.spec.ts`

- [x] **Step 1: Run the complete Vitest suite**

Run: `pnpm test`

Expected: All tests pass.

- [x] **Step 2: Run lint and type checks**

Run: `pnpm lint`

Expected: PASS.

Run: `pnpm typecheck`

Expected: PASS for main, renderer, and E2E TypeScript projects.

- [x] **Step 3: Build the application**

Run: `pnpm build`

Expected: PASS and production output is generated in `out/`.

- [x] **Step 4: Commit only the dialog redesign files**

```powershell
git add docs/superpowers/plans/2026-12-03-processing-result-dialog-refresh.md e2e/video-translation.spec.ts src/renderer/src/components/translation/processing-result-dialog.tsx src/renderer/src/components/translation/processing-result-dialog.test.ts
git commit -m "feat: redesign processing result dialog"
```

Do not stage or commit the pre-existing edits in the batch video panel or media-tools card.
