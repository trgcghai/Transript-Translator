import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import { normalizeConnectionSettings } from '../config'

describe('normalizeConnectionSettings', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('uses only supplied settings and applies optional defaults', () => {
    vi.stubEnv('NINEROUTER_API_KEY', 'env-secret')

    const result = normalizeConnectionSettings(emptyConnectionSettings)

    expect(result.config.ninerouterApiKey).toBeUndefined()
    expect(result.config.qdrantCollection).toBe('transcript_translator_knowledge_v1')
    expect(result.config.ninerouterModelsPath).toBe('/v1/models')
    expect(result.issues).toEqual({ qdrant: 'missing', ninerouter: 'missing' })
  })

  it('trims and validates explicitly supplied service settings', () => {
    const result = normalizeConnectionSettings({
      ...emptyConnectionSettings,
      qdrantUrl: ' http://localhost:6333 ',
      qdrantCollection: ' library ',
      ninerouterBaseUrl: ' https://router.example/v1 ',
      ninerouterApiKey: ' router-key ',
      ninerouterModel: ' translation-model ',
      ninerouterSttModel: ' speech-model ',
      ninerouterEmbeddingModel: ' embedding-model '
    })

    expect(result.config.qdrantUrl).toBe('http://localhost:6333')
    expect(result.config.qdrantCollection).toBe('library')
    expect(result.config.ninerouterBaseUrl).toBe('https://router.example/v1')
    expect(result.config.ninerouterApiKey).toBe('router-key')
    expect(result.config.ninerouterModel).toBe('translation-model')
    expect(result.config.ninerouterSttModel).toBe('speech-model')
    expect(result.config.ninerouterEmbeddingModel).toBe('embedding-model')
    expect(result.issues).toEqual({})
  })

  it('marks invalid URLs without including their values in issues', () => {
    const result = normalizeConnectionSettings({
      ...emptyConnectionSettings,
      qdrantUrl: 'file:///tmp/qdrant',
      ninerouterBaseUrl: 'javascript:alert(1)',
      ninerouterApiKey: 'router-key'
    })

    expect(result.issues).toEqual({
      qdrant: 'invalid',
      ninerouter: 'invalid'
    })
  })
})
