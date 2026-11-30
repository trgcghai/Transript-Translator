import { readdirSync } from 'node:fs'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ChatOpenAI } from '@langchain/openai'
import type { EmbeddingsInterface } from '@langchain/core/embeddings'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KnowledgeStore } from '../../knowledge/knowledge-store'
import type { KnowledgeJobEvent } from '../../../shared/knowledge-types'
import { KnowledgeIngestionManager } from '../knowledge-ingestion-manager'

const roots: string[] = []

async function tempRoot(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'knowledge-ingestion-test-'))
  roots.push(path)
  return path
}

afterEach(async () =>
  Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
)

interface Setup {
  manager: KnowledgeIngestionManager
  events: KnowledgeJobEvent[]
  store: {
    ensureKnowledgeCollection: ReturnType<typeof vi.fn>
    findSourceByHash: ReturnType<typeof vi.fn>
    upsertKnowledgePoints: ReturnType<typeof vi.fn>
    deleteKnowledgeSource: ReturnType<typeof vi.fn>
  }
  embeddings: EmbeddingsInterface
  root: string
}

async function setup(
  options: {
    upsert?: () => Promise<void>
    facts?: unknown[]
    terminalDirectoryCounts?: number[]
  } = {}
): Promise<Setup> {
  const root = await tempRoot()
  const events: KnowledgeJobEvent[] = []
  const store = {
    ensureKnowledgeCollection: vi.fn().mockResolvedValue(undefined),
    findSourceByHash: vi.fn().mockResolvedValue(undefined),
    upsertKnowledgePoints: vi.fn(options.upsert ?? (async () => undefined)),
    deleteKnowledgeSource: vi.fn().mockResolvedValue(undefined)
  }
  const embeddings: EmbeddingsInterface = {
    embedQuery: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
    embedDocuments: vi.fn(async (texts: string[]) => texts.map(() => [0.1, 0.2, 0.3]))
  }
  const chatModel = {
    invoke: vi.fn().mockResolvedValue({
      content: JSON.stringify(
        options.facts ?? [
          {
            subject: 'cloud-bridge',
            subjectType: 'Term',
            predicate: 'translates_as',
            object: 'mây cầu',
            objectType: 'Term',
            confidence: 0.9,
            evidence: 'The cloud-bridge means mây cầu.'
          }
        ]
      )
    })
  } as unknown as ChatOpenAI
  const manager = new KnowledgeIngestionManager({
    store: store as unknown as KnowledgeStore,
    embeddings,
    chatModel,
    embeddingModel: 'embed-v1',
    tempRoot: root,
    onEvent: (event) => {
      events.push(event)
      if (['completed', 'duplicate', 'failed', 'cancelled'].includes(event.phase)) {
        options.terminalDirectoryCounts?.push(readdirSync(root).length)
      }
    }
  })
  return { manager, events, store, embeddings, root }
}

function upload(fileName = 'glossary.txt', content = 'The cloud-bridge means mây cầu.') {
  return { fileName, bytes: new TextEncoder().encode(content) }
}

async function waitForTerminal(events: KnowledgeJobEvent[], count = 1): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (
      events.filter((event) =>
        ['completed', 'duplicate', 'failed', 'cancelled'].includes(event.phase)
      ).length >= count
    ) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('Ingestion did not finish')
}

