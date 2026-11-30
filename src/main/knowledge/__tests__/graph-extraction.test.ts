import { Document } from '@langchain/core/documents'
import type { ChatOpenAI } from '@langchain/openai'
import { describe, expect, it, vi } from 'vitest'
import { extractKnowledgeFacts } from '../graph-extraction'

const chunk = new Document({
  pageContent: 'The cloud-bridge is called mây cầu in Vietnamese.',
  metadata: { source: 'glossary.txt', page: 1 }
})

function modelReturning(content: unknown): ChatOpenAI {
  return { invoke: vi.fn().mockResolvedValue({ content }) } as unknown as ChatOpenAI
}

const validFact = {
  subject: 'cloud-bridge',
  subjectType: 'Term',
  predicate: 'translates_as',
  object: 'mây cầu',
  objectType: 'Term',
  confidence: 0.95,
  evidence: 'The cloud-bridge is called mây cầu in Vietnamese.'
}

describe('knowledge graph extraction', () => {
  it('extractsAllowedGraphFacts', async () => {
    const facts = await extractKnowledgeFacts(
      chunk,
      modelReturning(JSON.stringify([validFact])),
      new AbortController().signal
    )

    expect(facts).toEqual([validFact])
  })

  it('rejectsUnknownPredicates', async () => {
    const facts = await extractKnowledgeFacts(
      chunk,
      modelReturning(JSON.stringify([{ ...validFact, predicate: 'owns' }])),
      new AbortController().signal
    )

    expect(facts).toEqual([])
  })

  it('rejectsEvidenceNotPresentInChunk', async () => {
    const facts = await extractKnowledgeFacts(
      chunk,
      modelReturning(JSON.stringify([{ ...validFact, evidence: 'The moon is bright.' }])),
      new AbortController().signal
    )

    expect(facts).toEqual([])
  })

  it('rejectsMalformedStructuredOutput', async () => {
    await expect(
      extractKnowledgeFacts(chunk, modelReturning('not-json'), new AbortController().signal)
    ).rejects.toThrow('invalid structured output')
  })

  it('honorsAbortSignal', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      extractKnowledgeFacts(chunk, modelReturning('[]'), controller.signal)
    ).rejects.toThrow('aborted')
  })
})
