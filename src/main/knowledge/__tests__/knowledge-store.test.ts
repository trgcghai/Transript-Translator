import { describe, expect, it, vi } from 'vitest'
import type { QdrantClient } from '@qdrant/js-client-rest'
import type { EmbeddingsInterface } from '@langchain/core/embeddings'
import type { ServiceConfig } from '../../services/config'
import { KnowledgeStore, knowledgePointId } from '../knowledge-store'

const config: ServiceConfig = {
  qdrantUrl: 'https://qdrant.example',
  qdrantCollection: 'knowledge',
  ninerouterEmbeddingModel: 'embed-v1'
}

function makeClient(overrides: Record<string, unknown> = {}): QdrantClient {
  return {
    getCollections: vi.fn().mockResolvedValue({ collections: [{ name: 'knowledge' }] }),
    getCollection: vi
      .fn()
      .mockResolvedValue({ config: { params: { vectors: { size: 3, distance: 'Cosine' } } } }),
    createCollection: vi.fn().mockResolvedValue(true),
    createPayloadIndex: vi.fn().mockResolvedValue({ status: 'completed' }),
    scroll: vi.fn().mockResolvedValue({ points: [], next_page_offset: null }),
    upsert: vi.fn().mockResolvedValue({ status: 'completed' }),
    delete: vi.fn().mockResolvedValue({ status: 'completed' }),
    query: vi.fn().mockResolvedValue({ points: [] }),
    ...overrides
  } as unknown as QdrantClient
}

function makeEmbeddings(): EmbeddingsInterface {
  return { embedQuery: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]), embedDocuments: vi.fn() }
}

function sourcePoint(sourceId: string, embeddingModel = 'embed-v1') {
  return {
    id: knowledgePointId(sourceId, 'source', 'source'),
    vector: [0.1, 0.2, 0.3],
    payload: {
      recordType: 'source',
      sourceId,
      contentHash: `hash-${sourceId}`,
      embeddingModel,
      displayName: `${sourceId}.txt`,
      indexedAt: '2026-11-30T00:00:00.000Z',
      chunkCount: 2,
      factCount: 1
    }
  }
}

