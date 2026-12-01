import { createServer } from 'node:http'

interface SubmittedCue {
  id: number
  text: string
}

interface ChatRequest {
  messages: Array<{ role: string; content: string }>
}

export interface Mock9router {
  baseUrl: string
  close(): Promise<void>
}

export async function startMock9router(): Promise<Mock9router> {
  const server = createServer((request, response) => {
    void (async () => {
      if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
        response.writeHead(404).end()
        return
      }

      const chunks: Buffer[] = []
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as ChatRequest
      const userContent = body.messages.find((message) => message.role === 'user')?.content
      if (!userContent) throw new Error('Mock 9router received no user message.')
      const cues = JSON.parse(userContent) as SubmittedCue[]
      const content = JSON.stringify({
        translations: cues.map(({ id, text }) => ({ id, text: `e2e translated ${text}` }))
      })
      response
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ choices: [{ message: { content } }] }))
    })().catch((error: unknown) => {
      console.error('Mock 9router request failed:', error)
      if (!response.headersSent) response.writeHead(500)
      response.end()
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
    throw new Error('Mock 9router did not bind to a TCP port.')
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  }
}
