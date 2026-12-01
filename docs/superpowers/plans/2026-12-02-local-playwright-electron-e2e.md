# Local Playwright Electron E2E Testing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a local Playwright test that launches the built Electron app, translates a subtitle in a small real video using local FFmpeg and a loopback mock 9router service, and verifies the output.

**Architecture:** Keep Vitest for unit tests and add an isolated Playwright Test suite under `e2e\`. Launch the built app with a temporary user-data directory, intercept native file dialogs only from the Playwright main-process harness, use a temporary media fixture and local mock translation endpoint, and leave production UI/IPC unchanged.

**Tech Stack:** pnpm, TypeScript, Playwright Test, Playwright Electron API, Node HTTP server and child processes, FFmpeg, FFprobe, Electron.

---

## File map

- Modify `package.json` and `pnpm-lock.yaml` to add Playwright, E2E/typecheck scripts, and keep the lockfile in sync.
- Create `playwright.config.ts` for local sequential Electron tests.
- Create `tsconfig.e2e.json` to type-check E2E support and include the existing preload `Window.api` declaration.
- Add `test-results\` to `.gitignore`.
- Create `e2e\support\media-fixture.ts` to preflight FFmpeg/FFprobe and create a small subtitle-bearing MKV in a temporary directory.
- Create `e2e\support\mock-9router.ts` to serve deterministic OpenAI-compatible chat completions on loopback.
- Create `e2e\support\electron-app.ts` to launch the built app with isolated user data and intercept open/save dialogs.
- Create `e2e\video-translation.spec.ts` for an app-launch smoke check and the complete subtitle translation journey.
- Modify `README.md` in its existing Vietnamese development-command section to document the local E2E command and prerequisites.
- Do not modify `src\main`, `src\preload`, or `src\renderer` unless the E2E reveals an accessibility selector that cannot be used reliably; if so, make only the smallest accessibility improvement.

### Task 1: Install and configure Playwright

**Files:**

- Modify: `package.json`
- Modify: `pnpm-lock.yaml`
- Modify: `vitest.config.mts`
- Create: `playwright.config.ts`
- Create: `tsconfig.e2e.json`
- Modify: `.gitignore`
- Create: `e2e\video-translation.spec.ts`

- [ ] **Step 1: Add Playwright packages**

Run:

```powershell
pnpm add -D @playwright/test playwright
```

Expected: both packages are recorded in `devDependencies` and `pnpm-lock.yaml` is updated. Do not install browser binaries; this suite launches the project's installed Electron binary.

- [ ] **Step 2: Add a minimal Electron launch smoke test**

Create `e2e\video-translation.spec.ts`:

```ts
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { _electron as electron } from 'playwright'

