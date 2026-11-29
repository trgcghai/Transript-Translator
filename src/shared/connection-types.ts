export type ConnectionService = 'postgres' | 'qdrant' | 'ninerouter'

export type ConnectionState = 'not-checked' | 'connected' | 'not-configured' | 'error'

export interface ConnectionStatus {
  service: ConnectionService
  state: ConnectionState
  message: string
}
