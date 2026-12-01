# In-App Connections and Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `.env`-based service setup with encrypted in-app connection settings, per-service checks, FFmpeg/FFprobe status, and clearer top-level navigation.

**Architecture:** Keep settings persistence, service clients, connection checks, and external-link handling in Electron's main process. Expose only typed settings/check operations through preload; the renderer owns the editable draft, auto-saves it, and displays sanitized service-level status. Preserve existing app behavior by passing the active settings into translation, transcription, and knowledge services instead of having them read `process.env`.

**Tech Stack:** Electron safeStorage, Electron IPC/preload, React, TypeScript, pnpm, Vitest, existing FFmpeg/FFprobe helper.

---

## File map

- `src/shared/connection-types.ts`: shared editable settings, service names, and sanitized status types.
- `src/main/services/connection-settings-store.ts`: encrypted settings serialization under `app.getPath('userData')`.
- `src/main/services/config.ts`: settings defaults and normalization; no `.env` loading.
- `src/main/services/connections.ts`: validate and check PostgreSQL, Qdrant, and 9router using supplied settings.
- `src/main/services/translation.ts`, `src/main/services/transcription.ts`: consume settings passed from the main process rather than process environment variables.
- `src/main/index.ts`: load/save settings, apply them to runtime services, expose checks, and open the fixed FFmpeg download URL.
- `src/preload/index.ts`, `src/preload/index.d.ts`: narrowly scoped typed IPC methods.
- `src/main/media/tools.ts`: existing FFmpeg/FFprobe availability check; preserve its use by video workflows.
- `src/main/media/ffmpeg-download.ts`: fixed official download link behind an injectable opener.
- `src/renderer/src/components/connections-tab.tsx`: focused settings form, auto-save state, checks, and service badges.
- `src/renderer/src/App.tsx`: render the Connections component and simplify the top-level header.
- `src/renderer/src/assets/main.css`: connection rows, responsive layout, and tab styling.
- `src/main/services/__tests__/connection-settings-store.test.ts`, `src/main/services/__tests__/config.test.ts`, `src/main/services/__tests__/connections.test.ts`, `src/main/services/__tests__/translation.test.ts`, `src/main/services/__tests__/transcription.test.ts`, `src/main/media/__tests__/tools.test.ts`, `src/main/media/__tests__/ffmpeg-download.test.ts`: focused backend regression coverage.
- `README.md`: direct users to the Connections tab rather than `.env`.

Do not modify or stage the existing dirty `.env.example` or `.github/exe-publish.md` worktree changes. Do not read `.env`. Commit only the files for each task, without a co-author trailer.

## Task 1: Define shared settings and write the encrypted-store tests

**Files:**

- Modify: `src/shared/connection-types.ts`
- Create: `src/main/services/__tests__/connection-settings-store.test.ts`

- [ ] **Step 1: Define the shared settings shape**

Add this shared settings interface to `connection-types.ts`; keep secret values out of all status/result interfaces:

```ts
export interface ConnectionSettings {
  databaseUrl: string
  qdrantUrl: string
  qdrantApiKey: string
  qdrantCollection: string
  ninerouterBaseUrl: string
  ninerouterApiKey: string
  ninerouterModel: string
  ninerouterSttModel: string
  ninerouterEmbeddingModel: string
  ninerouterModelsPath: string
}

export const emptyConnectionSettings: ConnectionSettings = {
  databaseUrl: '',
  qdrantUrl: '',
  qdrantApiKey: '',
  qdrantCollection: '',
  ninerouterBaseUrl: '',
  ninerouterApiKey: '',
  ninerouterModel: '',
  ninerouterSttModel: '',
  ninerouterEmbeddingModel: '',
  ninerouterModelsPath: ''
}
```

- [ ] **Step 2: Write failing tests for encrypted persistence**

Use an injected fake adapter whose `encryptString` returns `Buffer.from(value).toString('base64')` and whose `decryptString` reverses that operation. Test these behaviors:

```ts
it('stores and restores settings through safeStorage', async () => {
  await store.save(settings)
  await expect(store.load()).resolves.toEqual(settings)
  const encrypted = await readFile(join(directory, 'connections.enc'))
  expect(encrypted.toString('utf8')).not.toContain(settings.ninerouterApiKey)
})

it('returns empty settings when no encrypted file exists', async () => {
  await expect(store.load()).resolves.toEqual(emptyConnectionSettings)
})

it('refuses to save when safeStorage is unavailable', async () => {
  await expect(unavailableStore.save(settings)).rejects.toThrow(/encryption/i)
})
```

Use a Vitest temporary directory; do not use or read the repository's `.env`.

- [ ] **Step 3: Run the focused test and confirm it fails for the missing store**

Run: `pnpm exec vitest run src/main/services/__tests__/connection-settings-store.test.ts`

