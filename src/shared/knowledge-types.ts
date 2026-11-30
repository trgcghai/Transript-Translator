export interface KnowledgeUpload {
  fileName: string
  bytes: Uint8Array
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
