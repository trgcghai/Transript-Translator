import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ConnectionService,
  ConnectionSettings,
  ConnectionStatus
} from '../../../shared/connection-types'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@renderer/components/ui/card'
import { Field, FieldGroup, FieldLabel } from '@renderer/components/ui/field'
import { Input } from '@renderer/components/ui/input'
import { RefreshCw } from 'lucide-react'

interface SettingDefinition {
  key: keyof ConnectionSettings
  label: string
  placeholder: string
  secret?: boolean
}

interface ConnectionGroup {
  service: ConnectionService
  name: string
  primary: SettingDefinition
  fields: SettingDefinition[]
}

const connectionGroups: ConnectionGroup[] = [
  {
    service: 'postgres',
    name: 'PostgreSQL',
    primary: {
      key: 'databaseUrl',
      label: 'Connection URL',
      placeholder: 'postgresql://user:password@host:5432/database',
      secret: true
    },
    fields: []
  },
  {
    service: 'qdrant',
    name: 'Qdrant',
    primary: {
      key: 'qdrantUrl',
      label: 'URL',
      placeholder: 'https://your-cluster.example'
    },
    fields: [
      { key: 'qdrantApiKey', label: 'API key', placeholder: 'API key', secret: true },
      {
        key: 'qdrantCollection',
        label: 'Collection',
        placeholder: 'transcript_translator_knowledge_v1'
      }
    ]
  },
  {
    service: 'ninerouter',
    name: '9router',
    primary: {
      key: 'ninerouterBaseUrl',
      label: 'Base URL',
      placeholder: 'https://your-router.example/v1'
    },
    fields: [
      { key: 'ninerouterApiKey', label: 'API key', placeholder: 'API key', secret: true },
      {
        key: 'ninerouterModel',
        label: 'Translation model',
        placeholder: 'Model name'
      },
      {
        key: 'ninerouterSttModel',
        label: 'Speech transcription model',
        placeholder: 'Model name'
      },
      {
        key: 'ninerouterEmbeddingModel',
        label: 'Embedding model',
        placeholder: 'Model name'
      },
      {
        key: 'ninerouterModelsPath',
        label: 'Models check path',
        placeholder: '/v1/models'
      }
    ]
  }
]

const connectionStateLabels = {
  'not-checked': 'Not checked',
  checking: 'Checking…',
  connected: 'Connected',
  'not-configured': 'Not configured',
  error: 'Connection failed'
} as const

const initialStatuses: Record<ConnectionService, ConnectionStatus> = {
  postgres: { service: 'postgres', state: 'not-checked', message: 'Not checked yet.' },
  qdrant: { service: 'qdrant', state: 'not-checked', message: 'Not checked yet.' },
  ninerouter: { service: 'ninerouter', state: 'not-checked', message: 'Not checked yet.' }
}

type SaveState = 'loading' | 'saved' | 'pending' | 'saving' | 'error'
type MediaState = 'checking' | 'available' | 'missing' | 'error'

interface MediaToolsStatus {
  ffmpeg: boolean
  ffprobe: boolean
  message?: string
}

function ConnectionStatusBadge({ status }: { status: ConnectionStatus }): React.JSX.Element {
  const variant =
    status.state === 'error'
      ? 'destructive'
      : status.state === 'connected'
        ? 'secondary'
        : 'outline'

  return <Badge variant={variant}>{connectionStateLabels[status.state]}</Badge>
}

function ConnectionSettingField({
  definition,
  value,
  revealed,
  disabled,
  onChange,
  onToggleReveal
}: {
  definition: SettingDefinition
  value: string
  revealed: boolean
  disabled: boolean
  onChange: (value: string) => void
  onToggleReveal: () => void
}): React.JSX.Element {
  const id = `connection-${definition.key}`
  return (
    <Field className="min-w-0 flex-1">
      <FieldLabel htmlFor={id}>{definition.label}</FieldLabel>
      <div className="flex min-w-0 items-center gap-2">
        <Input
          id={id}
          name={definition.key}
          type={definition.secret && !revealed ? 'password' : 'text'}
          value={value}
          placeholder={definition.placeholder}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1"
        />
        {definition.secret && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`${revealed ? 'Hide' : 'Show'} ${definition.label}`}
            aria-pressed={revealed}
            disabled={disabled}
            onClick={onToggleReveal}
          >
            {revealed ? 'Hide' : 'Show'}
          </Button>
        )}
      </div>
    </Field>
  )
}

