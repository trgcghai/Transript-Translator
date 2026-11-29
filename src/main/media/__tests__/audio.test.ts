import { beforeEach, describe, expect, it, vi } from 'vitest'

const { execFileMock, promisifiedExecFileMock } = vi.hoisted(() => ({
  execFileMock: vi.fn(),
  promisifiedExecFileMock: vi.fn()
}))

vi.mock('child_process', () => {
  Object.defineProperty(execFileMock, Symbol.for('nodejs.util.promisify.custom'), {
    value: promisifiedExecFileMock
  })
  return { execFile: execFileMock }
})

import { buildAudioExtractArgs, extractAudio } from '../audio'

describe('buildAudioExtractArgs', () => {
  it('maps the selected audio stream by its global FFprobe index', () => {
    const args = buildAudioExtractArgs('input.mkv', 7, 'temporary.mp3')

    expect(args).toContain('-map')
    expect(args).toContain('0:7')
  })

  it('encodes speech audio as mono 16 kHz MP3 at 64 kbps', () => {
    const args = buildAudioExtractArgs('input.mkv', 2, 'temporary.mp3')

    expect(args).toContain('-vn')
    expect(args).toContain('-ac')
    expect(args).toContain('1')
    expect(args).toContain('-ar')
    expect(args).toContain('16000')
    expect(args).toContain('-c:a')
    expect(args).toContain('libmp3lame')
    expect(args).toContain('-b:a')
    expect(args).toContain('64k')
  })

  it('rejects a negative or non-integer global stream index', () => {
    expect(() => buildAudioExtractArgs('input.mkv', -1, 'temporary.mp3')).toThrow(
      'Invalid audio stream index.'
    )
    expect(() => buildAudioExtractArgs('input.mkv', 2.5, 'temporary.mp3')).toThrow(
      'Invalid audio stream index.'
    )
  })
})

describe('extractAudio', () => {
  beforeEach(() => {
    execFileMock.mockReset()
    promisifiedExecFileMock.mockReset()
  })

  it('passes the job AbortSignal to the FFmpeg process', async () => {
    promisifiedExecFileMock.mockResolvedValue({ stdout: '', stderr: '' })
    const controller = new AbortController()

    await extractAudio('input.mkv', 2, 'temporary.mp3', controller.signal)

    expect(promisifiedExecFileMock).toHaveBeenCalledOnce()
    expect(promisifiedExecFileMock.mock.calls[0][0]).toBe('ffmpeg')
    const options = promisifiedExecFileMock.mock.calls[0][2] as { signal: AbortSignal }
    expect(options.signal).toBe(controller.signal)
  })
})
