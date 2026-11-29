import type { ConnectionStatus } from '../shared/connection-types'

declare global {
  interface Window {
    api: {
      checkConnections: () => Promise<ConnectionStatus[]>
    }
  }
}

export {}
