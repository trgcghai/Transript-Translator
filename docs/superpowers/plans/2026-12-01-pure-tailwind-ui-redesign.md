# Pure Tailwind UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the renderer as a guided light workspace using Tailwind utilities and the configured shadcn radix-nova/zinc theme, with no application-specific CSS.

**Architecture:** Keep the existing Translate, Knowledge, and Connections tabs and preserve all current workflow and process behavior. Express page layout in React with Tailwind utilities and existing shadcn components; keep `main.css` only for Tailwind/shadcn setup and remove legacy global CSS.

**Tech Stack:** React, TypeScript, Tailwind CSS v4, shadcn radix-nova, Radix Tabs, pnpm, Vitest.

---

## File map

- `src/renderer/src/App.tsx`: top-level tab shell, single-video and folder-batch workflow layouts, Knowledge layout.
- `src/renderer/src/components/connections-tab.tsx`: service cards, form layout, checks, save feedback, and FFmpeg/FFprobe status.
- `src/renderer/src/components/ui/button.tsx`: Tailwind v4 pointer and color-transition behavior shared by buttons.
- `src/renderer/src/components/ui/tabs.tsx`: Tailwind v4 pointer and color-transition behavior shared by tab triggers.
- `src/renderer/src/assets/main.css`: Tailwind/shadcn framework entry point and configured radix-nova/zinc theme setup only.
- `src/renderer/src/assets/base.css`: delete after removing its only import and confirming it has no other references.
- `components.json`: preserve the configured `radix-nova` style and `zinc` base color.

The renderer currently has no component-test framework. This is a presentation-only redesign, so preserve runtime behavior and validate with TypeScript, lint/build checks, and manual interaction review rather than adding a new test dependency.

The existing commit `9ed217a` contains the `.env.example` deletion, `.github/exe-publish.md`, prior Connections implementation plan, and the user's current `main.css` edit. Preserve those committed changes and do not use a worktree.

## Task 1: Replace the custom shell styling with Tailwind utilities

**Files:**

- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/components/ui/button.tsx`
- Modify: `src/renderer/src/components/ui/tabs.tsx`

- [x] **Step 1: Convert the application shell and content scrollers**

Replace `app-shell`, `app-header`, and `app-content` with Tailwind utilities. Apply these exact values directly to the existing elements' `className` props; do not introduce module-level class constants:

- Application shell: `className="isolate flex h-dvh min-w-0 flex-col overflow-hidden bg-background antialiased"`
- Header: `className="shrink-0 border-b bg-background px-4 py-3 sm:px-6"`
- Each `TabsContent`: `className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8"`

Apply the same scroll and spacing utilities to Knowledge and Connections content. Do not add a new CSS selector or inline style.

- [x] **Step 2: Give the top-level tabs a clear active state**

Keep the existing three tab values and Translate activity badge. Use the default shadcn segmented `TabsList` variant, a muted list surface, and a background-colored selected trigger; do not use a primary-color fill for navigation:

```tsx
<TabsList className="h-10 w-fit max-w-full gap-1 p-1">
  <TabsTrigger
    value="translate"
    className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
  >
    Translate
    {translateActive && <Badge variant="secondary">Active</Badge>}
  </TabsTrigger>
  <TabsTrigger
    value="knowledge"
    className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
  >
    Knowledge
  </TabsTrigger>
  <TabsTrigger
    value="connections"
    className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
  >
    Connections
  </TabsTrigger>
</TabsList>
```

Retain the `Tabs`/`TabsList`/`TabsTrigger` composition so Radix keyboard behavior remains intact.

- [x] **Step 3: Keep Tailwind v4 controls pointer-ready without custom CSS**

Add `cursor-pointer` to the shared button and tab-trigger class strings in `button.tsx` and `tabs.tsx`. Replace `transition-all` with `transition-colors` in those same class strings; retain all existing focus, disabled, pressed, and Radix state classes.

- [x] **Step 4: Run renderer type and lint checks**

Run: `pnpm typecheck`

Run: `pnpm lint`

Expected: both commands pass; existing page behavior is unchanged.

- [x] **Step 5: Commit the shell update**

```powershell
git add -- src/renderer/src/App.tsx src/renderer/src/components/ui/button.tsx src/renderer/src/components/ui/tabs.tsx
git commit -m "style: rebuild app shell with Tailwind"
```

## Task 2: Make the Translate tab action-first

**Files:**

- Modify: `src/renderer/src/App.tsx`

- [x] **Step 1: Present Single video and Folder batch as clear mode choices**

Keep the existing nested `Tabs` and values (`single`, `batch`). Change the tab list to a responsive two-column choice row and give each trigger a title and short description; do not introduce new workflow state:

```tsx
<TabsList className="grid h-auto w-full max-w-2xl grid-cols-2 gap-3 bg-transparent p-0">
  <TabsTrigger
    value="single"
    className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal rounded-lg border p-4 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
  >
    <span className="font-medium">Single video</span>
    <span className="text-muted-foreground">Translate one video with guided setup.</span>
  </TabsTrigger>
  <TabsTrigger
    value="batch"
    className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal rounded-lg border p-4 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
  >
    <span className="font-medium">Folder batch</span>
    <span className="text-muted-foreground">Review and process videos in a folder.</span>
  </TabsTrigger>
</TabsList>
```

