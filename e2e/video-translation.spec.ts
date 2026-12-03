import { execFile } from 'node:child_process'
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import { _electron as electron } from 'playwright'
import type { ElectronApplication, Page } from 'playwright'
import { launchTestApp } from './support/electron-app'
import { createAudioVideoFixture, createSubtitleVideoFixture } from './support/media-fixture'
import { startMock9router } from './support/mock-9router'
import type { Mock9router } from './support/mock-9router'

const execFileAsync = promisify(execFile)

async function configureMockRouter(page: Page, mock: Mock9router): Promise<void> {
  await page.getByRole('tab', { name: 'Connections' }).click()
  const routerCard = page.locator('[aria-labelledby="ninerouter-heading"]')
  await routerCard.getByLabel('Base URL').fill(mock.baseUrl)
  await routerCard.getByPlaceholder('API key').fill('local-e2e-only')
  await routerCard.getByLabel('Translation model').fill('e2e-model')
  await routerCard.getByLabel('Speech transcription model').fill('e2e-stt-model')
  await expect
    .poll(() => page.evaluate(() => window.api.getConnectionSettings()))
    .toMatchObject({
      ninerouterBaseUrl: mock.baseUrl,
      ninerouterApiKey: 'local-e2e-only',
      ninerouterModel: 'e2e-model',
      ninerouterSttModel: 'e2e-stt-model'
    })
}

test('opens without disclosure prompts and keeps every tab scrollable', async () => {
  const userDataPath = await mkdtemp(join(tmpdir(), 'transcript-e2e-user-'))
  let app: Awaited<ReturnType<typeof electron.launch>> | undefined
  try {
    app = await electron.launch({
      args: [`--user-data-dir=${userDataPath}`, process.cwd()]
    })
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'Translate one video' })).toBeVisible()
    await expect(page.getByRole('checkbox')).toHaveCount(0)
    const scrollViewport = page.locator('[data-slot="scroll-area-viewport"]')
    await expect(scrollViewport).toHaveCount(1)
    await expect(scrollViewport.locator('header')).toHaveCount(0)
    await page.getByRole('tab', { name: 'Knowledge' }).click()
    await expect(page.getByRole('heading', { name: 'Knowledge library' })).toBeVisible()
    await expect(page.getByRole('checkbox')).toHaveCount(0)
    await expect(scrollViewport).toHaveCount(1)
    await expect(scrollViewport.locator('header')).toHaveCount(0)
    await page.getByRole('tab', { name: 'Connections' }).click()
    await expect(scrollViewport).toHaveCount(1)
    await expect(scrollViewport.locator('header')).toHaveCount(0)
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

test('creates an audio-only video fixture', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'transcript-e2e-audio-media-'))
  try {
    const fixture = await createAudioVideoFixture(directory)
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type',
      '-of',
      'json',
      fixture.inputPath
    ])
    const result = JSON.parse(stdout) as { streams: Array<{ codec_type: string }> }
    expect(result.streams.filter((stream) => stream.codec_type === 'audio')).toHaveLength(1)
    expect(result.streams.filter((stream) => stream.codec_type === 'subtitle')).toHaveLength(0)
    expect(result.streams.filter((stream) => stream.codec_type === 'video')).toHaveLength(1)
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
    expect(await response.json()).toEqual({
      text: '00:00 こんにちは\n00:01 さようなら'
    })
    expect(mock.transcriptionRequests).toEqual([
      {
        model: 'e2e-stt-model',
        language: 'ja',
        responseFormat: 'srt',
        hasAudioFile: true
      }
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

    await configureMockRouter(page, mock)
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('button', { name: 'Choose video' }).click()
    await expect(page.getByLabel('Subtitle track')).toBeVisible()
    await page.getByRole('combobox', { name: 'Target language' }).click()
    await page.getByRole('option', { name: 'Vietnamese' }).click()
    const startButton = page.getByRole('button', { name: 'Translate video' })
    await expect(startButton).toBeEnabled()
    await startButton.click()
    await expect(page.getByRole('status')).toContainText('Completed: input.vietnamese.mkv', {
      timeout: 60_000
    })

    const outputPath = join(root, 'input.vietnamese.mkv')
    const { stdout: probeOutput } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type:stream_tags=title',
      '-of',
      'json',
      outputPath
    ])
    const probe = JSON.parse(probeOutput) as {
      streams: Array<{ codec_type: string; tags?: { title?: string } }>
    }
    const subtitleStreams = probe.streams.filter((stream) => stream.codec_type === 'subtitle')
    expect(subtitleStreams).toHaveLength(2)
    expect(subtitleStreams.map((stream) => stream.tags?.title)).toContain(
      'Translated subtitles (Vietnamese)'
    )

    const translatedSrtPath = join(root, 'translated.srt')
    await execFileAsync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      outputPath,
      '-map',
      '0:s:1',
      '-c:s',
      'srt',
      translatedSrtPath
    ])
    expect(await readFile(translatedSrtPath, 'utf8')).toContain('e2e translated hello e2e')
    expect(mock.chatRequests).toEqual([{ model: 'e2e-model', stream: false }])
    expect(mock.transcriptionRequests).toEqual([])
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

