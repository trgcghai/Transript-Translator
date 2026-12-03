import { app, shell, BrowserWindow, ipcMain, dialog, safeStorage } from 'electron'
import { join, basename, dirname, extname, isAbsolute, resolve } from 'path'
import { randomUUID } from 'crypto'
import { access, mkdir, readdir, stat } from 'fs/promises'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { normalizeConnectionSettings } from './services/config'
import type { ServiceConfig } from './services/config'
import { ConnectionManager } from './services/connections'
import { ConnectionSettingsStore } from './services/connection-settings-store'
import { checkMediaTools } from './media/tools'
import { openFfmpegDownloadPage } from './media/ffmpeg-download'
import { probeVideo } from './media/probe'
import { buildDefaultOutputName, VideoJobManager } from './jobs/video-job-manager'
import { KnowledgeIngestionManager } from './jobs/knowledge-ingestion-manager'
import { inspectVideoFolder, supportedVideoExtensions } from './jobs/batch-video-manager'
import { BatchVideoManager } from './jobs/batch-video-manager'
import { calculateBatchReadiness } from './jobs/batch-video-selection'
import { KnowledgeLibraryCoordinator } from './knowledge/knowledge-library-coordinator'
import { KnowledgeStore } from './knowledge/knowledge-store'
import { createKnowledgeRetriever } from './knowledge/knowledge-retriever'
import { createEmbeddingModel, createKnowledgeChatModel } from './services/langchain-models'
import {
  assertMainFrame,
  authorizeVideoSource,
  assertOutputSession,
  canStartWithOutput,
  validateOutputRequest,
  validateKnowledgeUploads,
  validateKnowledgeSourceDelete
} from './ipc/authorize'
import type {
  BatchInspection,
  BatchJobEvent,
  BatchReadiness,
  BatchVideoSelection,
  VideoInspection,
  VideoSessionSummary
} from '../shared/video-types'
import type { VideoSourceSelection } from '../shared/video-types'
import type { KnowledgeJobEvent } from '../shared/knowledge-types'
import { connectionSettingNames, emptyConnectionSettings } from '../shared/connection-types'
import type { ConnectionService, ConnectionSettings } from '../shared/connection-types'
import icon from '../../resources/icon.png?asset'

interface StoredVideo {
  path: string
  displayName: string
  inspection: VideoInspection
}

interface StoredOutput {
  sessionId: string
  targetLanguage: string
  path: string
  name: string
  overwriteAllowed: boolean
}

let connectionManager: ConnectionManager | undefined
let serviceConfig: ServiceConfig | undefined
let connectionSettings: ConnectionSettings = { ...emptyConnectionSettings }
let connectionSettingsStore: ConnectionSettingsStore | undefined
let connectionSettingsLoadError: string | undefined
let videoJobManager: VideoJobManager | undefined
let batchVideoManager: BatchVideoManager | undefined
let processingAdmission: 'single' | 'batch' | undefined
let knowledgeLibraryCoordinator: KnowledgeLibraryCoordinator | undefined
let knowledgeStore: KnowledgeStore | undefined
let knowledgeIngestionManager: KnowledgeIngestionManager | undefined
let mainWindow: BrowserWindow | undefined
let isQuitting = false
const videos = new Map<string, StoredVideo>()
const outputSelections = new Map<string, StoredOutput>()
const jobOutputs = new Map<string, string>()
const batchVideos = new Map<string, Map<string, StoredVideo>>()
const batchInspections = new Map<string, BatchInspection>()
const batchSourceFolders = new Map<string, string>()
const batchOutputDirectories = new Map<string, { batchId: string; path: string; name: string }>()
const reviewedBatches = new Map<
  string,
  {
    outputDirectoryId: string
    selections: BatchVideoSelection[]
    readiness: BatchReadiness
    overwriteApprovedEntryIds: string[]
  }
>()

function authorize(event: Electron.IpcMainInvokeEvent): void {
  assertMainFrame(event.senderFrame, mainWindow?.webContents.mainFrame)
}

