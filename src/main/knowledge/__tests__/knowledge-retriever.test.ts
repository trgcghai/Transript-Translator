import { describe, expect, it, vi } from 'vitest'
import type { KnowledgeStore, KnowledgeResult } from '../knowledge-store'
import { createKnowledgeRetriever, formatKnowledgeReference } from '../knowledge-retriever'

const source = {
  sourceId: 'source-1',
  displayName: 'glossary.pdf',
  contentHash: 'hash-1',
  indexedAt: '2026-11-30T00:00:00.000Z',
  chunkCount: 2,
  factCount: 1,
  embeddingModel: 'embed-v1'
}

function result(
  recordType: 'chunk' | 'fact',
  overrides: Partial<KnowledgeResult> = {}
): KnowledgeResult {
  return {
    id: `${recordType}-1`,
    score: 0.9,
    content: 'The cloud-bridge means mây cầu.',
    recordType,
    sourceId: source.sourceId,
    displayName: source.displayName,
    contentHash: source.contentHash,
    embeddingModel: source.embeddingModel,
    ...(recordType === 'fact'
      ? {
          subject: 'cloud-bridge',
          predicate: 'translates_as',
          object: 'mây cầu',
          evidence: 'The cloud-bridge means mây cầu.',
          confidence: 0.9
        }
      : {}),
    ...overrides
  }
}

function makeStore(searchResults: KnowledgeResult[] = [result('chunk'), result('fact')]) {
  return {
    listKnowledgeSources: vi.fn().mockResolvedValue([source]),
    searchKnowledge: vi.fn(
      async (_query: string, _limit: number, recordTypes: Array<'chunk' | 'fact'>) =>
        searchResults.filter((item) => recordTypes.includes(item.recordType))
    )
  }
}

describe('knowledge retriever', () => {
  it('retrievesRelevantChunksAndFacts', async () => {
    const store = makeStore()
    const retrieve = createKnowledgeRetriever(store as unknown as KnowledgeStore)
    const references = await retrieve('cloud-bridge', new AbortController().signal)

    expect(references.map((reference) => reference.recordType)).toEqual(['chunk', 'fact'])
    expect(references[0]).toMatchObject({
      text: expect.stringContaining('cloud-bridge'),
      sourceName: 'glossary.pdf'
    })
  })

  it('excludesSourceRegistryPoints', async () => {
    const store = makeStore()
    const retrieve = createKnowledgeRetriever(store as unknown as KnowledgeStore)
    await retrieve('cloud-bridge', new AbortController().signal)

    expect(store.searchKnowledge).toHaveBeenCalledWith('cloud-bridge', 4, ['chunk'])
    expect(store.searchKnowledge).toHaveBeenCalledWith('cloud-bridge', 4, ['fact'])
  })

  it('deduplicatesSameTriple', async () => {
    const fact = result('fact')
    const store = makeStore([
      result('chunk'),
      fact,
      { ...fact, id: 'fact-2', displayName: 'other.pdf' }
    ])
    const references = await createKnowledgeRetriever(store as unknown as KnowledgeStore)(
      'cloud-bridge',
      new AbortController().signal
    )

    expect(references.filter((reference) => reference.recordType === 'fact')).toHaveLength(1)
  })

  it('capsContextByConfiguredBudget', async () => {
    const store = makeStore([
      result('chunk', { content: 'x'.repeat(5900) }),
      result('fact', { content: 'y'.repeat(2000), evidence: 'y'.repeat(2000) })
    ])
    const references = await createKnowledgeRetriever(store as unknown as KnowledgeStore)(
      'cloud-bridge',
      new AbortController().signal
    )

    expect(references.map(formatKnowledgeReference).join('\n').length).toBeLessThanOrEqual(6000)
  })

  it('returnsEmptyForConfirmedEmptyLibrary', async () => {
    const store = makeStore()
    store.listKnowledgeSources.mockResolvedValue([])

    await expect(
      createKnowledgeRetriever(store as unknown as KnowledgeStore)(
        'term',
        new AbortController().signal
      )
    ).resolves.toEqual([])
    expect(store.searchKnowledge).not.toHaveBeenCalled()
  })

  it('propagatesRetrievalFailure', async () => {
    const store = makeStore()
    store.listKnowledgeSources.mockRejectedValue(new Error('Qdrant knowledge operation failed'))

    await expect(
      createKnowledgeRetriever(store as unknown as KnowledgeStore)(
        'term',
        new AbortController().signal
      )
    ).rejects.toThrow('Qdrant knowledge operation failed')
  })
})
