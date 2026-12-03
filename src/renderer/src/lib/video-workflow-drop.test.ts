import { describe, expect, it } from 'vitest'
import { getSingleDroppedFolder } from './video-workflow-drop'

describe('getSingleDroppedFolder', () => {
  it('returns the item only when exactly one item was dropped', () => {
    const folder = new File([], 'videos')

    expect(getSingleDroppedFolder([folder])).toBe(folder)
    expect(getSingleDroppedFolder([])).toBeUndefined()
    expect(getSingleDroppedFolder([folder, folder])).toBeUndefined()
  })
})
