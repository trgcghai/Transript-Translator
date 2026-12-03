import type {
  ConnectionService,
  ConnectionSettings,
  ConnectionStatus
} from '../shared/connection-types'
import type { VideoJobEvent, VideoSessionSummary, VideoStartRequest } from '../shared/video-types'
import type {
  BatchInspection,
  BatchJobEvent,
  BatchReadiness,
  BatchVideoReviewRequest
} from '../shared/video-types'
import type { KnowledgeJobEvent, KnowledgeSource, KnowledgeUpload } from '../shared/knowledge-types'

declare global {
  interface Window {
    api: {
      checkConnections: () => Promise<ConnectionStatus[]>
      getConnectionSettings: () => Promise<ConnectionSettings>
      saveConnectionSettings: (settings: ConnectionSettings) => Promise<void>
      checkConnection: (
        service: ConnectionService,
        settings: ConnectionSettings
      ) => Promise<ConnectionStatus>
      checkAllConnections: (settings: ConnectionSettings) => Promise<ConnectionStatus[]>
      checkMediaTools: () => Promise<{ ffmpeg: boolean; ffprobe: boolean; message?: string }>
      openFfmpegDownloadPage: () => Promise<void>
      selectVideo: () => Promise<VideoSessionSummary | null>
      selectDroppedVideo: (file: File) => Promise<VideoSessionSummary>
      chooseVideoFolder: () => Promise<BatchInspection | null>
      inspectDroppedVideoFolder: (file: File) => Promise<BatchInspection>
      chooseBatchOutputDirectory: (
        batchId: string
      ) => Promise<{ outputDirectoryId: string; outputDirectoryName: string } | null>
      reviewVideoBatch: (input: BatchVideoReviewRequest) => Promise<BatchReadiness>
      startVideoBatch: (batchId: string) => Promise<{ batchId: string }>
      stopVideoBatch: (batchId: string) => Promise<void>
      onBatchJobEvent: (callback: (event: BatchJobEvent) => void) => () => void
      chooseOutput: (
        sessionId: string,
        targetLanguage: string
      ) => Promise<{ outputId: string; outputName: string } | null>
      startTranslation: (input: VideoStartRequest) => Promise<{ jobId: string } | null>
      cancelTranslation: (jobId: string) => Promise<void>
      openOutputFolder: (jobId: string) => Promise<void>
      openBatchOutputFolder: (batchId: string) => Promise<void>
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
