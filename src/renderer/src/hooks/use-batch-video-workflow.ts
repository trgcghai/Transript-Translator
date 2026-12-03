import { useEffect, useRef, useState } from 'react'
import { sourceLanguageOptions } from '../../../shared/video-types'
import type {
  BatchJobEvent,
  BatchInspection,
  BatchOutputPlan,
  BatchReadiness,
  BatchVideoSelection
} from '../../../shared/video-types'
import { getErrorMessage } from '@renderer/lib/errors'
import { createDefaultBatchSelection } from '@renderer/lib/video-workflow-defaults'
import { getSingleDroppedFolder } from '@renderer/lib/video-workflow-drop'
import { summarizeBatchResult } from '@renderer/lib/video-workflow-results'
import type { BatchVideoResultSummary } from '@renderer/lib/video-workflow-results'

export function useBatchVideoWorkflow(onWorkflowError: (message: string) => void) {
  const [batch, setBatch] = useState<BatchInspection | null>(null)
  const [batchOutput, setBatchOutput] = useState<BatchOutputPlan | null>(null)
  const [batchSelections, setBatchSelections] = useState<BatchVideoSelection[]>([])
  const [excludedEntryIds, setExcludedEntryIds] = useState<string[]>([])
  const [batchReadiness, setBatchReadiness] = useState<BatchReadiness | null>(null)
  const [overwriteApproved, setOverwriteApproved] = useState<string[]>([])
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchQueueActive, setBatchQueueActive] = useState(false)
  const [batchQueueEvents, setBatchQueueEvents] = useState<BatchJobEvent[]>([])
  const [batchResult, setBatchResult] = useState<BatchVideoResultSummary | null>(null)
  const batchEventsRef = useRef<BatchJobEvent[]>([])
  const batchDisplayNamesRef = useRef(new Map<string, string>())

  useEffect(
    () =>
      window.api.onBatchJobEvent((event) => {
        const events = [...batchEventsRef.current, event]
        batchEventsRef.current = events
        if (event.remainingCount === 0 || event.notStartedCount > 0) {
          setBatchResult(summarizeBatchResult(events, batchDisplayNamesRef.current))
          setBatchQueueActive(false)
          setBatchBusy(false)
          setBatch(null)
          setBatchOutput(null)
          setBatchSelections([])
          setExcludedEntryIds([])
          setBatchReadiness(null)
          setOverwriteApproved([])
          batchEventsRef.current = []
          batchDisplayNamesRef.current.clear()
          setBatchQueueEvents([])
          return
        }
        setBatchQueueEvents(events)
      }),
    []
  )

  function applyBatchInspection(selected: BatchInspection): void {
    if (!selected.defaultOutput) throw new Error('Default batch output was not registered.')
    batchEventsRef.current = []
    batchDisplayNamesRef.current = new Map(
      selected.entries.map((entry) => [entry.entryId, entry.displayName])
    )
    setBatch(selected)
    setBatchOutput(selected.defaultOutput)
    setBatchReadiness(null)
    setBatchResult(null)
    setExcludedEntryIds([])
    setBatchQueueActive(false)
    setBatchQueueEvents([])
    setOverwriteApproved([])
    setBatchSelections(
      selected.entries.flatMap((entry) => {
        const selection = createDefaultBatchSelection(entry)
        return selection ? [selection] : []
      })
    )
  }

  async function chooseVideoFolder(): Promise<void> {
    onWorkflowError('')
    try {
      const selected = await window.api.chooseVideoFolder()
      if (!selected) return
      applyBatchInspection(selected)
    } catch (error) {
      onWorkflowError(getErrorMessage(error, 'Could not inspect this folder.'))
    }
  }

  async function inspectDroppedVideoFolder(files: File[]): Promise<void> {
    onWorkflowError('')
    const file = getSingleDroppedFolder(files)
    if (!file) {
      onWorkflowError('Drop one folder at a time.')
      return
    }
    try {
      applyBatchInspection(await window.api.inspectDroppedVideoFolder(file))
    } catch (error) {
      onWorkflowError(getErrorMessage(error, 'Could not inspect this folder.'))
    }
  }

  async function chooseBatchOutput(): Promise<void> {
    if (!batch) return
    try {
      const selected = await window.api.chooseBatchOutputDirectory(batch.batchId)
      if (!selected) return
      setBatchOutput(selected)
      setBatchReadiness(null)
    } catch (error) {
      onWorkflowError(getErrorMessage(error, 'Could not select an output folder.'))
    }
  }

  async function reviewBatch(): Promise<void> {
    if (!batch || !batchOutput) return
    setBatchBusy(true)
    try {
      setBatchReadiness(
        await window.api.reviewVideoBatch({
          batchId: batch.batchId,
          outputDirectoryId: batchOutput.outputDirectoryId,
          selections: batchSelections,
          overwriteApprovedEntryIds: overwriteApproved,
          excludedEntryIds
        })
      )
    } catch (error) {
      onWorkflowError(getErrorMessage(error, 'Could not review this batch.'))
    } finally {
      setBatchBusy(false)
    }
  }

  async function startVideoBatch(): Promise<void> {
    if (!batch || !batchReadiness?.entries.some((entry) => entry.eligible)) return
    onWorkflowError('')
    batchEventsRef.current = []
    setBatchQueueEvents([])
    setBatchReadiness(null)
    setOverwriteApproved([])
    setBatchResult(null)
    setBatchQueueActive(true)
    try {
      await window.api.startVideoBatch(batch.batchId)
    } catch (error) {
      setBatchQueueActive(false)
      onWorkflowError(getErrorMessage(error, 'Could not start this batch.'))
    }
  }

  async function stopVideoBatch(): Promise<void> {
    if (!batch) return
    try {
      await window.api.stopVideoBatch(batch.batchId)
      setBatchQueueActive(false)
    } catch (error) {
      onWorkflowError(getErrorMessage(error, 'Could not stop this batch.'))
    }
  }

  function openBatchOutputFolder(batchId: string): Promise<void> {
    return window.api.openBatchOutputFolder(batchId)
  }

  function updateBatchSelection(entryId: string, update: Partial<BatchVideoSelection>): void {
    setBatchSelections((current) =>
      current.map((selection) =>
        selection.entryId === entryId ? { ...selection, ...update } : selection
      )
    )
    setBatchReadiness(null)
  }

  function toggleOverwriteApproval(entryId: string, approved: boolean): void {
    setOverwriteApproved((current) =>
      approved ? [...current, entryId] : current.filter((id) => id !== entryId)
    )
    setBatchReadiness(null)
  }

  function removeBatchEntry(entryId: string): void {
    const remainingEntries =
      batch?.entries.filter(
        (entry) => entry.entryId !== entryId && !excludedEntryIds.includes(entry.entryId)
      ) ?? []
    if (remainingEntries.length === 0) {
      stopSetup()
      return
    }
    setExcludedEntryIds((current) => (current.includes(entryId) ? current : [...current, entryId]))
    setBatchSelections((current) => current.filter((selection) => selection.entryId !== entryId))
    setOverwriteApproved((current) => current.filter((id) => id !== entryId))
    setBatchReadiness(null)
  }

  function stopSetup(): void {
    batchEventsRef.current = []
    batchDisplayNamesRef.current.clear()
    setBatch(null)
    setBatchOutput(null)
    setBatchReadiness(null)
    setBatchSelections([])
    setExcludedEntryIds([])
    setOverwriteApproved([])
    setBatchQueueEvents([])
    setBatchResult(null)
  }

  function clearBatchResult(): void {
    setBatchResult(null)
  }

  return {
    batch,
    batchOutput,
    batchSelections,
    excludedEntryIds,
    batchReadiness,
    overwriteApproved,
    batchBusy,
    batchQueueActive,
    batchQueueEvents,
    batchResult,
    sourceLanguageOptions,
    chooseVideoFolder,
    inspectDroppedVideoFolder,
    chooseBatchOutput,
    reviewBatch,
    startVideoBatch,
    stopVideoBatch,
    openBatchOutputFolder,
    updateBatchSelection,
    toggleOverwriteApproval,
    removeBatchEntry,
    stopSetup,
    clearBatchResult
  }
}

export type BatchVideoWorkflowModel = ReturnType<typeof useBatchVideoWorkflow>
