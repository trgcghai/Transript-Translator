# Service Connections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect the desktop app to PostgreSQL, Qdrant, and 9router using a mode-specific `.env`, with safe in-app connection status.

**Architecture:** Load configuration in Electron main, keep clients and secrets there, register narrow IPC calls, and expose typed status to React via preload. PostgreSQL uses `pg`, Qdrant uses the official JS client, and 9router uses built-in fetch.

**Tech Stack:** Electron, TypeScript, dotenv, pg, @qdrant/js-client-rest, Node fetch, React.

**Spec:** `docs/superpowers/specs/2026-11-29-service-connections-design.md`

## Global Constraints

- Load `.env` from repository root in development and beside the packaged app executable in production.
- Keep credentials and all service clients inside Electron's main process.
- Missing `.env` or individual values must not prevent the main window from opening.
- Status responses must not contain connection strings, API keys, or raw response headers.
- Do not create schemas, tables, Qdrant collections, embedding models, or product workflows.

## Review Focus

- Missing and malformed config leaves the app open and reports setup state without leaking secrets.
- Rejected or timed-out service checks yield sanitized, service-specific status.
- App shutdown closes PostgreSQL pool and does not leave open handles.
- Packaged mode resolves `.env` relative to executable location, not cwd.
- Qdrant check must be read-only and must not require a preexisting collection.

## File Structure

- Create `src/main/services/config.ts` for loading and validating environment settings.
- Create `src/main/services/connections.ts` for client lifecycle and per-service checks.
- Create `src/shared/connection-types.ts` for renderer-safe status types.
- Modify `src/main/index.ts` to initialize env, register IPC, and close resources.
- Modify `src/preload/index.ts` and add `src/preload/index.d.ts` for typed safe APIs.
- Modify `src/renderer/src/App.tsx` and `src/renderer/src/assets/main.css` for status display.
- Create `.env.example`; update `.gitignore` and `README.md` with config instructions.
- Update `package.json` and `pnpm-lock.yaml` with runtime service dependencies.

### Task 1: Environment Configuration

**Files:** Create `src/main/services/config.ts`, `.env.example`; modify `.gitignore`, `package.json`, `pnpm-lock.yaml`.

**Interfaces:** Export `loadServiceConfig(isPackaged: boolean, appPath: string, cwd: string): ServiceConfigResult`, with safe config values and missing-key list. Include `DATABASE_URL`, `QDRANT_URL`, optional `QDRANT_API_KEY`, `NINEROUTER_BASE_URL`, `NINEROUTER_API_KEY`, and `NINEROUTER_MODEL`.

- [x] Add `dotenv`, `pg`, `@qdrant/js-client-rest`; add `@types/pg` if needed.
- [x] Load `.env` explicitly from `dirname(appPath)` when packaged, otherwise cwd; return validation state rather than throwing when file/values are absent.
- [x] Ignore `.env` and keep `.env.example` placeholders only.
- [x] Confirm config loader distinguishes missing and malformed URLs without exposing values.

### Task 2: Main-Process Service Connections

**Files:** Create `src/main/services/connections.ts`; modify `src/main/index.ts`.

**Interfaces:** `ConnectionStatus = { service: 'postgres' | 'qdrant' | 'ninerouter'; state: 'connected' | 'not-configured' | 'error'; message: string }`. `ConnectionManager` exposes `checkAll(): Promise<ConnectionStatus[]>` and `close(): Promise<void>`.

- [x] PostgreSQL check executes `SELECT 1`; close its pool on app shutdown.
- [x] Qdrant check makes a read-only service/collection metadata request that does not assume any collection exists.
- [x] 9router check sends authenticated GET to `<NINEROUTER_BASE_URL>/models` with timeout; permit an optional `NINEROUTER_MODELS_PATH` override if base URL conventions vary.
- [x] Convert errors to short sanitized messages; never return raw exception text that may include credentials.
- [x] Keep the app window startup independent of remote service availability.

### Task 3: Secure IPC and Renderer Status

**Files:** Create `src/shared/connection-types.ts`, `src/preload/index.d.ts`; modify `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/src/App.tsx`, `src/renderer/src/assets/main.css`.

**Interfaces:** Preload exposes `window.api.checkConnections(): Promise<ConnectionStatus[]>`; no secret/config getter is exposed.

- [x] Register one `ipcMain.handle` for check connections and validate caller frame is the app renderer.
- [x] Expose only the named `checkConnections` method through contextBridge.
- [x] On app startup, show three service rows with not-checked state; on user action check all and render connected, missing config, or sanitized error.
- [x] Avoid showing hostnames, URLs, keys, or raw server response bodies.

### Task 4: Documentation and Verification

**Files:** Modify `README.md`.

- [x] Document env variable names and how to create `.env` from `.env.example` for development and packaged builds.
- [x] Document the 9router `/models` assumption and `NINEROUTER_MODELS_PATH` override.
- [x] Run `pnpm typecheck` and `pnpm lint`.
- [x] Review git diff to confirm `.env` and any secret values are not tracked.
