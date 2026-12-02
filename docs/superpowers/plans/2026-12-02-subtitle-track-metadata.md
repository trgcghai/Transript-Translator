# Subtitle Track Metadata Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every subtitle stream in an output MKV a canonical language-and-codec title and matching language metadata.

**Architecture:** Add a small main-process helper to normalize FFprobe language tags and resolve target-language names to the app's canonical keys. Pass authoritative source subtitle descriptors from the main process into the video job, then have the mux argument builder set `title` and `language` metadata for retained and generated tracks without changing their order or payload.

**Tech Stack:** TypeScript, Electron main process, FFprobe/FFmpeg, Vitest, pnpm.

---

## File map

- Create `src/main/media/subtitle-metadata.ts` for language-tag normalization and target-language-name lookup.
- Create `src/main/media/__tests__/subtitle-metadata.test.ts` for canonical language-code and unknown-language cases.
- Modify `src/main/jobs/video-job-manager.ts` to accept full source subtitle descriptors, label every output subtitle stream, and give generated transcript/translation tracks canonical language keys.
- Modify `src/main/jobs/__tests__/video-job-manager.test.ts` to verify FFmpeg metadata arguments and audio-transcription track labels.
- Modify `src/main/index.ts` to pass main-owned FFprobe subtitle descriptors into single and batch video jobs.
- Modify `src/main/jobs/__tests__/batch-queue.test.ts` and other `VideoJobInput` fixtures in `video-job-manager.test.ts` to use source descriptors instead of codec-name arrays.
- Do not change `BatchVideoSelection.sourceSubtitleCodecs`: it is a separate renderer-to-main request shape, while job metadata must come from the main process's stored inspection.
- Use `docs/superpowers/specs/2026-12-02-subtitle-track-metadata-design.md` as the behavioral contract.

### Task 1: Normalize subtitle language keys

**Files:**

- Create: `src/main/media/__tests__/subtitle-metadata.test.ts`
- Create: `src/main/media/subtitle-metadata.ts`

- [ ] **Step 1: Write tests for two-letter, three-letter, unknown, and target-name inputs**

Create the test file with:

```ts
import { describe, expect, it } from 'vitest'
import { languageKeyFromTargetName, normalizeSubtitleLanguage } from '../subtitle-metadata'

describe('normalizeSubtitleLanguage', () => {
  it.each([
    ['en', 'en'],
    ['eng', 'en'],
    ['jpn', 'ja'],
    ['chi', 'zh'],
    ['zho', 'zh'],
    ['XX', 'und'],
    [undefined, 'und']
  ])('normalizes %s to %s', (value, expected) => {
    expect(normalizeSubtitleLanguage(value)).toBe(expected)
  })
})

describe('languageKeyFromTargetName', () => {
  it('resolves a target-language display name to its canonical key', () => {
    expect(languageKeyFromTargetName('Japanese')).toBe('ja')
  })

  it('rejects a target language that is not in the app language options', () => {
    expect(() => languageKeyFromTargetName('Unknown language')).toThrow(
      'Unsupported target language for subtitles.'
    )
  })
})
```

- [ ] **Step 2: Run the new focused tests and confirm they fail because the helper is missing**

Run: `pnpm exec vitest run src/main/media/__tests__/subtitle-metadata.test.ts`

Expected: Vitest reports that `../subtitle-metadata` cannot be resolved.

- [ ] **Step 3: Implement the canonical language helpers**

Create `src/main/media/subtitle-metadata.ts`:

