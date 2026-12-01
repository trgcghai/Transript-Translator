# Renderer Architecture Refactor Design

## Goal

Refactor the React renderer into focused view components, feature hooks, and
concern-based utility modules without changing observable behavior.

## Current structure

- `src/renderer/src/App.tsx` combines the app shell, workflow state, IPC calls,
  event subscriptions, and the Translate and Knowledge tab markup.
- `src/renderer/src/components/connections-tab.tsx` combines connection and
  media-tool state/effects with the Connections interface.
- `src/renderer/src/hooks` contains two hooks; `src/renderer/src/lib/utils.ts`
  only re-exports `cn`.
- The app uses Radix Tabs. Inactive `TabsContent` panels unmount unless explicitly
  configured otherwise.

## Scope and non-goals

This refactor covers first-party React renderer code under `src/renderer/src`.
It does not change `src/main`, `src/preload`, `src/shared`, or generated
components under `src/renderer/src/components/ui`.

The work does not redesign the UI, change workflows or IPC contracts, alter
validation or error messages, introduce a new UI test framework, or consolidate
unrelated logic into a generic utility module.

## Architecture

`App` becomes the renderer composition root: it owns tab navigation and calls
the feature hooks whose lifecycle currently spans the whole application. It
passes their state and actions to page and workflow components.

Feature views are split into focused components:

- Translation: `TranslateTab`, `SingleVideoPanel`, and `BatchVideoPanel`.
- Knowledge: `KnowledgeTab`.
- Connections: a hook-backed `ConnectionsTab` with focused connection and
  media-tool presentation components as useful.
- Translation form controls shared by single and batch workflows are extracted
  into renderer components rather than being duplicated or treated as utilities.

Feature logic lives in hooks:

- `useSingleVideoWorkflow` owns single-video state, actions, and video-job
  subscription behavior.
- `useBatchVideoWorkflow` owns batch state, actions, and batch-event behavior.
- `useKnowledgeLibrary` owns loading, upload, deletion, and knowledge-event
  behavior.
- `useConnections` owns settings, autosave, connection checks, and media-tool
  behavior.

The single-video, batch, and knowledge hooks remain called from `App`, outside
the tab panels. Their current subscriptions and loading behavior must continue
while their panels are hidden. `ConnectionsTab` remains inside its existing
`TabsContent` and calls `useConnections` there, preserving its current
load-on-mount timing.

Reusable pure renderer helpers belong in small modules under
`src/renderer/src/lib`, grouped by concern. Move or extract only helpers that
are genuinely reusable; keep feature-specific logic with its hook or feature.
The existing `src/shared` helpers remain there because they serve across
process boundaries. Do not turn `utils.ts` into a catch-all.

## Behavior and lifecycle invariants

- Preserve the current JSX structure, visible copy, control states, tab values,
  defaults, and user interactions while moving code.
- Preserve IPC method names, arguments, call ordering, validation, and error
  handling.
- Preserve event listener registration, cleanup, and continued processing while
  tabs are hidden.
- Preserve Knowledge's initial load and event handling at app mount.
- Preserve Connections settings load timing, its 500 ms autosave delay and
  serialization queue, connection-check status transitions, and media checks.
- Preserve all current error messages and user-facing status updates.

## Implementation sequence

1. Capture the current validation baseline and extract translation form
   components shared by the single and batch workflows.
2. Extract Connections logic into `useConnections` and split its presentation,
   keeping the hook within the Connections panel.
3. Extract Knowledge markup and state/effects into `KnowledgeTab` and
   `useKnowledgeLibrary`, keeping the hook called from `App`.
4. Extract single-video state/actions and markup into its hook and panel.
5. Extract batch state/actions and markup into its hook and panel.
6. Reduce `App` to the composition root and verify all mount/lifecycle
   invariants.

Each step should be a small, reviewable change. Avoid behavior-oriented cleanup
or opportunistic UI changes during extraction.

## Verification

Before editing, run the existing typecheck, lint, build, and Vitest suite to
record the baseline. The repository has no renderer component-test setup; use
the existing Vitest suite with `pnpm exec vitest run --pool=forks`.

After each extraction, run typecheck and lint plus the relevant existing tests.
Add focused tests only if a pure helper's behavior is moved or split and can be
tested without introducing UI-testing infrastructure. At the end, run the full
Vitest suite, `pnpm typecheck`, `pnpm lint`, and `pnpm build`, then smoke-test
the Electron app by switching among Translate, Knowledge, and Connections and
confirming active background jobs and statuses continue to update when their
tabs are hidden.

## Acceptance criteria

- The renderer's page, workflow, and Connections files have distinct
  presentation and logic responsibilities.
- Workflow state and side effects are implemented in feature hooks and invoked
  from lifecycle-preserving locations.
- Shared pure renderer utilities are organized by concern, and cross-process
  helpers stay in `src/shared`.
- Existing automated checks pass and no user-visible behavior changes.
