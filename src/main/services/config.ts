import { config as loadDotenv } from 'dotenv'
import { dirname, join } from 'path'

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
  issues: Partial<Record<'postgres' | 'qdrant' | 'ninerouter', 'missing' | 'invalid'>>
  envPath: string
}

function isUrl(value: string | undefined, protocols: string[]): value is string {
  if (!value) return false
  try {
    return protocols.includes(new URL(value).protocol)
  } catch {
    return false
  }
}

export function loadServiceConfig(
  isPackaged: boolean,
  appPath: string,
  cwd: string
): ServiceConfigResult {
  const envPath = join(isPackaged ? dirname(appPath) : cwd, '.env')
  loadDotenv({ path: envPath })

  const databaseUrl = process.env.DATABASE_URL?.trim()
  const qdrantUrl = process.env.QDRANT_URL?.trim()
  const ninerouterBaseUrl = process.env.NINEROUTER_BASE_URL?.trim()
  const config: ServiceConfig = {
    databaseUrl,
    qdrantUrl,
    qdrantApiKey: process.env.QDRANT_API_KEY?.trim() || undefined,
    ninerouterBaseUrl,
    ninerouterApiKey: process.env.NINEROUTER_API_KEY?.trim() || undefined,
    ninerouterModel: process.env.NINEROUTER_MODEL?.trim() || undefined,
    ninerouterSttModel: process.env.NINEROUTER_STT_MODEL?.trim() || undefined,
    ninerouterEmbeddingModel: process.env.NINEROUTER_EMBEDDING_MODEL?.trim() || undefined,
    ninerouterModelsPath: process.env.NINEROUTER_MODELS_PATH?.trim() || '/v1/models',
    qdrantCollection: process.env.QDRANT_COLLECTION?.trim() || 'transcript_translator_knowledge_v1'
  }
  const issues: ServiceConfigResult['issues'] = {}

  if (!databaseUrl) issues.postgres = 'missing'
  else if (!isUrl(databaseUrl, ['postgres:', 'postgresql:'])) issues.postgres = 'invalid'

  if (!qdrantUrl) issues.qdrant = 'missing'
  else if (!isUrl(qdrantUrl, ['http:', 'https:'])) issues.qdrant = 'invalid'

  if (!ninerouterBaseUrl || !config.ninerouterApiKey) issues.ninerouter = 'missing'
  else if (!isUrl(ninerouterBaseUrl, ['http:', 'https:'])) issues.ninerouter = 'invalid'

  return { config, issues, envPath }
}
