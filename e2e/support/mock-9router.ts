import { createServer } from 'node:http'

interface SubmittedCue {
  id: number
  text: string
}

interface ChatRequest {
  model?: string
  stream?: boolean
  messages: Array<{ role: string; content: string }>
}

interface ChatRequestRecord {
  model: string
  stream: boolean
}

interface TranscriptionRequestRecord {
  model: string
  language: string
  responseFormat: string
  hasAudioFile: boolean
}

export interface Mock9router {
  baseUrl: string
  chatRequests: ChatRequestRecord[]
  transcriptionRequests: TranscriptionRequestRecord[]
  close(): Promise<void>
}

export async function startMock9router(): Promise<Mock9router> {
  const chatRequests: ChatRequestRecord[] = []
  const transcriptionRequests: TranscriptionRequestRecord[] = []
  const server = createServer((request, response) => {
    void (async () => {
      if (request.method !== 'POST') {
        response.writeHead(404).end()
        return
      }

      if (request.url === '/v1/chat/completions') {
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
        chatRequests.push({ model: String(body.model ?? ''), stream: body.stream === true })
        response
          .writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
          .end(JSON.stringify({ choices: [{ message: { content } }] }))
        return
      }

      if (request.url !== '/v1/audio/transcriptions') {
        response.writeHead(404).end()
        return
      }

      const contentType = request.headers['content-type']
      if (!contentType?.startsWith('multipart/form-data;')) {
        response.writeHead(400).end()
        return
      }
      const chunks: Buffer[] = []
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }
      const form = await new Response(Buffer.concat(chunks), {
        headers: { 'content-type': contentType }
      }).formData()
      const file = form.get('file')
      const responseFormat = String(form.get('response_format') ?? '')
      transcriptionRequests.push({
        model: String(form.get('model') ?? ''),
        language: String(form.get('language') ?? ''),
        responseFormat,
        hasAudioFile: file instanceof Blob && file.size > 0
      })
      if (responseFormat !== 'srt') {
        response.writeHead(400, { Connection: 'close' }).end()
        return
      }
      response
        .writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
        .end(JSON.stringify({ text: '00:00 こんにちは\n00:01 さようなら' }))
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
    chatRequests,
    transcriptionRequests,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  }
}
