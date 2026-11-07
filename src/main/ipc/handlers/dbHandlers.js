import { getDatabase } from '../../db/index.js'

export function registerDbHandlers(ipcMain) {
  // Tasks handlers
  ipcMain.handle('db:get-tasks', async () => {
    const db = getDatabase()
    const stmt = db.prepare('SELECT * FROM tasks ORDER BY completed ASC, id DESC')
    return stmt.all()
  })

  ipcMain.handle('db:create-task', async (_event, { title, priority = 'normal' }) => {
    if (!title || typeof title !== 'string' || title.trim() === '') {
      throw new Error('Task title cannot be empty')
    }
    const db = getDatabase()
    const stmt = db.prepare('INSERT INTO tasks (title, priority) VALUES (?, ?)')
    const result = stmt.run(title.trim(), priority)
    return { id: result.lastInsertRowid, title: title.trim(), completed: 0, priority }
  })

  ipcMain.handle('db:toggle-task', async (_event, { id, completed }) => {
    const db = getDatabase()
    const stmt = db.prepare('UPDATE tasks SET completed = ? WHERE id = ?')
    stmt.run(completed ? 1 : 0, id)
    return { success: true }
  })

  ipcMain.handle('db:delete-task', async (_event, id) => {
    const db = getDatabase()
    const stmt = db.prepare('DELETE FROM tasks WHERE id = ?')
    stmt.run(id)
    return { success: true }
  })

  // Notes handlers
  ipcMain.handle('db:get-notes', async () => {
    const db = getDatabase()
    const stmt = db.prepare('SELECT * FROM notes ORDER BY updated_at DESC')
    return stmt.all()
  })

  ipcMain.handle('db:save-note', async (_event, { id, title = '', content = '' }) => {
    const db = getDatabase()
    if (id) {
      const stmt = db.prepare(`
        UPDATE notes 
        SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?
      `)
      stmt.run(title, content, id)
      return { id, title, content }
    } else {
      const stmt = db.prepare(`
        INSERT INTO notes (title, content, updated_at) 
        VALUES (?, ?, CURRENT_TIMESTAMP)
      `)
      const result = stmt.run(title, content)
      return { id: result.lastInsertRowid, title, content }
    }
  })

  ipcMain.handle('db:delete-note', async (_event, id) => {
    const db = getDatabase()
    const stmt = db.prepare('DELETE FROM notes WHERE id = ?')
    stmt.run(id)
    return { success: true }
  })
}