export function ConnectionsTab(): React.JSX.Element {
  const [draft, setDraft] = useState<ConnectionSettings>({ ...emptyConnectionSettings })
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('loading')
  const [saveError, setSaveError] = useState('')
  const [statuses, setStatuses] = useState(initialStatuses)
  const [checkingServices, setCheckingServices] = useState<ConnectionService[]>([])
  const [checkingAll, setCheckingAll] = useState(false)
  const [revealed, setRevealed] = useState<Partial<Record<keyof ConnectionSettings, boolean>>>({})
  const [mediaState, setMediaState] = useState<MediaState>('checking')
  const [mediaResult, setMediaResult] = useState<MediaToolsStatus | null>(null)
  const [mediaMessage, setMediaMessage] = useState('Checking FFmpeg and FFprobe…')
  const [mediaActionError, setMediaActionError] = useState('')
  const saveQueue = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    let active = true
    void window.api
      .getConnectionSettings()
      .then((settings) => {
        if (!active) return
        setDraft(settings)
        setSaveState('saved')
      })
      .catch((error: unknown) => {
        if (!active) return
        const message =
          error instanceof Error ? error.message : 'Could not load encrypted connection settings.'
        setLoadError(message)
        setSaveError(message)
        setSaveState('error')
      })
      .finally(() => {
        if (active) setLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!loaded || !dirty || loadError) return
    let active = true
    const timer = window.setTimeout(() => {
      setSaveState('saving')
      setSaveError('')
      const save = saveQueue.current.then(() => window.api.saveConnectionSettings(draft))
      saveQueue.current = save.catch(() => undefined)
      void save
        .then(() => {
          if (!active) return
          setDirty(false)
          setSaveState('saved')
        })
        .catch((error: unknown) => {
          if (!active) return
          const message =
            error instanceof Error ? error.message : 'Could not save connection settings.'
          setSaveError(message)
          setSaveState('error')
        })
    }, 500)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [draft, dirty, loaded, loadError])

  const checkMediaTools = useCallback(async (): Promise<void> => {
    setMediaState('checking')
    setMediaMessage('Checking FFmpeg and FFprobe…')
    setMediaActionError('')
    try {
      const result = await window.api.checkMediaTools()
      setMediaResult(result)
      setMediaState(result.ffmpeg && result.ffprobe ? 'available' : 'missing')
      setMediaMessage(result.message ?? 'FFmpeg and FFprobe are available.')
    } catch (error) {
      setMediaResult(null)
      setMediaState('error')
      setMediaMessage(
        error instanceof Error ? error.message : 'Could not check FFmpeg and FFprobe.'
      )
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void checkMediaTools(), 0)
    return () => window.clearTimeout(timer)
  }, [checkMediaTools])

  function updateSetting(key: keyof ConnectionSettings, value: string): void {
    setDraft((current) => ({ ...current, [key]: value }))
    setDirty(true)
    setSaveState('pending')
    setSaveError('')
  }

  function toggleReveal(key: keyof ConnectionSettings): void {
    setRevealed((current) => ({ ...current, [key]: !current[key] }))
  }

  async function checkConnection(service: ConnectionService): Promise<void> {
    setCheckingServices((current) => (current.includes(service) ? current : [...current, service]))
    setStatuses((current) => ({
      ...current,
      [service]: { service, state: 'checking', message: 'Checking connection…' }
    }))
    try {
      const status = await window.api.checkConnection(service, draft)
      setStatuses((current) => ({ ...current, [service]: status }))
    } catch {
      setStatuses((current) => ({
        ...current,
        [service]: { service, state: 'error', message: 'Connection check failed.' }
      }))
    } finally {
      setCheckingServices((current) => current.filter((item) => item !== service))
    }
  }

  async function checkAllConnections(): Promise<void> {
    setCheckingAll(true)
    setCheckingServices(['postgres', 'qdrant', 'ninerouter'])
    setStatuses({
      postgres: { service: 'postgres', state: 'checking', message: 'Checking connection…' },
      qdrant: { service: 'qdrant', state: 'checking', message: 'Checking connection…' },
      ninerouter: { service: 'ninerouter', state: 'checking', message: 'Checking connection…' }
    })

    const [connectionResult] = await Promise.allSettled([
      window.api.checkAllConnections(draft),
      checkMediaTools()
    ])
    if (connectionResult.status === 'fulfilled') {
      setStatuses(
        connectionResult.value.reduce(
          (current, status) => ({ ...current, [status.service]: status }),
          { ...initialStatuses }
        )
      )
    } else {
      setStatuses({
        postgres: { service: 'postgres', state: 'error', message: 'Connection check failed.' },
        qdrant: { service: 'qdrant', state: 'error', message: 'Connection check failed.' },
        ninerouter: { service: 'ninerouter', state: 'error', message: 'Connection check failed.' }
      })
    }
    setCheckingServices([])
    setCheckingAll(false)
  }

  async function openDownloadPage(): Promise<void> {
    setMediaActionError('')
    try {
      await window.api.openFfmpegDownloadPage()
    } catch {
      setMediaActionError('Could not open the FFmpeg download page.')
    }
  }

  const disabled = !loaded || Boolean(loadError)
  const saveLabel: Record<SaveState, string> = {
    loading: 'Loading settings…',
    saved: 'Saved',
    pending: 'Changes will save automatically',
    saving: 'Saving…',
    error: 'Could not save'
  }
  const mediaBadgeLabel =
    mediaState === 'available'
      ? 'Available'
      : mediaState === 'missing'
        ? 'Install required'
        : mediaState === 'checking'
          ? 'Checking…'
          : 'Could not check'
  const mediaNeedsInstall = mediaResult !== null && (!mediaResult.ffmpeg || !mediaResult.ffprobe)

  return (
    <div className="mx-auto grid w-full max-w-5xl min-w-0 content-start gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Connections</h1>
          <p className="text-sm text-muted-foreground">
            Settings are encrypted in app data and are not imported from .env.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p
            className={
              saveState === 'error' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'
            }
            role={saveState === 'error' ? 'alert' : 'status'}
            aria-live="polite"
          >
            {saveLabel[saveState]}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void checkAllConnections()}
            disabled={disabled || checkingAll || checkingServices.length > 0}
          >
            {checkingAll && <RefreshCw data-icon="inline-start" className="animate-spin" />}
            {checkingAll ? 'Checking…' : 'Check all'}
          </Button>
        </div>
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertTitle>Settings could not be loaded</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}
      {saveError && !loadError && (
        <p className="break-words text-sm text-destructive" role="alert">
          {saveError}
        </p>
      )}

      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        {connectionGroups.map(({ service, name, primary, fields }) => {
          const status = statuses[service]
          const isChecking = checkingServices.includes(service)
          return (
            <Card className="min-w-0" key={service} aria-labelledby={`${service}-heading`}>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle id={`${service}-heading`} className="min-w-0 break-words">
                  {name}
                </CardTitle>
                <ConnectionStatusBadge status={status} />
              </CardHeader>
              <CardContent className="grid min-w-0 gap-4">
                <FieldGroup className="grid min-w-0 gap-4">
                  <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                    <ConnectionSettingField
                      definition={primary}
                      value={draft[primary.key]}
                      revealed={Boolean(revealed[primary.key])}
                      disabled={disabled}
                      onChange={(value) => updateSetting(primary.key, value)}
                      onToggleReveal={() => toggleReveal(primary.key)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={disabled || isChecking || checkingAll}
                        onClick={() => void checkConnection(service)}
                      >
                        {isChecking && (
                          <RefreshCw data-icon="inline-start" className="animate-spin" />
                        )}
                        Check
                      </Button>
                    </div>
                  </div>
                  {fields.map((definition) => (
                    <ConnectionSettingField
                      key={definition.key}
                      definition={definition}
                      value={draft[definition.key]}
                      revealed={Boolean(revealed[definition.key])}
                      disabled={disabled}
                      onChange={(value) => updateSetting(definition.key, value)}
                      onToggleReveal={() => toggleReveal(definition.key)}
                    />
                  ))}
                </FieldGroup>
                <p className="break-words text-sm text-muted-foreground" role="status">
                  {status.message}
                </p>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <Card className="min-w-0" aria-labelledby="media-heading">
        <CardHeader>
          <CardTitle id="media-heading">FFmpeg and FFprobe</CardTitle>
          <CardDescription className="break-words">{mediaMessage}</CardDescription>
        </CardHeader>
        <CardContent className="grid min-w-0 gap-3">
          {mediaActionError && (
            <p className="break-words text-sm text-destructive" role="alert">
              {mediaActionError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                mediaState === 'available'
                  ? 'secondary'
                  : mediaState === 'error'
                    ? 'destructive'
                    : 'outline'
              }
            >
              {mediaBadgeLabel}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void checkMediaTools()}
              disabled={mediaState === 'checking'}
            >
              Check
            </Button>
            {mediaNeedsInstall && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void openDownloadPage()}
              >
                Download FFmpeg
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
