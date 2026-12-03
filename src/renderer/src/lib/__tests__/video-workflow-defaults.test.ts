import { describe, expect, it } from 'vitest'
import type { BatchVideoEntry } from '../../../../shared/video-types'
import { createDefaultBatchSelection } from '../video-workflow-defaults'

const subtitleEntry: BatchVideoEntry = {
  entryId: 'subtitle',
  displayName: 'subtitle.mkv',
  inspection: {
    hasVideo: true,
    durationSeconds: 30,
    subtitles: [{ index: 4, codec: 'subrip', kind: 'text' }],
    audio: []
  }
}

const audioEntry: BatchVideoEntry = {
  entryId: 'audio',
  displayName: 'audio.mp4',
  inspection: {
    hasVideo: true,
    durationSeconds: 30,
    subtitles: [],
    audio: [{ index: 2, codec: 'aac', isDefault: true }]
  }
}

describe('createDefaultBatchSelection', () => {
  it('defaults subtitle-based entries to Vietnamese', () => {
    expect(createDefaultBatchSelection(subtitleEntry)).toMatchObject({
      entryId: 'subtitle',
      source: { kind: 'subtitle', streamIndex: 4 },
      targetLanguage: 'Vietnamese'
    })
  })

  it('defaults audio-based entries to Vietnamese', () => {
    expect(createDefaultBatchSelection(audioEntry)).toMatchObject({
      entryId: 'audio',
      source: { kind: 'audio', streamIndex: 2, sourceLanguage: 'en' },
      targetLanguage: 'Vietnamese'
    })
  })

  it('returns no selection when an entry has no supported source', () => {
    expect(
      createDefaultBatchSelection({
        ...audioEntry,
        inspection: { ...audioEntry.inspection!, audio: [] }
      })
    ).toBeNull()
  })
})
