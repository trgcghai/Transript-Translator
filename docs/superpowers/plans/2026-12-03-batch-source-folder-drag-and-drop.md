# Batch Source Folder Drag-and-Drop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow a user to drop one source-video folder onto the empty batch workflow and enter the existing batch setup flow.

**Architecture:** Keep folder scanning and absolute paths in the main process. Extract the existing folder scan/registration work into a testable helper shared by the folder picker and a new dropped-folder IPC handler; use the existing preload `webUtils.getPathForFile` pattern to acquire the dropped path. Add drag feedback and one-folder validation to the batch empty state, matching the single-video flow's drop availability.

**Tech Stack:** Electron, React, TypeScript, Vitest, pnpm.

---

## File map

- Create `src/main/jobs/batch-folder-registration.ts` to validate and inspect a source folder and produce the same batch/path/output registration currently assembled in `src/main/index.ts`.
- Create `src/main/jobs/__tests__/batch-folder-registration.test.ts` for path validation and registration behavior.
- Modify `src/main/index.ts` to share registration between the folder picker and dropped-folder IPC.
- Modify `src/preload/index.ts` and `src/preload/index.d.ts` to expose a typed dropped-folder operation without exposing filesystem APIs to the renderer.
- Create `src/renderer/src/lib/video-workflow-drop.ts` and `src/renderer/src/lib/video-workflow-drop.test.ts` for validating that exactly one item was dropped.
- Modify `src/renderer/src/hooks/use-batch-video-workflow.ts` to route picker and drop results through the same batch-state initialization.
- Modify `src/renderer/src/components/translation/batch-video-panel.tsx` to make the empty state a folder drop target with visible drag feedback.
- Modify `README.md` to document source-folder drop as an alternative to the folder picker.

### Task 1: Extract and test batch-folder registration

**Files:**

- Create: `src/main/jobs/batch-folder-registration.ts`
- Create: `src/main/jobs/__tests__/batch-folder-registration.test.ts`
- Reference: `src/main/jobs/batch-video-manager.ts`

- [ ] **Step 1: Write the failing registration tests.**

Create a temporary folder with a supported top-level video and a nested video. The registration result must contain only the top-level video, retain its absolute path in the main-process video map, and associate the default `result` output directory with the batch. Also assert that relative paths and regular files are rejected.

```ts
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { createBatchFolderRegistration } from '../batch-folder-registration'
import type { VideoInspection } from '../../../shared/video-types'

const folders: string[] = []
const inspection: VideoInspection = {
  hasVideo: true,
  durationSeconds: 1,
  subtitles: [],
  audio: []
}

async function createFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'batch-registration-'))
  folders.push(folder)
  return folder
}

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })))
})

describe('createBatchFolderRegistration', () => {
  it('registers top-level videos and a default output directory', async () => {
    const folder = await createFolder()
    await writeFile(join(folder, 'clip.mp4'), '')
    const nested = join(folder, 'nested')
    await mkdir(nested)
    await writeFile(join(nested, 'ignored.mp4'), '')

    const result = await createBatchFolderRegistration(folder, async () => inspection)
    const entry = result.inspection.entries[0]

    expect(result.inspection.entries.map((item) => item.displayName)).toEqual(['clip.mp4'])
    expect(result.videos.get(entry.entryId)).toEqual({
      path: join(resolve(folder), 'clip.mp4'),
      displayName: 'clip.mp4',
      inspection
    })
    expect(result.sourceFolder).toBe(resolve(folder))
    expect(result.outputDirectory.path).toBe(join(resolve(folder), 'result'))
    expect(result.inspection.defaultOutput).toEqual({
      outputDirectoryId: result.outputDirectory.outputDirectoryId,
      outputDirectoryName: 'result'
    })
  })

  it('rejects relative paths and paths to regular files', async () => {
    const folder = await createFolder()
    const file = join(folder, 'clip.mp4')
    await writeFile(file, '')
    const probe = async () => inspection

    await expect(createBatchFolderRegistration('relative-folder', probe)).rejects.toThrow(
      /absolute/i
    )
    await expect(createBatchFolderRegistration(file, probe)).rejects.toThrow(/folder/i)
  })
})
```

- [ ] **Step 2: Add a compiling stub and confirm the behavior test fails.**

