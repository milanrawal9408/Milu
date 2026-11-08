import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  ping: () => ipcRenderer.invoke('app:ping'),
  getInfo: () => ipcRenderer.invoke('app:get-info'),
  minimize: () => ipcRenderer.invoke('app:minimize'),
  close: () => ipcRenderer.invoke('app:close'),
  togglePin: () => ipcRenderer.invoke('app:toggle-pin'),
  isPinned: () => ipcRenderer.invoke('app:is-pinned')
})
