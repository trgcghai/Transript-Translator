import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConnectionSettingsStore } from '../connection-settings-store'

const settings = {
  databaseUrl: 'postgresql://user:password@localhost:5432/transcript_translator',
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
  databaseUrl: '',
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

  it('refuses to save when safeStorage is unavailable', async () => {
    const { store } = await createStore(false)

    await expect(store.save(settings)).rejects.toThrow(/secure storage/i)
  })
})
