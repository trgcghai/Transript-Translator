import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import { _electron as electron } from 'playwright'
import { createSubtitleVideoFixture } from './support/media-fixture'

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
