# Windows Release Pipeline Design

## Intent

Build and publish two Windows x64 application downloads from `main`: a portable executable and an installable setup executable. A release must not be published unless Trivy succeeds for the same workflow run.

## Current state

- `pnpm build` runs TypeScript checks and `electron-vite build`, producing application files in `out/`; it does not package Windows executables.
- The repository has a Trivy workflow triggered by pull requests and pushes to `main`.
- The repository is public and the current application version is `1.0.0`.
- FFmpeg and FFprobe are user-installed prerequisites and remain external to the packaged application.

## Workflow and release policy

Use one GitHub Actions workflow with a Trivy job and dependent release jobs. Preserve the existing `pull_request` and `push` to `main` triggers:

- Pull requests run the Trivy scan only. They do not package or publish a release.
- A push to `main` can proceed to packaging only after the Trivy job succeeds.
- `package.json`'s semantic version controls releases. Publish only when the version has not already been released; otherwise skip release creation. The release tag is `v<version>` (for example, `v1.0.0`).
- The repository has no releases yet, so the first successful `main` push after enabling the workflow will publish the current `v1.0.0`. After that, a release is created automatically when a `main` commit changes `package.json` to a version that has not already been released. Generate release notes from the repository history.

## Windows artifacts

Add `electron-builder` as a development dependency and configure Windows x64 targets:

- `portable`: a portable application bundle distributed as an `.exe`.
- `nsis`: a setup installer distributed as an `.exe`.

Build the application with the existing `pnpm build` command before packaging. Place packaged outputs in a dedicated release directory and use these versioned names:

- `Transcript-Translator-<version>-portable-x64.exe`
- `Transcript-Translator-<version>-Setup-x64.exe`

Include the files required by the existing application, but do not bundle FFmpeg or FFprobe.

## Source archives

GitHub automatically provides ZIP and tarball source snapshots for the release tag. These are source snapshots, not archives containing the full Git history. The workflow should not upload a second, manually generated source ZIP. The tagged repository source is the source-code reference for each release.

## Security and failure behavior

- Trivy is a prerequisite for release jobs in the same workflow, ensuring a failing scan prevents packaging and publication.
- Run the release path only for pushes to `main`; pull requests remain scan-only.
- Keep permissions least-privilege: scan/build work needs read access, while only the publish job needs `contents: write`.
- Use the workflow's `GITHUB_TOKEN`; no signing certificate, long-lived publish token, or other release secret is required for this phase.
- Pin third-party GitHub Actions to immutable commit SHAs.
- Do not publish if tests, lint, type checks, application build, packaging, or version checks fail.
- Windows signing is explicitly deferred. Initial releases will be unsigned and may show an unknown-publisher or SmartScreen warning.

## Validation

Before publishing a new version, run:

1. Trivy on the checked-out commit.
2. `pnpm install --frozen-lockfile`.
3. `pnpm test`, `pnpm lint`, and `pnpm build`.
4. Windows x64 packaging for both `portable` and `nsis`.
5. Artifact existence and version checks before release creation.

## Non-goals

- Code signing or certificate enrollment.
- Bundling FFmpeg or FFprobe.
- macOS/Linux builds, Windows ARM64, auto-updates, or a manually generated source archive.
