import { defaultTargetLanguage } from '../../../shared/video-types'
import type { BatchVideoEntry, BatchVideoSelection } from '../../../shared/video-types'

export function createDefaultBatchSelection(entry: BatchVideoEntry): BatchVideoSelection | null {
  if (!entry.inspection) return null

  const subtitle = entry.inspection.subtitles.find((stream) => stream.kind === 'text')
  const audio =
    entry.inspection.audio.find((stream) => stream.isDefault) ?? entry.inspection.audio[0]
  const source = subtitle
    ? { kind: 'subtitle' as const, streamIndex: subtitle.index }
    : audio
      ? { kind: 'audio' as const, streamIndex: audio.index, sourceLanguage: 'en' }
      : null
  if (!source) return null

  return {
    entryId: entry.entryId,
    source,
    sourceSubtitleCodecs: entry.inspection.subtitles.map((stream) => stream.codec),
    targetLanguage: defaultTargetLanguage
  }
}
