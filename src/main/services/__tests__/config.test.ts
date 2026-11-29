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
})
