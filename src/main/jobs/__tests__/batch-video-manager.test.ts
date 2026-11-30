import { mkdtemp, mkdir, writeFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { inspectVideoFolder } from '../batch-video-manager'

const directories: string[] = []

async function createFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'batch-inspection-'))
  directories.push(folder)
  return folder
}

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((folder) => rm(folder, { recursive: true, force: true }))
  )
})

describe('inspectVideoFolder', () => {
  it('listsSupportedTopLevelVideosInFilenameOrder', async () => {
    const folder = await createFolder()
    await Promise.all(
      ['zeta.MKV', 'Alpha.mp4', 'ignore.txt'].map((name) => writeFile(join(folder, name), ''))
    )

    const result = await inspectVideoFolder(folder, async () => ({
      hasVideo: true,
      durationSeconds: 1,
      subtitles: [],
      audio: []
    }))

    expect(result.entries.map((entry) => entry.displayName)).toEqual(['Alpha.mp4', 'zeta.MKV'])
  })

  it('doesNotScanNestedFolders', async () => {
    const folder = await createFolder()
    const nested = join(folder, 'nested')
    await mkdir(nested)
    await writeFile(join(nested, 'inside.mp4'), '')

    const result = await inspectVideoFolder(folder, async () => {
      throw new Error('probe should not run for nested videos')
    })

    expect(result.entries).toEqual([])
  })

  it('reportsEmptyAndUninspectableFolderEntries', async () => {
    const empty = await createFolder()
    const emptyResult = await inspectVideoFolder(empty, async () => {
      throw new Error('unused')
    })
    expect(emptyResult.entries).toEqual([])

    const folder = await createFolder()
    await writeFile(join(folder, 'broken.mp4'), '')
    const result = await inspectVideoFolder(folder, async () => {
      throw new Error('bad media')
    })
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0].issue).toMatch(/could not inspect/i)
  })
})
