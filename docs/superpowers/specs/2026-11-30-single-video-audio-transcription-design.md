# Stage 2: Single-Video Audio Transcription Design

## Intent

Extend the Stage 1 single-video workflow to handle a video without a supported text subtitle track. Let the user choose the source audio track and spoken source language, transcribe that audio through 9router, translate the timed transcript, and return a local MKV with both the original-language transcript and translated subtitles as selectable tracks.

The app extracts audio to a temporary file, uploads that audio to the configured 9router instance for transcription, and deletes the audio file as soon as transcription finishes (also on request failure or cancellation). Video files are not uploaded or stored. No object storage or RAG is involved.

## Goals

- Preserve the existing Stage 1 path whenever a supported text subtitle track is available: select a subtitle track, translate it, and add the translated track.
- If no supported text subtitle track is available, let the user select an audio stream and spoken source language.
- Extract only the selected audio stream with FFmpeg, make one transcription request, and consume timed SRT returned by 9router.
- Translate the transcript using the existing cue translation flow and preserve its timestamps.
- Include the source-language transcript and its translation as separate selectable tracks in the result, while preserving source video, audio, and any original subtitle streams.
- Show a separate disclosure and explicit consent before sending audio to 9router.
- Cancel extraction, transcription, translation, and muxing; clean temporary audio, SRT, and staged output files after success, failure, or cancellation.
- Keep filesystem paths, credentials, media processes, and API calls in Electron main; renderer receives only safe metadata and progress.

## Non-goals

- Batch processing, RAG, PostgreSQL/Qdrant use in translation, local speech recognition, chunked transcription/retries, manual transcript editing, or object storage.
- OCR of bitmap subtitles. If a video has no supported text subtitle track (including bitmap-only inputs), Stage 2 offers audio transcription instead; existing bitmap tracks may remain in the output if FFmpeg can remux them.

## Approaches

1. **One 9router transcription request per video (selected):** Extract the selected audio stream to one temporary MP3, send it as multipart form data with the selected ISO-639-1 source language and `response_format=srt`, then reuse the current SRT parser and translation pipeline. This is the smallest extension and gives both source and translated timed tracks. It depends on the configured 9router/provider accepting the extracted audio size; report a sanitized actionable error if it does not.
2. **Chunked transcription:** Split audio into bounded pieces, transcribe each, offset cue timestamps, and join boundary overlaps. This handles provider limits more gracefully, but adds timing reconciliation and duplicate-cue risks. Defer it until a real deployment needs it.

## User flow and architecture

