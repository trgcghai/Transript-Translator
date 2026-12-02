import { execFile } from 'child_process'
import {
  link,
  lstat,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  unlink,
  writeFile
} from 'fs/promises'
import { tmpdir } from 'os'
import { basename, dirname, extname, join, resolve } from 'path'
import { randomUUID } from 'crypto'
import { promisify } from 'util'
import type { SubtitleStream, VideoJobEvent } from '../../shared/video-types'
import type { ConnectionSettings } from '../../shared/connection-types'
import { emptyConnectionSettings } from '../../shared/connection-types'
import { extractAudio } from '../media/audio'
import { extractSubtitle } from '../media/subtitles'
import { parseSrt, serializeSrt } from '../media/subtitles'
import { languageKeyFromTargetName, normalizeSubtitleLanguage } from '../media/subtitle-metadata'
import { transcribeAudio } from '../services/transcription'
import type { SubtitleCue } from '../media/subtitles'
import { translateCues } from '../services/translation'
import type { KnowledgeReference } from '../knowledge/knowledge-retriever'

const execFileAsync = promisify(execFile)

type Extract = (
  videoPath: string,
  streamIndex: number,
  outputPath: string,
  signal: AbortSignal
) => Promise<void>
type Translate = (
  settings: ConnectionSettings,
  cues: SubtitleCue[],
  targetLanguage: string,
  signal: AbortSignal,
  retrieveKnowledge?: (query: string, signal: AbortSignal) => Promise<KnowledgeReference[]>
) => Promise<SubtitleCue[]>
type ExtractAudio = (
  videoPath: string,
  streamIndex: number,
  outputPath: string,
  signal: AbortSignal
) => Promise<void>
type TranscribeAudio = (
  settings: ConnectionSettings,
  audioPath: string,
  sourceLanguage: string,
  durationSeconds: number,
  signal: AbortSignal
) => Promise<string>
type RunProcess = (command: string, args: string[], signal: AbortSignal) => Promise<void>

export type VideoJobSource =
  | { kind: 'subtitle'; streamIndex: number }
  | { kind: 'audio'; streamIndex: number; sourceLanguage: string }

export interface VideoJobInput {
  videoPath: string
  durationSeconds: number
  source: VideoJobSource
  sourceSubtitles: SubtitleStream[]
  targetLanguage: string
  outputPath: string
  overwriteAllowed?: boolean
}

interface JobEntry {
  controller: AbortController
  promise: Promise<void>
}

interface VideoJobDependencies {
  tempRoot?: string
  getConnectionSettings?: () => ConnectionSettings
  extract?: Extract
  extractAudio?: ExtractAudio
  transcribeAudio?: TranscribeAudio
  translate?: Translate
  runProcess?: RunProcess
  retrieveKnowledge?: (query: string, signal: AbortSignal) => Promise<KnowledgeReference[]>
  withKnowledgeLock?: <T>(operation: () => Promise<T>) => Promise<T>
}

async function defaultRunProcess(
  command: string,
  args: string[],
  signal: AbortSignal
): Promise<void> {
  await execFileAsync(command, args, {
    signal,
    timeout: 0,
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true
  })
}

