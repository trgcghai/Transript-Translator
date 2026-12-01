import type { ReactNode } from 'react'
import { Checkbox } from '@renderer/components/ui/checkbox'
import { Field, FieldContent, FieldLabel } from '@renderer/components/ui/field'
import { Input } from '@renderer/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'

interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export function SelectField({
  id,
  name,
  label,
  value,
  options,
  onValueChange
}: {
  id: string
  name: string
  label: string
  value: string
  options: SelectOption[]
  onValueChange: (value: string) => void
}): React.JSX.Element {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger id={id} name={name} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

export function TextField({
  id,
  name,
  label,
  value,
  placeholder,
  onChange
}: {
  id: string
  name: string
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}): React.JSX.Element {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        name={name}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}

export function ConsentField({
  id,
  name,
  checked,
  disabled,
  onCheckedChange,
  children
}: {
  id: string
  name: string
  checked: boolean
  disabled?: boolean
  onCheckedChange: (checked: boolean) => void
  children: ReactNode
}): React.JSX.Element {
  return (
    <Field orientation="horizontal">
      <Checkbox
        id={id}
        name={name}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <FieldContent>
        <FieldLabel htmlFor={id}>{children}</FieldLabel>
      </FieldContent>
    </Field>
  )
}
