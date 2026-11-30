export interface KnowledgeUpload {
  fileName: string
  bytes: Uint8Array
}

export interface KnowledgeSource {
  sourceId: string
  displayName: string
  contentHash: string
  indexedAt: string
  chunkCount: number
  factCount: number
  embeddingModel: string
}

export type KnowledgeJobPhase =
  | 'validating'
  | 'extracting'
  | 'chunking'
  | 'extracting-facts'
  | 'embedding'
  | 'storing'
  | 'completed'
  | 'duplicate'
  | 'failed'
  | 'cancelled'

export interface KnowledgeJobEvent {
  jobId: string
  fileName: string
  phase: KnowledgeJobPhase
  percent?: number
  sourceId?: string
  chunkCount?: number
  factCount?: number
  message?: string
}
