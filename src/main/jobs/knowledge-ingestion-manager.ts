import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import type { EmbeddingsInterface } from '@langchain/core/embeddings'
import type { ChatOpenAI } from '@langchain/openai'
import type { KnowledgeJobEvent, KnowledgeUpload } from '../../shared/knowledge-types'
import {
  maxKnowledgeBatchBytes,
  maxKnowledgeFileBytes,
  maxKnowledgeFiles
} from '../../shared/knowledge-upload-limits'
import { extractKnowledgeFacts } from '../knowledge/graph-extraction'
import { loadKnowledgeFile, splitKnowledgeDocuments } from '../knowledge/documents'
import {
  KnowledgeStore,
  knowledgePointId,
  type KnowledgePoint,
  type KnowledgePointPayload
} from '../knowledge/knowledge-store'
import type { KnowledgeFact } from '../knowledge/types'

const maximumChunksPerSource = 5000
const maximumFactsPerChunk = 8
const embeddingBatchSize = 64
const supportedExtensions = new Set(['.txt', '.md', '.pdf', '.docx'])

interface KnowledgeIngestionDependencies {
  store: KnowledgeStore
  embeddings: EmbeddingsInterface
  chatModel: ChatOpenAI
  embeddingModel: string
  onEvent: (event: KnowledgeJobEvent) => void
  tempRoot?: string
  withLibraryLock?: <T>(operation: () => Promise<T>) => Promise<T>
}

interface ActiveJob {
  controller: AbortController
  promise: Promise<void>
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && /abort|cancel/i.test(error.message)
}

function safeFailureMessage(error: unknown): string {
  if (error instanceof Error && error.message === 'Reference file contains no extractable text') {
    return error.message
  }
  if (
    error instanceof Error &&
    error.message === 'Reference file exceeds the maximum extracted text size'
  ) {
    return error.message
  }
  return 'Could not process this reference file. Check the file and configured services.'
}

async function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new Error('Ingestion aborted')
  let removeListener: () => void = () => {}
  const aborted = new Promise<never>((_, reject) => {
    const onAbort = () => reject(new Error('Ingestion aborted'))
    signal.addEventListener('abort', onAbort, { once: true })
    removeListener = () => signal.removeEventListener('abort', onAbort)
  })
  try {
    return await Promise.race([promise, aborted])
  } finally {
    removeListener()
  }
}

function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error('Ingestion aborted')
}

function factText(fact: KnowledgeFact): string {
  return `${fact.subject} ${fact.predicate} ${fact.object}. Evidence: ${fact.evidence}`
}

export class KnowledgeIngestionManager {
  private readonly jobs = new Map<string, ActiveJob>()

  constructor(private readonly dependencies: KnowledgeIngestionDependencies) {}

  async start(files: KnowledgeUpload[]): Promise<{ jobId: string }> {
    if (!Array.isArray(files) || files.length === 0)
      throw new Error('Select at least one reference file')
    if (files.length > maxKnowledgeFiles)
      throw new Error('Upload at most 10 reference files at a time')
    let batchBytes = 0
    for (const upload of files) {
      if (!upload || typeof upload.fileName !== 'string' || !(upload.bytes instanceof Uint8Array)) {
        throw new Error('Reference upload is malformed')
      }
      batchBytes += upload.bytes.byteLength
    }
    if (batchBytes > maxKnowledgeBatchBytes)
      throw new Error('Reference uploads exceed the 100 MiB batch limit')

    const jobId = randomUUID()
    const controller = new AbortController()
    const operation = () => this.run(jobId, files, controller.signal)
    const promise = (
      this.dependencies.withLibraryLock ? this.dependencies.withLibraryLock(operation) : operation()
    ).finally(() => this.jobs.delete(jobId))
    this.jobs.set(jobId, { controller, promise })
    return { jobId }
  }

