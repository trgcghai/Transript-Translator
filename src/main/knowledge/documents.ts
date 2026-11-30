import { extname } from 'node:path'
import { readFile } from 'node:fs/promises'
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf'
import { DocxLoader } from '@langchain/community/document_loaders/fs/docx'
import { TextLoader } from '@langchain/classic/document_loaders/fs/text'
import { Document } from '@langchain/core/documents'
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters'
import { validateDocxXmlExpandedSize } from './docx-size-limit'

const supportedExtensions = new Set(['.txt', '.md', '.pdf', '.docx'])
export const KNOWLEDGE_CHUNK_SIZE = 1000
export const KNOWLEDGE_CHUNK_OVERLAP = 150
export const MAX_EXTRACTED_TEXT_CHARACTERS = 5_000_000

export function validateExtractedTextSize(documents: Document[]): void {
  let extractedCharacters = 0
  for (const document of documents) {
    extractedCharacters += document.pageContent.length
    if (extractedCharacters > MAX_EXTRACTED_TEXT_CHARACTERS) {
      throw new Error('Reference file exceeds the maximum extracted text size')
    }
  }
}

export async function loadKnowledgeFile(
  filePath: string,
  displayName: string
): Promise<Document[]> {
  const extension = extname(displayName || filePath).toLowerCase()
  if (!supportedExtensions.has(extension)) throw new Error('Unsupported reference file type')

  if (extension === '.docx') {
    const archive = await readFile(filePath)
    validateDocxXmlExpandedSize(archive, MAX_EXTRACTED_TEXT_CHARACTERS)
  }

  let documents: Document[]
  try {
    if (extension === '.pdf') {
      documents = await new PDFLoader(filePath, { splitPages: true }).load()
    } else if (extension === '.docx') {
      documents = await new DocxLoader(filePath, { type: 'docx' }).load()
    } else {
      documents = await new TextLoader(filePath).load()
    }
  } catch {
    throw new Error('Could not read reference file')
  }

  documents = documents
    .map((document, index) => {
      const heading =
        extension === '.md'
          ? document.pageContent.match(/^#{1,6}\s+(.+)$/m)?.[1]?.trim()
          : undefined
      const page =
        document.metadata.pageNumber ??
        document.metadata.page ??
        (extension === '.pdf' ? index + 1 : undefined)
      return new Document({
        pageContent: document.pageContent.trim(),
        metadata: {
          source: displayName,
          ...(page ? { page } : {}),
          ...(heading ? { section: heading } : {})
        }
      })
    })
    .filter((document) => document.pageContent.length > 0)

  if (documents.length === 0) throw new Error('Reference file contains no extractable text')
  validateExtractedTextSize(documents)
  return documents
}

export async function splitKnowledgeDocuments(documents: Document[]): Promise<Document[]> {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: KNOWLEDGE_CHUNK_SIZE,
    chunkOverlap: KNOWLEDGE_CHUNK_OVERLAP
  })
  return splitter.splitDocuments(documents)
}
