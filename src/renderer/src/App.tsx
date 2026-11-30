import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ConnectionService, ConnectionStatus } from '../../shared/connection-types'
import { sourceLanguageOptions } from '../../shared/video-types'
import type { KnowledgeJobEvent, KnowledgeSource } from '../../shared/knowledge-types'
import { readKnowledgeFileSelection } from '../../shared/knowledge-upload-limits'
import type {
  VideoJobEvent,
  VideoSessionSummary,
  VideoSourceSelection
} from '../../shared/video-types'
import type {
  BatchJobEvent,
  BatchInspection,
  BatchReadiness,
  BatchVideoSelection
} from '../../shared/video-types'
import {
  BookOpen,
  Database,
  FolderOpen,
  Languages,
  Network,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload
} from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@renderer/components/ui/card'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Checkbox } from '@renderer/components/ui/checkbox'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@renderer/components/ui/empty'
import { Field, FieldContent, FieldGroup, FieldLabel } from '@renderer/components/ui/field'
import { Input } from '@renderer/components/ui/input'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle
} from '@renderer/components/ui/item'
import { Progress } from '@renderer/components/ui/progress'
import { Spinner } from '@renderer/components/ui/spinner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'

const serviceNames: Record<ConnectionService, string> = {
  postgres: 'PostgreSQL',
  qdrant: 'Qdrant',
  ninerouter: '9router'
}

const serviceIcons: Record<ConnectionService, typeof Database> = {
  postgres: Database,
  qdrant: Network,
  ninerouter: PlugZap
}

const connectionStateLabels = {
  'not-checked': 'Not checked',
  connected: 'Connected',
  'not-configured': 'Not configured',
  error: 'Connection failed'
} as const

const initialStatuses: ConnectionStatus[] = (Object.keys(serviceNames) as ConnectionService[]).map(
  (service) => ({ service, state: 'not-checked', message: 'Not checked yet.' })
)

interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

