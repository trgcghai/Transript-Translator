# Windows Release Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically publish a Windows x64 portable EXE and NSIS setup EXE from `main` only after Trivy succeeds.

**Architecture:** Extend the existing Trivy workflow with dependent package and publish jobs. `package.json` controls release versions; PRs run Trivy only, and a main push publishes only an unreleased version. GitHub supplies the source ZIP and tarball snapshots from the release tag.

**Tech Stack:** pnpm 11.9.0, Node.js 24, electron-vite, electron-builder 26.18.0, GitHub Actions, GitHub CLI.

---

## Global Constraints

- Work in the current checkout; do not create a worktree.
- Keep the existing Trivy triggers: `pull_request` and pushes to `main`.
- PRs run Trivy only; packaging and publishing jobs run only for pushes to `main` and only after Trivy succeeds.
- Windows x64 only. Keep FFmpeg and FFprobe as user-installed prerequisites.
- Do not sign the initial executables or add certificate secrets. The first release is intentionally unsigned.
- The repository currently has no releases. The first successful main push after enabling the workflow will publish `v1.0.0`; subsequent releases require a new `package.json` version.
- Pin GitHub Actions to immutable commit SHAs and use least-privilege token permissions.
- Commit each completed task without a `Co-authored-by` trailer.

## File Map

- `package.json` — add the Windows packaging script and declare electron-builder.
- `pnpm-lock.yaml` — lock the packaging dependency through pnpm.
- `electron-builder.yml` — define app identity, included build output, Windows targets, and asset names.
- `.gitignore` — exclude generated `release/` files.
- `.github/workflows/trivy.yml` — preserve scan triggers, pin existing actions, and add version-gated Windows packaging and GitHub Release jobs.
- `README.md` — document the Windows downloads, external FFmpeg/FFprobe prerequisites, and unsigned-release warning.

### Task 1: Configure Windows portable and setup packages

**Files:**

- Modify: `package.json`
- Modify: `pnpm-lock.yaml`
- Create: `electron-builder.yml`
- Modify: `.gitignore`

- [ ] **Step 1: Add the pinned packager dependency**

Run:

```powershell
pnpm add --save-dev electron-builder@26.18.0
```

Expected: `electron-builder` is added to `devDependencies` and its full dependency graph is recorded in `pnpm-lock.yaml`.

- [ ] **Step 2: Add a Windows distribution script**

Add this entry to `package.json` scripts:

```json
"dist:win": "pnpm build && electron-builder --win --x64"
```

The existing `pnpm build` runs the TypeScript checks and emits the Electron app in `out/`; electron-builder then creates both targets configured in the next step.

- [ ] **Step 3: Define the package contents and exact artifact names**

Create `electron-builder.yml`:

```yaml
appId: com.github.trgcghai.transcript-translator
productName: Transcript Translator
directories:
  output: release
files:
  - out/**/*
  - package.json
win:
  target:
    - target: nsis
      arch:
        - x64
    - target: portable
      arch:
        - x64
nsis:
  artifactName: 'Transcript-Translator-${version}-Setup-${arch}.${ext}'
portable:
  artifactName: 'Transcript-Translator-${version}-portable-${arch}.${ext}'
```

Keep the `appId` stable after the first installer release because Windows uses it as part of application identity. electron-builder collects declared production dependencies; do not manually copy `node_modules`, `.env`, or FFmpeg/FFprobe into the package.

- [ ] **Step 4: Ignore generated packages**

Append `/release` to `.gitignore`; leave existing `out` and `dist` ignore rules unchanged.

- [ ] **Step 5: Build both Windows targets locally**

