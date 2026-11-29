import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

export function buildAudioExtractArgs(
  videoPath: string,
  globalStreamIndex: number,
  outputPath: string
): string[] {
  if (!Number.isInteger(globalStreamIndex) || globalStreamIndex < 0) {
    throw new Error('Invalid audio stream index.')
  }
  return [
    '-v',
    'error',
    '-n',
    '-i',
    videoPath,
    '-map',
    `0:${globalStreamIndex}`,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '64k',
    '-f',
    'mp3',
    outputPath
  ]
}

export async function extractAudio(
  videoPath: string,
  globalStreamIndex: number,
  outputPath: string,
  signal: AbortSignal
): Promise<void> {
  await execFileAsync('ffmpeg', buildAudioExtractArgs(videoPath, globalStreamIndex, outputPath), {
    signal,
    timeout: 0,
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true
  })
}
