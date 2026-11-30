import type { ConnectionStatus } from '../shared/connection-types'
import type { VideoJobEvent, VideoSessionSummary, VideoStartRequest } from '../shared/video-types'
import type { BatchInspection } from '../shared/video-types'
import type { KnowledgeJobEvent, KnowledgeSource, KnowledgeUpload } from '../shared/knowledge-types'

declare global {
  interface Window {
    api: {
      checkConnections: () => Promise<ConnectionStatus[]>
      selectVideo: () => Promise<VideoSessionSummary | null>
      chooseVideoFolder: () => Promise<BatchInspection | null>
      chooseOutput: (
        sessionId: string,
        targetLanguage: string
      ) => Promise<{ outputId: string; outputName: string } | null>
      startTranslation: (input: VideoStartRequest) => Promise<{ jobId: string }>
      cancelTranslation: (jobId: string) => Promise<void>
      openOutput: (jobId: string) => Promise<void>
      onVideoJobEvent: (callback: (event: VideoJobEvent) => void) => () => void
      ingestKnowledgeFiles: (files: KnowledgeUpload[]) => Promise<{ jobId: string }>
      listKnowledgeSources: () => Promise<KnowledgeSource[]>
      deleteKnowledgeSource: (sourceId: string) => Promise<void>
      cancelKnowledgeIngestion: (jobId: string) => Promise<void>
      onKnowledgeJobEvent: (callback: (event: KnowledgeJobEvent) => void) => () => void
    }
  }
}

export {}