Run:

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm lint
pnpm dist:win
Get-ChildItem release\*.exe | Select-Object -ExpandProperty Name
```

Expected for version `1.0.0`:

```text
Transcript-Translator-1.0.0-Setup-x64.exe
Transcript-Translator-1.0.0-portable-x64.exe
```

If electron-builder reports a missing app entry point or packaged dependency, fix the package file configuration rather than excluding the failing dependency.

- [ ] **Step 6: Commit the packaging configuration**

```powershell
git add package.json pnpm-lock.yaml electron-builder.yml .gitignore
git commit -m "build: configure Windows portable and NSIS packages"
```

### Task 2: Add the Trivy-gated Windows package job

**Files:**

- Modify: `.github/workflows/trivy.yml`

- [ ] **Step 1: Pin existing workflow actions**

Keep the workflow's existing events and Trivy settings. Pin its checkout and Trivy steps to these verified commits, retaining version comments:

```yaml
uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5
uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25 # v0.36.0
```

Do not change the scan severity, exit code, or excluded paths.

- [ ] **Step 2: Add a Windows x64 package job after Trivy**

Add a `package` job with `needs: trivy`, `runs-on: windows-latest`, and `permissions: contents: read`. Its job condition must be:

```yaml
if: github.event_name == 'push' && github.ref == 'refs/heads/main'
```

Expose outputs from its version-check step:

```yaml
outputs:
  version: ${{ steps.release_version.outputs.version }}
  tag: ${{ steps.release_version.outputs.tag }}
  should_release: ${{ steps.release_version.outputs.should_release }}
```

Start the job with the pinned checkout action, then add this version-check step. It fails on API, Git, or invalid-version errors, skips a release already published, and refuses to reuse a tag left behind without its GitHub Release:

```yaml
- uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5
- name: Determine release version
  id: release_version
  shell: pwsh
  env:
    GH_TOKEN: ${{ github.token }}
  run: |
    $ErrorActionPreference = 'Stop'
    $version = node -p "require('./package.json').version"
    if ($LASTEXITCODE -ne 0) { throw 'Unable to read package.json version.' }
    if ($version -notmatch '^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$') {
      throw "Invalid semantic version: $version"
    }

    $tag = "v$version"
    $releasesJson = gh release list --repo $env:GITHUB_REPOSITORY --limit 1000 --json tagName
    if ($LASTEXITCODE -ne 0) { throw 'Unable to query existing GitHub Releases.' }
    $publishedTags = @($releasesJson | ConvertFrom-Json | ForEach-Object { $_.tagName })

    $remoteTag = git ls-remote --tags origin "refs/tags/$tag"
    if ($LASTEXITCODE -ne 0) { throw "Unable to check remote tag $tag." }
    if (($publishedTags -contains $tag)) {
      $shouldRelease = 'false'
    } elseif ($remoteTag) {
      throw "Tag $tag exists without a GitHub Release; resolve it manually."
    } else {
      $shouldRelease = 'true'
    }

    "version=$version" | Out-File -FilePath $env:GITHUB_OUTPUT -Append -Encoding utf8
    "tag=$tag" | Out-File -FilePath $env:GITHUB_OUTPUT -Append -Encoding utf8
    "should_release=$shouldRelease" | Out-File -FilePath $env:GITHUB_OUTPUT -Append -Encoding utf8
```

With no existing releases or tags, this resolves to `v1.0.0`.

- [ ] **Step 3: Install, validate, and package only a new version**

For steps after the version check, use `if: steps.release_version.outputs.should_release == 'true'`. Pin setup actions and configure the versions as follows:

```yaml
- uses: pnpm/action-setup@b906affcce14559ad1aafd4ab0e942779e9f58b1 # v4
  if: steps.release_version.outputs.should_release == 'true'
  with:
    version: 11.9.0
- uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4
  if: steps.release_version.outputs.should_release == 'true'
  with:
    node-version: 24
    cache: pnpm
```

Then run these commands in order:

```yaml
- run: pnpm install --frozen-lockfile
- run: pnpm test
- run: pnpm lint
- run: pnpm dist:win
```

Upload only the two expected EXEs from `release/` using:

```yaml
- uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4
  with:
    name: windows-x64-release
    path: |
      release/Transcript-Translator-${{ steps.release_version.outputs.version }}-Setup-x64.exe
      release/Transcript-Translator-${{ steps.release_version.outputs.version }}-portable-x64.exe
    if-no-files-found: error
    retention-days: 1
