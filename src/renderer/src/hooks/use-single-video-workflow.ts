import { useCallback, useEffect, useRef, useState } from 'react'
import { defaultTargetLanguage, sourceLanguageOptions } from '../../../shared/video-types'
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
  const [targetLanguage, setTargetLanguage] = useState(defaultTargetLanguage)
  const [output, setOutput] = useState<{ outputId: string; outputName: string } | null>(null)
  const [job, setJob] = useState<VideoJobEvent | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [terminalResult, setTerminalResult] = useState<VideoJobEvent | null>(null)
  const [workflowError, setWorkflowError] = useState('')
  const [busy, setBusy] = useState(false)
  const jobIdRef = useRef<string | null>(null)
  const lastEvents = useRef(new Map<string, VideoJobEvent>())

  function setSelectedVideo(selection: VideoSessionSummary): void {
    setVideo(selection)
    setTargetLanguage(defaultTargetLanguage)
    setSelectedStream(selection.subtitles.find((stream) => stream.kind === 'text')?.index ?? null)
    setSelectedAudioStream(
      selection.audio.find((stream) => stream.isDefault)?.index ?? selection.audio[0]?.index ?? null
    )
    setOutput(null)
    setJob(null)
    setJobId(null)
    setTerminalResult(null)
    jobIdRef.current = null
  }

  const finishJob = useCallback((event: VideoJobEvent) => {
    setTerminalResult(event)
    setVideo(null)
    setSelectedStream(null)
    setSelectedAudioStream(null)
    setOutput(null)
    setJob(null)
    setJobId(null)
    setWorkflowError('')
    setBusy(false)
    jobIdRef.current = null
  }, [])

  useEffect(
    () =>
      window.api.onVideoJobEvent((event) => {
        lastEvents.current.set(event.jobId, event)
        if (event.jobId !== jobIdRef.current) return
        if (['completed', 'failed', 'cancelled'].includes(event.phase)) {
          finishJob(event)
          return
        }
        setJob(event)
      }),
    [finishJob]
  )

  async function selectVideo(): Promise<void> {
    setWorkflowError('')
    try {
      const selection = await window.api.selectVideo()
      if (!selection) return
      setSelectedVideo(selection)
    } catch (error) {
      setWorkflowError(getErrorMessage(error, 'Could not select this video.'))
    }
  }

  async function inspectDroppedVideo(file: File): Promise<void> {
    setWorkflowError('')
    try {
      setSelectedVideo(await window.api.selectDroppedVideo(file))
    } catch (error) {
      setWorkflowError(getErrorMessage(error, 'Could not inspect this video.'))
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
    if (!video || !targetLanguage.trim()) return
    const sourceMode = video.subtitles.some((stream) => stream.kind === 'text')
      ? 'subtitle'
      : 'audio'
    if (sourceMode === 'subtitle' && selectedStream === null) return
    if (sourceMode === 'audio' && selectedAudioStream === null) return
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
        ...(output ? { outputId: output.outputId } : {})
      })
      if (!started) {
        setBusy(false)
        return
      }
      jobIdRef.current = started.jobId
      const initialEvent = lastEvents.current.get(started.jobId)
      if (initialEvent && ['completed', 'failed', 'cancelled'].includes(initialEvent.phase)) {
        finishJob(initialEvent)
      } else {
        setJobId(started.jobId)
        setJob(
          initialEvent ?? {
            jobId: started.jobId,
            phase: sourceMode === 'audio' ? 'extracting-audio' : 'extracting',
            percent: 0
          }
        )
      }
    } catch (error) {
      setBusy(false)
      setWorkflowError(getErrorMessage(error, 'Could not start translation.'))
    }
  }

  function changeSubtitleStream(value: string): void {
    setSelectedStream(Number(value))
  }

  function changeAudioStream(value: string): void {
    setSelectedAudioStream(Number(value))
  }

  function changeSourceLanguage(value: string): void {
    setSourceLanguage(value)
  }

  function changeTargetLanguage(value: string): void {
    setTargetLanguage(value)
    setOutput(null)
  }

  function cancelTranslation(id: string): void {
    void window.api.cancelTranslation(id)
  }

  function openOutputFolder(id: string): Promise<void> {
    return window.api.openOutputFolder(id)
  }

  function clearTerminalResult(): void {
    setTerminalResult(null)
  }

  function stopSetup(): void {
    setVideo(null)
    setSelectedStream(null)
    setSelectedAudioStream(null)
    setSourceLanguage('en')
    setTargetLanguage(defaultTargetLanguage)
    setOutput(null)
    setJob(null)
    setJobId(null)
    setWorkflowError('')
    setBusy(false)
    jobIdRef.current = null
    lastEvents.current.clear()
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
    terminalResult,
    workflowError,
    setWorkflowError,
    busy,
    selectVideo,
    inspectDroppedVideo,
    chooseOutput,
    startTranslation,
    changeSubtitleStream,
    changeAudioStream,
    changeSourceLanguage,
    changeTargetLanguage,
    cancelTranslation,
    openOutputFolder,
    stopSetup,
    clearTerminalResult
  }
}

export type SingleVideoWorkflowModel = ReturnType<typeof useSingleVideoWorkflow>