test('shows the processing result dialog responsively and keeps folder errors visible', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-result-dialog-'))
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
    await configureMockRouter(page, mock)
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('button', { name: 'Choose video' }).click()
    await expect(page.getByLabel('Subtitle track')).toBeVisible()
    await page.getByRole('combobox', { name: 'Target language' }).click()
    await page.getByRole('option', { name: 'Vietnamese' }).click()
    await page.getByRole('button', { name: 'Translate video' }).click()
    await expect(page.getByRole('status')).toContainText('Completed: input.vietnamese.mkv', {
      timeout: 60_000
    })

    const resultDialog = page.getByRole('alertdialog')
    await expect(resultDialog.getByText('Completed', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 420, height: 720 })
    await expect(resultDialog).toBeVisible()
    await expect(resultDialog.getByRole('button', { name: 'Open output folder' })).toBeVisible()
    await expect(resultDialog.getByRole('button', { name: 'Close' })).toBeVisible()

    await app.evaluate(({ shell }) => {
      shell.openPath = async () => 'Simulated folder-open failure'
    })
    await resultDialog.getByRole('button', { name: 'Open output folder' }).click()
    await expect(resultDialog.getByRole('alert')).toContainText('Could not open the output folder.')
    await expect(resultDialog).toBeVisible()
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

test('drops one video to inspect it while keeping the browse action', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-drop-'))
  let app: ElectronApplication | undefined
  try {
    const fixture = await createSubtitleVideoFixture(root)
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: fixture.inputPath,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.evaluate(() => {
      const input = document.createElement('input')
      input.type = 'file'
      input.id = 'drop-test-input'
      document.body.append(input)
    })
    await page.locator('#drop-test-input').setInputFiles(fixture.inputPath)
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('#drop-test-input')
      const dropTarget = document.querySelector<HTMLElement>(
        '[data-testid="single-video-drop-target"]'
      )
      if (!input?.files?.[0] || !dropTarget) throw new Error('Drop test fixture is not ready.')
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(input.files[0])
      dropTarget.dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer })
      )
    })
    await expect(page.getByText('input.mkv')).toBeVisible()
    await expect(page.getByLabel('Subtitle track')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Choose another video' })).toBeVisible()
  } finally {
    try {
      await app?.close()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
})

test('transcribes and translates an audio-only video', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-audio-run-'))
  let app: ElectronApplication | undefined
  let mock: Mock9router | undefined
  try {
    const fixture = await createAudioVideoFixture(root)
    mock = await startMock9router()
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: fixture.inputPath,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'Translate one video' })).toBeVisible()

    await configureMockRouter(page, mock)
    await page.getByRole('tab', { name: 'Translate' }).click()
    await page.getByRole('button', { name: 'Choose video' }).click()
    await expect(page.getByLabel('Audio track for transcription')).toBeVisible()
    await page.getByLabel('Spoken source language').click()
    await page.getByRole('option', { name: 'Japanese' }).click()
    await page.getByRole('combobox', { name: 'Target language' }).click()
    await page.getByRole('option', { name: 'Vietnamese' }).click()
    await page.getByRole('button', { name: 'Choose output file' }).click()
    await page.getByRole('button', { name: 'Transcribe and translate' }).click()
    await expect(page.getByRole('status')).toContainText('Completed: audio-output.mkv', {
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
    expect(subtitleStreams.map((stream) => stream.tags?.title)).toEqual([
      'Original transcript (ja)',
      'Translated subtitles (Vietnamese)'
    ])

    const sourceSrtPath = join(root, 'source-transcript.srt')
    await execFileAsync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      fixture.outputPath,
      '-map',
      '0:s:0',
      '-c:s',
      'srt',
      sourceSrtPath
    ])
    const sourceSrt = await readFile(sourceSrtPath, 'utf8')
    expect(sourceSrt).toContain('00:00:01,000 --> 00:00:02,')
    expect(sourceSrt).toContain('さようなら')
    const finalCueTiming = sourceSrt.trim().split('\n\n').at(-1)?.split('\n')[1]
    const finalEnd = finalCueTiming?.split(' --> ')[1]
    const timestamp = /^(\d+):(\d{2}):(\d{2}),(\d{3})$/.exec(finalEnd ?? '')
    if (!timestamp) throw new Error('The final source transcript cue has no SRT end timestamp.')

    const { stdout: durationOutput } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      fixture.inputPath
    ])
    const finalEndMs =
      ((Number(timestamp[1]) * 60 + Number(timestamp[2])) * 60 + Number(timestamp[3])) * 1_000 +
      Number(timestamp[4])
    expect(finalEndMs).toBe(Math.round(Number(durationOutput.trim()) * 1_000))

    const translatedSrtPath = join(root, 'translated-audio.srt')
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
    expect(await readFile(translatedSrtPath, 'utf8')).toContain('e2e translated こんにちは')
    expect(mock.transcriptionRequests).toEqual([
      {
        model: 'e2e-stt-model',
        language: 'ja',
        responseFormat: 'srt',
        hasAudioFile: true
      }
    ])
    expect(mock.chatRequests).toEqual([{ model: 'e2e-model', stream: false }])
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

