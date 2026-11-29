import { useState } from 'react'
import type { ConnectionService, ConnectionStatus } from '../../shared/connection-types'

const serviceNames: Record<ConnectionService, string> = {
  postgres: 'PostgreSQL',
  qdrant: 'Qdrant',
  ninerouter: '9router'
}

const initialStatuses: ConnectionStatus[] = (Object.keys(serviceNames) as ConnectionService[]).map(
  (service) => ({ service, state: 'not-checked', message: 'Not checked yet.' })
)

function App(): React.JSX.Element {
  const [statuses, setStatuses] = useState(initialStatuses)
  const [checking, setChecking] = useState(false)

  async function checkConnections(): Promise<void> {
    setChecking(true)
    try {
      setStatuses(await window.api.checkConnections())
    } catch {
      setStatuses(
        initialStatuses.map((status) => ({
          ...status,
          state: 'error',
          message: 'Connection check failed.'
        }))
      )
    } finally {
      setChecking(false)
    }
  }

  return (
    <main className="welcome">
      <p className="eyebrow">TRANSCRIPT WORKSPACE</p>
      <h1>Transcript Translator</h1>
      <p className="description">
        Your desktop workspace for translating video transcripts starts here.
      </p>
      <section className="connections" aria-labelledby="connections-heading">
        <div className="connections-heading">
          <div>
            <h2 id="connections-heading">Service connections</h2>
            <p>Connection details are loaded from your .env file.</p>
          </div>
          <button type="button" onClick={() => void checkConnections()} disabled={checking}>
            {checking ? 'Checking…' : 'Check connections'}
          </button>
        </div>
        <ul className="connection-list">
          {statuses.map(({ service, state, message }) => (
            <li className="connection-row" key={service}>
              <span className={`connection-indicator ${state}`} aria-hidden="true" />
              <span className="connection-name">{serviceNames[service]}</span>
              <span className="connection-message">{message}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

export default App
