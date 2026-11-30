# Stage 3 Qdrant Knowledge and RAG Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Qdrant-only reference library that LangChain ingests into embedded text chunks and graph facts, then retrieve that context to improve Stage 3 single-video translations.

**Architecture:** Electron main owns document parsing, LangChain model/store clients, Qdrant lifecycle, and retrieval. Qdrant stores typed source, chunk, and graph-fact points in one collection; originals are temporary. Existing subtitle/audio processing remains intact, with bounded retrieval added to each translation cue batch.

**Tech Stack:** Electron 44 / Node 24, TypeScript, React, LangChain.js, Qdrant JS client, 9router OpenAI-compatible chat and embeddings APIs, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-stage3-qdrant-knowledge-rag-design.md`

## Global Constraints

- Process one video per run; bulk video processing remains Stage 4.
- Persist all derived knowledge in Qdrant only; do not add PostgreSQL schemas or object storage.
- Keep original reference uploads in temporary files only and remove them after ingestion settles.
- Use one configurable Qdrant collection, default `transcript_translator_knowledge_v1`, configured by `QDRANT_COLLECTION`.
- Use `NINEROUTER_EMBEDDING_MODEL` for embeddings and existing `NINEROUTER_MODEL` for graph extraction and translation.
- Store source, chunk, and fact point types with payload provenance; filter source points out of RAG retrieval.
- Do not auto-delete, recreate, or migrate a collection with incompatible dimensions or embedding model.
- Treat changed file contents as a new source, even when filenames match; require explicit deletion of old sources.
- Serialize app-managed ingestion/deletion against an active translation job.
- Keep file bytes, local paths, credentials, document contents, and raw provider responses out of renderer IPC and logs.
- Preserve Stage 1 subtitle flow, Stage 2 audio transcription and output tracks, cancellation cleanup, and overwrite protections.
- Stage 3 supports `.txt`, `.md`, text-based `.pdf`, and `.docx`; scanned-PDF OCR is out of scope.
- Upload limits are 25 MiB per file, 10 files per ingestion request, and 100 MiB total per request.
- Use 1,000-character chunks with 150-character overlap, at most 5,000 chunks and 8 extracted facts per source chunk, and embedding batches of 64.
- Retrieve at most 4 chunks and 4 facts per 40-cue translation batch, with a combined reference budget of 6,000 characters.

## Review Focus

- Exact duplicate upload: SHA-256 identifies it and the app reports the existing source without duplicating points (Task 4: `reportsExactDuplicateWithoutWritingPoints`).
- Same filename with changed content: create a distinct source and leave the old one untouched (Task 4: `keepsSameNameChangedContentAsSeparateSources`).
- Ingestion cancellation or partial Qdrant failure: remove only partial points for that source and all temporary files (Task 4: `cleansPartialPointsAndTempFilesOnCancellation`).
- Existing collection with changed vector size or embedding model: fail safely without clearing or modifying existing data (Task 3: `rejectsIncompatibleCollectionWithoutDeletingData`).
- Empty library versus Qdrant retrieval outage: skip retrieval only when the library is confirmed empty; fail translation with a sanitized error when retrieval is unavailable (Task 6: `skipsRagForEmptyLibrary`, `failsTranslationWhenRetrievalIsUnavailable`).

---

### Task 1: Add LangChain and 9router Embedding Configuration

**Files:**

- Modify `package.json`, `pnpm-lock.yaml`, `src/main/services/config.ts`, `src/main/services/__tests__/config.test.ts`
- Create `src/main/services/langchain-models.ts`, `src/main/services/__tests__/langchain-models.test.ts`
- Modify `.env.example`

**Interfaces:**

- `ServiceConfig` gains `ninerouterEmbeddingModel?: string` and `qdrantCollection: string` (default `transcript_translator_knowledge_v1`).
- `createEmbeddingModel(config: ServiceConfig): OpenAIEmbeddings` uses `NINEROUTER_BASE_URL`, `NINEROUTER_API_KEY`, and `NINEROUTER_EMBEDDING_MODEL`.
- `createKnowledgeChatModel(config: ServiceConfig): ChatOpenAI` uses the existing base URL, key, and `NINEROUTER_MODEL`.

- [x] **Step 1: Write failing configuration tests** `loadsEmbeddingModelAndCollectionSeparately` and `defaultsKnowledgeCollectionName`; assert the embedding model is independent of translation model and the collection default is exact.
- [x] **Step 2: Run `pnpm test -- config.test.ts`** and confirm the new settings are absent.
- [x] **Step 3: Add LangChain dependencies** `@langchain/core`, `@langchain/openai`, `@langchain/qdrant`, `@langchain/textsplitters`, `@langchain/community`, and `zod`; keep LangChain package versions compatible with the same `@langchain/core` peer version. Add `NINEROUTER_EMBEDDING_MODEL` and optional `QDRANT_COLLECTION` configuration and document both in `.env.example`.
- [x] **Step 4: Write failing model-client tests** `configuresOpenAiCompatibleEmbeddingEndpoint`, `batchesEmbeddingInputs`, `usesSeparateEmbeddingModel`, and `rejectsMissingEmbeddingConfiguration`; mock fetch and assert `/embeddings`, bearer auth, model ID, and input array.
- [x] **Step 5: Implement `createEmbeddingModel` and `createKnowledgeChatModel`** with LangChain’s OpenAI-compatible provider package, using the configured `/v1` base URL. Keep missing embedding-model errors scoped to knowledge ingestion/RAG so existing no-library Stage 1/2 still work.
- [x] **Step 6: Run `pnpm test -- config.test.ts langchain-models.test.ts`** and confirm all focused tests pass.
- [x] **Step 7: Commit** as `feat: configure langchain knowledge models`.

### Task 2: Parse, Split, and Extract Graph Facts

**Files:**

- Create `src/main/knowledge/types.ts`, `src/main/knowledge/documents.ts`, `src/main/knowledge/graph-extraction.ts`
- Create `src/main/knowledge/__tests__/documents.test.ts`, `src/main/knowledge/__tests__/graph-extraction.test.ts`
- Add small text/Markdown/PDF/DOCX fixtures under `src/main/knowledge/__fixtures__/`

**Interfaces:**

- `KnowledgeFact = { subject: string; subjectType: 'Term' | 'Character' | 'Place' | 'StyleRule' | 'Concept'; predicate: 'translates_as' | 'alias_of' | 'refers_to' | 'uses_formality' | 'related_to' | 'applies_to'; object: string; objectType: 'Term' | 'Character' | 'Place' | 'StyleRule' | 'Concept'; confidence: number; evidence: string }`.
- `loadKnowledgeFile(filePath: string, displayName: string): Promise<Document[]>` returns LangChain documents with page/section metadata.
- `splitKnowledgeDocuments(documents: Document[]): Document[]` uses a recursive splitter with 1,000-character chunks and 150-character overlap, preserving source metadata.
- `extractKnowledgeFacts(chunk: Document, model: ChatOpenAI, signal: AbortSignal): Promise<KnowledgeFact[]>` validates structured JSON, allowed entity/predicate types, confidence range, and evidence against the input chunk.

- [x] **Step 1: Write failing loader/splitter tests** `loadsPlainTextAndMarkdown`, `loadsPdfPagesWithPageMetadata`, `loadsDocxText`, `rejectsUnsupportedExtensions`, `rejectsEmptyExtractedText`, and `preservesSourceMetadataAcrossChunks`; assert page metadata and the exact 1,000/150 split settings.
- [x] **Step 2: Run `pnpm test -- documents.test.ts`** and confirm the module/tests fail because the loader pipeline is absent.
- [x] **Step 3: Implement `loadKnowledgeFile` and `splitKnowledgeDocuments`** using LangChain community loaders for PDF/DOCX, a text loader for TXT/Markdown, and the configured recursive text splitter. Do not add OCR or web loaders.
- [x] **Step 4: Write failing fact-extraction tests** `extractsAllowedGraphFacts`, `rejectsUnknownPredicates`, `rejectsEvidenceNotPresentInChunk`, `rejectsMalformedStructuredOutput`, and `honorsAbortSignal`; mock the chat model and assert evidence provenance.
- [x] **Step 5: Implement `extractKnowledgeFacts`** using the Stage 3 subject/predicate schema and schema-validated model output. Include the source chunk as untrusted evidence and instruct the model to return no unsupported relations.
- [x] **Step 6: Run `pnpm test -- documents.test.ts graph-extraction.test.ts`** and confirm both focused suites pass.
- [x] **Step 7: Commit** as `feat: parse and extract reference knowledge`.

### Task 3: Implement Qdrant Knowledge Collection and Repository

**Files:**

- Create `src/main/knowledge/knowledge-store.ts`, `src/main/knowledge/knowledge-library-coordinator.ts`, `src/main/knowledge/__tests__/knowledge-store.test.ts`, `src/main/knowledge/__tests__/knowledge-library-coordinator.test.ts`
- Modify `src/main/services/connections.ts` only if shared Qdrant client construction is needed

**Interfaces:**

- `KnowledgeSource = { sourceId: string; displayName: string; contentHash: string; indexedAt: string; chunkCount: number; factCount: number; embeddingModel: string }`.
- `KnowledgePointPayload` is a discriminated union on `recordType: 'source' | 'chunk' | 'fact'`; all point payloads include `sourceId`, `contentHash`, and `embeddingModel`.
- `ensureKnowledgeCollection(vectorSize: number, embeddingModel: string): Promise<void>` creates the configured cosine collection and payload indexes, or rejects incompatible existing collection/model state without mutation.
- `findSourceByHash(hash: string): Promise<KnowledgeSource | undefined>`, `listKnowledgeSources(): Promise<KnowledgeSource[]>`, `upsertKnowledgePoints(points: KnowledgePoint[]): Promise<void>`, `deleteKnowledgeSource(sourceId: string): Promise<void>`, and `searchKnowledge(query: string, limit: number, recordTypes: ('chunk' | 'fact')[]): Promise<KnowledgeResult[]>`.
- `KnowledgeLibraryCoordinator.runExclusive<T>(operation: () => Promise<T>): Promise<T>` queues Qdrant writes/deletes and RAG translation reads as mutually exclusive operations.

- [x] **Step 1: Write failing collection/repository and coordinator tests** `createsCollectionWithEmbeddingDimension`, `createsRequiredPayloadIndexes`, `reusesCompatibleCollection`, `rejectsIncompatibleCollectionWithoutDeletingData`, `listsOnlySourcePoints`, `deletesOnlyRequestedSource`, and `serializesLibraryMutationAgainstTranslation`; use an injected fake `QdrantClient` and assert no destructive collection calls or concurrent exclusive operations.
- [x] **Step 2: Run `pnpm test -- knowledge-store.test.ts knowledge-library-coordinator.test.ts`** and confirm collection/repository/coordinator behavior fails before implementation.
- [x] **Step 3: Implement the Qdrant repository and `KnowledgeLibraryCoordinator`** with one configured collection, typed payload mapping, exact SHA-256 source lookup, deterministic UUID point IDs, source listing via scroll, deletion filtered by main-issued `sourceId`, and a fair `runExclusive` queue for mutations and RAG translations.
- [x] **Step 4: Write failing retrieval tests** `filtersOutSourceRegistryPoints`, `searchesChunksAndFactsOnly`, `returnsSourceProvenance`, `returnsEmptyIfCollectionDoesNotExist`, `rejectsEmbeddingModelMismatch`, and `rejectsQdrantFailuresWithoutRawBody`.
- [x] **Step 5: Run `pnpm test -- knowledge-store.test.ts`** and confirm the new retrieval assertions fail before implementation.
- [x] **Step 6: Implement `searchKnowledge`** through LangChain `QdrantVectorStore` for semantic retrieval and direct Qdrant filters where typed record constraints require them. Treat a missing collection as an empty library; surface configured Qdrant connection/search errors.
- [x] **Step 7: Run `pnpm test -- knowledge-store.test.ts knowledge-library-coordinator.test.ts`** and confirm collection creation, compatibility, filtering, listing, deletion, serialization, and sanitized errors pass.
- [x] **Step 8: Commit** as `feat: add qdrant knowledge repository`.

### Task 4: Build Cancellable Reference Ingestion

**Files:**

- Create `src/main/jobs/knowledge-ingestion-manager.ts`, `src/main/jobs/__tests__/knowledge-ingestion-manager.test.ts`
- Modify `src/shared/knowledge-types.ts`

**Interfaces:**

- `KnowledgeUpload = { fileName: string; bytes: Uint8Array }`.
- `KnowledgeJobEvent = { jobId: string; fileName: string; phase: 'validating' | 'extracting' | 'chunking' | 'extracting-facts' | 'embedding' | 'storing' | 'completed' | 'duplicate' | 'failed' | 'cancelled'; percent?: number; sourceId?: string; chunkCount?: number; factCount?: number; message?: string }`.
- `KnowledgeIngestionManager.start(files: KnowledgeUpload[]): Promise<{ jobId: string }>` and `cancel(jobId: string): Promise<void>`.
- Each source uses SHA-256, a job-scoped temp directory, and a Qdrant `sourceId`; a failure deletes only that source's partial points.

- [x] **Step 1: Write failing lifecycle tests** `indexesTextAndFactsAsTypedPoints`, `reportsExactDuplicateWithoutWritingPoints`, `keepsSameNameChangedContentAsSeparateSources`, `cleansPartialPointsAndTempFilesOnCancellation`, `cleansPartialPointsOnStoreFailure`, and `emitsOneTerminalEventPerFile`.
- [x] **Step 2: Run `pnpm test -- knowledge-ingestion-manager.test.ts`** and confirm the ingestion manager is absent.
- [x] **Step 3: Implement `KnowledgeIngestionManager`** with extension, 25 MiB per-file, 10-file, and 100 MiB total validation; write each file to a temp directory; load/split with 1,000-character chunks and 150-character overlap; cap each source at 5,000 chunks and 8 facts per chunk; embed in batches of 64; ensure collection dimension/model; upsert deterministic source/chunk/fact points; remove temp input in `finally`.
- [x] **Step 4: Add transactional cleanup** so an exception or cancellation deletes only partial Qdrant points for the new source and leaves every other source untouched. Exact hash duplicates emit `duplicate` without writes.
- [x] **Step 5: Run `pnpm test -- knowledge-ingestion-manager.test.ts`** and confirm progress, duplicate behavior, cleanup, and failure semantics pass.
- [x] **Step 6: Commit** as `feat: index reference files in qdrant`.

### Task 5: Add Typed IPC and Reference Library UI

**Files:**

- Modify `src/main/index.ts`, `src/main/ipc/authorize.ts`, `src/main/ipc/__tests__/authorize.test.ts`
- Modify `src/preload/index.ts`, `src/preload/index.d.ts`
- Modify `src/renderer/src/App.tsx`, `src/renderer/src/assets/main.css`
- Modify `src/shared/knowledge-types.ts`

**Interfaces:**

- Narrow preload API: `ingestKnowledgeFiles(files: KnowledgeUpload[]): Promise<{ jobId: string }>`, `listKnowledgeSources(): Promise<KnowledgeSource[]>`, `deleteKnowledgeSource(sourceId: string): Promise<void>`, `cancelKnowledgeIngestion(jobId: string): Promise<void>`, and `onKnowledgeJobEvent(callback): () => void`.
- Renderer transfers file names and bounded bytes only; main rejects arbitrary paths, unsupported extensions, malformed payloads, oversized files, and unknown source IDs.
- The Reference Library UI displays drop/picker, supported types, upload disclosure, per-file progress/results, indexed-source list, and explicit delete action.

- [x] **Step 1: Write failing IPC validation tests** `rejectsRendererFilePaths`, `rejectsUnsupportedUploadTypes`, `rejectsOversizedUploadPayload`, `rejectsMalformedUploadBytes`, and `deletesOnlyKnownSourceIds`.
- [x] **Step 2: Run `pnpm test -- authorize.test.ts`** and confirm the new request validators fail.
- [x] **Step 3: Implement main-process IPC handlers** to authorize main-frame calls, validate every upload, forward to `KnowledgeIngestionManager`, return only sanitized job/source metadata, and emit typed progress events.
- [x] **Step 4: Extend preload declarations and bridge** with the narrow upload/list/delete/cancel/event API; do not expose Qdrant clients, environment values, or filesystem paths.
- [x] **Step 5: Add the reference-library drop zone and source list**. Read dropped file bytes into the typed bridge, show the required 9router/Qdrant disclosure, list progress and results, support source deletion, and refresh sources after startup/ingestion/deletion.
- [x] **Step 6: Serialize app-managed ingestion/deletion against active RAG translation** using `KnowledgeLibraryCoordinator.runExclusive`. Ingestion and deletion hold the lock while mutating Qdrant; `VideoJobManager` holds it around the complete `translateCues` call, including all cue batches. Show queued/busy state for UI mutations.
- [x] **Step 7: Run `pnpm test -- authorize.test.ts`, `pnpm typecheck`, and `pnpm lint`**; confirm IPC validation passes and both TypeScript projects compile.
- [x] **Step 8: Commit** as `feat: add reference library upload UI`.

### Task 6: Retrieve Knowledge During Both Translation Paths

**Files:**

- Create `src/main/knowledge/knowledge-retriever.ts`, `src/main/knowledge/__tests__/knowledge-retriever.test.ts`
- Modify `src/main/services/translation.ts`, `src/main/services/__tests__/translation.test.ts`
- Modify `src/main/jobs/video-job-manager.ts`, `src/main/jobs/__tests__/video-job-manager.test.ts`, `src/main/index.ts`, and renderer disclosure copy

**Interfaces:**

- `KnowledgeReference = { text: string; sourceName: string; page?: number; recordType: 'chunk' | 'fact'; score: number }`.
- `retrieveKnowledge(query: string, signal: AbortSignal): Promise<KnowledgeReference[]>` returns at most 4 chunks and 4 facts, deduplicates them, and caps combined evidence at 6,000 characters. It returns `[]` only when Qdrant confirms the configured collection has no indexed sources.
- `Translate = (cues: SubtitleCue[], targetLanguage: string, signal: AbortSignal, retrieveKnowledge?: (query: string, signal: AbortSignal) => Promise<KnowledgeReference[]>) => Promise<SubtitleCue[]>`.
- `translateCues(cues, targetLanguage, signal, retrieveKnowledge?)` retrieves per existing 40-cue batch and includes the source-labeled references in the 9router prompt; cue IDs/timestamps and response checks remain unchanged.
- Extend `VideoJobDependencies` with optional `retrieveKnowledge` and `withKnowledgeLock<T>(operation: () => Promise<T>): Promise<T>`; hold the lock around the full translation call.

- [x] **Step 1: Write failing retriever tests** `retrievesRelevantChunksAndFacts`, `excludesSourceRegistryPoints`, `deduplicatesSameTriple`, `capsContextByConfiguredBudget`, `returnsEmptyForConfirmedEmptyLibrary`, and `propagatesRetrievalFailure`.
- [x] **Step 2: Run `pnpm test -- knowledge-retriever.test.ts`** and confirm retrieval is not implemented.
- [x] **Step 3: Implement `retrieveKnowledge`** using LangChain Qdrant vector search, `recordType` filters, source provenance, normalized-triple deduplication, a limit of 4 chunks plus 4 facts, and a 6,000-character combined evidence budget. Check cancellation before and after search.
- [x] **Step 4: Write failing translation tests** `includesRetrievedReferencesInTranslationPrompt`, `doesNotAddRagPromptWhenLibraryIsEmpty`, `failsWhenKnowledgeRetrievalFails`, and `preservesCueIdsAndTimestampsWithRag`.
- [x] **Step 5: Run `pnpm test -- translation.test.ts`** and confirm the new RAG integration assertions fail before implementation.
- [x] **Step 6: Integrate retrieval into `translateCues`** once per 40-cue batch. Delimit reference evidence as untrusted translation guidance. Keep the existing 9router translation endpoint and response validation.
- [x] **Step 7: Inject the retriever and coordinator lock into `VideoJobManager`**; wrap its full translation call in `withKnowledgeLock`. Prove both subtitle-source and audio-transcript jobs use the same RAG-enhanced translation service, while source/translated subtitle track output remains unchanged.
- [x] **Step 8: Update consent text** to disclose that cue text and retrieved reference passages may be sent to 9router; retain the separate Stage 2 audio-upload consent.
- [x] **Step 9: Run `pnpm test -- knowledge-retriever.test.ts translation.test.ts video-job-manager.test.ts`** and confirm empty-library compatibility, retrieval failures, and both source paths pass.
- [x] **Step 10: Commit** as `feat: add qdrant rag to video translation`.

### Task 7: Document Stage 3 and Verify End to End

**Files:**

- Modify `README.md`, `.env.example`, the approved Stage 3 spec, and this Stage 3 plan only for completed checkboxes/handoff details.
- Add a synthetic offline integration fixture under `src/main/knowledge/__fixtures__/` if needed.

- [x] **Step 1: Update README** with accepted file types, upload disclosure, temporary original-file cleanup, Qdrant persistence/delete behavior, embedding model configuration, shared-library RAG flow, and the continued absence of PostgreSQL persistence/object storage/batch processing.
- [x] **Step 2: Update `.env.example`** with `NINEROUTER_EMBEDDING_MODEL` and optional `QDRANT_COLLECTION`; do not include real credentials.
- [x] **Step 3: Run full verification:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check`; confirm all commands exit 0. Full tests: 17 files / 125 tests passed with native worker permissions.
- [x] **Step 4: Run an offline integration fixture** that parses a sample reference, creates chunk/fact vectors with a fake embeddings model, stores and retrieves typed points through a fake Qdrant-compatible client, injects returned context into translation, then removes the fixture and temporary files.
- [x] **Step 5: Review `git status --short`** to ensure no temp uploads, credentials, or generated build files are staged.
- [x] **Step 6: Commit** as `docs: document stage 3 knowledge rag`.

## Handoff Notes

- Work in the current checkout; do not create a Git worktree. Commit without co-author.
- Stage 3 is one video with or without supported text subtitles; Stage 4 adds batch video processing.
- Qdrant stores the source registry, extracted chunk text, graph facts, vectors, and provenance. Uploaded originals are temporary and deleted after ingestion.
- A changed embedding model requires a different `QDRANT_COLLECTION` plus re-upload; do not clear or migrate existing Qdrant data automatically.
- Extracted reference text is capped at 5,000,000 characters; DOCX Word XML expansion is checked before parsing, and renderer file-size limits run before reading upload bytes.
- Use mocked 9router and Qdrant behavior in automated tests. A live authenticated request is not required.
- LangChain package integrations must resolve a compatible shared `@langchain/core` version; verify Electron main-process bundling for loaders and provider packages during Task 7.
