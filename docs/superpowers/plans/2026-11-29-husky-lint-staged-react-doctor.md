# Husky, lint-staged, and React Doctor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add staged-file lint/format checks before commits and a React Doctor GitHub Actions gate for changed React code.

**Architecture:** Husky invokes lint-staged from a pre-commit hook, so only staged files are checked and autofixed. The official React Doctor CI installer generates a pull-request workflow configured to report summary and inline comments, while failing only on errors and using minimal write permissions.

**Tech Stack:** pnpm, Husky, lint-staged, ESLint, Prettier, React Doctor GitHub Action.

---

## Files and responsibilities

- `package.json`: Husky `prepare` script, lint-staged configuration, and dev dependencies.
- `pnpm-lock.yaml`: locked versions of Husky and lint-staged.
- `.husky/pre-commit`: invoke lint-staged for staged files.
- `.github/workflows/react-doctor.yml`: generated React Doctor PR check and permissions.

## Task 1: Install Husky and lint-staged

**Files:** `package.json`, `pnpm-lock.yaml`

- [ ] **Step 1: Add the hook dependencies**

Run:

```powershell
pnpm add -D husky lint-staged
```

Expected: both packages appear in `devDependencies` and the pnpm lockfile is updated.

## Task 2: Configure staged-file checks

**Files:** `package.json`, `.husky/pre-commit`

- [ ] **Step 1: Initialize Husky**

Run:

```powershell
pnpm exec husky init
```

Keep all existing package scripts; ensure `prepare` is set to `husky`.

- [ ] **Step 2: Configure lint-staged**

Add this configuration to `package.json`:

```json
"lint-staged": {
  "*.{js,mjs,cjs,ts,tsx}": [
    "eslint --fix",
    "prettier --write"
  ],
  "*.{json,css,html,md,yml,yaml}": "prettier --write"
}
```

- [ ] **Step 3: Point pre-commit at lint-staged**

Set `.husky/pre-commit` to:

```sh
pnpm exec lint-staged
```

## Task 3: Generate React Doctor GitHub Actions workflow

**Files:** `.github/workflows/react-doctor.yml`

- [ ] **Step 1: Run the official CI installer**

Run from the workspace root:

```powershell
pnpm dlx react-doctor@latest ci install --provider github-actions --blocking error --scope changed --comment --review-comments --no-commit-status --yes
```

Expected: the installer creates `.github/workflows/react-doctor.yml`.

- [ ] **Step 2: Review the generated workflow**

Ensure it:

- Runs for pull requests and scans changed findings (`scope: changed`).
- Uses `blocking: error`, summary comments, and inline review comments.
- Grants only `contents: read`, `issues: write`, and `pull-requests: write`; do not grant `statuses: write`.
- Checks out full history so the action can compare the pull request with its base.

If the generated workflow includes unnecessary `push` triggers or excess permissions, remove those without changing the configured PR gate.

## Task 4: Validate the hook and project checks

**Files:** Temporary smoke-test file only; remove it and unstage it after validation.

- [ ] **Step 1: Test lint-staged on one isolated staged file**

Create `src/renderer/src/lint-staged-smoke.json` with:

```json
{ "smoke": true }
```

Stage only this file, then run:

```powershell
pnpm exec lint-staged
```

Expected: Prettier runs on the staged file and the staged contents become formatted JSON. Remove this file from the index and working tree after confirming the hook command succeeds; do not stage other existing workspace files.

- [ ] **Step 2: Run the project linter and build**

Run:

```powershell
pnpm lint
pnpm build
pnpm exec prettier --check package.json .github/workflows/react-doctor.yml
```

Expected: ESLint, TypeScript checks, Electron production build, and Prettier check all finish successfully.

## Repository note

The workspace has an empty `main` branch with no commits; all current files are untracked. Do not create a commit or stage existing project files as part of this setup. The hook smoke test may stage only its temporary JSON file and must remove it from the index afterward.
