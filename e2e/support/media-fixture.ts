import { execFile } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export interface SubtitleVideoFixture {
  inputPath: string
  outputPath: string
}

export async function assertMediaToolsAvailable(): Promise<void> {
  for (const tool of ['ffmpeg', 'ffprobe']) {
    try {
      await execFileAsync(tool, ['-version'])
    } catch (error) {
      throw new Error(`${tool} is required for Playwright E2E. Install it and add it to PATH.`, {
        cause: error
      })
    }
  }
}

export async function createSubtitleVideoFixture(directory: string): Promise<SubtitleVideoFixture> {
  await assertMediaToolsAvailable()
  await mkdir(directory, { recursive: true })
  const subtitlePath = join(directory, 'source.srt')
  const inputPath = join(directory, 'input.mkv')
  const outputPath = join(directory, 'output.mkv')
  await writeFile(subtitlePath, '1\n00:00:00,000 --> 00:00:01,500\nhello e2e\n', 'utf8')
  await execFileAsync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=64x64:d=2',
    '-i',
    subtitlePath,
    '-map',
    '0:v:0',
    '-map',
    '1:s:0',
    '-c:v',
    'mpeg4',
    '-c:s',
    'srt',
    '-shortest',
    inputPath
  ])
  return { inputPath, outputPath }
}
