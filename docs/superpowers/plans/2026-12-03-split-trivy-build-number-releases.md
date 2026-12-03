# Split Trivy Workflows and Build-Number Releases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separate PR-only Trivy scanning from the Windows release pipeline and publish version-aligned builds using base version `0.0.1` and subsequent `-build<run_number>` versions.

**Architecture:** Keep Trivy as a prerequisite job in the release workflow, triggered only by pushes to `main` and manual dispatch. Add a separate workflow that scans only the specified pull-request activity types. The release workflow reads the base version from `package.json`, chooses `0.0.1` until that release exists and then appends the release workflow's `github.run_number`, updates the checked-out package version for packaging, and skips an already-published computed release.

**Tech Stack:** GitHub Actions, GitHub CLI, Node.js 24, pnpm 11.9.0, electron-vite, electron-builder 26.18.0, Trivy.

---

## Global Constraints

- Work in the current checkout; do not create a worktree.
- Do not add artificial unit tests for workflow YAML or release-version configuration. Validate the workflow structure and the resulting package artifacts directly.
- Use `@v5` major tags for applicable GitHub and pnpm actions instead of commit-SHA references. Keep Trivy Action at `aquasecurity/trivy-action@v0.36.0`.
- Use Node.js 24 in scan and build jobs.
- Keep `contents: read` for scan and package jobs; only the publisher gets `contents: write`.
- The release workflow's manual dispatch performs the full release path only from `main`.
- The initial release is `v0.0.1`. Later release versions are `v0.0.1-build<github.run_number>`. A rerun skips an already-published computed version.
- Do not require manual Git tag creation. `gh release create` creates the release tag.
- Keep releases unsigned, keep FFmpeg/FFprobe external, and rely on GitHub's automatic source archives.
- Commit completed tasks without a `Co-authored-by` trailer.

## File Map

- `package.json` — set the base application version to `0.0.1`.
- `.github/workflows/trivy-release.yml` — keep Trivy, Windows packaging, and publishing for `main` pushes and manual dispatch; update action refs, version calculation, and job conditions.
- `.github/workflows/trivy-pr.yml` — create a PR-only Trivy workflow with the exact requested activity types.
- `pnpm-lock.yaml` — should not need changes for a root version-only edit; verify with frozen installation.
- `docs/superpowers/specs/2026-12-03-release-workflow-split-and-build-number-design.md` — approved design reference; do not modify unless implementation reveals a design contradiction.

### Task 1: Set the base package version

**Files:**

- Modify: `package.json`
- Verify: `pnpm-lock.yaml`

- [ ] **Step 1: Change the base package version**

Change only the root `package.json` version from `1.0.0` to:

```json
"version": "0.0.1"
```

- [ ] **Step 2: Verify the lockfile remains frozen**

Run:

```powershell
pnpm install --frozen-lockfile
```

Expected: installation succeeds without changing dependency resolutions in `pnpm-lock.yaml`.

- [ ] **Step 3: Commit the base version**

```powershell
git add package.json
git commit -m "chore: set base release version to 0.0.1"
```

### Task 2: Add the PR-only Trivy workflow

**Files:**

- Create: `.github/workflows/trivy-pr.yml`

- [ ] **Step 1: Create the PR scan workflow**

Create `.github/workflows/trivy-pr.yml` with this content:

```yaml
name: Trivy Pull Request Scan

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]

permissions:
  contents: read

jobs:
  trivy:
    name: Scan pull request dependencies
    runs-on: ubuntu-latest
    steps:
      - name: Check out repository
        uses: actions/checkout@v5

      - name: Set up Node.js
        uses: actions/setup-node@v5
        with:
          node-version: 24

      - name: Scan for vulnerabilities
        uses: aquasecurity/trivy-action@v0.36.0
        with:
          scan-type: fs
          scan-ref: .
          scanners: vuln
          severity: HIGH,CRITICAL
          exit-code: '1'
          skip-files: .env
          skip-dirs: node_modules,out,dist
```

- [ ] **Step 2: Validate the PR workflow formatting**

Run:

```powershell
pnpm exec prettier --check .github/workflows/trivy-pr.yml
```

Expected: Prettier reports that the file uses the repository's configured style. Inspect the event declaration and confirm it contains exactly `opened`, `synchronize`, `reopened`, and `ready_for_review`.

- [ ] **Step 3: Commit the PR workflow**

```powershell
git add .github/workflows/trivy-pr.yml
git commit -m "ci: scan pull requests with Trivy"
```

### Task 3: Make the release workflow tag-free and build-numbered

**Files:**

- Modify: `.github/workflows/trivy-release.yml`

- [ ] **Step 1: Restrict the release workflow triggers and action refs**

Set the workflow events to:

```yaml
on:
  push:
    branches:
      - main
  workflow_dispatch:

permissions:
  contents: read
```

Update direct action references to major tags: `actions/checkout@v5`, `actions/setup-node@v5`, `pnpm/action-setup@v5`, `actions/upload-artifact@v5`, and `actions/download-artifact@v5`. Use `aquasecurity/trivy-action@v0.36.0` for the Trivy step. Keep the existing Trivy scan inputs unchanged.

- [ ] **Step 2: Restrict packaging to main pushes and manual runs from main**

Set the package job condition to:

```yaml
if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')
```

Keep the package job dependent on `trivy`. Keep the publisher dependent on `package` and conditioned on `needs.package.outputs.should_release == 'true'`. A manual dispatch from another ref may scan but must not package or publish.

- [ ] **Step 3: Compute the release version from the base version and workflow run number**

