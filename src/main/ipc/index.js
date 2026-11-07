import { registerDbHandlers } from './handlers/dbHandlers.js'
import { registerAppHandlers } from './handlers/appHandlers.js'

export function registerAllHandlers(ipcMain, getWindow) {
  registerDbHandlers(ipcMain)
  registerAppHandlers(ipcMain, getWindow)
}

