# 9router Response and SRT Validation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace ambiguous 9router chat/SRT failures with boundary-specific errors and verify both video-source paths end-to-end against a local protocol-compatible service.

**Architecture:** Keep chat completions explicitly non-streaming and JSON-only, validating the response media type and OpenAI-compatible envelope before parsing translations. Validate transcription bodies as SRT before returning them to the video job. Extend the existing loopback mock and Playwright Electron fixtures to exercise embedded subtitles and audio transcription without external credentials or network traffic.

**Tech Stack:** Electron, TypeScript, Vitest, Playwright, Node HTTP server, FFmpeg/FFprobe.

---

## File map

- `src/main/services/translation.ts` — request `stream: false`; validate response media type, JSON envelope, and translation content with boundary-specific errors.
- `src/main/services/__tests__/translation.test.ts` — cover the JSON-only request contract and malformed/streaming responses.
- `src/main/services/transcription.ts` — reject declared non-SRT responses and validate SRT before returning it.
- `src/main/services/__tests__/transcription.test.ts` — cover valid SRT and invalid/empty response bodies while retaining request, size, status, and cancellation coverage.
- `e2e/support/mock-9router.ts` — add a deterministic multipart transcription endpoint and record request details for assertions.
- `e2e/support/media-fixture.ts` — create a small video with audio and no subtitle stream.
- `e2e/video-translation.spec.ts` — verify the embedded-subtitle path skips STT and the no-subtitle path calls STT then chat and writes translated output.
- `src/main/media/subtitles.ts` and `src/main/media/__tests__/subtitles.test.ts` — no implementation change is expected: the parser already supports numbered and timestamp-first cues and has malformed-timestamp coverage. Retain these tests as regression coverage.

## Task 1: Enforce the chat JSON response contract

**Files:**

- Modify: `src/main/services/__tests__/translation.test.ts`
- Modify: `src/main/services/translation.ts`

- [ ] **Step 1: Add failing tests for the request mode and response boundary**

Add these cases to `describe('translateCues', ...)`. Use the existing `cues`, `connectionSettings`, and `response` helpers.

```ts
it('explicitly requests a non-streaming response', async () => {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response([{ id: 1, text: 'Bonjour' }]))
  globalThis.fetch = fetchMock

  await translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)

  const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
    stream?: boolean
  }
  expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('accept')).toBe('application/json')
  expect(request.stream).toBe(false)
})

it('reports an SSE response as a protocol mismatch', async () => {
  globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
    new Response('data: {"choices":[]}\n\n', {
      status: 200,
      headers: { 'content-type': 'text/event-stream' }
    })
  )

  await expect(
    translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
  ).rejects.toThrow('9router returned a streaming response; expected JSON.')
})

it('reports a missing completion envelope separately from invalid cue JSON', async () => {
  globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
    new Response('{"choices":[]}', {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  )

  await expect(
    translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
  ).rejects.toThrow('9router returned an invalid chat completion response.')
})

it('reports malformed top-level JSON without exposing its body', async () => {
  globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
    new Response('private provider response', {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  )

  await expect(
    translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
  ).rejects.toThrow('9router returned invalid JSON for the chat completion response.')
})
```

Do not assert or print any raw provider body.

- [ ] **Step 2: Run the translation tests and confirm the new cases fail**

Run:

```powershell
pnpm exec vitest run .\src\main\services\__tests__\translation.test.ts
```

Expected: the existing success/status cases pass; new request-mode and boundary cases fail because the request lacks JSON negotiation/`stream: false` and successful response bodies are not distinguished by format.

- [ ] **Step 3: Implement JSON media-type and envelope validation**

In `translation.ts`, retain the existing status check and cancellation. Add a small predicate for `application/json` and structured `+json` media types; accept a missing content type for compatibility but still require valid JSON. Before parsing, return these exact errors:

- `text/event-stream`: `9router returned a streaming response; expected JSON.`
- Other declared non-JSON type: `9router returned an unsupported response format; expected JSON.`
- JSON parse failure: `9router returned invalid JSON for the chat completion response.`
- Missing/non-string `choices[0].message.content`: `9router returned an invalid chat completion response.`
- Invalid JSON inside `message.content`: retain `9router returned an invalid cue response.`

Add `Accept: application/json` to the request headers and `stream: false` to the serialized request body. Cancel response bodies before throwing for declared SSE or other unsupported content types. The response parsing shape should be equivalent to:

