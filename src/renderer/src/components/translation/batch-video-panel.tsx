import { FolderOpen } from 'lucide-react'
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
import {
  ConsentField,
  SelectField,
  TextField
} from '@renderer/components/translation/workflow-fields'
import type { BatchVideoWorkflowModel } from '@renderer/hooks/use-batch-video-workflow'

export function BatchVideoPanel({ model }: { model: BatchVideoWorkflowModel }): React.JSX.Element {
  const {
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
  } = model

  return (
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
            Review videos in one folder, configure each source, then process them in order.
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
            <Button type="button" onClick={() => void chooseVideoFolder()} disabled={batchBusy}>
              Choose video folder
            </Button>
          </EmptyContent>
        </Empty>
      )}
      {batch && (
        <div className="grid min-w-0 gap-4">
          <p className="font-medium">
            {batch.entries.length} supported video{batch.entries.length === 1 ? '' : 's'} found
          </p>
          {batch.message && (
            <p className="wrap-break-word text-sm text-muted-foreground">{batch.message}</p>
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
              const selection = batchSelections.find((item) => item.entryId === entry.entryId)
              const usesSubtitle = Boolean(
                entry.inspection?.subtitles.some((item) => item.kind === 'text')
              )
              return (
                <div className="grid min-w-0 gap-4 p-4 xl:grid-cols-3" key={entry.entryId}>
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
                        checked={usesSubtitle ? selection.subtitleConsent : selection.audioConsent}
                        onCheckedChange={(checked) =>
                          updateBatchSelection(
                            entry.entryId,
                            usesSubtitle ? { subtitleConsent: checked } : { audioConsent: checked }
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
            <Button type="button" variant="outline" onClick={stopSetup}>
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
    </section>
  )
}