After the test exists, add the exported interfaces and a function with the final signature that throws `new Error('Not implemented.')`. This makes the test fail for the missing behavior rather than a module-resolution error:

```ts
import { stat } from 'fs/promises'
import { isAbsolute, join, resolve } from 'path'
import type { BatchInspection, VideoInspection } from '../../shared/video-types'
import type { VideoProbe } from './batch-video-manager'

export interface StoredVideo {
  path: string
  displayName: string
  inspection: VideoInspection
}

export interface BatchFolderRegistration {
  inspection: BatchInspection
  videos: Map<string, StoredVideo>
  sourceFolder: string
  outputDirectory: {
    outputDirectoryId: string
    batchId: string
    path: string
    name: string
  }
}

export async function createBatchFolderRegistration(
  folderPath: unknown,
  probe: VideoProbe
): Promise<BatchFolderRegistration> {
  if (typeof folderPath !== 'string' || !isAbsolute(folderPath)) {
    throw new Error('Invalid video folder path. Expected an absolute path.')
  }
  const sourceFolder = resolve(folderPath)
  let directory: Awaited<ReturnType<typeof stat>>
  try {
    directory = await stat(sourceFolder)
  } catch {
    throw new Error('Could not read the selected folder.')
  }
  if (!directory.isDirectory()) throw new Error('Dropped path is not a folder.')
  void probe
  const batchId = 'stub'
  return {
    inspection: { batchId, entries: [] },
    videos: new Map(),
    sourceFolder,
    outputDirectory: {
      outputDirectoryId: 'stub',
      batchId,
      path: join(sourceFolder, 'result'),
      name: 'result'
    }
  }
}
```

Run: `pnpm test src/main/jobs/__tests__/batch-folder-registration.test.ts`

Expected: the registration behavior test FAILS because the stub returns no video entries; the invalid-path test passes.

- [ ] **Step 3: Implement the registration helper with the tested contract.**

Export `StoredVideo` and a `BatchFolderRegistration` interface from `batch-folder-registration.ts`. Implement `createBatchFolderRegistration(folderPath: unknown, probe: VideoProbe): Promise<BatchFolderRegistration>` to:

1. Reject non-string or non-absolute paths with `Invalid video folder path.`
2. Resolve and `stat` the path; wrap read failures as `Could not read the selected folder.` and reject non-directories with `Dropped path is not a folder.`
3. Call `inspectVideoFolder(sourceFolder, probe)` so scanning remains top-level and keeps its existing per-file failure behavior.
4. Create `outputDirectoryId` with `randomUUID()`, use `<sourceFolder>\result` as the default output path, and attach `{ outputDirectoryId, outputDirectoryName: 'result' }` to the inspection.
5. Return the inspection, a map of successfully inspected entries to `{ path, displayName, inspection }`, the resolved source folder, and output-directory registry data `{ outputDirectoryId, batchId, path, name }`.

The exported contract should be:

```ts
export interface StoredVideo {
  path: string
  displayName: string
  inspection: VideoInspection
}

export interface BatchFolderRegistration {
  inspection: BatchInspection
  videos: Map<string, StoredVideo>
  sourceFolder: string
  outputDirectory: {
    outputDirectoryId: string
    batchId: string
    path: string
    name: string
  }
}
```

- [ ] **Step 4: Run the registration tests and confirm they pass.**

Run: `pnpm test src/main/jobs/__tests__/batch-folder-registration.test.ts`

Expected: PASS for both registration and invalid-path cases.

- [ ] **Step 5: Commit the tested helper.**

```powershell
git add -- src\main\jobs\batch-folder-registration.ts src\main\jobs\__tests__\batch-folder-registration.test.ts
git commit -m "feat: add batch folder registration helper"
```

### Task 2: Reuse registration from the folder picker and expose dropped-folder IPC

**Files:**

- Modify: `src/main/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/preload/index.d.ts`
- Test: `src/main/jobs/__tests__/batch-folder-registration.test.ts`

- [ ] **Step 1: Add a main-process function that stores a registration in the existing registries.**

Import `createBatchFolderRegistration` and the exported `StoredVideo` type. Replace the local `StoredVideo` interface with that import. Add a private helper in `src/main/index.ts` that stores each returned value in the matching existing map and returns the inspection:

