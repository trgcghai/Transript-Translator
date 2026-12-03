# PostgreSQL Removal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove PostgreSQL connection configuration, UI, checks, clients, and packages while preserving Qdrant and 9router and migrating saved legacy settings.

**Architecture:** Keep the existing encrypted settings store and connection manager, but reduce their model to Qdrant and 9router. On load, validate only supported setting keys, strip legacy extra fields such as `databaseUrl`, and immediately persist the clean encrypted settings before returning them.

**Tech Stack:** Electron, TypeScript, React, Vitest, pnpm.

---

## File map

- `src/shared/connection-types.ts`: supported setting and service types.
- `src/main/services/connection-settings-store.ts`: legacy settings migration.
- `src/main/services/config.ts` and `connections.ts`: validation and provider checks.
- `src/main/index.ts`: connection IPC validation and manager lifecycle.
- `src/preload/index.ts` and `index.d.ts`: typed service API.
- `src/renderer/src/components/connections-tab.tsx`, `src/renderer/src/components/connections/service-connection-card.tsx`, and `src/renderer/src/hooks/use-connections.ts`: remaining service UI and state.
- `src/renderer/src/components/connections-tab.test.tsx`: verifies the rendered Connections screen contains Qdrant/9router and no PostgreSQL.
- Related files under `src/main/services/__tests__` and `src/renderer/src/components/connections`.
- `package.json`, `pnpm-lock.yaml`, `README.md`, and `AGENTS.md`: dependency and active documentation cleanup.

### Task 1: Test and implement legacy encrypted-settings migration

**Files:**

- Modify: `src/shared/connection-types.ts`
- Modify: `src/main/services/connection-settings-store.ts`
- Test: `src/main/services/__tests__/connection-settings-store.test.ts`

- [ ] **Step 1: Add a failing legacy migration test.** Write encrypted legacy JSON containing all current Qdrant/9router keys plus `databaseUrl`, load it, and assert the returned object has no `databaseUrl`. Decrypt the rewritten `connections.enc` and assert it contains no `databaseUrl` or PostgreSQL URL while preserving every supported setting.
- [ ] **Step 2: Run the store test and confirm the migration case fails.**

  Run: `pnpm test src/main/services/__tests__/connection-settings-store.test.ts`

  Expected: FAIL because the loader currently returns the legacy property and does not rewrite it.

- [ ] **Step 3: Remove `databaseUrl` from the settings type and fixtures.** Keep `connectionSettingNames` and `emptyConnectionSettings` limited to Qdrant and 9router; create the legacy test payload as encrypted JSON rather than as a `ConnectionSettings` value.
- [ ] **Step 4: Implement migration without weakening validation.** Require every current `connectionSettingNames` value to be a string, build a fresh object containing only those keys, and when the parsed record contains unsupported keys call `save(cleanSettings)` before returning it. Let decryption, validation, and migration-save errors reject explicitly.
- [ ] **Step 5: Run the store tests.**

  Run: `pnpm test src/main/services/__tests__/connection-settings-store.test.ts`

  Expected: all store tests pass, including the legacy URL removal and encrypted rewrite assertion.

- [ ] **Step 6: Commit the settings migration.**

  ```sh
  git add src/shared/connection-types.ts src/main/services/connection-settings-store.ts src/main/services/__tests__/connection-settings-store.test.ts
  git commit -m "fix: migrate legacy connection settings"
  ```

### Task 2: Remove PostgreSQL from configuration and main-process checks

**Files:**

- Modify: `src/main/services/config.ts`
- Modify: `src/main/services/connections.ts`
- Modify: `src/main/index.ts`
- Modify: `src/main/services/__tests__/config.test.ts`
- Modify: `src/main/services/__tests__/connections.test.ts`

- [ ] **Step 1: Replace PostgreSQL assertions in config tests.** Assert only the Qdrant and 9router missing/invalid states; remove `DATABASE_URL` stubbing and all expectations about database URL normalization.
- [ ] **Step 2: Replace PostgreSQL connection-manager tests.** Keep injected Qdrant and fetch fakes; assert `checkAll` checks only Qdrant and 9router and preserves sanitized failure behavior. Remove pool, query, and close assertions.
- [ ] **Step 3: Run those tests and confirm they fail against current code.**

  Run: `pnpm test src/main/services/__tests__/config.test.ts src/main/services/__tests__/connections.test.ts`

  Expected: FAIL because current settings and connection manager still include PostgreSQL.

