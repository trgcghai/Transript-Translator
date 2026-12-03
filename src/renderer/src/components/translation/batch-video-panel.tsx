import { useState } from 'react'
import { FolderOpen, X } from 'lucide-react'
import { cn } from 'cn'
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
import { ConsentField, SelectField } from '@renderer/components/translation/workflow-fields'
import { ProcessingResultDialog } from '@renderer/components/translation/processing-result-dialog'
import type { BatchVideoWorkflowModel } from '@renderer/hooks/use-batch-video-workflow'

export function BatchVideoPanel({ model }: { model: BatchVideoWorkflowModel }): React.JSX.Element {
  const [dropActive, setDropActive] = useState(false)
  const {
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
  } = model
  const visibleEntries =
    batch?.entries.filter((entry) => !excludedEntryIds.includes(entry.entryId)) ?? []

  function handleFolderDrop(event: React.DragEvent<HTMLDivElement>): void {
    event.preventDefault()
    setDropActive(false)
    if (batchBusy || batchQueueActive) return
    void inspectDroppedVideoFolder(Array.from(event.dataTransfer.files))
  }

  return (
    <section
      className="grid min-w-0 content-start gap-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6"
      aria-labelledby="batch-heading"
    >
      <div className="flex items-center justify-end gap-2">
        {batch && (
          <>
            <Button
              type="button"
              variant="default"
              onClick={() => void chooseVideoFolder()}
              disabled={batchBusy}
            >
              Choose another folder
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={stopSetup}
              disabled={batchBusy || batchQueueActive}
            >
              Stop setup
            </Button>
          </>
        )}
      </div>
      {!batch && (
        <Empty
          data-testid="batch-video-folder-drop-target"
          className={cn(
            'rounded-lg border border-dashed transition-colors',
            dropActive && 'border-primary bg-accent'
          )}
          onDragOver={(event) => {
            event.preventDefault()
            if (!batchBusy && !batchQueueActive) setDropActive(true)
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={handleFolderDrop}
        >
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FolderOpen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No folder selected</EmptyTitle>
            <EmptyDescription>
              Drop one folder or choose a folder to review its videos and set up a sequential batch.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button" onClick={() => void chooseVideoFolder()} disabled={batchBusy}>
              Choose video folder
            </Button>
          </EmptyContent>
        </Empty>
      )}
      {batch && (
        <div className="grid min-w-0 gap-4">
          <p className="font-medium">
            {visibleEntries.length} supported video{visibleEntries.length === 1 ? '' : 's'} found
          </p>
          {batch.message && (
            <p className="wrap-break-word text-sm text-muted-foreground">{batch.message}</p>
          )}
          {visibleEntries.length === 0 && (
            <p className="text-sm text-muted-foreground" role="status">
              No videos remain in this batch. Choose another folder to continue.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="max-w-full justify-start whitespace-normal text-left"
            onClick={() => void chooseBatchOutput()}
          >
            {batchOutput
              ? `Output folder: ${batchOutput.outputDirectoryName}`
              : 'Choose output folder'}
          </Button>
          <div className="divide-y overflow-hidden rounded-lg border">
            {visibleEntries.map((entry) => {
              const selection = batchSelections.find((item) => item.entryId === entry.entryId)
              const usesSubtitle = Boolean(
                entry.inspection?.subtitles.some((item) => item.kind === 'text')
              )
              return (
                <div className="grid min-w-0 gap-4 p-4 xl:grid-cols-3" key={entry.entryId}>
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <h3 className="wrap-break-word font-medium">{entry.displayName}</h3>
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon-sm"
                      aria-label={`Remove ${entry.displayName} from batch`}
                      onClick={() => removeBatchEntry(entry.entryId)}
                      disabled={batchBusy || batchQueueActive}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </div>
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
                        label={usesSubtitle ? 'Subtitle track' : 'Audio track for transcription'}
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
                              : { kind: 'audio', streamIndex, sourceLanguage: 'en' }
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
                                }
                              })
                          }}
                        />
                      )}
                      <SelectField
                        id={`batch-target-language-${entry.entryId}`}
                        name={`batch-target-language-${entry.entryId}`}
                        label="Target language"
                        value={selection.targetLanguage}
                        options={sourceLanguageOptions.map((language) => ({
                          value: language.name,
                          label: language.name
                        }))}
                        onValueChange={(value) =>
                          updateBatchSelection(entry.entryId, { targetLanguage: value })
                        }
                      />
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
              disabled={!batchOutput || batchBusy || visibleEntries.length === 0}
            >
              {batchBusy ? 'Reviewing…' : 'Review readiness'}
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
                          onCheckedChange={(checked) =>
                            toggleOverwriteApproval(item.entryId, checked)
                          }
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
                      batchQueueActive || !batchReadiness.entries.some((entry) => entry.eligible)
                    }
                  >
                    Continue with ready videos
                  </Button>
                  {batchQueueActive && (
                    <Button type="button" variant="outline" onClick={() => void stopVideoBatch()}>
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
                <CardTitle>{batchQueueActive ? 'Processing batch' : 'Batch summary'}</CardTitle>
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
                    new Map(batchQueueEvents.map((event) => [event.entryId, event])).values()
                  ).map((event) => (
                    <li className="grid min-w-0 gap-1 wrap-break-word py-3" key={event.entryId}>
                      <strong className="wrap-break-word">
                        {batch?.entries.find((entry) => entry.entryId === event.entryId)
                          ?.displayName ?? event.entryId}
                      </strong>
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <Badge variant={event.phase === 'failed' ? 'destructive' : 'secondary'}>
                          {event.phase === 'queued' ? 'Queued' : event.phase.replaceAll('-', ' ')}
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
      {batchResult && (
        <ProcessingResultDialog
          open
          title="Batch processing finished"
          description={`${batchResult.completedCount} completed · ${batchResult.failedCount} failed · ${batchResult.cancelledCount} cancelled · ${batchResult.skippedCount} skipped · ${batchResult.notStartedCount} not started`}
          successMessage={
            batchResult.hasSuccessfulOutputs
              ? `${batchResult.completedCount} video${batchResult.completedCount === 1 ? '' : 's'} completed successfully.`
              : undefined
          }
          failures={batchResult.failures.map((failure) => ({
            label: failure.displayName,
            message: failure.message
          }))}
          onOpenOutputFolder={
            batchResult.hasSuccessfulOutputs
              ? () => openBatchOutputFolder(batchResult.batchId)
              : undefined
          }
          onClose={clearBatchResult}
        />
      )}
    </section>
  )
}
