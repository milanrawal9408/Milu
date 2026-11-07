import { app, BrowserWindow, ipcMain } from 'electron'
import { createIslandWindow } from './window.js'
import { registerAllHandlers } from './ipc/index.js'
import { getDatabase, closeDatabase } from './db/index.js'

let mainWindow = null

// Enforce single instance lock
const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    // Initialize Database
    try {
      getDatabase()
    } catch (err) {
      console.error('[Main] Failed to initialize SQLite database:', err)
    }

    // Register IPC Handlers
    registerAllHandlers(ipcMain, () => mainWindow)

    // Create Main Island Window
    mainWindow = createIslandWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createIslandWindow()
      }
    })
  })

  app.on('before-quit', () => {
    closeDatabase()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}

