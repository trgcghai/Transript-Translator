import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import { ConnectionsTab } from './connections-tab'

vi.mock('@renderer/hooks/use-connections', () => ({
  useConnections: () => ({
    draft: emptyConnectionSettings,
    loadError: '',
    saveError: '',
    statuses: {
      qdrant: { service: 'qdrant', state: 'not-checked', message: '' },
      ninerouter: { service: 'ninerouter', state: 'not-checked', message: '' }
    },
    checkingServices: [],
    checkingAll: false,
    revealed: {},
    mediaState: 'available',
    mediaMessage: 'FFmpeg and FFprobe are available.',
    mediaActionError: '',
    disabled: false,
    mediaBadgeLabel: 'Available',
    mediaNeedsInstall: false,
    updateSetting: () => {},
    toggleReveal: () => {},
    checkAllConnections: async () => {},
    checkMediaTools: async () => {},
    openDownloadPage: async () => {}
  })
}))

describe('ConnectionsTab', () => {
  it('renders Qdrant and 9router without PostgreSQL', () => {
    const markup = renderToStaticMarkup(createElement(ConnectionsTab))

    expect(markup).toContain('Qdrant')
    expect(markup).toContain('9router')
    expect(markup).not.toContain('PostgreSQL')
  })
})