```ts
function isJsonContentType(contentType: string): boolean {
  return /^application\/(?:[a-z0-9!#$&^_.+-]+\+)?json$/i.test(contentType)
}

const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
if (contentType === 'text/event-stream') {
  throw new Error('9router returned a streaming response; expected JSON.')
}
if (contentType && !isJsonContentType(contentType)) {
  throw new Error('9router returned an unsupported response format; expected JSON.')
}

let body: { choices?: Array<{ message?: { content?: unknown } }> }
try {
  body = (await response.json()) as typeof body
} catch (error) {
  throw new Error('9router returned invalid JSON for the chat completion response.', {
    cause: error
  })
}
const content = body.choices?.[0]?.message?.content
if (typeof content !== 'string') {
  throw new Error('9router returned an invalid chat completion response.')
}
const parsed = parseTranslation(content)
```

The media-type predicate must return true for `application/json` and `application/*+json`; it must not treat `text/event-stream` as JSON. Keep raw body text and authorization values out of thrown messages.

- [ ] **Step 4: Run translation tests and verify the full focused behavior**

Run:

```powershell
pnpm exec vitest run .\src\main\services\__tests__\translation.test.ts
```

Expected: all translation tests pass, including the existing cue-ID, batching, cancellation, and non-success-status cases.

- [ ] **Step 5: Commit the chat contract change**

```powershell
git add -- src/main/services/translation.ts src/main/services/__tests__/translation.test.ts
git commit -m "fix: validate 9router chat response format"
```

## Task 2: Validate transcription output as SRT

**Files:**

- Modify: `src/main/services/__tests__/transcription.test.ts`
- Modify: `src/main/services/transcription.ts`

- [ ] **Step 1: Add failing cases for non-SRT, malformed, and valid SRT responses**

Add cases using the existing `srtResponse`, `createAudioFile`, and `connectionSettings` helpers:

```ts
it.each([
  ['JSON', '{"text":"not an SRT response"}', 'application/json'],
  ['SSE', 'data: {"text":"partial"}\n\n', 'text/event-stream'],
  ['plain text', 'the service returned an error page', 'text/plain']
])('rejects a %s transcription body without exposing it', async (_kind, body, contentType) => {
  await createAudioFile()
  globalThis.fetch = vi.fn(
    async () => new Response(body, { status: 200, headers: { 'content-type': contentType } })
  ) as typeof fetch

  await expect(
    transcribeAudio(connectionSettings, audioPath, 'ja', new AbortController().signal)
  ).rejects.toThrow('9router returned an invalid SRT transcription.')
})

it('accepts timestamp-first SRT returned as plain text', async () => {
  await createAudioFile()
  globalThis.fetch = vi.fn(
    async () =>
      new Response('00:00:00,000 --> 00:00:01,000\nこんにちは\n', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' }
      })
  ) as typeof fetch

  await expect(
    transcribeAudio(connectionSettings, audioPath, 'ja', new AbortController().signal)
  ).resolves.toContain('こんにちは')
})

it('accepts numbered SRT with the SubRip media type', async () => {
  await createAudioFile()
  globalThis.fetch = vi.fn(
    async () =>
      new Response('1\n00:00:00,000 --> 00:00:01,000\nHello\n', {
        status: 200,
        headers: { 'content-type': 'application/x-subrip' }
      })
  ) as typeof fetch

  await expect(
    transcribeAudio(connectionSettings, audioPath, 'en', new AbortController().signal)
  ).resolves.toContain('Hello')
})
```

Also add a malformed timestamp case and assert the same sanitized SRT-format error:

```ts
it('rejects malformed SRT timestamps at the transcription boundary', async () => {
  await createAudioFile()
  globalThis.fetch = vi.fn(
    async () =>
      new Response('1\n00:xx:00,000 --> 00:00:01,000\nHello\n', {
        status: 200,
        headers: { 'content-type': 'text/plain' }
      })
  ) as typeof fetch

  await expect(
    transcribeAudio(connectionSettings, audioPath, 'en', new AbortController().signal)
  ).rejects.toThrow('9router returned an invalid SRT transcription.')
})
```

Keep the existing empty-body, response-size, HTTP-status, multipart, language, and cancellation cases.

- [ ] **Step 2: Run the transcription tests and confirm the new cases fail**

Run:

```powershell
pnpm exec vitest run .\src\main\services\__tests__\transcription.test.ts
```

Expected: the current client returns all successful non-empty bodies unchanged, so the new invalid-format assertions fail.

- [ ] **Step 3: Validate transcription response type and SRT syntax**

