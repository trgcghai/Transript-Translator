import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ServiceConfig } from '../config'
import { createEmbeddingModel, createKnowledgeChatModel } from '../langchain-models'

const baseConfig: ServiceConfig = {
  ninerouterBaseUrl: 'https://router.example/v1',
  ninerouterApiKey: 'test-secret',
  ninerouterModel: 'translation-model',
  ninerouterEmbeddingModel: 'embedding-model',
  qdrantCollection: 'knowledge'
}

afterEach(() => vi.unstubAllGlobals())

describe('LangChain model configuration', () => {
  it('configuresOpenAiCompatibleEmbeddingEndpoint', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          object: 'list',
          data: [{ object: 'embedding', index: 0, embedding: [0.1, 0.2] }]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    )
    vi.stubGlobal('fetch', fetchMock)

    const model = createEmbeddingModel(baseConfig)
    await model.embedQuery('hello')

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('https://router.example/v1/embeddings')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer test-secret')
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'embedding-model',
      input: 'hello'
    })
  })

  it('batchesEmbeddingInputs', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith('/embeddings')) throw new Error('Unexpected embedding endpoint')
      const body = JSON.parse(String(init?.body)) as { input: string[] }
      return new Response(
        JSON.stringify({
          object: 'list',
          data: body.input.map((_, index) => ({
            object: 'embedding',
            index,
            embedding: [0.1, 0.2]
          }))
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    await createEmbeddingModel(baseConfig).embedDocuments(['first', 'second'])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).input).toEqual(['first', 'second'])
  })

  it('usesSeparateEmbeddingModel', () => {
    const model = createEmbeddingModel(baseConfig)
    const chat = createKnowledgeChatModel(baseConfig)

    expect(model.model).toBe('embedding-model')
    expect(chat.model).toBe('translation-model')
  })

  it('rejectsMissingEmbeddingConfiguration', () => {
    expect(() =>
      createEmbeddingModel({ ...baseConfig, ninerouterEmbeddingModel: undefined })
    ).toThrow('NINEROUTER_EMBEDDING_MODEL is required')
    expect(() => createEmbeddingModel({ ...baseConfig, ninerouterApiKey: undefined })).toThrow(
      '9router API configuration is required'
    )
  })
})