Preserve `defaultValue="batch"` so the redesign does not change which workflow opens by default.

- [x] **Step 2: Rebuild the single-video page as an ordered setup**

Replace `tab-page`, `tab-heading`, `mode-tabs`, `mode-content`, `workflow-section`, `workflow-title`, `video-form`, and `video-fields` with Tailwind utilities. Use a centered, width-constrained column, section cards, and a responsive field grid. Keep the existing single-video states and callbacks intact:

- Single-video page container: `className="mx-auto grid w-full max-w-5xl min-w-0 gap-6"`
- Page heading row: `className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"`
- Each workflow section card: `className="min-w-0"`
- Responsive field group: `className="grid min-w-0 gap-4 md:grid-cols-2"`

Apply these class strings to the existing elements' `className` props; do not introduce module-level constants. Retain the current children and conditional branches. Keep required consent visible before enabling Translate/Transcribe. Preserve cancellation, progress, errors, and Reveal output.
Use one filled primary button for the next action in each state; keep choose-another, cancel, and secondary actions visually quieter.

- [ ] **Step 3: Check the single-video states**

Run: `pnpm typecheck`

Run: `pnpm lint`

Run: `pnpm dev`

Manually verify the no-video state, subtitle path, audio/transcription path, disabled prerequisites, consent text, running/cancel state, failure state, and completed output action.

- [x] **Step 4: Commit the single-video update**

```powershell
git add -- src/renderer/src/App.tsx
git commit -m "style: guide single video setup"
```

## Task 3: Make folder batches and Knowledge content scannable

**Files:**

- Modify: `src/renderer/src/App.tsx`

- [x] **Step 1: Convert batch setup into a compact, utility-first list**

Replace `batch-setup`, `batch-entry-card`, `batch-video-content`, `workflow-actions`, `batch-status-card`, and `readiness-content` with Tailwind classes. Use compact divided rows rather than a stack of cards. Use `min-w-0` and `break-words` so long file names and errors do not force horizontal overflow. Keep per-video track, language, output, consent, readiness, overwrite approval, and progress callbacks unchanged.

Apply these class strings inline to the current list, rows, fields, and file names; do not introduce module-level constants:

- Batch list: `className="divide-y overflow-hidden rounded-lg border"`
- Each video row: `className="grid min-w-0 gap-4 p-4 xl:grid-cols-3"`
- Row fields: `className="grid min-w-0 gap-4 md:grid-cols-2 xl:col-span-2"`
- File heading: `className="break-words font-medium"`

Use a semantic heading for each file and place its existing `FieldGroup` across the two remaining columns at wide widths. Retain the entry mapping, fields, inspection issues, and status children.

- [x] **Step 2: Restyle readiness and queue outcomes without changing their rules**

Use semantic badges and progress components in a responsive card/list. Preserve the existing counts, skip reasons, overwrite consent, at-least-one-ready requirement, per-video progress, and Stop processing action. Keep status text readable and retain `aria-live`/`role="status"` behavior.

- [x] **Step 3: Convert the Knowledge layout to a responsive two-panel page**

Replace `knowledge-layout`, `knowledge-upload-content`, `reference-dropzone`, `knowledge-job-status`, `knowledge-job-events`, `knowledge-source-header`, `knowledge-source-actions`, `knowledge-sources`, `knowledge-loading`, and `knowledge-empty` with Tailwind utilities. Use the existing `Card`, `Alert`, `FieldGroup`, `ItemGroup`, `Empty`, and `Button` components:

- Knowledge page columns: `className="grid min-w-0 gap-6 lg:grid-cols-2"`
- Each knowledge card: `className="min-w-0"`

Apply these values inline to the existing layout and cards; do not introduce module-level constants. Keep the existing upload, disclosure, consent, job status, source count, refresh, and source list as the children of their respective cards.

Use `cn` from the existing `cn` package for the dropzone's active drag state, for example `cn('rounded-lg border border-dashed p-6', dropActive && 'border-primary bg-accent')`. Keep file limits, consent, progress/cancel/error, refresh, delete, and empty/loading states.

- [ ] **Step 4: Run renderer checks and inspect the two pages**

Run: `pnpm typecheck`

Run: `pnpm lint`

Run: `pnpm dev`

Manually verify a multi-video folder, ineligible/ready/overwrite states, batch progress and stop behavior, Knowledge empty/loading/error states, and long filenames at normal and narrow widths.

- [x] **Step 5: Commit the batch and Knowledge updates**

```powershell
git add -- src/renderer/src/App.tsx
git commit -m "style: clarify batch and knowledge workflows"
```

## Task 4: Restyle Connections without changing settings behavior

**Files:**

- Modify: `src/renderer/src/components/connections-tab.tsx`

- [x] **Step 1: Group each service into a shadcn card**

