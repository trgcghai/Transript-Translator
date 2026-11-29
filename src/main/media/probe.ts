import { execFile } from 'child_process'
import { promisify } from 'util'
import type { AudioStream, SubtitleStream, VideoInspection } from '../../shared/video-types'

const execFileAsync = promisify(execFile)
const textCodecs = new Set(['subrip', 'ass', 'ssa', 'webvtt', 'mov_text'])
const bitmapCodecs = new Set(['hdmv_pgs_subtitle', 'dvd_subtitle', 'dvb_subtitle'])

interface ProbeStream {
  index?: number
  codec_type?: string
  codec_name?: string
  channels?: number
  sample_rate?: string
  disposition?: { default?: number }
  tags?: { language?: string; title?: string }
}

interface ProbeOutput {
  streams?: ProbeStream[]
  format?: { duration?: string }
}

export function parseProbeOutput(json: string): VideoInspection {
  let output: ProbeOutput
  try {
    output = JSON.parse(json) as ProbeOutput
  } catch {
    throw new Error('FFprobe returned invalid metadata.')
  }

  const streams = Array.isArray(output.streams) ? output.streams : []
  const hasVideo = streams.some((stream) => stream.codec_type === 'video')
  if (!hasVideo) throw new Error('No video stream was found in the selected file.')

  const subtitles: SubtitleStream[] = streams
    .filter((stream) => stream.codec_type === 'subtitle')
    .map((stream) => {
      const codec = stream.codec_name ?? 'unknown'
      return {
        index: stream.index ?? -1,
        language: stream.tags?.language,
        title: stream.tags?.title,
        codec,
        kind: textCodecs.has(codec) ? 'text' : bitmapCodecs.has(codec) ? 'bitmap' : 'unsupported'
      }
    })

  const audio: AudioStream[] = streams
    .filter((stream) => stream.codec_type === 'audio')
    .map((stream) => {
      const sampleRate = Number.parseInt(stream.sample_rate ?? '', 10)
      return {
        index: stream.index ?? -1,
        language: stream.tags?.language,
        title: stream.tags?.title,
        codec: stream.codec_name ?? 'unknown',
        ...(Number.isFinite(stream.channels) ? { channels: stream.channels } : {}),
        ...(Number.isFinite(sampleRate) ? { sampleRate } : {}),
        isDefault: stream.disposition?.default === 1
      }
    })

  const durationSeconds = Number.parseFloat(output.format?.duration ?? '0')
  return {
    hasVideo,
    durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 0,
    subtitles,
    audio
  }
}

export async function probeVideo(filePath: string): Promise<VideoInspection> {
  const { stdout } = await execFileAsync(
    'ffprobe',
    ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', filePath],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, timeout: 30000, windowsHide: true }
  )
  return parseProbeOutput(stdout)
}
