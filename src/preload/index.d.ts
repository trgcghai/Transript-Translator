import type { ConnectionStatus } from '../shared/connection-types'
import type { VideoJobEvent, VideoSessionSummary, VideoStartRequest } from '../shared/video-types'

declare global {
  interface Window {
    api: {
      checkConnections: () => Promise<ConnectionStatus[]>
      selectVideo: () => Promise<VideoSessionSummary | null>
      chooseOutput: (
        sessionId: string,
        targetLanguage: string
      ) => Promise<{ outputId: string; outputName: string } | null>
      startTranslation: (input: VideoStartRequest) => Promise<{ jobId: string }>
      cancelTranslation: (jobId: string) => Promise<void>
      openOutput: (jobId: string) => Promise<void>
      onVideoJobEvent: (callback: (event: VideoJobEvent) => void) => () => void
    }
  }
}

export {}