- [ ] **Step 4: Remove PostgreSQL implementation.** Remove `databaseUrl` from `ServiceConfig`, `normalizeConnectionSettings`, and URL validation. In `connections.ts`, remove the `pg` import, pool interfaces/factory, pool construction/close lifecycle, and `postgres` service branch. Keep Qdrant client setup and 9router fetch checks unchanged. In `main/index.ts`, validate only the remaining service names and remove manager-close calls that existed only for PostgreSQL.
- [ ] **Step 5: Run config and connection tests.**

  Run: `pnpm test src/main/services/__tests__/config.test.ts src/main/services/__tests__/connections.test.ts`

  Expected: all tests pass, with exactly Qdrant and 9router statuses.

- [ ] **Step 6: Commit main-process removal.**

  ```sh
  git add src/main/services/config.ts src/main/services/connections.ts src/main/index.ts src/main/services/__tests__/config.test.ts src/main/services/__tests__/connections.test.ts
  git commit -m "refactor: remove PostgreSQL connection checks"
  ```

### Task 3: Remove PostgreSQL from preload and renderer settings

**Files:**

- Modify: `src/preload/index.ts`
- Modify: `src/preload/index.d.ts`
- Modify: `src/renderer/src/hooks/use-connections.ts`
- Modify: `src/renderer/src/components/connections-tab.tsx`
- Create: `src/renderer/src/components/connections-tab.test.tsx`
- Modify: `src/renderer/src/components/connections/service-connection-card.test.ts`

- [ ] **Step 1: Add a failing rendered-screen test.** Mock `useConnections` with valid Qdrant/9router statuses, render `ConnectionsTab` using `renderToStaticMarkup`, and assert the markup includes Qdrant and 9router but not PostgreSQL.
- [ ] **Step 2: Run the screen test and confirm it fails.**

  Run: `pnpm test src/renderer/src/components/connections-tab.test.tsx`

  Expected: FAIL because the current Connections screen still renders PostgreSQL.

- [ ] **Step 3: Remove PostgreSQL renderer entries.** Remove the PostgreSQL card from `connections-tab.tsx`; reduce `initialStatuses`, checking states, and error states in `use-connections.ts` to Qdrant and 9router. Keep the existing status reduction and autosave behavior.
- [ ] **Step 4: Update the card test and preload types.** Replace the obsolete PostgreSQL fixture in `service-connection-card.test.ts` with a Qdrant fixture. Ensure `ConnectionService` resolves only to Qdrant and 9router and `Window.api` uses the reduced types.
- [ ] **Step 5: Run focused renderer tests and typecheck.**

  Run: `pnpm test src/renderer/src/components/connections-tab.test.tsx src/renderer/src/components/connections/service-connection-card.test.ts && pnpm typecheck`

  Expected: component test passes and both TypeScript projects typecheck.

- [ ] **Step 6: Commit renderer removal.**

  ```sh
  git add src/preload/index.ts src/preload/index.d.ts src/renderer/src/hooks/use-connections.ts src/renderer/src/components/connections-tab.tsx src/renderer/src/components/connections/service-connection-card.test.ts
  git commit -m "refactor: remove PostgreSQL connection UI"
  ```

### Task 4: Remove package dependencies and update active documentation

**Files:**

- Modify: `package.json`
- Modify: `pnpm-lock.yaml`
- Modify: `README.md`
- Modify: `AGENTS.md`

- [ ] **Step 1: Remove direct PostgreSQL packages with pnpm.**

  Run: `pnpm remove pg && pnpm remove -D @types/pg`

  Expected: `package.json` no longer lists either package and `pnpm-lock.yaml` is regenerated.

- [ ] **Step 2: Remove active application references.** Update README connection setup to list only Qdrant and 9router, remove PostgreSQL descriptions, and describe encrypted-settings migration. Update AGENTS security guidance to keep Qdrant and 9router service calls in the main process. Replace its stale statement that no test framework is configured with the current `pnpm test` command. Do not edit the real `.env` file or dated historical specs/plans.
- [ ] **Step 3: Search production code and active docs for remaining references.**

  Run: `rg -n -i "postgres|database_url|from ['\"]pg['\"]|@types/pg" src --glob "!**/*.test.ts" README.md AGENTS.md package.json; pnpm list pg @types/pg --depth 0`

  Expected: no PostgreSQL references in production source, README, or AGENTS, and neither direct package is present in the dependency tree. Legacy migration tests and dated historical design/plan documents intentionally retain historical PostgreSQL strings.

- [ ] **Step 4: Run full verification.**

  Run: `pnpm test && pnpm typecheck && pnpm lint && pnpm build`

  Expected: all tests and checks pass.

- [ ] **Step 5: Commit package and documentation cleanup.**

  ```sh
  git add package.json pnpm-lock.yaml README.md AGENTS.md
  git commit -m "chore: remove PostgreSQL from the application"
  ```
