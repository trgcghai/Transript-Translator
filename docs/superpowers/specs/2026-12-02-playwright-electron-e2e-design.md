# Local Playwright Electron E2E Testing Design

## Intent

Add a local end-to-end test that launches the real Electron application, processes a small video with the machine's FFmpeg tools, and verifies a translated subtitle track in the resulting file. Keep the 9router interaction deterministic by using a local mock server, and keep the existing Vitest suite as the unit-test layer.

## Goals

- Exercise the user-facing single-video subtitle translation journey through the actual Electron window, preload bridge, IPC handlers, and main-process job manager.
- Use real local `ffmpeg` and `ffprobe`; generate a minimal video fixture with a text subtitle track in a temporary directory.
- Use a loopback-only fake 9router-compatible chat completion endpoint with a deterministic translation response.
- Run locally on demand, without live service credentials or CI integration.
- Isolate app settings and generated output from the developer's normal profile and workspace.
- Keep E2E tests separate from Vitest discovery and provide a clear prerequisite error if FFmpeg or FFprobe is unavailable.

## Non-goals

- Running Playwright in GitHub Actions or on every commit.
- Browser-only renderer tests that mock the Electron IPC boundary.
- Testing audio transcription, batch processing, Knowledge workflows, or live PostgreSQL, Qdrant, or 9router services in this first E2E scenario.
- Adding production UI controls, test-only IPC endpoints, or test behavior to the packaged application.

## Approaches

1. **Built Electron app with local media and mocked network (selected):** Launch the actual app, use real FFmpeg/FFprobe, and direct translation requests to a local mock server. This verifies the key cross-process and media path without depending on external services.
2. **Electron development server:** Launch through `pnpm dev` and exercise the same workflow. This shortens iteration but introduces dev-server lifecycle behavior into the test.
3. **Browser-only renderer test:** Run the renderer in a browser with mocked IPC. This is faster but would not verify Electron IPC or actual media processing.

## Architecture

- Add Playwright as a development dependency, with a separate Playwright configuration and E2E test location outside Vitest's `src/**/*.test.ts` include pattern.
- Add `pnpm test:e2e` to build the app and then run the Electron E2E suite. `pnpm test` remains the fast Vitest unit-test command.
- Launch the built app using the repository's installed Electron binary and built application entry point. Give each run a temporary Electron user-data directory so saved settings do not read or overwrite the developer's profile.
- Create a short Matroska fixture with a video stream and one text subtitle stream using the local FFmpeg installation. Keep the fixture and translated output in a temporary test directory and remove them after the run.
- Start a small HTTP mock on loopback with an ephemeral port. Configure the app's 9router base URL to point to this server and use a fake key/model. The mock returns a fixed OpenAI-compatible chat-completion response. No request should leave the machine; PostgreSQL and Qdrant remain unconfigured and unused.
- Intercept the app's native open-file and save-file dialogs from the Playwright main-process harness, returning the fixture and temporary output paths. Do not add a renderer-facing test API or alter production UI behavior to enable dialog selection.

## User journey

1. Verify `ffmpeg` and `ffprobe` are available; fail with an actionable prerequisite message if not.
2. Build the application, create the temporary media fixture, start the mock 9router endpoint, and launch Electron with isolated user data.
3. Configure the app to use the local mock translation endpoint.
4. In the Translate tab, select the fixture and output path through the dialog harness, choose the text subtitle track and target language, accept the existing subtitle-text consent, and start translation.
5. Wait for the UI's accessible job status to report completion. Assert that the output exists, FFprobe finds the expected subtitle streams, and extracting the translated stream yields the deterministic mock translation.
6. In teardown, close Electron, stop the local server, and remove temporary profile and media files even when a test fails.

## Reliability and safety

- Use ephemeral ports and temporary directories; never use developer settings, output locations, API credentials, or persistent application data.
- Restrict the mock server to loopback and configure only the 9router settings needed by this journey.
- Keep the scenario sequential because it uses one Electron process and local media tools.
- Use accessible labels and status text for UI interaction; add test IDs only where the current UI has no stable accessible selector.
- Treat missing FFmpeg tools, failed app launch, mock-server errors, and processing failures as test failures with diagnostic output. Do not silently skip the E2E test.
- Ensure app and mock-server processes are closed and temporary data removed in `finally`/test teardown paths.

## Verification

- Run the E2E command locally with FFmpeg and FFprobe available and confirm it completes without external service access.
- Confirm the test fails meaningfully when a required media tool is unavailable.
- Run the existing Vitest suite independently to ensure Playwright configuration does not change unit-test discovery or behavior.
- Run `pnpm typecheck`, `pnpm lint`, and `pnpm build` after implementation.

## Success criteria

- One local command runs the Electron translation E2E scenario from a clean checkout after dependencies and FFmpeg tools are installed.
- The test proves the app can process a real local subtitle-bearing video and publish a new output containing the expected translated subtitle.
- The test uses no external service credentials or live network services and does not modify the developer's normal app settings.
- Existing unit tests remain independently runnable and unchanged in purpose.
