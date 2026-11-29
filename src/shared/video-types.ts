export type SubtitleKind = 'text' | 'bitmap' | 'unsupported'

export interface SubtitleStream {
  index: number
  language?: string
  title?: string
  codec: string
  kind: SubtitleKind
}

export interface VideoInspection {
  hasVideo: boolean
  durationSeconds: number
  subtitles: SubtitleStream[]
}

export interface VideoSessionSummary extends VideoInspection {
  sessionId: string
  displayName: string
}

export type VideoJobPhase =
  'extracting' | 'translating' | 'muxing' | 'completed' | 'failed' | 'cancelled'

export interface VideoJobEvent {
  jobId: string
  phase: VideoJobPhase
  percent?: number
  outputName?: string
  message?: string
}
