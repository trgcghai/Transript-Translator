import { describe, expect, it, vi } from 'vitest'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import { normalizeConnectionSettings } from '../config'
import { ConnectionManager } from '../connections'

const draftSettings = {
  ...emptyConnectionSettings,
  databaseUrl: 'postgresql://db-user:db-password@localhost:5432/app',
  qdrantUrl: 'https://qdrant.example',
  qdrantApiKey: 'qdrant-secret',
  ninerouterBaseUrl: 'https://router.example/v1',
  ninerouterApiKey: 'router-secret'
}

describe('ConnectionManager', () => {
  it('checks draft settings without changing active clients and closes PostgreSQL pools', async () => {
    const query = vi.fn().mockResolvedValue(undefined)
    const end = vi.fn().mockResolvedValue(undefined)
    const getCollections = vi.fn().mockResolvedValue([])
    const createPostgresPool = vi.fn(() => ({ query, end }))
    const createQdrantClient = vi.fn(() => ({ getCollections }))
    const fetch = vi.fn(async () => new Response(null, { status: 200 }))
    const manager = new ConnectionManager(normalizeConnectionSettings(emptyConnectionSettings), {
      createPostgresPool,
      createQdrantClient,
      fetch
    })

    await expect(manager.checkAll(draftSettings)).resolves.toEqual([
      { service: 'postgres', state: 'connected', message: 'Connected.' },
      { service: 'qdrant', state: 'connected', message: 'Connected.' },
      { service: 'ninerouter', state: 'connected', message: 'Connected.' }
    ])

    expect(createPostgresPool).toHaveBeenCalledWith(draftSettings.databaseUrl)
    expect(query).toHaveBeenCalledWith('SELECT 1')
    expect(end).toHaveBeenCalledOnce()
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
      createPostgresPool: () => ({
        query: async () => {
          throw new Error('postgresql://db-user:db-password@localhost/app')
        },
        end: vi.fn().mockResolvedValue(undefined)
      }),
      createQdrantClient: () => ({
        getCollections: async () => {
          throw new Error('qdrant-secret https://qdrant.example')
        }
      }),
      fetch: async () => new Response('router-secret', { status: 500 })
    })

    const statuses = await manager.checkAll(draftSettings)

    expect(statuses.every(({ state }) => state === 'error')).toBe(true)
    expect(JSON.stringify(statuses)).not.toContain('db-password')
    expect(JSON.stringify(statuses)).not.toContain('qdrant-secret')
    expect(JSON.stringify(statuses)).not.toContain('router-secret')
    expect(JSON.stringify(statuses)).not.toContain('qdrant.example')
  })

  it('does not attempt connections when settings are missing', async () => {
    const createPostgresPool = vi.fn()
    const createQdrantClient = vi.fn()
    const fetch = vi.fn()
    const manager = new ConnectionManager(normalizeConnectionSettings(emptyConnectionSettings), {
      createPostgresPool,
      createQdrantClient,
      fetch
    })

    await expect(manager.check('postgres', emptyConnectionSettings)).resolves.toEqual({
      service: 'postgres',
      state: 'not-configured',
      message: 'Configuration is missing.'
    })
    expect(createPostgresPool).not.toHaveBeenCalled()
    expect(createQdrantClient).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })
})
