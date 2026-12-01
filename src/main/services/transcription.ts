import { openAsBlob } from 'fs'
import type { ConnectionSettings } from '../../shared/connection-types'
import { parseSrt } from '../media/subtitles'

const maxResponseBytes = 25 * 1024 * 1024
const requestTimeoutMs = 15 * 60 * 1000

function isJsonContentType(contentType: string): boolean {
  return /^application\/(?:[a-z0-9!#$&^_.+-]+\+)?json$/i.test(contentType)
}

async function readLimitedText(response: Response): Promise<string> {
  const contentLength = Number.parseInt(response.headers.get('content-length') ?? '', 10)
  if (Number.isFinite(contentLength) && contentLength > maxResponseBytes) {
    await response.body?.cancel()
    throw new Error('9router transcription response is too large.')
  }

  if (!response.body) return ''
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    totalBytes += value.byteLength
    if (totalBytes > maxResponseBytes) {
      await reader.cancel()
      throw new Error('9router transcription response is too large.')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export async function transcribeAudio(
  settings: ConnectionSettings,
  audioPath: string,
  sourceLanguage: string,
  signal: AbortSignal
): Promise<string> {
  const baseUrl = settings.ninerouterBaseUrl.trim().replace(/\/+$/, '')
  const apiKey = settings.ninerouterApiKey.trim()
  const model = settings.ninerouterSttModel.trim()
  if (!baseUrl || !apiKey || !model) {
    throw new Error('9router speech transcription is not configured.')
  }
  if (!/^[a-z]{2}$/.test(sourceLanguage)) {
    throw new Error('Source language must be a two-letter ISO-639-1 code.')
  }

  const audio = await openAsBlob(audioPath, { type: 'audio/mpeg' })
  const form = new FormData()
  form.set('model', model)
  form.set('file', audio, 'audio.mp3')
  form.set('language', sourceLanguage)
  form.set('response_format', 'srt')

  const response = await fetch(new URL(`${baseUrl}/audio/transcriptions`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs)])
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`9router transcription failed (${response.status}).`)
  }

  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (contentType === 'text/event-stream' || (contentType && isJsonContentType(contentType))) {
    await response.body?.cancel()
    throw new Error('9router returned an invalid SRT transcription.')
  }
  const srt = await readLimitedText(response)
  if (!srt.trim()) throw new Error('9router returned an empty transcription.')
  try {
    if (!parseSrt(srt).length) throw new Error('The transcription contains no cues.')
  } catch (error) {
    throw new Error('9router returned an invalid SRT transcription.', { cause: error })
  }
  return srt
}
