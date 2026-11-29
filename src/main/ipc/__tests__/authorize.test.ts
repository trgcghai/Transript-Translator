import { describe, expect, it } from 'vitest'
import type { SubtitleStream } from '../../../shared/video-types'
import {
  assertMainFrame,
  assertOutputSession,
  canStartWithOutput,
  findAudioStream,
  findSupportedSubtitle,
  validateOutputRequest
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