function pathsMatch(left: string, right: string): boolean {
  const resolvedLeft = resolve(left)
  const resolvedRight = resolve(right)
  return process.platform === 'win32'
    ? resolvedLeft.toLowerCase() === resolvedRight.toLowerCase()
    : resolvedLeft === resolvedRight
}

function validateConnectionSettings(value: unknown): asserts value is ConnectionSettings {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Invalid connection settings.')
  }
  const record = value as Record<string, unknown>
  if (!connectionSettingNames.every((name) => typeof record[name] === 'string')) {
    throw new Error('Invalid connection settings.')
  }
}

function isConnectionService(value: unknown): value is ConnectionService {
  return value === 'postgres' || value === 'qdrant' || value === 'ninerouter'
}

function requireConnectionSettingsStore(): ConnectionSettingsStore {
  if (connectionSettingsLoadError) throw new Error(connectionSettingsLoadError)
  if (!connectionSettingsStore) throw new Error('Connection settings are not ready.')
  return connectionSettingsStore
}

async function applyConnectionSettings(settings: ConnectionSettings): Promise<void> {
  const nextConfig = normalizeConnectionSettings(settings)
  const nextManager = new ConnectionManager(nextConfig)
  const previousManager = connectionManager
  connectionSettings = settings
  serviceConfig = nextConfig.config
  connectionManager = nextManager
  knowledgeStore = undefined
  knowledgeIngestionManager = undefined
  await previousManager?.close()
}

function requireKnowledgeCoordinator(): KnowledgeLibraryCoordinator {
  if (!knowledgeLibraryCoordinator) throw new Error('Reference library is unavailable.')
  return knowledgeLibraryCoordinator
}

function requireKnowledgeStore(): KnowledgeStore {
  if (!serviceConfig || !connectionManager?.getQdrantClient()) {
    throw new Error('Configure Qdrant in Connections to use the reference library.')
  }
  if (!knowledgeStore) {
    const embeddings =
      serviceConfig.ninerouterBaseUrl &&
      serviceConfig.ninerouterApiKey &&
      serviceConfig.ninerouterEmbeddingModel
        ? createEmbeddingModel(serviceConfig)
        : undefined
    knowledgeStore = new KnowledgeStore(
      serviceConfig,
      connectionManager.getQdrantClient()!,
      embeddings
    )
  }
  return knowledgeStore
}

function requireKnowledgeIngestionManager(): KnowledgeIngestionManager {
  if (knowledgeIngestionManager) return knowledgeIngestionManager
  if (!serviceConfig) throw new Error('Reference library is unavailable.')
  if (!serviceConfig.ninerouterEmbeddingModel) {
    throw new Error(
      'Configure the 9router embedding model in Connections to index reference files.'
    )
  }
  const coordinator = requireKnowledgeCoordinator()
  const embeddings = createEmbeddingModel(serviceConfig)
  const chatModel = createKnowledgeChatModel(serviceConfig)
  knowledgeIngestionManager = new KnowledgeIngestionManager({
    store: requireKnowledgeStore(),
    embeddings,
    chatModel,
    embeddingModel: serviceConfig.ninerouterEmbeddingModel,
    withLibraryLock: (operation) => coordinator.runExclusive(operation),
    onEvent: (jobEvent: KnowledgeJobEvent) =>
      mainWindow?.webContents.send('knowledge:job-event', jobEvent)
  })
  return knowledgeIngestionManager
}

async function inspectVideoFile(filePath: string): Promise<VideoSessionSummary> {
  const file = await stat(filePath)
  if (!file.isFile() || !supportedVideoExtensions.has(extname(filePath).toLowerCase())) {
    throw new Error('Select a supported video file.')
  }
  const tools = await checkMediaTools()
  if (!tools.ffmpeg || !tools.ffprobe) throw new Error(tools.message)
  let inspection: VideoInspection
  try {
    inspection = await probeVideo(filePath)
  } catch {
    throw new Error(
      'Could not inspect this video. Check that it is readable and supported by FFprobe.'
    )
  }
  const sessionId = randomUUID()
  const displayName = basename(filePath)
  videos.set(sessionId, { path: filePath, displayName, inspection })
  return { sessionId, displayName, ...inspection }
}

