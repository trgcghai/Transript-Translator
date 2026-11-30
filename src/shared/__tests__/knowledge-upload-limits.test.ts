import { describe, expect, it, vi } from 'vitest'
import {
  readKnowledgeFileSelection,
  validateKnowledgeFileSelection
} from '../knowledge-upload-limits'

describe('knowledge upload selection limits', () => {
  it('rejects oversized local selections before bytes are read', () => {
    expect(() =>
      validateKnowledgeFileSelection([{ name: 'large.docx', size: 25 * 1024 * 1024 + 1 }])
    ).toThrow('Reference files must be 25 MiB or smaller.')
  })

  it('does not read an oversized file into memory', async () => {
    const arrayBuffer = vi.fn().mockResolvedValue(new ArrayBuffer(0))
    await expect(
      readKnowledgeFileSelection([{ name: 'large.docx', size: 25 * 1024 * 1024 + 1, arrayBuffer }])
    ).rejects.toThrow('Reference files must be 25 MiB or smaller.')
    expect(arrayBuffer).not.toHaveBeenCalled()
  })

  it('rejects a batch above ten files or 100 MiB', () => {
    expect(() =>
      validateKnowledgeFileSelection(Array.from({ length: 11 }, () => ({ name: 'a.txt', size: 1 })))
    ).toThrow('Select between 1 and 10 reference files.')
    expect(() =>
      validateKnowledgeFileSelection(
        Array.from({ length: 5 }, () => ({ name: 'a.txt', size: 21 * 1024 * 1024 }))
      )
    ).toThrow('Reference uploads exceed the 100 MiB batch limit.')
  })
})
