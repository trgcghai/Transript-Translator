import { describe, expect, it } from 'vitest'
import type { SubtitleStream } from '../../../shared/video-types'
import {
  assertMainFrame,
  assertOutputSession,
  authorizeVideoSource,
  canStartWithOutput,
  findAudioStream,
  findSupportedSubtitle,
  getVideoSourceMode,
  validateOutputRequest,
  validateKnowledgeUploads,
  validateKnowledgeSourceDelete
} from '../authorize'

describe('IPC authorization', () => {
  it('allows the owning main frame', () => {
    const frame = {}
    expect(() => assertMainFrame(frame, frame)).not.toThrow()
  })

  it('rejects a subframe caller', () => {
    expect(() => assertMainFrame({}, {})).toThrow('Unauthorized IPC caller')
  })

  it('rejects bitmap and unsupported stream selections', () => {
    const streams: SubtitleStream[] = [
      { index: 4, codec: 'hdmv_pgs_subtitle', kind: 'bitmap' },
      { index: 6, codec: 'unknown', kind: 'unsupported' }
    ]
    expect(() => findSupportedSubtitle(streams, 4)).toThrow(
      'Only text-based subtitles are supported'
    )
    expect(() => findSupportedSubtitle(streams, 6)).toThrow(
      'Only text-based subtitles are supported'
    )
  })

  it('rejects an output selection belonging to another video', () => {
    expect(() => assertOutputSession('video-a', 'video-b')).toThrow(
      'Output selection does not match video'
    )
  })

  it('rejects malformed output dialog requests', () => {
    expect(() => validateOutputRequest({ sessionId: 3, targetLanguage: null })).toThrow(
      'Invalid output selection request'
    )
  })

  it('requires explicit confirmation before replacing an existing output', () => {
    expect(canStartWithOutput(false, true, false)).toBe(false)
    expect(canStartWithOutput(false, true, true)).toBe(true)
  })

  it('does not start when the output dialog is cancelled', () => {
    expect(canStartWithOutput(true, false, false)).toBe(false)
  })
})

describe('knowledge library IPC authorization', () => {
  it('rejectsRendererFilePaths', () => {
    expect(() =>
      validateKnowledgeUploads([
        { fileName: '../private/glossary.txt', bytes: new Uint8Array([1]) }
      ])
    ).toThrow('File paths are not accepted')
  })

  it('rejectsUnsupportedUploadTypes', () => {
    expect(() =>
      validateKnowledgeUploads([{ fileName: 'video.mp4', bytes: new Uint8Array([1]) }])
    ).toThrow('Unsupported reference file type')
  })

  it('rejectsOversizedUploadPayload', () => {
    expect(() =>
      validateKnowledgeUploads([
        { fileName: 'large.txt', bytes: new Uint8Array(25 * 1024 * 1024 + 1) }
      ])
    ).toThrow('25 MiB')
  })

  it('rejectsMalformedUploadBytes', () => {
    expect(() =>
      validateKnowledgeUploads([{ fileName: 'glossary.txt', bytes: [1, 2, 3] }])
    ).toThrow('Malformed reference file')
  })

  it('deletesOnlyKnownSourceIds', () => {
    expect(() => validateKnowledgeSourceDelete('source-a', ['source-a'])).not.toThrow()
    expect(() => validateKnowledgeSourceDelete('source-b', ['source-a'])).toThrow(
      'Unknown knowledge source'
    )
  })
})

describe('findAudioStream', () => {
  const streams = [
    { index: 2, codec: 'aac', channels: 2, isDefault: false },
    { index: 6, codec: 'ac3', channels: 6, isDefault: true }
  ]

  it('finds audio by global stream index', () => {
    expect(findAudioStream(streams, 6)).toEqual(streams[1])
  })

  it('rejects an unknown audio stream', () => {
    expect(() => findAudioStream(streams, 1)).toThrow('Invalid audio stream selection.')
  })
})

describe('authorizeVideoSource', () => {
  const audioOnlyVideo = {
    hasVideo: true,
    durationSeconds: 10,
    subtitles: [{ index: 4, codec: 'hdmv_pgs_subtitle', kind: 'bitmap' as const }],
    audio: [{ index: 6, codec: 'aac', isDefault: true }]
  }

  it('routes to audio only when no supported text subtitle exists', () => {
    expect(getVideoSourceMode(audioOnlyVideo)).toBe('audio')
    expect(
      getVideoSourceMode({
        ...audioOnlyVideo,
        subtitles: [{ index: 1, codec: 'ass', kind: 'text' }]
      })
    ).toBe('subtitle')
  })

  it('validates the audio stream against this video session', () => {
    expect(() =>
      authorizeVideoSource(
        audioOnlyVideo,
        { kind: 'audio', streamIndex: 12, sourceLanguage: 'en' },
        true
      )
    ).toThrow('Invalid audio stream selection.')
  })

  it('requires a supported ISO-639-1 source language', () => {
    expect(() =>
      authorizeVideoSource(
        audioOnlyVideo,
        { kind: 'audio', streamIndex: 6, sourceLanguage: 'english' },
        true
      )
    ).toThrow('Select a supported source language')
  })

  it('requires explicit audio upload consent', () => {
    expect(() =>
      authorizeVideoSource(
        audioOnlyVideo,
        { kind: 'audio', streamIndex: 6, sourceLanguage: 'en' },
        false
      )
    ).toThrow('Audio upload consent is required.')
  })

  it('rejects audio mode when a supported text subtitle exists', () => {
    const video = {
      ...audioOnlyVideo,
      subtitles: [{ index: 1, codec: 'ass', kind: 'text' as const }]
    }
    expect(() =>
      authorizeVideoSource(video, { kind: 'audio', streamIndex: 6, sourceLanguage: 'en' }, true)
    ).toThrow('Use the supported subtitle track')
  })
})