Expected: FAIL because `ConnectionSettingsStore` does not yet exist.

## Task 2: Implement encrypted settings persistence and remove `.env` loading

**Files:**

- Create: `src/main/services/connection-settings-store.ts`
- Modify: `src/main/services/config.ts`
- Modify: `src/main/services/__tests__/config.test.ts`
- Modify: `package.json`, `pnpm-lock.yaml`

- [ ] **Step 1: Write failing tests for environment-independent settings normalization**

In `config.test.ts`, test a pure `normalizeConnectionSettings(emptyConnectionSettings)` function. Stub `DATABASE_URL` and `NINEROUTER_API_KEY` to non-empty values and assert they do not appear in the normalized result. Assert blank optional fields resolve to the existing collection and models-path defaults.

- [ ] **Step 2: Run the focused config test and confirm it fails**

Run: `pnpm exec vitest run src/main/services/__tests__/config.test.ts`

Expected: FAIL because `normalizeConnectionSettings` and `emptyConnectionSettings` do not yet exist.

- [ ] **Step 3: Implement the encrypted settings store**

Use this adapter boundary so the store can be unit-tested without importing Electron:

```ts
export interface SafeStoragePort {
  isEncryptionAvailable(): boolean
  encryptString(value: string): Buffer
  decryptString(value: Buffer): string
}
```

Store JSON encrypted as `connections.enc` under the supplied user-data directory. Use an atomic temporary-file write followed by rename. If encryption is unavailable or decryption fails, return an explicit error; never write a plaintext fallback.

- [ ] **Step 4: Replace environment loading with defaults/normalization**

Remove `dotenv` loading and `process.env` reads from `config.ts`. Provide the empty settings value for first launch and normalize only the supplied settings. Preserve the existing effective defaults for an empty Qdrant collection (`transcript_translator_knowledge_v1`) and models-check path (`/v1/models`).

- [ ] **Step 5: Run focused tests and check the package graph**

Run: `pnpm exec vitest run src/main/services/__tests__/connection-settings-store.test.ts src/main/services/__tests__/config.test.ts`

Expected: all selected tests pass. Confirm `rg "from 'dotenv'|process\\.env\\.(DATABASE_URL|QDRANT_|NINEROUTER_)" src` has no matches. Remove the direct `dotenv` dependency only after confirming no remaining source import, then run `pnpm install` to update the lockfile.

- [ ] **Step 6: Commit the settings store**

```powershell
git add -- src/shared/connection-types.ts src/main/services/connection-settings-store.ts src/main/services/config.ts src/main/services/__tests__/connection-settings-store.test.ts src/main/services/__tests__/config.test.ts package.json pnpm-lock.yaml
git commit -m "feat: add encrypted connection settings"
```

## Task 3: Pass settings to translation and transcription

**Files:**

- Modify: `src/main/services/translation.ts`
- Modify: `src/main/services/transcription.ts`
- Modify: `src/main/services/__tests__/translation.test.ts`
- Modify: `src/main/services/__tests__/transcription.test.ts`
- Modify: `src/main/jobs/video-job-manager.ts`
- Modify: `src/main/index.ts`

- [ ] **Step 1: Write failing service tests using explicit settings**

Update the translation and transcription tests to pass a `ConnectionSettings` fixture. For translation, assert the request URL ends with `/chat/completions`, its Authorization header uses the fixture key, and its body contains `ninerouterModel`. For transcription, assert the request uses `/audio/transcriptions`, the fixture key, and `ninerouterSttModel`. Remove `vi.stubEnv` setup from these tests.

- [ ] **Step 2: Run the focused tests and confirm the new calls fail**

Run: `pnpm exec vitest run src/main/services/__tests__/translation.test.ts src/main/services/__tests__/transcription.test.ts`

Expected: FAIL because the service functions still read `process.env` and do not accept settings.

- [ ] **Step 3: Add settings parameters and inject them from the main process**

Use explicit signatures:

```ts
type RetrieveKnowledge = (
  query: string,
  signal: AbortSignal
) => Promise<KnowledgeReference[]>

translateCues(
  settings: ConnectionSettings,
  cues: SubtitleCue[],
  targetLanguage: string,
  signal: AbortSignal,
  retrieveKnowledge?: RetrieveKnowledge
): Promise<SubtitleCue[]>

transcribeAudio(
  settings: ConnectionSettings,
  audioPath: string,
  sourceLanguage: string,
  signal: AbortSignal
): Promise<string>
```

Update the `VideoJobManager` dependency wrappers and the `main/index.ts` wiring so each operation receives the current settings. Keep existing cancellation, response validation, and sanitized errors unchanged.

- [ ] **Step 4: Run service and job-manager tests**

