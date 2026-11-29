# Service Connections Design

## Intent

Connect the Transcript Translator desktop app to the user's existing PostgreSQL, Qdrant, and 9router infrastructure using values supplied by a `.env` file. This establishes reliable connection clients and a way to verify each connection before application workflows depend on them.

## Goals

- Load `.env` from the repository root in development and from the directory containing the packaged app executable in production.
- Keep credentials and all service clients inside Electron's main process. The renderer receives only connection readiness, sanitized errors, and explicit operations over a narrow preload API.
- Connect to PostgreSQL, Qdrant, and 9router and provide a connection check for each service.
- Fail clearly when configuration is missing or invalid; allow the app shell to open and report which service is unavailable.
- Document the environment variables and setup in README, and provide a `.env.example` without real credentials.

## Non-goals

- Creating schemas, tables, Qdrant collections, or embedding models.
- Implementing knowledge-library ingestion/search, transcription, or translation workflows.
- Providing a UI for editing secrets or managing infrastructure.

## Constraints

- Electron uses `contextIsolation: true`, `nodeIntegration: false`, and a sandboxed renderer. Service access must not cross into the renderer as raw clients or secrets.
- The README does not identify a 9router API contract, model names, or whether it is OpenAI-compatible. The implementation should make the base URL and model configurable and use the OpenAI-compatible chat-completions interface unless the owner supplies a different contract.
- Existing package setup is pnpm with Electron Vite and TypeScript; there are no service-client dependencies yet.

## Approaches

1. **Main-process clients with a narrow preload API (recommended):** Load environment configuration at app startup, initialize PostgreSQL and Qdrant clients in the main process, and use HTTPS requests for 9router. Expose per-service check calls and sanitized results via IPC. This follows the current Electron security boundary and supports later workflows.
2. **Renderer-owned clients:** Connect directly from React. This is simpler initially but exposes credentials to the renderer and conflicts with the app's security model.
3. **Environment-only smoke script:** Verify the services outside the app. This avoids IPC/UI work but does not provide an in-app connection path for later workflows.

## Proposed configuration

- `DATABASE_URL`: PostgreSQL connection string.
- `QDRANT_URL`: Qdrant HTTP(S) endpoint.
- `QDRANT_API_KEY`: optional Qdrant API key.
- `NINEROUTER_BASE_URL`: 9router API base URL.
- `NINEROUTER_API_KEY`: 9router API key.
- `NINEROUTER_MODEL`: model identifier used for a minimal connectivity request.

The `.env.example` documents these names and placeholder values. Do not commit `.env`.

## Connection behavior

- PostgreSQL uses a pooled `pg` client; its check runs a lightweight `SELECT 1` and the pool is closed during app shutdown.
- Qdrant uses the official JavaScript client; its check requests service/collection metadata without creating or changing collections.
- 9router uses an HTTP request to its configured OpenAI-compatible endpoint. A minimal models-list request checks authentication and reachability without sending user content. If the deployed 9router does not expose that endpoint, the check should use its documented no-content equivalent.
- Status responses contain configured/connected state and a readable sanitized error, never connection strings, API keys, or raw response headers.
- Missing `.env` or individual values produce a setup status and do not prevent the main window from opening.

## Builder choices

- Use `pg`, the official `@qdrant/js-client-rest`, and Node's built-in `fetch` for 9router, avoiding an extra HTTP dependency.
- Load `.env` explicitly with `dotenv` from the mode-specific path; do not rely on the shell's current working directory.
- Start with connection checks rather than writing service-specific product workflows. The current UI is only a welcome screen, so present a compact service status view there.

## Open for implementation

- Confirm the exact 9router URL and API shape from the user's deployment or its documentation before choosing the connectivity check endpoint.
- Add a small status section to the existing welcome screen; keep secret values out of the UI.
