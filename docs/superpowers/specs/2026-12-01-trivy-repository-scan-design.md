# Trivy Repository Scan Design

## Intent

Run Trivy on pull requests to identify vulnerable dependencies before changes are merged.

## Scope and constraints

- Add a GitHub Actions workflow that runs for pull requests.
- Scan the checked-out repository with Trivy filesystem mode; do not build or push a container image.
- Keep workflow permissions read-only and give the scan no secrets.
- Fail the job for HIGH and CRITICAL vulnerabilities, including development dependencies.
- Exclude the local `.env` and generated output/dependency directories from repository scanning.

## Approaches

- **Trivy filesystem scan (selected):** scans dependency manifests and lockfiles directly in this repo. It works without a Dockerfile, image build, or registry.
- **Local image build and scan:** would provide image-layer/OS package findings, but this Electron app has no Dockerfile or container deployment target; it would add container packaging outside the request.

## Implementation calls

- Use a dedicated `.github/workflows/trivy.yml` workflow on pull requests so the security scan is independently visible from React Doctor.
- Run Trivy in filesystem mode with the vulnerability scanner and a severity threshold of HIGH,CRITICAL.
- Use the official Trivy GitHub Action at a versioned release; do not grant write permissions or publish artifacts to a registry.

## Non-goals

- No Dockerfile, image build, image push, scheduled scan, or push-to-branch trigger.
- No automatic dependency updates or vulnerability suppressions.
