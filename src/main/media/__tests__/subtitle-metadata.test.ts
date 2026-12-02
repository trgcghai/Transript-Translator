import { describe, expect, it } from 'vitest'
import { languageKeyFromTargetName, normalizeSubtitleLanguage } from '../subtitle-metadata'

describe('normalizeSubtitleLanguage', () => {
  it.each([
    ['en', 'en'],
    ['eng', 'en'],
    ['jpn', 'ja'],
    ['chi', 'zh'],
    ['zho', 'zh'],
    ['XX', 'und'],
    [undefined, 'und']
  ])('normalizes %s to %s', (value, expected) => {
    expect(normalizeSubtitleLanguage(value)).toBe(expected)
  })
})

describe('languageKeyFromTargetName', () => {
  it('resolves a target-language display name to its canonical key', () => {
    expect(languageKeyFromTargetName('Japanese')).toBe('ja')
  })

  it('rejects a target language that is not in the app language options', () => {
    expect(() => languageKeyFromTargetName('Unknown language')).toThrow(
      'Unsupported target language for subtitles.'
    )
  })
})