  async cancel(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId)
    if (!job) return
    job.controller.abort()
    await job.promise
  }

  async cancelAll(): Promise<void> {
    await Promise.all(Array.from(this.jobs.keys(), (jobId) => this.cancel(jobId)))
  }

  private async run(jobId: string, files: KnowledgeUpload[], signal: AbortSignal): Promise<void> {
    for (const upload of files) {
      await this.processFile(jobId, upload, signal)
    }
  }

  private async processFile(
    jobId: string,
    upload: KnowledgeUpload,
    signal: AbortSignal
  ): Promise<void> {
    const safeBaseName = basename(upload.fileName.replace(/\\/g, '/'))
    const fileName =
      Array.from(safeBaseName)
        .filter((character) => {
          const code = character.charCodeAt(0)
          return code >= 32 && code !== 127
        })
        .join('')
        .slice(0, 255) || 'reference file'
    let tempDirectory: string | undefined
    let sourceId: string | undefined
    let writeAttempted = false
    let terminal = false
    let pendingTerminal:
      | {
          phase: 'completed' | 'duplicate' | 'failed' | 'cancelled'
          metadata: Partial<KnowledgeJobEvent>
        }
      | undefined
    const emit = (phase: KnowledgeJobEvent['phase'], metadata: Partial<KnowledgeJobEvent> = {}) => {
      if (terminal) return
      if (
        phase === 'completed' ||
        phase === 'duplicate' ||
        phase === 'failed' ||
        phase === 'cancelled'
      ) {
        terminal = true
        pendingTerminal = { phase, metadata }
        return
      }
      try {
        this.dependencies.onEvent({ jobId, fileName, phase, ...metadata })
      } catch {
        // Progress reporting must not interrupt cleanup or source indexing.
      }
    }

    try {
      assertNotAborted(signal)
      emit('validating')
      if (upload.bytes.byteLength > maxKnowledgeFileBytes) {
        emit('failed', { message: 'Each reference file must be 25 MiB or smaller.' })
        return
      }
      const extension = extname(fileName).toLowerCase()
      if (!supportedExtensions.has(extension)) {
        emit('failed', {
          message: 'Supported reference files are TXT, Markdown, text-based PDF, and DOCX.'
        })
        return
      }

      const contentHash = createHash('sha256').update(upload.bytes).digest('hex')
      const duplicate = await this.dependencies.store.findSourceByHash(contentHash)
      assertNotAborted(signal)
      if (duplicate) {
        emit('duplicate', {
          sourceId: duplicate.sourceId,
          chunkCount: duplicate.chunkCount,
          factCount: duplicate.factCount,
          message: 'This exact file is already in the reference library.'
        })
        return
      }

      sourceId = randomUUID()
      tempDirectory = await mkdtemp(
        join(this.dependencies.tempRoot ?? tmpdir(), 'transcript-translator-knowledge-')
      )
      const inputPath = join(tempDirectory, `${randomUUID()}${extension}`)
      await writeFile(inputPath, Buffer.from(upload.bytes))

      emit('extracting')
      const documents = await loadKnowledgeFile(inputPath, fileName)
      assertNotAborted(signal)

      emit('chunking')
      const chunks = await splitKnowledgeDocuments(documents)
      if (chunks.length === 0) throw new Error('Reference file contains no extractable text')
      if (chunks.length > maximumChunksPerSource) {
        throw new Error('Reference file exceeds the maximum number of text chunks')
      }
      assertNotAborted(signal)

      emit('extracting-facts', { chunkCount: chunks.length })
      const factsPerChunk: KnowledgeFact[][] = []
      for (const chunk of chunks) {
        assertNotAborted(signal)
        const facts = await extractKnowledgeFacts(chunk, this.dependencies.chatModel, signal)
        factsPerChunk.push(facts.slice(0, maximumFactsPerChunk))
      }
      const factCount = factsPerChunk.reduce((total, facts) => total + facts.length, 0)

      const indexedAt = new Date().toISOString()
      const rawPoints: Array<{
        id: string
        content: string
        payload: KnowledgePointPayload
      }> = []
      const sourcePayload: KnowledgePointPayload = {
        recordType: 'source',
        sourceId,
        contentHash,
        embeddingModel: this.dependencies.embeddingModel,
        displayName: fileName,
        indexedAt,
        chunkCount: chunks.length,
        factCount
      }
      rawPoints.push({
        id: knowledgePointId(sourceId, 'source', 'source'),
        content: `Reference source: ${fileName}`,
        payload: sourcePayload
      })

      chunks.forEach((chunk, index) => {
        const chunkId = knowledgePointId(sourceId!, 'chunk', String(index))
        const payload: KnowledgePointPayload = {
          recordType: 'chunk',
          sourceId: sourceId!,
          contentHash,
          embeddingModel: this.dependencies.embeddingModel,
          displayName: fileName,
          chunkIndex: index,
          ...(typeof chunk.metadata.page === 'number' ? { page: chunk.metadata.page } : {}),
          ...(typeof chunk.metadata.section === 'string' ? { section: chunk.metadata.section } : {})
        }
        rawPoints.push({ id: chunkId, content: chunk.pageContent, payload })
        for (const fact of factsPerChunk[index]) {
          const identity = `${index}:${fact.subject.toLowerCase()}:${fact.predicate}:${fact.object.toLowerCase()}`
          const factPayload: KnowledgePointPayload = {
            ...fact,
            recordType: 'fact',
            sourceId: sourceId!,
            contentHash,
            embeddingModel: this.dependencies.embeddingModel,
            displayName: fileName,
            evidenceChunkId: chunkId
          }
          rawPoints.push({
            id: knowledgePointId(sourceId!, 'fact', identity),
            content: factText(fact),
            payload: factPayload
          })
        }
      })

      emit('embedding', { chunkCount: chunks.length, factCount })
      const points: KnowledgePoint[] = []
      let vectorSize: number | undefined
      for (let offset = 0; offset < rawPoints.length; offset += embeddingBatchSize) {
        assertNotAborted(signal)
        const batch = rawPoints.slice(offset, offset + embeddingBatchSize)
        const vectors = await abortable(
          this.dependencies.embeddings.embedDocuments(batch.map((point) => point.content)),
          signal
        )
        if (
          vectors.length !== batch.length ||
          vectors.some(
            (vector) => vector.length === 0 || vector.some((value) => !Number.isFinite(value))
          )
        ) {
          throw new Error('Embedding provider returned invalid vectors')
        }
        vectorSize ??= vectors[0].length
        if (vectors.some((vector) => vector.length !== vectorSize)) {
          throw new Error('Embedding provider returned inconsistent vector dimensions')
        }
        batch.forEach((point, index) => points.push({ ...point, vector: vectors[index] }))
      }
      assertNotAborted(signal)
      await this.dependencies.store.ensureKnowledgeCollection(
        vectorSize!,
        this.dependencies.embeddingModel
      )
      emit('storing', { chunkCount: chunks.length, factCount })
      writeAttempted = true
      await this.dependencies.store.upsertKnowledgePoints(points)
      assertNotAborted(signal)
      emit('completed', { sourceId, chunkCount: chunks.length, factCount, percent: 100 })
    } catch (error) {
      let cleanupFailed = false
      if (writeAttempted && sourceId) {
        try {
          await this.dependencies.store.deleteKnowledgeSource(sourceId)
        } catch {
          cleanupFailed = true
        }
      }
      if (signal.aborted || isAbortError(error)) {
        emit('cancelled', {
          sourceId,
          message: cleanupFailed
            ? 'Reference indexing was cancelled, but Qdrant cleanup could not be confirmed.'
            : 'Reference indexing was cancelled.'
        })
      } else {
        emit('failed', {
          sourceId,
          message: cleanupFailed
            ? 'Could not remove partial knowledge records. Check Qdrant before retrying.'
            : safeFailureMessage(error)
        })
      }
    } finally {
      if (tempDirectory)
        await rm(tempDirectory, { recursive: true, force: true }).catch(() => undefined)
      if (pendingTerminal) {
        try {
          this.dependencies.onEvent({
            jobId,
            fileName,
            phase: pendingTerminal.phase,
            ...pendingTerminal.metadata
          })
        } catch {
          // Terminal progress reporting must not affect completed cleanup.
        }
      }
    }
  }
}