In `transcription.ts`, reject `text/event-stream`, `application/json`, and structured `+json` response types as non-SRT, cancelling their bodies before throwing. Keep accepting plain-text and SRT media types. After reading the size-limited body, retain the existing empty-body error, then call `parseSrt` to validate all cues before returning the original SRT string. Wrap parser failures with `9router returned an invalid SRT transcription.` and preserve the original error as `cause`; do not include the response body in the message.

Import `parseSrt` from `../media/subtitles` and add a local media-type predicate that matches `application/json` and `application/*+json`. The validation boundary should follow this shape:

```ts
if (!srt.trim()) throw new Error('9router returned an empty transcription.')
const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
if (contentType === 'text/event-stream' || (contentType && isJsonContentType(contentType))) {
  throw new Error('9router returned an invalid SRT transcription.')
}
try {
  if (!parseSrt(srt).length) throw new Error('The transcription contains no cues.')
} catch (error) {
  throw new Error('9router returned an invalid SRT transcription.', { cause: error })
}
return srt
```

Import and use `parseSrt` directly in the transcription service; do not modify its established behavior or duplicate its cue grammar.

- [ ] **Step 4: Run transcription and SRT parser tests**

Run:

```powershell
pnpm exec vitest run .\src\main\services\__tests__\transcription.test.ts .\src\main\media\__tests__\subtitles.test.ts
```

Expected: valid numbered and timestamp-first SRT remains accepted; malformed and non-SRT responses fail with the transcription-boundary error; existing parser tests pass unchanged.

- [ ] **Step 5: Commit the transcription validation change**

```powershell
git add -- src/main/services/transcription.ts src/main/services/__tests__/transcription.test.ts
git commit -m "fix: validate 9router transcription as SRT"
```

## Task 3: Extend the loopback mock for transcription

**Files:**

- Modify: `e2e/support/mock-9router.ts`

- [ ] **Step 1: Define mock request records and test a multipart transcription request**

Extend `Mock9router` with `chatRequests` and `transcriptionRequests` arrays. Record the chat model and `stream` value; each transcription record must contain the submitted model, language, `response_format`, and whether a file was attached. Add a focused mock-server test in `e2e/video-translation.spec.ts` that POSTs multipart data and verifies the returned SRT and captured fields:

```ts
expect(mock.transcriptionRequests).toEqual([
  { model: 'e2e-stt-model', language: 'ja', responseFormat: 'srt', hasAudioFile: true }
])
```

Build the request with `FormData` and a small `Blob`; do not use a credential or real audio file.

- [ ] **Step 2: Run the focused Playwright mock test and confirm it fails**

Run:

```powershell
pnpm exec playwright test --config=playwright.config.ts -g "serves deterministic transcriptions"
```

Expected: the test fails because the loopback server currently implements only `/v1/chat/completions`.

- [ ] **Step 3: Implement the loopback transcription route**

Keep the server bound to `127.0.0.1` with an ephemeral port. Add `POST /v1/audio/transcriptions`; read the request body, parse its multipart fields with Node's `Response.formData()`, capture only metadata and file presence, then return a deterministic SRT response with `Content-Type: text/plain; charset=utf-8`. Do not store file bytes in test records or print request bodies. Parse the body using this boundary:

```ts
const contentType = request.headers['content-type']
if (!contentType?.startsWith('multipart/form-data;')) {
  response.writeHead(400).end()
  return
}
const chunks: Buffer[] = []
for await (const chunk of request) {
  chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
}
const form = await new Response(Buffer.concat(chunks), {
  headers: { 'content-type': contentType }
}).formData()
const file = form.get('file')
transcriptionRequests.push({
  model: String(form.get('model') ?? ''),
  language: String(form.get('language') ?? ''),
  responseFormat: String(form.get('response_format') ?? ''),
  hasAudioFile: file instanceof Blob && file.size > 0
})
```

The existing chat route must continue to return the OpenAI-compatible JSON envelope and append `{ model: String(body.model ?? ''), stream: body.stream === true }` to `chatRequests`. Record chat and transcription calls so the Electron scenarios can assert which path ran. Set `Connection: close` on successful responses: with Node 25 on Windows, repeated loopback server tests emitted a libuv shutdown assertion when pooled HTTP connections were left open; explicitly closing the connections made repeated runs clean.

- [ ] **Step 4: Run the mock-server test**

Run:

```powershell
pnpm exec playwright test --config=playwright.config.ts -g "serves deterministic transcriptions"
```

Expected: the transcription mock responds with valid SRT and records the model, `ja`, `srt`, and attached-file flag.

- [ ] **Step 5: Commit the mock-server change**

