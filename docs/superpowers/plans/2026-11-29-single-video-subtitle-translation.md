# Single-Video Subtitle Translation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Process one local video with an existing text subtitle track and create a new MKV with translated subtitles.

**Architecture:** Electron main owns selected paths, FFmpeg processes, translation requests, and job state. Renderer uses narrow typed IPC for video selection, track/language selection, progress, cancellation, and output reveal. FFmpeg/FFprobe must already be on `PATH`; only subtitle text is sent to 9router.

**Tech Stack:** Electron, TypeScript, React, FFmpeg/FFprobe CLI, Node fetch, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-single-video-subtitle-translation-design.md`

## Global Constraints

- Require FFmpeg and FFprobe to be installed by the user and available on `PATH`.
- Video files are never uploaded to or stored by this app or its services; only subtitle text is sent to 9router for translation.
- The input remains untouched.
- Keep paths, FFmpeg processes, service credentials, and orchestration in Electron main; renderer uses typed, narrow IPC calls.
- Do not implement folder/batch processing, videos without subtitles, speech transcription, bitmap subtitle OCR (PGS/VobSub), manual subtitle editing, knowledge-library retrieval, or remote video storage.
- Keep the original video and audio streams without re-encoding; include the translated subtitle as a soft/selectable track.
- Output MKV regardless of input container; ask before replacing an existing output file.

## Review Focus

- Missing FFmpeg or FFprobe blocks processing with actionable prerequisite guidance, not an app crash (Task 1 test: `reportsMissingMediaTools`).
- No-subtitle and bitmap-only videos are clearly rejected before translation (Task 1 tests: `returnsNoSubtitleStreams`, `marksBitmapSubtitleUnsupported`).
- Non-video media is rejected during inspection (Task 1 test: `rejectsFileWithoutVideoStream`).
- Malformed SRT or subtitle text containing blank lines/timestamp-like text is parsed without cue loss (Task 2 tests: `parsesMultilineCueText`, `rejectsMalformedCueTimestamp`).
- Translation response with missing, duplicated, or unknown cue IDs fails before remux and preserves timing (Task 3 tests: `rejectsMissingCueIds`, `rejectsDuplicateCueIds`, `preservesCueTimestamps`).
- Cancel/failure removes temp artifacts and never overwrites input (Task 4 tests: `cleansTemporaryFilesOnCancel`, `rejectsSourceAsOutput`). Existing output requires confirmation before starting (Task 5 test: `confirmsExistingOutputBeforeStarting`).

## File Structure

- Create `src/shared/video-types.ts` for renderer-safe stream, session, progress, and result types.
- Create `src/main/media/tools.ts`, `probe.ts`, and `subtitles.ts` for PATH checks, metadata inspection, and subtitle extraction/SRT parsing.
- Create `src/main/services/translation.ts` for bounded 9router translation calls and response validation.
- Create `src/main/jobs/video-job-manager.ts` for temporary directories, process orchestration, cancellation, progress, and muxing.
- Create `src/main/ipc/authorize.ts` and its tests for reusable caller/session/stream validation.
- Modify `src/main/index.ts`, `src/preload/index.ts`, and `src/preload/index.d.ts` for validated IPC and typed event APIs.
- Modify `src/renderer/src/App.tsx` and `src/renderer/src/assets/main.css` for the one-video workflow.
- Create `vitest.config.mts` and focused Vitest files under `src/main/**/__tests__`; update `package.json` and `pnpm-lock.yaml` with the test script and Vitest.
- Update `README.md` and `.env.example` with FFmpeg prerequisites and translation settings.

### Task 1: Media Tool Preflight and Video Inspection

**Files:** Create `src/shared/video-types.ts`, `src/main/media/tools.ts`, `src/main/media/probe.ts`, `src/main/media/__tests__/tools.test.ts`, `src/main/media/__tests__/probe.test.ts`, `vitest.config.mts`; modify `package.json`, `pnpm-lock.yaml`.

**Interfaces:** `checkMediaTools(): Promise<{ ffmpeg: boolean; ffprobe: boolean; message?: string }>`; `parseProbeOutput(json: string): VideoInspection`; `probeVideo(filePath: string): Promise<VideoInspection>`. `VideoInspection` contains `hasVideo`, `durationSeconds`, and subtitle streams `{ index: number; language?: string; title?: string; codec: string; kind: 'text' | 'bitmap' | 'unsupported' }`; `index` is FFprobe's global stream index for later FFmpeg mapping. `VideoSessionSummary` is `{ sessionId: string; displayName: string; durationSeconds: number; subtitles: VideoInspection['subtitles'] }` and never includes a path.

- [x] Add Vitest and `pnpm test` (`vitest run`); add failing tests for missing binaries, a video with no subtitle streams, PGS/bitmap codec classification, and media with no video stream.
- [x] Run `pnpm test -- tools.test.ts probe.test.ts` and confirm the named tests fail because the functions are absent.
- [x] Implement PATH checks using `execFile` without a shell; probe JSON using `ffprobe -v error -show_streams -show_format -of json <path>`, then classify it through `parseProbeOutput`.
- [x] Classify supported text codecs (`subrip`, `ass`, `ssa`, `webvtt`, `mov_text`) separately from bitmap codecs (`hdmv_pgs_subtitle`, `dvd_subtitle`, `dvb_subtitle`); keep other codecs unsupported.
- [x] Run `pnpm test -- tools.test.ts probe.test.ts` and `pnpm typecheck`; expect all focused tests and both TS projects to pass.

### Task 2: Subtitle Extraction and SRT Cue Handling

**Files:** Create `src/main/media/subtitles.ts`, `src/main/media/__tests__/subtitles.test.ts`.

**Interfaces:** `buildSubtitleExtractArgs(videoPath: string, globalStreamIndex: number, outputPath: string): string[]`; `extractSubtitle(videoPath: string, globalStreamIndex: number, outputPath: string): Promise<void>`; `parseSrt(input: string): SubtitleCue[]`; `serializeSrt(cues: SubtitleCue[]): string`. `SubtitleCue` is `{ id: number; start: string; end: string; text: string }`.

- [x] Add failing tests for multiline cue text, CRLF input, UTF-8 text, malformed timestamps, round-tripping cues without changing timestamps, and mapping a global stream index with no shell invocation.
- [x] Run the focused subtitle tests and confirm expected failures before implementation.
- [x] Extract the selected global stream index using `-map 0:<globalStreamIndex>` and convert it to SRT; parse cues by timestamp headers and retain all following text lines until the next cue.
- [x] Run `pnpm test -- subtitles.test.ts` and expect all parsing/extraction argument tests to pass.

### Task 3: 9router Cue Translation

**Files:** Create `src/main/services/translation.ts`, `src/main/services/__tests__/translation.test.ts`, `src/main/services/__tests__/config.test.ts`; modify `src/main/services/config.ts`, `.env.example`, and `README.md`.

**Interfaces:** `translateCues(cues: SubtitleCue[], targetLanguage: string, signal: AbortSignal): Promise<SubtitleCue[]>`. Use existing `ServiceConfig` fields `ninerouterBaseUrl`, `ninerouterApiKey`, and `ninerouterModel`.

- [x] Add failing tests for empty language, batching, valid ID mapping, missing/duplicate/unknown response IDs, non-success HTTP responses, cancellation, and the `/v1/models` health-check default.
- [x] Run `pnpm test -- translation.test.ts config.test.ts` and confirm expected failures before implementation.
- [x] Send batches of at most 40 cues to `POST /chat/completions` relative to a base URL ending in `/v1`, with cue IDs and source text; request JSON-only translations and preserve returned IDs. Set the example base URL to end in `/v1` and the default health-check path to `/v1/models`.
- [x] Validate each response has exactly the submitted IDs once each; copy original start/end timestamps and replace only cue text. Never include video/audio data in the request.
- [x] Run `pnpm test -- translation.test.ts config.test.ts`; expect all API-shape, URL, and failure tests to pass.

### Task 4: Local Video Job and Muxing

**Files:** Create `src/main/jobs/video-job-manager.ts`, `src/main/jobs/__tests__/video-job-manager.test.ts`.

**Interfaces:** Main-only `VideoJobManager.start(input: { videoPath: string; streamIndex: number; sourceSubtitleCodecs: string[]; targetLanguage: string; outputPath: string; overwriteAllowed?: boolean }): Promise<{ jobId: string }>`; `cancel(jobId: string): Promise<void>`; `cancelAll(): Promise<void>`; `buildMuxArgs(videoPath, translatedSrtPath, outputPath, sourceSubtitleCodecs, targetLanguage): string[]`. Progress events use `VideoJobEvent = { jobId: string; phase: 'extracting' | 'translating' | 'muxing' | 'completed' | 'failed' | 'cancelled'; percent?: number; outputName?: string; message?: string }`.

- [x] Add failing tests for mux stream-copy mappings and translated SRT language metadata, target-language filename sanitization, cancellation including app shutdown, temp cleanup on success/failure, rejecting source-as-output, and progress phase order.
- [x] Run the focused job tests and confirm expected failures before implementation.
- [x] Create per-job temporary directories and spawn FFmpeg directly without a shell. The manager accepts paths only from main-process IPC handlers and never serializes them to renderer events.
- [x] Extract, translate, write translated SRT, then remux source video/audio/subtitle streams plus the translated subtitle into `<name>.<target-language>.mkv` with stream copy. Convert source `mov_text` subtitles to SRT for Matroska compatibility. Fail if chosen output has the same file identity as the source; test mux mappings and translated track metadata.
- [x] Render to a unique staging file in the destination directory; publish only after FFmpeg succeeds, preserving existing output on failure and honoring only a confirmed overwrite. On cancel or failure, stop child processes, remove staging and job temporary files, and emit one terminal event. Add an `openOutput(jobId)` main-process method that reveals the finished file without returning its path to renderer.
- [x] Run `pnpm test -- video-job-manager.test.ts` and expect all lifecycle tests to pass.

### Task 5: Secure IPC, Renderer Workflow, and Documentation

**Files:** Create `src/main/ipc/__tests__/authorize.test.ts`; modify `src/main/index.ts`, `src/preload/index.ts`, `src/preload/index.d.ts`, `src/renderer/src/App.tsx`, `src/renderer/src/assets/main.css`, `README.md`, `.env.example`.

**Interfaces:** Preload exposes `selectVideo(): Promise<VideoSessionSummary | null>`, `chooseOutput(sessionId, targetLanguage): Promise<{ outputId: string; outputName: string } | null>`, `startTranslation(input: { sessionId: string; streamIndex: number; targetLanguage: string; outputId: string }): Promise<{ jobId: string }>`, `cancelTranslation(jobId)`, `openOutput(jobId)`, and `onVideoJobEvent(callback): unsubscribe`. `chooseOutput` uses a save dialog prefilled with `<source-name>.<target-language>.mkv`; selected absolute paths remain in main. Renderer receives only safe names and metadata.

- [x] Add failing `allowsMainFrameCaller` and `rejectsSubframeCaller` tests for `assertMainFrame(senderFrame, mainFrame): void`; add validation tests that reject unknown sessions, bitmap/unsupported stream indices, and output IDs owned by another session.
- [x] Run the authorization tests and confirm the subframe and invalid selection cases fail before implementation.
- [x] Register each IPC handler with main-frame validation; use Electron open/save dialogs. Store selected video paths in a main-only map keyed by `sessionId` and chosen output paths in a main-only map keyed by `outputId`; resolve them before calling `VideoJobManager.start`. A canceled dialog returns `null` without creating a job.
- [x] Confirm an existing selected output with Electron's native dialog before starting; add `confirmsExistingOutputBeforeStarting` and `cancelledDialogDoesNotStartJob` tests. If confirmed, pass the output to the manager; if canceled, retain it unchanged.
- [x] Build UI states for tool prerequisite failure, select video, choose supported subtitle track, enter target language, choose destination in the output save dialog, confirm 9router disclosure, progress/cancel, and completion/reveal output.
- [x] Render actionable errors for no text subtitles, bitmap-only subtitles, missing tools, translation/network errors, mux errors, and cancellation; never display raw service bodies or filesystem paths.
- [x] Document Stage 1 scope, PATH prerequisites, `.env` values, local-only video handling, and that subtitle text is sent to 9router.
- [x] Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm build`; manually process one small text-subtitle video and check no-subtitle, missing-tool, and cancellation cases.

## Handoff Notes

- Work in the current checkout; do not create a Git worktree. Do not add a co-author to commits.
- Use the user's current supported OS targets during PATH validation. Do not add binary packaging or a binary-download installer.
- This plan deliberately does not connect PostgreSQL or Qdrant to the translation request; Stage 1 has RAG disabled per `note.md`.
