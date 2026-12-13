import { contextBridge, ipcRenderer, webUtils } from 'electron'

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
    setBounds: (bounds) => ipcRenderer.send('island:set-bounds', bounds),
    onCursorEnteredBounds: (callback) => {
      const listener = () => callback()
      ipcRenderer.on('island:cursor-entered-bounds', listener)
      return () => ipcRenderer.removeListener('island:cursor-entered-bounds', listener)
    },
    onCursorOutsideCollapse: (callback) => {
      const listener = () => callback()
      ipcRenderer.on('island:cursor-outside-collapse', listener)
      return () => ipcRenderer.removeListener('island:cursor-outside-collapse', listener)
    },
    expand: () => ipcRenderer.invoke('island:expand'),
    collapse: () => ipcRenderer.invoke('island:collapse'),
    getBounds: () => ipcRenderer.invoke('island:get-bounds'),
    getCursorStatus: () => ipcRenderer.invoke('island:get-cursor-status'),
    setIgnoreMouseEvents: (ignore) => ipcRenderer.send('island:set-ignore-mouse-events', ignore),
    setExpanded: (expanded) => ipcRenderer.send('island:set-expanded', expanded),
    onRequestCollapse: (callback) => {
      const listener = () => callback()
      ipcRenderer.on('island:request-collapse', listener)
      return () => ipcRenderer.removeListener('island:request-collapse', listener)
    },
    onToggleHotkey: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = () => callback()
      ipcRenderer.on('island:toggle-hotkey', listener)
      return () => ipcRenderer.removeListener('island:toggle-hotkey', listener)
    },
    onCursorProximity: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('island:cursor-proximity', listener)
      return () => ipcRenderer.removeListener('island:cursor-proximity', listener)
    }
  },

  // Startup greeting coordination methods
  greeting: {
    claimStartupGreeting: () => ipcRenderer.invoke('greeting:claim-startup'),
    resetSession: () => ipcRenderer.invoke('greeting:reset-session'),
    isFullscreenSuppressed: () => ipcRenderer.invoke('app:is-fullscreen-suppressed'),
    canShowGreeting: () => ipcRenderer.invoke('greeting:can-show'),
    onTriggerDelayed: (callback) => {
      const listener = () => callback()
      ipcRenderer.on('greeting:trigger-delayed', listener)
      return () => ipcRenderer.removeListener('greeting:trigger-delayed', listener)
    },
    onShowGreeting: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('island:show-greeting', listener)
      return () => ipcRenderer.removeListener('island:show-greeting', listener)
    }
  },

  // Durable settings persistence & Settings window bridge (settings.json in userData)
  settings: {
    getSync: (key) => ipcRenderer.sendSync('settings:get-sync', key),
    get: (key) => ipcRenderer.invoke('settings:get', key),
    getAll: () => ipcRenderer.invoke('settings:get-all'),
    getLoginItemState: () => ipcRenderer.invoke('settings:get-login-item-state'),
    getHotkeyStatus: () => ipcRenderer.invoke('settings:get-hotkey-status'),
    pauseHotkey: () => ipcRenderer.invoke('settings:pause-hotkey'),
    resumeHotkey: () => ipcRenderer.invoke('settings:resume-hotkey'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    resetDefaults: () => ipcRenderer.invoke('settings:reset-defaults'),
    set: (payload) => ipcRenderer.invoke('settings:set', payload),
    setSync: (payload) => ipcRenderer.sendSync('settings:set-sync', payload),
    openWindow: (section) => ipcRenderer.invoke('settings:open-window', section),
    closeWindow: () => ipcRenderer.invoke('settings:close-window'),
    isWindowOpen: () => ipcRenderer.invoke('settings:is-window-open'),
    getStorageInfo: () => ipcRenderer.invoke('settings:get-storage-info'),
    clearModuleData: (moduleId) => ipcRenderer.invoke('settings:clear-module-data', moduleId),
    onChanged: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, nextSettings) => callback(nextSettings)
      ipcRenderer.on('settings:changed', listener)
      return () => ipcRenderer.removeListener('settings:changed', listener)
    },
    onWindowStateChange: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, state) => callback(state)
      ipcRenderer.on('settings:window-state', listener)
      return () => ipcRenderer.removeListener('settings:window-state', listener)
    },
    onNavigateSection: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, section) => callback(section)
      ipcRenderer.on('settings:navigate-section', listener)
      return () => ipcRenderer.removeListener('settings:navigate-section', listener)
    },
    onModuleDataCleared: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('settings:module-data-cleared', listener)
      return () => ipcRenderer.removeListener('settings:module-data-cleared', listener)
    }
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
  },

  // Quick File Shelf secure bridge (references only; validated in main process)
  shelf: {
    getPathForFile: (file) => {
      try {
        if (!file) return ''
        return webUtils.getPathForFile(file) || ''
      } catch {
        return ''
      }
    },
    pickFiles: () => ipcRenderer.invoke('shelf:pick-files'),
    pickFolders: () => ipcRenderer.invoke('shelf:pick-folders'),
    inspectFiles: (paths) => ipcRenderer.invoke('shelf:inspect-files', paths),
    openFile: (filePath) => ipcRenderer.invoke('shelf:open-file', filePath),
    revealFile: (filePath) => ipcRenderer.invoke('shelf:reveal-file', filePath),
    copyFiles: (paths) => ipcRenderer.invoke('shelf:copy-files', paths)
  },

  // Universal Clipboard secure bridge (monitoring & OS clipboard writes live in main)
  clipboard: {
    getHistory: () => ipcRenderer.invoke('clipboard:get-history'),
    getPauseState: () => ipcRenderer.invoke('clipboard:get-pause-state'),
    togglePause: () => ipcRenderer.invoke('clipboard:toggle-pause'),
    copyItem: (id) => ipcRenderer.invoke('clipboard:copy-item', id),
    togglePin: (id) => ipcRenderer.invoke('clipboard:toggle-pin', id),
    deleteItem: (id) => ipcRenderer.invoke('clipboard:delete-item', id),
    clearUnpinned: () => ipcRenderer.invoke('clipboard:clear-unpinned'),
    openUrl: (url) => ipcRenderer.invoke('clipboard:open-url', url),
    onHistoryUpdated: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, items) => callback(items)
      ipcRenderer.on('clipboard:history-updated', listener)
      return () => {
        ipcRenderer.removeListener('clipboard:history-updated', listener)
      }
    },
    onItemCopied: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, item) => callback(item)
      ipcRenderer.on('clipboard:item-copied', listener)
      return () => {
        ipcRenderer.removeListener('clipboard:item-copied', listener)
      }
    },
    onPauseChanged: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, isPaused) => callback(Boolean(isPaused))
      ipcRenderer.on('clipboard:pause-changed', listener)
      return () => {
        ipcRenderer.removeListener('clipboard:pause-changed', listener)
      }
    }
  },

  // System Monitor telemetry bridge (on-demand sampling, zero background CPU)
  system: {
    getSnapshot: () => ipcRenderer.invoke('system:get-snapshot'),
    startMonitoring: () => ipcRenderer.invoke('system:start-monitoring'),
    stopMonitoring: () => ipcRenderer.invoke('system:stop-monitoring'),
    onMetricsUpdated: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, metrics) => callback(metrics)
      ipcRenderer.on('system:metrics-updated', listener)
      return () => {
        ipcRenderer.removeListener('system:metrics-updated', listener)
      }
    }
  },

  // Clock & Weather bridge (Open-Meteo, free, zero API key)
  weather: {
    searchCities: (query) => ipcRenderer.invoke('weather:search-cities', query),
    getWeather: (params) => ipcRenderer.invoke('weather:get-weather', params)
  },

  // Hardware Awareness & Interactive Companion-Colored HUD bridge
  hud: {
    getState: () => ipcRenderer.invoke('hud:get-state'),
    setVolume: (level) => ipcRenderer.invoke('hud:set-volume', level),
    toggleMute: () => ipcRenderer.invoke('hud:toggle-mute'),
    setBrightness: (level) => ipcRenderer.invoke('hud:set-brightness', level),
    onVolumeChanged: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('hud:volume-changed', listener)
      return () => ipcRenderer.removeListener('hud:volume-changed', listener)
    },
    onBrightnessChanged: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('hud:brightness-changed', listener)
      return () => ipcRenderer.removeListener('hud:brightness-changed', listener)
    },
    onConnectivityChanged: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('hud:connectivity-changed', listener)
      return () => ipcRenderer.removeListener('hud:connectivity-changed', listener)
    },
    onBluetoothDeviceConnected: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('hud:bluetooth-device-connected', listener)
      return () => ipcRenderer.removeListener('hud:bluetooth-device-connected', listener)
    },
    onBluetoothBatteryUpdated: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('hud:bluetooth-battery-updated', listener)
      return () => ipcRenderer.removeListener('hud:bluetooth-battery-updated', listener)
    },
    onSystemToggle: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('hud:system-toggle', listener)
      return () => ipcRenderer.removeListener('hud:system-toggle', listener)
    }
  },

  // Window control & content protection methods
  window: {
    setHideDuringSnipping: (enabled) => ipcRenderer.invoke('window:set-hide-during-snipping', enabled),
    setContentProtection: (enabled) => ipcRenderer.invoke('window:set-content-protection', enabled)
  },

  // Windows 11 Notification Pipeline & Smart OTP Copy
  notifications: {
    onNotification: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, notif) => callback(notif)
      ipcRenderer.on('notifications:incoming', listener)
      return () => ipcRenderer.removeListener('notifications:incoming', listener)
    },
    copyOtp: (code) => ipcRenderer.invoke('notifications:copy-otp', code),
    test: (payload) => ipcRenderer.invoke('notifications:test', payload),
    activate: (notif) => ipcRenderer.invoke('notifications:activate', notif),
    clearAll: (primaryIds) => ipcRenderer.invoke('notifications:clear-all', primaryIds),
    dismiss: (notif) => ipcRenderer.invoke('notifications:dismiss', notif)
  },

  // LRCLIB Synced Lyrics API
  lyrics: {
    fetch: (payload) => ipcRenderer.invoke('lyrics:fetch', payload)
  },

  // Offline File Converter API
  converter: {
    getPathForFile: (file) => {
      try {
        if (!file) return ''
        return webUtils.getPathForFile(file) || ''
      } catch {
        return ''
      }
    },
    pickFiles: () => ipcRenderer.invoke('converter:pick-files'),
    inspectFiles: (paths) => ipcRenderer.invoke('converter:inspect-files', paths),
    getCapabilities: () => ipcRenderer.invoke('converter:get-capabilities'),
    readFileBytes: (filePath) => ipcRenderer.invoke('converter:read-file-bytes', filePath),
    convert: (payload) => ipcRenderer.invoke('converter:convert', payload),
    openFile: (filePath) => ipcRenderer.invoke('converter:open-file', filePath),
    showInFolder: (filePath) => ipcRenderer.invoke('converter:show-in-folder', filePath)
  },

  // Companion Global OS Idle State API
  companion: {
    onIdleState: (callback) => {
      if (typeof callback !== 'function') return () => {}
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('companion:idle-state', listener)
      return () => ipcRenderer.removeListener('companion:idle-state', listener)
    }
  }
})
