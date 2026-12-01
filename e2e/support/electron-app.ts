import { _electron as electron } from 'playwright'
import type { ElectronApplication } from 'playwright'

export interface ElectronTestPaths {
  userDataPath: string
  inputPath: string
  outputPath: string
}

export async function launchTestApp(paths: ElectronTestPaths): Promise<ElectronApplication> {
  const app = await electron.launch({
    args: [`--user-data-dir=${paths.userDataPath}`, process.cwd()]
  })
  try {
    await app.evaluate(
      ({ dialog }, dialogPaths) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [dialogPaths.inputPath]
        })
        dialog.showSaveDialog = async () => ({
          canceled: false,
          filePath: dialogPaths.outputPath
        })
      },
      { inputPath: paths.inputPath, outputPath: paths.outputPath }
    )
    return app
  } catch (error) {
    await app.close()
    throw error
  }
}