ipcMain.handle('connections:check', async (event) => {
  authorize(event)
  return connectionManager?.checkAll(connectionSettings) ?? []
})

ipcMain.handle('connections:get-settings', (event) => {
  authorize(event)
  requireConnectionSettingsStore()
  return connectionSettings
})

ipcMain.handle('connections:save-settings', async (event, settings: unknown) => {
  authorize(event)
  validateConnectionSettings(settings)
  await requireConnectionSettingsStore().save(settings)
  await applyConnectionSettings(settings)
})

ipcMain.handle('connections:check-one', async (event, service: unknown, settings: unknown) => {
  authorize(event)
  if (!isConnectionService(service)) throw new Error('Invalid connection service.')
  validateConnectionSettings(settings)
  if (!connectionManager) throw new Error('Connection checks are not ready.')
  return connectionManager.check(service, settings)
})

ipcMain.handle('connections:check-all', async (event, settings: unknown) => {
  authorize(event)
  validateConnectionSettings(settings)
  if (!connectionManager) throw new Error('Connection checks are not ready.')
  return connectionManager.checkAll(settings)
})

ipcMain.handle('media:check-tools', (event) => {
  authorize(event)
  return checkMediaTools()
})

ipcMain.handle('media:open-ffmpeg-download', async (event) => {
  authorize(event)
  await openFfmpegDownloadPage((url) => shell.openExternal(url))
})

ipcMain.handle('video:select', async (event): Promise<VideoSessionSummary | null> => {
  authorize(event)
  const selection = await dialog.showOpenDialog(mainWindow!, {
    title: 'Select a video to translate',
    properties: ['openFile'],
    filters: [
      { name: 'Video files', extensions: [...supportedVideoExtensions].map((ext) => ext.slice(1)) }
    ]
  })
  if (selection.canceled || !selection.filePaths[0]) return null
  return inspectVideoFile(selection.filePaths[0])
})

ipcMain.handle('video:inspect-dropped', async (event, filePath: unknown) => {
  authorize(event)
  if (typeof filePath !== 'string' || !isAbsolute(filePath)) {
    throw new Error('Invalid dropped video path.')
  }
  return inspectVideoFile(filePath)
})

ipcMain.handle('video:choose-folder', async (event): Promise<BatchInspection | null> => {
  authorize(event)
  const tools = await checkMediaTools()
  if (!tools.ffmpeg || !tools.ffprobe) throw new Error(tools.message)
  const selection = await dialog.showOpenDialog(mainWindow!, {
    title: 'Select a folder of videos',
    properties: ['openDirectory']
  })
  if (selection.canceled || !selection.filePaths[0]) return null

  let batch: BatchInspection
  try {
    batch = await inspectVideoFolder(selection.filePaths[0], probeVideo)
  } catch {
    throw new Error('Could not read the selected folder.')
  }
  batchVideos.set(
    batch.batchId,
    new Map(
      batch.entries.flatMap((entry) =>
        entry.inspection
          ? [
              [
                entry.entryId,
                {
                  path: join(selection.filePaths[0], entry.displayName),
                  displayName: entry.displayName,
                  inspection: entry.inspection
                }
              ] as const
            ]
          : []
      )
    )
  )
  const sourceFolder = resolve(selection.filePaths[0])
  const outputDirectoryId = randomUUID()
  const outputDirectoryPath = join(sourceFolder, 'result')
  const defaultOutput = {
    outputDirectoryId,
    outputDirectoryName: basename(outputDirectoryPath)
  }
  const batchWithDefaultOutput: BatchInspection = {
    ...batch,
    defaultOutput
  }
  batchOutputDirectories.set(outputDirectoryId, {
    batchId: batch.batchId,
    path: outputDirectoryPath,
    name: defaultOutput.outputDirectoryName
  })
  batchInspections.set(batch.batchId, batchWithDefaultOutput)
  batchSourceFolders.set(batch.batchId, sourceFolder)
  return batchWithDefaultOutput
})

