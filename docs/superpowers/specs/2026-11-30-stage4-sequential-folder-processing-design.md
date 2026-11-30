# Stage 4: Sequential Folder Video Processing Design

## Goal

Extend the existing single-video workflow to process many videos from a selected folder in one sequential batch. Before any processing starts, let the user review which videos are ready and which cannot be processed. The user can continue and skip ineligible videos, or stop the batch without processing any video.

## User flow

1. The user selects a folder. The app discovers supported video files directly inside that folder and inspects each video.
2. The user configures each inspected video independently:
   - For a video with a supported text subtitle track, select the subtitle track and target language.
   - Otherwise, select an audio track and spoken source language, then select a target language and give the required audio-upload consent.
   - Select an output folder once for the batch. Output names are derived from each input filename and target language.
3. Before processing, show a readiness review listing every video and its status, selected source track/language, target language, and planned output name. Explain why any video is ineligible and which items will be skipped.
4. The user chooses Continue or Stop. Stop closes the setup without starting jobs. Continue starts the eligible videos sequentially and skips the ineligible ones.
5. Show per-video and overall progress, with each video’s existing processing phases. The user can cancel the active video and stop the remaining queue. Completed outputs remain available; the current job retains its existing staging/cleanup protections.

## Selection and eligibility

- The batch contains one folder level of supported video files; nested folders are not scanned.
- Preserve current routing: if a video has a supported text subtitle track, use the subtitle path; otherwise use the selected audio track and Stage 2 transcription path.
- A video is ineligible if inspection fails, it has no supported text subtitle and no usable audio track, required configuration is missing, its source/output paths conflict, or its generated output conflicts with an existing file in a way the user cannot safely approve before starting.
- Detect output-name collisions inside the batch during readiness review and mark conflicting items ineligible with a clear reason.
- Consent is per audio-source video and is collected during setup; subtitle translation has its existing disclosure.
- Continue is unavailable if no video is eligible.

## Processing behavior

- Process eligible videos in folder order, one at a time.
- Use the existing VideoJobManager pipeline for each video, including translation with the shared RAG library. Hold the knowledge-library coordinator lock per active video job, so app-managed library changes cannot alter the corpus mid-video.
- A failed video is reported and the queue proceeds to the next eligible video. A user stop request cancels the active job and prevents later queued jobs from starting.
- Keep source files untouched and continue using staged output publication and overwrite safeguards.
- A batch is complete after all eligible items finish or the user stops the queue; summarize completed, failed, skipped, and not-started counts.

## Scope exclusions

- No recursive folder scanning, concurrent video processing, batch presets, file-format conversion, subtitle OCR, or output video re-encoding.
- No per-video output picker; outputs share the chosen output folder.
- No automatic retries after failure.
- No changes to Stage 1–3 processing semantics or Qdrant knowledge-library behavior.

## Existing implementation context

The renderer currently handles one video session, track/language selection, one chosen output, and one video job event at a time. Main process stores each inspected video session and validates its selected output before creating a job. VideoJobManager handles one job, including cancellation, temporary files, RAG-aware translation, and safe output publishing. Stage 4 should compose these existing boundaries into a folder scan/setup screen and a sequential queue; paths and FFmpeg operations stay in main.

## Success criteria

- A selected folder is inspected and all supported videos are presented for setup.
- Each video can independently use a supported subtitle track or audio transcription, with the required language and consent choices.
- The readiness review accurately lists eligible, ineligible, and skipped items before any job begins.
- Stop starts no work; Continue processes eligible videos sequentially and skips ineligible ones.
- One video failure does not prevent later eligible videos from running; stopping the queue cancels the active job and starts no more.
- Existing output collision, cancellation cleanup, output safety, translation, transcription, and RAG behavior remain intact.
