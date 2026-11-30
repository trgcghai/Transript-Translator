import type { KnowledgeResult, KnowledgeStore } from './knowledge-store'

export interface KnowledgeReference {
  text: string
  sourceName: string
  page?: number
  recordType: 'chunk' | 'fact'
  score: number
}

const referencesPerType = 4
const referenceCharacterBudget = 6000

function normalize(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

function asReference(result: KnowledgeResult): KnowledgeReference {
  const text =
    result.recordType === 'fact' && result.subject && result.predicate && result.object
      ? `${result.subject} ${result.predicate} ${result.object}. ${result.evidence ? `Evidence: ${result.evidence}` : ''}`.trim()
      : result.content
  return {
    text,
    sourceName: result.displayName,
    ...(typeof result.page === 'number' ? { page: result.page } : {}),
    recordType: result.recordType,
    score: result.score
  }
}

export function formatKnowledgeReference(reference: KnowledgeReference): string {
  const location = reference.page === undefined ? '' : `, page ${reference.page}`
  return `[${reference.recordType}] ${reference.sourceName}${location}\n${reference.text}`
}

function fitToBudget(references: KnowledgeReference[]): KnowledgeReference[] {
  const fitted: KnowledgeReference[] = []
  let used = 0
  for (const reference of references) {
    const separator = fitted.length > 0 ? '\n\n' : ''
    const formatted = formatKnowledgeReference(reference)
    const available = referenceCharacterBudget - used - separator.length
    if (available <= 0) break
    if (formatted.length <= available) {
      fitted.push(reference)
      used += separator.length + formatted.length
      continue
    }

    const prefix = formatKnowledgeReference({ ...reference, text: '' })
    const textBudget = available - prefix.length
    if (textBudget > 0) {
      const shortened = { ...reference, text: reference.text.slice(0, textBudget) }
      fitted.push(shortened)
    }
    break
  }
  return fitted
}

function deduplicate(results: KnowledgeResult[]): KnowledgeResult[] {
  const seenFacts = new Set<string>()
  const seenChunks = new Set<string>()
  const unique: KnowledgeResult[] = []
  for (const result of results) {
    if (result.recordType === 'fact') {
      const key = [result.subject, result.predicate, result.object]
        .map((part) => normalize(part ?? ''))
        .join('|')
      if (!key.replaceAll('|', '') || seenFacts.has(key)) continue
      seenFacts.add(key)
    } else {
      const key = `${result.sourceId}|${normalize(result.content)}`
      if (seenChunks.has(key)) continue
      seenChunks.add(key)
    }
    unique.push(result)
  }
  return unique
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error('Knowledge retrieval was cancelled.')
}

export function createKnowledgeRetriever(
  store: Pick<KnowledgeStore, 'listKnowledgeSources' | 'searchKnowledge'>
): (query: string, signal: AbortSignal) => Promise<KnowledgeReference[]> {
  return async (query: string, signal: AbortSignal): Promise<KnowledgeReference[]> => {
    throwIfAborted(signal)
    const sources = await store.listKnowledgeSources()
    throwIfAborted(signal)
    if (sources.length === 0) return []

    const chunks = await store.searchKnowledge(query, referencesPerType, ['chunk'])
    throwIfAborted(signal)
    const facts = await store.searchKnowledge(query, referencesPerType, ['fact'])
    throwIfAborted(signal)
    const results = deduplicate([
      ...chunks.slice(0, referencesPerType),
      ...facts.slice(0, referencesPerType)
    ])
    if (results.length === 0)
      throw new Error('Qdrant knowledge search returned no indexed references.')
    return fitToBudget(results.map(asReference))
  }
}
