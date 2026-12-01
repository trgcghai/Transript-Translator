import { describe, expect, it } from 'vitest'
import { checkMediaTools } from '../tools'

describe('checkMediaTools', () => {
  it('reports missing FFmpeg and FFprobe without throwing', async () => {
    const result = await checkMediaTools(async () => false)

    expect(result.ffmpeg).toBe(false)
    expect(result.ffprobe).toBe(false)
    expect(result.message).toContain('PATH')
  })

  it.each([
    ['ffmpeg', false, true],
    ['ffprobe', true, false]
  ] as const)('reports when only %s is missing', async (missing, ffmpeg, ffprobe) => {
    const result = await checkMediaTools(async (command) => command !== missing)

    expect(result.ffmpeg).toBe(ffmpeg)
    expect(result.ffprobe).toBe(ffprobe)
    expect(result.message).toContain(missing)
  })
})