Replace `connections-page`, `connections-heading`, `connections-header-actions`, `connection-groups`, `connection-section`, and `connection-media-section` with Tailwind utilities and full shadcn `Card` composition. Use a responsive layout such as:

```tsx
<div className="grid min-w-0 gap-5 lg:grid-cols-2">
  {connectionGroups.map((group) => (
    <Card key={group.service} className="min-w-0">
      <CardHeader>
        <CardTitle>{group.name}</CardTitle>
      </CardHeader>
    </Card>
  ))}
</div>
```

Add imports for `Card`, `CardHeader`, `CardTitle`, and `CardContent` from the existing card component. Keep the current endpoint, Check action, badge, and related fields as the corresponding card content. Keep Check All and save state in the page header; keep media status and its download action in a separate card.

- [x] **Step 2: Replace all remaining Connections CSS class names**

Replace `connection-primary-row`, `connection-setting-field`, `connection-input-control`, `connection-row-actions`, `connection-status-message`, `connection-save-error`, and `connection-error-alert` with Tailwind classes on the existing elements. Keep every input label, secret reveal action, status badge, error role, save state, individual check, Check All, media check, and official download action intact.

- [ ] **Step 3: Run checks and inspect Connections states**

Run: `pnpm typecheck`

Run: `pnpm lint`

Run: `pnpm dev`

Manually verify loading, save feedback, masked/revealed secrets, individual draft checks, Check All, storage/load errors, missing media tools, and long service errors at normal and narrow widths.

- [x] **Step 4: Commit the Connections presentation**

```powershell
git add -- src/renderer/src/components/connections-tab.tsx
git commit -m "style: redesign connections with Tailwind"
```

## Task 5: Remove custom CSS and legacy global styles

**Files:**

- Modify: `src/renderer/src/assets/main.css`
- Delete: `src/renderer/src/assets/base.css`

- [x] **Step 1: Confirm and remove the legacy base stylesheet**

Run: `rg "base\\.css" src/renderer/src`

Expected before editing: the only match is `@import './base.css'` in `src/renderer/src/assets/main.css`. Remove that import and delete `src/renderer/src/assets/base.css`.

- [x] **Step 2: Keep only the Tailwind/shadcn entry point and configured theme**

In `main.css`, remove the commented and active application selectors, body/root overrides, hand-written layout rules, custom color values, and any custom responsive rules. Keep the existing Tailwind/shadcn framework imports and only the generated/configured `radix-nova`/zinc theme setup required for semantic shadcn utilities. Do not change `components.json` or add a new theme/palette. Preserve configured font imports only when they remain used by the renderer.

- [x] **Step 3: Search for custom CSS hooks and validate stylesheets**

Run: `rg "app-shell|app-header|top-tabs|app-content|tab-page|tab-heading|connections-page|connection-section|knowledge-layout|reference-dropzone|workflow-section|mode-tabs-list" src/renderer/src`

Expected: no application-specific CSS selector definitions or class-name references remain. Tailwind utility class strings are expected. Confirm `rg "base\\.css" src/renderer/src` returns no matches.

Run: `pnpm typecheck`

Run: `pnpm lint`

Run: `pnpm build`

- [x] **Step 4: Commit stylesheet cleanup**

```powershell
git add -- src/renderer/src/assets/main.css src/renderer/src/assets/base.css
git commit -m "style: remove custom renderer CSS"
```

## Task 6: Final verification and worktree review

**Files:**

- Verify only; do not stage unrelated files.

- [ ] **Step 1: Run the complete automated checks**

Run:

```powershell
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

Expected: all commands pass. The local checkout previously had Vitest exit with Windows status `-1073741819` under Node `v25.0.0`; if that recurs, report it explicitly and verify the standard test command using the supported Node 24 CI environment. Do not treat a different local worker-pool invocation as equivalent to the required CI verification.

Result: `pnpm test` exited with `-1073741819` under local Node `v25.0.0`. The supplementary `pnpm exec vitest run --pool=forks` run passed 25 files and 156 tests; Node 24 CI verification is unavailable in this session.

- [ ] **Step 2: Perform final visual and interaction review**

Run: `pnpm dev`

Inspect Translate, Knowledge, and Connections at the normal window size and a narrow width. Verify keyboard tab navigation, focus visibility, no horizontal overflow, every workflow state listed in the design spec, and that no application-specific styles remain in CSS.

The dev server started and returned HTTP 200. Interactive state and responsive visual inspection remain unverified because no GUI inspection tool is available in this terminal session.

- [ ] **Step 3: Confirm unrelated user changes were preserved**

Run: `git diff --check`

Run: `git status --short`

Confirm `.env.example` remains deleted and the files from the existing commit `9ed217a` remain unchanged. Stage only renderer files changed by this redesign.

- [ ] **Step 4: Commit the final cleanup only if needed**

Do not create a catch-all commit if all changes were committed in Tasks 1–5. If final review requires a narrowly scoped fix, stage only the affected renderer file and use an imperative commit message without a co-author trailer.
