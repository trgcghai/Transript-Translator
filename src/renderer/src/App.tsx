import { useEffect, useRef, useState } from 'react'
import { sourceLanguageOptions } from '../../shared/video-types'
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
import { FolderOpen } from 'lucide-react'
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
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@renderer/components/ui/empty'
import { FieldGroup } from '@renderer/components/ui/field'
import { Progress } from '@renderer/components/ui/progress'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import { getErrorMessage } from '@renderer/lib/errors'
import {
  ConsentField,
  SelectField,
  TextField
} from '@renderer/components/translation/workflow-fields'
import { ConnectionsTab } from '@renderer/components/connections-tab'
import { KnowledgeTab } from '@renderer/components/knowledge/knowledge-tab'
import { useKnowledgeLibrary } from '@renderer/hooks/use-knowledge-library'

function App(): React.JSX.Element {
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
  const jobIdRef = useRef<string | null>(null)
  const lastEvents = useRef(new Map<string, VideoJobEvent>())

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

  const knowledge = useKnowledgeLibrary()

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
      setWorkflowError(getErrorMessage(error, 'Could not select this video.'))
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
      setWorkflowError(getErrorMessage(error, 'Could not inspect this folder.'))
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
      setWorkflowError(getErrorMessage(error, 'Could not select an output folder.'))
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
      setWorkflowError(getErrorMessage(error, 'Could not review this batch.'))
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
      setWorkflowError(getErrorMessage(error, 'Could not start this batch.'))
    }
  }

  async function stopVideoBatch(): Promise<void> {
    if (!batch) return
    try {
      await window.api.stopVideoBatch(batch.batchId)
      setBatchQueueActive(false)
    } catch (error) {
      setWorkflowError(getErrorMessage(error, 'Could not stop this batch.'))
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
      setWorkflowError(getErrorMessage(error, 'Could not select an output file.'))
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
      setWorkflowError(getErrorMessage(error, 'Could not start translation.'))
    }
  }

  const translateActive = busy || batchQueueActive

  return (
    <Tabs
      defaultValue="translate"
      className="isolate flex h-dvh min-w-0 flex-col gap-0 overflow-hidden bg-background antialiased"
    >
      <header className="shrink-0 border-b bg-background px-4 py-3 sm:px-6">
        <TabsList className="h-10 w-fit max-w-full gap-1 p-1">
          <TabsTrigger
            value="translate"
            className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
          >
            Translate
            {translateActive && <Badge variant="secondary">Active</Badge>}
          </TabsTrigger>
          <TabsTrigger
            value="knowledge"
            className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
          >
            Knowledge
          </TabsTrigger>
          <TabsTrigger
            value="connections"
            className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
          >
            Connections
          </TabsTrigger>
        </TabsList>
      </header>
      <TabsContent value="connections" className="min-h-0 flex-1 overflow-hidden p-0">
        <ScrollArea className="h-full w-full">
          <div className="p-4 sm:p-6 lg:p-8">
            <ConnectionsTab />
          </div>
        </ScrollArea>
      </TabsContent>
      <TabsContent value="translate" className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="mx-auto grid w-full max-w-5xl min-w-0 content-start gap-6">
          <div className="grid gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">Translate videos</h1>
            <p className="text-sm text-muted-foreground">
              Choose a video workflow and prepare its output.
            </p>
          </div>
          <Tabs defaultValue="single" className="grid min-w-0 gap-4">
            <TabsList className="grid h-auto w-full max-w-2xl grid-cols-2 gap-3 bg-transparent p-0">
              <TabsTrigger
                value="single"
                className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal rounded-lg border p-4 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
              >
                <span className="font-medium">Single video</span>
                <span className="text-muted-foreground">
                  Translate one video with guided setup.
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="batch"
                className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal rounded-lg border p-4 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
              >
                <span className="font-medium">Folder batch</span>
                <span className="text-muted-foreground">
                  Review and process videos in a folder.
                </span>
              </TabsTrigger>
            </TabsList>
            <TabsContent value="batch" className="min-w-0">
              <section
                className="grid min-w-0 content-start gap-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6"
                aria-labelledby="batch-heading"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 id="batch-heading" className="text-lg font-semibold">
                      Process a folder
                    </h2>
                    <p className="text-sm text-muted-foreground">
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
                  <Empty className="rounded-lg border border-dashed">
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
                  <div className="grid min-w-0 gap-4">
                    <p className="font-medium">
                      {batch.entries.length} supported video{batch.entries.length === 1 ? '' : 's'}{' '}
                      found
                    </p>
                    {batch.message && (
                      <p className="wrap-break-word text-sm text-muted-foreground">
                        {batch.message}
                      </p>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="max-w-full justify-start whitespace-normal text-left"
                      onClick={() => void chooseBatchOutput()}
                    >
                      {batchOutput?.outputDirectoryName ?? 'Choose output folder'}
                    </Button>
                    <div className="divide-y overflow-hidden rounded-lg border">
                      {batch.entries.map((entry) => {
                        const selection = batchSelections.find(
                          (item) => item.entryId === entry.entryId
                        )
                        const usesSubtitle = Boolean(
                          entry.inspection?.subtitles.some((item) => item.kind === 'text')
                        )
                        return (
                          <div
                            className="grid min-w-0 gap-4 p-4 xl:grid-cols-3"
                            key={entry.entryId}
                          >
                            <h3 className="wrap-break-word font-medium">{entry.displayName}</h3>
                            {!entry.inspection ? (
                              <p className="wrap-break-word text-sm text-destructive xl:col-span-2">
                                {entry.issue ?? 'Inspection failed.'}
                              </p>
                            ) : !selection ? (
                              <p className="wrap-break-word text-sm text-destructive xl:col-span-2">
                                No supported text subtitle or audio track is available.
                              </p>
                            ) : (
                              <FieldGroup className="grid min-w-0 gap-4 md:grid-cols-2 xl:col-span-2">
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
                          </div>
                        )
                      })}
                    </div>
                    <div className="flex flex-wrap gap-2">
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
                      <Card aria-live="polite">
                        <CardHeader>
                          <CardTitle>Readiness review</CardTitle>
                          <CardDescription>
                            Ineligible items will be skipped when you continue.
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="grid min-w-0 gap-4">
                          <ul className="divide-y">
                            {batchReadiness.entries.map((item) => (
                              <li className="grid min-w-0 gap-2 py-3" key={item.entryId}>
                                <strong className="wrap-break-word">{item.displayName}</strong>
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                  <Badge variant={item.eligible ? 'secondary' : 'outline'}>
                                    {item.eligible ? 'Ready' : 'Skipped'}
                                  </Badge>
                                  <span className="wrap-break-word text-sm text-muted-foreground">
                                    {item.eligible
                                      ? `${item.sourceLabel} → ${item.targetLanguage} · ${item.outputName}`
                                      : item.reason}
                                  </span>
                                </div>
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
                          <div className="flex flex-wrap gap-2">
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
                      <Card aria-live="polite">
                        <CardHeader>
                          <CardTitle>
                            {batchQueueActive ? 'Processing batch' : 'Batch summary'}
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="grid min-w-0 gap-4">
                          {(() => {
                            const latest = batchQueueEvents[batchQueueEvents.length - 1]
                            return (
                              <p className="text-sm text-muted-foreground">
                                {latest.completedCount} completed · {latest.failedCount} failed ·{' '}
                                {latest.cancelledCount} cancelled · {latest.skippedCount} skipped ·{' '}
                                {latest.notStartedCount} not started
                              </p>
                            )
                          })()}
                          <ul className="divide-y">
                            {Array.from(
                              new Map(
                                batchQueueEvents.map((event) => [event.entryId, event])
                              ).values()
                            ).map((event) => (
                              <li
                                className="grid min-w-0 gap-1 wrap-break-word py-3"
                                key={event.entryId}
                              >
                                <strong className="wrap-break-word">
                                  {batch?.entries.find((entry) => entry.entryId === event.entryId)
                                    ?.displayName ?? event.entryId}
                                </strong>
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                  <Badge
                                    variant={event.phase === 'failed' ? 'destructive' : 'secondary'}
                                  >
                                    {event.phase === 'queued'
                                      ? 'Queued'
                                      : event.phase.replaceAll('-', ' ')}
                                  </Badge>
                                  <span className="wrap-break-word text-sm text-muted-foreground">
                                    {event.percent !== undefined ? `${event.percent}%` : ''}
                                    {event.message ? ` · ${event.message}` : ''}
                                    {event.outputName ? ` · ${event.outputName}` : ''}
                                  </span>
                                </div>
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
            <TabsContent value="single" className="min-w-0">
              <section
                className="mx-auto grid w-full max-w-5xl min-w-0 content-start gap-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6"
                aria-labelledby="video-heading"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 id="video-heading" className="text-lg font-semibold">
                      Translate one video
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Choose a video with subtitles or an audio track to transcribe.
                    </p>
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
                  <Empty className="rounded-lg border border-dashed">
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
                  <div className="grid min-w-0 gap-4">
                    <p className="wrap-break-word font-medium">{video.displayName}</p>
                    <FieldGroup className="grid min-w-0 gap-4 md:grid-cols-2">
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
                            className="w-full justify-between md:col-span-2"
                            onClick={() => void chooseOutput()}
                            disabled={!targetLanguage.trim() || busy || batchQueueActive}
                          >
                            {output?.outputName ?? 'Choose output file'}
                          </Button>
                          {output && (
                            <div className="md:col-span-2">
                              <ConsentField
                                id="single-subtitle-consent"
                                name="single-subtitle-consent"
                                checked={subtitleConsent}
                                onCheckedChange={setSubtitleConsent}
                              >
                                Send subtitle text and any retrieved reference passages to 9router
                                for translation. The video and audio stay on this computer.
                              </ConsentField>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2 md:col-span-2">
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
                          <p className="text-muted-foreground md:col-span-2">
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
                            className="w-full justify-between md:col-span-2"
                            onClick={() => void chooseOutput()}
                            disabled={!targetLanguage.trim() || busy || batchQueueActive}
                          >
                            {output?.outputName ?? 'Choose output file'}
                          </Button>
                          {output && (
                            <div className="md:col-span-2">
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
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2 md:col-span-2">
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
                  <Card className="min-w-0" role="status" aria-live="polite">
                    <CardContent className="grid min-w-0 gap-3">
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
      <TabsContent value="knowledge" className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <KnowledgeTab model={knowledge} />
      </TabsContent>
    </Tabs>
  )
}

export default App