Run: `pnpm exec vitest run src/main/services/__tests__/translation.test.ts src/main/services/__tests__/transcription.test.ts src/main/jobs/__tests__/video-job-manager.test.ts`

Expected: all selected tests pass; source search finds no service-configuration reads of `process.env`.

- [ ] **Step 5: Commit the service configuration flow**

```powershell
git add -- src/main/services/translation.ts src/main/services/transcription.ts src/main/services/__tests__/translation.test.ts src/main/services/__tests__/transcription.test.ts src/main/jobs/video-job-manager.ts src/main/index.ts
git commit -m "refactor: pass connection settings to service calls"
```

## Task 4: Add settings and connection-check IPC

**Files:**

- Modify: `src/main/services/connections.ts`
- Create: `src/main/services/__tests__/connections.test.ts`
- Modify: `src/main/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/preload/index.d.ts`
- Modify: `src/shared/connection-types.ts`

- [ ] **Step 1: Write failing tests for checks using draft settings**

Make the `ConnectionManager` accept injected PostgreSQL, Qdrant, and fetch check dependencies, then cover each service's configured/missing/connected/error outcomes. Verify a check uses the settings passed for that request, not the last persisted settings, and that returned messages do not contain URLs, API keys, or raw provider errors.

- [ ] **Step 2: Run the connection tests and confirm the new behavior is absent**

Run: `pnpm exec vitest run src/main/services/__tests__/connections.test.ts`

Expected: FAIL because checks currently use only the startup `ServiceConfigResult`.

- [ ] **Step 3: Implement typed load/save/check IPC**

In the main process, load the encrypted store after `app.whenReady()` and expose these methods through typed IPC:

```ts
getConnectionSettings(): Promise<ConnectionSettings>
saveConnectionSettings(settings: ConnectionSettings): Promise<void>
checkConnection(service: ConnectionService, settings: ConnectionSettings): Promise<ConnectionStatus>
checkAllConnections(settings: ConnectionSettings): Promise<ConnectionStatus[]>
```

Validate invoking frames with the existing `authorize` helper. Add `checking` to the transient connection state used while a request is pending. A save updates the in-memory settings and runtime clients; close an old PostgreSQL pool before replacing it and invalidate cached `KnowledgeStore`/`KnowledgeIngestionManager` instances when their configuration changes. Draft checks must use temporary check clients and must not mutate saved settings or active clients. Always close a temporary PostgreSQL pool in `finally`. Return sanitized statuses only.

Add matching `window.api` methods and type declarations. Do not expose a generic IPC channel or a caller-provided external URL. The settings API must use explicit method names rather than forwarding arbitrary IPC channel strings.

- [ ] **Step 4: Run focused main-process tests and typecheck**

Run: `pnpm exec vitest run src/main/services/__tests__/connections.test.ts src/main/services/__tests__/connection-settings-store.test.ts src/main/services/__tests__/config.test.ts`

Then run: `pnpm typecheck`

Expected: selected tests and both TypeScript projects pass.

- [ ] **Step 5: Commit the connection settings IPC**

```powershell
git add -- src/main/services/connections.ts src/main/services/__tests__/connections.test.ts src/main/index.ts src/preload/index.ts src/preload/index.d.ts src/shared/connection-types.ts
git commit -m "feat: expose connection settings and checks"
```

## Task 5: Add FFmpeg/FFprobe status and the official download action

**Files:**

- Modify: `src/main/media/__tests__/tools.test.ts`
- Create: `src/main/media/ffmpeg-download.ts`
- Create: `src/main/media/__tests__/ffmpeg-download.test.ts`
- Modify: `src/main/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/preload/index.d.ts`

- [ ] **Step 1: Add media-tool coverage for independent missing states**

Extend `tools.test.ts` to cover both tools present, FFmpeg missing, and FFprobe missing. Assert `ffmpeg`, `ffprobe`, and `message` distinguish the two missing-tool cases. This verifies the existing helper can drive the requested single FFmpeg/FFprobe badge without changing process detection.

- [ ] **Step 2: Add a failing test for the fixed external URL**

In `ffmpeg-download.test.ts`, test that `openFfmpegDownloadPage(openExternal)` calls the injected function exactly once with `https://ffmpeg.org/download.html`. The helper takes no URL argument, so renderer input cannot change the destination.

- [ ] **Step 3: Run the download-page test and confirm it fails**

Run: `pnpm exec vitest run src/main/media/__tests__/ffmpeg-download.test.ts`

Expected: FAIL because `openFfmpegDownloadPage` does not yet exist.

- [ ] **Step 4: Implement the fixed-link helper and IPC**

