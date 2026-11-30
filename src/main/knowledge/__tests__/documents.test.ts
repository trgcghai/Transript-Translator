import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Document } from '@langchain/core/documents'
import {
  KNOWLEDGE_CHUNK_OVERLAP,
  KNOWLEDGE_CHUNK_SIZE,
  MAX_EXTRACTED_TEXT_CHARACTERS,
  loadKnowledgeFile,
  splitKnowledgeDocuments,
  validateExtractedTextSize
} from '../documents'

const fixtures = join(__dirname, '..', '__fixtures__')

describe('knowledge documents', () => {
  it('loadsPlainTextAndMarkdown', async () => {
    const text = await loadKnowledgeFile(join(fixtures, 'glossary.txt'), 'glossary.txt')
    const markdown = await loadKnowledgeFile(join(fixtures, 'style-guide.md'), 'style-guide.md')

    expect(text.map((document) => document.pageContent).join('\n')).toContain('cloud-bridge')
    expect(markdown.map((document) => document.pageContent).join('\n')).toContain(
      'Use formal speech'
    )
    expect(text[0].metadata).toMatchObject({ source: 'glossary.txt' })
    expect(markdown[0].metadata).toMatchObject({ source: 'style-guide.md' })
  })

  it('loadsPdfPagesWithPageMetadata', async () => {
    const documents = await loadKnowledgeFile(join(fixtures, 'two-pages.pdf'), 'two-pages.pdf')

    expect(documents).toHaveLength(2)
    expect(documents.map((document) => document.metadata.page)).toEqual([1, 2])
    expect(documents.map((document) => document.pageContent).join(' ')).toContain('second page')
  })

  it('loadsDocxText', async () => {
    const documents = await loadKnowledgeFile(join(fixtures, 'glossary.docx'), 'glossary.docx')

    expect(documents.map((document) => document.pageContent).join('\n')).toContain('cloud-bridge')
  })

  it('rejectsUnsupportedExtensions', async () => {
    await expect(loadKnowledgeFile(join(fixtures, 'glossary.csv'), 'glossary.csv')).rejects.toThrow(
      'Unsupported reference file type'
    )
  })

  it('rejectsEmptyExtractedText', async () => {
    const emptyFile = join(fixtures, 'empty.txt')
    await expect(loadKnowledgeFile(emptyFile, 'empty.txt')).rejects.toThrow(
      'contains no extractable text'
    )
  })

  it('rejectsExtractedTextAboveLimitBeforeChunking', () => {
    const documents = [new Document({ pageContent: 'x'.repeat(MAX_EXTRACTED_TEXT_CHARACTERS + 1) })]

    expect(() => validateExtractedTextSize(documents)).toThrow(
      'Reference file exceeds the maximum extracted text size'
    )
  })

  it('preservesSourceMetadataAcrossChunks', async () => {
    const source = new Document({
      pageContent: Array.from(
        { length: 30 },
        (_, index) => `paragraph ${index} ${'word '.repeat(20)}`
      ).join('\n'),
      metadata: { source: 'guide.md', page: 3, section: 'Style' }
    })

    const chunks = await splitKnowledgeDocuments([source])

    expect(chunks.length).toBeGreaterThan(1)
    expect(KNOWLEDGE_CHUNK_SIZE).toBe(1000)
    expect(KNOWLEDGE_CHUNK_OVERLAP).toBe(150)
    expect(chunks.every((chunk) => chunk.pageContent.length <= 1000)).toBe(true)
    expect(
      chunks.every(
        (chunk) =>
          chunk.metadata.source === 'guide.md' &&
          chunk.metadata.page === 3 &&
          chunk.metadata.section === 'Style'
      )
    ).toBe(true)
    expect(chunks[1].pageContent).toContain(chunks[0].pageContent.slice(-80).trim())
  })
})
