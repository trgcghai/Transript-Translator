import { readdir } from 'fs/promises'
import { extname, join } from 'path'
import { randomUUID } from 'crypto'
import type { BatchInspection, VideoInspection } from '../../shared/video-types'
import type { BatchJobEvent, BatchReadiness, VideoJobEvent } from '../../shared/video-types'
import type { VideoJobInput } from './video-job-manager'

export interface BatchQueueItem {
  entryId: string
  displayName: string
  video?: VideoJobInput
}

interface ActiveBatch {
  items: BatchQueueItem[]
  readiness: BatchReadiness
  stopRequested: boolean
  activeJobId?: string
  activeEntryId?: string
  activeTerminal?: (event: VideoJobEvent) => void
  promise: Promise<void>
  resolve: () => void
  completedCount: number
  failedCount: number
  skippedCount: number
  notStartedCount: number
  cancelledCount: number
  processedCount: number
}

export class BatchVideoManager {
  private readonly batches = new Map<string, ActiveBatch>()
  private readonly jobs = new Map<string, { batchId: string; entryId: string }>()

  constructor(
    private readonly startVideo: (input: VideoJobInput) => Promise<{ jobId: string }>,
    private readonly cancelVideo: (jobId: string) => Promise<void>,
    private readonly emit: (event: BatchJobEvent) => void
  ) {}

  async start(batchId: string, items: BatchQueueItem[], readiness: BatchReadiness): Promise<void> {
    if (this.batches.has(batchId)) throw new Error('This video batch is already running.')
    let resolve!: () => void
    const promise = new Promise<void>((done) => {
      resolve = done
    })
    const batch: ActiveBatch = {
      items,
      readiness,
      stopRequested: false,
      promise,
      resolve,
      completedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      notStartedCount: 0,
      cancelledCount: 0,
      processedCount: 0
    }
    this.batches.set(batchId, batch)
    void this.run(batchId, batch)
  }

  async stop(batchId: string): Promise<void> {
    const batch = this.batches.get(batchId)
    if (!batch) return
    batch.stopRequested = true
    if (batch.activeJobId) await this.cancelVideo(batch.activeJobId)
    await batch.promise
  }

  async stopAll(): Promise<void> {
    await Promise.all(Array.from(this.batches.keys(), (batchId) => this.stop(batchId)))
  }

  whenIdle(batchId: string): Promise<void> {
    return this.batches.get(batchId)?.promise ?? Promise.resolve()
  }

  handleVideoJobEvent(event: VideoJobEvent): void {
    const job = this.jobs.get(event.jobId)
    if (!job) return
    const batch = this.batches.get(job.batchId)
    if (!batch) return
    if (event.phase === 'completed' || event.phase === 'failed' || event.phase === 'cancelled') {
      batch.activeTerminal?.(event)
      batch.activeTerminal = undefined
    } else {
      this.emitEvent(job.batchId, batch, job.entryId, event.phase, event.percent, event.message)
    }
  }

