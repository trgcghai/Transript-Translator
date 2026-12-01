import type { ConnectionSettings } from '../../../../shared/connection-types'
import { Button } from '@renderer/components/ui/button'
import { Field, FieldLabel } from '@renderer/components/ui/field'
import { Input } from '@renderer/components/ui/input'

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
