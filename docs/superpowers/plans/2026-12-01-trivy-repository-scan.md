# Trivy Repository Scan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run a Trivy filesystem vulnerability scan on every pull request.

**Architecture:** Add a dedicated GitHub Actions workflow using the official Trivy Action. It scans the checked-out repository, reports HIGH and CRITICAL dependency vulnerabilities, and fails the job when any are found. The workflow has read-only permissions and does not build or publish an image.

**Tech Stack:** GitHub Actions YAML, aquasecurity/trivy-action.

**Spec:** `docs/superpowers/specs/2026-12-01-trivy-repository-scan-design.md`

## Global Constraints

- Trigger on pull requests only.
- Scan the repository in filesystem mode; do not build or push container images.
- Use only read permissions and no secrets.
- Fail on HIGH and CRITICAL vulnerabilities, including development dependencies.
- Exclude `.env` and generated output/dependency directories.

## Review Focus

- Forked pull requests must run without secrets or write permissions; inspect the workflow permissions and event trigger.
- The scan must include dependency lockfiles while skipping `.env`, `node_modules`, and generated output; inspect the Trivy arguments.
- HIGH and CRITICAL findings must fail the job; inspect the severity and exit-code settings.

---

### Task 1: Add the Trivy pull request workflow

**Files:**

- Create: `.github/workflows/trivy.yml`

**Interfaces:**

- Consumes: GitHub `pull_request` event and the checked-out repository.
- Produces: A `trivy` workflow job that runs a filesystem vulnerability scan and fails for HIGH or CRITICAL findings.

- [x] **Step 1: Create the workflow**

Create `.github/workflows/trivy.yml` with a `pull_request` trigger, `contents: read` permission, Ubuntu runner, checkout, and the official Trivy Action. Configure `scan-type: fs`, `scanners: vuln`, `severity: HIGH,CRITICAL`, and `exit-code: 1`; exclude `.env`, `node_modules`, `out`, and `dist`. Do not configure image inputs, secrets, artifact uploads, or write permissions.

- [x] **Step 2: Validate the workflow**

Run a YAML parse check and inspect the workflow diff to confirm the event trigger, Trivy options, and permissions match the spec. No application tests are needed for a workflow-only change.

- [ ] **Step 3: Commit the change**

```sh
git add .github/workflows/trivy.yml
git commit -m "ci: scan repository vulnerabilities with Trivy"
```
