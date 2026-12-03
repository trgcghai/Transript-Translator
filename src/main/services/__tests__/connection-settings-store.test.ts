import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConnectionSettingsStore } from '../connection-settings-store'

const settings = {
  qdrantUrl: 'http://localhost:6333',
  qdrantApiKey: 'qdrant-secret',
  qdrantCollection: 'transcript_translator_knowledge_v1',
  ninerouterBaseUrl: 'https://router.example/v1',
  ninerouterApiKey: 'router-secret',
  ninerouterModel: 'translation-model',
  ninerouterSttModel: 'speech-model',
  ninerouterEmbeddingModel: 'embedding-model',
  ninerouterModelsPath: '/v1/models'
}

const emptySettings = {
  qdrantUrl: '',
  qdrantApiKey: '',
  qdrantCollection: '',
  ninerouterBaseUrl: '',
  ninerouterApiKey: '',
  ninerouterModel: '',
  ninerouterSttModel: '',
  ninerouterEmbeddingModel: '',
  ninerouterModelsPath: ''
}

describe('ConnectionSettingsStore', () => {
  const directories: string[] = []

  afterEach(async () => {
    await Promise.all(
      directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
    )
  })

  async function createStore(encryptionAvailable = true) {
    const directory = await mkdtemp(join(tmpdir(), 'connection-settings-'))
    directories.push(directory)

    return {
      directory,
      store: new ConnectionSettingsStore(directory, {
        isEncryptionAvailable: () => encryptionAvailable,
        encryptString: (value) => Buffer.from(Buffer.from(value).toString('base64')),
        decryptString: (value) => Buffer.from(value.toString(), 'base64').toString()
      })
    }
  }

  it('stores and restores settings through safeStorage', async () => {
    const { directory, store } = await createStore()

    await store.save(settings)
    await expect(store.load()).resolves.toEqual(settings)

    const encrypted = await readFile(join(directory, 'connections.enc'))
    expect(encrypted.toString('utf8')).not.toContain(settings.ninerouterApiKey)
    expect(encrypted.toString('utf8')).not.toContain('password')
  })

  it('returns empty settings when no encrypted file exists', async () => {
    const { store } = await createStore()

    await expect(store.load()).resolves.toEqual(emptySettings)
  })

  it('discards legacy PostgreSQL settings and persists the migrated settings', async () => {
    const { directory, store } = await createStore()
    const legacy = {
      ...settings,
      databaseUrl: 'postgresql://user:password@localhost:5432/transcript_translator'
    }
    const encryptedLegacy = Buffer.from(Buffer.from(JSON.stringify(legacy)).toString('base64'))
    await writeFile(join(directory, 'connections.enc'), encryptedLegacy)

    const loaded = await store.load()

    expect(loaded).not.toHaveProperty('databaseUrl')
    const persisted = await readFile(join(directory, 'connections.enc'))
    const decoded = Buffer.from(persisted.toString(), 'base64').toString()
    expect(decoded).not.toContain('databaseUrl')
    expect(decoded).not.toContain('postgresql://')
    expect(JSON.parse(decoded)).toMatchObject({
      qdrantUrl: settings.qdrantUrl,
      ninerouterApiKey: settings.ninerouterApiKey
    })
  })

  it('refuses to save when safeStorage is unavailable', async () => {
    const { store } = await createStore(false)

    await expect(store.save(settings)).rejects.toThrow(/secure storage/i)
  })
})
