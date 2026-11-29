# Stage 2 Single-Video Audio Transcription Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extend the single-video workflow to transcribe videos without supported text subtitles through 9router and return a local MKV containing source and translated subtitle tracks.

**Architecture:** FFprobe exposes audio stream metadata to the renderer. If a supported text subtitle exists, retain the Stage 1 flow. Otherwise, the user selects an audio track and ISO-639-1 spoken language, then the main process extracts a temporary MP3, obtains timed SRT from 9router, translates it using the existing cue service, and muxes source and translated SRT tracks. Delete temporary audio immediately when transcription settles.

**Tech Stack:** Electron 44 / Node 24, TypeScript, React, FFmpeg/FFprobe CLI, native `fetch`/`FormData`/`Blob`, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-single-video-audio-transcription-design.md`

## Global Constraints

- Require FFmpeg and FFprobe to be installed by the user and available on `PATH`.
- Keep video local. Upload extracted audio only after explicit consent, and delete the temporary audio as soon as the transcription request settles.
- Keep source transcript SRT and translated SRT only in job temp storage until mux cleanup.
- Use one complete audio upload per video; do not add chunking, automatic retries, RAG, object storage, or batch processing.
- `NINEROUTER_BASE_URL` ends in `/v1`; use `NINEROUTER_STT_MODEL` for transcription and the existing `NINEROUTER_MODEL` for translation.
- Keep filesystem paths, API credentials, FFmpeg processes, and service requests in Electron main; renderer receives safe metadata only.
- Preserve source video/audio and existing subtitle streams; output MKV with selectable source transcript and translated subtitle tracks for audio-transcription jobs.
- Keep the source untouched, write to a unique staging file, and require explicit confirmation before replacing an existing output.

## Review Focus

- Multiple audio streams use the exact user-selected global FFprobe index (Task 1 and Task 2 tests: `findsAudioByGlobalStreamIndex`, `mapsSelectedAudioStream`); missing audio disables transcription with a clear message (Task 1: `returnsNoAudioStreams`).
- Bitmap-only or unsupported subtitles take the transcription branch while supported text subtitles retain Stage 1 and never invoke STT (Task 5: `routesToAudioOnlyWhenNoSupportedTextSubtitle`).
- STT configuration missing does not block Stage 1; it blocks only the audio-transcription path with an actionable setup error (Task 3: `requiresSttModelForTranscription`).
- Empty or malformed SRT, unsupported model/upload responses, and oversized service responses stop before translation/mux (Task 3: `rejectsMalformedOrEmptyTranscriptSrt`, `rejectsHttpFailureWithoutRawBody`, `rejectsOversizedSrtResponse`).
- Cancellation, request failure, and success all delete extracted audio immediately, and mux failure/cancellation preserves source and prior destination (Task 4: `deletesAudioAfterEveryTranscriptionOutcome`, `preservesOutputOnMuxFailure`).

## File Structure

- Extend `src/shared/video-types.ts` with audio stream metadata, source-mode request types, and transcription progress phases.
- Extend `src/main/media/probe.ts` and its tests to parse audio stream metadata and global indexes.
- Create `src/main/media/audio.ts` and tests for selected-track MP3 extraction.
- Extend `src/main/ipc/authorize.ts` with validated audio-track selection.
- Extend `src/main/services/config.ts`; create an STT client and its tests under `src/main/services/`; update `.env.example` and `README.md`.
- Extend `src/main/jobs/video-job-manager.ts` and tests for audio transcription and multiple generated SRT tracks.
- Modify `src/main/index.ts`, preload types/bridge, renderer workflow/styles, and IPC tests for the conditional flow and audio consent.

---

### Task 1: Probe and Select Audio Streams

**Files:** Modify `src/shared/video-types.ts`, `src/main/media/probe.ts`, `src/main/media/__tests__/probe.test.ts`, `src/main/ipc/authorize.ts`, `src/main/ipc/__tests__/authorize.test.ts`.

**Interfaces:** Add `AudioStream = { index: number; language?: string; title?: string; codec: string; channels?: number; sampleRate?: number; isDefault: boolean }`. Add `audio: AudioStream[]` to `VideoInspection`. Add `findAudioStream(streams: AudioStream[], index: number): AudioStream`, which returns the matching global stream or throws `Invalid audio stream selection.`

- [ ] **Step 1: Write failing probe tests** named `returnsAudioStreamsWithGlobalIndexes`, `preservesAudioDispositionAndOptionalMetadata`, and `returnsNoAudioStreams`; assert stream order, indexes, language/title, channels/sample rate, default flag, and empty audio array.
- [ ] **Step 2: Run `pnpm test -- probe.test.ts`** and confirm the new audio metadata assertions fail before implementation.
- [ ] **Step 3: Parse FFprobe audio streams** from `codec_type: 'audio'`, preserving global `index`, `codec_name`, tags, channels, `sample_rate`, and `disposition.default`; normalize missing optionals without rejecting valid video files.
- [ ] **Step 4: Write failing authorization tests** named `findsAudioByGlobalStreamIndex` and `rejectsUnknownAudioStream`; assert returned track identity and exact error.
- [ ] **Step 5: Implement `findAudioStream`** in `src/main/ipc/authorize.ts` and export its shared type.
- [ ] **Step 6: Run `pnpm test -- probe.test.ts authorize.test.ts`** and confirm all focused tests pass.
- [ ] **Step 7: Commit** as `feat: inspect selectable audio tracks`.

### Task 2: Extract the Selected Track to Temporary MP3

**Files:** Create `src/main/media/audio.ts`, `src/main/media/__tests__/audio.test.ts`.

**Interfaces:** `buildAudioExtractArgs(videoPath: string, globalStreamIndex: number, outputPath: string): string[]`; `extractAudio(videoPath: string, globalStreamIndex: number, outputPath: string, signal: AbortSignal): Promise<void>`.

- [ ] **Step 1: Write failing tests** named `mapsSelectedAudioStream`, `encodesSpeechAudioAsMonoMp3`, `rejectsInvalidGlobalStreamIndex`, and `passesAbortSignalToFfmpeg`; assert `-map 0:<index>`, `-vn`, mono, 16 kHz, 64 kbps MP3, and signal propagation.
- [ ] **Step 2: Run `pnpm test -- audio.test.ts`** and confirm the new tests fail because the module is absent.
- [ ] **Step 3: Implement audio extraction** with `execFile` argument arrays, `-c:a libmp3lame -ac 1 -ar 16000 -b:a 64k`, no shell, and the passed `AbortSignal`.
- [ ] **Step 4: Run `pnpm test -- audio.test.ts`** and confirm the extraction tests pass.
- [ ] **Step 5: Commit** as `feat: extract selected audio for transcription`.

### Task 3: Configure and Call 9router Speech-to-Text

**Files:** Modify `src/main/services/config.ts`, `src/main/services/__tests__/config.test.ts`; create `src/main/services/transcription.ts`, `src/main/services/__tests__/transcription.test.ts`.

**Interfaces:** Add optional `ninerouterSttModel?: string` to `ServiceConfig`, read `NINEROUTER_STT_MODEL`, and add `transcribeAudio(audioPath: string, sourceLanguage: string, signal: AbortSignal): Promise<string>` returning raw SRT text.

- [ ] **Step 1: Write failing config tests** named `loadsSttModelSeparately` and `allowsMissingSttModelForSubtitleTranslation`; assert the STT model is independent of `NINEROUTER_MODEL` and optional at app startup.
- [ ] **Step 2: Run `pnpm test -- config.test.ts`** and confirm the new configuration assertions fail.
- [ ] **Step 3: Add `NINEROUTER_STT_MODEL` configuration** without changing the Stage 1 9router readiness state.
- [ ] **Step 4: Write failing STT client tests** named `postsMultipartSrtRequest`, `includesSelectedSourceLanguage`, `usesSttModelAndApiKey`, `rejectsMissingSttModelForTranscription`, `rejectsHttpFailureWithoutRawBody`, `rejectsEmptySrtResponse`, `rejectsOversizedSrtResponse`, and `abortsRequestOnCancellation`; mock `fetch` and assert the endpoint is `<base>/audio/transcriptions` and multipart fields include `model`, `file`, `language`, and `response_format=srt`.
- [ ] **Step 5: Implement `transcribeAudio`** with Node 24 `openAsBlob` and native `FormData` to avoid buffering the complete audio file, Bearer authorization, a 15-minute timeout combined with the caller signal, and sanitized errors. Append the file as `audio.mp3` with `audio/mpeg`; do not set multipart `Content-Type` manually. Read at most 25 MiB of response text and reject larger responses.
- [ ] **Step 6: Run `pnpm test -- config.test.ts transcription.test.ts`** and confirm all focused tests pass.
- [ ] **Step 7: Commit** as `feat: add 9router speech transcription client`.

### Task 4: Orchestrate Transcription and Mux Both Tracks

**Files:** Modify `src/main/jobs/video-job-manager.ts`, `src/main/jobs/__tests__/video-job-manager.test.ts`.

**Interfaces:** Define `VideoJobInput` as shared fields `{ videoPath: string; sourceSubtitleCodecs: string[]; targetLanguage: string; outputPath: string; overwriteAllowed?: boolean }` plus a discriminated `source`: `{ kind: 'subtitle'; streamIndex: number }` or `{ kind: 'audio'; streamIndex: number; sourceLanguage: string }`. Extend `VideoJobDependencies` with `extractAudio(videoPath: string, streamIndex: number, outputPath: string, signal: AbortSignal): Promise<void>` and `transcribeAudio(audioPath: string, sourceLanguage: string, signal: AbortSignal): Promise<string>`. Generalize mux inputs to `GeneratedSubtitleTrack = { path: string; title: string; language?: string }[]`, and `buildMuxArgs(videoPath: string, tracks: GeneratedSubtitleTrack[], outputPath: string, sourceSubtitleCodecs: string[]): string[]`.

- [ ] **Step 1: Write failing mux tests** named `mapsSourceAndTranslatedTranscriptTracks`, `keepsExistingSubtitleStreams`, `convertsMovTextForMatroska`, and `setsGeneratedTrackTitlesAndLanguages`; assert original subtitle streams precede source transcript and translation, with MKV-compatible codecs.
- [ ] **Step 2: Run `pnpm test -- video-job-manager.test.ts`** and confirm generated two-track mux assertions fail.
- [ ] **Step 3: Generalize mux argument construction** to append one SRT input per generated track, map each input once, preserve source video/audio/chapters/metadata and source subtitle streams, convert source `mov_text` as in Stage 1, and set generated track titles/languages.
- [ ] **Step 4: Write failing lifecycle tests** named `transcribesSelectedAudioThenTranslates`, `rejectsMalformedOrEmptyTranscriptSrt`, `deletesAudioAfterEveryTranscriptionOutcome`, `emitsTranscribingProgress`, `doesNotInvokeSttForSubtitleSource`, `cleansAllArtifactsOnCancel`, and `rejectsSourceHardLinkAsOutput`; assert operation order, SRT validation, immediate audio removal after STT settles (before cue parsing/translation), no STT on Stage 1 jobs, one terminal event, and source/destination preservation.
- [ ] **Step 5: Implement the audio source path**: extract selected stream into the job temp directory; call `transcribeAudio`; delete the MP3 in a scoped `finally` immediately when that request settles; parse and validate returned SRT only after audio deletion; reject empty cues; translate cues with the existing translation dependency; write source and translated SRTs; mux both as generated tracks. Preserve the existing subtitle-source path using one translated track.
- [ ] **Step 6: Extend `VideoJobPhase`** with `extracting-audio` and `transcribing`; emit those phases only for audio-source jobs.
- [ ] **Step 7: Run job tests** and confirm cancellation/failure removes both job temp files and staged output, does not modify the source, and preserves prior output on mux failure.
- [ ] **Step 8: Commit** as `feat: orchestrate audio transcription subtitle jobs`.

### Task 5: Add Validated IPC and the Conditional Renderer Flow

**Files:** Modify `src/main/index.ts`, `src/preload/index.ts`, `src/preload/index.d.ts`, `src/renderer/src/App.tsx`, `src/renderer/src/assets/main.css`; modify `src/main/ipc/__tests__/authorize.test.ts` and relevant UI/IPC tests.

**Interfaces:** Add a discriminated `startTranslation` request using `{ sessionId; targetLanguage; outputId; audioConsent: boolean; source: { kind: 'subtitle'; streamIndex } | { kind: 'audio'; streamIndex; sourceLanguage } }`. Video selection summary includes safe audio metadata. Main validates source mode against stored session inspection, requires `audioConsent === true` for audio mode, validates a two-letter ISO-639-1 source language, and consumes an output ID before awaiting job startup.

- [ ] **Step 1: Write failing tests** named `routesToAudioOnlyWhenNoSupportedTextSubtitle`, `rejectsAudioTrackFromAnotherSession`, `requiresValidIso6391SourceLanguage`, `requiresAudioConsentBeforeStarting`, and `consumesOutputIdBeforeAsyncStart`; use extracted pure authorization/selection helpers where needed.
- [ ] **Step 2: Run the focused IPC tests** and confirm these routing and validation cases fail.
- [ ] **Step 3: Implement main-process routing**: retain the Stage 1 subtitle path if any supported text track exists; otherwise require a valid selected audio track and ISO-639-1 source language, verify STT configuration, and start the audio-source job. Keep all paths in main.
- [ ] **Step 4: Extend the typed preload bridge** for audio metadata, discriminated source requests, and new progress phases without exposing filesystem access.
- [ ] **Step 5: Add renderer controls**: show subtitle selection for videos with supported text tracks; otherwise show audio-track and required source-language selectors. Show a distinct explicit audio disclosure/consent stating audio is sent to 9router and the temporary file is deleted after transcription. Keep the existing subtitle-text consent for Stage 1.
- [ ] **Step 6: Cover progress, cancel, error, and output states** for extraction, transcription, translation, mux, and completion; require an explicit `audioConsent: true` in audio-mode IPC, do not display paths/raw bodies/credentials, and keep output identity/overwrite protections.
- [ ] **Step 7: Run `pnpm test -- authorize.test.ts` and `pnpm typecheck`**; confirm validation tests pass and both TypeScript projects typecheck.
- [ ] **Step 8: Commit** as `feat: add audio transcription workflow UI`.

### Task 6: Document Stage 2 and Verify the Full Workflow

**Files:** Modify `README.md`, `.env.example`; update only the Stage 2 handoff as needed.

- [ ] **Step 1: Update `.env.example`** with `NINEROUTER_STT_MODEL` while retaining the separate translation model setting.
- [ ] **Step 2: Update README** for supported-subtitle and audio-transcription paths, source/audio track selection, explicit audio upload disclosure, temporary MP3 deletion timing, the selectable source transcript plus translated subtitle result, and continued absence of RAG/object storage/batch processing.
- [ ] **Step 3: Run the full verification set**: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check`; confirm all pass.
- [ ] **Step 4: Run a synthetic FFmpeg fixture** that extracts one chosen audio stream and remuxes two generated SRT tracks; probe the output to confirm video, audio, source transcript, and translated subtitle streams.
- [ ] **Step 5: Commit** as `docs: describe stage 2 audio transcription`.

## Handoff Notes

- Work in the current checkout; do not create a Git worktree. Do not add a co-author to commits.
- A real authenticated 9router call requires the user's `.env`; use mocked HTTP responses for automated tests and do not print credentials.
- 9router's documented STT endpoint is `POST /v1/audio/transcriptions`, multipart fields include model/file/language/response_format, and SRT is a supported response format: https://github.com/decolua/9router/blob/master/skills/9router-stt/SKILL.md.
- Electron 44 embeds Node 24, which supports `openAsBlob`; see https://nodejs.org/api/fs.html#fsopenasblobpath-options and https://www.electronjs.org/blog/electron-44-0.
