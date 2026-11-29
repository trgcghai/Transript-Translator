import type { SubtitleCue } from '../media/subtitles'

const batchSize = 40

interface TranslationResponse {
  translations?: Array<{ id: number; text: string }>
}

function parseTranslation(content: unknown): TranslationResponse {
  if (typeof content !== 'string') throw new Error('9router returned an invalid cue response.')
  try {
    return JSON.parse(content) as TranslationResponse
  } catch {
    throw new Error('9router returned an invalid cue response.')
  }
}

async function translateBatch(
  cues: SubtitleCue[],
  targetLanguage: string,
  signal: AbortSignal
): Promise<Map<number, string>> {
  const baseUrl = process.env.NINEROUTER_BASE_URL?.trim().replace(/\/+$/, '')
  const apiKey = process.env.NINEROUTER_API_KEY?.trim()
  const model = process.env.NINEROUTER_MODEL?.trim()
  if (!baseUrl || !apiKey || !model) throw new Error('9router is not configured.')

  const endpoint = new URL(`${baseUrl}/chat/completions`)
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: `Translate each subtitle cue into ${targetLanguage}. Return only JSON in the form {"translations":[{"id":1,"text":"..."}]}. Keep every submitted cue ID exactly once and preserve the meaning. Do not add explanations.`
        },
        { role: 'user', content: JSON.stringify(cues.map(({ id, text }) => ({ id, text }))) }
      ]
    })
  })

  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`9router request failed (${response.status}).`)
  }

  let body: { choices?: Array<{ message?: { content?: unknown } }> }
  try {
    body = (await response.json()) as typeof body
  } catch {
    throw new Error('9router returned an invalid response.')
  }
  const parsed = parseTranslation(body.choices?.[0]?.message?.content)
  if (!Array.isArray(parsed.translations)) throw new Error('9router returned invalid cue IDs.')

  const expectedIds = new Set(cues.map((cue) => cue.id))
  const translations = new Map<number, string>()
  for (const item of parsed.translations) {
    if (!Number.isInteger(item.id) || !expectedIds.has(item.id) || translations.has(item.id)) {
      throw new Error('9router returned invalid cue IDs.')
    }
    if (typeof item.text !== 'string' || !item.text.trim()) {
      throw new Error('9router returned an empty cue translation.')
    }
    translations.set(item.id, item.text)
  }
  if (translations.size !== expectedIds.size) throw new Error('9router returned missing cue IDs.')
  return translations
}

export async function translateCues(
  cues: SubtitleCue[],
  targetLanguage: string,
  signal: AbortSignal
): Promise<SubtitleCue[]> {
  if (!targetLanguage.trim()) throw new Error('Target language is required.')
  if (!cues.length) return []

  const translated = new Map<number, string>()
  for (let offset = 0; offset < cues.length; offset += batchSize) {
    const batch = cues.slice(offset, offset + batchSize)
    const result = await translateBatch(batch, targetLanguage.trim(), signal)
    result.forEach((text, id) => translated.set(id, text))
  }

  return cues.map((cue) => ({ ...cue, text: translated.get(cue.id)! }))
}
