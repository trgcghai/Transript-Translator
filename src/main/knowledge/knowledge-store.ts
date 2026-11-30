import { createHash } from 'node:crypto'
import type { EmbeddingsInterface } from '@langchain/core/embeddings'
import { QdrantVectorStore } from '@langchain/qdrant'
import type { QdrantClient, Schemas } from '@qdrant/js-client-rest'
import type { ServiceConfig } from '../services/config'
import type { KnowledgeSource } from '../../shared/knowledge-types'
import type { KnowledgeFact, KnowledgeEntityType, KnowledgePredicate } from './types'

interface KnowledgeSourcePayload {
  recordType: 'source'
  sourceId: string
  contentHash: string
  embeddingModel: string
  displayName: string
  indexedAt: string
  chunkCount: number
  factCount: number
}

interface KnowledgeChunkPayload {
  recordType: 'chunk'
  sourceId: string
  contentHash: string
  embeddingModel: string
  displayName: string
  chunkIndex: number
  page?: number
  section?: string
}

interface KnowledgeFactPayload extends KnowledgeFact {
  recordType: 'fact'
  sourceId: string
  contentHash: string
  embeddingModel: string
  displayName: string
  evidenceChunkId: string
  subjectType: KnowledgeEntityType
  predicate: KnowledgePredicate
}

export type KnowledgePointPayload =
  KnowledgeSourcePayload | KnowledgeChunkPayload | KnowledgeFactPayload

export interface KnowledgePoint {
  id: string
  vector: number[]
  content: string
  payload: KnowledgePointPayload
}

export interface KnowledgeResult {
  id: string
  score: number
  content: string
  recordType: 'chunk' | 'fact'
  sourceId: string
  displayName: string
  contentHash: string
  embeddingModel: string
  page?: number
  section?: string
  evidence?: string
  subject?: string
  predicate?: string
  object?: string
  confidence?: number
}

const payloadIndexes: Array<{ field_name: string; field_schema: 'keyword' | 'integer' }> = [
  { field_name: 'recordType', field_schema: 'keyword' },
  { field_name: 'sourceId', field_schema: 'keyword' },
  { field_name: 'contentHash', field_schema: 'keyword' },
  { field_name: 'embeddingModel', field_schema: 'keyword' },
  { field_name: 'subject', field_schema: 'keyword' },
  { field_name: 'subjectType', field_schema: 'keyword' },
  { field_name: 'predicate', field_schema: 'keyword' },
  { field_name: 'object', field_schema: 'keyword' },
  { field_name: 'objectType', field_schema: 'keyword' }
]

function isMissingCollection(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'status' in error && error.status === 404)
}

function qdrantOperationError(): Error {
  return new Error('Qdrant knowledge operation failed')
}

function getVectorSize(info: Schemas['CollectionInfo']): number | undefined {
  const vectors = info.config.params.vectors
  const size =
    vectors && typeof vectors === 'object' ? (vectors as { size?: unknown }).size : undefined
  if (typeof size === 'number') return size
  return undefined
}

function mapSource(
  payload: Record<string, unknown> | null | undefined
): KnowledgeSource | undefined {
  if (!payload || payload.recordType !== 'source') return undefined
  const { sourceId, displayName, contentHash, indexedAt, chunkCount, factCount, embeddingModel } =
    payload
  if (
    typeof sourceId !== 'string' ||
    typeof displayName !== 'string' ||
    typeof contentHash !== 'string' ||
    typeof indexedAt !== 'string' ||
    typeof chunkCount !== 'number' ||
    typeof factCount !== 'number' ||
    typeof embeddingModel !== 'string'
  ) {
    return undefined
  }
  return { sourceId, displayName, contentHash, indexedAt, chunkCount, factCount, embeddingModel }
}

