import { useEffect, useRef, useState } from 'react'
import type { ConnectionService, ConnectionStatus } from '../../shared/connection-types'
import type { VideoJobEvent, VideoSessionSummary } from '../../shared/video-types'

const serviceNames: Record<ConnectionService, string> = {
  postgres: 'PostgreSQL',
  qdrant: 'Qdrant',
  ninerouter: '9router'
}

const initialStatuses: ConnectionStatus[] = (Object.keys(serviceNames) as ConnectionService[]).map(
  (service) => ({ service, state: 'not-checked', message: 'Not checked yet.' })
)

function App(): React.JSX.Element {
  const [statuses, setStatuses] = useState(initialStatuses)
  const [checking, setChecking] = useState(false)
  const [video, setVideo] = useState<VideoSessionSummary | null>(null)
  const [selectedStream, setSelectedStream] = useState<number | null>(null)
  const [targetLanguage, setTargetLanguage] = useState('')
  const [output, setOutput] = useState<{ outputId: string; outputName: string } | null>(null)
  const [job, setJob] = useState<VideoJobEvent | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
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
      setOutput(null)
      setJob(null)
      setJobId(null)
      jobIdRef.current = null
      setConsent(false)
    } catch (error) {
      setWorkflowError(error instanceof Error ? error.message : 'Could not select this video.')
    }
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
    if (!video || selectedStream === null || !output || !consent) return
    setWorkflowError('')
    setBusy(true)
    try {
      const started = await window.api.startTranslation({
        sessionId: video.sessionId,
        streamIndex: selectedStream,
        targetLanguage,
        outputId: output.outputId
      })
      jobIdRef.current = started.jobId
      setJobId(started.jobId)
      setJob(
        lastEvents.current.get(started.jobId) ?? {
          jobId: started.jobId,
          phase: 'extracting',
          percent: 0
        }
      )
    } catch (error) {
      setBusy(false)
      setWorkflowError(error instanceof Error ? error.message : 'Could not start translation.')
    }
  }

  return (
    <main className="welcome">
      <p className="eyebrow">TRANSCRIPT WORKSPACE</p>
      <h1>Transcript Translator</h1>
      <p className="description">
        Your desktop workspace for translating video transcripts starts here.
      </p>
      <section className="connections" aria-labelledby="connections-heading">
        <div className="connections-heading">
          <div>
            <h2 id="connections-heading">Service connections</h2>
            <p>Connection details are loaded from your .env file.</p>
          </div>
          <button type="button" onClick={() => void checkConnections()} disabled={checking}>
            {checking ? 'Checking…' : 'Check connections'}
          </button>
        </div>
        <ul className="connection-list">
          {statuses.map(({ service, state, message }) => (
            <li className="connection-row" key={service}>
              <span className={`connection-indicator ${state}`} aria-hidden="true" />
              <span className="connection-name">{serviceNames[service]}</span>
              <span className="connection-message">{message}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="video-workflow" aria-labelledby="video-heading">
        <div className="workflow-title">
          <div>
            <h2 id="video-heading">Translate one video</h2>
            <p>Choose a video with an existing text subtitle track.</p>
          </div>
          <button type="button" onClick={() => void selectVideo()} disabled={busy}>
            {video ? 'Choose another video' : 'Choose video'}
          </button>
        </div>
        {video && (
          <div className="video-form">
            <p className="selected-video">{video.displayName}</p>
            {!video.subtitles.some((stream) => stream.kind === 'text') ? (
              <p className="workflow-error">
                No supported text subtitle tracks were found. Bitmap subtitles such as PGS/VobSub
                are not supported yet.
              </p>
            ) : (
              <>
                <label>
                  Subtitle track
                  <select
                    value={selectedStream ?? ''}
                    onChange={(event) => setSelectedStream(Number(event.target.value))}
                  >
                    {video.subtitles.map((stream) => (
                      <option
                        key={stream.index}
                        value={stream.index}
                        disabled={stream.kind !== 'text'}
                      >
                        {stream.language ?? 'Unknown language'} · {stream.title ?? stream.codec}
                        {stream.kind !== 'text' ? ' (unsupported)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Target language
                  <input
                    value={targetLanguage}
                    onChange={(event) => {
                      setTargetLanguage(event.target.value)
                      setOutput(null)
                    }}
                    placeholder="e.g. Vietnamese"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void chooseOutput()}
                  disabled={!targetLanguage.trim() || busy}
                >
                  {output?.outputName ?? 'Choose output file'}
                </button>
                {output && (
                  <label className="privacy-consent">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                    Send subtitle text to 9router for translation. The video and audio stay on this
                    computer.
                  </label>
                )}
                <div className="workflow-actions">
                  <button
                    type="button"
                    onClick={() => void startTranslation()}
                    disabled={!output || !consent || busy}
                  >
                    Translate video
                  </button>
                  {busy && jobId && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => void window.api.cancelTranslation(jobId)}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        {job && (
          <p className="job-status">
            {job.phase === 'completed'
              ? `Completed: ${job.outputName}`
              : `Status: ${job.phase}${job.percent ? ` (${job.percent}%)` : ''}`}
          </p>
        )}
        {job?.phase === 'completed' && (
          <button type="button" onClick={() => void window.api.openOutput(job.jobId)}>
            Reveal output
          </button>
        )}
        {workflowError && (
          <p className="workflow-error" role="alert">
            {workflowError}
          </p>
        )}
      </section>
    </main>
  )
}

export default App
