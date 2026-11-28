# shadcn/ui Setup Implementation Plan

> **For agentic workers:** Implement this plan natively, task by task, using the existing Electron-Vite app.

**Goal:** Set up the specified shadcn/ui preset and full official component library in the Electron renderer while preserving the welcome screen.

**Architecture:** Keep Electron-Vite, React, and TypeScript. Add Tailwind CSS v4 to the existing renderer build, initialize shadcn from the root with the supplied preset and Radix, and keep generated components under the renderer source tree.

**Tech Stack:** Electron-Vite, React, TypeScript, Tailwind CSS v4, shadcn/ui CLI, Radix, Lucide, Sonner.

**Spec:** `docs/superpowers/specs/2026-11-29-shadcn-ui-setup-design.md`

## Global Constraints

- Keep the Electron-Vite project; do not replace it with a standalone Vite template.
- Keep the existing `@renderer` alias and add shadcn aliases rooted at `src/renderer/src`.
- Use `src/renderer/src/assets/main.css` for Tailwind and design tokens, preserving existing welcome layout rules.
- Preserve the welcome screen and enable dark mode; do not add product UI.
- Do not modify Electron main/preload, IPC, renderer permissions, or video processing.
- Do not add a component test framework.

## Review Focus

- Electron main/preload and IPC behavior remain untouched; inspect the final changed-file list.
- Renderer startup continues to load `main.css` and the existing welcome screen; retain its JSX and styles.
- Vite plugin and import aliases resolve through `shadcn info --json` and the production build.
- The full registry install includes Sonner and root-level `<Toaster />`.
- The generated CSS compiles with Tailwind v4 and preserves the existing layout rules.

---

### Task 1: Configure shadcn and Tailwind in the Electron renderer

**Files:**

- Create: `components.json`
- Modify: `package.json`, `pnpm-lock.yaml`
- Modify: `electron.vite.config.ts`
- Modify: `tsconfig.web.json`
- Modify: `src/renderer/src/assets/main.css`
- Keep: `src/renderer/src/App.tsx` welcome markup and visual layout

**Interfaces:**

- Keep `@renderer` mapped to `src/renderer/src` in Vite and TypeScript.
- Configure component, UI, utils, lib, and hooks aliases under that renderer root.

- [ ] Install Tailwind CSS v4 and its Vite plugin with the project package manager; add the plugin to the existing renderer plugin list.
- [ ] Initialize shadcn from the repository root using preset `b3YQPvPwyf` and Radix as the primitive base; retain root `components.json` and renderer-root aliases.
- [ ] Add all official registry components with the CLI and configure Sonner; mount `<Toaster />` at the renderer root.
- [ ] Preserve the existing welcome markup and layout styles while incorporating generated Tailwind imports/tokens and dark theme.
- [ ] Run `pnpm dlx shadcn@latest info --json`; confirm Radix, preset, Lucide, Tailwind v4, aliases, and resolved paths.
- [ ] Run the repository lint, typecheck, production build, and Prettier checks specified in the design doc.
