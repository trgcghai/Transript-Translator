import { describe, expect, it } from 'vitest'
import type { BatchJobEvent } from '../../../../shared/video-types'
import { summarizeBatchResult } from '../video-workflow-results'

function event(
  entryId: string,
  phase: BatchJobEvent['phase'],
  values: Partial<BatchJobEvent> = {}
): BatchJobEvent {
  return {
    batchId: 'batch',
    entryId,
    phase,
    completedCount: 0,
    failedCount: 0,
    skippedCount: 0,
    notStartedCount: 0,
    cancelledCount: 0,
    remainingCount: 1,
    ...values
  }
}

describe('summarizeBatchResult', () => {
  it('summarizes mixed terminal outcomes and preserves the failure message', () => {
    const result = summarizeBatchResult(
      [
        event('a', 'translating'),
        event('a', 'completed', { outcome: 'completed', outputName: 'a.vietnamese.mkv' }),
        event('b', 'failed', { outcome: 'failed', message: 'Translation provider failed.' }),
        event('c', 'skipped', { message: 'No eligible source.' }),
        event('d', 'cancelled', {
          outcome: 'cancelled',
          completedCount: 1,
          failedCount: 1,
          skippedCount: 1,
          cancelledCount: 1,
          notStartedCount: 2,
          remainingCount: 0
        })
      ],
      new Map([
        ['a', 'a.mkv'],
        ['b', 'b.mkv'],
        ['c', 'c.mkv'],
        ['d', 'd.mkv']
      ])
    )

    expect(result).toMatchObject({
      completedCount: 1,
      failedCount: 1,
      skippedCount: 1,
      cancelledCount: 1,
      notStartedCount: 2,
      hasSuccessfulOutputs: true,
      failures: [
        {
          entryId: 'b',
          displayName: 'b.mkv',
          message: 'Translation provider failed.'
        }
      ]
    })
  })

  it('returns null when no batch events were received', () => {
    expect(summarizeBatchResult([], new Map())).toBeNull()
  })
})
