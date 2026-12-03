import { stat } from 'fs/promises'
import { randomUUID } from 'crypto'
import { basename, isAbsolute, join, resolve } from 'path'
import type { BatchInspection, VideoInspection } from '../../shared/video-types'
import { inspectVideoFolder } from './batch-video-manager'
import type { VideoProbe } from './batch-video-manager'

export interface StoredVideo {
  path: string
  displayName: string
  inspection: VideoInspection
}

export interface BatchFolderRegistration {
  inspection: BatchInspection
  videos: Map<string, StoredVideo>
  sourceFolder: string
  outputDirectory: {
    outputDirectoryId: string
    batchId: string
    path: string
    name: string
  }
}

export async function createBatchFolderRegistration(
  folderPath: unknown,
  probe: VideoProbe
): Promise<BatchFolderRegistration> {
  if (typeof folderPath !== 'string' || !isAbsolute(folderPath)) {
    throw new Error('Invalid video folder path. Expected an absolute path.')
  }
  const sourceFolder = resolve(folderPath)
  let directory: Awaited<ReturnType<typeof stat>>
  try {
    directory = await stat(sourceFolder)
  } catch {
    throw new Error('Could not read the selected folder.')
  }
  if (!directory.isDirectory()) throw new Error('Dropped path is not a folder.')

  let batch: BatchInspection
  try {
    batch = await inspectVideoFolder(sourceFolder, probe)
  } catch {
    throw new Error('Could not read the selected folder.')
  }

  const outputDirectoryId = randomUUID()
  const outputDirectoryPath = join(sourceFolder, 'result')
  const outputDirectoryName = basename(outputDirectoryPath)
  const inspection: BatchInspection = {
    ...batch,
    defaultOutput: { outputDirectoryId, outputDirectoryName }
  }

  return {
    inspection,
    videos: new Map(
      inspection.entries.flatMap((entry) =>
        entry.inspection
          ? [
              [
                entry.entryId,
                {
                  path: join(sourceFolder, entry.displayName),
                  displayName: entry.displayName,
                  inspection: entry.inspection
                }
              ] as const
            ]
          : []
      )
    ),
    sourceFolder,
    outputDirectory: {
      outputDirectoryId,
      batchId: inspection.batchId,
      path: outputDirectoryPath,
      name: outputDirectoryName
    }
  }
}