test('uses the selected target language in batch readiness', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-batch-language-'))
  let app: ElectronApplication | undefined
  try {
    await createSubtitleVideoFixture(join(root, 'source'))
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: join(root, 'source'),
      outputPath: join(root, 'source')
    })
    const page = await app.firstWindow()
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('tab', { name: 'Folder batch' }).click()
    await page.getByRole('button', { name: 'Choose video folder' }).click()
    const targetLanguage = page.getByRole('combobox', { name: 'Target language' })
    await targetLanguage.click()
    await page.getByRole('option', { name: 'Vietnamese' }).click()
    await expect(page.getByRole('button', { name: 'Output folder: result' })).toBeVisible()
    const reviewButton = page.getByRole('button', { name: 'Review readiness' })
    await expect(reviewButton).toBeEnabled()
    await reviewButton.click()
    await expect(
      page.getByText(/Subtitle track 1 → Vietnamese · input\.vietnamese\.mkv/)
    ).toBeVisible()
  } finally {
    try {
      await app?.close()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
})

test('uses source-folder result directory for default batch output', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-batch-output-'))
  const sourceFolder = join(root, 'source')
  let app: ElectronApplication | undefined
  let mock: Mock9router | undefined
  try {
    const fixture = await createSubtitleVideoFixture(sourceFolder)
    mock = await startMock9router()
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: sourceFolder,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await configureMockRouter(page, mock)
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('tab', { name: 'Folder batch' }).click()
    await page.getByRole('button', { name: 'Choose video folder' }).click()
    await expect(page.getByRole('button', { name: 'Output folder: result' })).toBeVisible()
    const targetLanguage = page.getByRole('combobox', { name: 'Target language' })
    await targetLanguage.click()
    await page.getByRole('option', { name: 'Vietnamese' }).click()
    const reviewButton = page.getByRole('button', { name: 'Review readiness' })
    await expect(reviewButton).toBeEnabled()
    await reviewButton.click()
    await expect(page.getByText(/input\.vietnamese\.mkv/)).toBeVisible()
    await page.getByRole('button', { name: 'Continue with ready videos' }).click()
    await expect(page.getByText(/1 completed · 0 failed/)).toBeVisible({ timeout: 60_000 })
    await expect(
      readFile(join(sourceFolder, 'result', 'input.vietnamese.mkv'))
    ).resolves.toBeTruthy()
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

test('removing batch entries resets setup only after the final entry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-batch-remove-'))
  const sourceFolder = join(root, 'source')
  let app: ElectronApplication | undefined
  try {
    const fixture = await createSubtitleVideoFixture(sourceFolder)
    await copyFile(fixture.inputPath, join(sourceFolder, 'second.mkv'))
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: sourceFolder,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('tab', { name: 'Folder batch' }).click()
    await page.getByRole('button', { name: 'Choose video folder' }).click()
    await expect(page.getByText('2 supported videos found')).toBeVisible()

    await page.getByRole('button', { name: 'Review readiness' }).click()
    await expect(page.getByText('Readiness review', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Remove input.mkv from batch' }).click()
    await expect(page.getByText('1 supported video found')).toBeVisible()
    await expect(page.getByText('second.mkv')).toBeVisible()
    await expect(page.getByText('Readiness review', { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Remove second.mkv from batch' }).click()
    await expect(page.getByText('No folder selected')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Choose video folder' })).toBeVisible()
  } finally {
    try {
      await app?.close()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
})

test('stops single-video setup and restores its default selections', async () => {
  const root = await mkdtemp(join(tmpdir(), 'transcript-e2e-single-stop-'))
  let app: ElectronApplication | undefined
  try {
    const fixture = await createAudioVideoFixture(root)
    app = await launchTestApp({
      userDataPath: join(root, 'user-data'),
      inputPath: fixture.inputPath,
      outputPath: fixture.outputPath
    })
    const page = await app.firstWindow()
    await page.getByRole('tab', { name: 'Translate', exact: true }).click()
    await page.getByRole('button', { name: 'Choose video' }).click()
    await expect(page.getByLabel('Audio track for transcription')).toBeVisible()

    await page.getByLabel('Spoken source language').click()
    await page.getByRole('option', { name: 'Japanese' }).click()
    await page.getByRole('combobox', { name: 'Target language' }).click()
    await page.getByRole('option', { name: 'English' }).click()
    await page.getByRole('button', { name: 'Choose output file (optional)' }).click()
    await expect(page.getByRole('button', { name: 'audio-output.mkv' })).toBeVisible()

    await page.getByRole('button', { name: 'Stop setup' }).click()
    await expect(page.getByText('No video selected')).toBeVisible()
    await page.getByRole('button', { name: 'Choose video' }).click()

    await expect(page.getByLabel('Spoken source language')).toHaveText('English')
    await expect(page.getByRole('combobox', { name: 'Target language' })).toHaveText('Vietnamese')
    await expect(page.getByRole('button', { name: 'Choose output file (optional)' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop setup' })).toBeEnabled()
  } finally {
    try {
      await app?.close()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
})
