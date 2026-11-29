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
