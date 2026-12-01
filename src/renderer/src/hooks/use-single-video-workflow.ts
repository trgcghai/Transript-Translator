import { useEffect, useRef, useState } from 'react'
import { sourceLanguageOptions } from '../../../shared/video-types'
import type {
  VideoJobEvent,
  VideoSessionSummary,
  VideoSourceSelection
} from '../../../shared/video-types'
import { getErrorMessage } from '@renderer/lib/errors'

export function useSingleVideoWorkflow() {
  const [video, setVideo] = useState<VideoSessionSummary | null>(null)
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

  function changeSubtitleStream(value: string): void {
    setSelectedStream(Number(value))
    setSubtitleConsent(false)
  }

  function changeAudioStream(value: string): void {
    setSelectedAudioStream(Number(value))
    setAudioConsent(false)
  }

  function changeSourceLanguage(value: string): void {
    setSourceLanguage(value)
    setAudioConsent(false)
  }

  function changeTargetLanguage(value: string): void {
    setTargetLanguage(value)
    setOutput(null)
  }

  function cancelTranslation(id: string): void {
    void window.api.cancelTranslation(id)
  }

  function revealOutput(id: string): void {
    void window.api.openOutput(id)
  }

  return {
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
    setWorkflowError,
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
  }
}

export type SingleVideoWorkflowModel = ReturnType<typeof useSingleVideoWorkflow>
