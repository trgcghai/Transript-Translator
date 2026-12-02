import { link, mkdtemp, readFile, readdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import type { ConnectionSettings } from '../../../shared/connection-types'
import type { VideoJobEvent } from '../../../shared/video-types'
import type { SubtitleCue } from '../../media/subtitles'
import { buildDefaultOutputName, buildMuxArgs, VideoJobManager } from '../video-job-manager'

const tempRoots: string[] = []

async function tempRoot(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'translator-test-'))
  tempRoots.push(path)
  return path
}

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(tempRoots.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

describe('buildMuxArgs', () => {
  it('maps source and translated transcript tracks in order', () => {
    const args = buildMuxArgs(
      'input.mp4',
      [
        { path: 'source.srt', language: 'en' },
        { path: 'translated.srt', language: 'fr' }
      ],
      'output.mkv',
      []
    )

    expect(args).toContain('0:v?')
    expect(args).toContain('0:a?')
    expect(args).toContain('1:0')
    expect(args).toContain('2:0')
    expect(args).toContain('-c:v')
    expect(args).toContain('-c:a')
    expect(args).toContain('-c:s')
    expect(args.at(-1)).toBe('output.mkv')
  })

  it('keeps existing subtitle streams before generated tracks', () => {
    const args = buildMuxArgs(
      'input.mp4',
      [
        { path: 'source.srt', language: 'en' },
        { path: 'translated.srt', language: 'fr' }
      ],
      'output.mkv',
      [{ index: 4, codec: 'ass', kind: 'text' }]
    )

    expect(args).toContain('0:s?')
    expect(args).toContain('1:0')
    expect(args).toContain('2:0')
    expect(args).toContain('-c:s')
    expect(args).toContain('copy')
    expect(args).toContain('title=und - ass')
    expect(args).toContain('language=und')
  })

  it('converts source mov_text subtitle streams for Matroska', () => {
    const args = buildMuxArgs(
      'input.mp4',
      [{ path: 'translated.srt', language: 'fr' }],
      'output.mkv',
      [{ index: 4, language: 'fr', codec: 'mov_text', kind: 'text' }]
    )

    expect(args).toContain('-c:s:0')
    expect(args).toContain('srt')
  })

  it('sets canonical titles and languages on retained and generated tracks', () => {
    const args = buildMuxArgs(
      'input.mp4',
      [
        { path: 'source.srt', language: 'en' },
        { path: 'translated.srt', language: 'fr' }
      ],
      'output.mkv',
      [
        { index: 2, language: 'eng', title: 'Old English title', codec: 'ass', kind: 'text' },
        { index: 3, title: 'Old title', codec: 'mov_text', kind: 'text' }
      ]
    )

    expect(args).toContain('title=en - ass')
    expect(args).toContain('language=en')
    expect(args).toContain('title=und - subrip')
    expect(args).toContain('language=und')
    expect(args).toContain('-metadata:s:s:2')
    expect(args).toContain('title=en - subrip')
    expect(args).toContain('-metadata:s:s:3')
    expect(args).toContain('title=fr - subrip')
  })

  it('sanitizes the target language in a default output filename', () => {
    expect(buildDefaultOutputName('my-video.mp4', '../French: Canada')).toBe(
      'my-video.french-canada.mkv'
    )
  })
})

describe('VideoJobManager', () => {
  it('passes the current connection settings to translation', async () => {
    const root = await tempRoot()
    const settings: ConnectionSettings = {
      ...emptyConnectionSettings,
      ninerouterModel: 'current-model'
    }
    let receivedSettings: ConnectionSettings | undefined
    let resolveFinished!: () => void
    const finished = new Promise<void>((resolve) => {
      resolveFinished = resolve
    })
    const manager = new VideoJobManager(
      (event) => {
        if (['completed', 'failed', 'cancelled'].includes(event.phase)) resolveFinished()
      },
      {
        tempRoot: root,
        getConnectionSettings: () => settings,
        extract: async (_video, _index, path) =>
          writeFile(path, '1\n00:00:00,000 --> 00:00:01,000\nHello\n'),
        translate: async (currentSettings, cues) => {
          receivedSettings = currentSettings
          return cues
        },
        runProcess: async (_command, args) => writeFile(String(args.at(-1)), 'video')
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 0 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await finished

    expect(receivedSettings).toBe(settings)
  })

  it('reports whether a video job is active', async () => {
    const root = await tempRoot()
    const manager = new VideoJobManager(() => {}, {
      tempRoot: root,
      extract: async (_video, _index, _output, signal) => {
        await new Promise<void>((resolve) =>
          signal.addEventListener('abort', () => resolve(), { once: true })
        )
      }
    })
    expect(manager.isRunning()).toBe(false)
    const { jobId } = await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 0 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
      targetLanguage: 'French',
      outputPath: 'output.mkv'
    })
    expect(manager.isRunning()).toBe(true)
    await manager.cancel(jobId)
    expect(manager.isRunning()).toBe(false)
  })

  it('rejects source-as-output before starting a job', async () => {
    const manager = new VideoJobManager(() => {})

    await expect(
      manager.start({
        videoPath: 'C:/media/movie.mkv',
        durationSeconds: 2,
        source: { kind: 'subtitle', streamIndex: 3 },
        sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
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
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 3 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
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
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 3 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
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
        translate: async (_settings, cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
        runProcess: async (_command, args) => writeFile(String(args.at(-1)), 'video')
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 3 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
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
        translate: async (_settings, cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
        runProcess: async () => {
          throw new Error('FFmpeg failed')
        }
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 3 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
      targetLanguage: 'French',
      outputPath: output,
      overwriteAllowed: true
    })
    await finished

    expect(events.at(-1)?.phase).toBe('failed')
    expect(await readFile(output, 'utf8')).toBe('original')
    expect((await readdir(root)).sort()).toEqual(['output.mkv'])
  })

  it('logs the failing processing stage and error to the main-process console', async () => {
    const root = await tempRoot()
    let resolveFinished!: () => void
    const finished = new Promise<void>((resolve) => {
      resolveFinished = resolve
    })
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const manager = new VideoJobManager(
      (event) => {
        if (['completed', 'failed', 'cancelled'].includes(event.phase)) resolveFinished()
      },
      {
        tempRoot: root,
        extract: async () => {
          throw new Error('FFmpeg could not read the selected subtitle stream.')
        }
      }
    )

    const { jobId } = await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 3 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await finished

    expect(info).toHaveBeenCalledWith(
      '[video-job] stage started',
      expect.objectContaining({ jobId, stage: 'extracting-subtitle' })
    )
    expect(error).toHaveBeenCalledWith(
      '[video-job] processing failed',
      expect.objectContaining({
        jobId,
        stage: 'extracting-subtitle',
        error: expect.any(Error)
      })
    )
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
        translate: async (_settings, cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
        runProcess: async (_command, args) => writeFile(String(args.at(-1)), 'translated video')
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 3 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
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
      translate: async (_settings, cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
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
      durationSeconds: 2,
      source: { kind: 'subtitle', streamIndex: 3 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await manager.cancel(jobId)

    expect(events.at(-1)?.phase).toBe('cancelled')
    expect(await readdir(root)).toEqual([])
  })

  it('transcribes selected audio then translates the timed cues', async () => {
    const root = await tempRoot()
    const events: VideoJobEvent[] = []
    const calls: string[] = []
    const retrieveKnowledge = vi.fn().mockResolvedValue([])
    let audioPath = ''
    let muxArgs: string[] = []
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
        extractAudio: async (_video, index, path) => {
          calls.push(`extract:${index}`)
          audioPath = path
          await writeFile(path, 'temporary audio')
        },
        transcribeAudio: async (_settings, path, language, durationSeconds, signal) => {
          expect(durationSeconds).toBe(2)
          expect(signal).toBeInstanceOf(AbortSignal)
          calls.push(`transcribe:${language}`)
          expect(path).toBe(audioPath)
          expect(await readFile(path, 'utf8')).toBe('temporary audio')
          return '1\n00:00:00,000 --> 00:00:01,000\nHello\n'
        },
        translate: async (_settings, cues, _targetLanguage, signal, retrieve) => {
          calls.push('translate')
          await expect(readFile(audioPath)).rejects.toMatchObject({ code: 'ENOENT' })
          expect(retrieve).toBe(retrieveKnowledge)
          await retrieve?.('Hello', signal)
          return cues.map((cue) => ({ ...cue, text: 'Bonjour' }))
        },
        retrieveKnowledge,
        runProcess: async (_command, args) => {
          calls.push('mux')
          muxArgs = args
          await writeFile(String(args.at(-1)), 'video with subtitles')
        }
      }
    )

    const { jobId } = await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      sourceSubtitles: [],
      source: { kind: 'audio', streamIndex: 5, sourceLanguage: 'en' },
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await finished

    expect(events.at(-1)?.phase).toBe('completed')
    expect(calls).toEqual(['extract:5', 'transcribe:en', 'translate', 'mux'])
    expect(muxArgs.some((arg) => arg.endsWith('source.srt'))).toBe(true)
    expect(muxArgs.some((arg) => arg.endsWith('translated.srt'))).toBe(true)
    expect(muxArgs).toContain('title=en - subrip')
    expect(muxArgs).toContain('language=en')
    expect(muxArgs).toContain('title=fr - subrip')
    expect(muxArgs).toContain('language=fr')
    expect(jobId).toBe(events.at(-1)?.jobId)
  })

  it('rejects audio jobs with an invalid video duration', async () => {
    const extractAudio = vi.fn(async () => {
      throw new Error('Audio extraction should not start.')
    })
    const manager = new VideoJobManager(() => {}, { extractAudio })

    await expect(
      manager.start({
        videoPath: 'input.mkv',
        durationSeconds: 0,
        sourceSubtitles: [],
        source: { kind: 'audio', streamIndex: 5, sourceLanguage: 'en' },
        targetLanguage: 'French',
        outputPath: 'output.mkv'
      })
    ).rejects.toThrow('Invalid audio transcription duration.')
    expect(extractAudio).not.toHaveBeenCalled()
  })

  it('emits distinct audio extraction and transcription progress phases', async () => {
    const root = await tempRoot()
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
        extractAudio: async (_video, _index, path) => writeFile(path, 'audio'),
        transcribeAudio: async () => '1\n00:00:00,000 --> 00:00:01,000\nHello\n',
        translate: async (_settings, cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
        runProcess: async (_command, args) => writeFile(String(args.at(-1)), 'video')
      }
    )

    const { jobId } = await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      sourceSubtitles: [],
      source: { kind: 'audio', streamIndex: 5, sourceLanguage: 'en' },
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await finished

    expect(events.map((event) => event.phase)).toEqual([
      'extracting-audio',
      'transcribing',
      'translating',
      'muxing',
      'completed'
    ])
    expect(events.every((event) => event.jobId === jobId)).toBe(true)
  })

  it.each([
    ['empty', ''],
    ['malformed', 'not an SRT transcript']
  ])('rejects a %s transcript before translation', async (_kind, transcript) => {
    const root = await tempRoot()
    const events: VideoJobEvent[] = []
    const translate = vi.fn(async (_settings: ConnectionSettings, cues: SubtitleCue[]) => cues)
    const runProcess = vi.fn(async () => {})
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
        extractAudio: async (_video, _index, path) => writeFile(path, 'audio'),
        transcribeAudio: async () => transcript,
        translate,
        runProcess
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      sourceSubtitles: [],
      source: { kind: 'audio', streamIndex: 5, sourceLanguage: 'en' },
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await finished

    expect(events.at(-1)?.phase).toBe('failed')
    expect(translate).not.toHaveBeenCalled()
    expect(runProcess).not.toHaveBeenCalled()
    expect(await readdir(root)).toEqual([])
  })

  it('deletes audio after transcription failure and cancellation', async () => {
    for (const mode of ['failure', 'cancel'] as const) {
      const root = await tempRoot()
      const events: VideoJobEvent[] = []
      let startedTranscribing!: () => void
      const transcribing = new Promise<void>((resolve) => {
        startedTranscribing = resolve
      })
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
          extractAudio: async (_video, _index, path) => writeFile(path, 'audio'),
          transcribeAudio: async (_settings, _path, _language, _durationSeconds, signal) => {
            startedTranscribing()
            if (mode === 'failure') throw new Error('upload failed')
            await new Promise<void>((_resolve, reject) => {
              if (signal.aborted) reject(new Error('aborted'))
              else
                signal.addEventListener('abort', () => reject(new Error('aborted')), {
                  once: true
                })
            })
            return ''
          }
        }
      )
      const { jobId } = await manager.start({
        videoPath: 'input.mkv',
        durationSeconds: 2,
        sourceSubtitles: [],
        source: { kind: 'audio', streamIndex: 5, sourceLanguage: 'en' },
        targetLanguage: 'French',
        outputPath: join(root, 'output.mkv')
      })
      await transcribing
      if (mode === 'cancel') await manager.cancel(jobId)
      else await finished

      expect(events.at(-1)?.phase).toBe(mode === 'cancel' ? 'cancelled' : 'failed')
      expect(await readdir(root)).toEqual([])
    }
  })

  it('does not invoke speech transcription for an existing subtitle source', async () => {
    const root = await tempRoot()
    const events: VideoJobEvent[] = []
    const transcribeAudio = vi.fn()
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
        translate: async (_settings, cues) => cues.map((cue) => ({ ...cue, text: 'Bonjour' })),
        transcribeAudio,
        runProcess: async (_command, args) => writeFile(String(args.at(-1)), 'video')
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
      source: { kind: 'subtitle', streamIndex: 3 },
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await finished

    expect(events.at(-1)?.phase).toBe('completed')
    expect(transcribeAudio).not.toHaveBeenCalled()
  })

  it('holds the knowledge library lock around translation', async () => {
    const root = await tempRoot()
    const events: VideoJobEvent[] = []
    let resolveFinished!: () => void
    const finished = new Promise<void>((resolve) => (resolveFinished = resolve))
    let lockHeld = false
    const retrieveKnowledge = vi.fn().mockResolvedValue([])
    const manager = new VideoJobManager(
      (event) => {
        events.push(event)
        if (['completed', 'failed', 'cancelled'].includes(event.phase)) resolveFinished()
      },
      {
        tempRoot: root,
        extract: async (_video, _index, path) =>
          writeFile(path, '1\n00:00:00,000 --> 00:00:01,000\nHello\n'),
        translate: async (_settings, cues, _targetLanguage, signal, retrieve) => {
          expect(lockHeld).toBe(true)
          expect(retrieve).toBe(retrieveKnowledge)
          await retrieve?.('Hello', signal)
          return cues.map((cue) => ({ ...cue, text: 'Bonjour' }))
        },
        retrieveKnowledge,
        withKnowledgeLock: async (operation) => {
          lockHeld = true
          try {
            return await operation()
          } finally {
            lockHeld = false
          }
        },
        runProcess: async (_command, args) => writeFile(String(args.at(-1)), 'video')
      }
    )

    await manager.start({
      videoPath: 'input.mkv',
      durationSeconds: 2,
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
      source: { kind: 'subtitle', streamIndex: 3 },
      targetLanguage: 'French',
      outputPath: join(root, 'output.mkv')
    })
    await finished

    expect(events.at(-1)?.phase).toBe('completed')
    expect(lockHeld).toBe(false)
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
        durationSeconds: 2,
        source: { kind: 'subtitle', streamIndex: 3 },
        sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
        targetLanguage: 'French',
        outputPath: output,
        overwriteAllowed: true
      })
    ).rejects.toThrow('Output cannot replace the source video')
    expect(await readFile(source, 'utf8')).toBe('source')
  })
})
