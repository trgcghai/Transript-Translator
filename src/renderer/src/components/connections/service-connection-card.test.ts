import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { emptyConnectionSettings } from '../../../../shared/connection-types'
import { ServiceConnectionCard, type ConnectionGroup } from './service-connection-card'

describe('ServiceConnectionCard', () => {
  it('does not render a per-service connection check button', () => {
    const group: ConnectionGroup = {
      service: 'postgres',
      name: 'PostgreSQL',
      primary: {
        key: 'databaseUrl',
        label: 'Connection URL',
        placeholder: 'postgresql://user:password@host:5432/database'
      },
      fields: []
    }

    const markup = renderToStaticMarkup(
      createElement(ServiceConnectionCard, {
        group,
        status: { service: 'postgres', state: 'not-checked', message: '' },
        draft: emptyConnectionSettings,
        revealed: {},
        disabled: false,
        onUpdateSetting: () => {},
        onToggleReveal: () => {}
      })
    )

    expect(markup).not.toContain('>Check</button>')
  })
})
