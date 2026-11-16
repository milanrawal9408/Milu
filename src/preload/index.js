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
  },

  // Startup greeting coordination methods
  greeting: {
    claimStartupGreeting: () => ipcRenderer.invoke('greeting:claim-startup'),
    resetSession: () => ipcRenderer.invoke('greeting:reset-session'),
    isFullscreenSuppressed: () => ipcRenderer.invoke('app:is-fullscreen-suppressed'),
    onTriggerDelayed: (callback) => {
      const listener = () => callback()
      ipcRenderer.on('greeting:trigger-delayed', listener)
      return () => ipcRenderer.removeListener('greeting:trigger-delayed', listener)
    }
  },

  // Durable settings persistence methods (settings.json in userData)
  settings: {
    getSync: (key) => ipcRenderer.sendSync('settings:get-sync', key),
    get: (key) => ipcRenderer.invoke('settings:get', key),
    set: (payload) => ipcRenderer.invoke('settings:set', payload),
    setSync: (payload) => ipcRenderer.sendSync('settings:set-sync', payload)
  },

  // System notification dispatch
  notification: {
    show: (payload) => ipcRenderer.invoke('notification:show', payload)
  },

  // Windows GSMTC Media Session Controls & Metadata
  media: {
    getState: () => ipcRenderer.invoke('media:get-state'),
    play: () => ipcRenderer.invoke('media:play'),
    pause: () => ipcRenderer.invoke('media:pause'),
    toggle: () => ipcRenderer.invoke('media:toggle'),
    next: () => ipcRenderer.invoke('media:next'),
    prev: () => ipcRenderer.invoke('media:prev'),
    seek: (seconds) => ipcRenderer.invoke('media:seek', seconds),
    onStateChange: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('media:state-changed', listener)
      return () => {
        ipcRenderer.removeListener('media:state-changed', listener)
      }
    }
  }
})
