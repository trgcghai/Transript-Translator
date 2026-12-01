import { useCallback, useEffect, useRef, useState } from 'react'
import type { KnowledgeJobEvent, KnowledgeSource } from '../../../shared/knowledge-types'
import { readKnowledgeFileSelection } from '../../../shared/knowledge-upload-limits'
import { getErrorMessage } from '@renderer/lib/errors'

export function useKnowledgeLibrary() {
  const [knowledgeSources, setKnowledgeSources] = useState<KnowledgeSource[]>([])
  const [knowledgeEvents, setKnowledgeEvents] = useState<KnowledgeJobEvent[]>([])
  const [knowledgeJobId, setKnowledgeJobId] = useState<string | null>(null)
  const [knowledgeLoading, setKnowledgeLoading] = useState(false)
  const [knowledgeBusy, setKnowledgeBusy] = useState(false)
  const [knowledgeConsent, setKnowledgeConsent] = useState(false)
  const [knowledgeError, setKnowledgeError] = useState('')
  const [dropActive, setDropActive] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const activeKnowledgeJobId = useRef<string | null>(null)
  const expectedKnowledgeFiles = useRef(0)
  const eventsByKnowledgeJob = useRef(new Map<string, KnowledgeJobEvent[]>())

  const refreshKnowledgeSources = useCallback(async (): Promise<void> => {
    setKnowledgeLoading(true)
    try {
      setKnowledgeSources(await window.api.listKnowledgeSources())
      setKnowledgeError('')
    } catch (error) {
      setKnowledgeError(getErrorMessage(error, 'Could not load the reference library.'))
    } finally {
      setKnowledgeLoading(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(refreshKnowledgeSources)
    return window.api.onKnowledgeJobEvent((event) => {
      const events = eventsByKnowledgeJob.current.get(event.jobId) ?? []
      events.push(event)
      eventsByKnowledgeJob.current.set(event.jobId, events)
      if (event.jobId !== activeKnowledgeJobId.current) return
      setKnowledgeEvents([...events])
      if (['completed', 'duplicate', 'failed', 'cancelled'].includes(event.phase)) {
        const terminalCount = events.filter((item) =>
          ['completed', 'duplicate', 'failed', 'cancelled'].includes(item.phase)
        ).length
        if (terminalCount >= expectedKnowledgeFiles.current) {
          setKnowledgeBusy(false)
          activeKnowledgeJobId.current = null
          setKnowledgeJobId(null)
          void refreshKnowledgeSources()
        }
      }
    })
  }, [refreshKnowledgeSources])

  async function ingestKnowledgeFiles(files: FileList | File[]): Promise<void> {
    const selected = Array.from(files)
    if (selected.length === 0) return
    if (!knowledgeConsent) {
      setKnowledgeError('Confirm the reference-library data disclosure before uploading.')
      return
    }
    setKnowledgeBusy(true)
    setKnowledgeError('')
    setKnowledgeEvents([])
    expectedKnowledgeFiles.current = selected.length
    try {
      const uploads = await readKnowledgeFileSelection(selected)
      const started = await window.api.ingestKnowledgeFiles(uploads)
      activeKnowledgeJobId.current = started.jobId
      setKnowledgeJobId(started.jobId)
      const queuedEvents = eventsByKnowledgeJob.current.get(started.jobId) ?? []
      setKnowledgeEvents([...queuedEvents])
      const terminalCount = queuedEvents.filter((event) =>
        ['completed', 'duplicate', 'failed', 'cancelled'].includes(event.phase)
      ).length
      if (terminalCount >= expectedKnowledgeFiles.current) {
        setKnowledgeBusy(false)
        activeKnowledgeJobId.current = null
        setKnowledgeJobId(null)
        void refreshKnowledgeSources()
      }
    } catch (error) {
      setKnowledgeBusy(false)
      setKnowledgeError(getErrorMessage(error, 'Could not upload reference files.'))
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function deleteKnowledgeSource(source: KnowledgeSource): Promise<void> {
    if (!window.confirm(`Delete “${source.displayName}” and its indexed knowledge from Qdrant?`))
      return
    setKnowledgeBusy(true)
    setKnowledgeError('')
    try {
      await window.api.deleteKnowledgeSource(source.sourceId)
      await refreshKnowledgeSources()
    } catch (error) {
      setKnowledgeError(getErrorMessage(error, 'Could not delete this reference source.'))
    } finally {
      setKnowledgeBusy(false)
    }
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>): void {
    event.preventDefault()
    setDropActive(true)
  }

  function handleDragLeave(): void {
    setDropActive(false)
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>): void {
    event.preventDefault()
    setDropActive(false)
    void ingestKnowledgeFiles(event.dataTransfer.files)
  }

  function handleFileInputChange(event: React.ChangeEvent<HTMLInputElement>): void {
    void ingestKnowledgeFiles(event.currentTarget.files ?? [])
  }

  function cancelIndexing(jobId: string): void {
    void window.api.cancelKnowledgeIngestion(jobId)
  }

  return {
    knowledgeSources,
    knowledgeEvents,
    knowledgeJobId,
    knowledgeLoading,
    knowledgeBusy,
    knowledgeConsent,
    knowledgeError,
    dropActive,
    fileInputRef,
    setKnowledgeConsent,
    refreshKnowledgeSources,
    deleteKnowledgeSource,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleFileInputChange,
    cancelIndexing
  }
}

export type KnowledgeLibraryModel = ReturnType<typeof useKnowledgeLibrary>