test('opens the Translate screen in Electron', async () => {
  const userDataPath = await mkdtemp(join(tmpdir(), 'transcript-e2e-user-'))
  let app: Awaited<ReturnType<typeof electron.launch>> | undefined
  try {
    app = await electron.launch({
      args: [`--user-data-dir=${userDataPath}`, process.cwd()]
    })
    const window = await app.firstWindow()
    await expect(window.getByRole('heading', { name: 'Translate one video' })).toBeVisible()
  } finally {
    await app?.close()
    await rm(userDataPath, { recursive: true, force: true })
  }
})
```

- [ ] **Step 3: Configure a sequential local Playwright suite**

Create `playwright.config.ts`:

```ts
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  outputDir: './test-results'
})
```

- [ ] **Step 4: Add an E2E TypeScript project**

Create `tsconfig.e2e.json`:

```json
{
  "extends": "@electron-toolkit/tsconfig/tsconfig.node.json",
  "include": ["playwright.config.ts", "e2e/**/*.ts", "src/preload/index.d.ts"],
  "compilerOptions": {
    "composite": false,
    "noEmit": true,
    "types": ["node", "electron-vite/node"]
  }
}
```

The preload declaration is included so page evaluations can use the typed `window.api` bridge.

- [ ] **Step 5: Add scripts and ignore generated test output**

In `package.json`, add:

```json
{
  "scripts": {
    "typecheck": "pnpm run typecheck:node && pnpm run typecheck:web && pnpm run typecheck:e2e",
    "typecheck:e2e": "tsc --noEmit -p tsconfig.e2e.json",
    "test:e2e": "pnpm build && playwright test --config=playwright.config.ts"
  }
}
```

Preserve all other scripts. Add `test-results/` to `.gitignore`.

The default `pnpm test` command initially crashes on Windows with Vitest's configured `threads` pool (exit code `-1073741819`), while `pnpm exec vitest run --pool=forks` passes. Change `pool` to `'forks'` in `vitest.config.mts` and verify `pnpm test` itself passes; keep the existing `maxWorkers: 1`.

- [ ] **Step 6: Run the app-launch smoke test**

Run:

```powershell
pnpm build
pnpm exec playwright test --config=playwright.config.ts
```

Expected: the Electron window opens and the `Translate one video` heading is visible. The test closes Electron even if its assertion fails.

- [ ] **Step 7: Commit the runner foundation**

```powershell
git add -- package.json pnpm-lock.yaml playwright.config.ts tsconfig.e2e.json vitest.config.mts .gitignore e2e\video-translation.spec.ts
git commit -m "test: add Playwright Electron test runner"
```

### Task 2: Create and validate a temporary media fixture

**Files:**

- Create: `e2e\support\media-fixture.ts`
- Modify: `e2e\video-translation.spec.ts`

- [ ] **Step 1: Add a fixture test before its helper**

Merge these imports with the existing imports in `e2e\video-translation.spec.ts` and add this test before creating `media-fixture.ts`:

```ts
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import { createSubtitleVideoFixture } from './support/media-fixture'

const execFileAsync = promisify(execFile)

test('creates a video fixture with one subtitle stream', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'transcript-e2e-media-'))
  try {
    const fixture = await createSubtitleVideoFixture(directory)
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      's',
      '-show_entries',
      'stream=codec_type',
      '-of',
      'json',
      fixture.inputPath
    ])
    const result = JSON.parse(stdout) as { streams: Array<{ codec_type: string }> }
    expect(result.streams).toEqual([{ codec_type: 'subtitle' }])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
```

Run:

```powershell
pnpm exec playwright test --config=playwright.config.ts
```

Expected: the new test fails because `createSubtitleVideoFixture` has not been implemented.

- [ ] **Step 2: Implement the fixture helper**

In `e2e\support\media-fixture.ts`, implement:

```ts
import { execFile } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { join } from 'node:path'

const execFileAsync = promisify(execFile)

export interface SubtitleVideoFixture {
  inputPath: string
  outputPath: string
}

export async function assertMediaToolsAvailable(): Promise<void> {
  for (const tool of ['ffmpeg', 'ffprobe']) {
    try {
      await execFileAsync(tool, ['-version'])
    } catch (error) {
      throw new Error(`${tool} is required for Playwright E2E. Install it and add it to PATH.`, {
        cause: error
      })
    }
  }
}

