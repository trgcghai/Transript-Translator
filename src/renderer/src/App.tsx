import { useCallback, useEffect, useRef, useState } from 'react'
import type { ConnectionService, ConnectionStatus } from '../../shared/connection-types'
import { sourceLanguageOptions } from '../../shared/video-types'
import type { KnowledgeJobEvent, KnowledgeSource } from '../../shared/knowledge-types'
import type {
  VideoJobEvent,
  VideoSessionSummary,
  VideoSourceSelection
} from '../../shared/video-types'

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
      const uploads = await Promise.all(
        selected.map(async (file) => ({
          fileName: file.name,
          bytes: new Uint8Array(await file.arrayBuffer())
        }))
      )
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
            <p>Choose a video with subtitles or an audio track to transcribe.</p>
          </div>
          <button type="button" onClick={() => void selectVideo()} disabled={busy}>
            {video ? 'Choose another video' : 'Choose video'}
          </button>
        </div>
        {video && (
          <div className="video-form">
            <p className="selected-video">{video.displayName}</p>
            {video.subtitles.some((stream) => stream.kind === 'text') ? (
              <>
                <label>
                  Subtitle track
                  <select
                    value={selectedStream ?? ''}
                    onChange={(event) => {
                      setSelectedStream(Number(event.target.value))
                      setSubtitleConsent(false)
                    }}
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
                      checked={subtitleConsent}
                      onChange={(event) => setSubtitleConsent(event.target.checked)}
                    />
                    Send subtitle text and any retrieved reference passages to 9router for
                    translation. The video and audio stay on this computer.
                  </label>
                )}
                <div className="workflow-actions">
                  <button
                    type="button"
                    onClick={() => void startTranslation()}
                    disabled={!output || !subtitleConsent || busy}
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
            ) : video.audio.length === 0 ? (
              <p className="workflow-error">
                No supported text subtitles or audio tracks were found in this video.
              </p>
            ) : (
              <>
                <p className="workflow-hint">
                  No supported text subtitle track was found. Choose the spoken audio track and
                  language for transcription.
                </p>
                <label>
                  Audio track for transcription
                  <select
                    value={selectedAudioStream ?? ''}
                    onChange={(event) => {
                      setSelectedAudioStream(Number(event.target.value))
                      setAudioConsent(false)
                    }}
                  >
                    {video.audio.map((stream) => (
                      <option key={stream.index} value={stream.index}>
                        {stream.language ?? 'Unknown language'} · {stream.title ?? stream.codec}
                        {stream.channels ? ` · ${stream.channels} channels` : ''}
                        {stream.isDefault ? ' · default' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Spoken source language
                  <select
                    value={sourceLanguage}
                    onChange={(event) => {
                      setSourceLanguage(event.target.value)
                      setAudioConsent(false)
                    }}
                  >
                    {sourceLanguageOptions.map((language) => (
                      <option key={language.code} value={language.code}>
                        {language.name}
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
                      checked={audioConsent}
                      onChange={(event) => setAudioConsent(event.target.checked)}
                    />
                    Send audio from the selected track to 9router for transcription. The temporary
                    audio file is deleted when transcription finishes. The transcript and any
                    retrieved reference passages may also be sent to 9router for translation; the
                    video stays on this computer.
                  </label>
                )}
                <div className="workflow-actions">
                  <button
                    type="button"
                    onClick={() => void startTranslation()}
                    disabled={!output || !audioConsent || busy}
                  >
                    Transcribe and translate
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
              : `Status: ${job.phase.replaceAll('-', ' ')}${job.percent ? ` (${job.percent}%)` : ''}`}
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
      <section className="reference-library" aria-labelledby="reference-library-heading">
        <div className="workflow-title">
          <div>
            <h2 id="reference-library-heading">Reference library</h2>
            <p>Index terminology and style references for better translations.</p>
          </div>
          <span className="library-count">{knowledgeSources.length} indexed</span>
        </div>
        <div
          className={`knowledge-dropzone${dropActive ? ' active' : ''}`}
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
          <p>Drop reference files here</p>
          <span>TXT, Markdown, text-based PDF, or DOCX · 25 MiB per file · 10 files per batch</span>
          <input
            ref={fileInputRef}
            className="knowledge-file-input"
            type="file"
            accept=".txt,.md,.pdf,.docx"
            multiple
            onChange={(event) => void ingestKnowledgeFiles(event.currentTarget.files ?? [])}
          />
          <button
            type="button"
            className="secondary-button"
            disabled={knowledgeBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            Choose reference files
          </button>
        </div>
        <div className="knowledge-disclosure">
          <p>
            Extracted text is sent to 9router for graph extraction and embeddings. Derived chunks,
            facts, and vectors are stored in Qdrant until you delete the indexed source. Original
            files are temporary and removed after indexing.
          </p>
          <label className="privacy-consent">
            <input
              type="checkbox"
              checked={knowledgeConsent}
              disabled={knowledgeBusy}
              onChange={(event) => setKnowledgeConsent(event.target.checked)}
            />
            I understand how reference files are processed and stored.
          </label>
        </div>
        {knowledgeBusy && (
          <p className="job-status" role="status">
            {knowledgeJobId
              ? 'Reference indexing is queued or running.'
              : 'Updating the reference library…'}
            {knowledgeJobId && (
              <button
                type="button"
                className="secondary-button knowledge-cancel"
                onClick={() => void window.api.cancelKnowledgeIngestion(knowledgeJobId)}
              >
                Cancel indexing
              </button>
            )}
          </p>
        )}
        {knowledgeEvents.length > 0 && (
          <ul className="knowledge-event-list" aria-live="polite">
            {knowledgeEvents.map((event, index) => (
              <li key={`${event.jobId}-${index}`}>
                <strong>{event.fileName}</strong>
                <span>{event.phase.replaceAll('-', ' ')}</span>
                {event.chunkCount !== undefined && <span>{event.chunkCount} chunks</span>}
                {event.factCount !== undefined && <span>{event.factCount} facts</span>}
                {event.message && <span>{event.message}</span>}
              </li>
            ))}
          </ul>
        )}
        <div className="knowledge-source-heading">
          <h3>Indexed sources</h3>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void refreshKnowledgeSources()}
            disabled={knowledgeLoading || knowledgeBusy}
          >
            {knowledgeLoading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
        {knowledgeSources.length === 0 ? (
          <p className="workflow-hint">
            {knowledgeLoading ? 'Loading sources…' : 'No indexed sources yet.'}
          </p>
        ) : (
          <ul className="knowledge-source-list">
            {knowledgeSources.map((source) => (
              <li key={source.sourceId}>
                <div>
                  <strong>{source.displayName}</strong>
                  <span>
                    {source.chunkCount} chunks · {source.factCount} graph facts
                  </span>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={knowledgeBusy}
                  onClick={() => void deleteKnowledgeSource(source)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
        {knowledgeError && (
          <p className="workflow-error" role="alert">
            {knowledgeError}
          </p>
        )}
      </section>
    </main>
  )
}

export default App