describe('KnowledgeIngestionManager', () => {
  it('indexesTextAndFactsAsTypedPoints', async () => {
    const { manager, events, store } = await setup()
    const { jobId } = await manager.start([upload()])
    await waitForTerminal(events)

    expect(events.at(-1)).toMatchObject({ jobId, phase: 'completed', chunkCount: 1, factCount: 1 })
    const points = vi.mocked(store.upsertKnowledgePoints).mock.calls[0][0]
    expect(points.map((point) => point.payload.recordType).sort()).toEqual([
      'chunk',
      'fact',
      'source'
    ])
    expect(points.every((point) => point.vector.length === 3)).toBe(true)
    expect(store.ensureKnowledgeCollection).toHaveBeenCalledWith(3, 'embed-v1')
  })

  it('reportsExactDuplicateWithoutWritingPoints', async () => {
    const { manager, events, store } = await setup()
    store.findSourceByHash.mockResolvedValue({ sourceId: 'existing-source' })
    await manager.start([upload()])
    await waitForTerminal(events)

    expect(events.at(-1)?.phase).toBe('duplicate')
    expect(store.upsertKnowledgePoints).not.toHaveBeenCalled()
    expect(store.ensureKnowledgeCollection).not.toHaveBeenCalled()
  })

  it('emitsTerminalEventAfterTemporaryFilesAreRemoved', async () => {
    const terminalDirectoryCounts: number[] = []
    const { manager, events } = await setup({ terminalDirectoryCounts })
    await manager.start([upload()])
    await waitForTerminal(events)

    expect(terminalDirectoryCounts).toEqual([0])
  })

  it('keepsSameNameChangedContentAsSeparateSources', async () => {
    const { manager, events, store } = await setup({ facts: [] })
    store.findSourceByHash.mockResolvedValue(undefined)
    await manager.start([upload('shared.md', 'Different reference text.')])
    await waitForTerminal(events)

    expect(store.findSourceByHash).toHaveBeenCalled()
    expect(store.upsertKnowledgePoints).toHaveBeenCalled()
    expect(events.at(-1)?.phase).toBe('completed')
  })

  it('embedsInBatchesOfAtMost64', async () => {
    const { manager, events, embeddings } = await setup({ facts: [] })
    await manager.start([upload('long.txt', 'translation reference '.repeat(8000))])
    await waitForTerminal(events)

    // The manager batches source, chunk, and fact vectors to keep provider requests bounded.
    const embeddingCalls = vi.mocked(embeddings.embedDocuments).mock.calls
    expect(embeddingCalls.length).toBeGreaterThan(1)
    expect(embeddingCalls.every((call) => call[0].length <= 64)).toBe(true)
  })

  it('cleansPartialPointsAndTempFilesOnCancellation', async () => {
    let finishUpsert!: () => void
    const upsert = new Promise<void>((resolve) => (finishUpsert = resolve))
    const { manager, events, store, root } = await setup({ upsert: () => upsert })
    const { jobId } = await manager.start([upload()])
    for (
      let attempt = 0;
      attempt < 200 && store.upsertKnowledgePoints.mock.calls.length === 0;
      attempt++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5))
    }

    const cancellation = manager.cancel(jobId)
    finishUpsert()
    await cancellation
    await waitForTerminal(events)

    expect(events.at(-1)?.phase).toBe('cancelled')
    expect(store.deleteKnowledgeSource).toHaveBeenCalledWith(expect.any(String))
    expect(await readdir(root)).toEqual([])
  })

  it('cleansPartialPointsOnStoreFailure', async () => {
    const { manager, events, store } = await setup({
      upsert: async () => {
        throw new Error('private qdrant response body')
      }
    })
    await manager.start([upload()])
    await waitForTerminal(events)

    expect(events.at(-1)).toMatchObject({
      phase: 'failed',
      message: expect.not.stringContaining('private')
    })
    expect(store.deleteKnowledgeSource).toHaveBeenCalledWith(expect.any(String))
  })

  it('emitsOneTerminalEventPerFile', async () => {
    const { manager, events } = await setup({ facts: [] })
    await manager.start([upload('one.txt'), upload('two.csv')])
    await waitForTerminal(events, 2)

    const terminalEvents = events.filter((event) =>
      ['completed', 'duplicate', 'failed', 'cancelled'].includes(event.phase)
    )
    expect(terminalEvents).toHaveLength(2)
    expect(terminalEvents.map((event) => event.fileName)).toEqual(['one.txt', 'two.csv'])
  })

  it('enforcesUploadLimitsBeforeStartingWork', async () => {
    const { manager } = await setup()

    await expect(
      manager.start(Array.from({ length: 11 }, (_, index) => upload(`${index}.txt`)))
    ).rejects.toThrow('at most 10')
  })
})
