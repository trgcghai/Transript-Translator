import { sourceLanguageOptions } from '../../shared/video-types'

const supportedLanguageKeys = new Set<string>(sourceLanguageOptions.map(({ code }) => code))
const iso639ThreeLetterAliases = new Map<string, string>([
  ['ara', 'ar'],
  ['chi', 'zh'],
  ['zho', 'zh'],
  ['dut', 'nl'],
  ['nld', 'nl'],
  ['eng', 'en'],
  ['fre', 'fr'],
  ['fra', 'fr'],
  ['ger', 'de'],
  ['deu', 'de'],
  ['hin', 'hi'],
  ['ind', 'id'],
  ['ita', 'it'],
  ['jpn', 'ja'],
  ['kor', 'ko'],
  ['may', 'ms'],
  ['msa', 'ms'],
  ['pol', 'pl'],
  ['por', 'pt'],
  ['rus', 'ru'],
  ['spa', 'es'],
  ['swe', 'sv'],
  ['tha', 'th'],
  ['tur', 'tr'],
  ['ukr', 'uk'],
  ['vie', 'vi']
])

export function normalizeSubtitleLanguage(language?: string): string {
  const key = language?.trim().toLowerCase()
  if (!key) return 'und'
  if (supportedLanguageKeys.has(key)) return key
  return iso639ThreeLetterAliases.get(key) ?? 'und'
}

export function languageKeyFromTargetName(targetLanguage: string): string {
  const key = targetLanguage.trim().toLowerCase()
  const option = sourceLanguageOptions.find(({ name }) => name.toLowerCase() === key)
  if (!option) throw new Error('Unsupported target language for subtitles.')
  return option.code
}
