import { describe, expect, it, vi } from 'vitest'
import { openFfmpegDownloadPage } from '../ffmpeg-download'

describe('openFfmpegDownloadPage', () => {
  it('opens only the official FFmpeg download page', async () => {
    const openExternal = vi.fn().mockResolvedValue(undefined)

    await openFfmpegDownloadPage(openExternal)

    expect(openExternal).toHaveBeenCalledOnce()
    expect(openExternal).toHaveBeenCalledWith('https://ffmpeg.org/download.html')
  })
})
