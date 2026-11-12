import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  // Root-level helpers for backward compatibility
  ping: () => ipcRenderer.invoke('app:ping'),
  getInfo: () => ipcRenderer.invoke('app:get-info'),
  minimize: () => ipcRenderer.invoke('app:minimize'),
  close: () => ipcRenderer.invoke('app:close'),
  togglePin: () => ipcRenderer.invoke('app:toggle-pin'),
  isPinned: () => ipcRenderer.invoke('app:is-pinned'),

  // Namespaced app methods
  app: {
    ping: () => ipcRenderer.invoke('app:ping'),
    getInfo: () => ipcRenderer.invoke('app:get-info'),
    minimize: () => ipcRenderer.invoke('app:minimize'),
    close: () => ipcRenderer.invoke('app:close'),
    togglePin: () => ipcRenderer.invoke('app:toggle-pin'),
    isPinned: () => ipcRenderer.invoke('app:is-pinned')
  },

  // Namespaced island foundation methods
  island: {
    expand: () => ipcRenderer.invoke('island:expand'),
    collapse: () => ipcRenderer.invoke('island:collapse'),
    getBounds: () => ipcRenderer.invoke('island:get-bounds'),
    getCursorStatus: () => ipcRenderer.invoke('island:get-cursor-status'),
    setIgnoreMouseEvents: (ignore) => ipcRenderer.send('island:set-ignore-mouse-events', ignore),
    setExpanded: (expanded) => ipcRenderer.send('island:set-expanded', expanded),
    notifyPointerActive: () => {},
    onRequestCollapse: (callback) => {
      const listener = () => callback()
      ipcRenderer.on('island:request-collapse', listener)
      return () => ipcRenderer.removeListener('island:request-collapse', listener)
    }
  }
})
