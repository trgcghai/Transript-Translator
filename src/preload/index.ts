import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  checkConnections: () => ipcRenderer.invoke('connections:check'),
  selectVideo: () => ipcRenderer.invoke('video:select'),
  chooseOutput: (sessionId: string, targetLanguage: string) =>
    ipcRenderer.invoke('video:choose-output', { sessionId, targetLanguage }),
  startTranslation: (input: {
    sessionId: string
    streamIndex: number
    targetLanguage: string
    outputId: string
  }) => ipcRenderer.invoke('video:start', input),
  cancelTranslation: (jobId: string) => ipcRenderer.invoke('video:cancel', jobId),
  openOutput: (jobId: string) => ipcRenderer.invoke('video:open-output', jobId),
  onVideoJobEvent: (callback: (event: import('../shared/video-types').VideoJobEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: import('../shared/video-types').VideoJobEvent
    ) => callback(payload)
    ipcRenderer.on('video:job-event', listener)
    return () => ipcRenderer.removeListener('video:job-event', listener)
  }
})
