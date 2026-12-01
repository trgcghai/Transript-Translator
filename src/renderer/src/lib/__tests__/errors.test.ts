import { describe, expect, it } from 'vitest'
import { getErrorMessage } from '../errors'

describe('getErrorMessage', () => {
  it('returns an Error message', () => {
    expect(getErrorMessage(new Error('operation failed'), 'fallback')).toBe('operation failed')
  })

  it('returns the fallback for a non-Error value', () => {
    expect(getErrorMessage('operation failed', 'fallback')).toBe('fallback')
  })
})
