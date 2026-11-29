# Single-Video Subtitle Translation Design

## Intent

Deliver the first useful video workflow: translate an existing text subtitle track in one local video and return a new local video with the translated subtitle track selectable. The input remains untouched. Video files are never uploaded to or stored by this app or its services; only subtitle text is sent to 9router for translation.

## Goals

- Pick one video, inspect its subtitle streams, and let the user select a supported text-based stream.
- Select a target language and output directory, then translate and mux a new output video.
- Keep the original video and audio streams without re-encoding; include the translated subtitle as a soft/selectable track.
- Show clear progress, allow cancellation, clean temporary files, and report actionable errors.
- Keep paths, FFmpeg processes, service credentials, and orchestration in Electron main; renderer uses typed, narrow IPC calls.
- Require FFmpeg and FFprobe to be installed by the user and available on `PATH`; check both before processing and explain how to resolve missing executables.

## Non-goals

- Folder/batch processing, videos without subtitles, speech transcription, bitmap subtitle OCR (PGS/VobSub), manual subtitle editing, knowledge-library retrieval, or remote video storage.
- Creating database schemas or Qdrant collections. The first translation request uses subtitle text and target language without PostgreSQL/Qdrant context; the repository does not define a knowledge schema or embedding model yet.

## Approaches

1. **Complete local video workflow (selected):** Probe, select a text track, translate, and remux a new MKV. This meets the README's single-video result while keeping all video handling local.
2. **Subtitle-file-only first:** Return translated SRT without a video. Simpler, but falls short of the expected output video.
3. **Include image subtitles immediately:** Requires OCR and introduces recognition errors and extra tooling. Defer until text-subtitle support works.

## User flow and architecture

1. The user selects one video; main process validates it and FFprobe returns duration and subtitle stream details (language, title, codec, and whether the codec is text-based).
2. The user chooses a supported stream, target language, and output folder. If no text stream exists, explain that this first version cannot process bitmap or absent subtitles.
3. FFmpeg extracts the selected stream to a temporary SRT file. A parser converts cues to stable IDs, timestamps, and text. The main process sends batches of cues to 9router's OpenAI-compatible chat completions API, validates that returned cue IDs and count match, and restores the original timing. Do not send video or audio.
4. FFmpeg writes a temporary translated SRT and remuxes it with the source video/audio and subtitle streams into `<source-name>.<target-language>.mkv` in the chosen folder. No video/audio re-encoding; original subtitle tracks are retained, converting `mov_text` tracks to SRT for Matroska compatibility. The translated track is added as a selectable subtitle. The source is not modified. Render to a unique staging file and publish it only after success; remove staging and job temp files on success, failure, or cancellation.

Renderer receives a job ID, safe display metadata, progress phase, and sanitized errors only. Main stores the selected paths and controls/cancels child processes. Add IPC methods for picking a video, inspecting tracks, starting/canceling the job, and choosing an output directory; do not expose arbitrary filesystem operations.

## Runtime and service choices

- Resolve `ffmpeg` and `ffprobe` from the user's `PATH`; do not bundle binaries or manage their installation. Verify both executables during preflight and show an actionable prerequisite message if either is missing.
- Use the configured `NINEROUTER_BASE_URL`, API key, and model with `POST /chat/completions` relative to a base URL ending in `/v1`, matching 9router's documented OpenAI-compatible interface.
- Before sending subtitle text, show that it will be sent to 9router. PostgreSQL/Qdrant remain unused by this first workflow.

## Failure behavior and review cases

- Reject unreadable/unsupported inputs, no subtitles, and bitmap-only tracks before translation.
- Preserve cue count, IDs, and timestamps; fail before remux if the model response is missing, duplicated, or malformed.
- Report FFmpeg, network, authentication, rate-limit, cancellation, and destination errors without exposing keys or raw service bodies.
- Never overwrite the source; ask before replacing an existing output file.
- Compare file identity as well as normalized paths so symlink and hard-link aliases cannot replace the source.

## Verification proposal

There is no test runner yet. Add Vitest for focused tests of subtitle parsing, translation response validation, and command construction; test process orchestration with temporary media fixtures where practical. Also run `pnpm typecheck`, `pnpm lint`, and `pnpm build`, then manually exercise one text-subtitle video and failure cases.

## Builder choices

- Treat the selected subtitle's timestamps as authoritative; translation changes cue text only.
- Output MKV regardless of input container to avoid subtitle-container compatibility branching; copy compatible source streams without re-encoding.
- Pre-fill the output save dialog with `<source-name>.<target-language>.mkv`; let the user change the name or cancel. If the chosen path exists, require explicit replacement confirmation before starting the job.
- Resolve supported text codec mapping and verify PATH lookup behavior on the supported development platforms during implementation.
