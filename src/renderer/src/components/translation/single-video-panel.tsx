import { FolderOpen } from 'lucide-react'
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
import {
  ConsentField,
  SelectField,
  TextField
} from '@renderer/components/translation/workflow-fields'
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
    subtitleConsent,
    audioConsent,
    workflowError,
    busy,
    selectVideo,
    chooseOutput,
    startTranslation,
    changeSubtitleStream,
    changeAudioStream,
    changeSourceLanguage,
    changeTargetLanguage,
    setSubtitleConsent,
    setAudioConsent,
    cancelTranslation,
    revealOutput
  } = model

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
                  onValueChange={changeSubtitleStream}
                />
                <TextField
                  id="single-target-language"
                  name="single-target-language"
                  label="Target language"
                  value={targetLanguage}
                  onChange={changeTargetLanguage}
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
                      Send subtitle text and any retrieved reference passages to 9router for
                      translation. The video and audio stay on this computer.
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
                <TextField
                  id="single-audio-target-language"
                  name="single-audio-target-language"
                  label="Target language"
                  value={targetLanguage}
                  onChange={changeTargetLanguage}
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
                      Send audio from the selected track to 9router for transcription. The temporary
                      audio file is deleted when transcription finishes. The transcript and any
                      retrieved reference passages may also be sent to 9router for translation; the
                      video stays on this computer.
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
      {job?.phase === 'completed' && (
        <Button type="button" variant="outline" onClick={() => revealOutput(job.jobId)}>
          Reveal output
        </Button>
      )}
      {workflowError && (
        <p className="text-destructive" role="alert">
          {workflowError}
        </p>
      )}
    </section>
  )
}
