export function registerAppHandlers(ipcMain, getWindow) {
  ipcMain.handle('app:minimize', () => {
    const win = getWindow()
    if (win) win.minimize()
  })

  ipcMain.handle('app:close', () => {
    const win = getWindow()
    if (win) win.close()
  })

  ipcMain.handle('app:toggle-pin', () => {
    const win = getWindow()
    if (win) {
      const isPinned = !win.isAlwaysOnTop()
      win.setAlwaysOnTop(isPinned)
      return isPinned
    }
    return false
  })

  ipcMain.handle('app:is-pinned', () => {
    const win = getWindow()
    return win ? win.isAlwaysOnTop() : false
  })
}