```ts
async function registerBatchFolder(folderPath: unknown): Promise<BatchInspection> {
  const registration = await createBatchFolderRegistration(folderPath, probeVideo)
  const { inspection, outputDirectory } = registration
  batchVideos.set(inspection.batchId, registration.videos)
  batchInspections.set(inspection.batchId, inspection)
  batchSourceFolders.set(inspection.batchId, registration.sourceFolder)
  batchOutputDirectories.set(outputDirectory.outputDirectoryId, {
    batchId: outputDirectory.batchId,
    path: outputDirectory.path,
    name: outputDirectory.name
  })
  return inspection
}
```

- [ ] **Step 2: Refactor the existing folder-picker handler to use the shared registration function.**

Keep its authorization, media-tool check, dialog title, cancellation handling, and `openDirectory` property unchanged. Replace the duplicated inspection and four map updates with:

```ts
return registerBatchFolder(selection.filePaths[0])
```

- [ ] **Step 3: Add the dropped-folder IPC handler.**

Register `video:inspect-dropped-folder` beside `video:choose-folder`. Authorize the sender, check FFmpeg and FFprobe exactly as the picker does, and pass the untrusted IPC argument to `registerBatchFolder`; the helper validates its type, absolute path, and directory status.

```ts
ipcMain.handle('video:inspect-dropped-folder', async (event, folderPath: unknown) => {
  authorize(event)
  const tools = await checkMediaTools()
  if (!tools.ffmpeg || !tools.ffprobe) throw new Error(tools.message)
  return registerBatchFolder(folderPath)
})
```

- [ ] **Step 4: Add the typed preload bridge using Electron's existing dropped-file path API.**

In `src/preload/index.ts`, add:

```ts
inspectDroppedVideoFolder: (file: File): Promise<BatchInspection> => {
  const folderPath = webUtils.getPathForFile(file)
  if (!folderPath) throw new Error('Could not access the dropped folder path.')
  return ipcRenderer.invoke('video:inspect-dropped-folder', folderPath)
},
```

Add `inspectDroppedVideoFolder: (file: File) => Promise<BatchInspection>` to `Window.api` in `src/preload/index.d.ts`. Do not expose `webUtils`, Node APIs, or absolute paths to renderer code.

- [ ] **Step 5: Run main-process tests and typecheck.**

Run: `pnpm test src/main/jobs/__tests__/batch-folder-registration.test.ts src/main/jobs/__tests__/batch-video-manager.test.ts && pnpm typecheck`

Expected: both test files pass and all TypeScript projects pass.

- [ ] **Step 6: Commit the shared IPC and preload bridge.**

```powershell
git add -- src\main\index.ts src\preload\index.ts src\preload\index.d.ts
git commit -m "feat: expose dropped batch folders through IPC"
```

### Task 3: Add drop validation and the batch empty-state drop target

**Files:**

- Create: `src/renderer/src/lib/video-workflow-drop.ts`
- Create: `src/renderer/src/lib/video-workflow-drop.test.ts`
- Modify: `src/renderer/src/hooks/use-batch-video-workflow.ts`
- Modify: `src/renderer/src/components/translation/batch-video-panel.tsx`

- [ ] **Step 1: Write the failing one-item drop-validation test.**

```ts
import { describe, expect, it } from 'vitest'
import { getSingleDroppedFolder } from './video-workflow-drop'

describe('getSingleDroppedFolder', () => {
  it('returns the item only when exactly one item was dropped', () => {
    const folder = new File([], 'videos')

    expect(getSingleDroppedFolder([folder])).toBe(folder)
    expect(getSingleDroppedFolder([])).toBeUndefined()
    expect(getSingleDroppedFolder([folder, folder])).toBeUndefined()
  })
})
```

- [ ] **Step 2: Add a compiling stub and confirm the single-item test fails.**

After the test exists, add the exported function with this temporary implementation:

```ts
export function getSingleDroppedFolder(_files: File[]): File | undefined {
  return undefined
}
```

Run: `pnpm test src/renderer/src/lib/video-workflow-drop.test.ts`

Expected: FAIL because the one-file case returns `undefined`.

- [ ] **Step 3: Implement the one-item validator and verify it passes.**

Create `src/renderer/src/lib/video-workflow-drop.ts`:

```ts
export function getSingleDroppedFolder(files: File[]): File | undefined {
  return files.length === 1 ? files[0] : undefined
}
```

Run: `pnpm test src/renderer/src/lib/video-workflow-drop.test.ts`

