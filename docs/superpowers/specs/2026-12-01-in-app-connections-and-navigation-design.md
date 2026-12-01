# In-App Connections and Navigation Design

## Intent

Let users configure and verify the application's service connections in the Connections tab instead of relying on `.env` values. Improve the top-level navigation and expose FFmpeg/FFprobe availability in the same settings area.

This design supersedes conflicting environment-only and no-settings-UI decisions in `2026-11-29-service-connections-design.md`.

## Goals

- Replace `.env` as the source of service configuration with editable in-app settings.
- Cover every current setting: PostgreSQL URL; Qdrant URL, API key, and collection; 9router base URL, API key, translation model, STT model, embedding model, and models-check path.
- Start without importing `.env` values. Existing `.env` files are ignored by the application.
- Persist settings on the user's machine, encrypting the serialized configuration with Electron `safeStorage`.
- Auto-save edits after a short debounce; show saving, saved, or save-error feedback. No explicit Save button.
- Mask saved secret values in inputs by default and provide an explicit reveal control.
- Provide individual checks for PostgreSQL, Qdrant, and 9router, plus Check All. Checks use the values currently shown in the form, including unsaved edits.
- Report FFmpeg/FFprobe as available only when both commands are installed. When either is missing, provide a button that opens the official FFmpeg download page.
- Keep secrets and service clients in Electron's main process and preserve a narrowly scoped, typed preload API.
- Remove the app brand title/icon from the top header, left-align the Translate/Knowledge/Connections tabs, eliminate their horizontal scrollbar, and make the active tab clearly distinguishable.

## Non-goals

- Importing or migrating values from `.env`.
- Managing service accounts or installing FFmpeg automatically.
- Showing a separate status badge for each individual configuration field.
- Creating or modifying database schemas, Qdrant collections, or remote service resources during checks.

## Configuration fields and layout

Render settings as rows grouped by service. Each row contains a label and an input. The primary endpoint row for PostgreSQL, Qdrant, and 9router also contains that service's Check button and status badge; secondary API-key, model, collection, and models-path rows remain independently editable. The page has a Check All button and no explicit Save button.

No values are populated from `.env`; required URLs and model identifiers start empty, and the Qdrant API key remains optional. Optional values retain the application's current behavior when left empty: the Qdrant collection defaults to `transcript_translator_knowledge_v1`, and the 9router models-check path defaults to `/v1/models`. Any displayed defaults are placeholders, not values loaded from `.env`.

The FFmpeg/FFprobe row has its own service-level badge. The status check reuses the existing media-tool detection behavior. If either executable is missing, show the missing tool name and an action that opens `https://ffmpeg.org/download.html` through a fixed, narrowly scoped main-process IPC method.

## Persistence and process boundaries

- A main-process settings store reads and writes a single serialized configuration under Electron's per-user application data directory.
- Encrypt the serialized settings with `safeStorage`; do not store secrets in plaintext or silently fall back to plaintext if encryption is unavailable. Surface storage errors in the UI.
- On startup, load only the app's encrypted settings store. Do not load `.env` or import environment variables for service configuration.
- Send the settings to the renderer over a narrowly scoped, typed preload API so saved values can appear masked and be edited. Returning decrypted settings is limited to this settings API; the renderer holds them only in memory, and API keys and connection strings remain masked unless the user reveals them.
- Auto-save after a 500 ms input debounce and report persistence state. Connection checks use the current form draft and do not require a separate save action.
- Apply saved configuration changes to active main-process clients. Close old PostgreSQL pools before replacing them and ensure translation, transcription, Qdrant knowledge operations, and connection checks all consume the same current configuration rather than reading `process.env` independently.
- Connection results exposed to the renderer contain service-level state and sanitized messages only, never raw network errors, credentials, or response headers.

## Connection and media-check behavior

- PostgreSQL checks with a lightweight `SELECT 1`.
- Qdrant checks by requesting collection metadata without creating or changing collections.
- 9router checks its configured models endpoint with the configured API key and models path, without sending user content.
- Individual checks update only the related service badge; Check All runs all three checks and the FFmpeg/FFprobe availability check.
- Badges represent service readiness, not individual setting validity. They distinguish not configured, not checked, checking, connected, and error/missing states.
- The FFmpeg download action uses a constant official URL; the renderer cannot supply an arbitrary external URL.

## Navigation and visual behavior

- Remove the `Transcript Translator` brand text and Languages icon from the header.
- Keep Translate, Knowledge, and Connections as the top-level tabs, aligned to the left.
- Remove horizontal scrolling from the tab list. The tabs must fit or wrap at narrow widths without displaying a scrollbar.
- Give the selected tab a high-contrast filled background and clear foreground/text treatment, while preserving visible keyboard focus and the existing tab semantics.
- Keep the connection settings usable at the current minimum window size and on narrower layouts.

## Documentation and existing worktree changes

Update the README's setup instructions to direct users to the Connections tab. The app must ignore `.env` regardless of whether a file exists. At design time, `.env.example` has unrelated uncommitted user edits; preserve that file and those edits rather than overwriting them as part of implementation. Do not read the user's `.env` file.

## Validation

- Add focused tests for encrypted settings persistence and handling when encryption is unavailable.
- Test that settings are loaded without `.env`, saved values are applied to connection/service consumers, and environment-variable reads are removed from service configuration paths.
- Test individual and all-service checks, including FFmpeg present, FFmpeg missing, and FFprobe missing states.
- Validate the Connections form's field rows, autosave feedback, masked secrets, service-level badges, and per-service checks.
- Verify the navigation has no horizontal scrollbar and that the selected tab has a clear accessible highlight.
- Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm build`.
