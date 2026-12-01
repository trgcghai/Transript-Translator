import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import { _electron as electron } from 'playwright'
import { createSubtitleVideoFixture } from './support/media-fixture'
import { startMock9router } from './support/mock-9router'

const execFileAsync = promisify(execFile)

test('opens the Translate screen in Electron', async () => {
  const userDataPath = await mkdtemp(join(tmpdir(), 'transcript-e2e-user-'))
  let app: Awaited<ReturnType<typeof electron.launch>> | undefined
  try {
    app = await electron.launch({
      args: [`--user-data-dir=${userDataPath}`, process.cwd()]
    })
    const window = await app.firstWindow()
    await expect(window.getByRole('heading', { name: 'Translate one video' })).toBeVisible()
  } finally {
    await app?.close()
    await rm(userDataPath, { recursive: true, force: true })
  }
})

test('creates a video fixture with one subtitle stream', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'transcript-e2e-media-'))
  try {
    const fixture = await createSubtitleVideoFixture(directory)
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      's',
      '-show_entries',
      'stream=codec_type',
      '-of',
      'json',
      fixture.inputPath
    ])
    const result = JSON.parse(stdout) as { streams: Array<{ codec_type: string }> }
    expect(result.streams).toEqual([{ codec_type: 'subtitle' }])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('serves deterministic translations from loopback', async () => {
  const mock = await startMock9router()
  try {
    expect(new URL(mock.baseUrl).hostname).toBe('127.0.0.1')
    const response = await fetch(`${mock.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: JSON.stringify([{ id: 1, text: 'hello e2e' }]) }]
      })
    })
    expect(response.ok).toBe(true)
    const body = (await response.json()) as {
      choices: Array<{ message: { content: string } }>
    }
    expect(JSON.parse(body.choices[0].message.content)).toEqual({
      translations: [{ id: 1, text: 'e2e translated hello e2e' }]
    })
  } finally {
    await mock.close()
  }
})
