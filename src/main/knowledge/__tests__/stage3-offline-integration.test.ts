import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EmbeddingsInterface } from '@langchain/core/embeddings'
import type { ChatOpenAI } from '@langchain/openai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import type { KnowledgeJobEvent } from '../../../shared/knowledge-types'
import type { KnowledgeStore, KnowledgePoint, KnowledgeResult } from '../knowledge-store'
import { KnowledgeIngestionManager } from '../../jobs/knowledge-ingestion-manager'
import { createKnowledgeRetriever } from '../knowledge-retriever'
import { translateCues } from '../../services/translation'

const fixturePath = join(__dirname, '..', '__fixtures__', 'glossary.txt')
const originalFetch = globalThis.fetch
const tempRoots: string[] = []

afterEach(async () => {
  globalThis.fetch = originalFetch
  vi.unstubAllEnvs()
  await Promise.all(tempRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Stage 3 offline integration', () => {
  it('ingests a reference, retrieves typed Qdrant points, and uses them in translation', async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'stage3-integration-'))
    tempRoots.push(tempRoot)
    const points: KnowledgePoint[] = []
    const fixtureText = await readFile(fixturePath, 'utf8')
    const store = {
      findSourceByHash: vi.fn().mockResolvedValue(undefined),
      ensureKnowledgeCollection: vi.fn().mockResolvedValue(undefined),
      upsertKnowledgePoints: vi.fn(async (newPoints: KnowledgePoint[]) =>
        points.push(...newPoints)
      ),
      deleteKnowledgeSource: vi.fn(async (sourceId: string) => {
        for (let index = points.length - 1; index >= 0; index--) {
          if (points[index].payload.sourceId === sourceId) points.splice(index, 1)
        }
      }),
      listKnowledgeSources: vi.fn(async () =>
        points.flatMap((point) =>
          point.payload.recordType === 'source'
            ? [
                {
                  sourceId: point.payload.sourceId,
                  displayName: point.payload.displayName,
                  contentHash: point.payload.contentHash,
                  indexedAt: point.payload.indexedAt,
                  chunkCount: point.payload.chunkCount,
                  factCount: point.payload.factCount,
                  embeddingModel: point.payload.embeddingModel
                }
              ]
            : []
        )
      ),
      searchKnowledge: vi.fn(
        async (_query: string, limit: number, recordTypes: Array<'chunk' | 'fact'>) =>
          points
            .filter((point) => recordTypes.includes(point.payload.recordType as 'chunk' | 'fact'))
            .slice(0, limit)
            .map((point, index) => ({
              id: point.id,
              score: 0.95 - index * 0.01,
              content: point.content,
              ...point.payload
            })) as KnowledgeResult[]
      )
    }
    const embeddings: EmbeddingsInterface = {
      embedQuery: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
      embedDocuments: vi.fn(async (texts: string[]) => texts.map(() => [0.1, 0.2, 0.3]))
    }
    const fact = {
      subject: 'cloud-bridge',
      subjectType: 'Term',
      predicate: 'translates_as',
      object: 'mây cầu',
      objectType: 'Term',
      confidence: 0.95,
      evidence: fixtureText.trim()
    }
    const chatModel = {
      invoke: vi.fn().mockResolvedValue({ content: JSON.stringify([fact]) })
    } as unknown as ChatOpenAI
    let resolveFinished!: (event: KnowledgeJobEvent) => void
    const finished = new Promise<KnowledgeJobEvent>((resolve) => (resolveFinished = resolve))
    const manager = new KnowledgeIngestionManager({
      store: store as unknown as KnowledgeStore,
      embeddings,
      chatModel,
      embeddingModel: 'offline-embedding',
      tempRoot,
      onEvent: (event) => {
        if (['completed', 'duplicate', 'failed', 'cancelled'].includes(event.phase))
          resolveFinished(event)
      }
    })

    const started = await manager.start([
      { fileName: 'glossary.txt', bytes: new Uint8Array(await readFile(fixturePath)) }
    ])
    const terminalEvent = await finished

    expect(terminalEvent).toMatchObject({ phase: 'completed', chunkCount: 1, factCount: 1 })
    expect(points.map((point) => point.payload.recordType).sort()).toEqual([
      'chunk',
      'fact',
      'source'
    ])
    expect(embeddings.embedDocuments).toHaveBeenCalled()

    const retrieve = createKnowledgeRetriever(store as unknown as KnowledgeStore)
    const references = await retrieve('cloud-bridge', new AbortController().signal)
    expect(references.map((reference) => reference.recordType)).toEqual(['chunk', 'fact'])

    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      expect(body.messages[1].content).toContain('glossary.txt')
      expect(body.messages[1].content).toContain(fixtureText.trim())
      return new Response(
        JSON.stringify({
          choices: [
            { message: { content: JSON.stringify({ translations: [{ id: 1, text: 'mây cầu' }] }) } }
          ]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    })
    globalThis.fetch = fetchMock as typeof fetch

    const translated = await translateCues(
      {
        ...emptyConnectionSettings,
        ninerouterBaseUrl: 'https://router.example/v1',
        ninerouterApiKey: 'offline-key',
        ninerouterModel: 'offline-chat'
      },
      [
        {
          id: 1,
          start: '00:00:00,000',
          end: '00:00:01,000',
          text: 'The cloud-bridge is called.'
        }
      ],
      'Vietnamese',
      new AbortController().signal,
      retrieve
    )

    expect(translated[0]).toMatchObject({
      id: 1,
      start: '00:00:00,000',
      end: '00:00:01,000',
      text: 'mây cầu'
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await manager.cancel(started.jobId)
    expect(await readdir(tempRoot)).toEqual([])
  })
})