Replace the existing package-version/release-tag check with this PowerShell step. It fails on release-query errors, uses the base version for the first release, appends the workflow run number after `v0.0.1` exists, and skips an already-published computed release:

```yaml
- name: Determine release version
  id: release_version
  shell: pwsh
  env:
    GH_TOKEN: ${{ github.token }}
  run: |
    $ErrorActionPreference = 'Stop'
    $baseVersion = node -p "require('./package.json').version"
    if ($LASTEXITCODE -ne 0) { throw 'Unable to read package.json version.' }
    if ($baseVersion -ne '0.0.1') {
      throw "Expected base package version 0.0.1, received $baseVersion."
    }

    $releasesJson = gh release list --repo $env:GITHUB_REPOSITORY --limit 1000 --json tagName
    if ($LASTEXITCODE -ne 0) { throw 'Unable to query existing GitHub Releases.' }
    $publishedTags = @($releasesJson | ConvertFrom-Json | ForEach-Object { $_.tagName })

    if ($publishedTags -contains "v$baseVersion") {
      $version = "$baseVersion-build$env:GITHUB_RUN_NUMBER"
    } else {
      $version = $baseVersion
    }
    $tag = "v$version"
    $shouldRelease = if ($publishedTags -contains $tag) { 'false' } else { 'true' }

    "version=$version" | Out-File -FilePath $env:GITHUB_OUTPUT -Append -Encoding utf8
    "tag=$tag" | Out-File -FilePath $env:GITHUB_OUTPUT -Append -Encoding utf8
    "should_release=$shouldRelease" | Out-File -FilePath $env:GITHUB_OUTPUT -Append -Encoding utf8
```

Expose these step values as package-job outputs:

```yaml
outputs:
  version: ${{ steps.release_version.outputs.version }}
  tag: ${{ steps.release_version.outputs.tag }}
  should_release: ${{ steps.release_version.outputs.should_release }}
```

- [ ] **Step 4: Apply the computed version to the Windows package**

After dependency installation, tests, and lint, add this step before `pnpm dist:win`:

```yaml
- name: Set package version for this build
  if: steps.release_version.outputs.should_release == 'true'
  shell: pwsh
  env:
    RELEASE_VERSION: ${{ steps.release_version.outputs.version }}
  run: npm version "$env:RELEASE_VERSION" --no-git-tag-version --allow-same-version
```

Condition install, test, lint, version update, packaging, and artifact upload on `steps.release_version.outputs.should_release == 'true'`. The version update is temporary to the runner checkout; it must not be committed. Use the computed version in the exact artifact paths:

```yaml
release/Transcript-Translator-${{ steps.release_version.outputs.version }}-Setup-x64.exe
release/Transcript-Translator-${{ steps.release_version.outputs.version }}-portable-x64.exe
```

- [ ] **Step 5: Keep publication least-privilege and version-aligned**

Set only the `publish` job to:

```yaml
permissions:
  contents: write
```

Use `actions/download-artifact@v5`. Keep `gh release create` using `needs.package.outputs.tag` and `needs.package.outputs.version`, upload both expected EXEs, and target `${{ github.sha }}`. A missing asset or failed release creation must fail the workflow.

- [ ] **Step 6: Format and commit the release workflow**

Run:

```powershell
pnpm exec prettier --check .github/workflows/trivy-release.yml
git diff --check
```

Expected: formatting and whitespace checks pass. Commit:

```powershell
git add .github/workflows/trivy-release.yml
git commit -m "ci: publish build-numbered Windows releases"
```

### Task 4: Verify release behavior and package outputs

**Files:**

- Verify: `package.json`
- Verify: `.github/workflows/trivy-release.yml`
- Verify: `.github/workflows/trivy-pr.yml`
- Verify: `pnpm-lock.yaml`
- Verify: `electron-builder.yml`

- [ ] **Step 1: Run project and package checks**

Run:

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm lint
pnpm build
pnpm exec electron-builder --win --x64
pnpm exec prettier --check package.json .github/workflows/trivy-release.yml .github/workflows/trivy-pr.yml
```

Expected: all commands pass, and the two EXEs in `release/` use version `0.0.1`.

- [ ] **Step 2: Review event, version, and permissions behavior**

Inspect both workflow files and confirm:

- The PR workflow runs only on `opened`, `synchronize`, `reopened`, and `ready_for_review`; it has no packaging or publish job.
- The release workflow runs only on pushes to `main` and manual dispatch.
- The first unpublished release computes `0.0.1`; after `v0.0.1` exists, the version is `0.0.1-build<run_number>`.
- A duplicate computed release is skipped, and a manual dispatch from a non-main ref cannot publish.
- The package version is changed only in the CI checkout for build-specific metadata.
- Applicable direct actions use `@v5` tags; Trivy uses `@v0.36.0`.
- Only the publisher has `contents: write`.

- [ ] **Step 3: Confirm the final checkout and package artifacts**

```powershell
git status --short
Get-ChildItem release\*.exe | Select-Object Name,Length
git --no-pager log -4 --oneline
```

Expected: no tracked changes remain, and the release directory contains the versioned NSIS installer and portable executable.

## References

- Approved design: `docs/superpowers/specs/2026-12-03-release-workflow-split-and-build-number-design.md`
- GitHub Actions manual workflow runs: https://docs.github.com/actions/managing-workflow-runs/manually-running-a-workflow
- GitHub Actions `run_number`: https://docs.github.com/actions/learn-github-actions/contexts#github-context
- GitHub Releases CLI: https://cli.github.com/manual/gh_release_create