```ts
import { sourceLanguageOptions } from '../../shared/video-types'

const supportedLanguageKeys = new Set<string>(sourceLanguageOptions.map(({ code }) => code))
const iso639ThreeLetterAliases = new Map<string, string>([
  ['ara', 'ar'],
  ['chi', 'zh'],
  ['zho', 'zh'],
  ['dut', 'nl'],
  ['nld', 'nl'],
  ['eng', 'en'],
  ['fre', 'fr'],
  ['fra', 'fr'],
  ['ger', 'de'],
  ['deu', 'de'],
  ['hin', 'hi'],
  ['ind', 'id'],
  ['ita', 'it'],
  ['jpn', 'ja'],
  ['kor', 'ko'],
  ['may', 'ms'],
  ['msa', 'ms'],
  ['pol', 'pl'],
  ['por', 'pt'],
  ['rus', 'ru'],
  ['spa', 'es'],
  ['swe', 'sv'],
  ['tha', 'th'],
  ['tur', 'tr'],
  ['ukr', 'uk'],
  ['vie', 'vi']
])

export function normalizeSubtitleLanguage(language?: string): string {
  const key = language?.trim().toLowerCase()
  if (!key) return 'und'
  if (supportedLanguageKeys.has(key)) return key
  return iso639ThreeLetterAliases.get(key) ?? 'und'
}

export function languageKeyFromTargetName(targetLanguage: string): string {
  const key = targetLanguage.trim().toLowerCase()
  const option = sourceLanguageOptions.find(({ name }) => name.toLowerCase() === key)
  if (!option) throw new Error('Unsupported target language for subtitles.')
  return option.code
}
```

- [ ] **Step 4: Run the helper tests and confirm they pass**

Run: `pnpm exec vitest run src/main/media/__tests__/subtitle-metadata.test.ts`

Expected: all normalization and target-name tests pass.

### Task 2: Add failing mux metadata regression tests

**Files:**

- Modify: `src/main/jobs/__tests__/video-job-manager.test.ts`

- [ ] **Step 1: Add a regression test for missing metadata on a retained original subtitle**

Before changing the `buildMuxArgs` signature, add this test using the current codec-array argument. This verifies the actual defect: the muxer currently keeps the source track but adds no language or title metadata to it.

```ts
const args = buildMuxArgs(
  'input.mp4',
  [{ path: 'translated.srt', title: 'fr - subrip', language: 'fr' }],
  'output.mkv',
  ['ass']
)

expect(args).toContain('title=und - ass')
expect(args).toContain('language=und')
```

- [ ] **Step 2: Update the audio-transcription job test to expect canonical generated-track labels**

In the existing test that inspects the `runProcess` mux arguments for the audio-source job, replace the old assertions:

```ts
expect(muxArgs).toContain('title=Original transcript (en)')
expect(muxArgs).toContain('title=Translated subtitles (French)')
```

with:

```ts
expect(muxArgs).toContain('title=en - subrip')
expect(muxArgs).toContain('language=en')
expect(muxArgs).toContain('title=fr - subrip')
expect(muxArgs).toContain('language=fr')
```

- [ ] **Step 3: Run the focused video-job tests and confirm the new assertions fail for missing metadata**

Run: `pnpm exec vitest run src/main/jobs/__tests__/video-job-manager.test.ts`

Expected: the retained-source test fails because the current mux arguments contain no `title=und - ass` or `language=und`; the audio-source test fails because it still emits the old generated titles and omits the translated track language.

### Task 3: Apply canonical metadata through the video job and mux pipeline

**Files:**

- Modify: `src/main/jobs/video-job-manager.ts`
- Modify: `src/main/index.ts`
- Modify: `src/main/jobs/__tests__/video-job-manager.test.ts`
- Modify: `src/main/jobs/__tests__/batch-queue.test.ts`

- [ ] **Step 1: Change job and generated-track data to carry subtitle metadata**

In `video-job-manager.ts`, import `SubtitleStream` and the helpers from `../media/subtitle-metadata`. Change `VideoJobInput.sourceSubtitleCodecs` to `sourceSubtitles: SubtitleStream[]`. Change generated tracks to:

```ts
export interface GeneratedSubtitleTrack {
  path: string
  language: string
}
```

Update the typed `VideoJobInput` fixtures in `video-job-manager.test.ts` and `batch-queue.test.ts`: replace `sourceSubtitleCodecs: ['ass']` with a descriptor such as `{ index: 2, language: 'en', codec: 'ass', kind: 'text' }`, and replace `sourceSubtitleCodecs: []` with `sourceSubtitles: []`. Update the regression test to use two descriptors (one with `language: 'eng'`, one with no language) and generated tracks with `{ path, language }`; assert `en - ass`, `und - subrip`, `en - subrip`, and `fr - subrip` titles at their respective subtitle indexes, plus matching language metadata.

