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

    this.db.run(`
      CREATE TABLE IF NOT EXISTS component_instances (
        instance_id TEXT PRIMARY KEY,
        component_id TEXT NOT NULL,
        state_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);

    this.db.run(`
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        metadata TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);

    this.db.run(`
      CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id)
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

  // ─── Component Instance Methods ────────────────────

  registerComponentInstance(instance: { instanceId: string; componentId: string; stateId: string; sessionId: string }): void {
    this.db.run(
      'INSERT INTO component_instances (instance_id, component_id, state_id, session_id) VALUES (?, ?, ?, ?) ON CONFLICT(instance_id) DO UPDATE SET component_id=?, state_id=?, session_id=?',
      [instance.instanceId, instance.componentId, instance.stateId, instance.sessionId, instance.componentId, instance.stateId, instance.sessionId]
    );
  }

  getComponentInstancesBySession(sessionId: string): any[] {
    return this.db.query('SELECT * FROM component_instances WHERE session_id = ?').all(sessionId);
  }

  pruneOldComponentInstances(daysOld: number): void {
    this.db.run(
      "DELETE FROM component_instances WHERE created_at < datetime('now', ? || ' days)",
      [`-${daysOld}`]
    );
  }

  // ─── UI State Methods ──────────────────────────────

  getUIState(stateId: string): any | null {
    return this.db.query('SELECT * FROM ui_states WHERE state_id = ?').get(stateId);
  }

  setUIState(stateId: string, data: any): void {
    const jsonStr = typeof data === 'string' ? data : JSON.stringify(data);
    this.db.run(
      'INSERT INTO ui_states (state_id, data, updated_at) VALUES (?, ?, datetime(\'now\')) ON CONFLICT(state_id) DO UPDATE SET data=?, updated_at=datetime(\'now\')',
      [stateId, jsonStr, jsonStr]
    );
  }

  listUIStates(): Array<{ stateId: string; updatedAt: string }> {
    return this.db.query('SELECT state_id as stateId, updated_at as updatedAt FROM ui_states ORDER BY updated_at DESC').all() as any;
  }

  deleteUIState(stateId: string): void {
    this.db.run('DELETE FROM ui_states WHERE state_id = ?', [stateId]);
  }

  // ─── Message Methods ────────────────────────────────

  insertMessage(msg: { id: string; sessionId: string; role: string; content: string; metadata?: string }): void {
    this.db.run(
      'INSERT OR IGNORE INTO messages (id, session_id, role, content, metadata) VALUES (?, ?, ?, ?, ?)',
      [msg.id, msg.sessionId, msg.role, msg.content, msg.metadata ?? null]
    );
  }

  getMessagesBySession(sessionId: string): Array<{ id: string; sessionId: string; role: string; content: string; metadata: string | null; createdAt: string }> {
    return this.db.query('SELECT id, session_id as sessionId, role, content, metadata, created_at as createdAt FROM messages WHERE session_id = ? ORDER BY created_at ASC').all(sessionId) as any;
  }

  copyMessages(fromSessionId: string, toSessionId: string): void {
    const messages = this.db.query('SELECT id, role, content, metadata, created_at FROM messages WHERE session_id = ? ORDER BY created_at ASC').all(fromSessionId) as any[];
    for (const msg of messages) {
      const newId = `${msg.id}_fork_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      this.db.run(
        'INSERT INTO messages (id, session_id, role, content, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [newId, toSessionId, msg.role, msg.content, msg.metadata, msg.created_at]
      );
    }
  }

  // ─── Session Share/Fork Methods ──────────────────────

  updateSdkSessionId(sessionId: string, sdkSessionId: string): void {
    this.db.run('UPDATE sessions SET sdk_session_id = ? WHERE id = ?', [sdkSessionId, sessionId]);
  }

  getSessionByShareToken(token: string): { id: string; sdkSessionId: string; shareToken: string; forkedFrom: string | null; createdAt: string } | undefined {
    return this.db.query('SELECT id, sdk_session_id as sdkSessionId, share_token as shareToken, forked_from as forkedFrom, created_at as createdAt FROM sessions WHERE share_token = ?').get(token) as any;
  }

  createForkSession(newSessionId: string, sdkSessionId: string | null, forkedFrom: string): void {
    this.db.run(
      'INSERT INTO sessions (id, sdk_session_id, forked_from) VALUES (?, ?, ?)',
      [newSessionId, sdkSessionId, forkedFrom]
    );
  }
}
