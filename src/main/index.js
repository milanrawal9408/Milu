import { app, BrowserWindow, ipcMain } from 'electron'
import { createIslandWindow } from './window.js'
import { registerIpcHandlers } from './ipc/index.js'
import { initMediaBridge } from './mediaBridge.js'

let mainWindow = null

// Enforce single instance lock
const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  console.log('[Main] Another instance of Milu is already running. Exiting secondary process.')
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.milu.productivityisland')
    }
    // Initialize Windows GSMTC media bridge
    initMediaBridge(() => mainWindow)

    // Register secure IPC handlers
    registerIpcHandlers(ipcMain, () => mainWindow)

    // Create Main Island Window
    mainWindow = createIslandWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createIslandWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
