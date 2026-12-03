import type {
  ConnectionService,
  ConnectionSettings,
  ConnectionStatus
} from '../../../../shared/connection-types'
import { Badge } from '@renderer/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card'
import { FieldGroup } from '@renderer/components/ui/field'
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
  const variant = {
    'not-checked': 'secondary',
    error: 'destructive'
  }

  const classes = {
    connected: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    checking: 'bg-primary text-black dark:bg-primary-900 dark:text-primary-300'
  }

  return (
    <Badge
      className={cn('w-fit justify-center', classes[status.state])}
      variant={variant[status.state]}
    >
      {connectionStateLabels[status.state]}
    </Badge>
  )
}

export function ServiceConnectionCard({
  group: { service, name, primary, fields },
  status,
  draft,
  revealed,
  disabled,
  onUpdateSetting,
  onToggleReveal
}: {
  group: ConnectionGroup
  status: ConnectionStatus
  draft: ConnectionSettings
  revealed: Partial<Record<keyof ConnectionSettings, boolean>>
  disabled: boolean
  onUpdateSetting: (key: keyof ConnectionSettings, value: string) => void
  onToggleReveal: (key: keyof ConnectionSettings) => void
}): React.JSX.Element {
  return (
    <Card className="min-w-0" aria-labelledby={`${service}-heading`}>
      <CardHeader className="flex justify-between items-center gap-3">
        <CardTitle id={`${service}-heading`} className="min-w-0 wrap-break-word">
          {name}
        </CardTitle>
        <ConnectionStatusBadge status={status} />
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4">
        <FieldGroup
          className={cn('grid min-w-0 gap-4', service === 'ninerouter' && 'sm:grid-cols-2')}
        >
          <div className={cn('min-w-0', service === 'ninerouter' && 'sm:col-span-2')}>
            <ConnectionSettingField
              definition={primary}
              value={draft[primary.key]}
              revealed={Boolean(revealed[primary.key])}
              disabled={disabled}
              onChange={(value) => onUpdateSetting(primary.key, value)}
              onToggleReveal={() => onToggleReveal(primary.key)}
            />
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
