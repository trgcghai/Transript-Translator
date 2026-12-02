# 9router Transcription Prompt Design

## Status

Design approved; awaiting user review of this document.

## Intent

Ask the 9router transcription model to format the transcript text in the timestamped line layout consumed by the application, and remove the current Scribe-specific request fields.

## Current contract

The app posts multipart audio to `/audio/transcriptions` with a selected model and source language, and requests `response_format=srt`. The configured service has returned a JSON object with a `text` string containing one `MM:SS <transcript>` line per segment. The app unwraps `text` and converts those lines into SRT cues.

The current request conditionally adds `diarize=true` and `timestamps_granularity=word` for model names matching Scribe. These adapter fields are not needed for the app's current timestamped-text parser and can cause provider-specific request validation.

## Goals

- Send an instruction through the endpoint's multipart `prompt` field that asks for verbatim, chronologically ordered `MM:SS <text>` transcript lines in the selected language.
- Send the prompt for every configured transcription model.
- Remove the Scribe model-name check and its `diarize` and `timestamps_granularity` fields.
- Keep the requested `response_format=srt`, JSON-envelope handling, timestamp conversion, and sanitized format errors unchanged.
- Test multipart fields for both ordinary and Scribe-named models without contacting a live provider.

## Non-goals

- Changing the `{ "text": string }` response envelope or the `MM:SS <text>` line parser.
- Treating the prompt as a guaranteed output-format constraint. The endpoint documents `prompt` as optional steering text; response validation remains authoritative.
- Adding provider-specific request fields, retries, or fallback formats.
- Changing source-language selection, audio extraction, translation, or muxing.

## Approaches considered

1. **Prompt the existing parser format (selected):** Add one fixed prompt asking for verbatim timestamped lines and remove the Scribe-only fields. This is the smallest change and matches the current parser; malformed responses still fail validation.
2. **Prompt for SRT inside the JSON `text` field:** This asks for a different inner representation and requires a parser change, despite the endpoint's current response already using start-only timestamp lines.
3. **Keep the request unchanged:** Continue rejecting mismatched output without asking the model to follow the parser's expected layout.

## Request behavior

- Continue sending the audio file, selected model, selected source language, and `response_format=srt`.
- Add the following constant prompt as the multipart `prompt` field for every model:

  > Transcribe verbatim in the selected language. Put each segment on its own line as MM:SS <text>, using the segment start time. Keep chronological order. Do not translate, summarize, or add headings, numbering, markdown, or commentary.

- Remove the Scribe model-name check and do not send `diarize` or `timestamps_granularity`.
- Keep response parsing unchanged: JSON must contain a string `text` value whose lines pass the existing timestamp parser; raw valid SRT responses continue through the existing SRT path.

## Failure behavior and constraints

- The prompt is advisory and may not override model or provider behavior. Do not relax validation or invent timestamps when the returned text does not match the parser contract.
- Preserve the existing sanitized invalid-transcription error and failure-only debug response capture for invalid output.
- Do not log or expose the prompt, transcript body, credentials, or local file paths.

## Verification

- Update the multipart request test to assert the exact `prompt` value is sent.
- Update the Scribe-named-model test to assert `response_format=srt` and the prompt are present while `diarize` and `timestamps_granularity` are absent.
- Verify a non-Scribe model receives the same prompt and does not receive adapter fields.
- Keep existing JSON timestamped-text parsing, raw SRT normalization, invalid-response, cancellation, and request-size tests passing.
- Run the transcription service tests, main-process typecheck, lint, and build; no live 9router request is required.

## Success criteria

- Every transcription request carries the agreed formatting prompt and no Scribe-only adapter fields.
- The response parser continues to accept the current JSON-wrapped timestamped text and valid raw SRT.
- Prompt non-compliance remains an explicit validation failure rather than a guessed or silently accepted transcript.
