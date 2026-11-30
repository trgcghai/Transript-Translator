import { QdrantClient } from '@qdrant/js-client-rest'
import { Pool } from 'pg'
import type { ConnectionService, ConnectionStatus } from '../../shared/connection-types'
import type { ServiceConfigResult } from './config'

const services: ConnectionService[] = ['postgres', 'qdrant', 'ninerouter']
const timeoutMs = 8000

export class ConnectionManager {
  private readonly postgresPool: Pool | undefined
  private readonly qdrantClient: QdrantClient | undefined

  constructor(private readonly result: ServiceConfigResult) {
    const { config, issues } = result
    if (!issues.postgres && config.databaseUrl) {
      this.postgresPool = new Pool({
        connectionString: config.databaseUrl,
        connectionTimeoutMillis: timeoutMs,
        query_timeout: timeoutMs
      })
    }
    if (!issues.qdrant && config.qdrantUrl) {
      const qdrantEndpoint = new URL(config.qdrantUrl)
      this.qdrantClient = new QdrantClient({
        url: qdrantEndpoint.origin,
        prefix: qdrantEndpoint.pathname === '/' ? undefined : qdrantEndpoint.pathname,
        apiKey: config.qdrantApiKey,
        timeout: timeoutMs,
        checkCompatibility: false
      })
    }
  }

  async checkAll(): Promise<ConnectionStatus[]> {
    return Promise.all(services.map((service) => this.check(service)))
  }

  async close(): Promise<void> {
    await this.postgresPool?.end()
  }

  getQdrantClient(): QdrantClient | undefined {
    return this.qdrantClient
  }

  private async check(service: ConnectionService): Promise<ConnectionStatus> {
    const issue = this.result.issues[service]
    if (issue) {
      return {
        service,
        state: issue === 'missing' ? 'not-configured' : 'error',
        message: issue === 'missing' ? 'Configuration is missing.' : 'Configuration is invalid.'
      }
    }

    try {
      if (service === 'postgres') {
        await this.postgresPool!.query('SELECT 1')
      } else if (service === 'qdrant') {
        await this.qdrantClient!.getCollections()
      } else {
        const config = this.result.config
        const base = config.ninerouterBaseUrl!.replace(/\/$/, '')
        const path = config.ninerouterModelsPath!.startsWith('/')
          ? config.ninerouterModelsPath!
          : `/${config.ninerouterModelsPath}`
        const response = await fetch(new URL(path, base), {
          headers: { Authorization: `Bearer ${config.ninerouterApiKey}` },
          signal: AbortSignal.timeout(timeoutMs)
        })
        await response.body?.cancel()
        if (!response.ok) throw new Error('non-success response')
      }
      return { service, state: 'connected', message: 'Connected.' }
    } catch {
      return {
        service,
        state: 'error',
        message: 'Could not connect. Check the service and its credentials.'
      }
    }
  }
}