```

If the package version was already released, the job should finish without installing dependencies or uploading an artifact.

- [ ] **Step 4: Commit the Trivy-gated build job**

```powershell
git add .github/workflows/trivy.yml
git commit -m "ci: build Windows releases after Trivy"
```

### Task 3: Publish the two EXEs with least privilege

**Files:**

- Modify: `.github/workflows/trivy.yml`

- [ ] **Step 1: Add a dependent publish job**

Add a `publish` job that needs `package`, runs on `ubuntu-latest`, and is skipped unless `needs.package.outputs.should_release == 'true'`. Give this job `permissions: contents: write`; do not grant write permission to the Trivy or package jobs.

- [ ] **Step 2: Download the build artifact and create the release**

Pin artifact download and publish with the preinstalled GitHub CLI; do not add another release action:

```yaml
- uses: actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093 # v4
  with:
    name: windows-x64-release
    path: release
- name: Publish GitHub Release
  env:
    GH_TOKEN: ${{ github.token }}
    VERSION: ${{ needs.package.outputs.version }}
    TAG: ${{ needs.package.outputs.tag }}
  run: |
    gh release create "$TAG" \
      "release/Transcript-Translator-${VERSION}-Setup-x64.exe" \
      "release/Transcript-Translator-${VERSION}-portable-x64.exe" \
      --repo "$GITHUB_REPOSITORY" \
      --target "$GITHUB_SHA" \
      --title "Transcript Translator ${VERSION}" \
      --generate-notes
```

If either asset is absent or release creation fails, fail the job. Do not silently publish an incomplete release. GitHub creates the release tag and automatically supplies source ZIP and tarball snapshots for it; do not upload another source archive.

- [ ] **Step 3: Commit the publisher**

```powershell
git add .github/workflows/trivy.yml
git commit -m "ci: publish Windows release assets"
```

### Task 4: Document downloads and validate the release path

**Files:**

- Modify: `README.md`
- Verify: `package.json`, `pnpm-lock.yaml`, `electron-builder.yml`, `.gitignore`, `.github/workflows/trivy.yml`

- [ ] **Step 1: Document the release downloads in Vietnamese**

Add a Windows downloads section to `README.md` describing:

- `Transcript-Translator-<version>-Setup-x64.exe` as the installable version.
- `Transcript-Translator-<version>-portable-x64.exe` as the portable version.
- FFmpeg and FFprobe must still be installed separately and added to `PATH`.
- The initial releases are unsigned and Windows may display an unknown-publisher or SmartScreen warning.
- GitHub's release page also provides source ZIP and tarball snapshots.

- [ ] **Step 2: Run local project and packaging checks**

Run:

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm lint
pnpm build
pnpm exec electron-builder --win --x64
pnpm exec prettier --check package.json electron-builder.yml .github/workflows/trivy.yml README.md
```

Expected: all commands exit successfully and the `release/` directory contains exactly the versioned NSIS and portable EXEs.

- [ ] **Step 3: Review the workflow conditions and permissions**

Inspect `.github/workflows/trivy.yml` and confirm:

- Pull requests run only the Trivy job.
- On `main` pushes, the package job depends on successful Trivy and skips already-released versions.
- The publish job depends on package success and is the only job with `contents: write`.
- The first successful main push publishes `v1.0.0`; later releases require a version not already published.

- [ ] **Step 4: Commit the user-facing release instructions**

```powershell
git add README.md
git commit -m "docs: explain Windows release downloads"
```

## References

- [electron-vite distribution guide](https://electron-vite.org/guide/distribution.html)
- [electron-builder configuration](https://www.electron.build/v26/docs/configuration/)
- [GitHub source code archives](https://docs.github.com/repositories/working-with-files/using-files/downloading-source-code-archives)
