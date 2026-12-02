# Subtitle Track Metadata Design

## Status

The design is approved; the written spec is awaiting user review.

## Problem

When processing a video without subtitle tracks, the app transcribes its selected audio stream, translates the transcript, and muxes both SRT tracks into the output MKV. The source track is currently titled `Original transcript (<language>)`; the translated track title is `Translated subtitles (<language>)`, and its language metadata is not set. This leaves generated tracks inconsistently labeled and can make language-based track selection unreliable.

When source subtitle tracks are retained, the muxer maps them into the output and preserves their stream content, but it does not explicitly normalize their titles or fill missing language metadata.

## Goals

- Give every subtitle stream in the output a lowercase title in the form `<language key> - <output codec name>`, such as `en - subrip`.
- Set each output subtitle stream's language metadata to the same canonical language key used in its title.
- Apply this to retained original subtitle streams and generated tracks, including the original transcript and translated subtitle in the audio-transcription workflow.
- Use canonical language keys already supported by the app, including `ja` for Japanese and `zh` for Chinese.
- Preserve subtitle content, stream order, and existing mux behavior; label the codec that the output stream actually uses.

## Non-goals

- Changing transcription, translation, subtitle text, stream selection, or output-container behavior.
- Re-encoding subtitle streams except for the existing `mov_text`-to-SRT conversion needed for Matroska.
- Changing labels in the renderer's source-track picker; this design concerns embedded output track titles and language metadata.
- Guessing a language from subtitle text, title, or codec.

## Approaches considered

1. **Rename only generated tracks:** Update transcript and translated track titles and language tags. This is small but leaves retained original subtitle tracks inconsistent.
2. **Normalize metadata for every output subtitle stream (selected):** Preserve subtitle payloads and ordering, but set a canonical title and language tag for every retained or generated stream. This satisfies the all-tracks requirement without rebuilding subtitle content.
3. **Extract and rebuild every subtitle as SRT:** This produces uniform codecs but can lose styling or fail for bitmap subtitles, and is broader than required.

## Metadata contract

- Every track title is `<language-key> - <codec-name>` in lowercase. Examples include `en - subrip`, `ja - ass`, and `und - hdmv_pgs_subtitle`.
- The output stream's `language` metadata equals the title's language key.
- Use canonical app language keys. Normalize recognized two- or three-letter source tags to the app's supported key where a mapping exists; use `und` for absent or unrecognized language metadata.
- The original transcript created from audio uses the selected spoken-source language key. The translated track uses the canonical key corresponding to the selected target language.
- Generated SRT streams use the output codec name `subrip`. Retained source streams use their final output codec name; in particular, a `mov_text` source stream converted to SRT is labeled `subrip`.
- For every retained source subtitle stream, replace any prior title with the canonical format. Keep the stream payload and relative order unchanged.

## Architecture and data flow

FFprobe already supplies subtitle stream indexes, language tags, and codec names. The main process currently passes only source subtitle codec names into the job manager; change that job boundary to carry the source subtitle descriptors needed to set metadata. Keep metadata authoritative in the main process, using its stored inspection result rather than trusting renderer-provided track labels.

The mux argument builder will assign output subtitle indexes in the same order as today: retained input subtitle streams first, followed by generated tracks. For each output stream, set both `title` and `language` metadata using the contract above. Continue copying retained subtitle streams, except for the current `mov_text` conversion. Generated original-transcript and translated SRT files use `subrip`.

The selected source language for audio transcription is already a canonical key. The target-language selector currently supplies a display name; resolve it through the existing `sourceLanguageOptions` list to obtain the canonical key for the generated track metadata. Do not change the translation request's existing target-language value.

## Missing and unsupported language data

- For retained subtitle tracks, normalize known app-supported two-letter and corresponding three-letter language tags to the canonical app key.
- Do not infer language from an existing title, subtitle text, codec, or neighboring tracks.
- If a retained track has no recognized language, use `und` for both its title prefix and language metadata.
- If target-language resolution unexpectedly fails, report an explicit mux/job error rather than writing a success-shaped output with a guessed language.

## Verification

- Extend mux-argument tests to assert the title and language metadata for multiple retained original tracks and generated tracks, including a source track with no language tag.
- Cover canonicalization of representative two- and three-letter tags, including Japanese and Chinese; verify unknown tags use `und`.
- Verify that `mov_text` converted to SRT is labeled `subrip`, other retained codecs keep their output codec label, and generated SRT tracks use `subrip`.
- Preserve assertions for stream mapping, order, and existing media copy/conversion behavior.
- Run the focused video-job tests, the complete test suite, typecheck, lint, and production build. Probe a small synthetic MKV if available to confirm FFprobe sees the expected track titles, languages, and codecs.
