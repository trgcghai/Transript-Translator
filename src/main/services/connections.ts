import { QdrantClient } from '@qdrant/js-client-rest'
import { Pool } from 'pg'
import type {
  ConnectionSettings,
  ConnectionService,
  ConnectionStatus
} from '../../shared/connection-types'
import { normalizeConnectionSettings } from './config'
import type { ServiceConfigResult } from './config'

const services: ConnectionService[] = ['postgres', 'qdrant', 'ninerouter']
const timeoutMs = 8000

interface CheckPool {
  query(statement: string): Promise<unknown>
  end(): Promise<void>
}

interface CheckQdrantClient {
  getCollections(): Promise<unknown>
}

export interface ConnectionCheckDependencies {
  createPostgresPool(connectionString: string): CheckPool
  createQdrantClient(url: string, apiKey?: string): CheckQdrantClient
  fetch: typeof fetch
}

function createQdrantClient(url: string, apiKey?: string): QdrantClient {
  const qdrantEndpoint = new URL(url)
  return new QdrantClient({
    url: qdrantEndpoint.origin,
    prefix: qdrantEndpoint.pathname === '/' ? undefined : qdrantEndpoint.pathname,
    apiKey,
    timeout: timeoutMs,
    checkCompatibility: false
  })
}

const defaultCheckDependencies: ConnectionCheckDependencies = {
  createPostgresPool: (connectionString) =>
    new Pool({
      connectionString,
      connectionTimeoutMillis: timeoutMs,
      query_timeout: timeoutMs
    }),
  createQdrantClient,
  fetch: (input, init) => fetch(input, init)
}

export class ConnectionManager {
  private readonly postgresPool: Pool | undefined
  private readonly qdrantClient: QdrantClient | undefined

  constructor(
    result: ServiceConfigResult,
    private readonly checkDependencies: ConnectionCheckDependencies = defaultCheckDependencies
  ) {
    const { config, issues } = result
    if (!issues.postgres && config.databaseUrl) {
      this.postgresPool = new Pool({
        connectionString: config.databaseUrl,
        connectionTimeoutMillis: timeoutMs,
        query_timeout: timeoutMs
      })
    }
    if (!issues.qdrant && config.qdrantUrl) {
      this.qdrantClient = createQdrantClient(config.qdrantUrl, config.qdrantApiKey)
    }
  }

  async checkAll(settings: ConnectionSettings): Promise<ConnectionStatus[]> {
    return Promise.all(services.map((service) => this.check(service, settings)))
  }

  async close(): Promise<void> {
    await this.postgresPool?.end()
  }

  getQdrantClient(): QdrantClient | undefined {
    return this.qdrantClient
  }

  async check(service: ConnectionService, settings: ConnectionSettings): Promise<ConnectionStatus> {
    const { config, issues } = normalizeConnectionSettings(settings)
    const issue = issues[service]
    if (issue) {
      return {
        service,
        state: issue === 'missing' ? 'not-configured' : 'error',
        message: issue === 'missing' ? 'Configuration is missing.' : 'Configuration is invalid.'
      }
    }

    try {
      if (service === 'postgres') {
        const pool = this.checkDependencies.createPostgresPool(config.databaseUrl!)
        try {
          await pool.query('SELECT 1')
        } finally {
          await pool.end()
        }
      } else if (service === 'qdrant') {
        const client = this.checkDependencies.createQdrantClient(
          config.qdrantUrl!,
          config.qdrantApiKey
        )
        await client.getCollections()
      } else {
        const base = config.ninerouterBaseUrl!.replace(/\/+$/, '')
        const path = config.ninerouterModelsPath!.startsWith('/')
          ? config.ninerouterModelsPath!
          : `/${config.ninerouterModelsPath}`
        const response = await this.checkDependencies.fetch(new URL(path, base), {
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
