import { describe, expect, it, vi } from 'vitest'
import { loadServiceConfig } from '../config'

describe('loadServiceConfig', () => {
  it('defaults the 9router models check to /v1/models', () => {
    vi.stubEnv('NINEROUTER_BASE_URL', 'https://router.example/v1')
    vi.stubEnv('NINEROUTER_API_KEY', 'test-key')
    vi.stubEnv('NINEROUTER_MODELS_PATH', '')

    const result = loadServiceConfig(false, '', 'F:/nonexistent-config-folder')

    expect(result.config.ninerouterModelsPath).toBe('/v1/models')
  })

  it('loads the STT model separately from the translation model', () => {
    vi.stubEnv('NINEROUTER_BASE_URL', 'https://router.example/v1')
    vi.stubEnv('NINEROUTER_API_KEY', 'test-key')
    vi.stubEnv('NINEROUTER_MODEL', 'translation-model')
    vi.stubEnv('NINEROUTER_STT_MODEL', 'transcription-model')

    const result = loadServiceConfig(false, '', 'F:/nonexistent-config-folder')

    expect(result.config.ninerouterModel).toBe('translation-model')
    expect(result.config.ninerouterSttModel).toBe('transcription-model')
  })

  it('allows subtitle translation when the STT model is missing', () => {
    vi.stubEnv('NINEROUTER_BASE_URL', 'https://router.example/v1')
    vi.stubEnv('NINEROUTER_API_KEY', 'test-key')
    vi.stubEnv('NINEROUTER_MODEL', 'translation-model')
    vi.stubEnv('NINEROUTER_STT_MODEL', '')

    const result = loadServiceConfig(false, '', 'F:/nonexistent-config-folder')

    expect(result.config.ninerouterSttModel).toBeUndefined()
    expect(result.issues.ninerouter).toBeUndefined()
  })
})
