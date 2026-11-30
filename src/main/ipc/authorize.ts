import type {
  AudioStream,
  SubtitleStream,
  VideoInspection,
  VideoSourceSelection
} from '../../shared/video-types'
import { sourceLanguageOptions } from '../../shared/video-types'
import type { KnowledgeUpload } from '../../shared/knowledge-types'
import { maxKnowledgeBatchBytes, maxKnowledgeFileBytes } from '../../shared/knowledge-upload-limits'

const knowledgeFileExtensions = new Set(['.txt', '.md', '.pdf', '.docx'])

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127
  })
}

export function validateKnowledgeUploads(input: unknown): asserts input is KnowledgeUpload[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > 10) {
    throw new Error('Select between 1 and 10 reference files.')
  }
  let totalBytes = 0
  for (const candidate of input) {
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      !('fileName' in candidate) ||
      typeof candidate.fileName !== 'string' ||
      !('bytes' in candidate) ||
      !(candidate.bytes instanceof Uint8Array) ||
      candidate.bytes.byteLength === 0
    ) {
      throw new Error('Malformed reference file upload.')
    }
    if (
      candidate.fileName.includes('/') ||
      candidate.fileName.includes('\\') ||
      candidate.fileName.includes(':')
    ) {
      throw new Error('File paths are not accepted. Send the file name and bytes only.')
    }
    const fileName = candidate.fileName.trim()
    if (!fileName || hasControlCharacters(fileName)) {
      throw new Error('Malformed reference file name.')
    }
    const extension = fileName.slice(fileName.lastIndexOf('.')).toLowerCase()
    if (!knowledgeFileExtensions.has(extension)) throw new Error('Unsupported reference file type.')
    if (candidate.bytes.byteLength > maxKnowledgeFileBytes) {
      throw new Error('Reference files must be 25 MiB or smaller.')
    }
    totalBytes += candidate.bytes.byteLength
  }
  if (totalBytes > maxKnowledgeBatchBytes)
    throw new Error('Reference uploads exceed the 100 MiB batch limit.')
}

export function validateKnowledgeSourceDelete(
  sourceId: unknown,
  knownSourceIds: readonly string[]
): asserts sourceId is string {
  if (typeof sourceId !== 'string' || !knownSourceIds.includes(sourceId)) {
    throw new Error('Unknown knowledge source.')
  }
}

export interface ChooseOutputInput {
  sessionId: string
  targetLanguage: string
}

export function assertMainFrame(senderFrame: unknown, mainFrame: unknown): void {
  if (!mainFrame || senderFrame !== mainFrame) throw new Error('Unauthorized IPC caller.')
}

export function findSupportedSubtitle(
  streams: SubtitleStream[],
  streamIndex: number
): SubtitleStream {
  const stream = streams.find((candidate) => candidate.index === streamIndex)
  if (!stream || stream.kind !== 'text') {
    throw new Error('Only text-based subtitles are supported in this version.')
  }
  return stream
}

export function findAudioStream(streams: AudioStream[], streamIndex: number): AudioStream {
  const stream = streams.find((candidate) => candidate.index === streamIndex)
  if (!stream) throw new Error('Invalid audio stream selection.')
  return stream
}

export function getVideoSourceMode(inspection: VideoInspection): 'subtitle' | 'audio' {
  return inspection.subtitles.some((stream) => stream.kind === 'text') ? 'subtitle' : 'audio'
}

export function authorizeVideoSource(
  inspection: VideoInspection,
  source: unknown,
  audioConsent: unknown
): VideoSourceSelection {
  if (!source || typeof source !== 'object' || !('kind' in source)) {
    throw new Error('Invalid source selection.')
  }
  if (source.kind === 'subtitle') {
    if (getVideoSourceMode(inspection) !== 'subtitle') {
      throw new Error('A supported subtitle track is not available.')
    }
    if (!('streamIndex' in source) || typeof source.streamIndex !== 'number') {
      throw new Error('Invalid subtitle stream selection.')
    }
    const stream = findSupportedSubtitle(inspection.subtitles, source.streamIndex)
    return { kind: 'subtitle', streamIndex: stream.index }
  }
  if (source.kind === 'audio') {
    if (getVideoSourceMode(inspection) !== 'audio') {
      throw new Error('Use the supported subtitle track for this video.')
    }
    if (audioConsent !== true) throw new Error('Audio upload consent is required.')
    if (
      !('streamIndex' in source) ||
      typeof source.streamIndex !== 'number' ||
      !('sourceLanguage' in source) ||
      typeof source.sourceLanguage !== 'string' ||
      !sourceLanguageOptions.some((language) => language.code === source.sourceLanguage)
    ) {
      throw new Error('Select a supported source language and audio track.')
    }
    const stream = findAudioStream(inspection.audio, source.streamIndex)
    return { kind: 'audio', streamIndex: stream.index, sourceLanguage: source.sourceLanguage }
  }
  throw new Error('Invalid source selection.')
}

export function assertOutputSession(sessionId: string, outputSessionId: string): void {
  if (!sessionId || sessionId !== outputSessionId) {
    throw new Error('Output selection does not match video.')
  }
}

export function validateOutputRequest(input: unknown): asserts input is ChooseOutputInput {
  if (
    !input ||
    typeof input !== 'object' ||
    !('sessionId' in input) ||
    typeof input.sessionId !== 'string' ||
    !('targetLanguage' in input) ||
    typeof input.targetLanguage !== 'string'
  ) {
    throw new Error('Invalid output selection request.')
  }
}

export function canStartWithOutput(
  dialogCancelled: boolean,
  outputExists: boolean,
  overwriteConfirmed: boolean
): boolean {
  return !dialogCancelled && (!outputExists || overwriteConfirmed)
}
