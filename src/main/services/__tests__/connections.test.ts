import { describe, expect, it, vi } from 'vitest'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import { normalizeConnectionSettings } from '../config'
import { ConnectionManager } from '../connections'

const draftSettings = {
  ...emptyConnectionSettings,
  qdrantUrl: 'https://qdrant.example',
  qdrantApiKey: 'qdrant-secret',
  ninerouterBaseUrl: 'https://router.example/v1',
  ninerouterApiKey: 'router-secret'
}

describe('ConnectionManager', () => {
  it('checks draft Qdrant and 9router settings without changing active clients', async () => {
    const getCollections = vi.fn().mockResolvedValue([])
    const createQdrantClient = vi.fn(() => ({ getCollections }))
    const fetch = vi.fn(async () => new Response(null, { status: 200 }))
    const manager = new ConnectionManager(normalizeConnectionSettings(emptyConnectionSettings), {
      createQdrantClient,
      fetch
    })

    await expect(manager.checkAll(draftSettings)).resolves.toEqual([
      { service: 'qdrant', state: 'connected', message: 'Connected.' },
      { service: 'ninerouter', state: 'connected', message: 'Connected.' }
    ])

    expect(createQdrantClient).toHaveBeenCalledWith(
      draftSettings.qdrantUrl,
      draftSettings.qdrantApiKey
    )
    expect(getCollections).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledOnce()
    expect(manager.getQdrantClient()).toBeUndefined()
  })

  it('returns sanitized failures when providers reject draft checks', async () => {
    const manager = new ConnectionManager(normalizeConnectionSettings(emptyConnectionSettings), {
      createQdrantClient: () => ({
        getCollections: async () => {
          throw new Error('qdrant-secret https://qdrant.example')
        }
      }),
      fetch: async () => new Response('router-secret', { status: 500 })
    })

    const statuses = await manager.checkAll(draftSettings)

    expect(statuses.map(({ service }) => service)).toEqual(['qdrant', 'ninerouter'])
    expect(statuses.every(({ state }) => state === 'error')).toBe(true)
    expect(JSON.stringify(statuses)).not.toContain('qdrant-secret')
    expect(JSON.stringify(statuses)).not.toContain('router-secret')
    expect(JSON.stringify(statuses)).not.toContain('qdrant.example')
  })

  it('checks only Qdrant and 9router when settings are missing', async () => {
    const createQdrantClient = vi.fn()
    const fetch = vi.fn()
    const manager = new ConnectionManager(normalizeConnectionSettings(emptyConnectionSettings), {
      createQdrantClient,
      fetch
    })

    const statuses = await manager.checkAll(emptyConnectionSettings)

    expect(statuses.map(({ service }) => service)).toEqual(['qdrant', 'ninerouter'])
    expect(statuses.every(({ state }) => state === 'not-configured')).toBe(true)
    expect(createQdrantClient).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })
})