describe('KnowledgeStore collection and source operations', () => {
  it('createsCollectionWithEmbeddingDimension', async () => {
    const client = makeClient({ getCollection: vi.fn().mockRejectedValue({ status: 404 }) })
    const store = new KnowledgeStore(config, client, makeEmbeddings())

    await store.ensureKnowledgeCollection(3, 'embed-v1')

    expect(client.createCollection).toHaveBeenCalledWith('knowledge', {
      vectors: { size: 3, distance: 'Cosine' },
      metadata: { embeddingModel: 'embed-v1' }
    })
  })

  it('createsRequiredPayloadIndexes', async () => {
    const client = makeClient({ getCollection: vi.fn().mockRejectedValue({ status: 404 }) })
    await new KnowledgeStore(config, client, makeEmbeddings()).ensureKnowledgeCollection(
      3,
      'embed-v1'
    )

    const indexedFields = vi
      .mocked(client.createPayloadIndex)
      .mock.calls.map((call) => call[1].field_name)
    expect(indexedFields).toContain('recordType')
    expect(indexedFields).toContain('sourceId')
    expect(indexedFields).toContain('contentHash')
    expect(indexedFields).toContain('predicate')
  })

  it('reusesCompatibleCollection', async () => {
    const client = makeClient()
    const store = new KnowledgeStore(config, client, makeEmbeddings())

    await store.ensureKnowledgeCollection(3, 'embed-v1')

    expect(client.createCollection).not.toHaveBeenCalled()
    expect(client.recreateCollection).toBeUndefined()
  })

  it('rejectsIncompatibleCollectionWithoutDeletingData', async () => {
    const client = makeClient({
      getCollection: vi
        .fn()
        .mockResolvedValue({ config: { params: { vectors: { size: 2, distance: 'Cosine' } } } })
    })

    await expect(
      new KnowledgeStore(config, client, makeEmbeddings()).ensureKnowledgeCollection(3, 'embed-v1')
    ).rejects.toThrow('incompatible')
    expect(client.createCollection).not.toHaveBeenCalled()
    expect(client.deleteCollection).toBeUndefined()
  })

  it('listsOnlySourcePoints', async () => {
    const client = makeClient({
      scroll: vi.fn().mockResolvedValue({
        points: [
          { id: 'p1', payload: sourcePoint('s1').payload },
          { id: 'p2', payload: { recordType: 'chunk' } }
        ],
        next_page_offset: null
      })
    })
    const sources = await new KnowledgeStore(
      config,
      client,
      makeEmbeddings()
    ).listKnowledgeSources()

    expect(vi.mocked(client.scroll).mock.calls[0][1]?.filter).toMatchObject({
      must: [{ key: 'recordType', match: { value: 'source' } }]
    })
    expect(sources).toHaveLength(1)
    expect(sources[0].sourceId).toBe('s1')
  })

  it('listsNoSourcesWhenCollectionDoesNotExist', async () => {
    const client = makeClient({ getCollection: vi.fn().mockRejectedValue({ status: 404 }) })

    await expect(
      new KnowledgeStore(config, client, makeEmbeddings()).listKnowledgeSources()
    ).resolves.toEqual([])
  })

  it('deletesOnlyRequestedSource', async () => {
    const client = makeClient()
    await new KnowledgeStore(config, client, makeEmbeddings()).deleteKnowledgeSource('source-2')

    expect(client.delete).toHaveBeenCalledWith('knowledge', {
      wait: true,
      filter: { must: [{ key: 'sourceId', match: { value: 'source-2' } }] }
    })
  })

  it('findsSourcesByExactContentHash', async () => {
    const client = makeClient({
      scroll: vi
        .fn()
        .mockResolvedValue({ points: [{ id: 'source', payload: sourcePoint('s1').payload }] })
    })
    const source = await new KnowledgeStore(config, client, makeEmbeddings()).findSourceByHash(
      'hash-s1'
    )

    expect(source?.sourceId).toBe('s1')
    expect(vi.mocked(client.scroll).mock.calls[0][1]?.filter).toMatchObject({
      must: [
        { key: 'recordType', match: { value: 'source' } },
        { key: 'contentHash', match: { value: 'hash-s1' } }
      ]
    })
  })

  it('treatsMissingCollectionAsNoDuplicateSource', async () => {
    const client = makeClient({ scroll: vi.fn().mockRejectedValue({ status: 404 }) })

    await expect(
      new KnowledgeStore(config, client, makeEmbeddings()).findSourceByHash('hash-s1')
    ).resolves.toBeUndefined()
  })

  it('createsStableUuidPointIds', () => {
    const first = knowledgePointId('source-1', 'chunk', 'chunk-3')

    expect(first).toBe(knowledgePointId('source-1', 'chunk', 'chunk-3'))
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})

describe('KnowledgeStore retrieval', () => {
  it('filtersOutSourceRegistryPoints', async () => {
    const client = makeClient({
      query: vi.fn().mockResolvedValue({
        points: [
          {
            id: 'chunk',
            score: 0.9,
            payload: {
              content: 'Reference paragraph',
              metadata: {
                recordType: 'chunk',
                sourceId: 's1',
                displayName: 'reference.txt',
                contentHash: 'hash-s1',
                embeddingModel: 'embed-v1'
              }
            }
          }
        ]
      })
    })

    const results = await new KnowledgeStore(config, client, makeEmbeddings()).searchKnowledge(
      'translation',
      4,
      ['chunk']
    )

    expect(vi.mocked(client.query).mock.calls[0][1]?.filter).toMatchObject({
      must: [{ key: 'recordType', match: { any: ['chunk'] } }]
    })
    expect(results).toHaveLength(1)
  })

  it('searchesChunksAndFactsOnly', async () => {
    const client = makeClient()
    await new KnowledgeStore(config, client, makeEmbeddings()).searchKnowledge('translation', 8, [
      'chunk',
      'fact'
    ])

    expect(vi.mocked(client.query).mock.calls[0][1]?.filter).toMatchObject({
      must: [{ key: 'recordType', match: { any: ['chunk', 'fact'] } }]
    })
  })

  it('returnsSourceProvenance', async () => {
    const client = makeClient({
      query: vi.fn().mockResolvedValue({
        points: [
          {
            id: 'chunk-1',
            score: 0.8,
            payload: {
              content: 'Term evidence',
              metadata: {
                recordType: 'chunk',
                sourceId: 's1',
                displayName: 'glossary.pdf',
                contentHash: 'hash-s1',
                embeddingModel: 'embed-v1',
                page: 2
              }
            }
          }
        ]
      })
    })
    const results = await new KnowledgeStore(config, client, makeEmbeddings()).searchKnowledge(
      'term',
      4,
      ['chunk']
    )

    expect(results[0]).toMatchObject({
      content: 'Term evidence',
      recordType: 'chunk',
      sourceId: 's1',
      displayName: 'glossary.pdf',
      page: 2
    })
  })

  it('returnsEmptyIfCollectionDoesNotExist', async () => {
    const client = makeClient({ getCollection: vi.fn().mockRejectedValue({ status: 404 }) })

    await expect(
      new KnowledgeStore(config, client, makeEmbeddings()).searchKnowledge('term', 4, ['chunk'])
    ).resolves.toEqual([])
    expect(client.query).not.toHaveBeenCalled()
  })

  it('rejectsEmbeddingModelMismatch', async () => {
    const client = makeClient({
      scroll: vi
        .fn()
        .mockResolvedValue({ points: [{ payload: sourcePoint('s1', 'old-model').payload }] })
    })

    await expect(
      new KnowledgeStore(config, client, makeEmbeddings()).searchKnowledge('term', 4, ['chunk'])
    ).rejects.toThrow('embedding model')
  })

  it('rejectsQdrantFailuresWithoutRawBody', async () => {
    const client = makeClient({
      getCollection: vi.fn().mockRejectedValue(new Error('provider response body: secret'))
    })

    await expect(
      new KnowledgeStore(config, client, makeEmbeddings()).searchKnowledge('term', 4, ['chunk'])
    ).rejects.toThrow('Qdrant knowledge operation failed')
  })
})