Expected: PASS.

- [ ] **Step 4: Share batch-state initialization between the picker and drop.**

In `use-batch-video-workflow.ts`, extract the state updates currently performed after `chooseVideoFolder` receives a valid selection into `applyBatchInspection(selected: BatchInspection): void`. It must preserve the existing check for `defaultOutput` and reset the same batch events, selection, exclusions, readiness, result, queue-active, and overwrite state.

Add `inspectDroppedVideoFolder(files: File[]): Promise<void>` to the hook. It clears the current workflow error; calls `getSingleDroppedFolder(files)`; reports `Drop one folder at a time.` when the result is absent; otherwise calls `window.api.inspectDroppedVideoFolder(file)` and passes the result to `applyBatchInspection`. Route IPC failures through `getErrorMessage(error, 'Could not inspect this folder.')`, matching the folder-picker fallback.

Update `chooseVideoFolder` to pass its non-null result through the same `applyBatchInspection` helper.

- [ ] **Step 5: Add folder drag feedback and drop handling to the empty batch state.**

In `batch-video-panel.tsx`, add local `dropActive` state and an `onDrop` handler on the existing `Empty` element rendered only when `batch` is null. The handler must call `preventDefault`, clear drag feedback, and pass `Array.from(event.dataTransfer.files)` to `inspectDroppedVideoFolder`. The `onDragOver` handler must call `preventDefault` and activate the highlight; `onDragLeave` clears it.

Add the same dashed-border and `border-primary bg-accent` active styles already used by the single-video empty state. Add a `data-testid="batch-video-folder-drop-target"` and update the empty-state description to say users can drop one folder or choose one. Keep the existing chooser button and loaded-batch state unchanged; do not make a loaded batch a drop target.

- [ ] **Step 6: Run the drop, batch, and type tests.**

Run: `pnpm test src/renderer/src/lib/video-workflow-drop.test.ts src/main/jobs/__tests__/batch-folder-registration.test.ts src/main/jobs/__tests__/batch-video-manager.test.ts && pnpm typecheck`

Expected: all selected tests and TypeScript projects pass.

- [ ] **Step 7: Commit the renderer behavior.**

```powershell
git add -- src\renderer\src\lib\video-workflow-drop.ts src\renderer\src\lib\video-workflow-drop.test.ts src\renderer\src\hooks\use-batch-video-workflow.ts src\renderer\src\components\translation\batch-video-panel.tsx
git commit -m "feat: accept dropped source folders in batch setup"
```

### Task 4: Verify native folder drops and document the workflow

**Files:**

- Modify: `README.md`
- Verify: batch setup in the Electron app on Windows

- [ ] **Step 1: Update the batch workflow documentation.**

Replace the first batch-workflow step in `README.md` with the following Vietnamese copy, retaining the current root-only scan behavior:

```md
1. Chọn thư mục hoặc thả một thư mục vào vùng trống của batch. Ứng dụng chỉ quét các file video ở ngay thư mục đó, không đi vào thư mục con, rồi sắp xếp theo tên file và kiểm tra từng video bằng FFprobe. File không đọc được vẫn xuất hiện trong phần đánh giá cùng lý do.
```

- [ ] **Step 2: Start the app and verify a real Windows folder drop.**

Run: `pnpm dev`

Expected manual checks:

- With no batch loaded, dragging one real folder from Windows Explorer highlights the empty batch panel.
- Dropping the folder produces the same file list, batch setup, and default `result` output directory as choosing that folder.
- A folder with nested videos only produces the existing no-supported-videos state; nested videos are not scanned.
- An empty folder produces the existing empty-folder state.
- Dropping a regular file or multiple items shows an inline error and does not leave a partial batch registered.
- After a batch is loaded, the drop target is absent and **Choose another folder** remains available.
- The main process receives the original absolute directory path through `webUtils.getPathForFile`. If Windows does not provide it, stop and revise the path-acquisition approach; do not expose Node filesystem access to the renderer.

- [ ] **Step 3: Run the full automated checks.**

Run: `pnpm test && pnpm lint && pnpm build`

Expected: all tests pass, ESLint exits successfully, and production build completes.

- [ ] **Step 4: Commit the documentation and final verification state.**

```powershell
git add -- README.md
git commit -m "docs: describe batch folder drag and drop"
```
