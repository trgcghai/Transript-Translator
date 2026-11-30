import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join, basename, resolve } from 'path'
import { randomUUID } from 'crypto'
import { access } from 'fs/promises'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { loadServiceConfig } from './services/config'
import type { ServiceConfig } from './services/config'
import { ConnectionManager } from './services/connections'
import { checkMediaTools } from './media/tools'
import { probeVideo } from './media/probe'
import { buildDefaultOutputName, VideoJobManager } from './jobs/video-job-manager'
import { KnowledgeIngestionManager } from './jobs/knowledge-ingestion-manager'
import { inspectVideoFolder } from './jobs/batch-video-manager'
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
import type { BatchInspection, VideoInspection, VideoSessionSummary } from '../shared/video-types'
import type { KnowledgeJobEvent } from '../shared/knowledge-types'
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
let videoJobManager: VideoJobManager | undefined
let knowledgeLibraryCoordinator: KnowledgeLibraryCoordinator | undefined
let knowledgeStore: KnowledgeStore | undefined
let knowledgeIngestionManager: KnowledgeIngestionManager | undefined
let mainWindow: BrowserWindow | undefined
let isQuitting = false
const videos = new Map<string, StoredVideo>()
const outputSelections = new Map<string, StoredOutput>()
const jobOutputs = new Map<string, string>()
const batchVideos = new Map<string, Map<string, StoredVideo>>()

function authorize(event: Electron.IpcMainInvokeEvent): void {
  assertMainFrame(event.senderFrame, mainWindow?.webContents.mainFrame)
}

function requireKnowledgeCoordinator(): KnowledgeLibraryCoordinator {
  if (!knowledgeLibraryCoordinator) throw new Error('Reference library is unavailable.')
  return knowledgeLibraryCoordinator
}

function requireKnowledgeStore(): KnowledgeStore {
  if (!serviceConfig || !connectionManager?.getQdrantClient()) {
    throw new Error('Configure QDRANT_URL and restart the app to use the reference library.')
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
    throw new Error('Configure NINEROUTER_EMBEDDING_MODEL to index reference files.')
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

ipcMain.handle('connections:check', async (event) => {
  authorize(event)
  return connectionManager?.checkAll() ?? []
})

ipcMain.handle('video:select', async (event): Promise<VideoSessionSummary | null> => {
  authorize(event)
  const tools = await checkMediaTools()
  if (!tools.ffmpeg || !tools.ffprobe) throw new Error(tools.message)
  const selection = await dialog.showOpenDialog(mainWindow!, {
    title: 'Select a video to translate',
    properties: ['openFile'],
    filters: [
      {
        name: 'Video files',
        extensions: ['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', 'mpeg', 'mpg', 'ts']
      }
    ]
  })
  if (selection.canceled || !selection.filePaths[0]) return null

  let inspection: VideoInspection
  try {
    inspection = await probeVideo(selection.filePaths[0])
  } catch {
    throw new Error(
      'Could not inspect this video. Check that it is readable and supported by FFprobe.'
    )
  }
  const sessionId = randomUUID()
  const displayName = basename(selection.filePaths[0])
  videos.set(sessionId, { path: selection.filePaths[0], displayName, inspection })
  return { sessionId, displayName, ...inspection }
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
  return batch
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
  if (
    process.platform === 'win32'
      ? chosenPath.toLowerCase() === sourcePath.toLowerCase()
      : chosenPath === sourcePath
  ) {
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
      audioConsent?: unknown
      targetLanguage?: unknown
      outputId?: unknown
    }
  ) => {
    authorize(event)
    if (
      typeof input?.sessionId !== 'string' ||
      !input.source ||
      typeof input.targetLanguage !== 'string' ||
      typeof input.outputId !== 'string'
    ) {
      throw new Error('Invalid video translation request.')
    }
    const video = videos.get(input?.sessionId)
    const output = outputSelections.get(input?.outputId)
    if (!video || !output) throw new Error('Video or output selection expired. Select them again.')
    assertOutputSession(input.sessionId, output.sessionId)
    if (input.targetLanguage !== output.targetLanguage) {
      throw new Error('Output selection does not match target language.')
    }
    const source = authorizeVideoSource(video.inspection, input.source, input.audioConsent)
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
    outputSelections.delete(input.outputId)
    let jobId: string
    try {
      const started = await videoJobManager.start({
        videoPath: video.path,
        source,
        sourceSubtitleCodecs: video.inspection.subtitles.map((subtitle) => subtitle.codec),
        targetLanguage: output.targetLanguage,
        outputPath: output.path,
        overwriteAllowed: output.overwriteAllowed
      })
      jobId = started.jobId
    } catch (error) {
      outputSelections.set(input.outputId, output)
      throw error
    }
    jobOutputs.set(jobId, output.path)
    return { jobId }
  }
)

ipcMain.handle('video:cancel', async (event, jobId: string) => {
  authorize(event)
  await videoJobManager?.cancel(jobId)
})

ipcMain.handle('video:open-output', async (event, jobId: string) => {
  authorize(event)
  const outputPath = jobOutputs.get(jobId)
  if (!outputPath) throw new Error('Completed output was not found.')
  shell.showItemInFolder(outputPath)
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
    width: 900,
    height: 760,
    minWidth: 700,
    minHeight: 620,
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

app.whenReady().then(() => {
  const configResult = loadServiceConfig(app.isPackaged, app.getPath('exe'), process.cwd())
  serviceConfig = configResult.config
  connectionManager = new ConnectionManager(configResult)
  knowledgeLibraryCoordinator = new KnowledgeLibraryCoordinator()
  videoJobManager = new VideoJobManager(
    (jobEvent) => {
      mainWindow?.webContents.send('video:job-event', jobEvent)
    },
    {
      retrieveKnowledge: connectionManager.getQdrantClient()
        ? createKnowledgeRetriever(requireKnowledgeStore())
        : undefined,
      withKnowledgeLock: (operation) => requireKnowledgeCoordinator().runExclusive(operation)
    }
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
  void Promise.all([videoJobManager?.cancelAll(), knowledgeIngestionManager?.cancelAll()])
    .then(() => connectionManager?.close())
    .finally(() => app.quit())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