ipcMain.handle('video:batch-output', async (event, batchId: unknown) => {
  authorize(event)
  if (typeof batchId !== 'string' || !batchVideos.has(batchId)) {
    throw new Error('Unknown video batch.')
  }
  const selection = await dialog.showOpenDialog(mainWindow!, {
    title: 'Choose the batch output folder',
    properties: ['openDirectory', 'createDirectory']
  })
  if (selection.canceled || !selection.filePaths[0]) return null
  const outputDirectoryId = randomUUID()
  const directory = resolve(selection.filePaths[0])
  const name = basename(directory)
  batchOutputDirectories.set(outputDirectoryId, { batchId, path: directory, name })
  return { outputDirectoryId, outputDirectoryName: name }
})

ipcMain.handle('video:batch-review', async (event, input: unknown): Promise<BatchReadiness> => {
  authorize(event)
  if (!input || typeof input !== 'object') throw new Error('Invalid batch review request.')
  const request = input as Record<string, unknown>
  if (
    typeof request.batchId !== 'string' ||
    typeof request.outputDirectoryId !== 'string' ||
    !Array.isArray(request.selections) ||
    !Array.isArray(request.overwriteApprovedEntryIds) ||
    !request.overwriteApprovedEntryIds.every((id) => typeof id === 'string') ||
    !Array.isArray(request.excludedEntryIds) ||
    !request.excludedEntryIds.every((id) => typeof id === 'string')
  ) {
    throw new Error('Invalid batch review request.')
  }
  const batchEntries = batchVideos.get(request.batchId)
  const batch = batchInspections.get(request.batchId)
  const outputDirectory = batchOutputDirectories.get(request.outputDirectoryId)
  if (!batchEntries || !batch || !outputDirectory || outputDirectory.batchId !== request.batchId) {
    throw new Error('Batch or output folder selection expired.')
  }
  const excludedEntryIds = request.excludedEntryIds as string[]
  if (
    new Set(excludedEntryIds).size !== excludedEntryIds.length ||
    excludedEntryIds.some((entryId) => !batch.entries.some((entry) => entry.entryId === entryId))
  ) {
    throw new Error('Invalid batch entry exclusions.')
  }
  const selections = request.selections.map((candidate) => {
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      !('entryId' in candidate) ||
      typeof candidate.entryId !== 'string'
    ) {
      throw new Error('Invalid video configuration.')
    }
    const video = batchEntries.get(candidate.entryId)
    if (
      !video ||
      !('source' in candidate) ||
      !('targetLanguage' in candidate) ||
      typeof candidate.targetLanguage !== 'string'
    ) {
      throw new Error('Invalid video configuration.')
    }
    return {
      entryId: candidate.entryId,
      source: candidate.source as VideoSourceSelection,
      sourceSubtitleCodecs: video.inspection.subtitles.map((subtitle) => subtitle.codec),
      targetLanguage: candidate.targetLanguage
    }
  })
  let outputEntries: import('fs').Dirent[]
  try {
    outputEntries = await readdir(outputDirectory.path, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new Error('Could not read the selected output folder.', { cause: error })
    }
    outputEntries = []
  }
  const sourceFolder = batchSourceFolders.get(request.batchId)
  const normalizedSourceFolder = sourceFolder?.toLowerCase()
  const normalizedOutputFolder = resolve(outputDirectory.path).toLowerCase()
  const outputDirectoryContainsSources =
    process.platform === 'win32'
      ? normalizedSourceFolder === normalizedOutputFolder
      : sourceFolder === resolve(outputDirectory.path)
  const readiness = calculateBatchReadiness(
    batch,
    selections,
    outputEntries.filter((entry) => entry.isFile()).map((entry) => entry.name),
    request.overwriteApprovedEntryIds as string[],
    Boolean(
      serviceConfig?.ninerouterBaseUrl &&
      serviceConfig.ninerouterApiKey &&
      serviceConfig.ninerouterSttModel
    ),
    outputEntries.filter((entry) => !entry.isFile()).map((entry) => entry.name),
    outputDirectoryContainsSources,
    excludedEntryIds
  )
  reviewedBatches.set(request.batchId, {
    outputDirectoryId: request.outputDirectoryId,
    selections,
    readiness,
    overwriteApprovedEntryIds: request.overwriteApprovedEntryIds as string[]
  })
  return readiness
})

