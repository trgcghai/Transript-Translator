import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { _electron as electron } from 'playwright'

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
