import type {
  AudioStream,
  SubtitleStream,
  VideoInspection,
  VideoSourceSelection
} from '../../shared/video-types'
import { sourceLanguageOptions } from '../../shared/video-types'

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
