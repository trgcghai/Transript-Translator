import { openAsBlob } from 'fs'
import { writeFile } from 'fs/promises'
import { join } from 'path'
import type { ConnectionSettings } from '../../shared/connection-types'
import { parseSrt, parseTimestampedTranscript, serializeSrt } from '../media/subtitles'

const maxResponseBytes = 25 * 1024 * 1024
const requestTimeoutMs = 15 * 60 * 1000
const transcriptionPrompt =
  'Transcribe verbatim in the selected language. Put each segment on its own line as MM:SS <text>, using the segment start time. Keep chronological order. Do not translate, summarize, or add headings, numbering, markdown, or commentary.'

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

async function saveResponseForDebug(body: string): Promise<void> {
  const filePath = join(process.cwd(), '9router-transcription-response.txt')
  try {
    await writeFile(filePath, body, 'utf8')
    console.log(`Saved 9router transcription response to ${filePath}`)
  } catch (error) {
    console.error(`Could not save 9router transcription response to ${filePath}.`, error)
  }
}

async function saveHttpErrorForDebug(response: Response, body: string): Promise<void> {
  const filePath = join(process.cwd(), '9router-transcription-http-error.json')
  const diagnostic = {
    status: response.status,
    statusText: response.statusText,
    contentType: response.headers.get('content-type'),
    body
  }
  try {
    await writeFile(filePath, JSON.stringify(diagnostic, null, 2), 'utf8')
    console.error('9router transcription HTTP error response:', diagnostic)
    console.log(`Saved 9router transcription HTTP error to ${filePath}`)
  } catch (error) {
    console.error('9router transcription HTTP error response:', diagnostic)
    console.error(`Could not save 9router transcription HTTP error to ${filePath}.`, error)
  }
}

export async function transcribeAudio(
  settings: ConnectionSettings,
  audioPath: string,
  sourceLanguage: string,
  durationSeconds: number,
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
  form.set('prompt', transcriptionPrompt)

  const response = await fetch(new URL(`${baseUrl}/audio/transcriptions`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    body: form,
    signal: AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs)])
  })
  if (!response.ok) {
    const body = await readLimitedText(response)
    await saveHttpErrorForDebug(response, body)
    throw new Error(`9router transcription failed (${response.status}).`)
  }

  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (contentType === 'text/event-stream') {
    console.log('contentType: ', contentType)
    await response.body?.cancel()
    throw new Error('9router returned an invalid SRT transcription.')
  }
  const body = await readLimitedText(response)
  if (!body.trim()) throw new Error('9router returned an empty transcription.')
  if (contentType && isJsonContentType(contentType)) {
    try {
      const payload: unknown = JSON.parse(body)
      if (
        typeof payload !== 'object' ||
        payload === null ||
        !('text' in payload) ||
        typeof payload.text !== 'string'
      ) {
        throw new Error('Transcription JSON must contain a string text field.')
      }
      return serializeSrt(parseTimestampedTranscript(payload.text, durationSeconds))
    } catch (error) {
      await saveResponseForDebug(body)
      throw new Error('9router returned an invalid SRT transcription.', { cause: error })
    }
  }
  try {
    const cues = parseSrt(body)
    if (!cues.length) throw new Error('The transcription contains no cues.')
    return serializeSrt(cues)
  } catch (error) {
    await saveResponseForDebug(body)
    throw new Error('9router returned an invalid SRT transcription.', { cause: error })
  }
}
