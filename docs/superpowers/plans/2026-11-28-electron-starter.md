# Transcript Translator Electron Starter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a runnable Electron + React + TypeScript desktop starter for Transcript Translator, using pnpm.

**Architecture:** Scaffold the official electron-vite React/TypeScript starter into the existing workspace, preserving its README, skills, and design documents. Keep Electron main, preload, and React renderer separate, with renderer isolation enabled and no service integrations.

**Tech Stack:** Electron, electron-vite, React, TypeScript, pnpm.

---

## Files and responsibilities

- `package.json`, `pnpm-lock.yaml`: project metadata, pnpm scripts, and locked dependencies.
- `electron.vite.config.ts`: build configuration for Electron main, preload, and renderer.
- `src/main/index.ts`: Electron application lifecycle and window creation.
- `src/preload/index.ts`: isolated bridge boundary; no APIs are exposed until needed.
- `src/renderer/src/App.tsx` and renderer stylesheet: minimal Transcript Translator welcome screen.
- TypeScript configuration files: type checking for Electron and renderer code.
- `.gitignore`: exclude dependencies and generated build output without removing existing project files.
- Preserve `README.md`, `.agents`, `.claude`, `skills-lock.json`, and the approved design document.

## Task 1: Scaffold the Electron-Vite React TypeScript app

**Files:** Create the starter files listed above; preserve all existing workspace files.

- [ ] **Step 1: Generate the official React TypeScript template**

Generate into a fresh staging directory so the existing non-empty workspace is never overwritten:

```powershell
pnpm create @quick-start/electron electron-starter-tmp --template react-ts --skip
```

Copy the generated project files into the workspace root, excluding the generated `README.md`; preserve the existing README and all other current files. Remove the staging directory after copying.

- [ ] **Step 2: Inspect the generated project files**

Confirm the scaffold created `package.json`, `electron.vite.config.ts`, main/preload/renderer entry points, TypeScript configuration, and `.gitignore`. Confirm that all existing files listed above remain present.

- [ ] **Step 3: Use pnpm to install and lock dependencies**

Run:

```powershell
pnpm install
```

Expected: dependencies install successfully and `pnpm-lock.yaml` is created.

## Task 2: Align the starter with the approved security and welcome-screen design

**Files:** `src/main/index.ts`, `src/preload/index.ts`, renderer `App.tsx` and stylesheet, and `package.json` only if a required script is missing.

- [ ] **Step 1: Verify secure BrowserWindow defaults**

In the generated BrowserWindow options, retain or set:

```ts
webPreferences: {
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
}
```

Preserve the scaffold's correct preload output path if its bundler uses a different extension or directory. Do not enable Node.js in the renderer.

- [ ] **Step 2: Keep preload as a closed bridge**

Leave the generated preload without exposed capabilities unless its template requires a default bridge. Do not add filesystem, shell, IPC, or secret access for this starter.

- [ ] **Step 3: Set the initial renderer identity**

Update the generated React welcome screen title and visible heading to `Transcript Translator`. Keep the page minimal; do not add video controls, settings, or integration forms.

- [ ] **Step 4: Confirm package scripts**

Ensure `package.json` provides `dev`, `build`, and `typecheck` scripts using pnpm, plus `postinstall: install-electron` so current Electron releases download their binary with the project. Remove the template's Electron Builder packaging scripts and configuration because packaging is outside the approved scope.

## Task 3: Verify development, type checking, and production build

**Files:** No new files; fix only starter files that fail these checks.

- [ ] **Step 1: Run the TypeScript check**

Run:

```powershell
pnpm typecheck
```

Expected: both Electron and renderer TypeScript checks finish without errors.

- [ ] **Step 2: Verify the development app**

Run:

```powershell
pnpm dev
```

Expected: an Electron window opens and displays the Transcript Translator welcome screen. Stop the development process normally after visual confirmation.

- [ ] **Step 3: Build the application**

Run:

```powershell
pnpm build
```

Expected: electron-vite completes the production build without errors.

## Repository note

An initial interactive scaffold attempt created an empty `.git` directory. The user explicitly approved keeping it and continuing in the current directory; do not create commits or worktrees.