- [ ] **Step 2: Pass source subtitle descriptors from main-owned inspection results**

In `src/main/index.ts`, in both single-job creation and batch-job creation, replace:

```ts
sourceSubtitleCodecs: video.inspection.subtitles.map((subtitle) => subtitle.codec)
```

with:

```ts
sourceSubtitles: video.inspection.subtitles
```

Do not take subtitle languages, titles, or codecs from renderer-supplied selection data.

- [ ] **Step 3: Build metadata arguments for retained and generated tracks**

Update `buildMuxArgs` to accept `sourceSubtitles: SubtitleStream[]`. Keep the existing maps and order, convert `mov_text` source tracks to SRT as before, and set each retained source track's language and title. For each generated track, set its codec to SRT and its title to `<normalized language> - subrip`:

```ts
sourceSubtitles.forEach((subtitle, index) => {
  const outputCodec = subtitle.codec === 'mov_text' ? 'subrip' : subtitle.codec.toLowerCase()
  const language = normalizeSubtitleLanguage(subtitle.language)
  if (subtitle.codec === 'mov_text') args.push(`-c:s:${index}`, 'srt')
  args.push(
    `-metadata:s:s:${index}`,
    `title=${sanitizeMetadata(`${language} - ${outputCodec}`)}`,
    `-metadata:s:s:${index}`,
    `language=${language}`
  )
})
tracks.forEach((track, index) => {
  const subtitleIndex = sourceSubtitles.length + index
  const language = normalizeSubtitleLanguage(track.language)
  args.push(
    `-c:s:${subtitleIndex}`,
    'srt',
    `-metadata:s:s:${subtitleIndex}`,
    `title=${language} - subrip`,
    `-metadata:s:s:${subtitleIndex}`,
    `language=${language}`
  )
})
```

Retain the existing `sanitizeMetadata` helper for source-track titles.

- [ ] **Step 4: Give generated transcript and translated tracks canonical language keys**

When adding the audio-derived original transcript, set `language` to `input.source.sourceLanguage`. When adding the translated SRT track, use `languageKeyFromTargetName(input.targetLanguage)` instead of writing a display-name title. Pass `input.sourceSubtitles` to `buildMuxArgs`.

- [ ] **Step 5: Run the focused tests and verify both workflows**

Run: `pnpm exec vitest run src/main/media/__tests__/subtitle-metadata.test.ts src/main/jobs/__tests__/video-job-manager.test.ts src/main/jobs/__tests__/batch-queue.test.ts`

Expected: all focused tests pass. Mux arguments label retained and generated tracks with canonical languages and final codecs; audio transcript and translated tracks use their respective language keys.

### Task 4: Run full verification and commit

**Files:**

- Verify: `src/main/media/subtitle-metadata.ts`
- Verify: `src/main/jobs/video-job-manager.ts`
- Verify: `src/main/index.ts`
- Verify: associated tests and type fixtures

- [ ] **Step 1: Run the complete test suite**

Run: `pnpm test`

Expected: all Vitest files and tests pass.

- [ ] **Step 2: Run typecheck and lint**

Run: `pnpm typecheck`

Expected: main, renderer, and E2E TypeScript projects pass.

Run: `pnpm lint`

Expected: ESLint completes without errors.

- [ ] **Step 3: Run the production build**

Run: `pnpm build`

Expected: all configured typechecks and the Electron production build complete successfully.

- [ ] **Step 4: Commit the implementation without a co-author trailer**

```powershell
git add src/main/media/subtitle-metadata.ts src/main/media/__tests__/subtitle-metadata.test.ts src/main/jobs/video-job-manager.ts src/main/jobs/__tests__/video-job-manager.test.ts src/main/jobs/__tests__/batch-queue.test.ts src/main/index.ts
git commit -m "fix: label all output subtitle tracks"
```

If FFmpeg and FFprobe are available, also mux a small synthetic MKV and confirm `ffprobe -show_streams -of json` reports the expected titles, language tags, and output codec names.
