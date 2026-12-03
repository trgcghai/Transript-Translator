export interface ConnectionSettings {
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

export type ConnectionService = 'qdrant' | 'ninerouter'

export type ConnectionState = 'not-checked' | 'checking' | 'connected' | 'not-configured' | 'error'

export interface ConnectionStatus {
  service: ConnectionService
  state: ConnectionState
  message: string
}
