import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { createBatchFolderRegistration } from '../batch-folder-registration'
import type { VideoInspection } from '../../../shared/video-types'

const folders: string[] = []
const inspection: VideoInspection = {
  hasVideo: true,
  durationSeconds: 1,
  subtitles: [],
  audio: []
}

async function createFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'batch-registration-'))
  folders.push(folder)
  return folder
}

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })))
})

describe('createBatchFolderRegistration', () => {
  it('registers top-level videos and a default output directory', async () => {
    const folder = await createFolder()
    await writeFile(join(folder, 'clip.mp4'), '')
    const nested = join(folder, 'nested')
    await mkdir(nested)
    await writeFile(join(nested, 'ignored.mp4'), '')

    const result = await createBatchFolderRegistration(folder, async () => inspection)
    const entry = result.inspection.entries[0]

    expect(result.inspection.entries.map((item) => item.displayName)).toEqual(['clip.mp4'])
    expect(result.videos.get(entry.entryId)).toEqual({
      path: join(resolve(folder), 'clip.mp4'),
      displayName: 'clip.mp4',
      inspection
    })
    expect(result.sourceFolder).toBe(resolve(folder))
    expect(result.outputDirectory.path).toBe(join(resolve(folder), 'result'))
    expect(result.inspection.defaultOutput).toEqual({
      outputDirectoryId: result.outputDirectory.outputDirectoryId,
      outputDirectoryName: 'result'
    })
  })

  it('rejects relative paths and paths to regular files', async () => {
    const folder = await createFolder()
    const file = join(folder, 'clip.mp4')
    await writeFile(file, '')
    const probe = async () => inspection

    await expect(createBatchFolderRegistration('relative-folder', probe)).rejects.toThrow(
      /absolute/i
    )
    await expect(createBatchFolderRegistration(file, probe)).rejects.toThrow(/folder/i)
  })
})