export function knowledgePointId(
  sourceId: string,
  type: KnowledgePointPayload['recordType'],
  identity: string
): string {
  const bytes = createHash('sha256')
    .update(`transcript-translator:${sourceId}:${type}:${identity}`)
    .digest()
  bytes[6] = (bytes[6] & 0x0f) | 0x50
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.subarray(0, 16).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export class KnowledgeStore {
  constructor(
    private readonly config: ServiceConfig,
    private readonly client: QdrantClient,
    private readonly embeddings?: EmbeddingsInterface
  ) {}

  private get collection(): string {
    return this.config.qdrantCollection
  }

  async ensureKnowledgeCollection(vectorSize: number, embeddingModel: string): Promise<void> {
    let info: Schemas['CollectionInfo'] | undefined
    try {
      info = await this.client.getCollection(this.collection)
    } catch (error) {
      if (!isMissingCollection(error)) throw qdrantOperationError()
    }

    if (!info) {
      try {
        await this.client.createCollection(this.collection, {
          vectors: { size: vectorSize, distance: 'Cosine' },
          metadata: { embeddingModel }
        })
      } catch {
        throw qdrantOperationError()
      }
    } else {
      if (getVectorSize(info) !== vectorSize) {
        throw new Error('Configured Qdrant collection is incompatible with the embedding dimension')
      }
      const storedModel = (
        info as Schemas['CollectionInfo'] & { metadata?: Record<string, unknown> }
      ).metadata?.embeddingModel
      if (typeof storedModel === 'string' && storedModel !== embeddingModel) {
        throw new Error('Configured Qdrant collection uses a different embedding model')
      }
      const sources = await this.readSources()
      if (sources.some((source) => source.embeddingModel !== embeddingModel)) {
        throw new Error('Configured Qdrant collection uses a different embedding model')
      }
    }

    try {
      for (const index of payloadIndexes) {
        await this.client.createPayloadIndex(this.collection, index)
      }
    } catch {
      throw qdrantOperationError()
    }
  }

  async findSourceByHash(hash: string): Promise<KnowledgeSource | undefined> {
    const { points } = await this.scroll({
      must: [
        { key: 'recordType', match: { value: 'source' } },
        { key: 'contentHash', match: { value: hash } }
      ]
    })
    return mapSource(points[0]?.payload)
  }

  async listKnowledgeSources(): Promise<KnowledgeSource[]> {
    try {
      await this.client.getCollection(this.collection)
    } catch (error) {
      if (isMissingCollection(error)) return []
      throw qdrantOperationError()
    }
    const sources = await this.readSources()
    return sources.sort(
      (a, b) => a.displayName.localeCompare(b.displayName) || a.indexedAt.localeCompare(b.indexedAt)
    )
  }

  async upsertKnowledgePoints(points: KnowledgePoint[]): Promise<void> {
    if (points.length === 0) return
    try {
      await this.client.upsert(this.collection, {
        wait: true,
        points: points.map((point) => ({
          id: point.id,
          vector: point.vector,
          payload: { ...point.payload, content: point.content, metadata: point.payload }
        }))
      })
    } catch {
      throw qdrantOperationError()
    }
  }

  async deleteKnowledgeSource(sourceId: string): Promise<void> {
    try {
      await this.client.delete(this.collection, {
        wait: true,
        filter: { must: [{ key: 'sourceId', match: { value: sourceId } }] }
      })
    } catch {
      throw qdrantOperationError()
    }
  }

  async searchKnowledge(
    query: string,
    limit: number,
    recordTypes: Array<'chunk' | 'fact'>
  ): Promise<KnowledgeResult[]> {
    if (recordTypes.length === 0 || limit < 1 || !query.trim()) return []
    let info: Schemas['CollectionInfo']
    try {
      info = await this.client.getCollection(this.collection)
    } catch (error) {
      if (isMissingCollection(error)) return []
      throw qdrantOperationError()
    }

    const storedModel = (info as Schemas['CollectionInfo'] & { metadata?: Record<string, unknown> })
      .metadata?.embeddingModel
    if (!this.config.ninerouterEmbeddingModel) {
      throw new Error('NINEROUTER_EMBEDDING_MODEL is required for knowledge search')
    }
    if (typeof storedModel === 'string' && storedModel !== this.config.ninerouterEmbeddingModel) {
      throw new Error('Configured Qdrant collection uses a different embedding model')
    }
    if (!this.embeddings) {
      throw new Error('NINEROUTER_EMBEDDING_MODEL is required for knowledge search')
    }
    try {
      const sources = await this.readSources()
      if (
        sources.some((source) => source.embeddingModel !== this.config.ninerouterEmbeddingModel)
      ) {
        throw new Error('Configured Qdrant collection uses a different embedding model')
      }
      const store = await QdrantVectorStore.fromExistingCollection(this.embeddings, {
        client: this.client,
        collectionName: this.collection,
        contentPayloadKey: 'content',
        metadataPayloadKey: 'metadata'
      })
      const results = await store.similaritySearchWithScore(query, limit, {
        must: [{ key: 'recordType', match: { any: recordTypes } }]
      })
      return results.flatMap(([document, score]) => {
        const metadata = document.metadata as Record<string, unknown>
        if (
          (metadata.recordType !== 'chunk' && metadata.recordType !== 'fact') ||
          typeof metadata.sourceId !== 'string' ||
          typeof metadata.displayName !== 'string' ||
          typeof metadata.contentHash !== 'string' ||
          typeof metadata.embeddingModel !== 'string'
        ) {
          return []
        }
        return [
          {
            id: String(document.id ?? ''),
            score,
            content: document.pageContent,
            recordType: metadata.recordType,
            sourceId: metadata.sourceId,
            displayName: metadata.displayName,
            contentHash: metadata.contentHash,
            embeddingModel: metadata.embeddingModel,
            ...(typeof metadata.page === 'number' ? { page: metadata.page } : {}),
            ...(typeof metadata.section === 'string' ? { section: metadata.section } : {}),
            ...(typeof metadata.evidence === 'string' ? { evidence: metadata.evidence } : {}),
            ...(typeof metadata.subject === 'string' ? { subject: metadata.subject } : {}),
            ...(typeof metadata.predicate === 'string' ? { predicate: metadata.predicate } : {}),
            ...(typeof metadata.object === 'string' ? { object: metadata.object } : {}),
            ...(typeof metadata.confidence === 'number' ? { confidence: metadata.confidence } : {})
          }
        ]
      })
    } catch (error) {
      if (error instanceof Error && error.message.includes('different embedding model')) throw error
      throw qdrantOperationError()
    }
  }

  private async readSources(): Promise<KnowledgeSource[]> {
    const sources: KnowledgeSource[] = []
    let offset: Schemas['ExtendedPointId'] | undefined
    do {
      const page = await this.scroll(
        { must: [{ key: 'recordType', match: { value: 'source' } }] },
        offset
      )
      for (const point of page.points) {
        const source = mapSource(point.payload)
        if (source) sources.push(source)
      }
      const nextOffset = page.next_page_offset
      offset =
        typeof nextOffset === 'string' || typeof nextOffset === 'number' ? nextOffset : undefined
    } while (offset !== undefined)
    return sources
  }

  private async scroll(filter: Schemas['Filter'], offset?: Schemas['ExtendedPointId']) {
    try {
      return await this.client.scroll(this.collection, {
        filter,
        limit: 256,
        offset,
        with_payload: true,
        with_vector: false
      })
    } catch (error) {
      if (isMissingCollection(error)) return { points: [], next_page_offset: null }
      throw qdrantOperationError()
    }
  }
}
