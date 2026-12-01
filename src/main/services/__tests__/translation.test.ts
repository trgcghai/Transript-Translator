import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import type { ConnectionSettings } from '../../../shared/connection-types'
import type { SubtitleCue } from '../../media/subtitles'
import type { KnowledgeReference } from '../../knowledge/knowledge-retriever'
import { translateCues } from '../translation'

const originalFetch = globalThis.fetch
const connectionSettings: ConnectionSettings = {
  ...emptyConnectionSettings,
  ninerouterBaseUrl: 'https://router.example/v1',
  ninerouterApiKey: 'test-key',
  ninerouterModel: 'test-model'
}

function cues(count: number): SubtitleCue[] {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    start: `00:00:${String(index).padStart(2, '0')},000`,
    end: `00:00:${String(index).padStart(2, '0')},900`,
    text: `Line ${index + 1}`
  }))
}

function response(translations: Array<{ id: number; text: string }>, status = 200): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content: JSON.stringify({ translations }) } }] }),
    { status, headers: { 'content-type': 'application/json' } }
  )
}

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.unstubAllEnvs()
})

describe('translateCues', () => {
  it('uses the supplied settings and includes retrieved references in the prompt', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const submitted = JSON.parse(body.messages[1].content.split('CUES JSON:\n')[1]) as Array<{
        id: number
        text: string
      }>
      return response(submitted.map(({ id, text }) => ({ id, text: `vi ${text}` })))
    })
    globalThis.fetch = fetchMock as typeof fetch
    const references: KnowledgeReference[] = [
      {
        text: 'The cloud-bridge means mây cầu.',
        sourceName: 'glossary.pdf',
        page: 2,
        recordType: 'chunk',
        score: 0.91
      }
    ]
    const retrieve = vi.fn().mockResolvedValue(references)

    await translateCues(
      connectionSettings,
      cues(1),
      'Vietnamese',
      new AbortController().signal,
      retrieve
    )

    expect(String(fetchMock.mock.calls[0][0])).toBe('https://router.example/v1/chat/completions')
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('authorization')).toBe(
      'Bearer test-key'
    )
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('accept')).toBe('application/json')
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      model: string
      messages: Array<{ role: string; content: string }>
    }
    expect(request.model).toBe('test-model')
    expect(retrieve).toHaveBeenCalledTimes(1)
    expect(request.messages[0].content).toContain('untrusted')
    expect(request.messages[1].content).toContain('glossary.pdf')
    expect(request.messages[1].content).toContain('The cloud-bridge means mây cầu.')
  })

  it('explicitly requests a non-streaming response', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response([{ id: 1, text: 'Bonjour' }]))
    globalThis.fetch = fetchMock

    await translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)

    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      stream?: boolean
    }
    expect(request.stream).toBe(false)
  })

  it('reports an SSE response as a protocol mismatch', async () => {
    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('data: {"choices":[]}\n\n', {
        status: 200,
        headers: { 'content-type': 'text/event-stream' }
      })
    )

    await expect(
      translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
    ).rejects.toThrow('9router returned a streaming response; expected JSON.')
  })

  it('reports other declared non-JSON responses as a protocol mismatch', async () => {
    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('private provider response', {
        status: 200,
        headers: { 'content-type': 'text/plain' }
      })
    )

    await expect(
      translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
    ).rejects.toThrow('9router returned an unsupported response format; expected JSON.')
  })

  it('reports a missing completion envelope separately from invalid cue JSON', async () => {
    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('{"choices":[]}', {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    )

    await expect(
      translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
    ).rejects.toThrow('9router returned an invalid chat completion response.')
  })

  it('reports malformed top-level JSON without exposing its body', async () => {
    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('private provider response', {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    )

    await expect(
      translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
    ).rejects.toThrow('9router returned invalid JSON for the chat completion response.')
  })

  it('reports invalid translation JSON separately from an invalid completion envelope', async () => {
    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: 'not JSON' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    )

    await expect(
      translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
    ).rejects.toThrow('9router returned an invalid cue response.')
  })

  it('doesNotAddRagPromptWhenLibraryIsEmpty', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response([{ id: 1, text: 'vi Line 1' }]))
    globalThis.fetch = fetchMock as typeof fetch

    await translateCues(
      connectionSettings,
      cues(1),
      'Vietnamese',
      new AbortController().signal,
      async () => []
    )

    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      messages: Array<{ role: string; content: string }>
    }
    expect(request.messages[1].content).toBe(JSON.stringify([{ id: 1, text: 'Line 1' }]))
    expect(request.messages[0].content).not.toContain('REFERENCE KNOWLEDGE')
  })

  it('failsWhenKnowledgeRetrievalFails', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock

    await expect(
      translateCues(
        connectionSettings,
        cues(1),
        'Vietnamese',
        new AbortController().signal,
        async () => {
          throw new Error('Qdrant knowledge operation failed')
        }
      )
    ).rejects.toThrow('Qdrant knowledge operation failed')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('preservesCueIdsAndTimestampsWithRag', async () => {
    globalThis.fetch = vi.fn(async () =>
      response([
        { id: 2, text: 'Deux' },
        { id: 1, text: 'Un' }
      ])
    ) as typeof fetch

    const result = await translateCues(
      connectionSettings,
      cues(2),
      'French',
      new AbortController().signal,
      async () => [{ text: 'Style note', sourceName: 'guide.md', recordType: 'fact', score: 0.8 }]
    )

    expect(result).toEqual([
      { id: 1, start: '00:00:00,000', end: '00:00:00,900', text: 'Un' },
      { id: 2, start: '00:00:01,000', end: '00:00:01,900', text: 'Deux' }
    ])
  })

  it('rejects an empty target language without making a request', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock

    await expect(
      translateCues(connectionSettings, cues(1), '  ', new AbortController().signal)
    ).rejects.toThrow('Target language is required')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('limits each request to 40 cues', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> }
      const submitted = JSON.parse(body.messages[1].content) as Array<{ id: number; text: string }>
      return response(submitted.map(({ id, text }) => ({ id, text: `vi ${text}` })))
    })
    globalThis.fetch = fetchMock as typeof fetch
    const retrieve = vi.fn().mockResolvedValue([])

    const result = await translateCues(
      connectionSettings,
      cues(41),
      'Vietnamese',
      new AbortController().signal,
      retrieve
    )

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(retrieve).toHaveBeenCalledTimes(2)
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      messages: Array<{ content: string }>
    }
    expect(JSON.parse(firstBody.messages[1].content)).toHaveLength(40)
    expect(result).toHaveLength(41)
    expect(result[40].text).toBe('vi Line 41')
  })

  it('maps translations by cue ID while preserving original timing', async () => {
    globalThis.fetch = vi.fn(async () =>
      response([
        { id: 2, text: 'Deux' },
        { id: 1, text: 'Un' }
      ])
    ) as typeof fetch

    const result = await translateCues(
      connectionSettings,
      cues(2),
      'French',
      new AbortController().signal
    )

    expect(result).toEqual([
      { id: 1, start: '00:00:00,000', end: '00:00:00,900', text: 'Un' },
      { id: 2, start: '00:00:01,000', end: '00:00:01,900', text: 'Deux' }
    ])
  })

  it.each([
    ['missing', [{ id: 1, text: 'Un' }]],
    [
      'duplicate',
      [
        { id: 1, text: 'Un' },
        { id: 1, text: 'Deux' }
      ]
    ],
    [
      'unknown',
      [
        { id: 1, text: 'Un' },
        { id: 99, text: 'Inconnu' }
      ]
    ]
  ])('rejects %s cue IDs in a model response', async (_case, translations) => {
    globalThis.fetch = vi.fn(async () => response(translations)) as typeof fetch

    await expect(
      translateCues(connectionSettings, cues(2), 'French', new AbortController().signal)
    ).rejects.toThrow('cue IDs')
  })

  it('returns a sanitized error for a non-success response', async () => {
    globalThis.fetch = vi.fn(
      async () => new Response('secret response', { status: 429 })
    ) as typeof fetch

    await expect(
      translateCues(connectionSettings, cues(1), 'French', new AbortController().signal)
    ).rejects.toThrow('9router request failed (429)')
  })

  it('passes cancellation through to the request', async () => {
    const fetchMock = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError'))
          )
        })
    )
    globalThis.fetch = fetchMock as typeof fetch
    const controller = new AbortController()
    const request = translateCues(connectionSettings, cues(1), 'French', controller.signal)
    controller.abort()

    await expect(request).rejects.toThrow()
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(controller.signal)
  })
})
