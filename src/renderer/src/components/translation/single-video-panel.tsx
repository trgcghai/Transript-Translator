import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { cn } from 'cn'
import { Card, CardContent } from '@renderer/components/ui/card'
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
import { SelectField } from '@renderer/components/translation/workflow-fields'
import { ProcessingResultDialog } from '@renderer/components/translation/processing-result-dialog'
import type { SingleVideoWorkflowModel } from '@renderer/hooks/use-single-video-workflow'

export function SingleVideoPanel({
  model,
  batchQueueActive
}: {
  model: SingleVideoWorkflowModel
  batchQueueActive: boolean
}): React.JSX.Element {
  const {
    video,
    selectedStream,
    selectedAudioStream,
    sourceLanguage,
    sourceLanguageOptions,
    targetLanguage,
    output,
    job,
    jobId,
    workflowError,
    busy,
    selectVideo,
    inspectDroppedVideo,
    setWorkflowError,
    chooseOutput,
    startTranslation,
    changeSubtitleStream,
    changeAudioStream,
    changeSourceLanguage,
    changeTargetLanguage,
    cancelTranslation,
    openOutputFolder,
    terminalResult,
    clearTerminalResult
  } = model
  const [dropActive, setDropActive] = useState(false)

  function handleDrop(event: React.DragEvent<HTMLDivElement>): void {
    event.preventDefault()
    setDropActive(false)
    if (busy || batchQueueActive) return
    const files = Array.from(event.dataTransfer.files)
    if (files.length !== 1) {
      setWorkflowError('Drop one video file at a time.')
      return
    }
    void inspectDroppedVideo(files[0])
  }

  return (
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
        <Empty
          data-testid="single-video-drop-target"
          className={cn(
            'rounded-lg border border-dashed transition-colors',
            dropActive && 'border-primary bg-accent'
          )}
          onDragOver={(event) => {
            event.preventDefault()
            setDropActive(true)
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={handleDrop}
        >
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FolderOpen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No video selected</EmptyTitle>
            <EmptyDescription>
              Drop one supported video here or choose a video to select its subtitle or audio track
              and translation output.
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
                  onValueChange={changeSubtitleStream}
                />
                <SelectField
                  id="single-target-language"
                  name="single-target-language"
                  label="Target language"
                  value={targetLanguage}
                  options={sourceLanguageOptions.map((language) => ({
                    value: language.name,
                    label: language.name
                  }))}
                  onValueChange={changeTargetLanguage}
                />
                <p className="text-sm text-muted-foreground md:col-span-2">
                  Default output: save beside the source video.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-between md:col-span-2"
                  onClick={() => void chooseOutput()}
                  disabled={!targetLanguage.trim() || busy || batchQueueActive}
                >
                  {output?.outputName ?? 'Choose output file (optional)'}
                </Button>
                <div className="flex flex-wrap gap-2 md:col-span-2">
                  <Button
                    type="button"
                    onClick={() => void startTranslation()}
                    disabled={
                      !targetLanguage.trim() || selectedStream === null || busy || batchQueueActive
                    }
                  >
                    Translate video
                  </Button>
                  {busy && jobId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => cancelTranslation(jobId)}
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
                  No supported text subtitle track was found. Choose the spoken audio track and
                  language for transcription.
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
                  onValueChange={changeAudioStream}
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
                  onValueChange={changeSourceLanguage}
                />
                <SelectField
                  id="single-audio-target-language"
                  name="single-audio-target-language"
                  label="Target language"
                  value={targetLanguage}
                  options={sourceLanguageOptions.map((language) => ({
                    value: language.name,
                    label: language.name
                  }))}
                  onValueChange={changeTargetLanguage}
                />
                <p className="text-sm text-muted-foreground md:col-span-2">
                  Default output: save beside the source video.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-between md:col-span-2"
                  onClick={() => void chooseOutput()}
                  disabled={!targetLanguage.trim() || busy || batchQueueActive}
                >
                  {output?.outputName ?? 'Choose output file (optional)'}
                </Button>
                <div className="flex flex-wrap gap-2 md:col-span-2">
                  <Button
                    type="button"
                    onClick={() => void startTranslation()}
                    disabled={
                      !targetLanguage.trim() ||
                      selectedAudioStream === null ||
                      busy ||
                      batchQueueActive
                    }
                  >
                    Transcribe and translate
                  </Button>
                  {busy && jobId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => cancelTranslation(jobId)}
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
      {workflowError && (
        <p className="text-destructive" role="alert">
          {workflowError}
        </p>
      )}
      {terminalResult && (
        <ProcessingResultDialog
          open
          title={
            terminalResult.phase === 'completed'
              ? 'Video processing complete'
              : terminalResult.phase === 'failed'
                ? 'Video processing failed'
                : 'Video processing cancelled'
          }
          description={
            terminalResult.phase === 'cancelled' ? 'The video processing job was cancelled.' : ''
          }
          successMessage={
            terminalResult.phase === 'completed'
              ? `Completed: ${terminalResult.outputName ?? 'Output video'}`
              : undefined
          }
          failures={
            terminalResult.phase === 'failed'
              ? [
                  {
                    label: 'Processing error',
                    message: terminalResult.message ?? 'Processing failed.'
                  }
                ]
              : []
          }
          onOpenOutputFolder={
            terminalResult.phase === 'completed'
              ? () => openOutputFolder(terminalResult.jobId)
              : undefined
          }
          onClose={clearTerminalResult}
        />
      )}
    </section>
  )
}
