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

export interface BatchVideoEntry {
  entryId: string
  displayName: string
  inspection?: VideoInspection
  issue?: string
}

export interface BatchInspection {
  batchId: string
  entries: BatchVideoEntry[]
  message?: string
}

export type VideoSourceSelection =
  | { kind: 'subtitle'; streamIndex: number }
  | { kind: 'audio'; streamIndex: number; sourceLanguage: string }

export interface VideoStartRequest {
  sessionId: string
  source: VideoSourceSelection
  targetLanguage: string
  outputId: string
  audioConsent: boolean
}

export const sourceLanguageOptions = [
  { code: 'ar', name: 'Arabic' },
  { code: 'zh', name: 'Chinese' },
  { code: 'nl', name: 'Dutch' },
  { code: 'en', name: 'English' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'hi', name: 'Hindi' },
  { code: 'id', name: 'Indonesian' },
  { code: 'it', name: 'Italian' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'ms', name: 'Malay' },
  { code: 'pl', name: 'Polish' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'ru', name: 'Russian' },
  { code: 'es', name: 'Spanish' },
  { code: 'sv', name: 'Swedish' },
  { code: 'th', name: 'Thai' },
  { code: 'tr', name: 'Turkish' },
  { code: 'uk', name: 'Ukrainian' },
  { code: 'vi', name: 'Vietnamese' }
] as const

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
