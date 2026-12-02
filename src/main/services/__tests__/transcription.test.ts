import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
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
const expectedTranscriptionPrompt =
  'Transcribe verbatim in the selected language. Put each segment on its own line as MM:SS <text>, using the segment start time. Keep chronological order. Do not translate, summarize, or add headings, numbering, markdown, or commentary.'
let audioDirectory: string
let audioPath: string
let originalWorkingDirectory: string

async function createAudioFile(): Promise<string> {
  audioDirectory = await mkdtemp(join(tmpdir(), 'transcription-test-'))
  audioPath = join(audioDirectory, 'selected-audio.mp3')
  await writeFile(audioPath, Buffer.from([0x49, 0x44, 0x33]))
  return audioPath
}

function srtResponse(
  body = '1\n00:00:00,000 --> 00:00:01,000\nHello\n',
  contentType = 'text/plain'
): Response {
  return new Response(body, { status: 200, headers: { 'content-type': contentType } })
}

afterEach(async () => {
  globalThis.fetch = originalFetch
  if (originalWorkingDirectory) process.chdir(originalWorkingDirectory)
  if (audioDirectory) await rm(audioDirectory, { recursive: true, force: true })
  audioDirectory = ''
  audioPath = ''
  originalWorkingDirectory = ''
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
      10,
      new AbortController().signal
    )

    expect(result).toBe('1\n00:00:00,000 --> 00:00:01,000\nHello\n')
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://router.example/v1/audio/transcriptions'
    )
    const request = fetchMock.mock.calls[0][1] as RequestInit
    expect(request.method).toBe('POST')
    expect(request.body).toBeInstanceOf(FormData)
    expect(new Headers(request.headers).has('content-type')).toBe(false)
    expect(new Headers(request.headers).get('accept')).toBe('application/json')
    expect((request.body as FormData).get('response_format')).toBe('srt')
    expect((request.body as FormData).get('prompt')).toBe(expectedTranscriptionPrompt)
    expect((request.body as FormData).get('diarize')).toBeNull()
    expect((request.body as FormData).get('timestamps_granularity')).toBeNull()
  })

  it('sends the transcription prompt without Scribe-specific fields', async () => {
    await createAudioFile()
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      void _url
      void _init
      return srtResponse()
    })
    globalThis.fetch = fetchMock as typeof fetch

    await transcribeAudio(
      { ...connectionSettings, ninerouterSttModel: 'elevenlabs/scribe_v2' },
      audioPath,
      'en',
      10,
      new AbortController().signal
    )

    const form = fetchMock.mock.calls[0][1]?.body as FormData
    expect(form.get('response_format')).toBe('srt')
    expect(form.get('diarize')).toBeNull()
    expect(form.get('timestamps_granularity')).toBeNull()
    expect(form.get('prompt')).toBe(expectedTranscriptionPrompt)
  })

  it('includes the selected source language', async () => {
    await createAudioFile()
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
      void _url
      void _init
      return srtResponse()
    })
    globalThis.fetch = fetchMock as typeof fetch

    await transcribeAudio(connectionSettings, audioPath, 'vi', 10, new AbortController().signal)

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

    await transcribeAudio(connectionSettings, audioPath, 'en', 10, new AbortController().signal)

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
        10,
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
      transcribeAudio(connectionSettings, audioPath, 'en', 10, new AbortController().signal)
    ).rejects.toThrow('9router transcription failed (413).')
  })

  it('saves the HTTP error response body for debugging', async () => {
    await createAudioFile()
    originalWorkingDirectory = process.cwd()
    process.chdir(audioDirectory)
    const body = JSON.stringify({ error: { message: 'Unsupported response_format' } })
    globalThis.fetch = vi.fn(
      async () =>
        new Response(body, {
          status: 400,
          statusText: 'Bad Request',
          headers: { 'content-type': 'application/json' }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', 10, new AbortController().signal)
    ).rejects.toThrow('9router transcription failed (400).')

    await expect(
      readFile(join(audioDirectory, '9router-transcription-http-error.json'), 'utf8')
    ).resolves.toBe(
      JSON.stringify(
        {
          status: 400,
          statusText: 'Bad Request',
          contentType: 'application/json',
          body
        },
        null,
        2
      )
    )
  })

  it('rejects an empty transcription response', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(
      async () =>
        new Response('   ', { status: 200, headers: { 'content-type': 'application/json' } })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', 10, new AbortController().signal)
    ).rejects.toThrow('9router returned an empty transcription.')
  })

  it.each([
    ['SSE', 'data: {"text":"partial"}\n\n', 'text/event-stream'],
    ['plain text', 'the service returned an error page', 'text/plain']
  ])('rejects a %s transcription body without exposing it', async (_kind, body, contentType) => {
    await createAudioFile()
    originalWorkingDirectory = process.cwd()
    process.chdir(audioDirectory)
    globalThis.fetch = vi.fn(
      async () => new Response(body, { status: 200, headers: { 'content-type': contentType } })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'ja', 10, new AbortController().signal)
    ).rejects.toThrow('9router returned an invalid SRT transcription.')
  })

  it('rejects a JSON response when SRT output was requested', async () => {
    await createAudioFile()
    originalWorkingDirectory = process.cwd()
    process.chdir(audioDirectory)
    globalThis.fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ text: 'private provider response' }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'ja', 10, new AbortController().signal)
    ).rejects.toThrow('9router returned an invalid SRT transcription.')
  })

  it('converts JSON timestamped text into SRT using the video duration', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ text: '00:00 こんにちは\n00:01 さようなら' }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'ja', 2, new AbortController().signal)
    ).resolves.toBe(
      '1\n00:00:00,000 --> 00:00:01,000\nこんにちは\n\n2\n00:00:01,000 --> 00:00:02,000\nさようなら\n'
    )
  })

  it.each([
    ['malformed JSON', 'not json'],
    ['missing text', JSON.stringify({ result: '00:00 こんにちは' })],
    ['non-string text', JSON.stringify({ text: 123 })],
    ['untimed text', JSON.stringify({ text: 'こんにちは' })]
  ])('rejects JSON with %s', async (_kind, body) => {
    await createAudioFile()
    originalWorkingDirectory = process.cwd()
    process.chdir(audioDirectory)
    globalThis.fetch = vi.fn(
      async () =>
        new Response(body, {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'ja', 2, new AbortController().signal)
    ).rejects.toThrow('9router returned an invalid SRT transcription.')
  })

  it('normalizes SRT cues returned by 9router', async () => {
    await createAudioFile()
    globalThis.fetch = vi.fn(async () =>
      srtResponse(
        '00:00:00,125 --> 00:00:01,500\nこんにちは\n\n00:00:01,500 --> 00:00:03,789\n世界\n'
      )
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'ja', 10, new AbortController().signal)
    ).resolves.toBe(
      '1\n00:00:00,125 --> 00:00:01,500\nこんにちは\n\n2\n00:00:01,500 --> 00:00:03,789\n世界\n'
    )
  })

  it('saves an invalid SRT response for debugging', async () => {
    await createAudioFile()
    originalWorkingDirectory = process.cwd()
    process.chdir(audioDirectory)
    const rawResponse = 'Hello world...'
    globalThis.fetch = vi.fn(
      async () =>
        new Response(rawResponse, {
          status: 200,
          headers: { 'content-type': 'text/plain' }
        })
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', 10, new AbortController().signal)
    ).rejects.toThrow('9router returned an invalid SRT transcription.')
    await expect(
      readFile(join(audioDirectory, '9router-transcription-response.txt'), 'utf8')
    ).resolves.toBe(rawResponse)
  })

  it('rejects malformed SRT timestamps', async () => {
    await createAudioFile()
    originalWorkingDirectory = process.cwd()
    process.chdir(audioDirectory)
    globalThis.fetch = vi.fn(async () =>
      srtResponse('1\n00:xx:00,000 --> 00:00:01,000\nHello\n')
    ) as typeof fetch

    await expect(
      transcribeAudio(connectionSettings, audioPath, 'en', 10, new AbortController().signal)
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
      transcribeAudio(connectionSettings, audioPath, 'en', 10, new AbortController().signal)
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
    const request = transcribeAudio(connectionSettings, audioPath, 'en', 10, controller.signal)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
    controller.abort()

    await expect(request).rejects.toThrow()
    expect((fetchMock.mock.calls[0][1]?.signal as AbortSignal).aborted).toBe(true)
  })
})
