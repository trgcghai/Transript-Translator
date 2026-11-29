import { link, mkdtemp, readFile, readdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import type { VideoJobEvent } from '../../../shared/video-types'
import { buildDefaultOutputName, buildMuxArgs, VideoJobManager } from '../video-job-manager'

const tempRoots: string[] = []

async function tempRoot(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'translator-test-'))
  tempRoots.push(path)
  return path
}

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

describe('buildMuxArgs', () => {
  it('copies video and audio, adds translated SRT, and sets its language', () => {
    const args = buildMuxArgs(
      'input.mp4',
      'translated.srt',
      'output.mkv',
      ['mov_text', 'ass'],
      'French'
    )

    expect(args).toContain('-map')
    expect(args).toContain('0:v?')
    expect(args).toContain('0:a?')
    expect(args).toContain('0:s?')
    expect(args).toContain('1:0')
    expect(args).toContain('-c:v')
    expect(args).toContain('-c:a')
    expect(args).toContain('-c:s')
    expect(args).toContain('-c:s:0')
    expect(args).toContain('-c:s:2')
    expect(args).toContain('title=Translated subtitles (French)')
    expect(args.at(-1)).toBe('output.mkv')
  })

  it('sanitizes the target language in a default output filename', () => {
    expect(buildDefaultOutputName('my-video.mp4', '../French: Canada')).toBe(
      'my-video.french-canada.mkv'
    )
  })
})

