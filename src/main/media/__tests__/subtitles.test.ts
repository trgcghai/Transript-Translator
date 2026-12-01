import { describe, expect, it } from 'vitest'
import { buildSubtitleExtractArgs, parseSrt, serializeSrt } from '../subtitles'

describe('parseSrt and serializeSrt', () => {
  it('parses multiline cue text containing blank lines and timestamp-like text', () => {
    const cues = parseSrt(
      '1\r\n00:00:01,000 --> 00:00:03,000\r\nFirst line\r\n\r\n00:00:02,000 --> sample text\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\nSecond line\r\n'
    )

    expect(cues).toEqual([
      {
        id: 1,
        start: '00:00:01,000',
        end: '00:00:03,000',
        text: 'First line\n\n00:00:02,000 --> sample text'
      },
      { id: 2, start: '00:00:04,000', end: '00:00:05,000', text: 'Second line' }
    ])
  })

  it('round-trips UTF-8 cue text and exact timing', () => {
    const source = '1\n00:00:01,250 --> 00:00:02,750\nXin chào 世界\n'

    expect(serializeSrt(parseSrt(source))).toBe('1\n00:00:01,250 --> 00:00:02,750\nXin chào 世界\n')
  })

  it('parses valid cues without numeric identifiers and assigns sequential IDs', () => {
    expect(
      parseSrt(
        '00:00:01,000 --> 00:00:02,000\nFirst cue\n\n00:00:03,000 --> 00:00:04,000\nSecond cue\n'
      )
    ).toEqual([
      { id: 1, start: '00:00:01,000', end: '00:00:02,000', text: 'First cue' },
      { id: 2, start: '00:00:03,000', end: '00:00:04,000', text: 'Second cue' }
    ])
  })

  it('rejects a malformed cue timestamp', () => {
    expect(() => parseSrt('1\n00:xx:01,000 --> 00:00:03,000\nBad\n')).toThrow(
      'Invalid SRT timestamp'
    )
  })
})

describe('buildSubtitleExtractArgs', () => {
  it('maps the global subtitle stream index and converts to SRT without a shell', () => {
    expect(buildSubtitleExtractArgs('input.mkv', 7, 'temp.srt')).toEqual([
      '-v',
      'error',
      '-y',
      '-i',
      'input.mkv',
      '-map',
      '0:7',
      '-c:s',
      'srt',
      'temp.srt'
    ])
  })
})
