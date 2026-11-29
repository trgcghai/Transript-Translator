import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  checkConnections: () => ipcRenderer.invoke('connections:check')
})
