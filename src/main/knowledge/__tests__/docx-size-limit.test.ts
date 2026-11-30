import { describe, expect, it } from 'vitest'
import { validateDocxXmlExpandedSize } from '../docx-size-limit'

function zipCentralDirectory(name: string, expandedBytes: number): Buffer {
  const fileName = Buffer.from(name)
  const entry = Buffer.alloc(46 + fileName.length)
  entry.writeUInt32LE(0x02014b50, 0)
  entry.writeUInt16LE(fileName.length, 28)
  entry.writeUInt32LE(expandedBytes, 24)
  fileName.copy(entry, 46)

  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(entry.length, 12)
  end.writeUInt32LE(0, 16)
  return Buffer.concat([entry, end])
}

describe('DOCX expanded XML size limit', () => {
  it('rejects DOCX XML that expands beyond the extraction limit', () => {
    const archive = zipCentralDirectory('word/document.xml', 5_000_001)

    expect(() => validateDocxXmlExpandedSize(archive, 5_000_000)).toThrow(
      'Reference file exceeds the maximum extracted text size'
    )
  })

  it('ignores non-text media when checking expanded XML size', () => {
    const archive = zipCentralDirectory('word/media/image.png', 50_000_000)

    expect(() => validateDocxXmlExpandedSize(archive, 5_000_000)).not.toThrow()
  })
})
