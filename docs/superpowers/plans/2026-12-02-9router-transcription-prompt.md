# 9router Transcription Prompt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send a fixed formatting prompt with every 9router transcription request and remove Scribe-specific multipart parameters.

**Architecture:** Keep the existing transcription service and response parsing unchanged except for its multipart request fields. Extend the service unit tests to verify that ordinary and Scribe-named models receive the same prompt and neither sends adapter-only fields.

**Tech Stack:** TypeScript, Node.js `FormData`/`fetch`, Vitest, pnpm, ESLint, TypeScript.

---

## File map

- Modify `src/main/services/__tests__/transcription.test.ts` to assert the exact prompt for ordinary and Scribe-named models and assert that `diarize` and `timestamps_granularity` are absent for both.
- Modify `src/main/services/transcription.ts` to define and add the shared prompt field, and remove the Scribe model-name condition and its adapter parameters.
- Use `docs/superpowers/specs/2026-12-02-9router-transcription-prompt-design.md` as the behavioral contract; no response parsing or documentation changes are required.

### Task 1: Specify the request contract in tests

**Files:**

- Modify: `src/main/services/__tests__/transcription.test.ts`

- [ ] **Step 1: Add a fixed expected prompt and update the ordinary-model request test**

Add this test constant beside `connectionSettings`:

```ts
const expectedTranscriptionPrompt =
  'Transcribe verbatim in the selected language. Put each segment on its own line as MM:SS <text>, using the segment start time. Keep chronological order. Do not translate, summarize, or add headings, numbering, markdown, or commentary.'
```

In `posts an SRT transcription request as multipart form data`, assert that `prompt` equals `expectedTranscriptionPrompt`. Keep the assertions that `diarize` and `timestamps_granularity` are absent.

- [ ] **Step 2: Update the Scribe-named-model test**

Rename `enables timestamps and diarization for ElevenLabs Scribe SRT output` to `sends the transcription prompt without Scribe-specific fields`. In its assertions, require the same prompt and verify both adapter fields are absent:

```ts
expect(form.get('response_format')).toBe('srt')
expect(form.get('prompt')).toBe(expectedTranscriptionPrompt)
expect(form.get('diarize')).toBeNull()
expect(form.get('timestamps_granularity')).toBeNull()
```

- [ ] **Step 3: Run the focused test and confirm it fails for the missing request behavior**

Run: `pnpm exec vitest run src/main/services/__tests__/transcription.test.ts`

Expected: the ordinary-model test fails because `prompt` is absent, and the Scribe-named-model test fails because it still receives Scribe-only fields. Existing parsing and response tests continue to pass.

### Task 2: Add the prompt and remove model-specific request fields

**Files:**

- Modify: `src/main/services/transcription.ts`

- [ ] **Step 1: Define the fixed prompt and add it to the multipart form**

Add this module-level constant near the request timeout constants:

```ts
const transcriptionPrompt =
  'Transcribe verbatim in the selected language. Put each segment on its own line as MM:SS <text>, using the segment start time. Keep chronological order. Do not translate, summarize, or add headings, numbering, markdown, or commentary.'
```

After setting `response_format`, add:

```ts
form.set('prompt', transcriptionPrompt)
```

- [ ] **Step 2: Remove the Scribe-specific adapter parameters**

Delete the conditional that matches Scribe model names and sets `diarize` and `timestamps_granularity`. Do not replace it with any provider-specific fields.

- [ ] **Step 3: Run the focused test and confirm the request tests pass**

Run: `pnpm exec vitest run src/main/services/__tests__/transcription.test.ts`

Expected: all transcription service tests pass. Both model-name cases send the exact same prompt; neither sends the removed fields.

### Task 3: Run repository checks and commit

**Files:**

- Verify: `src/main/services/transcription.ts`
- Verify: `src/main/services/__tests__/transcription.test.ts`

- [ ] **Step 1: Run the Node/main-process typecheck**

Run: `pnpm run typecheck:node`

Expected: TypeScript completes without errors.

- [ ] **Step 2: Run lint**

Run: `pnpm run lint`

Expected: ESLint completes without errors.

- [ ] **Step 3: Run the production build**

Run: `pnpm run build`

Expected: all configured TypeScript checks and the Electron production build complete successfully.

- [ ] **Step 4: Commit the implementation**

```powershell
git add src/main/services/transcription.ts src/main/services/__tests__/transcription.test.ts
git commit -m "fix: prompt 9router transcription format"
```

Do not add a co-author trailer.
