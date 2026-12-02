# Timestamped Transcription Response Compatibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Convert 9router's JSON-wrapped `MM:SS text` transcript into valid SRT cues using the next timestamp and the source video's duration.

**Architecture:** Add a pure timed-transcript parser beside the existing SRT parser, then teach the main-process transcription service to extract the known JSON `text` field and pass it through that parser. Carry the probed video duration through single and batch job inputs; leave valid SRT handling and all renderer/preload interfaces unchanged.

**Tech Stack:** Electron main process, TypeScript, Vitest, Playwright, FFmpeg/FFprobe, loopback mock 9router.

---

## File map

- `src/main/media/subtitles.ts` — add a pure parser that converts `MM:SS text` lines into `SubtitleCue[]`.
- `src/main/media/__tests__/subtitles.test.ts` — cover successful cue timing and invalid line/timing boundaries.
- `src/main/services/transcription.ts` — decode JSON `{ "text": string }` responses and serialize the parsed cues as SRT; preserve the existing valid-SRT path.
- `src/main/services/__tests__/transcription.test.ts` — test the JSON response contract and keep SRT, unsupported response, and failure cases covered.
- `src/main/jobs/video-job-manager.ts` — require the inspected duration in `VideoJobInput`, validate it for audio jobs, and pass it to the transcription dependency.
- `src/main/index.ts` — pass `video.inspection.durationSeconds` for single and batch jobs.
- `src/main/jobs/__tests__/video-job-manager.test.ts` — verify duration propagation and audio-duration validation; update job input fixtures.
- `src/main/jobs/__tests__/batch-queue.test.ts` — update queued `VideoJobInput` fixtures with duration.
- `e2e/support/mock-9router.ts` — return the observed JSON-wrapped timestamped transcript from the loopback STT endpoint.
- `e2e/video-translation.spec.ts` — verify the audio-only video flow produces source and translated subtitle tracks with the expected derived intervals.

## Task 1: Add a pure parser for timestamped transcript lines

**Files:**

- Modify: `src/main/media/subtitles.ts`
- Test: `src/main/media/__tests__/subtitles.test.ts`

- [x] **Step 1: Add a passing-shape test before implementing the parser**

Add `parseTimestampedTranscript` to the test import and add this case:

```ts
it('converts start-only transcript lines into adjacent SRT cue intervals', () => {
  expect(parseTimestampedTranscript('00:00 こんにちは\n00:05 二番目\n00:06 最後', 10)).toEqual([
    { id: 1, start: '00:00:00,000', end: '00:00:05,000', text: 'こんにちは' },
    { id: 2, start: '00:00:05,000', end: '00:00:06,000', text: '二番目' },
    { id: 3, start: '00:00:06,000', end: '00:00:10,000', text: '最後' }
  ])
})
```

- [x] **Step 2: Run the focused test and confirm it fails because the export is missing**

Run: `pnpm exec vitest run src/main/media/__tests__/subtitles.test.ts`

Expected: FAIL because `parseTimestampedTranscript` is not exported yet.

- [x] **Step 3: Implement timestamp conversion**

Add the following function and private formatter to `src/main/media/subtitles.ts`. Keep `parseSrt` and `serializeSrt` behavior unchanged.

```ts
function formatSrtTimestamp(milliseconds: number): string {
  const hours = Math.floor(milliseconds / 3_600_000)
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000)
  const seconds = Math.floor((milliseconds % 60_000) / 1_000)
  const remainder = milliseconds % 1_000
  const twoDigits = (value: number): string => String(value).padStart(2, '0')

  return `${twoDigits(hours)}:${twoDigits(minutes)}:${twoDigits(seconds)},${String(remainder).padStart(3, '0')}`
}

export function parseTimestampedTranscript(input: string, durationSeconds: number): SubtitleCue[] {
  const durationMs = Math.round(durationSeconds * 1_000)
  if (!Number.isSafeInteger(durationMs) || durationMs <= 0) {
    throw new Error('Invalid timestamped transcription duration.')
  }

  const lines = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (!lines.length) throw new Error('Timestamped transcription contains no cues.')

  const entries = lines.map((line) => {
    const match = /^(\d+):([0-5]\d)\s+(.+)$/.exec(line)
    if (!match) throw new Error('Invalid timestamped transcription line.')
    const startMs = (Number(match[1]) * 60 + Number(match[2])) * 1_000
    if (!Number.isSafeInteger(startMs) || startMs >= durationMs) {
      throw new Error('Timestamped transcription starts outside the video duration.')
    }
    return { startMs, text: match[3].trim() }
  })

  for (let index = 1; index < entries.length; index += 1) {
    if (entries[index].startMs <= entries[index - 1].startMs) {
      throw new Error('Timestamped transcription timestamps must increase.')
    }
  }

  return entries.map((entry, index) => {
    const endMs = entries[index + 1]?.startMs ?? durationMs
    if (endMs <= entry.startMs) throw new Error('Invalid timestamped transcription interval.')
    return {
      id: index + 1,
      start: formatSrtTimestamp(entry.startMs),
      end: formatSrtTimestamp(endMs),
      text: entry.text
    }
  })
}
```

