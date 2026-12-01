import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import type { ConnectionSettings } from '../../../shared/connection-types'
import { transcribeAudio } from '../transcription'

const originalFetch = globalThis.fetch
const connectionSettings: ConnectionSettings = {
  ...emptyConnectionSettings,
  ninerouterBaseUrl: 'https://router.example/v1',
  ninerouterApiKey: 'test-key',
  ninerouterSttModel: 'stt-model'
}
let audioDirectory: string
let audioPath: string

async function createAudioFile(): Promise<string> {
  audioDirectory = await mkdtemp(join(tmpdir(), 'transcription-test-'))
  audioPath = join(audioDirectory, 'selected-audio.mp3')
  await writeFile(audioPath, Buffer.from([0x49, 0x44, 0x33]))
  return audioPath
}

function srtResponse(body = '1\n00:00:00,000 --> 00:00:01,000\nHello\n'): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'text/plain' } })
}

afterEach(async () => {
  globalThis.fetch = originalFetch
  if (audioDirectory) await rm(audioDirectory, { recursive: true, force: true })
  audioDirectory = ''
  audioPath = ''
})

describe('transcribeAudio', () => {
  it('posts an SRT transcription request as multipart form data', async () => {
    await createAudioFile()
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      void _url
      void _init
      return srtResponse()
    })
    globalThis.fetch = fetchMock as typeof fetch

    const result = await transcribeAudio(
      connectionSettings,
      audioPath,
      'en',
      new AbortController().signal
    )

    expect(result).toContain('Hello')
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://router.example/v1/audio/transcriptions'
    )
    const request = fetchMock.mock.calls[0][1] as RequestInit
    expect(request.method).toBe('POST')
    expect(request.body).toBeInstanceOf(FormData)
    expect(new Headers(request.headers).has('content-type')).toBe(false)
  })

  it('includes the selected source language', async () => {
    await createAudioFile()
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      void _url
      void _init
      return srtResponse()
    })
    globalThis.fetch = fetchMock as typeof fetch

    await transcribeAudio(connectionSettings, audioPath, 'vi', new AbortController().signal)

    const form = fetchMock.mock.calls[0][1]?.body as FormData
    expect(form.get('language')).toBe('vi')
  })

  it('uses the configured STT model and API key', async () => {
    await createAudioFile()
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      void _url
      void _init
      return srtResponse()
    })
    globalThis.fetch = fetchMock as typeof fetch

    await transcribeAudio(connectionSettings, audioPath, 'en', new AbortController().signal)

    const request = fetchMock.mock.calls[0][1] as RequestInit
    const form = request.body as FormData
    expect(form.get('model')).toBe('stt-model')
    expect((form.get('file') as File).name).toBe('audio.mp3')
    expect((form.get('file') as File).type).toBe('audio/mpeg')
    expect(new Headers(request.headers).get('authorization')).toBe('Bearer test-key')
  })

  it('rejects a missing STT model without making a request', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock

    await expect(
      transcribeAudio(
        { ...connectionSettings, ninerouterSttModel: '' },
        'unused.mp3',
        'en',
        new AbortController().signal
      )
    ).rejects.toThrow('9router speech transcription is not configured.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns a sanitized error for a failed upload response', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(
      async () => new Response('secret provider details', { status: 413 })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', new AbortController().signal)
    ).rejects.toThrow('9router transcription failed (413).')
  })

  it('rejects an empty transcription response', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(async () => srtResponse('   ')) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', new AbortController().signal)
    ).rejects.toThrow('9router returned an empty transcription.')
  })

  it.each([
    ['JSON', '{"text":"not an SRT response"}', 'application/json'],
    ['SSE', 'data: {"text":"partial"}\n\n', 'text/event-stream'],
    ['plain text', 'the service returned an error page', 'text/plain']
  ])('rejects a %s transcription body without exposing it', async (_kind, body, contentType) => {
    await createAudioFile()
    globalThis.fetch = vi.fn(
      async () => new Response(body, { status: 200, headers: { 'content-type': contentType } })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'ja', new AbortController().signal)
    ).rejects.toThrow('9router returned an invalid SRT transcription.')
  })

  it('accepts timestamp-first SRT returned as plain text', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(
      async () =>
        new Response('00:00:00,000 --> 00:00:01,000\nこんにちは\n', {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'ja', new AbortController().signal)
    ).resolves.toContain('こんにちは')
  })

  it('accepts numbered SRT with the SubRip media type', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(
      async () =>
        new Response('1\n00:00:00,000 --> 00:00:01,000\nHello\n', {
          status: 200,
          headers: { 'content-type': 'application/x-subrip' }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', new AbortController().signal)
    ).resolves.toContain('Hello')
  })

  it('rejects malformed SRT timestamps at the transcription boundary', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(
      async () =>
        new Response('1\n00:xx:00,000 --> 00:00:01,000\nHello\n', {
          status: 200,
          headers: { 'content-type': 'text/plain' }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', new AbortController().signal)
    ).rejects.toThrow('9router returned an invalid SRT transcription.')
  })

  it('rejects a response larger than 25 MiB', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(
      async () =>
        new Response('small body', {
          status: 200,
          headers: { 'content-length': String(25 * 1024 * 1024 + 1) }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', new AbortController().signal)
    ).rejects.toThrow('9router transcription response is too large.')
  })

  it('aborts the HTTP request when the job is cancelled', async () => {
    await createAudioFile()
    const fetchMock = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          if (init?.signal?.aborted) reject(new DOMException('Aborted', 'AbortError'))
          else {
            init?.signal?.addEventListener(
              'abort',
              () => reject(new DOMException('Aborted', 'AbortError')),
              { once: true }
            )
          }
        })
    )
    globalThis.fetch = fetchMock as typeof fetch
    const controller = new AbortController()
    const request = transcribeAudio(connectionSettings, audioPath, 'en', controller.signal)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
    controller.abort()

    await expect(request).rejects.toThrow()
    expect((fetchMock.mock.calls[0][1]?.signal as AbortSignal).aborted).toBe(true)
  })
})
