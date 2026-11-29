import { describe, expect, it } from 'vitest'
import { checkMediaTools } from '../tools'

describe('checkMediaTools', () => {
  it('reports missing FFmpeg and FFprobe without throwing', async () => {
    const result = await checkMediaTools(async () => false)

    expect(result.ffmpeg).toBe(false)
    expect(result.ffprobe).toBe(false)
    expect(result.message).toContain('PATH')
  })
})
