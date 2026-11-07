import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  tasks: {
    getTasks: () => ipcRenderer.invoke('db:get-tasks'),
    createTask: (data) => ipcRenderer.invoke('db:create-task', data),
    toggleTask: (data) => ipcRenderer.invoke('db:toggle-task', data),
    deleteTask: (id) => ipcRenderer.invoke('db:delete-task', id)
  },
  notes: {
    getNotes: () => ipcRenderer.invoke('db:get-notes'),
    saveNote: (data) => ipcRenderer.invoke('db:save-note', data),
    deleteNote: (id) => ipcRenderer.invoke('db:delete-note', id)
  },
  app: {
    minimize: () => ipcRenderer.invoke('app:minimize'),
    close: () => ipcRenderer.invoke('app:close'),
    togglePin: () => ipcRenderer.invoke('app:toggle-pin'),
    isPinned: () => ipcRenderer.invoke('app:is-pinned')
  }
})