export async function createSubtitleVideoFixture(directory: string): Promise<SubtitleVideoFixture> {
  await assertMediaToolsAvailable()
  await mkdir(directory, { recursive: true })
  const subtitlePath = join(directory, 'source.srt')
  const inputPath = join(directory, 'input.mkv')
  const outputPath = join(directory, 'output.mkv')
  await writeFile(subtitlePath, '1\n00:00:00,000 --> 00:00:01,500\nhello e2e\n', 'utf8')
  await execFileAsync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=64x64:d=2',
    '-i',
    subtitlePath,
    '-map',
    '0:v:0',
    '-map',
    '1:s:0',
    '-c:v',
    'mpeg4',
    '-c:s',
    'srt',
    '-shortest',
    inputPath
  ])
  return { inputPath, outputPath }
}
```

Pass the FFmpeg arguments as an array; do not build a shell command string.

- [ ] **Step 3: Verify the fixture test passes**

Run:

```powershell
pnpm exec playwright test --config=playwright.config.ts
```

Expected: the app smoke test and fixture test pass, and the fixture test confirms one subtitle stream.

- [ ] **Step 4: Commit the media fixture**

```powershell
git add -- e2e\support\media-fixture.ts e2e\video-translation.spec.ts
git commit -m "test: generate local subtitle video fixture"
```

### Task 3: Add a loopback translation mock and isolated Electron harness

**Files:**

- Create: `e2e\support\mock-9router.ts`
- Create: `e2e\support\electron-app.ts`
- Modify: `e2e\video-translation.spec.ts`

- [ ] **Step 1: Add a failing test for the mock-server contract**

Add this import and test to `e2e\video-translation.spec.ts` before creating `mock-9router.ts`; merge the import with the existing Playwright imports:

```ts
import { startMock9router } from './support/mock-9router'

