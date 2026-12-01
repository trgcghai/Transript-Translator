const ffmpegDownloadUrl = 'https://ffmpeg.org/download.html'

export async function openFfmpegDownloadPage(
  openExternal: (url: string) => Promise<void>
): Promise<void> {
  await openExternal(ffmpegDownloadUrl)
}