export function buildDefaultOutputName(videoName: string, targetLanguage: string): string {
  const stem = basename(videoName, extname(videoName))
  const language = targetLanguage
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${stem}.${language || 'translated'}.mkv`
}

export function buildMuxArgs(
  videoPath: string,
  tracks: GeneratedSubtitleTrack[],
  outputPath: string,
  sourceSubtitles: SubtitleStream[]
): string[] {
  const args = ['-v', 'error', '-n', '-i', videoPath]
  for (const track of tracks) args.push('-i', track.path)
  args.push(
    '-map',
    '0:v?',
    '-map',
    '0:a?',
    '-map',
    '0:s?',
    '-map_metadata',
    '0',
    '-map_chapters',
    '0',
    '-c:v',
    'copy',
    '-c:a',
    'copy',
    '-c:s',
    'copy'
  )
  tracks.forEach((_, index) => args.push('-map', `${index + 1}:0`))
  sourceSubtitles.forEach((subtitle, index) => {
    const outputCodec = subtitle.codec === 'mov_text' ? 'subrip' : subtitle.codec.toLowerCase()
    const language = normalizeSubtitleLanguage(subtitle.language)
    if (subtitle.codec === 'mov_text') args.push(`-c:s:${index}`, 'srt')
    args.push(
      `-metadata:s:s:${index}`,
      `title=${sanitizeMetadata(`${language} - ${outputCodec}`)}`,
      `-metadata:s:s:${index}`,
      `language=${language}`
    )
  })
  tracks.forEach((track, index) => {
    const subtitleIndex = sourceSubtitles.length + index
    const language = normalizeSubtitleLanguage(track.language)
    args.push(
      `-c:s:${subtitleIndex}`,
      'srt',
      `-metadata:s:s:${subtitleIndex}`,
      `title=${language} - subrip`,
      `-metadata:s:s:${subtitleIndex}`,
      `language=${language}`
    )
  })
  args.push('-f', 'matroska', outputPath)
  return args
}

export interface GeneratedSubtitleTrack {
  path: string
  language: string
}

function sanitizeMetadata(value: string): string {
  return Array.from(value, (character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127 ? ' ' : character
  })
    .join('')
    .trim()
}

async function isSameFile(sourcePath: string, outputPath: string): Promise<boolean> {
  const normalizedSource = resolve(sourcePath)
  const normalizedOutput = resolve(outputPath)
  if (
    process.platform === 'win32'
      ? normalizedSource.toLowerCase() === normalizedOutput.toLowerCase()
      : normalizedSource === normalizedOutput
  ) {
    return true
  }

  try {
    const [sourceRealPath, outputRealPath, sourceStat, outputStat] = await Promise.all([
      realpath(sourcePath),
      realpath(outputPath),
      stat(sourcePath),
      stat(outputPath)
    ])
    if (
      process.platform === 'win32'
        ? sourceRealPath.toLowerCase() === outputRealPath.toLowerCase()
        : sourceRealPath === outputRealPath
    ) {
      return true
    }
    return sourceStat.dev === outputStat.dev && sourceStat.ino === outputStat.ino
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function publishOutput(
  stagedPath: string,
  outputPath: string,
  overwriteAllowed: boolean
): Promise<void> {
  let outputExists = false
  try {
    await lstat(outputPath)
    outputExists = true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  if (!outputExists) {
    await link(stagedPath, outputPath)
    await unlink(stagedPath)
    return
  }
  if (!overwriteAllowed) throw new Error('Output file appeared after selection.')

  const backupPath = `${outputPath}.${randomUUID()}.backup`
  await rename(outputPath, backupPath)
  try {
    await rename(stagedPath, outputPath)
  } catch (error) {
    await rename(backupPath, outputPath)
    throw error
  }
  await rm(backupPath, { force: true }).catch(() => undefined)
}

export class VideoJobManager {
  private readonly jobs = new Map<string, JobEntry>()
  private readonly tempRoot: string
  private readonly getConnectionSettings: () => ConnectionSettings
  private readonly extract: Extract
  private readonly extractAudio: ExtractAudio
  private readonly transcribeAudio: TranscribeAudio
  private readonly translate: Translate
  private readonly runProcess: RunProcess
  private readonly retrieveKnowledge: VideoJobDependencies['retrieveKnowledge']
  private readonly withKnowledgeLock: VideoJobDependencies['withKnowledgeLock']

  constructor(
    private readonly emit: (event: VideoJobEvent) => void,
    dependencies: VideoJobDependencies = {}
  ) {
    this.tempRoot = dependencies.tempRoot ?? tmpdir()
    this.getConnectionSettings =
      dependencies.getConnectionSettings ?? (() => emptyConnectionSettings)
    this.extract = dependencies.extract ?? extractSubtitle
    this.extractAudio = dependencies.extractAudio ?? extractAudio
    this.transcribeAudio = dependencies.transcribeAudio ?? transcribeAudio
    this.translate = dependencies.translate ?? translateCues
    this.runProcess = dependencies.runProcess ?? defaultRunProcess
    this.retrieveKnowledge = dependencies.retrieveKnowledge
    this.withKnowledgeLock = dependencies.withKnowledgeLock
  }

  isRunning(): boolean {
    return this.jobs.size > 0
  }

  async start(input: VideoJobInput): Promise<{ jobId: string }> {
    if (await isSameFile(input.videoPath, input.outputPath)) {
      throw new Error('Output cannot replace the source video.')
    }
    if (!input.targetLanguage.trim()) throw new Error('Target language is required.')
    if (!Number.isInteger(input.source.streamIndex) || input.source.streamIndex < 0) {
      throw new Error(`Invalid ${input.source.kind} stream index.`)
    }
    if (input.source.kind === 'audio' && !/^[a-z]{2}$/.test(input.source.sourceLanguage)) {
      throw new Error('Invalid source language.')
    }
    if (
      input.source.kind === 'audio' &&
      (!Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0)
    ) {
      throw new Error('Invalid audio transcription duration.')
    }
    const jobId = randomUUID()
    const entry: JobEntry = { controller: new AbortController(), promise: Promise.resolve() }
    this.jobs.set(jobId, entry)
    entry.promise = this.runJob(jobId, input, entry.controller.signal)
    return { jobId }
  }

  async cancel(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId)
    if (!job) return
    job.controller.abort()
    await job.promise
  }

  async cancelAll(): Promise<void> {
    await Promise.all(
      Array.from(this.jobs.values(), async (job) => {
        job.controller.abort()
        await job.promise
      })
    )
  }

  private async runJob(jobId: string, input: VideoJobInput, signal: AbortSignal): Promise<void> {
    let jobDirectory: string | undefined
    let stagedOutput: string | undefined
    let terminalEvent: VideoJobEvent
    const jobStartedAt = Date.now()
    let stage: string | undefined
    let stageStartedAt = jobStartedAt
    const startStage = (nextStage: string): void => {
      const now = Date.now()
      if (stage) {
        console.info('[video-job] stage completed', {
          jobId,
          stage,
          durationMs: now - stageStartedAt
        })
      }
      stage = nextStage
      stageStartedAt = now
      console.info('[video-job] stage started', { jobId, stage })
    }

    console.info('[video-job] started', {
      jobId,
      sourceKind: input.source.kind,
      streamIndex: input.source.streamIndex,
      targetLanguage: input.targetLanguage
    })
    try {
      startStage('preparing')
      const targetLanguageKey = languageKeyFromTargetName(input.targetLanguage)
      jobDirectory = await mkdtemp(join(this.tempRoot, 'transcript-translator-'))
      const extractedPath = join(jobDirectory, 'source.srt')
      const translatedPath = join(jobDirectory, 'translated.srt')
      const audioPath = join(jobDirectory, 'source.mp3')
      stagedOutput = join(
        dirname(resolve(input.outputPath)),
        `.${basename(input.outputPath)}.${randomUUID()}.tmp.mkv`
      )

      let sourceCues: SubtitleCue[]
      const generatedTracks: GeneratedSubtitleTrack[] = []
      if (input.source.kind === 'subtitle') {
        startStage('extracting-subtitle')
        this.emit({ jobId, phase: 'extracting', percent: 10 })
        signal.throwIfAborted()
        await this.extract(input.videoPath, input.source.streamIndex, extractedPath, signal)
        signal.throwIfAborted()
        startStage('parsing-subtitle')
        sourceCues = parseSrt(await readFile(extractedPath, 'utf8'))
      } else {
        startStage('extracting-audio')
        this.emit({ jobId, phase: 'extracting-audio', percent: 10 })
        signal.throwIfAborted()
        await this.extractAudio(input.videoPath, input.source.streamIndex, audioPath, signal)
        signal.throwIfAborted()
        startStage('transcribing')
        this.emit({ jobId, phase: 'transcribing', percent: 25 })
        let transcript: string
        try {
          transcript = await this.transcribeAudio(
            this.getConnectionSettings(),
            audioPath,
            input.source.sourceLanguage,
            input.durationSeconds,
            signal
          )
        } finally {
          await rm(audioPath, { force: true }).catch(() => undefined)
        }
        signal.throwIfAborted()
        startStage('parsing-transcript')
        sourceCues = parseSrt(transcript)
        if (!sourceCues.length) throw new Error('The transcription contains no cues.')
        await writeFile(extractedPath, serializeSrt(sourceCues), 'utf8')
        generatedTracks.push({
          path: extractedPath,
          language: input.source.sourceLanguage
        })
      }
      if (!sourceCues.length) throw new Error('The selected subtitle track contains no cues.')
      console.info('[video-job] source cues ready', { jobId, cueCount: sourceCues.length })
      startStage('translating')
      this.emit({ jobId, phase: 'translating', percent: 45 })
      const translate = () =>
        this.translate(
          this.getConnectionSettings(),
          sourceCues,
          input.targetLanguage,
          signal,
          this.retrieveKnowledge
        )
      const translatedCues = this.withKnowledgeLock
        ? await this.withKnowledgeLock(translate)
        : await translate()
      signal.throwIfAborted()
      console.info('[video-job] translation completed', {
        jobId,
        cueCount: translatedCues.length
      })
      startStage('writing-subtitles')
      await writeFile(translatedPath, serializeSrt(translatedCues), 'utf8')
      generatedTracks.push({ path: translatedPath, language: targetLanguageKey })

      startStage('muxing')
      this.emit({ jobId, phase: 'muxing', percent: 75 })
      await this.runProcess(
        'ffmpeg',
        buildMuxArgs(input.videoPath, generatedTracks, stagedOutput, input.sourceSubtitles),
        signal
      )
      signal.throwIfAborted()
      startStage('publishing-output')
      if (await isSameFile(input.videoPath, input.outputPath)) {
        throw new Error('Output cannot replace the source video.')
      }
      await publishOutput(stagedOutput, input.outputPath, input.overwriteAllowed ?? false)
      startStage('completed')
      terminalEvent = {
        jobId,
        phase: 'completed',
        percent: 100,
        outputName: basename(input.outputPath)
      }
      console.info('[video-job] completed', {
        jobId,
        outputName: basename(input.outputPath),
        durationMs: Date.now() - jobStartedAt
      })
    } catch (error) {
      const cancelled = signal.aborted
      const failureDetails = {
        jobId,
        stage: stage ?? 'unknown',
        stageDurationMs: Date.now() - stageStartedAt,
        durationMs: Date.now() - jobStartedAt
      }
      if (cancelled) {
        console.info('[video-job] cancelled', failureDetails)
      } else {
        console.error('[video-job] processing failed', { ...failureDetails, error })
      }
      terminalEvent = {
        jobId,
        phase: cancelled ? 'cancelled' : 'failed',
        message: cancelled
          ? 'Processing cancelled.'
          : 'Video processing failed. Check the subtitle, 9router connection, and output destination.'
      }
    } finally {
      // The staging file is in the output directory so publishing stays on one filesystem.
      // `jobDirectory` only holds temporary subtitle data.
      const cleanupStartedAt = Date.now()
      console.info('[video-job] cleanup started', { jobId })
      await Promise.all([
        stagedOutput ? rm(stagedOutput, { force: true }).catch(() => undefined) : undefined,
        jobDirectory
          ? rm(jobDirectory, { recursive: true, force: true }).catch(() => undefined)
          : undefined
      ])
      console.info('[video-job] cleanup completed', {
        jobId,
        durationMs: Date.now() - cleanupStartedAt
      })
      this.jobs.delete(jobId)
      this.emit(terminalEvent!)
    }
  }
}