test('serves deterministic translations from loopback', async () => {
  const mock = await startMock9router()
  try {
    expect(new URL(mock.baseUrl).hostname).toBe('127.0.0.1')
    const response = await fetch(`${mock.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: JSON.stringify([{ id: 1, text: 'hello e2e' }]) }]
      })
    })
    expect(response.ok).toBe(true)
    const body = (await response.json()) as {
      choices: Array<{ message: { content: string } }>
    }
    expect(JSON.parse(body.choices[0].message.content)).toEqual({
      translations: [{ id: 1, text: 'e2e translated hello e2e' }]
    })
  } finally {
    await mock.close()
  }
})
```

Run `pnpm exec playwright test --config=playwright.config.ts`; expected: it fails because the mock helper module is missing.

- [ ] **Step 2: Implement the deterministic chat-completion server**

In `e2e\support\mock-9router.ts`, implement the following server contract:

```ts
import { createServer } from 'node:http'

interface SubmittedCue {
  id: number
  text: string
}

interface ChatRequest {
  messages: Array<{ role: string; content: string }>
}

export interface Mock9router {
  baseUrl: string
  close(): Promise<void>
}

export async function startMock9router(): Promise<Mock9router> {
  const server = createServer((request, response) => {
    void (async () => {
      if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
        response.writeHead(404).end()
        return
      }

      const chunks: Buffer[] = []
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as ChatRequest
      const userContent = body.messages.find((message) => message.role === 'user')?.content
      if (!userContent) throw new Error('Mock 9router received no user message.')
      const cues = JSON.parse(userContent) as SubmittedCue[]
      const content = JSON.stringify({
        translations: cues.map(({ id, text }) => ({ id, text: `e2e translated ${text}` }))
      })
      response
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ choices: [{ message: { content } }] }))
    })().catch((error: unknown) => {
      console.error('Mock 9router request failed:', error)
      if (!response.headersSent) response.writeHead(500)
      response.end()
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
    throw new Error('Mock 9router did not bind to a TCP port.')
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  }
}
```

The mock listens only on loopback and port `0`, so the operating system chooses an ephemeral port. The response's `message.content` is JSON with one translation per submitted cue ID. Do not bind to `0.0.0.0` or use a real API key.

- [ ] **Step 3: Add an Electron app launcher with a temporary profile**

In `e2e\support\electron-app.ts`, implement:

```ts
import { _electron as electron } from 'playwright'
import type { ElectronApplication } from 'playwright'

export interface ElectronTestPaths {
  userDataPath: string
  inputPath: string
  outputPath: string
}

export async function launchTestApp(paths: ElectronTestPaths): Promise<ElectronApplication> {
  const app = await electron.launch({
    args: [`--user-data-dir=${paths.userDataPath}`, process.cwd()]
  })
  try {
    await app.evaluate(
      ({ dialog }, dialogPaths) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [dialogPaths.inputPath]
        })
        dialog.showSaveDialog = async () => ({
          canceled: false,
          filePath: dialogPaths.outputPath
        })
      },
      { inputPath: paths.inputPath, outputPath: paths.outputPath }
    )
    return app
  } catch (error) {
    await app.close()
    throw error
  }
}
```

`ElectronApplication.evaluate` runs in the Electron main process and receives the `electron` module as its first argument. Install the dialog overrides before the test clicks **Choose video** or **Choose output file**. Do not add a test-only IPC channel or production environment switch.

- [ ] **Step 4: Type-check the test helpers**

Run:

```powershell
pnpm typecheck:e2e
```

Expected: the helper signatures, Electron dialog overrides, mock HTTP request handling, and Playwright imports type-check without casts to `any`.

- [ ] **Step 5: Commit the local test harness**

```powershell
git add -- e2e\support\mock-9router.ts e2e\support\electron-app.ts e2e\video-translation.spec.ts
git commit -m "test: add local Electron E2E harness"
```

### Task 4: Exercise the complete subtitle translation workflow

**Files:**

- Modify: `e2e\video-translation.spec.ts`

- [ ] **Step 1: Add the end-to-end scenario before completing its implementation**

Add a test named `translates an embedded subtitle and writes it to a new video`. Create one temporary root and hold optional app/server handles so `finally` can close only resources that started successfully. In the test, create the fixture, start the mock server, launch Electron with isolated user data, and get the first window.

Use the following test flow, merging imports with the ones already present in `e2e\video-translation.spec.ts`:

```ts
test('translates an embedded subtitle and writes it to a new video', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-run-'))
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
    const window = await app.firstWindow()
    await expect(window.getByRole('heading', { name: 'Translate one video' })).toBeVisible()
    await window.getByRole('tab', { name: 'Connections' }).click()
    const routerCard = window.locator('[aria-labelledby="ninerouter-heading"]')
    await routerCard.getByLabel('Base URL').fill(mock.baseUrl)
    await routerCard.getByLabel('API key').fill('local-e2e-only')
    await routerCard.getByLabel('Translation model').fill('e2e-model')
    await expect
      .poll(() => window.evaluate(() => window.api.getConnectionSettings()))
      .toMatchObject({
        ninerouterBaseUrl: mock.baseUrl,
        ninerouterApiKey: 'local-e2e-only',
        ninerouterModel: 'e2e-model'
      })

    await window.getByRole('tab', { name: 'Translate' }).click()
    await window.getByRole('button', { name: 'Choose video' }).click()
    await expect(window.getByLabel('Subtitle track')).toBeVisible()
    await window.getByLabel('Target language').fill('French')
    await window.getByRole('button', { name: 'Choose output file' }).click()
    await window.getByRole('checkbox', { name: /Send subtitle text/ }).check()
    await window.getByRole('button', { name: 'Translate video' }).click()
    await expect(window.getByRole('status')).toContainText('Completed: output.mkv', {
      timeout: 60_000
    })

    const { stdout: probeOutput } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type:stream_tags=title',
      '-of',
      'json',
      fixture.outputPath
    ])
    const probe = JSON.parse(probeOutput) as {
      streams: Array<{ codec_type: string; tags?: { title?: string } }>
    }
    const subtitleStreams = probe.streams.filter((stream) => stream.codec_type === 'subtitle')
    expect(subtitleStreams).toHaveLength(2)
    expect(subtitleStreams.map((stream) => stream.tags?.title)).toContain(
      'Translated subtitles (French)'
    )

    const translatedSrtPath = join(root, 'translated.srt')
    await execFileAsync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      fixture.outputPath,
      '-map',
      '0:s:1',
      '-c:s',
      'srt',
      translatedSrtPath
    ])
    expect(await readFile(translatedSrtPath, 'utf8')).toContain('e2e translated hello e2e')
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

Add these imports at the top of the test file when implementing this scenario:

```ts
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { ElectronApplication } from 'playwright'
import { startMock9router } from './support/mock-9router'
import type { Mock9router } from './support/mock-9router'
import { createSubtitleVideoFixture } from './support/media-fixture'
import { launchTestApp } from './support/electron-app'

const execFileAsync = promisify(execFile)
```

- [ ] **Step 2: Configure the app through its Connections UI**

Use the accessible tabs and labels already present. The API key label is duplicated by the Qdrant card, so scope all fields to the 9router card:

```ts
await window.getByRole('tab', { name: 'Connections' }).click()
const routerCard = window.locator('[aria-labelledby="ninerouter-heading"]')
await routerCard.getByLabel('Base URL').fill(mock.baseUrl)
await routerCard.getByLabel('API key').fill('local-e2e-only')
await routerCard.getByLabel('Translation model').fill('e2e-model')
```

Wait for the 500 ms autosave by polling `window.api.getConnectionSettings()` through `window.evaluate`; assert the mock base URL, fake key, and model are persisted before proceeding. Do not click **Check all**, because PostgreSQL and Qdrant are intentionally unconfigured.

- [ ] **Step 3: Complete translation through the UI**

Switch to the `Translate` tab. The fixture contains one text subtitle, so the app should select it automatically. Set target language to `French`, select the output using the dialog harness, check the existing subtitle-text consent, and click **Translate video**. Wait for the accessible `role="status"` panel to contain `Completed: output.mkv`; use Playwright's condition-based assertions, not fixed sleeps.

- [ ] **Step 4: Verify the actual output media**

Use `ffprobe` to inspect `output.mkv` and assert it contains both the retained source subtitle and a stream titled `Translated subtitles (French)`. Use `ffmpeg` with `-map 0:s:1 -c:s srt` to extract the translated subtitle stream to the temporary directory and assert its text contains `e2e translated hello e2e`.

- [ ] **Step 5: Guarantee teardown and run the scenario**

In `finally`, close Electron if it launched, close the mock server if it started, and recursively remove only the unique temporary test directory. Run:

```powershell
pnpm test:e2e
```

Expected: the build completes, all E2E tests pass, the new output is verified, and no files remain in the repository outside ignored Playwright output.

- [ ] **Step 6: Commit the end-to-end scenario**

```powershell
git add -- e2e\video-translation.spec.ts
git commit -m "test: cover local video translation with Playwright"
```

### Task 5: Document and verify the local workflow

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Document the local command in Vietnamese**

Add `pnpm test:e2e` to the existing development-command block and add this sentence:

```text
Lệnh này build ứng dụng rồi chạy E2E Playwright cục bộ; cần FFmpeg và FFprobe trên PATH, không cần thông tin đăng nhập dịch vụ thật.
```

- [ ] **Step 2: Run the complete validation set**

Run:

```powershell
pnpm test:e2e
pnpm test
pnpm typecheck
pnpm lint
pnpm build
git diff --check
```

Expected: the E2E workflow passes with local media tools; all existing Vitest tests pass; TypeScript, ESLint, and production build complete successfully; `git diff --check` reports no whitespace errors.

- [ ] **Step 3: Review scope and commit documentation**

Confirm that the diff adds only the Playwright harness, E2E documentation, and test-generated output ignore rule. Confirm no live credentials, video binaries, or user profile files are staged.

```powershell
git add -- README.md
git commit -m "docs: document local Playwright E2E testing"
```

## Plan self-review

- Every approved design goal maps to a task: real Electron launch (Tasks 1 and 3), local FFmpeg fixture (Task 2), local fake 9router service (Task 3), isolated settings and native dialogs (Task 3), full translation/output verification (Task 4), local-only command and documentation (Tasks 1 and 5), and preservation of Vitest (Task 5).
- The plan has no placeholder steps; file paths, commands, dialog behavior, API response shape, UI labels, and expected results are specified.
- The mock server, fixture helper, Electron launcher, and E2E test use consistent names and return types across tasks.
