import { describe, expect, it } from 'vitest'
import type { BatchJobEvent } from '../../../shared/video-types'
import { BatchVideoManager } from '../batch-video-manager'
import type { VideoJobInput } from '../video-job-manager'

function queueHarness(startVideo: (input: VideoJobInput, jobId: string) => void) {
  const events: BatchJobEvent[] = []
  let sequence = 0
  const manager = new BatchVideoManager(
    async (input) => {
      const jobId = `job-${++sequence}`
      startVideo(input, jobId)
      return { jobId }
    },
    async (jobId) => manager.handleVideoJobEvent({ jobId, phase: 'cancelled' }),
    (event) => events.push(event)
  )
  const items = ['a', 'b'].map((entryId) => ({
    entryId,
    displayName: `${entryId}.mp4`,
    video: {
      videoPath: `/${entryId}.mp4`,
      durationSeconds: 2,
      source: { kind: 'subtitle' as const, streamIndex: 0 },
      sourceSubtitles: [{ index: 3, codec: 'ass', kind: 'text' }],
      targetLanguage: 'vi',
      outputPath: `/${entryId}.vi.mkv`
    }
  }))
  const readiness = {
    batchId: 'batch',
    entries: items.map((item) => ({
      entryId: item.entryId,
      displayName: item.displayName,
      eligible: true,
      outputName: `${item.entryId}.vi.mkv`
    }))
  }
  return { manager, events, items, readiness }
}

describe('BatchVideoManager', () => {
  it('doesNotStartJobsBeforeContinue', () => {
    const starts: string[] = []
    const harness = queueHarness((_input, jobId) => starts.push(jobId))
    expect(starts).toEqual([])
    expect(harness.events).toEqual([])
  })

  it('processesEligibleVideosSequentiallyInFolderOrder', async () => {
    const starts: string[] = []
    const durations: number[] = []
    const harnessRef: { current?: ReturnType<typeof queueHarness> } = {}
    const harness = queueHarness((input, jobId) => {
      starts.push(jobId)
      durations.push(input.durationSeconds)
      setTimeout(
        () => harnessRef.current?.manager.handleVideoJobEvent({ jobId, phase: 'completed' }),
        0
      )
    })
    harnessRef.current = harness
    await harness.manager.start('batch', harness.items, harness.readiness)
    await harness.manager.whenIdle('batch')
    expect(starts).toEqual(['job-1', 'job-2'])
    expect(durations).toEqual([2, 2])
    expect(harness.events.at(-1)).toMatchObject({ completedCount: 2, remainingCount: 0 })
  })

  it('continuesQueueAfterVideoFailure', async () => {
    const harnessRef: { current?: ReturnType<typeof queueHarness> } = {}
    const harness = queueHarness((_input, jobId) => {
      setTimeout(
        () =>
          harnessRef.current?.manager.handleVideoJobEvent({
            jobId,
            phase: jobId === 'job-1' ? 'failed' : 'completed'
          }),
        0
      )
    })
    harnessRef.current = harness
    await harness.manager.start('batch', harness.items, harness.readiness)
    await harness.manager.whenIdle('batch')
    expect(harness.events.at(-1)).toMatchObject({ completedCount: 1, failedCount: 1 })
  })

  it('stopsAfterCancellingActiveVideo', async () => {
    let activeJob = ''
    const harness = queueHarness((_input, jobId) => {
      activeJob = jobId
    })
    await harness.manager.start('batch', harness.items, harness.readiness)
    await harness.manager.stop('batch')
    await harness.manager.whenIdle('batch')
    expect(activeJob).toBe('job-1')
    expect(harness.events.at(-1)).toMatchObject({ cancelledCount: 1, notStartedCount: 1 })
  })

  it('releasesKnowledgeLockBetweenVideos', async () => {
    const order: string[] = []
    const harnessRef: { current?: ReturnType<typeof queueHarness> } = {}
    const harness = queueHarness((_input, jobId) => {
      order.push(`lock-${jobId}`)
      setTimeout(() => {
        order.push(`unlock-${jobId}`)
        harnessRef.current?.manager.handleVideoJobEvent({ jobId, phase: 'completed' })
      }, 0)
    })
    harnessRef.current = harness
    await harness.manager.start('batch', harness.items, harness.readiness)
    await harness.manager.whenIdle('batch')
    expect(order).toEqual(['lock-job-1', 'unlock-job-1', 'lock-job-2', 'unlock-job-2'])
  })
})
