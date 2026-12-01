import type {
  ConnectionService,
  ConnectionSettings,
  ConnectionStatus
} from '../../../shared/connection-types'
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
import { cn } from 'cn'
import { useConnections } from '@renderer/hooks/use-connections'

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

function ConnectionStatusBadge({ status }: { status: ConnectionStatus }): React.JSX.Element {
  const variant =
    status.state === 'connected'
      ? 'secondary'
      : status.state === 'not-checked' || status.state === 'checking'
        ? 'outline'
        : 'destructive'

  return (
    <Badge className="w-full justify-center" variant={variant}>
      {connectionStateLabels[status.state]}
    </Badge>
  )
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
  const {
    draft,
    loadError,
    saveError,
    statuses,
    checkingServices,
    checkingAll,
    revealed,
    mediaState,
    mediaMessage,
    mediaActionError,
    disabled,
    mediaBadgeLabel,
    mediaNeedsInstall,
    updateSetting,
    toggleReveal,
    checkConnection,
    checkAllConnections,
    checkMediaTools,
    openDownloadPage
  } = useConnections()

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
        <p className="wrap-break-word text-sm text-destructive" role="alert">
          {saveError}
        </p>
      )}

      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        {connectionGroups.map(({ service, name, primary, fields }) => {
          const status = statuses[service]
          const isChecking = checkingServices.includes(service)
          return (
            <Card
              className={cn('min-w-0', service === 'ninerouter' && 'lg:col-span-2')}
              key={service}
              aria-labelledby={`${service}-heading`}
            >
              <CardHeader className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3">
                <CardTitle id={`${service}-heading`} className="min-w-0 wrap-break-word">
                  {name}
                </CardTitle>
                <ConnectionStatusBadge status={status} />
              </CardHeader>
              <CardContent className="grid min-w-0 gap-4">
                <FieldGroup
                  className={cn('grid min-w-0 gap-4', service === 'ninerouter' && 'sm:grid-cols-2')}
                >
                  <div
                    className={cn(
                      'grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end',
                      service === 'ninerouter' && 'sm:col-span-2'
                    )}
                  >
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
              </CardContent>
            </Card>
          )
        })}
      </div>

      <Card className="min-w-0" aria-labelledby="media-heading">
        <CardHeader>
          <CardTitle id="media-heading">FFmpeg and FFprobe</CardTitle>
          <CardDescription className="wrap-break-word">{mediaMessage}</CardDescription>
        </CardHeader>
        <CardContent className="grid min-w-0 gap-3">
          {mediaActionError && (
            <p className="wrap-break-word text-sm text-destructive" role="alert">
              {mediaActionError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                mediaState === 'available'
                  ? 'secondary'
                  : mediaState === 'error' || mediaState === 'missing'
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