  private async run(batchId: string, batch: ActiveBatch): Promise<void> {
    const readinessById = new Map(batch.readiness.entries.map((entry) => [entry.entryId, entry]))
    try {
      for (let index = 0; index < batch.items.length; index += 1) {
        const item = batch.items[index]
        if (batch.stopRequested) {
          batch.notStartedCount += batch.items.length - index
          break
        }
        const readiness = readinessById.get(item.entryId)
        if (!readiness?.eligible) {
          batch.skippedCount += 1
          batch.processedCount += 1
          this.emitEvent(
            batchId,
            batch,
            item.entryId,
            'skipped',
            undefined,
            readiness?.reason ?? 'Not eligible.'
          )
          continue
        }

        this.emitEvent(batchId, batch, item.entryId, 'queued')
        batch.activeEntryId = item.entryId
        if (!item.video) {
          batch.failedCount += 1
          batch.processedCount += 1
          this.emitEvent(
            batchId,
            batch,
            item.entryId,
            'failed',
            undefined,
            'Video setup is unavailable.',
            'failed'
          )
          continue
        }
        let settle!: (event: VideoJobEvent) => void
        const terminal = new Promise<VideoJobEvent>((resolve) => {
          settle = resolve
        })
        batch.activeTerminal = settle
        let started: { jobId: string }
        try {
          started = await this.startVideo(item.video)
        } catch (error) {
          batch.activeTerminal = undefined
          batch.activeEntryId = undefined
          batch.failedCount += 1
          batch.processedCount += 1
          this.emitEvent(
            batchId,
            batch,
            item.entryId,
            'failed',
            undefined,
            error instanceof Error ? error.message : 'Could not start video processing.',
            'failed'
          )
          continue
        }
        batch.activeJobId = started.jobId
        this.jobs.set(started.jobId, { batchId, entryId: item.entryId })
        if (batch.stopRequested) await this.cancelVideo(started.jobId)
        const result = await terminal
        this.jobs.delete(started.jobId)
        batch.activeJobId = undefined
        batch.activeEntryId = undefined
        batch.processedCount += 1
        if (result.phase === 'completed') batch.completedCount += 1
        else if (result.phase === 'failed') batch.failedCount += 1
        else batch.cancelledCount += 1
        if (batch.stopRequested) batch.notStartedCount += batch.items.length - index - 1
        const outcome =
          result.phase === 'completed' || result.phase === 'failed' || result.phase === 'cancelled'
            ? result.phase
            : undefined
        this.emitEvent(
          batchId,
          batch,
          item.entryId,
          result.phase,
          result.percent,
          result.message,
          outcome,
          result.outputName
        )
        if (batch.stopRequested) {
          break
        }
      }
    } finally {
      this.batches.delete(batchId)
      batch.resolve()
    }
  }

  private emitEvent(
    batchId: string,
    batch: ActiveBatch,
    entryId: string,
    phase: BatchJobEvent['phase'],
    percent?: number,
    message?: string,
    outcome?: BatchJobEvent['outcome'],
    outputName?: string
  ): void {
    this.emit({
      batchId,
      entryId,
      phase,
      ...(percent === undefined ? {} : { percent }),
      ...(message ? { message } : {}),
      ...(outcome ? { outcome } : {}),
      ...(outputName ? { outputName } : {}),
      completedCount: batch.completedCount,
      failedCount: batch.failedCount,
      skippedCount: batch.skippedCount,
      notStartedCount: batch.notStartedCount,
      cancelledCount: batch.cancelledCount,
      remainingCount: Math.max(0, batch.items.length - batch.processedCount)
    })
  }
}

export const supportedVideoExtensions = new Set([
  '.mp4',
  '.mkv',
  '.mov',
  '.avi',
  '.webm',
  '.m4v',
  '.mpeg',
  '.mpg',
  '.ts'
])

export type VideoProbe = (filePath: string) => Promise<VideoInspection>

export async function inspectVideoFolder(
  folderPath: string,
  probe: VideoProbe,
  createId: () => string = randomUUID
): Promise<BatchInspection> {
  const files = await readdir(folderPath, { withFileTypes: true })
  const candidates = files
    .filter(
      (entry) => entry.isFile() && supportedVideoExtensions.has(extname(entry.name).toLowerCase())
    )
    .map((entry) => entry.name)
    .sort((left, right) => {
      const leftFolded = left.toLowerCase()
      const rightFolded = right.toLowerCase()
      return leftFolded < rightFolded
        ? -1
        : leftFolded > rightFolded
          ? 1
          : left < right
            ? -1
            : left > right
              ? 1
              : 0
    })

  const entries = await Promise.all(
    candidates.map(async (displayName) => {
      try {
        return {
          entryId: createId(),
          displayName,
          inspection: await probe(join(folderPath, displayName))
        }
      } catch {
        return {
          entryId: createId(),
          displayName,
          issue: 'Could not inspect this video. Check that it is readable and supported by FFprobe.'
        }
      }
    })
  )

  return {
    batchId: createId(),
    entries,
    ...(entries.length === 0
      ? { message: 'No supported video files were found in this folder.' }
      : {})
  }
}
