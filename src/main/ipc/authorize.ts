import type { AudioStream, SubtitleStream } from '../../shared/video-types'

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
