import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)
const mediaTools = ['ffmpeg', 'ffprobe'] as const
type MediaTool = (typeof mediaTools)[number]
type CommandAvailable = (command: MediaTool) => Promise<boolean>

async function commandAvailable(command: MediaTool): Promise<boolean> {
  try {
    await execFileAsync(command, ['-version'], { timeout: 10000, windowsHide: true })
    return true
  } catch {
    return false
  }
}

export async function checkMediaTools(
  isAvailable: CommandAvailable = commandAvailable
): Promise<{ ffmpeg: boolean; ffprobe: boolean; message?: string }> {
  const [ffmpeg, ffprobe] = await Promise.all(mediaTools.map(isAvailable))
  const missing = mediaTools.filter((tool) => !(tool === 'ffmpeg' ? ffmpeg : ffprobe))
  return {
    ffmpeg,
    ffprobe,
    ...(missing.length
      ? { message: `Install ${missing.join(' and ')} and make it available on PATH.` }
      : {})
  }
}
