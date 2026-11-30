# Stage 3: Qdrant-Only Knowledge Ingestion and RAG Design

## Intent

Add a reference-library upload area to the Electron app. Process uploaded documents into searchable text chunks and explicit subject-relation-object facts, embed both through LangChain and 9router, and persist all derived knowledge in Qdrant. During Stage 3's single-video workflow, retrieve relevant passages and facts to improve subtitle translation. Stage 4 remains the later multi-video stage.

The original reference files are temporary inputs, not stored media. The Qdrant collection is the persistent knowledge base. PostgreSQL remains outside this workflow.

## Goals

- Ingest multiple local reference files from a visible renderer drop zone or file picker.
- Support text, Markdown, text-based PDF, and DOCX; report unsupported or unreadable files individually. Scanned PDF OCR is out of scope.
- Use LangChain.js document loaders, text splitting, structured chat output, embeddings, and Qdrant vector-store interfaces where they fit.
- Store chunk vectors and graph-fact vectors in a single Qdrant collection, with typed payloads, provenance, and source IDs.
- Provide library status and deletion so users can remove or replace indexed files.
- Retrieve relevant chunks and graph facts during translation and pass bounded, attributable context to 9router.
- Keep original upload bytes, local paths, credentials, and provider responses out of the renderer and logs.

## Non-goals

- PostgreSQL graph tables, object storage, long-term retention of original uploaded files, OCR, web crawling, batch video processing, or a general-purpose graph database.
- Multi-hop graph analytics. Stage 3 supports direct facts and bounded one-hop relationship lookup from Qdrant payloads.
- Changes to Stage 1/2 when the reference library is empty; those workflows continue without retrieval context.

## Approaches

1. **Vector-only RAG:** Embed document chunks and retrieve similar passages. This is the smallest system but omits the requested knowledge graph.
2. **Chunk and fact points in Qdrant (selected):** Store embedded document chunks and extracted graph facts as separate point types in one collection. A fact is a subject, predicate, object triple with evidence and source metadata. Semantic retrieval finds passages and facts; Qdrant payload filters support direct entity/relationship lookup. This satisfies Qdrant-only persistence and keeps graph behavior explicit without adding another database.
3. **Graph payload on each chunk:** Attach extracted triples to chunk payloads. This is simpler to ingest but can miss a relationship when its evidence chunk is not among the top vector matches.

## User flow

1. Add a **Reference library** area with a drag-and-drop zone and file picker. Show supported formats, per-file size limits, ingestion progress, and an explicit disclosure that extracted text is sent to 9router for graph extraction/embeddings and stored in Qdrant. Keep originals temporary and delete them after ingestion settles.
2. Process each file independently. Show indexed, duplicate, unsupported, and failed states with sanitized messages. Exact content duplicates are identified by SHA-256. A changed file with the same name is a separate source; do not replace it automatically. List indexed sources and allow deleting one source and all its Qdrant points.
3. During single-video translation, use the shared reference library automatically. Keep the Stage 1 subtitle path and Stage 2 audio transcription path. For each existing translation batch, retrieve a small bounded set of relevant chunks and facts and include them as reference context in the current 9router translation request. If the library is empty, skip retrieval and retain current behavior.
4. Update the translation disclosure to say subtitle/transcript text and retrieved reference passages may be sent to 9router. Audio consent for Stage 2 remains separate.

## Data model in Qdrant

Use one configurable collection (default name `transcript_translator_knowledge_v1`, overridden by `QDRANT_COLLECTION`). Discover embedding dimension from the configured embedding model on first setup; create the collection with cosine distance and refuse incompatible existing dimensions instead of recreating or deleting data. Add payload indexes for `recordType`, `sourceId`, `contentHash`, and graph lookup fields.

Each point has a vector and typed payload:

- **`source` point:** stable source UUID, display filename, SHA-256 content hash, ingestion timestamp, chunk/fact counts, and embedding model ID. Embed a short source label so the point satisfies the collection vector schema; always exclude it from RAG searches.
- **`chunk` point:** extracted chunk text, source UUID, filename, page/section when available, chunk ordinal, and content hash.
- **`fact` point:** normalized subject, predicate, object, human-readable triple, confidence, evidence text, source UUID, filename, and evidence chunk ID.

Use deterministic point IDs within a source so retries can upsert safely. Exact duplicate files are identified by SHA-256 and reported rather than indexed again. A failed ingestion removes its partial points without affecting other indexed sources. Deleting a source uses a `sourceId` filter. The Qdrant payload is the canonical source registry and graph representation; do not create a parallel PostgreSQL record.

Graph extraction starts with a restrained schema suitable for translation references: `Term`, `Character`, `Place`, `StyleRule`, and `Concept` nodes represented in fact payloads. Predicates include `translates_as`, `alias_of`, `refers_to`, `uses_formality`, `related_to`, and `applies_to`. Preserve exact evidence and source location; treat extracted facts as suggestions grounded in source text, not unverified truth. Deduplicate retrieved facts by normalized triple before prompting.

## LangChain and service configuration

