import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import { _electron as electron } from 'playwright'
import type { ElectronApplication } from 'playwright'
import { launchTestApp } from './support/electron-app'
import { createSubtitleVideoFixture } from './support/media-fixture'
import { startMock9router } from './support/mock-9router'
import type { Mock9router } from './support/mock-9router'

const execFileAsync = promisify(execFile)

test('opens the Translate screen in Electron', async () => {
  const userDataPath = await mkdtemp(join(tmpdir(), 'transcript-e2e-user-'))
  let app: Awaited<ReturnType<typeof electron.launch>> | undefined
  try {
    app = await electron.launch({
      args: [`--user-data-dir=${userDataPath}`, process.cwd()]
    })
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'Translate one video' })).toBeVisible()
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

test('serves deterministic transcriptions from loopback', async () => {
  const mock = await startMock9router()
  try {
    const form = new FormData()
    form.set('model', 'e2e-stt-model')
    form.set('language', 'ja')
    form.set('response_format', 'srt')
    form.set('file', new Blob(['fake audio'], { type: 'audio/mpeg' }), 'audio.mp3')
    const response = await fetch(`${mock.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      body: form
    })

    expect(response.ok).toBe(true)
    expect(await response.text()).toContain('こんにちは')
    expect(mock.transcriptionRequests).toEqual([
      { model: 'e2e-stt-model', language: 'ja', responseFormat: 'srt', hasAudioFile: true }
    ])
    expect(mock.chatRequests).toEqual([])
  } finally {
    await mock.close()
  }
})

test('translates an embedded subtitle and writes it to a new video', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-run-'))
  let app: ElectronApplication | undefined
  let mock: Mock9router | undefined
  try {
    const fixture = await createSubtitleVideoFixture(root)
    mock = await startMock9router()
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: fixture.inputPath,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'Translate one video' })).toBeVisible()

    await page.getByRole('tab', { name: 'Connections' }).click()
    const routerCard = page.locator('[aria-labelledby="ninerouter-heading"]')
    await routerCard.getByLabel('Base URL').fill(mock.baseUrl)
    await routerCard.getByPlaceholder('API key').fill('local-e2e-only')
    await routerCard.getByLabel('Translation model').fill('e2e-model')
    await expect
      .poll(() => page.evaluate(() => window.api.getConnectionSettings()))
      .toMatchObject({
        ninerouterBaseUrl: mock.baseUrl,
        ninerouterApiKey: 'local-e2e-only',
        ninerouterModel: 'e2e-model'
      })

    await page.getByRole('tab', { name: 'Translate' }).click()
    await page.getByRole('button', { name: 'Choose video' }).click()
    await expect(page.getByLabel('Subtitle track')).toBeVisible()
    await page.getByLabel('Target language').fill('French')
    await page.getByRole('button', { name: 'Choose output file' }).click()
    await page.getByRole('checkbox', { name: /Send subtitle text/ }).check()
    await page.getByRole('button', { name: 'Translate video' }).click()
    await expect(page.getByRole('status')).toContainText('Completed: output.mkv', {
      timeout: 60_000
    })

    const { stdout: probeOutput } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type:stream_tags=title',
      '-of',
      'json',
      fixture.outputPath
    ])
    const probe = JSON.parse(probeOutput) as {
      streams: Array<{ codec_type: string; tags?: { title?: string } }>
    }
    const subtitleStreams = probe.streams.filter((stream) => stream.codec_type === 'subtitle')
    expect(subtitleStreams).toHaveLength(2)
    expect(subtitleStreams.map((stream) => stream.tags?.title)).toContain(
      'Translated subtitles (French)'
    )

    const translatedSrtPath = join(root, 'translated.srt')
    await execFileAsync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      fixture.outputPath,
      '-map',
      '0:s:1',
      '-c:s',
      'srt',
      translatedSrtPath
    ])
    expect(await readFile(translatedSrtPath, 'utf8')).toContain('e2e translated hello e2e')
  } finally {
    try {
      await app?.close()
    } finally {
      try {
        await mock?.close()
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    }
  }
})
