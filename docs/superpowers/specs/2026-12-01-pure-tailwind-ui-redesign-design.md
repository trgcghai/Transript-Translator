# Pure Tailwind UI Redesign

## Intent

Redesign the Transcript Translator renderer as a guided, light workspace using Tailwind utilities and the configured shadcn `radix-nova`/zinc theme. Keep the existing top-level Translate, Knowledge, and Connections tabs and preserve all current capabilities and workflow rules.

## Goals

- Make the next action clear, especially when starting a single-video or folder-batch translation.
- Make batch setup, readiness, processing progress, and outcomes easier to scan.
- Give Knowledge upload/indexing and existing sources a clear, responsive hierarchy.
- Group connection settings, checks, save feedback, and FFmpeg/FFprobe status by service.
- Use Tailwind utility classes and existing shadcn components for all application layout and styling.
- Remove application-specific CSS rules, custom color definitions, and legacy global styling.
- Preserve accessible tab semantics, keyboard focus, field labels, status announcements, and current consent requirements.

## Non-goals

- Changing translation, transcription, connection-check, persistence, consent, or IPC behavior.
- Removing or renaming the Translate, Knowledge, or Connections tabs.
- Adding a new color palette, custom Tailwind colors, custom utility classes, hand-written media queries, or inline styles.
- Adding dependencies or replacing the existing shadcn component system.
- Reintroducing `.env.example` or changing unrelated worktree files.

## Existing project context

- The renderer is React and TypeScript. `src/renderer/src/App.tsx` contains the tab shell, translation workflows, and Knowledge page; `connections-tab.tsx` contains settings behavior and controls.
- `components.json` configures shadcn `radix-nova`, base color `zinc`, CSS variables, and the renderer alias paths.
- `main.css` is the Tailwind/shadcn entry point. Its legacy app-specific layout rules have been commented out in the current worktree. `base.css` contains legacy global styles and is imported by `main.css`.
- The `.env.example` deletion and `.github/exe-publish.md` addition are unrelated user worktree changes. Preserve them and do not stage them.

## Shared application shell

- Keep the three top-level tabs in a compact, left-aligned header. Preserve the active-translation badge.
- Give the selected tab a clear shadcn-themed active treatment and retain keyboard focus visibility.
- Let page content scroll independently of the header.
- Use responsive Tailwind classes for page spacing and layout. Avoid horizontal overflow at narrow widths.
- Use semantic shadcn utilities such as background, foreground, border, primary, muted, and destructive roles rather than hard-coded colors.

## Translate workflow

Keep the existing nested Single video and Folder batch modes, presenting them as the first clear choice in the Translate tab. Retain the current workflow behavior and data-consent text.

### Single video

- In the empty state, make choosing a video the primary action and explain the supported subtitle/audio workflow.
- After selection, keep the selected file and detected-track context visible.
- Group source-track selection, source language when transcription is needed, target language, and output selection into an ordered setup area.
- Keep the applicable consent notice visible before the primary Translate or Transcribe and translate action.
- Preserve disabled prerequisites, cancellation while running, progress/error state, and the Reveal output action after completion.

### Folder batch

- In the empty state, make choosing a folder the primary action.
- After inspection, show a scannable list of videos with per-item source configuration and readiness/issue state.
- Keep output-folder selection, per-item track/language settings, and per-item consent available.
- Preserve the explicit readiness review, skipping of ineligible videos, overwrite confirmation, and the requirement that at least one item be ready before starting.
- During processing, present the completed/failed/cancelled/skipped/not-started summary and per-video progress. Preserve Stop processing behavior.

## Knowledge

- Use a responsive two-panel layout: upload and processing on one side, indexed sources on the other; stack the panels at narrow widths.
- Make drag-and-drop and file selection discoverable. Keep accepted formats and size/count limits close to the upload action.
- Keep the data-use disclosure and required consent adjacent to the upload workflow.
- Show indexing progress, cancellation, and errors without hiding the source list.
- Present indexed sources with readable names, chunk/fact counts, refresh, and delete actions.
- Preserve empty, loading, and error states.

## Connections

- Use one visually distinct shadcn card per service group: PostgreSQL, Qdrant, 9router, and FFmpeg/FFprobe.
- Keep each service's primary endpoint, Check action, and status together; group its secondary fields below.
- Keep Check All and encrypted-save feedback easy to locate.
- Preserve secret masking and reveal controls, automatic saving, explicit storage errors, sanitized check results, and draft-based checks.
- Keep the media-tool status and official download action visible in the FFmpeg/FFprobe group.

## Styling and stylesheet boundary

- Apply layout, spacing, responsive behavior, and component presentation through Tailwind utility classes in JSX.
- Prefer existing shadcn components and semantic variants. Do not add application-specific CSS selectors, raw color values, custom color tokens, custom utilities, inline styles, or hand-written media queries.
- Keep `main.css` as the stylesheet entry point required by Tailwind and shadcn. It may contain only framework imports and the generated/configured shadcn `radix-nova`/zinc theme setup required by the existing components; do not retain app-specific styling rules.
- Remove the import of legacy `base.css` and delete the file after confirming no other references remain.
- Preserve configured font imports only if they remain part of the selected shadcn theme and are used by the renderer.

## Accessibility and state behavior

- Preserve Radix tab semantics and keyboard navigation.
- Retain associated labels for inputs, visible focus indication, readable contrast through the configured theme, and appropriate disabled states.
- Keep status/error announcements using the existing live-region semantics.
- Do not remove or weaken the required data-consent prompts.
- Keep file names, service messages, and errors readable when they are long.

## Files and responsibilities

- `src/renderer/src/App.tsx`: top-level tabs, Translate page hierarchy, batch/single layouts, and Knowledge layout.
- `src/renderer/src/components/connections-tab.tsx`: Connections service cards, fields, checks, and save/media status presentation.
- `src/renderer/src/assets/main.css`: Tailwind/shadcn imports and configured theme setup only.
- `src/renderer/src/assets/base.css`: delete after removing its only import and confirming it has no other references.
- `components.json`: preserve the existing shadcn `radix-nova`/zinc configuration.

## Validation

- Run `pnpm typecheck`, `pnpm lint`, and `pnpm build`.
- Run the test suite with the supported project Node runtime; if the known local Windows/Vitest worker crash recurs under Node 25, report it and use the project's supported Node 24 CI environment for the standard test command.
- Run `pnpm dev` and inspect the three tabs at normal and narrow window widths.
- Manually exercise the single and batch setup states, consent, readiness, running/cancellation/completion states, Knowledge upload and source states, and Connections loading/saving/check/media states where service availability permits.
- Confirm `main.css` contains no application-specific selectors or custom palette, `base.css` is unused/removed, and unrelated worktree changes remain untouched.
