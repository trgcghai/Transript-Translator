# Full-Width Tabbed Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor Transcript Translator into a full-width desktop workspace with Translate, Knowledge, and Connections tabs while preserving all current workflows.

**Architecture:** Keep workflow state and IPC event subscriptions in `App.tsx` so navigation does not cancel work or discard selections. Recompose the existing workflow surfaces inside shadcn tabs and cards, using existing UI primitives and Lucide icons; update the renderer shell and Electron window bounds to use the desktop space.

**Tech Stack:** Electron, React 19, TypeScript, Tailwind CSS 4, shadcn/ui (Radix Nova), Lucide React.

**Spec:** `docs/superpowers/specs/2026-11-30-tabbed-full-width-ui-design.md`

## Global Constraints

- Electron + React + TypeScript; renderer must continue to use only the typed preload API for privileged operations.
- The project already has shadcn/ui components, Radix Nova configuration, Lucide icons, Tailwind CSS, and semantic theme tokens.
- Keep the existing dark visual character and semantic zinc/blue theme tokens. New UI should use token-based shadcn variants, not one-off hard-coded colors.
- Preserve current functionality, consent requirements, messages, and service behavior.
- Do not add a second component library or change translation, batch scheduling, indexing, connection, or IPC behavior.

## Review Focus

- Navigating away during a single translation: the job remains active and its status remains discoverable.
- Navigating away during a batch: sequential execution, stop behavior, and per-item progress remain intact.
- Switching Batch / Single after configuring inputs: each mode retains its selections and approvals.
- Empty, loading, and failed knowledge-source states: each remains understandable and actionable.
- Minimum-size desktop window and long source/video names: content stays readable without horizontal overflow or hidden actions.

---

## File Map

- `src/renderer/src/App.tsx` — own persistent workflow state and event listeners; compose the three top-level tabs, Batch / Single mode switch, activity status, and tab content.
- `src/renderer/src/assets/main.css` — replace narrow welcome-card layout with full-window shell, sticky header/tab region, scrollable content, and responsive card grids while retaining existing semantic theme tokens.
- `src/main/index.ts` — update the BrowserWindow default and minimum dimensions to 1200×860 and 900×680.
- Existing `src/renderer/src/components/ui/*.tsx` — reuse installed shadcn primitives (`tabs`, `card`, `button`, `badge`, `progress`, `field`, `checkbox`, `alert`, `empty`, `separator`, and `scroll-area`) as needed; add no component unless a required primitive is missing.

## Tasks

### Task 1: Build the full-width app shell and top-level navigation

**Files:**

- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/assets/main.css`
- Modify: `src/main/index.ts`
- Use: `src/renderer/src/components/ui/tabs.tsx`, `src/renderer/src/components/ui/button.tsx`, `src/renderer/src/components/ui/card.tsx`

**Interfaces:**

- Keep `App` as the owner of all current workflow state and IPC event subscriptions.
- Add top-level tab values `translate`, `knowledge`, and `connections`, defaulting to `translate`.

- [ ] Replace the single stacked page structure with a full-window shell and shadcn `Tabs` for the three named top-level sections.
- [ ] Keep the header and tab list visible while the active tab panel scrolls; use visible tab labels and keyboard-accessible triggers.
- [ ] Remove the 680px `.welcome` width cap and centered-page padding; use responsive content padding and semantic theme colors.
- [ ] Set BrowserWindow dimensions to 1200×860 with a 900×680 minimum.
- [ ] Run `pnpm typecheck`; expect both node and renderer TypeScript projects to pass.

### Task 2: Compose both translation workflows and expose active work

**Files:**

- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/assets/main.css`
- Use: `src/renderer/src/components/ui/tabs.tsx`, `card.tsx`, `button.tsx`, `badge.tsx`, `progress.tsx`, `field.tsx`, `checkbox.tsx`, `select.tsx`

**Interfaces:**

- Consume the existing batch and single-video state, handlers, and event listeners in `App` without changing their signatures or IPC calls.
- The Translate panel has nested shadcn `Tabs` with values `batch` and `single`, defaulting to `batch`.

- [ ] Place the folder batch workflow in the Batch mode, preserving folder/output selection, per-video options, overwrite approval, readiness review, sequential start/stop, and queue summary.
- [ ] Place the one-video workflow in the Single mode, preserving video/track selection, target language, output, data consent, start/cancel, and progress/errors.
- [ ] Convert hand-built controls and status treatments in these surfaces to installed shadcn components, retaining existing labels, consent language, disabled rules, and accessible error announcements.
- [ ] Show a visible activity badge/status on the Translate tab while a batch or single job is active; keep the App-level subscriptions mounted through navigation and inner-mode changes.
- [ ] Run `pnpm typecheck`; expect no renderer type errors.

### Task 3: Refactor Knowledge into upload and source-management cards

**Files:**

- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/assets/main.css`
- Use: existing shadcn `card.tsx`, `button.tsx`, `badge.tsx`, `progress.tsx`, `field.tsx`, `checkbox.tsx`, `alert.tsx`, `empty.tsx`, `separator.tsx`, and `scroll-area.tsx` as appropriate.

**Interfaces:**

- Consume existing knowledge source/job state, `fileInputRef`, handlers, and typed preload methods without changing ingestion or deletion behavior.

- [ ] Move file drop/select and its format/size guidance into an “Add references” card; preserve the disclosure text and required consent before upload.
- [ ] Retain indexing event details and cancellation, including loading, failure, and completion feedback.
- [ ] Present source count, refresh action, source names, chunk/fact counts, and delete action in a readable source-management card/list.
- [ ] Give empty/loading/error states explicit shadcn treatments and preserve delete/refresh disabled behavior while busy.
- [ ] Run `pnpm typecheck`; expect no renderer type errors.

### Task 4: Refactor Connections into service status cards

**Files:**

- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/assets/main.css`
- Use: existing shadcn `card.tsx`, `button.tsx`, `badge.tsx`, `alert.tsx`, and `spinner.tsx` as appropriate.

**Interfaces:**

- Consume existing `statuses`, `checking`, `checkConnections`, and service-name mapping without changing the connection API.

- [ ] Render PostgreSQL, Qdrant, and 9router as individual cards with Lucide icons, visible names, status badges, and readable status messages.
- [ ] Provide one “Check all connections” action with loading/disabled feedback and preserve the current sanitized messages.
- [ ] Lay out cards responsively without horizontal overflow at the configured minimum window width.
- [ ] Run `pnpm typecheck`; expect no renderer type errors.

### Task 5: Finish responsive styling and verify the UI

**Files:**

- Modify: `src/renderer/src/assets/main.css`
- Modify: `src/renderer/src/App.tsx` only for any remaining semantic or accessibility corrections.
- Verify: renderer in `pnpm dev`, project checks from `package.json`.

- [ ] Use Lucide React icons for the three navigation areas and relevant actions; keep text labels and accessible names.
- [ ] Check the app at 1200×860 and 900×680, including long video/source names, empty knowledge library, loading/error statuses, and narrow card layouts; fix any overflow or clipped actions.
- [ ] Switch top-level tabs during active single and batch processing and confirm jobs continue, the Translate status is visible, and returning shows current progress.
- [ ] Switch between Batch and Single after configuring each and confirm selections persist.
- [ ] Run `pnpm typecheck`, `pnpm lint`, and `pnpm build`; expect all commands to complete successfully.
- [ ] Commit the completed UI refactor without a co-author.
