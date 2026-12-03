export function getSingleDroppedFolder(files: File[]): File | undefined {
  return files.length === 1 ? files[0] : undefined
}
