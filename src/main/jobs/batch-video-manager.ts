import { readdir } from 'fs/promises'
import { extname, basename, join } from 'path'
import { randomUUID } from 'crypto'
import type { BatchInspection, VideoInspection } from '../../shared/video-types'

const supportedExtensions = new Set([
  '.mp4',
  '.mkv',
  '.mov',
  '.avi',
  '.webm',
  '.m4v',
  '.mpeg',
  '.mpg',
  '.ts'
])

export type VideoProbe = (filePath: string) => Promise<VideoInspection>

export async function inspectVideoFolder(
  folderPath: string,
  probe: VideoProbe,
  createId: () => string = randomUUID
): Promise<BatchInspection> {
  const files = await readdir(folderPath, { withFileTypes: true })
  const candidates = files
    .filter((entry) => entry.isFile() && supportedExtensions.has(extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort(
      (left, right) =>
        left.localeCompare(right, undefined, { sensitivity: 'base' }) || left.localeCompare(right)
    )

  const entries = await Promise.all(
    candidates.map(async (displayName) => {
      try {
        return {
          entryId: createId(),
          displayName,
          inspection: await probe(join(folderPath, displayName))
        }
      } catch {
        return {
          entryId: createId(),
          displayName,
          issue: 'Could not inspect this video. Check that it is readable and supported by FFprobe.'
        }
      }
    })
  )

  return {
    batchId: createId(),
    entries,
    ...(entries.length === 0
      ? { message: 'No supported video files were found in this folder.' }
      : {})
  }
}

export function sanitizeBatchEntry(
  entry: BatchInspection['entries'][number]
): BatchInspection['entries'][number] {
  return {
    entryId: entry.entryId,
    displayName: basename(entry.displayName),
    ...(entry.inspection ? { inspection: entry.inspection } : {}),
    ...(entry.issue ? { issue: entry.issue } : {})
  }
}
