export type SubtitleKind = 'text' | 'bitmap' | 'unsupported'

export interface SubtitleStream {
  index: number
  language?: string
  title?: string
  codec: string
  kind: SubtitleKind
}

export interface AudioStream {
  index: number
  language?: string
  title?: string
  codec: string
  channels?: number
  sampleRate?: number
  isDefault: boolean
}

export interface VideoInspection {
  hasVideo: boolean
  durationSeconds: number
  subtitles: SubtitleStream[]
  audio: AudioStream[]
}

export interface VideoSessionSummary extends VideoInspection {
  sessionId: string
  displayName: string
}

export type VideoJobPhase =
  | 'extracting'
  | 'extracting-audio'
  | 'transcribing'
  | 'translating'
  | 'muxing'
  | 'completed'
  | 'failed'
  | 'cancelled'

export interface VideoJobEvent {
  jobId: string
  phase: VideoJobPhase
  percent?: number
  outputName?: string
  message?: string
}