ipcMain.handle('video:batch-start', async (event, batchId: unknown) => {
  authorize(event)
  if (typeof batchId !== 'string') throw new Error('Invalid video batch.')
  const reviewed = reviewedBatches.get(batchId)
  const batch = batchInspections.get(batchId)
  const videosInBatch = batchVideos.get(batchId)
  const directory = reviewed && batchOutputDirectories.get(reviewed.outputDirectoryId)
  if (!reviewed || !batch || !videosInBatch || !directory) {
    throw new Error('Review this batch before starting it.')
  }
  if (!reviewed.readiness.entries.some((entry) => entry.eligible)) {
    throw new Error('No videos are ready to process.')
  }
  const selections = new Map(reviewed.selections.map((selection) => [selection.entryId, selection]))
  const readinessById = new Map(reviewed.readiness.entries.map((entry) => [entry.entryId, entry]))
  const items = batch.entries
    .filter((entry) => readinessById.has(entry.entryId))
    .map((entry) => {
      const video = videosInBatch.get(entry.entryId)
      const selection = selections.get(entry.entryId)
      const ready = readinessById.get(entry.entryId)
      if (!video || !selection || !ready?.eligible || !ready.outputName) {
        return { entryId: entry.entryId, displayName: entry.displayName }
      }
      return {
        entryId: entry.entryId,
        displayName: entry.displayName,
        video: {
          videoPath: video.path,
          durationSeconds: video.inspection.durationSeconds,
          source: selection.source,
          sourceSubtitles: video.inspection.subtitles,
          targetLanguage: selection.targetLanguage.trim(),
          outputPath: join(directory.path, ready.outputName),
          overwriteAllowed: reviewed.overwriteApprovedEntryIds.includes(entry.entryId)
        }
      }
    })
  if (!batchVideoManager) throw new Error('Batch video processing is unavailable.')
  if (processingAdmission || videoJobManager?.isRunning()) {
    throw new Error('Finish current video processing before starting another batch.')
  }
  await mkdir(directory.path, { recursive: true })
  processingAdmission = 'batch'
  try {
    await batchVideoManager.start(batchId, items, reviewed.readiness)
    void batchVideoManager.whenIdle(batchId).then(() => {
      if (processingAdmission === 'batch') processingAdmission = undefined
    })
  } catch (error) {
    processingAdmission = undefined
    throw error
  }
  return { batchId }
})

ipcMain.handle('video:batch-stop', async (event, batchId: unknown) => {
  authorize(event)
  if (typeof batchId !== 'string') throw new Error('Invalid video batch.')
  await batchVideoManager?.stop(batchId)
})