1. The user selects one video. FFprobe returns video metadata, subtitle streams, and audio streams (global index, language, title, codec, channel count, sample rate, and default disposition when present).
2. If at least one supported text subtitle stream exists, show the Stage 1 subtitle selector and keep the existing text-only disclosure. Otherwise, show an audio-stream selector and a required spoken-source-language selector. A sole audio stream is still shown for confirmation.
3. The user enters the target language, chooses the output path, and sees an explicit disclosure that extracted audio will be sent to 9router for transcription and deleted locally when the transcription request finishes. Do not begin extraction until the user consents.
4. Main extracts only the selected global audio stream to a job-scoped temporary MP3 (mono, speech-oriented sample rate/bitrate chosen by the builder). Main sends the file to `POST /audio/transcriptions` relative to the configured base URL ending in `/v1`, with `NINEROUTER_STT_MODEL`, the selected source-language code, and `response_format=srt`. The 9router STT interface documents multipart audio requests and SRT responses: [9router STT interface](https://github.com/decolua/9router/blob/master/skills/9router-stt/SKILL.md).
5. Delete the temporary MP3 immediately after the transcription request settles, regardless of success, failure, or cancellation. Parse and validate the returned SRT. Reject malformed or empty transcripts before translation.
6. Translate transcript cue text with the existing `NINEROUTER_MODEL` chat-completions flow, preserving IDs and times. Keep the source SRT and translated SRT in the job temp directory until mux finishes.
7. Mux source video/audio and original subtitle streams with the source transcript and translated transcript tracks into the chosen MKV. Write to a unique staging path and publish only after FFmpeg succeeds, using Stage 1's source identity and overwrite-confirmation protections.
8. Remove all temporary audio and SRT files after their last use and the staging output after failure/cancellation. The input video stays untouched.

## Runtime configuration and interfaces

- Add required `NINEROUTER_STT_MODEL` for the no-supported-text-subtitle path. Keep `NINEROUTER_MODEL` for translation. Stage 1 remains usable if STT is not configured; fail the transcription path with a clear setup message.
- Extend `VideoInspection` with audio stream metadata. Keep FFprobe's global stream index for FFmpeg mapping.
- Extend job input with a processing mode, selected audio stream index, and source language for transcription jobs. Validate all selections against main-process session metadata.
- Add a main-process STT client that uploads the temporary file as multipart form data, applies the configured base URL and API key, accepts an `AbortSignal`, bounds response size/time as practical, and returns validated SRT text. Do not log file contents, credentials, or raw service response bodies.
- Extend progress phases to distinguish audio extraction and transcription, while keeping existing translation/mux events and renderer-safe payloads.
- Use distinct typed IPC requests for subtitle-source and audio-transcription jobs, or a discriminated union validated in main. Paths remain main-only.

## Failure behavior and safety

- Missing FFmpeg/FFprobe, missing STT model configuration, no audio streams, invalid audio selection/language, unreadable media, empty speech result, malformed SRT, rejected upload/model, timeout, network error, cancellation, and mux/destination errors produce sanitized actionable messages.
- An audio upload failure must still delete the temporary audio file. Cancellation aborts both the FFmpeg child and the HTTP request before cleanup.
- The audio disclosure appears only for the transcription path and clearly says audio leaves the machine. The existing subtitle disclosure continues to say subtitle text is sent while video/audio stay local.
- Never expose local paths or credentials to renderer or logs. Never replace the input, including through a path alias. Never overwrite an existing destination without prior user confirmation.

## Verification

- Test FFprobe audio-stream parsing and global-index selection, including videos with multiple tracks and no audio.
- Test FFmpeg audio extraction args map exactly the selected stream and produce the chosen temporary audio format.
- Test STT request URL, authorization, multipart fields, language, model, SRT response validation, HTTP failures, malformed/empty responses, and cancellation.
- Test temp-audio deletion after successful transcription, rejected request, and cancellation; test source and translated SRT mapping into separate output tracks.
- Test that supported text subtitles retain the Stage 1 path and do not invoke STT; test that no supported text track selects the audio-transcription path.
- Run the full test suite, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and a synthetic FFmpeg end-to-end fixture. A real authenticated 9router request requires the user's `.env` and is not part of offline verification.

## Likely implementation files

- Extend `src/shared/video-types.ts`, `src/main/media/probe.ts`, and their tests with audio stream metadata.
- Add `src/main/media/audio.ts` and focused tests for selected-stream extraction and temporary media format.
- Add an STT client under `src/main/services/` with request/response tests; update `src/main/services/config.ts`, `.env.example`, and README configuration/privacy guidance.
- Extend `src/main/jobs/video-job-manager.ts` and tests for both source modes and two generated subtitle tracks.
- Update main IPC, preload declarations/bridge, and renderer UI for mode selection, source language/audio selection, explicit audio consent, and progress.

## Builder calls

- Use STT only when no supported text subtitle stream is available; never silently prefer speech recognition over a selected existing subtitle track.
- Require a spoken source language for STT; pass its ISO-639-1 code to 9router instead of relying on automatic detection.
- Keep the generated source transcript in the final output alongside the translated track.
- Submit the complete extracted audio in one request for Stage 2. If the configured service rejects its size or duration, surface the error rather than silently chunking.
- Delete extracted audio immediately after the transcription request settles; keep only SRT working files until mux cleanup.