- [x] **Step 4: Add rejection tests for malformed and ambiguous timing**

Add these cases to `src/main/media/__tests__/subtitles.test.ts`:

```ts
it.each([
  { label: 'malformed timestamp', input: '00:xx text', duration: 10 },
  { label: 'missing cue text', input: '00:00', duration: 10 },
  { label: 'duplicate start', input: '00:00 first\n00:00 second', duration: 10 },
  { label: 'decreasing starts', input: '00:02 first\n00:01 second', duration: 10 },
  { label: 'start at video end', input: '00:02 last', duration: 2 },
  { label: 'zero duration', input: '00:00 line', duration: 0 },
  { label: 'non-finite duration', input: '00:00 line', duration: Number.NaN }
])('rejects $label', ({ input, duration }) => {
  expect(() => parseTimestampedTranscript(input, duration)).toThrow()
})
```

Also retain the existing SRT parser tests unchanged.

- [x] **Step 5: Run the subtitle parser tests**

Run: `pnpm exec vitest run src/main/media/__tests__/subtitles.test.ts`

Expected: PASS for timestamp conversion, all invalid cases, and existing SRT tests.

- [x] **Step 6: Commit the parser**

```powershell
git add -- src/main/media/subtitles.ts src/main/media/__tests__/subtitles.test.ts
git commit -m "feat: parse timestamped transcription text"
```

## Task 2: Thread video duration through transcription jobs

**Files:**

- Modify: `src/main/jobs/video-job-manager.ts`
- Modify: `src/main/index.ts`
- Modify: `src/main/services/transcription.ts`
- Test: `src/main/jobs/__tests__/video-job-manager.test.ts`
- Test: `src/main/jobs/__tests__/batch-queue.test.ts`
- Test: `src/main/services/__tests__/transcription.test.ts`

- [x] **Step 1: Update job-input tests to include duration**

Add `durationSeconds: 2` to every `VideoJobInput` object in `video-job-manager.test.ts` and the queue fixture in `batch-queue.test.ts`. Update the existing audio-job test's injected function to accept the new arguments and assert the value:

```ts
transcribeAudio: async (_settings, path, language, durationSeconds, signal) => {
  expect(durationSeconds).toBe(2)
  expect(signal).toBeInstanceOf(AbortSignal)
  calls.push(`transcribe:${language}`)
  expect(path).toBe(audioPath)
  return '1\n00:00:00,000 --> 00:00:01,000\nHello\n'
}
```

Add a test that starts an audio job with `durationSeconds: 0` and verifies `start` rejects with `Invalid audio transcription duration.` before extraction or transcription runs.

- [x] **Step 2: Run the focused job tests to verify the new assertion fails**

Run: `pnpm exec vitest run src/main/jobs/__tests__/video-job-manager.test.ts src/main/jobs/__tests__/batch-queue.test.ts`

Expected: FAIL because `VideoJobInput` and the transcription dependency do not yet carry duration.

- [x] **Step 3: Require duration in the job input and pass it to transcription**

In `src/main/jobs/video-job-manager.ts`, add `durationSeconds: number` to `VideoJobInput` and add a `durationSeconds: number` parameter before `signal` to `TranscribeAudio`. Reject non-finite or non-positive duration for audio jobs in `start`, then pass the value through:

