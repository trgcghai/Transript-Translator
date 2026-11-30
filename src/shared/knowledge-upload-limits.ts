export const maxKnowledgeFileBytes = 25 * 1024 * 1024
export const maxKnowledgeBatchBytes = 100 * 1024 * 1024
export const maxKnowledgeFiles = 10

export interface KnowledgeFileMetadata {
  name: string
  size: number
}

export function validateKnowledgeFileSelection(files: readonly KnowledgeFileMetadata[]): void {
  if (files.length === 0 || files.length > maxKnowledgeFiles) {
    throw new Error('Select between 1 and 10 reference files.')
  }

  let totalBytes = 0
  for (const file of files) {
    if (file.size <= 0) throw new Error('Reference files must not be empty.')
    if (file.size > maxKnowledgeFileBytes) {
      throw new Error('Reference files must be 25 MiB or smaller.')
    }
    totalBytes += file.size
  }

  if (totalBytes > maxKnowledgeBatchBytes) {
    throw new Error('Reference uploads exceed the 100 MiB batch limit.')
  }
}
import type { KnowledgeUpload } from './knowledge-types'

export async function readKnowledgeFileSelection(
  files: readonly (KnowledgeFileMetadata & { arrayBuffer: () => Promise<ArrayBuffer> })[]
): Promise<KnowledgeUpload[]> {
  validateKnowledgeFileSelection(files)
  return Promise.all(
    files.map(async (file) => ({
      fileName: file.name,
      bytes: new Uint8Array(await file.arrayBuffer())
    }))
  )
}
