import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { VideoStartRequest } from '../shared/video-types'
import type { BatchInspection, BatchJobEvent, BatchVideoReviewRequest } from '../shared/video-types'
import type { KnowledgeJobEvent, KnowledgeUpload } from '../shared/knowledge-types'
import type { ConnectionService, ConnectionSettings } from '../shared/connection-types'

contextBridge.exposeInMainWorld('api', {
  checkConnections: () => ipcRenderer.invoke('connections:check'),
  getConnectionSettings: (): Promise<ConnectionSettings> =>
    ipcRenderer.invoke('connections:get-settings'),
  saveConnectionSettings: (settings: ConnectionSettings): Promise<void> =>
    ipcRenderer.invoke('connections:save-settings', settings),
  checkConnection: (service: ConnectionService, settings: ConnectionSettings) =>
    ipcRenderer.invoke('connections:check-one', service, settings),
  checkAllConnections: (settings: ConnectionSettings) =>
    ipcRenderer.invoke('connections:check-all', settings),
  checkMediaTools: (): Promise<{ ffmpeg: boolean; ffprobe: boolean; message?: string }> =>
    ipcRenderer.invoke('media:check-tools'),
  openFfmpegDownloadPage: (): Promise<void> => ipcRenderer.invoke('media:open-ffmpeg-download'),
  selectVideo: () => ipcRenderer.invoke('video:select'),
  selectDroppedVideo: (file: File) => {
    const filePath = webUtils.getPathForFile(file)
    if (!filePath) throw new Error('Could not access the dropped video file path.')
    return ipcRenderer.invoke('video:inspect-dropped', filePath)
  },
  chooseVideoFolder: (): Promise<BatchInspection | null> =>
    ipcRenderer.invoke('video:choose-folder'),
  inspectDroppedVideoFolder: (file: File): Promise<BatchInspection> => {
    const folderPath = webUtils.getPathForFile(file)
    if (!folderPath) throw new Error('Could not access the dropped folder path.')
    return ipcRenderer.invoke('video:inspect-dropped-folder', folderPath)
  },
  chooseBatchOutputDirectory: (batchId: string) =>
    ipcRenderer.invoke('video:batch-output', batchId),
  reviewVideoBatch: (input: BatchVideoReviewRequest) =>
    ipcRenderer.invoke('video:batch-review', input),
  startVideoBatch: (batchId: string) => ipcRenderer.invoke('video:batch-start', batchId),
  stopVideoBatch: (batchId: string) => ipcRenderer.invoke('video:batch-stop', batchId),
  onBatchJobEvent: (callback: (event: BatchJobEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: BatchJobEvent) =>
      callback(payload)
    ipcRenderer.on('video:batch-event', listener)
    return () => ipcRenderer.removeListener('video:batch-event', listener)
  },
  chooseOutput: (sessionId: string, targetLanguage: string) =>
    ipcRenderer.invoke('video:choose-output', { sessionId, targetLanguage }),
  startTranslation: (input: VideoStartRequest) => ipcRenderer.invoke('video:start', input),
  cancelTranslation: (jobId: string) => ipcRenderer.invoke('video:cancel', jobId),
  openOutputFolder: (jobId: string) => ipcRenderer.invoke('video:open-output-folder', jobId),
  openBatchOutputFolder: (batchId: string) =>
    ipcRenderer.invoke('video:batch-open-output-folder', batchId),
  onVideoJobEvent: (callback: (event: import('../shared/video-types').VideoJobEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: import('../shared/video-types').VideoJobEvent
    ) => callback(payload)
    ipcRenderer.on('video:job-event', listener)
    return () => ipcRenderer.removeListener('video:job-event', listener)
  },
  ingestKnowledgeFiles: (files: KnowledgeUpload[]) => ipcRenderer.invoke('knowledge:ingest', files),
  listKnowledgeSources: () => ipcRenderer.invoke('knowledge:list'),
  deleteKnowledgeSource: (sourceId: string) => ipcRenderer.invoke('knowledge:delete', sourceId),
  cancelKnowledgeIngestion: (jobId: string) => ipcRenderer.invoke('knowledge:cancel', jobId),
  onKnowledgeJobEvent: (callback: (event: KnowledgeJobEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: KnowledgeJobEvent) =>
      callback(payload)
    ipcRenderer.on('knowledge:job-event', listener)
    return () => ipcRenderer.removeListener('knowledge:job-event', listener)
  }
})
