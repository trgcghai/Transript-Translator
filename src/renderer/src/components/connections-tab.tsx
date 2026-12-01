import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { Button } from '@renderer/components/ui/button'
import { RefreshCw } from 'lucide-react'
import { useConnections } from '@renderer/hooks/use-connections'
import { MediaToolsCard } from '@renderer/components/connections/media-tools-card'
import {
  ServiceConnectionCard,
  type ConnectionGroup
} from '@renderer/components/connections/service-connection-card'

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
        {connectionGroups.map((group) => (
          <ServiceConnectionCard
            key={group.service}
            group={group}
            status={statuses[group.service]}
            isChecking={checkingServices.includes(group.service)}
            checkingAll={checkingAll}
            draft={draft}
            revealed={revealed}
            disabled={disabled}
            onUpdateSetting={updateSetting}
            onToggleReveal={toggleReveal}
            onCheckConnection={(service) => void checkConnection(service)}
          />
        ))}
      </div>

      <MediaToolsCard
        mediaState={mediaState}
        mediaMessage={mediaMessage}
        mediaActionError={mediaActionError}
        mediaBadgeLabel={mediaBadgeLabel}
        mediaNeedsInstall={mediaNeedsInstall}
        onCheck={() => void checkMediaTools()}
        onDownload={() => void openDownloadPage()}
      />
    </div>
  )
}
