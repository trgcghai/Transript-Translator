import type {
  ConnectionService,
  ConnectionSettings,
  ConnectionStatus
} from '../../../../shared/connection-types'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import { FieldGroup } from '@renderer/components/ui/field'
import { RefreshCw } from 'lucide-react'
import { cn } from 'cn'
import { ConnectionSettingField, type SettingDefinition } from './connection-setting-field'

export interface ConnectionGroup {
  service: ConnectionService
  name: string
  primary: SettingDefinition
  fields: SettingDefinition[]
}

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

export function ServiceConnectionCard({
  group: { service, name, primary, fields },
  status,
  isChecking,
  checkingAll,
  draft,
  revealed,
  disabled,
  onUpdateSetting,
  onToggleReveal,
  onCheckConnection
}: {
  group: ConnectionGroup
  status: ConnectionStatus
  isChecking: boolean
  checkingAll: boolean
  draft: ConnectionSettings
  revealed: Partial<Record<keyof ConnectionSettings, boolean>>
  disabled: boolean
  onUpdateSetting: (key: keyof ConnectionSettings, value: string) => void
  onToggleReveal: (key: keyof ConnectionSettings) => void
  onCheckConnection: (service: ConnectionService) => void
}): React.JSX.Element {
  return (
    <Card
      className={cn('min-w-0', service === 'ninerouter' && 'lg:col-span-2')}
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
              onChange={(value) => onUpdateSetting(primary.key, value)}
              onToggleReveal={() => onToggleReveal(primary.key)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled || isChecking || checkingAll}
                onClick={() => onCheckConnection(service)}
              >
                {isChecking && <RefreshCw data-icon="inline-start" className="animate-spin" />}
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
              onChange={(value) => onUpdateSetting(definition.key, value)}
              onToggleReveal={() => onToggleReveal(definition.key)}
            />
          ))}
        </FieldGroup>
      </CardContent>
    </Card>
  )
}