describe('VideoJobManager', () => {
  it('rejects source-as-output before starting a job', async () => {
    const manager = new VideoJobManager(() => {})

    await expect(
      manager.start({
        videoPath: 'C:/media/movie.mkv',
        streamIndex: 3,
        sourceSubtitleCodecs: ['ass'],
        targetLanguage: 'French',
        outputPath: 'c:/MEDIA/MOVIE.MKV'
      })
    ).rejects.toThrow('Output cannot replace the source video')
  })

  it('cleans temporary files after cancellation', async () => {
    const root = await tempRoot()
    const events: VideoJobEvent[] = []
    const manager = new VideoJobManager((event) => events.push(event), {
      tempRoot: root,
      extract: async (_video, _index, _output, signal) => {
        if (signal.aborted) throw new Error('cancelled')
        await new Promise<void>((resolve) =>
          signal.addEventListener('abort', () => resolve(), { once: true })
        )
        throw new Error('cancelled')
      }
    })

    const { jobId } = await manager.start({
      videoPath: 'input.mkv',
      streamIndex: 3,
      sourceSubtitleCodecs: ['ass'],
      targetLanguage: 'French',
      outputPath: 'output.mkv'
    })
    await manager.cancel(jobId)

    expect(events.at(-1)?.phase).toBe('cancelled')
    expect(await readdir(root)).toEqual([])
  })

  it('cancels active jobs and removes their temporary files', async () => {
    const root = await tempRoot()
    const events: VideoJobEvent[] = []
    const manager = new VideoJobManager((event) => events.push(event), {
      tempRoot: root,
      extract: async (_video, _index, _output, signal) => {
        if (signal.aborted) throw new Error('cancelled')
        await new Promise<void>((resolve) =>
          signal.addEventListener('abort', () => resolve(), { once: true })
        )
        throw new Error('cancelled')
      }
    })
    await manager.start({
      videoPath: 'input.mkv',
      streamIndex: 3,
      sourceSubtitleCodecs: ['ass'],
      targetLanguage: 'French',
      outputPath: 'output.mkv'
    })

    await manager.cancelAll()

    expect(events.at(-1)?.phase).toBe('cancelled')
    expect(await readdir(root)).toEqual([])
  })

  it('emits completed only after the mux process succeeds', async () => {
    const root = await tempRoot()
    const events: VideoJobEvent[] = []
    let resolveCompleted!: () => void
    const completed = new Promise<void>((resolve) => {
      resolveCompleted = resolve
    })
    const manager = new VideoJobManager(
      (event) => {
        events.push(event)
        if (['completed', 'failed', 'cancelled'].includes(event.phase)) resolveCompleted()
      },
      {
        tempRoot: root,
        extract: async (_video, _index, output) =>
          writeFile(output, '1\n00:00:00,000 --> 00:00:01,000\nHello\n'),
        translate: async (cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
        runProcess: async (_command, args) => writeFile(String(args.at(-1)), 'video')
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      streamIndex: 3,
      sourceSubtitleCodecs: ['ass'],
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await completed

    expect(events.at(-1)?.phase).toBe('completed')
    expect(events.at(-1)?.outputName).toBe('output.mkv')
    expect(await readdir(root)).toEqual(['output.mkv'])
  })

  it('preserves an existing output when muxing fails', async () => {
    const root = await tempRoot()
    const output = join(root, 'output.mkv')
    await writeFile(output, 'original')
    const events: VideoJobEvent[] = []
    let resolveFinished!: () => void
    const finished = new Promise<void>((resolve) => {
      resolveFinished = resolve
    })
    const manager = new VideoJobManager(
      (event) => {
        events.push(event)
        if (['completed', 'failed', 'cancelled'].includes(event.phase)) resolveFinished()
      },
      {
        tempRoot: root,
        extract: async (_video, _index, path) =>
          writeFile(path, '1\n00:00:00,000 --> 00:00:01,000\nHello\n'),
        translate: async (cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
        runProcess: async () => {
          throw new Error('FFmpeg failed')
        }
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      streamIndex: 3,
      sourceSubtitleCodecs: ['ass'],
      targetLanguage: 'French',
      outputPath: output,
      overwriteAllowed: true
    })
    await finished

    expect(events.at(-1)?.phase).toBe('failed')
    expect(await readFile(output, 'utf8')).toBe('original')
    expect((await readdir(root)).sort()).toEqual(['output.mkv'])
  })

  it('replaces an existing output only when the selection was confirmed', async () => {
    const root = await tempRoot()
    const output = join(root, 'output.mkv')
    await writeFile(output, 'original')
    const events: VideoJobEvent[] = []
    let resolveCompleted!: () => void
    const completed = new Promise<void>((resolve) => {
      resolveCompleted = resolve
    })
    const manager = new VideoJobManager(
      (event) => {
        events.push(event)
        if (['completed', 'failed', 'cancelled'].includes(event.phase)) resolveCompleted()
      },
      {
        tempRoot: root,
        extract: async (_video, _index, path) =>
          writeFile(path, '1\n00:00:00,000 --> 00:00:01,000\nHello\n'),
        translate: async (cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
        runProcess: async (_command, args) => writeFile(String(args.at(-1)), 'translated video')
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      streamIndex: 3,
      sourceSubtitleCodecs: ['ass'],
      targetLanguage: 'French',
      outputPath: output,
      overwriteAllowed: true
    })
    await completed

    expect(events.at(-1)?.phase).toBe('completed')
    expect(await readFile(output, 'utf8')).toBe('translated video')
    expect((await readdir(root)).sort()).toEqual(['output.mkv'])
  })

  it('removes a partial staged file when the mux process is cancelled', async () => {
    const root = await tempRoot()
    const events: VideoJobEvent[] = []
    const manager = new VideoJobManager((event) => events.push(event), {
      tempRoot: root,
      extract: async (_video, _index, path) =>
        writeFile(path, '1\n00:00:00,000 --> 00:00:01,000\nHello\n'),
      translate: async (cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
      runProcess: async (_command, args, signal) => {
        await writeFile(String(args.at(-1)), 'partial')
        await new Promise<void>((resolve) =>
          signal.addEventListener('abort', () => resolve(), { once: true })
        )
        throw new Error('cancelled')
      }
    })

    const { jobId } = await manager.start({
      videoPath: 'input.mkv',
      streamIndex: 3,
      sourceSubtitleCodecs: ['ass'],
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await manager.cancel(jobId)

    expect(events.at(-1)?.phase).toBe('cancelled')
    expect(await readdir(root)).toEqual([])
  })

  it('rejects an output hard link to the source', async () => {
    const root = await tempRoot()
    const source = join(root, 'source.mkv')
    const output = join(root, 'output.mkv')
    await writeFile(source, 'source')
    await link(source, output)
    const manager = new VideoJobManager(() => {})

    await expect(
      manager.start({
        videoPath: source,
        streamIndex: 3,
        sourceSubtitleCodecs: ['ass'],
        targetLanguage: 'French',
        outputPath: output,
        overwriteAllowed: true
      })
    ).rejects.toThrow('Output cannot replace the source video')
    expect(await readFile(source, 'utf8')).toBe('source')
  })
})
