import { describe, expect, it } from 'vitest'
import type { BatchVideoEntry, BatchVideoSelection } from '../../../shared/video-types'
import { calculateBatchReadiness } from '../batch-video-selection'

const entry = (entryId: string, displayName: string, withSubtitle = true): BatchVideoEntry => ({
  entryId,
  displayName,
  inspection: {
    hasVideo: true,
    durationSeconds: 60,
    subtitles: withSubtitle ? [{ index: 2, codec: 'ass', kind: 'text' }] : [],
    audio: [{ index: 3, codec: 'aac', isDefault: true }]
  }
})

const subtitleSelection = (
  entryId: string,
  targetLanguage = 'Vietnamese'
): BatchVideoSelection => ({
  entryId,
  source: { kind: 'subtitle', streamIndex: 2 },
  sourceSubtitleCodecs: ['ass'],
  targetLanguage
})

const batch = (...entries: BatchVideoEntry[]) => ({ batchId: 'batch', entries })

describe('calculateBatchReadiness', () => {
  it('allows subtitle entries without disclosure consent', () => {
    expect(
      calculateBatchReadiness(batch(entry('a', 'a.mp4')), [subtitleSelection('a')], [], [])
        .entries[0]
    ).toMatchObject({ eligible: true })
  })

  it('requiresSupportedSubtitleOrSelectedAudio', () => {
    expect(
      calculateBatchReadiness(batch(entry('a', 'a.mp4')), [], [], []).entries[0]
    ).toMatchObject({
      eligible: false,
      reason: expect.stringMatching(/configure/i)
    })
    const noTracks = entry('b', 'b.mp4', false)
    noTracks.inspection!.audio = []
    expect(calculateBatchReadiness(batch(noTracks), [], [], []).entries[0]).toMatchObject({
      eligible: false,
      reason: expect.stringMatching(/no supported text subtitles or audio/i)
    })
  })

  it('allowsAudioEntriesWithoutDisclosureConsent', () => {
    const selection: BatchVideoSelection = {
      entryId: 'a',
      source: { kind: 'audio', streamIndex: 3, sourceLanguage: 'en' },
      sourceSubtitleCodecs: [],
      targetLanguage: 'Vietnamese'
    }
    expect(
      calculateBatchReadiness(batch(entry('a', 'a.mp4', false)), [selection], [], []).entries[0]
    ).toMatchObject({ eligible: true })
  })

  it('marksBatchOutputNameCollisionsIneligible', () => {
    const result = calculateBatchReadiness(
      batch(entry('a', 'same.mp4'), entry('b', 'same.avi')),
      [subtitleSelection('a'), subtitleSelection('b')],
      [],
      []
    )
    expect(result.entries.map((item) => item.eligible)).toEqual([false, false])
    expect(result.entries[0].reason).toMatch(/conflict/i)
  })

  it('marksOutputPathsThatWouldReplaceAnySourceVideoIneligible', () => {
    const result = calculateBatchReadiness(
      batch(entry('a', 'movie.mp4'), entry('b', 'movie.vietnamese.mkv')),
      [subtitleSelection('a'), subtitleSelection('b')],
      [],
      [],
      true,
      [],
      true
    )
    expect(result.entries[0]).toMatchObject({
      eligible: false,
      reason: expect.stringMatching(/source video/i)
    })
    const separateOutputFolder = calculateBatchReadiness(
      batch(entry('a', 'movie.mp4'), entry('b', 'movie.vietnamese.mkv')),
      [subtitleSelection('a'), subtitleSelection('b')],
      [],
      []
    )
    expect(separateOutputFolder.entries[0].eligible).toBe(true)
  })

  it('marksExistingOutputsForExplicitApproval', () => {
    const result = calculateBatchReadiness(
      batch(entry('a', 'a.mp4')),
      [subtitleSelection('a')],
      ['a.vietnamese.mkv'],
      []
    )
    expect(result.entries[0]).toMatchObject({ eligible: false, overwriteRequired: true })
  })

  it('marksOutputFolderNameConflictsIneligible', () => {
    const result = calculateBatchReadiness(
      batch(entry('a', 'a.mp4')),
      [subtitleSelection('a')],
      [],
      [],
      true,
      ['a.vietnamese.mkv']
    )
    expect(result.entries[0]).toMatchObject({
      eligible: false,
      reason: expect.stringMatching(/folder/i)
    })
  })

  it('excludes removed entries but still protects their source filenames', () => {
    const result = calculateBatchReadiness(
      batch(entry('a', 'clip.mp4'), entry('b', 'clip.vietnamese.mkv')),
      [subtitleSelection('a')],
      [],
      [],
      true,
      [],
      true,
      ['b']
    )

    expect(result.entries.map((item) => item.entryId)).toEqual(['a'])
    expect(result.entries[0]).toMatchObject({
      eligible: false,
      reason: expect.stringMatching(/source video/i)
    })
  })

  it('rejectsSelectionsFromAnotherBatch', () => {
    expect(() =>
      calculateBatchReadiness(batch(entry('a', 'a.mp4')), [subtitleSelection('other')], [], [])
    ).toThrow(/unknown batch entry/i)
  })
})
