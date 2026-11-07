import Database from 'better-sqlite3'
import { app } from 'electron'
import path from 'path'
import fs from 'fs'
import { initSchema } from './schema.js'

let dbInstance = null

export function getDatabase() {
  if (dbInstance) return dbInstance

  const userDataPath = app.getPath('userData')
  if (!fs.existsSync(userDataPath)) {
    fs.mkdirSync(userDataPath, { recursive: true })
  }

  const dbPath = path.join(userDataPath, 'milu.db')
  console.log(`[Database] Initializing SQLite at: ${dbPath}`)

  dbInstance = new Database(dbPath)

  // Configure high-performance and safety PRAGMAs
  dbInstance.pragma('journal_mode = WAL')
  dbInstance.pragma('synchronous = NORMAL')
  dbInstance.pragma('foreign_keys = ON')

  // Run schema initialization
  initSchema(dbInstance)

  return dbInstance
}

export function closeDatabase() {
  if (dbInstance) {
    console.log('[Database] Closing SQLite connection...')
    dbInstance.close()
    dbInstance = null
  }
}