```ts
if (
  input.source.kind === 'audio' &&
  (!Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0)
) {
  throw new Error('Invalid audio transcription duration.')
}
```

```ts
transcript = await this.transcribeAudio(
  this.getConnectionSettings(),
  audioPath,
  input.source.sourceLanguage,
  input.durationSeconds,
  signal
)
```

Update the exported `transcribeAudio` function in `src/main/services/transcription.ts` to accept `_durationSeconds: number` before `signal`; keep its response behavior unchanged in this task. Update existing service-test calls to pass `10` before their signals. This keeps the default service dependency and its callers type-safe while the JSON conversion is added in Task 3.

- [x] **Step 4: Populate duration for both production job constructors**

In `src/main/index.ts`, add `durationSeconds: video.inspection.durationSeconds` to the `VideoJobInput` objects created for the batch queue and single-video start.

- [x] **Step 5: Run the focused tests and main-process typecheck**

Run:

```powershell
pnpm exec vitest run src/main/jobs/__tests__/video-job-manager.test.ts src/main/jobs/__tests__/batch-queue.test.ts src/main/services/__tests__/transcription.test.ts
pnpm run typecheck:node
```

Expected: PASS; audio transcription receives the selected video's duration, invalid audio duration is rejected, queued jobs retain their duration, and the transcription service API remains type-safe.

- [x] **Step 6: Commit duration propagation**

```powershell
git add -- src/main/jobs/video-job-manager.ts src/main/index.ts src/main/services/transcription.ts src/main/services/__tests__/transcription.test.ts src/main/jobs/__tests__/video-job-manager.test.ts src/main/jobs/__tests__/batch-queue.test.ts
git commit -m "feat: pass video duration to transcription jobs"
```

## Task 3: Decode the JSON transcript and keep SRT compatibility

**Files:**

- Modify: `src/main/services/transcription.ts`
- Test: `src/main/services/__tests__/transcription.test.ts`
- Modify: `src/main/jobs/video-job-manager.ts`
- Modify: `src/main/jobs/__tests__/video-job-manager.test.ts`

- [x] **Step 1: Add service tests for the observed JSON contract**

Add a test using `application/json` with the exact envelope shape and a two-second duration:

```ts
it('converts JSON timestamped text into SRT using the video duration', async () => {
  await createAudioFile()
  globalThis.fetch = vi.fn(
    async () =>
      new Response(JSON.stringify({ text: '00:00 こんにちは\n00:01 さようなら' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
  ) as typeof fetch

  await expect(
    transcribeAudio(connectionSettings, audioPath, 'ja', 2, new AbortController().signal)
  ).resolves.toBe(
    '1\n00:00:00,000 --> 00:00:01,000\nこんにちは\n\n2\n00:00:01,000 --> 00:00:02,000\nさようなら\n'
  )
})
```

Add cases for invalid JSON, a missing/non-string `text`, and timestamp lines rejected by `parseTimestampedTranscript`. Ensure each invalid response still rejects with `9router returned an invalid SRT transcription.` and saves the raw body to the existing debug file.

- [x] **Step 2: Run the transcription service tests and confirm the new case fails**

Run: `pnpm exec vitest run src/main/services/__tests__/transcription.test.ts`

Expected: FAIL because successful JSON responses are currently rejected.

- [x] **Step 3: Add JSON-envelope decoding to the transcription service**

Use the already-added `durationSeconds` parameter, import `parseTimestampedTranscript`, and keep the current event-stream and response-size checks. Replace the unconditional JSON rejection with this branch after reading the response body:

```ts
if (contentType && isJsonContentType(contentType)) {
  try {
    const payload: unknown = JSON.parse(body)
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('text' in payload) ||
      typeof payload.text !== 'string'
    ) {
      throw new Error('Transcription JSON must contain a string text field.')
    }
    const cues = parseTimestampedTranscript(payload.text, durationSeconds)
    return serializeSrt(cues)
  } catch (error) {
    await saveResponseForDebug(body)
    throw new Error('9router returned an invalid SRT transcription.', { cause: error })
  }
}
```

Keep the existing plain-text `parseSrt(body)` path after this branch. Continue rejecting empty, SSE, and unsupported bodies, and do not log the decoded transcript.

