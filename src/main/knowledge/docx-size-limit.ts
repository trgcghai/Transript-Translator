export function validateDocxXmlExpandedSize(archive: Uint8Array, maxCharacters: number): void {
  const data = Buffer.from(archive.buffer, archive.byteOffset, archive.byteLength)
  const minimumEndRecordOffset = Math.max(0, data.length - 22 - 0xffff)
  let endRecordOffset = -1
  for (let offset = data.length - 22; offset >= minimumEndRecordOffset; offset--) {
    if (data.readUInt32LE(offset) === 0x06054b50) {
      endRecordOffset = offset
      break
    }
  }
  if (endRecordOffset < 0) throw new Error('Could not read reference file archive')

  const entryCount = data.readUInt16LE(endRecordOffset + 10)
  const directorySize = data.readUInt32LE(endRecordOffset + 12)
  const directoryOffset = data.readUInt32LE(endRecordOffset + 16)
  if (
    entryCount === 0xffff ||
    directorySize === 0xffffffff ||
    directoryOffset === 0xffffffff ||
    directoryOffset + directorySize > endRecordOffset
  ) {
    throw new Error('Unsupported or invalid reference file archive')
  }

  let offset = directoryOffset
  let expandedXmlBytes = 0
  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > directoryOffset + directorySize || data.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Could not read reference file archive')
    }
    const expandedSize = data.readUInt32LE(offset + 24)
    const fileNameLength = data.readUInt16LE(offset + 28)
    const extraLength = data.readUInt16LE(offset + 30)
    const commentLength = data.readUInt16LE(offset + 32)
    const entryEnd = offset + 46 + fileNameLength + extraLength + commentLength
    if (entryEnd > directoryOffset + directorySize || expandedSize === 0xffffffff) {
      throw new Error('Unsupported or invalid reference file archive')
    }

    const fileName = data.toString('utf8', offset + 46, offset + 46 + fileNameLength)
    if (/^word\/[^/]+\.xml$/i.test(fileName)) {
      expandedXmlBytes += expandedSize
      if (expandedXmlBytes > maxCharacters) {
        throw new Error('Reference file exceeds the maximum extracted text size')
      }
    }
    offset = entryEnd
  }
}
