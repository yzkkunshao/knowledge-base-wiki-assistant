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

    this.db.run(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        mount_path TEXT NOT NULL,
        status TEXT DEFAULT 'developing',
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS feedbacks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        status TEXT DEFAULT 'open',
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);
  }

  getProject(id: string): { id: string; name: string; mount_path: string; status: string; created_at: string; updated_at: string } | undefined {
    return this.db.query('SELECT * FROM projects WHERE id = ?').get(id) as any;
  }

  upsertProject(id: string, name: string, mountPath: string, status: string): void {
    this.db.run(
      'INSERT INTO projects (id, name, mount_path, status) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=?, mount_path=?, status=?, updated_at=datetime(\'now\')',
      [id, name, mountPath, status, name, mountPath, status]
    );
  }

  updateProjectStatus(id: string, status: string): void {
    this.db.run('UPDATE projects SET status = ?, updated_at = datetime(\'now\') WHERE id = ?', [status, id]);
  }

  getFeedbacks(projectId: string): any[] {
    return this.db.query('SELECT * FROM feedbacks WHERE project_id = ? ORDER BY created_at DESC').all(projectId);
  }

  getFeedback(id: string): any {
    return this.db.query('SELECT * FROM feedbacks WHERE id = ?').get(id);
  }

  insertFeedback(id: string, projectId: string, filePath: string): void {
    this.db.run('INSERT INTO feedbacks (id, project_id, file_path) VALUES (?, ?, ?)', [id, projectId, filePath]);
  }

  updateFeedbackStatus(id: string, status: string): void {
    this.db.run('UPDATE feedbacks SET status = ?, updated_at = datetime(\'now\') WHERE id = ?', [status, id]);
  }

  getDatabase(): Database {
    return this.db;
  }
}
