# Timestamped Transcription Response Compatibility Design

## Status

Design approved; awaiting user review of this document.

## Intent

Allow video transcription to use the timed transcript returned by the configured 9router endpoint when it responds with a JSON object whose `text` value contains timestamped lines, rather than SRT. Convert those lines into SRT cues so the existing translation and mux pipeline can continue unchanged.

## Observed response

The saved response has this shape:

```json
{
  "text": "00:00 First line\n00:05 Second line\n00:06 Third line"
}
```

The words and start times are usable, but the body is not SRT: each line has a `MM:SS` start only, without cue numbers or an end time. The existing transcription client rejects JSON, and the SRT parser cannot interpret these lines as cue intervals.

## Goals

- Accept the known JSON `{ "text": "..." }` response shape when its text consists of timestamped transcript lines.
- Convert start-only timestamps into valid SRT cues using subsequent timestamps and the source video's duration.
- Keep valid SRT responses and the existing downstream cue translation/mux behavior working as before.
- Reject malformed or ambiguous timed text rather than silently inventing timestamps.
- Support both single-video and batch jobs.

## Non-goals

- Changing the request contract or asking 9router for a different response format.
- Supporting arbitrary JSON transcription schemas, untimed transcript text, SSE, or new timestamp formats beyond the observed `MM:SS` lines.
- Improving transcription accuracy or estimating word-level timing.
- Changing translation, output-track, or muxing behavior.

## Approaches considered

1. **Derive cue ends from adjacent starts (selected):** Each line starts a cue; its end is the next line's start, and the final cue ends at the video duration. This uses all timing returned by the provider and requires passing the already-inspected duration into the job.
2. **Use a fixed cue length:** Give each line a fixed duration. This avoids passing duration, but can create gaps, overlaps, or a final cue that ends too early or too late.
3. **Continue requiring SRT:** This preserves the strict contract but cannot use the known response currently returned by 9router.

## Response conversion

- Continue sending `response_format=srt`; do not change the request or provider configuration.
- Preserve the current path for valid SRT response bodies.
- When the response is JSON, parse the object and require a string `text` property. Do not treat arbitrary JSON as transcript content.
- Parse each non-empty transcript line as a `MM:SS` timestamp followed by non-empty cue text. Minutes are non-negative; seconds must be `00` through `59`.
- Require timestamps to be strictly increasing and each start time to be less than the source-video duration.
- Set each cue's end to the next cue's start. Set the last cue's end to the source-video duration.
- Serialize the converted cues using the existing SRT representation: sequential cue IDs and `HH:MM:SS,mmm` timestamps.
- Preserve the sanitized transcription-format error for invalid response shapes or timings. Retain the current debug-only raw-response capture on failure; do not add transcript text to ordinary logs or renderer errors.

## Data flow and scope

- `VideoInspection.durationSeconds` already contains the probed video duration. Pass it into `VideoJobInput` when creating single and batch jobs.
- Make the duration available to the transcription client/parser, while leaving subtitle-source jobs and their existing parsing path unchanged.
- Perform response decoding and timestamp conversion in the main-process transcription service. The renderer and preload APIs do not need transcript or timing changes.

## Validation and failure behavior

- Reject a missing or non-string `text`, empty timestamped text, malformed timestamps, empty cue text, duplicate or decreasing starts, and starts at or beyond the video duration.
- Reject a non-finite, non-positive, or otherwise unusable duration for this conversion; do not fabricate a final cue end.
- Continue to reject empty, SSE, and unsupported response bodies. A valid SRT response remains accepted through the existing parser.
- On format or timing failure, retain the existing sanitized error and failure-only debug capture behavior. Do not expose provider response text in logs or surfaced errors.

## Verification

- Add focused transcription-service tests for the observed JSON response shape, cue IDs/text, intermediate end times, and final end at video duration.
- Cover malformed JSON/envelopes, untimed or malformed lines, invalid ordering, empty text, and missing/invalid duration.
- Retain regression tests proving valid SRT responses still normalize as before and unsupported JSON is still rejected.
- Verify single and batch job creation pass the inspected duration to the transcription path.
- Exercise the JSON timed-text response through the loopback integration harness and verify generated subtitle output; do not use live credentials or a live 9router endpoint.
- Run the repository's existing test, typecheck, lint, and build checks for the implementation.

## Success criteria

- The observed `{ "text": "MM:SS line..." }` response is converted into valid SRT without losing its cue text or start times.
- Intermediate cue ends equal the following cue's start, and the final cue ends at the source video's duration.
- Malformed or untimed responses fail explicitly without guessed timestamps.
- Existing SRT-based transcription and subtitle workflows remain unchanged.