Implement `openFfmpegDownloadPage(openExternal: (url: string) => Promise<void>): Promise<void>` with the constant URL `https://ffmpeg.org/download.html`. Expose a no-argument typed IPC method that calls it with `shell.openExternal`. Expose the existing `checkMediaTools()` result through a typed preload method. Preserve the existing `video:select` guard requiring both FFmpeg and FFprobe.

Add these methods to `Window.api` without exposing raw `ipcRenderer`:

```ts
checkMediaTools(): Promise<{ ffmpeg: boolean; ffprobe: boolean; message?: string }>
openFfmpegDownloadPage(): Promise<void>
```

- [ ] **Step 5: Run media-tool tests and typecheck**

Run: `pnpm exec vitest run src/main/media/__tests__/tools.test.ts`

Then run: `pnpm typecheck`

Expected: media-tool tests and TypeScript checks pass.

- [ ] **Step 6: Commit media-tool status**

```powershell
git add -- src/main/media/__tests__/tools.test.ts src/main/media/ffmpeg-download.ts src/main/media/__tests__/ffmpeg-download.test.ts src/main/index.ts src/preload/index.ts src/preload/index.d.ts
git commit -m "feat: check ffmpeg availability in settings"
```

## Task 6: Build the editable Connections tab

**Files:**

- Create: `src/renderer/src/components/connections-tab.tsx`
- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/assets/main.css`

- [ ] **Step 1: Create the settings form component**

Implement rows for all ten settings: PostgreSQL URL; Qdrant URL, API key, collection; 9router base URL, API key, translation model, STT model, embedding model, and models-check path. Use password inputs for API keys and PostgreSQL URLs, with reveal toggles. Put Check and a service-level badge on each service's primary URL row; put Check All at the top. Add the FFmpeg/FFprobe badge and show the official download button only when either tool is missing.

- [ ] **Step 2: Wire load, auto-save, draft checks, and status feedback**

Load settings through preload on mount. Keep inputs in renderer state; debounce updates by 500 ms and display saving/saved/error feedback. Individual checks and Check All send the current draft. Do not add a Save button. Display storage failures without claiming values were saved, and display only sanitized IPC check results.

- [ ] **Step 3: Replace the old Connections panel in App**

Remove the old startup-only connection status state and `checkConnections` handler from `App.tsx`. Render `ConnectionsTab` in the existing `connections` tab content and remove imports/constants used only by the previous cards.

- [ ] **Step 4: Verify renderer compilation and inspect the form**

Run: `pnpm typecheck`

Run: `pnpm dev`

Manually verify first-run blank fields, masked/reveal secrets, debounced save feedback, individual checks against edited values, Check All, unavailable storage errors, and the download link when either media tool is missing.

- [ ] **Step 5: Commit the Connections form**

```powershell
git add -- src/renderer/src/components/connections-tab.tsx src/renderer/src/App.tsx src/renderer/src/assets/main.css
git commit -m "feat: edit service connections in app"
```

## Task 7: Simplify and clarify top-level navigation

**Files:**

- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/assets/main.css`

- [ ] **Step 1: Remove the header brand and move tabs left**

Remove the Languages icon and `Transcript Translator` text. Keep Translate, Knowledge, and Connections as top-level tabs in a left-aligned header.

- [ ] **Step 2: Remove horizontal scrolling and strengthen active state**

Remove `overflow-x: auto` from `.top-tabs`; allow the three tabs to fit or wrap at narrow widths. Apply a high-contrast filled background and readable foreground to the active tab while preserving keyboard focus styles and Radix tab semantics.

- [ ] **Step 3: Verify responsive behavior**

Run: `pnpm dev`

Manually inspect at the default window size and a narrow window; verify there is no horizontal scrollbar, all tabs remain reachable, and the active tab is unmistakable.

- [ ] **Step 4: Commit the navigation change**

```powershell
git add -- src/renderer/src/App.tsx src/renderer/src/assets/main.css
git commit -m "style: improve top-level tab navigation"
```

## Task 8: Update setup documentation and run final checks

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Update setup instructions**

Replace instructions to configure service `.env` variables with steps to open Connections, enter settings, and wait for the Saved indicator. Explain that settings are encrypted in app data, `.env` values are not imported, and FFmpeg plus FFprobe must be installed and available on `PATH`.

- [ ] **Step 2: Run focused and full checks**

Run:

```powershell
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

Expected: all commands pass. This checkout previously had Vitest exit with Windows status `-1073741819` under local Node `v25.0.0`; if that environment crash recurs, report it explicitly and verify tests in the project's supported CI Node environment rather than treating it as a pass.

- [ ] **Step 3: Review the final diff**

Run `git diff --check` and inspect `git status --short`. Confirm the dirty `.env.example` and untracked `.github/exe-publish.md` were not staged or changed by this work.

- [ ] **Step 4: Commit documentation**

```powershell
git add -- README.md
git commit -m "docs: explain in-app connection setup"
```