- [x] **Step 4: Update transcription test call sites and retain existing format coverage**

Keep the existing request-field assertions and valid-SRT normalization test unchanged in meaning. Add a regression assertion that an arbitrary JSON object without a string `text` field is rejected.

- [x] **Step 5: Run the transcription and job tests**

Run: `pnpm exec vitest run src/main/services/__tests__/transcription.test.ts src/main/jobs/__tests__/video-job-manager.test.ts`

Expected: PASS for the JSON adapter, raw SRT responses, malformed inputs, HTTP errors, cancellation, and job duration propagation.

- [x] **Step 6: Commit the JSON adapter**

```powershell
git add -- src/main/services/transcription.ts src/main/services/__tests__/transcription.test.ts src/main/jobs/video-job-manager.ts src/main/jobs/__tests__/video-job-manager.test.ts
git commit -m "feat: accept timed JSON transcription responses"
```

## Task 4: Exercise the response through the loopback Electron flow

**Files:**

- Modify: `e2e/support/mock-9router.ts`
- Modify: `e2e/video-translation.spec.ts`

- [x] **Step 1: Change the loopback STT response to the observed format**

In `mock-9router.ts`, keep the request validation and request recording. For a valid `response_format=srt` request, return:

```ts
response
  .writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
  .end(JSON.stringify({ text: '00:00 こんにちは\n00:01 さようなら' }))
```

The generated fixture is about two seconds long. AAC/container padding can make FFprobe report a duration slightly above `00:00:02,000`; compare the cue end against the exact FFprobe `format.duration` rounded to milliseconds.

- [x] **Step 2: Assert JSON at the mock boundary**

In the `serves deterministic transcriptions from loopback` test, assert the response JSON equals:

```ts
{
  text: '00:00 こんにちは\n00:01 さようなら'
}
```

Keep the existing assertions for model, language, response format, and uploaded audio.

- [x] **Step 3: Assert converted source timing in the audio-only Electron flow**

In `transcribes and translates an audio-only video`, extract subtitle stream `0:s:0` from the generated output to a temporary SRT file:

```ts
const sourceSrtPath = join(root, 'source-transcript.srt')
await execFileAsync('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-i',
  fixture.outputPath,
  '-map',
  '0:s:0',
  '-c:s',
  'srt',
  sourceSrtPath
])
```

Then assert the second cue starts at `00:00:01,000`, contains `さようなら`, and its final end timestamp equals the fixture's FFprobe `format.duration` rounded to milliseconds. The SRT mux round-trip may append a middle-dot marker to cue text, so check the transcript content with `toContain` rather than exact text equality.

```text
1
00:00:00,000 --> 00:00:01,000
こんにちは

2
00:00:01,000 --> 00:00:02,000
さようなら
```

Keep the existing translated-track assertion and mock request assertions. This proves response decoding, duration propagation, translation, and muxing work together without calling live 9router.

- [x] **Step 4: Run the targeted Electron integration test**

Run:

```powershell
pnpm build
pnpm exec playwright test --config=playwright.config.ts --grep "transcribes and translates an audio-only video|serves deterministic transcriptions from loopback"
```

Expected: PASS; the source track has adjacent cue intervals ending at video duration, and the translated track is present.

- [x] **Step 5: Commit the loopback integration coverage**

```powershell
git add -- e2e/support/mock-9router.ts e2e/video-translation.spec.ts
git commit -m "test: cover timed JSON transcription in Electron"
```

## Task 5: Run the complete verification suite

**Files:** No additional files.

- [x] **Step 1: Run all unit and component tests**

Run: `pnpm test`

Expected: PASS.

- [x] **Step 2: Run lint**

Run: `pnpm lint`

Expected: PASS with no lint errors.

- [x] **Step 3: Run typecheck and production build**

Run: `pnpm build`

Expected: PASS; `pnpm build` runs the main, renderer, and E2E TypeScript checks before producing the application build.

- [x] **Step 4: Run the complete Electron E2E suite**

Run: `pnpm test:e2e`

Expected: PASS, including the loopback JSON-transcription case. All HTTP traffic remains on `127.0.0.1`; no live API key or provider request is used.

- [x] **Step 5: Check the final diff**

Run: `git diff --check`

Expected: no whitespace errors.
