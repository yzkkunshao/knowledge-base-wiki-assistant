// database/database-manager.ts
import { Database } from "bun:sqlite";
import { DATABASE_PATH } from "./config";

export class DatabaseManager {
  private static instance: DatabaseManager;
  private db: Database;

  private constructor() {
    this.db = new Database(DATABASE_PATH);
    this.initialize();
  }

  static getInstance(): DatabaseManager {
    if (!DatabaseManager.instance) {
      DatabaseManager.instance = new DatabaseManager();
    }
    return DatabaseManager.instance;
  }

  private initialize() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS codebase_index (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        codebase_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        file_type TEXT,
        size INTEGER,
        indexed_at TEXT DEFAULT (datetime('now')),
        UNIQUE(codebase_id, file_path)
      )
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS ui_states (
        state_id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS action_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action_id TEXT NOT NULL,
        session_id TEXT,
        params TEXT,
        result TEXT,
        success INTEGER,
        duration_ms INTEGER,
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);
  }

  getDatabase(): Database {
    return this.db;
  }
}
