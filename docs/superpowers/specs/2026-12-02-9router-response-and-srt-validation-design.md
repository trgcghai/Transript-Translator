# 9router Response and SRT Validation Design

## Intent

Make video translation failures at the 9router boundary clear and reliably testable. Cover both reported paths: chat translation that currently reports `9router returned an invalid response`, and audio transcription whose non-SRT response can surface later as `Invalid SRT cue number`.

## Goals

- Keep chat-completion requests non-streaming and explicitly request a JSON response.
- Distinguish an HTTP failure, unexpected/SSE response, malformed JSON envelope, and malformed translation content with sanitized errors.
- Validate transcription output as SRT before it reaches the general subtitle parser, preserving support for numbered and timestamp-first SRT cues.
- Exercise the app's real Electron, IPC, media-job, and 9router-client paths with a loopback-only fake server for both embedded-subtitle and audio-transcription videos.
- Keep all integration tests deterministic and offline; never read credentials or send requests to a live 9router service.

## Non-goals

- Supporting streaming chat responses or adding SSE parsing.
- Testing a live 9router deployment or diagnosing provider-side behavior without a sanitized live response sample.
- Running the user's actual video collection, using saved credentials, changing the UI, or altering unrelated refactors.
- Changing source-language defaults or introducing transcription retries/chunking.

## Approaches

1. **Explicit JSON-only chat contract (selected):** Set `stream: false`; validate the response content type and JSON-compatible envelope; report a targeted sanitized error if the service returns SSE or invalid JSON. This matches the app's existing non-streaming behavior and avoids implementing an unrequested stream parser.
2. **Support JSON and SSE:** Parse both response types. This is more tolerant of upstream gateway behavior but requires incremental stream decoding, completion/error handling, and additional protocol surface the app does not currently request.
3. **Keep the current parser:** This is the smallest change but leaves protocol mismatches indistinguishable and does not address the observed diagnostic gap.

## Architecture and behavior

### Chat translation

- Continue sending `POST /chat/completions` with the configured model, messages, and authorization header; explicitly include `stream: false`.
- For non-success HTTP statuses, retain the existing status-only sanitized error and cancel the response body.
- On a successful status, inspect the response `Content-Type`. If the service returns `text/event-stream` or another unsupported non-JSON type, fail with a specific protocol-format error rather than attempting to parse it as JSON.
- For JSON responses, parse the top-level OpenAI-compatible envelope and validate that `choices[0].message.content` is a string containing the expected translation JSON. Keep distinct errors for malformed envelope/content and invalid or missing cue IDs.
- Never include authorization values or raw provider response bodies in logs or surfaced errors.

### Transcription and SRT parsing

- Continue posting multipart audio to `/audio/transcriptions` with the configured model, selected language, and `response_format=srt`.
- Validate successful transcription output before passing it into `parseSrt`. Accept valid SRT returned as plain text or an SRT media type; reject empty, JSON-wrapped, SSE, and otherwise malformed output with a transcription-format error that identifies the failing boundary.
- Preserve `parseSrt` support for both numbered cues and timestamp-first cues. Do not treat malformed provider output as a cue-number parsing defect.
- Keep HTTP status, response-size, cancellation, and temporary-audio cleanup behavior unchanged.

### Offline integration harness

- Extend the loopback mock 9router server to implement both `/v1/chat/completions` and `/v1/audio/transcriptions`. Keep the ephemeral port, test-only key, isolated Electron profile, and temporary media/output paths.
- Generate two small fixtures: one with an embedded text subtitle stream and one with an audio stream but no supported text subtitles. Use a deterministic SRT response for the transcription endpoint and deterministic translations for chat completions.
- In the Electron tests, verify the embedded-subtitle flow skips transcription, while the no-subtitle flow submits multipart audio with the selected source language and SRT response format before translating and muxing the results.
- Assert the final output contains the expected translated subtitle. Exercise malformed/SSE chat responses and non-SRT transcription responses at the client boundary so failures are precise and sanitized.
- Keep all network requests on loopback. Do not access `.env`, `test_credential.md`, user settings, or real media folders.

## Error behavior and safety

- The existing `9router returned an invalid response` should be replaced by a specific error only when evidence identifies unsupported content type or invalid top-level JSON; avoid claiming a model fault when the failure is at the HTTP response boundary.
- The transcription path should report an invalid transcription format before SRT cue parsing when the body is not SRT.
- Failure diagnostics may include status code and content type, but must not include API keys, raw response bodies, uploaded audio, subtitle text, or local file paths.
- Live integration is intentionally outside automated verification. The local harness proves app-to-protocol behavior, not the live provider's deployment configuration.

## Verification

- Add focused service tests for the explicit `stream: false` request, JSON success, SSE/unexpected content type, malformed top-level JSON, malformed translation content, and status failures.
- Add transcription-client tests for multipart fields, valid SRT, empty/non-SRT/JSON/SSE responses, status errors, size limits, and cancellation.
- Add parser regression cases for numbered and timestamp-first cues, plus malformed input.
- Run the Electron E2E flows for both fixtures through FFmpeg/FFprobe, IPC, job processing, the loopback server, and output verification.
- Run `pnpm test`, `pnpm test:e2e`, `pnpm typecheck`, `pnpm lint`, and `pnpm build`.

## Success criteria

- A chat endpoint that returns SSE or malformed JSON produces a clear, sanitized protocol error rather than the generic invalid-response message.
- A transcription endpoint that returns non-SRT content produces a transcription-format error rather than a misleading cue-number error.
- Both embedded-subtitle and no-subtitle video workflows complete end-to-end against the loopback server and produce verified output.
- All verification runs without live credentials, live 9router traffic, or modifications to user media/settings.
