import { describe, expect, it } from 'vitest'
import { parseProbeOutput } from '../probe'

describe('parseProbeOutput', () => {
  it('returns no subtitle streams for a video without subtitles', () => {
    const result = parseProbeOutput(
      JSON.stringify({ format: { duration: '12.5' }, streams: [{ index: 0, codec_type: 'video' }] })
    )

    expect(result.hasVideo).toBe(true)
    expect(result.durationSeconds).toBe(12.5)
    expect(result.subtitles).toEqual([])
    expect(result.audio).toEqual([])
  })

  it('returns audio streams with global indexes in probe order', () => {
    const result = parseProbeOutput(
      JSON.stringify({
        streams: [
          { index: 0, codec_type: 'video', codec_name: 'h264' },
          {
            index: 1,
            codec_type: 'audio',
            codec_name: 'aac',
            channels: 2,
            sample_rate: '48000',
            tags: { language: 'eng', title: 'English' },
            disposition: { default: 1 }
          },
          { index: 3, codec_type: 'subtitle', codec_name: 'subrip' },
          { index: 5, codec_type: 'audio', codec_name: 'ac3', channels: 6 }
        ]
      })
    )

    expect(result.audio).toEqual([
      {
        index: 1,
        language: 'eng',
        title: 'English',
        codec: 'aac',
        channels: 2,
        sampleRate: 48000,
        isDefault: true
      },
      { index: 5, codec: 'ac3', channels: 6, isDefault: false }
    ])
  })

  it('returns an empty audio list when the video has no audio streams', () => {
    const result = parseProbeOutput(
      JSON.stringify({ streams: [{ index: 0, codec_type: 'video', codec_name: 'h264' }] })
    )

    expect(result.audio).toEqual([])
  })

  it('marks PGS subtitle streams as bitmap', () => {
    const result = parseProbeOutput(
      JSON.stringify({
        streams: [
          { index: 4, codec_type: 'video' },
          {
            index: 7,
            codec_type: 'subtitle',
            codec_name: 'hdmv_pgs_subtitle',
            tags: { language: 'jpn', title: 'Japanese' }
          }
        ]
      })
    )

    expect(result.subtitles).toEqual([
      {
        index: 7,
        language: 'jpn',
        title: 'Japanese',
        codec: 'hdmv_pgs_subtitle',
        kind: 'bitmap'
      }
    ])
  })

  it('rejects an input with no video stream', () => {
    expect(() => parseProbeOutput(JSON.stringify({ streams: [{ codec_type: 'audio' }] }))).toThrow(
      'No video stream'
    )
  })
})