function SelectField({
  id,
  name,
  label,
  value,
  options,
  onValueChange
}: {
  id: string
  name: string
  label: string
  value: string
  options: SelectOption[]
  onValueChange: (value: string) => void
}): React.JSX.Element {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger id={id} name={name} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function TextField({
  id,
  name,
  label,
  value,
  placeholder,
  onChange
}: {
  id: string
  name: string
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}): React.JSX.Element {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        name={name}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}

function ConsentField({
  id,
  name,
  checked,
  disabled,
  onCheckedChange,
  children
}: {
  id: string
  name: string
  checked: boolean
  disabled?: boolean
  onCheckedChange: (checked: boolean) => void
  children: ReactNode
}): React.JSX.Element {
  return (
    <Field orientation="horizontal">
      <Checkbox
        id={id}
        name={name}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <FieldContent>
        <FieldLabel htmlFor={id}>{children}</FieldLabel>
      </FieldContent>
    </Field>
  )
}

function App(): React.JSX.Element {
  const [statuses, setStatuses] = useState(initialStatuses)
  const [checking, setChecking] = useState(false)
  const [video, setVideo] = useState<VideoSessionSummary | null>(null)
  const [batch, setBatch] = useState<BatchInspection | null>(null)
  const [batchOutput, setBatchOutput] = useState<{
    outputDirectoryId: string
    outputDirectoryName: string
  } | null>(null)
  const [batchSelections, setBatchSelections] = useState<BatchVideoSelection[]>([])
  const [batchReadiness, setBatchReadiness] = useState<BatchReadiness | null>(null)
  const [overwriteApproved, setOverwriteApproved] = useState<string[]>([])
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchQueueActive, setBatchQueueActive] = useState(false)
  const [batchQueueEvents, setBatchQueueEvents] = useState<BatchJobEvent[]>([])
  const [selectedStream, setSelectedStream] = useState<number | null>(null)
  const [selectedAudioStream, setSelectedAudioStream] = useState<number | null>(null)
  const [sourceLanguage, setSourceLanguage] = useState('en')
  const [targetLanguage, setTargetLanguage] = useState('')
  const [output, setOutput] = useState<{ outputId: string; outputName: string } | null>(null)
  const [job, setJob] = useState<VideoJobEvent | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [subtitleConsent, setSubtitleConsent] = useState(false)
  const [audioConsent, setAudioConsent] = useState(false)
  const [workflowError, setWorkflowError] = useState('')
  const [busy, setBusy] = useState(false)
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
  const jobIdRef = useRef<string | null>(null)
  const lastEvents = useRef(new Map<string, VideoJobEvent>())

  const refreshKnowledgeSources = useCallback(async (): Promise<void> => {
    setKnowledgeLoading(true)
    try {
      setKnowledgeSources(await window.api.listKnowledgeSources())
      setKnowledgeError('')
    } catch (error) {
      setKnowledgeError(
        error instanceof Error ? error.message : 'Could not load the reference library.'
      )
    } finally {
      setKnowledgeLoading(false)
    }
  }, [])

  useEffect(
    () =>
      window.api.onVideoJobEvent((event) => {
        lastEvents.current.set(event.jobId, event)
        if (event.jobId !== jobIdRef.current) return
        setJob(event)
        if (['completed', 'failed', 'cancelled'].includes(event.phase)) {
          setBusy(false)
          if (event.phase === 'failed' || event.phase === 'cancelled') {
            setWorkflowError(event.message ?? 'Processing failed.')
          }
        }
      }),
    []
  )

  useEffect(
    () =>
      window.api.onBatchJobEvent((event) => {
        setBatchQueueEvents((current) => [...current, event])
        if (event.remainingCount === 0 || event.notStartedCount > 0) setBatchQueueActive(false)
      }),
    []
  )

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
      setKnowledgeError(
        error instanceof Error ? error.message : 'Could not upload reference files.'
      )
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
      setKnowledgeError(
        error instanceof Error ? error.message : 'Could not delete this reference source.'
      )
    } finally {
      setKnowledgeBusy(false)
    }
  }

  async function checkConnections(): Promise<void> {
    setChecking(true)
    try {
      setStatuses(await window.api.checkConnections())
    } catch {
      setStatuses(
        initialStatuses.map((status) => ({
          ...status,
          state: 'error',
          message: 'Connection check failed.'
        }))
      )
    } finally {
      setChecking(false)
    }
  }

  async function selectVideo(): Promise<void> {
    setWorkflowError('')
    try {
      const selection = await window.api.selectVideo()
      if (!selection) return
      setVideo(selection)
      setSelectedStream(selection.subtitles.find((stream) => stream.kind === 'text')?.index ?? null)
      setSelectedAudioStream(
        selection.audio.find((stream) => stream.isDefault)?.index ??
          selection.audio[0]?.index ??
          null
      )
      setOutput(null)
      setJob(null)
      setJobId(null)
      jobIdRef.current = null
      setSubtitleConsent(false)
      setAudioConsent(false)
    } catch (error) {
      setWorkflowError(error instanceof Error ? error.message : 'Could not select this video.')
    }
  }

  async function chooseVideoFolder(): Promise<void> {
    setWorkflowError('')
    try {
      const selected = await window.api.chooseVideoFolder()
      if (!selected) return
      setBatch(selected)
      setBatchOutput(null)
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
              targetLanguage: '',
              subtitleConsent: false,
              audioConsent: false
            }
          ]
        })
      )
    } catch (error) {
      setWorkflowError(error instanceof Error ? error.message : 'Could not inspect this folder.')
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
      setWorkflowError(
        error instanceof Error ? error.message : 'Could not select an output folder.'
      )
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
      setWorkflowError(error instanceof Error ? error.message : 'Could not review this batch.')
    } finally {
      setBatchBusy(false)
    }
  }

  async function startVideoBatch(): Promise<void> {
    if (!batch || !batchReadiness?.entries.some((entry) => entry.eligible)) return
    setWorkflowError('')
    setBatchQueueEvents([])
    setBatchReadiness(null)
    setOverwriteApproved([])
    setBatchQueueActive(true)
    try {
      await window.api.startVideoBatch(batch.batchId)
    } catch (error) {
      setBatchQueueActive(false)
      setWorkflowError(error instanceof Error ? error.message : 'Could not start this batch.')
    }
  }

  async function stopVideoBatch(): Promise<void> {
    if (!batch) return
    try {
      await window.api.stopVideoBatch(batch.batchId)
      setBatchQueueActive(false)
    } catch (error) {
      setWorkflowError(error instanceof Error ? error.message : 'Could not stop this batch.')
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

  async function chooseOutput(): Promise<void> {
    if (!video || !targetLanguage.trim()) return
    setWorkflowError('')
    try {
      setOutput(await window.api.chooseOutput(video.sessionId, targetLanguage))
    } catch (error) {
      setWorkflowError(error instanceof Error ? error.message : 'Could not select an output file.')
    }
  }

  async function startTranslation(): Promise<void> {
    if (!video || !output) return
    const sourceMode = video.subtitles.some((stream) => stream.kind === 'text')
      ? 'subtitle'
      : 'audio'
    if (sourceMode === 'subtitle' && (selectedStream === null || !subtitleConsent)) return
    if (sourceMode === 'audio' && (selectedAudioStream === null || !audioConsent)) return
    const source: VideoSourceSelection =
      sourceMode === 'subtitle'
        ? { kind: 'subtitle', streamIndex: selectedStream! }
        : { kind: 'audio', streamIndex: selectedAudioStream!, sourceLanguage }
    setWorkflowError('')
    setBusy(true)
    try {
      const started = await window.api.startTranslation({
        sessionId: video.sessionId,
        source,
        targetLanguage,
        outputId: output.outputId,
        audioConsent: sourceMode === 'audio' && audioConsent
      })
      jobIdRef.current = started.jobId
      setJobId(started.jobId)
      setJob(
        lastEvents.current.get(started.jobId) ?? {
          jobId: started.jobId,
          phase: sourceMode === 'audio' ? 'extracting-audio' : 'extracting',
          percent: 0
        }
      )
    } catch (error) {
      setBusy(false)
      setWorkflowError(error instanceof Error ? error.message : 'Could not start translation.')
    }
  }

  const translateActive = busy || batchQueueActive

  return (
    <Tabs defaultValue="translate" className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <Languages aria-hidden="true" />
          <span>Transcript Translator</span>
        </div>
        <TabsList variant="line" className="top-tabs">
          <TabsTrigger value="translate">
            Translate
            {translateActive && <Badge variant="secondary">Active</Badge>}
          </TabsTrigger>
          <TabsTrigger value="knowledge">Knowledge</TabsTrigger>
          <TabsTrigger value="connections">Connections</TabsTrigger>
        </TabsList>
      </header>
      <TabsContent value="connections" className="app-content">
        <div className="tab-page">
          <div className="tab-heading connections-heading">
            <div>
              <h1>Service connections</h1>
              <p>Connection settings are loaded from your .env file.</p>
            </div>
            <Button type="button" onClick={() => void checkConnections()} disabled={checking}>
              {checking && <RefreshCw data-icon="inline-start" className="animate-spin" />}
              {checking ? 'Checking…' : 'Check all connections'}
            </Button>
          </div>
          <div className="connection-grid">
            {statuses.map(({ service, state, message }) => {
              const ServiceIcon = serviceIcons[service]
              const badgeVariant =
                state === 'error' ? 'destructive' : state === 'connected' ? 'secondary' : 'outline'
              return (
                <Card className="connection-card" key={service}>
                  <CardHeader className="connection-card-header">
                    <ServiceIcon aria-hidden="true" />
                    <CardTitle>{serviceNames[service]}</CardTitle>
                    <Badge variant={badgeVariant}>{connectionStateLabels[state]}</Badge>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="connection-description">{message}</CardDescription>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </div>
      </TabsContent>
      <TabsContent value="translate" className="app-content">
        <div className="tab-page">
          <div className="tab-heading">
            <h1>Translate videos</h1>
            <p>Choose a video workflow and prepare its output.</p>
          </div>
          <Tabs defaultValue="batch" className="mode-tabs">
            <TabsList className="mode-tabs-list">
              <TabsTrigger value="batch">Folder batch</TabsTrigger>
              <TabsTrigger value="single">Single video</TabsTrigger>
            </TabsList>
            <TabsContent value="batch" className="mode-content">
              <section className="workflow-section batch-section" aria-labelledby="batch-heading">
                <div className="workflow-title">
                  <div>
                    <h2 id="batch-heading">Process a folder</h2>
                    <p>
                      Review videos in one folder, configure each source, then process them in
                      order.
                    </p>
                  </div>
                  {batch && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void chooseVideoFolder()}
                      disabled={batchBusy}
                    >
                      Choose another folder
                    </Button>
                  )}
                </div>
                {!batch && (
                  <Empty className="workflow-empty">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <FolderOpen aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>No folder selected</EmptyTitle>
                      <EmptyDescription>
                        Select a folder to review its videos and set up a sequential batch.
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button
                        type="button"
                        onClick={() => void chooseVideoFolder()}
                        disabled={batchBusy}
                      >
                        Choose video folder
                      </Button>
                    </EmptyContent>
                  </Empty>
                )}
                {batch && (
                  <div className="batch-setup">
                    <p className="selected-item">
                      {batch.entries.length} supported video{batch.entries.length === 1 ? '' : 's'}{' '}
                      found
                    </p>
                    {batch.message && <p className="text-muted-foreground">{batch.message}</p>}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void chooseBatchOutput()}
                    >
                      {batchOutput?.outputDirectoryName ?? 'Choose output folder'}
                    </Button>
                    {batch.entries.map((entry) => {
                      const selection = batchSelections.find(
                        (item) => item.entryId === entry.entryId
                      )
                      const usesSubtitle = Boolean(
                        entry.inspection?.subtitles.some((item) => item.kind === 'text')
                      )
                      return (
                        <Card className="batch-entry-card" key={entry.entryId}>
                          <CardHeader>
                            <CardTitle className="break-words">{entry.displayName}</CardTitle>
                          </CardHeader>
                          <CardContent className="batch-video-content">
                            {!entry.inspection ? (
                              <p className="text-destructive">
                                {entry.issue ?? 'Inspection failed.'}
                              </p>
                            ) : !selection ? (
                              <p className="text-destructive">
                                No supported text subtitle or audio track is available.
                              </p>
                            ) : (
                              <FieldGroup>
                                <SelectField
                                  id={`batch-track-${entry.entryId}`}
                                  name={`batch-track-${entry.entryId}`}
                                  label={
                                    usesSubtitle
                                      ? 'Subtitle track'
                                      : 'Audio track for transcription'
                                  }
                                  value={String(selection.source.streamIndex)}
                                  options={(usesSubtitle
                                    ? entry.inspection.subtitles
                                    : entry.inspection.audio
                                  ).map((stream) => ({
                                    value: String(stream.index),
                                    label: `${stream.language ?? 'Unknown language'} · ${stream.title ?? stream.codec}`,
                                    disabled: 'kind' in stream && stream.kind !== 'text'
                                  }))}
                                  onValueChange={(value) => {
                                    const streamIndex = Number(value)
                                    updateBatchSelection(entry.entryId, {
                                      source: usesSubtitle
                                        ? { kind: 'subtitle', streamIndex }
                                        : { kind: 'audio', streamIndex, sourceLanguage: 'en' },
                                      subtitleConsent: false,
                                      audioConsent: false
                                    })
                                  }}
                                />
                                {!usesSubtitle && (
                                  <SelectField
                                    id={`batch-source-language-${entry.entryId}`}
                                    name={`batch-source-language-${entry.entryId}`}
                                    label="Spoken source language"
                                    value={
                                      selection.source.kind === 'audio'
                                        ? selection.source.sourceLanguage
                                        : 'en'
                                    }
                                    options={sourceLanguageOptions.map((language) => ({
                                      value: language.code,
                                      label: language.name
                                    }))}
                                    onValueChange={(value) => {
                                      if (selection.source.kind === 'audio')
                                        updateBatchSelection(entry.entryId, {
                                          source: {
                                            ...selection.source,
                                            sourceLanguage: value
                                          },
                                          audioConsent: false
                                        })
                                    }}
                                  />
                                )}
                                <TextField
                                  id={`batch-target-language-${entry.entryId}`}
                                  name={`batch-target-language-${entry.entryId}`}
                                  label="Target language"
                                  value={selection.targetLanguage}
                                  onChange={(value) =>
                                    updateBatchSelection(entry.entryId, {
                                      targetLanguage: value
                                    })
                                  }
                                  placeholder="e.g. Vietnamese"
                                />
                                <ConsentField
                                  id={`batch-consent-${entry.entryId}`}
                                  name={`batch-consent-${entry.entryId}`}
                                  checked={
                                    usesSubtitle
                                      ? selection.subtitleConsent
                                      : selection.audioConsent
                                  }
                                  onCheckedChange={(checked) =>
                                    updateBatchSelection(
                                      entry.entryId,
                                      usesSubtitle
                                        ? { subtitleConsent: checked }
                                        : { audioConsent: checked }
                                    )
                                  }
                                >
                                  {usesSubtitle
                                    ? 'Send subtitle text and retrieved reference passages to 9router for translation.'
                                    : 'Send selected audio to 9router for transcription; transcript and reference passages may be sent for translation.'}
                                </ConsentField>
                              </FieldGroup>
                            )}
                          </CardContent>
                        </Card>
                      )
                    })}
                    <div className="workflow-actions">
                      <Button
                        type="button"
                        onClick={() => void reviewBatch()}
                        disabled={!batchOutput || batchBusy}
                      >
                        {batchBusy ? 'Reviewing…' : 'Review readiness'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setBatch(null)
                          setBatchOutput(null)
                          setBatchReadiness(null)
                        }}
                      >
                        Stop setup
                      </Button>
                    </div>
                    {batchReadiness && (
                      <Card className="batch-status-card" aria-live="polite">
                        <CardHeader>
                          <CardTitle>Readiness review</CardTitle>
                          <CardDescription>
                            Ineligible items will be skipped when you continue.
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="readiness-content">
                          <ul>
                            {batchReadiness.entries.map((item) => (
                              <li key={item.entryId}>
                                <strong>{item.displayName}</strong>
                                <span>
                                  {item.eligible
                                    ? `Ready · ${item.sourceLabel} → ${item.targetLanguage} · ${item.outputName}`
                                    : item.reason}
                                </span>
                                {item.overwriteRequired && (
                                  <ConsentField
                                    id={`batch-overwrite-${item.entryId}`}
                                    name={`batch-overwrite-${item.entryId}`}
                                    checked={overwriteApproved.includes(item.entryId)}
                                    onCheckedChange={(checked) => {
                                      setOverwriteApproved((current) =>
                                        checked
                                          ? [...current, item.entryId]
                                          : current.filter((id) => id !== item.entryId)
                                      )
                                      setBatchReadiness(null)
                                    }}
                                  >
                                    Replace existing output
                                  </ConsentField>
                                )}
                              </li>
                            ))}
                          </ul>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void reviewBatch()}
                            disabled={batchBusy}
                          >
                            Update readiness
                          </Button>
                          <div className="workflow-actions">
                            <Button
                              type="button"
                              onClick={() => void startVideoBatch()}
                              disabled={
                                batchQueueActive ||
                                !batchReadiness.entries.some((entry) => entry.eligible)
                              }
                            >
                              Continue with ready videos
                            </Button>
                            {batchQueueActive && (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => void stopVideoBatch()}
                              >
                                Stop processing
                              </Button>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                    {batchQueueEvents.length > 0 && (
                      <Card className="batch-status-card" aria-live="polite">
                        <CardHeader>
                          <CardTitle>
                            {batchQueueActive ? 'Processing batch' : 'Batch summary'}
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="readiness-content">
                          {(() => {
                            const latest = batchQueueEvents[batchQueueEvents.length - 1]
                            return (
                              <p>
                                {latest.completedCount} completed · {latest.failedCount} failed ·{' '}
                                {latest.cancelledCount} cancelled · {latest.skippedCount} skipped ·{' '}
                                {latest.notStartedCount} not started
                              </p>
                            )
                          })()}
                          <ul>
                            {Array.from(
                              new Map(
                                batchQueueEvents.map((event) => [event.entryId, event])
                              ).values()
                            ).map((event) => (
                              <li key={event.entryId}>
                                <strong>
                                  {batch?.entries.find((entry) => entry.entryId === event.entryId)
                                    ?.displayName ?? event.entryId}
                                </strong>
                                <span>
                                  {event.phase === 'queued'
                                    ? 'Queued'
                                    : event.phase.replaceAll('-', ' ')}
                                  {event.percent !== undefined ? ` · ${event.percent}%` : ''}
                                  {event.message ? ` · ${event.message}` : ''}
                                  {event.outputName ? ` · ${event.outputName}` : ''}
                                </span>
                                {event.percent !== undefined && (
                                  <Progress
                                    value={event.percent}
                                    aria-label={`Progress for ${batch?.entries.find((entry) => entry.entryId === event.entryId)?.displayName ?? 'video'}`}
                                  />
                                )}
                              </li>
                            ))}
                          </ul>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )}
              </section>
            </TabsContent>
            <TabsContent value="single" className="mode-content">
              <section className="workflow-section single-section" aria-labelledby="video-heading">
                <div className="workflow-title">
                  <div>
                    <h2 id="video-heading">Translate one video</h2>
                    <p>Choose a video with subtitles or an audio track to transcribe.</p>
                  </div>
                  {video && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void selectVideo()}
                      disabled={busy || batchQueueActive}
                    >
                      Choose another video
                    </Button>
                  )}
                </div>
                {!video && (
                  <Empty className="workflow-empty">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <FolderOpen aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>No video selected</EmptyTitle>
                      <EmptyDescription>
                        Choose a video to select its subtitle or audio track and translation output.
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button
                        type="button"
                        onClick={() => void selectVideo()}
                        disabled={busy || batchQueueActive}
                      >
                        Choose video
                      </Button>
                    </EmptyContent>
                  </Empty>
                )}
                {video && (
                  <div className="video-form">
                    <p className="selected-item">{video.displayName}</p>
                    <FieldGroup className="video-fields">
                      {video.subtitles.some((stream) => stream.kind === 'text') ? (
                        <>
                          <SelectField
                            id="single-subtitle-track"
                            name="single-subtitle-track"
                            label="Subtitle track"
                            value={String(selectedStream ?? '')}
                            options={video.subtitles.map((stream) => ({
                              value: String(stream.index),
                              label: `${stream.language ?? 'Unknown language'} · ${stream.title ?? stream.codec}${stream.kind !== 'text' ? ' (unsupported)' : ''}`,
                              disabled: stream.kind !== 'text'
                            }))}
                            onValueChange={(value) => {
                              setSelectedStream(Number(value))
                              setSubtitleConsent(false)
                            }}
                          />
                          <TextField
                            id="single-target-language"
                            name="single-target-language"
                            label="Target language"
                            value={targetLanguage}
                            onChange={(value) => {
                              setTargetLanguage(value)
                              setOutput(null)
                            }}
                            placeholder="e.g. Vietnamese"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void chooseOutput()}
                            disabled={!targetLanguage.trim() || busy || batchQueueActive}
                          >
                            {output?.outputName ?? 'Choose output file'}
                          </Button>
                          {output && (
                            <ConsentField
                              id="single-subtitle-consent"
                              name="single-subtitle-consent"
                              checked={subtitleConsent}
                              onCheckedChange={setSubtitleConsent}
                            >
                              Send subtitle text and any retrieved reference passages to 9router for
                              translation. The video and audio stay on this computer.
                            </ConsentField>
                          )}
                          <div className="workflow-actions">
                            <Button
                              type="button"
                              onClick={() => void startTranslation()}
                              disabled={!output || !subtitleConsent || busy || batchQueueActive}
                            >
                              Translate video
                            </Button>
                            {busy && jobId && (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => void window.api.cancelTranslation(jobId)}
                              >
                                Cancel
                              </Button>
                            )}
                          </div>
                        </>
                      ) : video.audio.length === 0 ? (
                        <p className="text-destructive">
                          No supported text subtitles or audio tracks were found in this video.
                        </p>
                      ) : (
                        <>
                          <p className="text-muted-foreground">
                            No supported text subtitle track was found. Choose the spoken audio
                            track and language for transcription.
                          </p>
                          <SelectField
                            id="single-audio-track"
                            name="single-audio-track"
                            label="Audio track for transcription"
                            value={String(selectedAudioStream ?? '')}
                            options={video.audio.map((stream) => ({
                              value: String(stream.index),
                              label: `${stream.language ?? 'Unknown language'} · ${stream.title ?? stream.codec}${stream.channels ? ` · ${stream.channels} channels` : ''}${stream.isDefault ? ' · default' : ''}`
                            }))}
                            onValueChange={(value) => {
                              setSelectedAudioStream(Number(value))
                              setAudioConsent(false)
                            }}
                          />
                          <SelectField
                            id="single-source-language"
                            name="single-source-language"
                            label="Spoken source language"
                            value={sourceLanguage}
                            options={sourceLanguageOptions.map((language) => ({
                              value: language.code,
                              label: language.name
                            }))}
                            onValueChange={(value) => {
                              setSourceLanguage(value)
                              setAudioConsent(false)
                            }}
                          />
                          <TextField
                            id="single-audio-target-language"
                            name="single-audio-target-language"
                            label="Target language"
                            value={targetLanguage}
                            onChange={(value) => {
                              setTargetLanguage(value)
                              setOutput(null)
                            }}
                            placeholder="e.g. Vietnamese"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void chooseOutput()}
                            disabled={!targetLanguage.trim() || busy || batchQueueActive}
                          >
                            {output?.outputName ?? 'Choose output file'}
                          </Button>
                          {output && (
                            <ConsentField
                              id="single-audio-consent"
                              name="single-audio-consent"
                              checked={audioConsent}
                              onCheckedChange={setAudioConsent}
                            >
                              Send audio from the selected track to 9router for transcription. The
                              temporary audio file is deleted when transcription finishes. The
                              transcript and any retrieved reference passages may also be sent to
                              9router for translation; the video stays on this computer.
                            </ConsentField>
                          )}
                          <div className="workflow-actions">
                            <Button
                              type="button"
                              onClick={() => void startTranslation()}
                              disabled={!output || !audioConsent || busy || batchQueueActive}
                            >
                              Transcribe and translate
                            </Button>
                            {busy && jobId && (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => void window.api.cancelTranslation(jobId)}
                              >
                                Cancel
                              </Button>
                            )}
                          </div>
                        </>
                      )}
                    </FieldGroup>
                  </div>
                )}
                {job && (
                  <Card className="job-status-card" role="status" aria-live="polite">
                    <CardContent className="job-status-content">
                      <Badge variant={job.phase === 'failed' ? 'destructive' : 'secondary'}>
                        {job.phase.replaceAll('-', ' ')}
                      </Badge>
                      <p>
                        {job.phase === 'completed'
                          ? `Completed: ${job.outputName}`
                          : `Status: ${job.phase.replaceAll('-', ' ')}${job.percent !== undefined ? ` (${job.percent}%)` : ''}`}
                      </p>
                      {job.percent !== undefined && (
                        <Progress value={job.percent} aria-label="Translation progress" />
                      )}
                    </CardContent>
                  </Card>
                )}
                {job?.phase === 'completed' && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void window.api.openOutput(job.jobId)}
                  >
                    Reveal output
                  </Button>
                )}
                {workflowError && (
                  <p className="text-destructive" role="alert">
                    {workflowError}
                  </p>
                )}
              </section>
            </TabsContent>
          </Tabs>
        </div>
      </TabsContent>
      <TabsContent value="knowledge" className="app-content">
        <div className="tab-page">
          <div className="tab-heading">
            <h1>Knowledge library</h1>
            <p>Manage reference material used to guide translations.</p>
          </div>
          <div className="knowledge-layout">
            <Card className="knowledge-upload-card">
              <CardHeader>
                <CardTitle>Add references</CardTitle>
                <CardDescription>
                  Upload terminology and style references for future translations.
                </CardDescription>
              </CardHeader>
              <CardContent className="knowledge-upload-content">
                <div
                  className={`reference-dropzone${dropActive ? ' active' : ''}`}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setDropActive(true)
                  }}
                  onDragLeave={() => setDropActive(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setDropActive(false)
                    void ingestKnowledgeFiles(event.dataTransfer.files)
                  }}
                >
                  <Upload aria-hidden="true" />
                  <p>Drop reference files here</p>
                  <span>
                    TXT, Markdown, text-based PDF, or DOCX · 25 MiB per file · 10 files per batch
                  </span>
                  <Input
                    ref={fileInputRef}
                    className="hidden"
                    type="file"
                    name="reference-files"
                    aria-label="Reference files"
                    accept=".txt,.md,.pdf,.docx"
                    multiple
                    onChange={(event) => void ingestKnowledgeFiles(event.currentTarget.files ?? [])}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={knowledgeBusy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose reference files
                  </Button>
                </div>
                <Alert role="note">
                  <ShieldCheck aria-hidden="true" />
                  <AlertTitle>How reference files are used</AlertTitle>
                  <AlertDescription>
                    Extracted text is sent to 9router for graph extraction and embeddings. Derived
                    chunks, facts, and vectors are stored in Qdrant until you delete the indexed
                    source. Original files are temporary and removed after indexing.
                  </AlertDescription>
                </Alert>
                <ConsentField
                  id="knowledge-consent"
                  name="knowledge-consent"
                  checked={knowledgeConsent}
                  disabled={knowledgeBusy}
                  onCheckedChange={setKnowledgeConsent}
                >
                  I understand how reference files are processed and stored.
                </ConsentField>
                {knowledgeBusy && (
                  <div className="knowledge-job-status" role="status" aria-live="polite">
                    <Spinner aria-hidden="true" />
                    <span>
                      {knowledgeJobId
                        ? 'Reference indexing is queued or running.'
                        : 'Updating the reference library…'}
                    </span>
                    {knowledgeJobId && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void window.api.cancelKnowledgeIngestion(knowledgeJobId)}
                      >
                        Cancel indexing
                      </Button>
                    )}
                  </div>
                )}
                {knowledgeEvents.length > 0 && (
                  <ItemGroup className="knowledge-job-events" aria-live="polite">
                    {knowledgeEvents.map((event, index) => (
                      <Item
                        key={`${event.jobId}-${index}`}
                        variant="muted"
                        size="sm"
                        role="listitem"
                      >
                        <ItemContent>
                          <ItemTitle>{event.fileName}</ItemTitle>
                          <ItemDescription>
                            {event.phase.replaceAll('-', ' ')}
                            {event.chunkCount !== undefined ? ` · ${event.chunkCount} chunks` : ''}
                            {event.factCount !== undefined ? ` · ${event.factCount} facts` : ''}
                            {event.message ? ` · ${event.message}` : ''}
                          </ItemDescription>
                        </ItemContent>
                      </Item>
                    ))}
                  </ItemGroup>
                )}
                {knowledgeError && (
                  <Alert variant="destructive">
                    <AlertTitle>Reference library error</AlertTitle>
                    <AlertDescription>{knowledgeError}</AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>
            <Card className="knowledge-source-card">
              <CardHeader className="knowledge-source-header">
                <div>
                  <CardTitle>Indexed sources</CardTitle>
                  <CardDescription>Sources available to the translation workflow.</CardDescription>
                </div>
                <div className="knowledge-source-actions">
                  <Badge variant="secondary">{knowledgeSources.length} indexed</Badge>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void refreshKnowledgeSources()}
                    disabled={knowledgeLoading || knowledgeBusy}
                  >
                    <RefreshCw data-icon="inline-start" />
                    {knowledgeLoading ? 'Refreshing…' : 'Refresh'}
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {knowledgeLoading && knowledgeSources.length === 0 ? (
                  <div className="knowledge-loading" role="status">
                    <Spinner aria-hidden="true" />
                    <span>Loading sources…</span>
                  </div>
                ) : knowledgeSources.length === 0 ? (
                  <Empty className="knowledge-empty">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <BookOpen aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>No indexed sources yet</EmptyTitle>
                      <EmptyDescription>Add reference files to see them here.</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <ItemGroup className="knowledge-sources">
                    {knowledgeSources.map((source) => (
                      <Item key={source.sourceId} variant="outline" role="listitem">
                        <ItemContent className="min-w-0">
                          <ItemTitle className="max-w-full break-words">
                            {source.displayName}
                          </ItemTitle>
                          <ItemDescription>
                            {source.chunkCount} chunks · {source.factCount} graph facts
                          </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={knowledgeBusy}
                            onClick={() => void deleteKnowledgeSource(source)}
                          >
                            <Trash2 data-icon="inline-start" />
                            Delete
                          </Button>
                        </ItemActions>
                      </Item>
                    ))}
                  </ItemGroup>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </TabsContent>
    </Tabs>
  )
}

export default App
