import type { ConnectionSettings, ConnectionService } from '../../shared/connection-types'

export interface ServiceConfig {
  databaseUrl?: string
  qdrantUrl?: string
  qdrantApiKey?: string
  ninerouterBaseUrl?: string
  ninerouterApiKey?: string
  ninerouterModel?: string
  ninerouterSttModel?: string
  ninerouterEmbeddingModel?: string
  ninerouterModelsPath?: string
  qdrantCollection: string
}

export interface ServiceConfigResult {
  config: ServiceConfig
  issues: Partial<Record<ConnectionService, 'missing' | 'invalid'>>
}

function isUrl(value: string | undefined, protocols: string[]): value is string {
  if (!value) return false
  try {
    return protocols.includes(new URL(value).protocol)
  } catch {
    return false
  }
}

function optionalValue(value: string): string | undefined {
  return value.trim() || undefined
}

export function normalizeConnectionSettings(settings: ConnectionSettings): ServiceConfigResult {
  const databaseUrl = optionalValue(settings.databaseUrl)
  const qdrantUrl = optionalValue(settings.qdrantUrl)
  const ninerouterBaseUrl = optionalValue(settings.ninerouterBaseUrl)
  const config: ServiceConfig = {
    databaseUrl,
    qdrantUrl,
    qdrantApiKey: optionalValue(settings.qdrantApiKey),
    ninerouterBaseUrl,
    ninerouterApiKey: optionalValue(settings.ninerouterApiKey),
    ninerouterModel: optionalValue(settings.ninerouterModel),
    ninerouterSttModel: optionalValue(settings.ninerouterSttModel),
    ninerouterEmbeddingModel: optionalValue(settings.ninerouterEmbeddingModel),
    ninerouterModelsPath: optionalValue(settings.ninerouterModelsPath) || '/v1/models',
    qdrantCollection:
      optionalValue(settings.qdrantCollection) || 'transcript_translator_knowledge_v1'
  }
  const issues: ServiceConfigResult['issues'] = {}

  if (!databaseUrl) issues.postgres = 'missing'
  else if (!isUrl(databaseUrl, ['postgres:', 'postgresql:'])) issues.postgres = 'invalid'

  if (!qdrantUrl) issues.qdrant = 'missing'
  else if (!isUrl(qdrantUrl, ['http:', 'https:'])) issues.qdrant = 'invalid'

  if (!ninerouterBaseUrl || !config.ninerouterApiKey) issues.ninerouter = 'missing'
  else if (!isUrl(ninerouterBaseUrl, ['http:', 'https:'])) issues.ninerouter = 'invalid'

  return { config, issues }
}