ipcMain.handle('video:choose-output', async (event, input: unknown) => {
  authorize(event)
  validateOutputRequest(input)
  const video = videos.get(input.sessionId)
  if (!video) throw new Error('Video selection expired. Select the video again.')
  if (!input.targetLanguage.trim()) throw new Error('Target language is required.')

  const selection = await dialog.showSaveDialog(mainWindow!, {
    title: 'Save translated video',
    defaultPath: buildDefaultOutputName(video.displayName, input.targetLanguage),
    filters: [{ name: 'Matroska video', extensions: ['mkv'] }]
  })
  if (!canStartWithOutput(selection.canceled || !selection.filePath, false, false)) return null
  const chosenPath = resolve(selection.filePath)
  const sourcePath = resolve(video.path)
  if (pathsMatch(chosenPath, sourcePath)) {
    throw new Error('Choose a new output file; the source video cannot be replaced.')
  }
  let outputExists = true
  try {
    await access(selection.filePath)
  } catch {
    outputExists = false
  }
  if (outputExists) {
    const confirmation = await dialog.showMessageBox(mainWindow!, {
      type: 'warning',
      buttons: ['Replace file', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: 'This output file already exists. Replace it?'
    })
    if (!canStartWithOutput(false, true, confirmation.response === 0)) return null
  }

  const outputId = randomUUID()
  const outputName = basename(selection.filePath)
  outputSelections.set(outputId, {
    sessionId: input.sessionId,
    targetLanguage: input.targetLanguage.trim(),
    path: selection.filePath,
    name: outputName,
    overwriteAllowed: outputExists
  })
  return { outputId, outputName }
})

ipcMain.handle(
  'video:start',
  async (
    event,
    input: {
      sessionId?: unknown
      source?: unknown
      targetLanguage?: unknown
      outputId?: unknown
    }
  ): Promise<{ jobId: string } | null> => {
    authorize(event)
    if (processingAdmission || videoJobManager?.isRunning()) {
      throw new Error('Finish current video processing before starting another video.')
    }
    if (
      typeof input?.sessionId !== 'string' ||
      !input.source ||
      typeof input.targetLanguage !== 'string' ||
      (input.outputId !== undefined && typeof input.outputId !== 'string')
    ) {
      throw new Error('Invalid video translation request.')
    }
    const video = videos.get(input?.sessionId)
    const output =
      typeof input.outputId === 'string' ? outputSelections.get(input.outputId) : undefined
    if (!video || (input.outputId !== undefined && !output)) {
      throw new Error('Video or output selection expired. Select them again.')
    }
    const targetLanguage = input.targetLanguage.trim()
    if (!targetLanguage) throw new Error('Target language is required.')
    if (output) assertOutputSession(input.sessionId, output.sessionId)
    if (output && targetLanguage !== output.targetLanguage) {
      throw new Error('Output selection does not match target language.')
    }
    const outputPath =
      output?.path ??
      join(dirname(video.path), buildDefaultOutputName(video.displayName, targetLanguage))
    if (pathsMatch(outputPath, video.path)) {
      throw new Error('Choose a new output file; the source video cannot be replaced.')
    }
    let outputExists = false
    try {
      const existingOutput = await stat(outputPath)
      if (!existingOutput.isFile()) throw new Error('The output path is not a file.')
      outputExists = true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    let overwriteAllowed = output?.overwriteAllowed ?? false
    if (outputExists && !overwriteAllowed) {
      const confirmation = await dialog.showMessageBox(mainWindow!, {
        type: 'warning',
        buttons: ['Replace file', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        message: 'This output file already exists. Replace it?'
      })
      if (!canStartWithOutput(false, true, confirmation.response === 0)) return null
      overwriteAllowed = true
    }
    const source = authorizeVideoSource(video.inspection, input.source)
    if (
      source.kind === 'audio' &&
      (!serviceConfig?.ninerouterBaseUrl ||
        !serviceConfig.ninerouterApiKey ||
        !serviceConfig.ninerouterSttModel)
    ) {
      throw new Error(
        'Configure NINEROUTER_BASE_URL, NINEROUTER_API_KEY, and NINEROUTER_STT_MODEL in .env to transcribe audio.'
      )
    }
    if (!videoJobManager) throw new Error('Video processing is unavailable.')
    processingAdmission = 'single'
    if (input.outputId) outputSelections.delete(input.outputId)
    let jobId: string
    try {
      const started = await videoJobManager.start({
        videoPath: video.path,
        durationSeconds: video.inspection.durationSeconds,
        source,
        sourceSubtitles: video.inspection.subtitles,
        targetLanguage,
        outputPath,
        overwriteAllowed
      })
      jobId = started.jobId
    } catch (error) {
      processingAdmission = undefined
      if (input.outputId && output) outputSelections.set(input.outputId, output)
      throw error
    }
    jobOutputs.set(jobId, outputPath)
    return { jobId }
  }
)

ipcMain.handle('video:cancel', async (event, jobId: string) => {
  authorize(event)
  await videoJobManager?.cancel(jobId)
})

ipcMain.handle('video:open-output-folder', async (event, jobId: string) => {
  authorize(event)
  const outputPath = jobOutputs.get(jobId)
  if (!outputPath) throw new Error('Completed output was not found.')
  const error = await shell.openPath(dirname(outputPath))
  if (error) throw new Error('Could not open the output folder.')
})

ipcMain.handle('video:batch-open-output-folder', async (event, batchId: string) => {
  authorize(event)
  const reviewed = reviewedBatches.get(batchId)
  const outputDirectory = reviewed && batchOutputDirectories.get(reviewed.outputDirectoryId)
  if (!outputDirectory || outputDirectory.batchId !== batchId) {
    throw new Error('Completed batch output folder was not found.')
  }
  const error = await shell.openPath(outputDirectory.path)
  if (error) throw new Error('Could not open the batch output folder.')
})

ipcMain.handle('knowledge:ingest', async (event, input: unknown) => {
  authorize(event)
  validateKnowledgeUploads(input)
  return requireKnowledgeIngestionManager().start(input)
})

ipcMain.handle('knowledge:list', async (event) => {
  authorize(event)
  const coordinator = requireKnowledgeCoordinator()
  const store = requireKnowledgeStore()
  return coordinator.runExclusive(() => store.listKnowledgeSources())
})

ipcMain.handle('knowledge:delete', async (event, sourceId: unknown) => {
  authorize(event)
  const coordinator = requireKnowledgeCoordinator()
  const store = requireKnowledgeStore()
  return coordinator.runExclusive(async () => {
    const sources = await store.listKnowledgeSources()
    validateKnowledgeSourceDelete(
      sourceId,
      sources.map((source) => source.sourceId)
    )
    await store.deleteKnowledgeSource(sourceId)
  })
})

ipcMain.handle('knowledge:cancel', async (event, jobId: unknown) => {
  authorize(event)
  if (typeof jobId !== 'string' || !jobId) throw new Error('Invalid reference indexing job.')
  await requireKnowledgeIngestionManager().cancel(jobId)
})

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 860,
    minWidth: 900,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  connectionSettingsStore = new ConnectionSettingsStore(app.getPath('userData'), safeStorage)
  try {
    connectionSettings = await connectionSettingsStore.load()
  } catch {
    connectionSettingsLoadError =
      'Saved connection settings could not be opened. Existing settings were left untouched.'
    connectionSettings = { ...emptyConnectionSettings }
  }
  await applyConnectionSettings(connectionSettings)
  knowledgeLibraryCoordinator = new KnowledgeLibraryCoordinator()
  videoJobManager = new VideoJobManager(
    (jobEvent) => {
      mainWindow?.webContents.send('video:job-event', jobEvent)
      batchVideoManager?.handleVideoJobEvent(jobEvent)
      if (
        processingAdmission === 'single' &&
        ['completed', 'failed', 'cancelled'].includes(jobEvent.phase)
      ) {
        processingAdmission = undefined
      }
    },
    {
      getConnectionSettings: () => connectionSettings,
      retrieveKnowledge: async (query, signal) => {
        if (!connectionManager?.getQdrantClient()) return []
        return createKnowledgeRetriever(requireKnowledgeStore())(query, signal)
      },
      withKnowledgeLock: (operation) => requireKnowledgeCoordinator().runExclusive(operation)
    }
  )
  batchVideoManager = new BatchVideoManager(
    async (input) => {
      const started = await videoJobManager!.start(input)
      jobOutputs.set(started.jobId, input.outputPath)
      return started
    },
    (jobId) => videoJobManager!.cancel(jobId),
    (batchEvent: BatchJobEvent) => mainWindow?.webContents.send('video:batch-event', batchEvent)
  )
  electronApp.setAppUserModelId('com.transcripttranslator.app')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', (event) => {
  if (isQuitting || (!connectionManager && !videoJobManager && !knowledgeIngestionManager)) return
  event.preventDefault()
  isQuitting = true
  void Promise.all([
    batchVideoManager?.stopAll(),
    videoJobManager?.cancelAll(),
    knowledgeIngestionManager?.cancelAll()
  ])
    .then(() => connectionManager?.close())
    .finally(() => app.quit())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