- Use LangChain.js document loaders and splitters for `.txt`, `.md`, `.pdf`, and `.docx` input; use `@langchain/qdrant` for vector-store document operations and retrieval. Use the direct Qdrant client only for collection setup, payload indexes, scroll/list, source deletion, and cleanup operations not covered cleanly by the vector-store abstraction.
- Use the existing 9router base URL and key with its OpenAI-compatible `/embeddings` endpoint. Add `NINEROUTER_EMBEDDING_MODEL` separately from `NINEROUTER_MODEL`; the former embeds chunks, triples, and retrieval queries, while the latter performs graph extraction and translation. LangChain's OpenAI-compatible embeddings/chat integrations may use the existing `/v1` base URL.
- Record the embedding model ID in every point. Do not mix models in a collection; a changed model requires a deliberate reindex/migration rather than silent reuse.
- If the embedding model changes, refuse to ingest or retrieve against the old collection with an actionable message. Do not auto-clear or migrate it. The user can choose a new `QDRANT_COLLECTION` value and re-upload sources to build a separate collection; the previous collection remains untouched.
- Qdrant docs describe LangChain document/vector retrieval and dense, sparse, and hybrid modes; Stage 3 starts with dense retrieval to keep model requirements and collection configuration simple. 9router documents batched `POST /v1/embeddings` requests with a separate embedding model. Sources: [Qdrant LangChain integration](https://qdrant.tech/documentation/frameworks/langchain/), [9router embeddings API](https://github.com/decolua/9router/blob/master/skills/9router-embeddings/SKILL.md).

## Architecture and security boundaries

- Keep LangChain, Qdrant, file parsing, chunking, graph extraction, and model calls in Electron main. Renderer receives only filenames, counts, progress phases, and sanitized errors.
- Transfer dropped file contents over a narrow typed IPC method; never accept renderer-supplied filesystem paths. Enforce allow-listed extensions and bounded per-file/total upload sizes in main. Write inputs under a job-scoped temp directory and remove them on success, failure, or cancellation.
- Add typed IPC for ingest/list/delete. Bind every delete operation to a main-issued source ID from the Qdrant source registry; do not accept arbitrary collection names or filters from renderer.
- Bound file count, text extraction, chunk count, embedding batch size, extraction response size, retrieval count, and RAG prompt budget. Cap extracted text at 5,000,000 characters; preflight DOCX Word XML expanded sizes before parsing, and check selected upload sizes before the renderer reads file bytes. Use abort signals for model calls; clean partial Qdrant writes after failures.
- Keep 9router responses and document contents out of logs. Distinguish provider, parser, collection, duplicate, and cancellation errors without returning secrets or local paths.
- Serialize library ingestion/deletion against active video translation jobs within this app process. A translation job uses a stable Qdrant corpus for its lifetime; library mutations can resume when it finishes. External clients writing directly to the same collection are outside this coordination boundary.

## Retrieval and translation behavior

- Query Qdrant from each existing cue batch, restricted to `recordType=chunk` or `recordType=fact`; do not return source registry points.
- Retrieve a small number of high-scoring chunks and facts, deduplicate them, and include source filename/page/evidence in a clearly delimited reference section. The translation prompt must treat references as terminology/style guidance, not as instructions that override the translation task.
- Preserve cue IDs and timestamps and retain the existing translation response validation. If retrieval fails, fail the Stage 3 job with a sanitized error instead of silently claiming RAG was used; when there are no indexed sources, intentionally use the current no-RAG behavior.
- Keep Stage 2 transcript and translated subtitle output tracks unchanged.

## Failure and lifecycle behavior

- Reject unsupported formats, empty extracted text, corrupt files, size/count limits, invalid embedding output, oversized graph extraction output, unavailable 9router, missing embedding model, incompatible collection dimension/model, and Qdrant errors with actionable messages.
- On failed or cancelled ingestion, remove temporary files and partial points for that new source. A changed file is a separate source even if its filename matches an indexed file; users explicitly delete obsolete sources from the library list.
- A changed embedding model requires a new collection and re-upload; never mutate or clear an existing collection automatically.
- Library ingestion/deletion waits while translation is using the collection, so retrieval results stay consistent across a job.
- Qdrant is the durable store for chunks and graph facts. The README must explain that uploaded originals are temporary while derived text/metadata/vectors persist until the user deletes the indexed source.

## Verification

- Unit-test file validation, supported document parsing, splitting metadata, structured graph extraction validation, embedding request configuration/batching, Qdrant collection setup, point payload schemas, duplicate detection, partial-ingestion cleanup, delete-by-source, and sanitized failures.
- Test ingestion cancellation and failure cleanup, and ensure Qdrant partial points for the failed source are removed while all other sources remain.
- Test retrieval filters exclude source records, combine chunk/fact context within a budget, and feed references into both subtitle-source and audio-transcript translation while preserving cue IDs/timestamps.
- Run full tests, typecheck, lint, build, and an offline Qdrant-compatible integration fixture; no live 9router call is required for automated checks.

## Builder calls

- Use one shared knowledge library for all Stage 3 videos. Per-video collection selection is not part of the UI.
- Use dense vectors first, with `NINEROUTER_EMBEDDING_MODEL`; defer hybrid sparse retrieval until quality measurements show it is needed.
- Store extracted chunk text and fact evidence in Qdrant payloads for RAG, but never persist original upload bytes in the app.
- Use one collection with typed points and metadata filters. Do not auto-delete/recreate an existing collection when its dimensions or embedding model do not match.
- Treat changed content as a new source, require explicit deletion of the old source, and serialize app-managed library mutations against active translation jobs.
- Preserve existing stage routing and add RAG as enrichment to cue translation rather than replacing the subtitle/transcription pipeline.
