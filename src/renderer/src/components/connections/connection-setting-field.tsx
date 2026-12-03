import type { ConnectionSettings } from '../../../../shared/connection-types'
import { Button } from '@renderer/components/ui/button'
import { Field, FieldLabel } from '@renderer/components/ui/field'
import { Input } from '@renderer/components/ui/input'
import { Eye, EyeOff } from 'lucide-react'

export interface SettingDefinition {
  key: keyof ConnectionSettings
  label: string
  placeholder: string
  secret?: boolean
}

export function ConnectionSettingField({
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
            size="icon"
            aria-label={`${revealed ? 'Hide' : 'Show'} ${definition.label}`}
            aria-pressed={revealed}
            disabled={disabled}
            onClick={onToggleReveal}
          >
            {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </Button>
        )}
      </div>
    </Field>
  )
}