```powershell
git add -- e2e/support/mock-9router.ts e2e/video-translation.spec.ts
git commit -m "test: mock 9router audio transcription endpoint"
```

## Task 4: Exercise both source paths through Electron

**Files:**

- Modify: `e2e/support/media-fixture.ts`
- Modify: `e2e/video-translation.spec.ts`

- [ ] **Step 1: Add an audio-only fixture test**

Add a general `VideoFixture` interface containing `inputPath` and `outputPath`; update `createSubtitleVideoFixture` to return it and add `createAudioVideoFixture(directory)` to generate a short MKV with a video stream and a synthetic audio stream but no subtitle streams. Use FFmpeg lavfi color and sine sources, map only `0:v:0` and `1:a:0`, encode video as `mpeg4` and audio as `aac`, and return input/output paths. Add an FFprobe assertion proving the fixture has one audio stream and zero subtitle streams.

Do not treat synthetic audio as a transcription-quality test; the local server returns deterministic SRT.

Implement the fixture with the existing helpers and this FFmpeg argument list:

```ts
await execFileAsync('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-f',
  'lavfi',
  '-i',
  'color=c=black:s=64x64:d=2',
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=440:duration=2',
  '-map',
  '0:v:0',
  '-map',
  '1:a:0',
  '-c:v',
  'mpeg4',
  '-c:a',
  'aac',
  '-shortest',
  inputPath
])
```

- [ ] **Step 2: Run the fixture test and verify the media shape**

Run:

```powershell
pnpm exec playwright test --config=playwright.config.ts -g "creates an audio-only video fixture"
```

Expected: FFprobe finds a video and audio stream and no subtitle stream.

- [ ] **Step 3: Add the no-subtitle Electron flow**

Reuse `launchTestApp`, temporary directories, and the isolated profile from the existing E2E. Configure the loopback server's base URL, a fake API key, chat model, and `Speech transcription model` in Connections. In Translate:

1. Select the audio-only fixture and output.
2. Select `Japanese` under `Spoken source language`.
3. Accept the audio consent and start `Transcribe and translate`.
4. Wait for the completed status and probe/extract the output subtitle.
5. Assert the extracted track contains the deterministic chat translation.
6. Assert exactly one transcription and one chat request; assert the transcription record has language `ja`, response format `srt`, the configured STT model, and an attached audio file.

Keep the test's `finally` cleanup ordering consistent with the existing Electron test: close app, close mock, then remove the temporary root.

The source-language interaction should use the current accessible control:

```ts
await page.getByLabel('Spoken source language').click()
await page.getByRole('option', { name: 'Japanese' }).click()
```

- [ ] **Step 4: Strengthen the existing embedded-subtitle flow**

Keep its output assertions. Add a mock request-count assertion proving exactly one chat call and zero transcription calls. This ensures selecting a video with an embedded subtitle continues to bypass STT.

- [ ] **Step 5: Run both Electron processing flows**

Run:

```powershell
pnpm exec playwright test --config=playwright.config.ts -g "translates an embedded subtitle|transcribes and translates an audio-only video"
```

Expected: both flows complete through Electron, IPC, `VideoJobManager`, FFmpeg, and the loopback endpoints; both output files contain the expected translated subtitle.

- [ ] **Step 6: Commit the dual-path integration coverage**

```powershell
git add -- e2e/support/media-fixture.ts e2e/video-translation.spec.ts
git commit -m "test: cover both 9router video processing paths"
```

## Task 5: Run full verification and review safety boundaries

**Files:**

- Review only: `src/main/services/translation.ts`
- Review only: `src/main/services/transcription.ts`
- Review only: `e2e/support/mock-9router.ts`
- Review only: `e2e/video-translation.spec.ts`

- [ ] **Step 1: Run the complete unit suite**

Run:

```powershell
pnpm test
```

Expected: Vitest exits successfully with all tests passing.

- [ ] **Step 2: Run the complete local Electron E2E suite**

Run:

```powershell
pnpm test:e2e
```

Expected: the build succeeds and all Playwright tests pass with FFmpeg/FFprobe available. Confirm tests use only the ephemeral loopback mock and temporary app/media directories.

- [ ] **Step 3: Run type, lint, and production build checks**

Run:

```powershell
pnpm typecheck
pnpm lint
pnpm build
```

Expected: all commands exit successfully without type errors, lint errors, or build failures.

- [ ] **Step 4: Review final diff and safety**

Run:

```powershell
git diff --check
git status --short
```

Confirm no `.env`, `test_credential.md`, user media, raw provider body, API key, or live endpoint was added to the tests or staged changes. Preserve unrelated worktree changes.
