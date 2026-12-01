export interface ConnectionSettings {
  databaseUrl: string
  qdrantUrl: string
  qdrantApiKey: string
  qdrantCollection: string
  ninerouterBaseUrl: string
  ninerouterApiKey: string
  ninerouterModel: string
  ninerouterSttModel: string
  ninerouterEmbeddingModel: string
  ninerouterModelsPath: string
}

export const connectionSettingNames: (keyof ConnectionSettings)[] = [
  'databaseUrl',
  'qdrantUrl',
  'qdrantApiKey',
  'qdrantCollection',
  'ninerouterBaseUrl',
  'ninerouterApiKey',
  'ninerouterModel',
  'ninerouterSttModel',
  'ninerouterEmbeddingModel',
  'ninerouterModelsPath'
]

export const emptyConnectionSettings: ConnectionSettings = {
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

export type ConnectionService = 'postgres' | 'qdrant' | 'ninerouter'

export type ConnectionState = 'not-checked' | 'checking' | 'connected' | 'not-configured' | 'error'

export interface ConnectionStatus {
  service: ConnectionService
  state: ConnectionState
  message: string
}
