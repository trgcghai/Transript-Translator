# Repository Guidelines

## Project Structure & Module Organization

This is an Electron, React, and TypeScript desktop application. Electron main-process code lives in `src/main`; keep service clients and secrets there. `src/preload` contains the small, typed IPC bridge, while `src/shared` holds types shared across processes. The React interface and its styles, hooks, utilities, and UI components live in `src/renderer/src`. Static assets are in `resources` and `src/renderer/src/assets`. Project design notes and implementation plans are under `docs/superpowers`. There is no test directory or test framework currently.

## Build, Test, and Development Commands

Use pnpm for package management:

- `pnpm dev` starts the Electron app with the Vite development server.
- `pnpm build` runs both TypeScript checks and creates production output in `out/`.
- `pnpm start` previews the built Electron app.
- `pnpm typecheck` checks main/preload and renderer TypeScript projects.
- `pnpm lint` runs ESLint; `pnpm format` formats the repository with Prettier.

No automated test command is configured. Run `pnpm typecheck`, `pnpm lint`, and `pnpm build` for a change that affects application behavior.

## Coding Style & Naming Conventions

Use TypeScript and React function components. Follow the existing Prettier and ESLint configuration; use two spaces, semicolons only where the formatter requires them, and single quotes in TypeScript. Use PascalCase for React components and types, camelCase for variables and functions, and kebab-case for documentation filenames. Keep Electron and Node access out of the renderer; expose only narrowly scoped, typed methods through preload.

## Testing Guidelines

There is no established test framework, coverage threshold, or test naming convention. If adding tests, first propose a lightweight approach that fits the repository and document how to run it. For now, verify behavior manually in `pnpm dev` as well as running the type, lint, and build checks.

## Commit & Pull Request Guidelines

Git history is too small to establish a commit convention. Use a concise imperative subject, optionally with a Conventional Commit prefix, such as `feat: add service status checks`. Pull requests should summarize user-visible changes, list verification commands and results, link related issues when applicable, and include screenshots for UI changes.

## Security & Configuration

Copy `.env.example` to `.env` for local service configuration. Never commit `.env`, credentials, or real connection strings. Keep PostgreSQL, Qdrant, and 9router calls in the main process and return only sanitized status to the renderer. Packaged builds read `.env` beside the application executable.

## Working Rulé

Commit without co-author.
Do not use git worktrees, always working on the current checkout.
