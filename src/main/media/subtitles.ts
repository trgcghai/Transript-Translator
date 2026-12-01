import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

export interface SubtitleCue {
  id: number
  start: string
  end: string
  text: string
}

const timestampPattern = /^(\d{2}:\d{2}:\d{2}[,.]\d{3}) --> (\d{2}:\d{2}:\d{2}[,.]\d{3})(?:\s+.*)?$/

export function buildSubtitleExtractArgs(
  videoPath: string,
  globalStreamIndex: number,
  outputPath: string
): string[] {
  if (!Number.isInteger(globalStreamIndex) || globalStreamIndex < 0) {
    throw new Error('Invalid subtitle stream index.')
  }
  return [
    '-v',
    'error',
    '-y',
    '-i',
    videoPath,
    '-map',
    `0:${globalStreamIndex}`,
    '-c:s',
    'srt',
    outputPath
  ]
}

export async function extractSubtitle(
  videoPath: string,
  globalStreamIndex: number,
  outputPath: string,
  signal: AbortSignal
): Promise<void> {
  await execFileAsync(
    'ffmpeg',
    buildSubtitleExtractArgs(videoPath, globalStreamIndex, outputPath),
    {
      signal,
      windowsHide: true
    }
  )
}

function isNextCue(lines: string[], index: number): boolean {
  const line = lines[index]?.trim() ?? ''
  return (
    timestampPattern.test(line) ||
    (/^\d+$/.test(line) && timestampPattern.test(lines[index + 1]?.trim() ?? ''))
  )
}

export function parseSrt(input: string): SubtitleCue[] {
  const lines = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  const cues: SubtitleCue[] = []
  let index = 0

  while (index < lines.length) {
    while (index < lines.length && !lines[index].trim()) index += 1
    if (index >= lines.length) break

    let timestamp = timestampPattern.exec(lines[index].trim())
    if (!timestamp) {
      if (!/^\d+$/.test(lines[index].trim())) throw new Error('Invalid SRT cue number.')
      index += 1
      timestamp = timestampPattern.exec(lines[index]?.trim() ?? '')
    }
    if (!timestamp) throw new Error('Invalid SRT timestamp.')
    index += 1

    const textLines: string[] = []
    while (index < lines.length && !isNextCue(lines, index)) {
      textLines.push(lines[index])
      index += 1
    }
    while (textLines.length && !textLines[textLines.length - 1].trim()) textLines.pop()

    cues.push({
      id: cues.length + 1,
      start: timestamp[1],
      end: timestamp[2],
      text: textLines.join('\n')
    })
  }

  return cues
}

export function serializeSrt(cues: SubtitleCue[]): string {
  if (!cues.length) return ''
  return `${cues.map((cue) => `${cue.id}\n${cue.start} --> ${cue.end}\n${cue.text}`).join('\n\n')}\n`
}
