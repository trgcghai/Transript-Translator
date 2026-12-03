# Split Trivy Workflows and Build-Number Releases

## Intent

Separate pull-request vulnerability scans from the Windows release pipeline, while allowing each release run to publish a uniquely versioned Windows build from `main`.

## Current state

- `.github/workflows/trivy-release.yml` currently handles pull-request scans, main pushes, and manual runs in one workflow.
- The release workflow derives its version from `package.json`, currently `1.0.0`, and skips when that version has already been released.
- Windows packaging uses the package version for application metadata and artifact names.
- GitHub Actions uses Node.js 24 for application builds, and release publication uses the built-in `GITHUB_TOKEN`.

## Workflow boundaries and triggers

Keep the release pipeline in `.github/workflows/trivy-release.yml`. It runs on pushes to `main` and `workflow_dispatch`. A manual run may execute the full release path only when its selected ref is `main`. The release workflow runs Trivy first; packaging requires a successful scan, and publishing requires successful packaging.

Create `.github/workflows/trivy-pr.yml` for pull-request scanning only. Its `pull_request` activity types are `opened`, `synchronize`, `reopened`, and `ready_for_review`. It does not package or publish application artifacts.

Both Trivy jobs keep the same filesystem scan settings: vulnerability scanner, HIGH and CRITICAL severities, exit code 1, `.env` excluded, and `node_modules`, `out`, and `dist` skipped.

## Version and publication policy

Set the repository's base `package.json` version to `0.0.1`. Do not require contributors to create Git tags manually.

- If no GitHub Release exists for `v0.0.1`, use version `0.0.1` for the first release.
- Once `v0.0.1` exists, use `0.0.1-build<github.run_number>` for each later workflow run.
- A rerun whose computed tag already has a GitHub Release skips duplicate publication.
- The release workflow creates the GitHub tag when it publishes; the tag is not an input to version selection.

The workflow updates the checked-out package version to the computed release version before packaging. This keeps the executable's application metadata, installer/portable filenames, and GitHub Release tag aligned without committing a per-run build number to `package.json`.

The build number is the release workflow's monotonically increasing GitHub Actions `run_number`. Gaps after failed runs are acceptable. Re-running a run that already published its computed version does not publish that version a second time.

## Actions, runtime, and permissions

Use the `@v5` major tags for applicable GitHub and pnpm actions instead of commit-SHA references. Use the Trivy action's version tag `aquasecurity/trivy-action@v0.36.0`. Configure Node.js 24 in scan and build jobs.

Grant `contents: read` to scan and package jobs. Only the publisher receives `contents: write` to create the GitHub Release and upload the two Windows executables. No PAT, certificate secret, or manually maintained Git tag is required.

## Failure behavior

- A failed Trivy scan blocks packaging and publication.
- Invalid version data, failed GitHub Release queries, dependency installation, tests, lint, build, packaging, missing artifacts, or release creation errors fail the run.
- An already-published computed release version is skipped to make reruns safe.
- GitHub's automatic source ZIP and tarball snapshots remain the source archives; do not upload duplicate source archives.
- Releases remain unsigned, and FFmpeg/FFprobe remain external prerequisites.

## Validation

Verify the two workflow triggers and job conditions, the exact pull-request activity types, Node.js 24 setup, action major tags, release version calculation, and least-privilege permissions. Run workflow formatting/lint checks plus `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm lint`, `pnpm build`, and Windows packaging for a computed version. Confirm the package metadata and both expected artifact names match the selected release version.

## Non-goals

- Manual Git tag management.
- Code signing or certificate enrollment.
- Additional platforms, automatic updates, or separately generated source archives.
