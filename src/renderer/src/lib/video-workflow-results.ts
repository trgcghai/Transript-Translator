import type { BatchJobEvent } from '../../../shared/video-types'

export interface BatchVideoResultSummary {
  batchId: string
  completedCount: number
  failedCount: number
  skippedCount: number
  notStartedCount: number
  cancelledCount: number
  hasSuccessfulOutputs: boolean
  failures: Array<{ entryId: string; displayName: string; message: string }>
}

export function summarizeBatchResult(
  events: BatchJobEvent[],
  displayNames: ReadonlyMap<string, string>
): BatchVideoResultSummary | null {
  const last = events.at(-1)
  if (!last) return null

  const terminalByEntry = new Map<string, BatchJobEvent>()
  for (const event of events) {
    if (event.outcome) terminalByEntry.set(event.entryId, event)
  }

  const failures = Array.from(terminalByEntry.values())
    .filter((event) => event.outcome === 'failed')
    .map((event) => ({
      entryId: event.entryId,
      displayName: displayNames.get(event.entryId) ?? event.entryId,
      message: event.message ?? 'Processing failed.'
    }))

  return {
    batchId: last.batchId,
    completedCount: last.completedCount,
    failedCount: last.failedCount,
    skippedCount: last.skippedCount,
    notStartedCount: last.notStartedCount,
    cancelledCount: last.cancelledCount,
    hasSuccessfulOutputs: last.completedCount > 0,
    failures
  }
}
