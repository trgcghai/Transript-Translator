import { useEffect, useState } from 'react'
import { sourceLanguageOptions } from '../../../shared/video-types'
import type {
  BatchJobEvent,
  BatchInspection,
  BatchOutputPlan,
  BatchReadiness,
  BatchVideoSelection,
  VideoSourceSelection
} from '../../../shared/video-types'
import { getErrorMessage } from '@renderer/lib/errors'

export function useBatchVideoWorkflow(onWorkflowError: (message: string) => void) {
  const [batch, setBatch] = useState<BatchInspection | null>(null)
  const [batchOutput, setBatchOutput] = useState<BatchOutputPlan | null>(null)
  const [batchSelections, setBatchSelections] = useState<BatchVideoSelection[]>([])
  const [batchReadiness, setBatchReadiness] = useState<BatchReadiness | null>(null)
  const [overwriteApproved, setOverwriteApproved] = useState<string[]>([])
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchQueueActive, setBatchQueueActive] = useState(false)
  const [batchQueueEvents, setBatchQueueEvents] = useState<BatchJobEvent[]>([])

  useEffect(
    () =>
      window.api.onBatchJobEvent((event) => {
        setBatchQueueEvents((current) => [...current, event])
        if (event.remainingCount === 0 || event.notStartedCount > 0) setBatchQueueActive(false)
      }),
    []
  )

  async function chooseVideoFolder(): Promise<void> {
    onWorkflowError('')
    try {
      const selected = await window.api.chooseVideoFolder()
      if (!selected) return
      if (!selected.defaultOutput) throw new Error('Default batch output was not registered.')
      setBatch(selected)
      setBatchOutput(selected.defaultOutput)
      setBatchReadiness(null)
      setBatchQueueActive(false)
      setBatchQueueEvents([])
      setOverwriteApproved([])
      setBatchSelections(
        selected.entries.flatMap((entry) => {
          if (!entry.inspection) return []
          const subtitle = entry.inspection.subtitles.find((stream) => stream.kind === 'text')
          const audio =
            entry.inspection.audio.find((stream) => stream.isDefault) ?? entry.inspection.audio[0]
          const source: VideoSourceSelection | null = subtitle
            ? { kind: 'subtitle', streamIndex: subtitle.index }
            : audio
              ? { kind: 'audio', streamIndex: audio.index, sourceLanguage: 'en' }
              : null
          if (!source) return []
          return [
            {
              entryId: entry.entryId,
              source,
              sourceSubtitleCodecs: entry.inspection.subtitles.map((stream) => stream.codec),
              targetLanguage: ''
            }
          ]
        })
      )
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
          overwriteApprovedEntryIds: overwriteApproved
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
    setBatchQueueEvents([])
    setBatchReadiness(null)
    setOverwriteApproved([])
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

  function stopSetup(): void {
    setBatch(null)
    setBatchOutput(null)
    setBatchReadiness(null)
  }

  return {
    batch,
    batchOutput,
    batchSelections,
    batchReadiness,
    overwriteApproved,
    batchBusy,
    batchQueueActive,
    batchQueueEvents,
    sourceLanguageOptions,
    chooseVideoFolder,
    chooseBatchOutput,
    reviewBatch,
    startVideoBatch,
    stopVideoBatch,
    updateBatchSelection,
    toggleOverwriteApproval,
    stopSetup
  }
}

export type BatchVideoWorkflowModel = ReturnType<typeof useBatchVideoWorkflow>
