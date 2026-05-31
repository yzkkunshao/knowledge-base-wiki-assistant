import { Database } from "bun:sqlite";
import { Session } from "./session";
import type { WSClient, IncomingMessage } from "./types";
import type { ActionsManager } from "./actions-manager";
import type { UIStateManager } from "./ui-state-manager";
import type { ComponentManager } from "./component-manager";
import { AIClient } from "./ai-client";
import { DATABASE_PATH } from "../database/config";
import { getPromptForStatus } from "./prompt-loader";
import { DatabaseManager } from "../database/database-manager";

export class WebSocketHandler {
  private db: Database;
  private sessions: Map<string, Session> = new Map();
  private clients: Map<string, WSClient> = new Map();
  private clientSessions: Map<WSClient, string> = new Map();
  private actionsManager?: ActionsManager;
  private uiStateManager?: UIStateManager;
  private componentManager?: ComponentManager;
  private aiClient: AIClient;
  private clientIdCounter = 0;
  private projectStatus: string = process.env.PROJECT_STATUS || 'developing';

  constructor(
    dbPath: string,
    actionsManager?: ActionsManager,
    uiStateManager?: UIStateManager,
    componentManager?: ComponentManager
  ) {
    this.db = new Database(dbPath);
    this.actionsManager = actionsManager;
    this.uiStateManager = uiStateManager;
    this.componentManager = componentManager;
    this.aiClient = new AIClient();

    this.db.run(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        sdk_session_id TEXT,
        message_count INTEGER DEFAULT 0,
        share_token TEXT UNIQUE,
        forked_from TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);

    // Migration: add forked_from column if missing (existing databases)
    try {
      this.db.run('ALTER TABLE sessions ADD COLUMN forked_from TEXT');
    } catch {
      // Column already exists, ignore
    }
  }

  // ─── WebSocket lifecycle ───────────────────────────

  onOpen(ws: WSClient) {
    const clientId = `client_${++this.clientIdCounter}`;
    this.clients.set(clientId, ws);
    this.clientSessions.set(ws, '');

    ws.send(JSON.stringify({
      type: 'codebase_list',
      codebases: this.getCodebases()
    }));

    console.log(`Client connected: ${clientId}`);
  }

  onMessage(ws: WSClient, message: string) {
    try {
      const msg: IncomingMessage = JSON.parse(message);

      switch (msg.type) {
        case 'chat':
          this.handleChat(ws, msg);
          break;
        case 'subscribe':
          this.handleSubscribe(ws, msg);
          break;
        case 'execute_action':
          this.handleExecuteAction(ws, msg);
          break;
        case 'get_file_content':
          this.handleGetFileContent(ws, msg);
          break;
        case 'get_file_tree':
          this.handleGetFileTree(ws, msg);
          break;
        default:
          console.warn(`Unknown message type: ${(msg as any).type}`);
      }
    } catch (error) {
      console.error('Error handling message:', error);
      ws.send(JSON.stringify({
        type: 'error',
        error: (error as Error).message
      }));
    }
  }

  onClose(ws: WSClient) {
    for (const [clientId, client] of this.clients) {
      if (client === ws) {
        const sessionId = this.clientSessions.get(ws);
        if (sessionId) {
          const session = this.sessions.get(sessionId);
          if (session) {
            session.unsubscribe(ws);
            if (!session.hasSubscribers()) {
              this.sessions.delete(sessionId);
            }
          }
        }
        this.clientSessions.delete(ws);
        this.clients.delete(clientId);
        console.log(`Client disconnected: ${clientId}`);
        break;
      }
    }
  }

  // ─── Message handlers ──────────────────────────────

  private handleChat(ws: WSClient, msg: any) {
    const sessionId = msg.sessionId || this.getOrCreateSessionId(ws);
    const session = this.getOrCreateSession(sessionId);
    session.subscribe(ws);

    if (msg.newConversation) {
      session.endConversation();
    }

    // Persist user message
    const dbManager = DatabaseManager.getInstance();
    dbManager.insertMessage({
      id: `user_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      sessionId: sessionId,
      role: 'user',
      content: msg.content,
    });

    // 回显用户消息，确保聊天面板可见
    ws.send(JSON.stringify({
      type: 'user_message',
      content: msg.content,
      sessionId,
    }));

    session.addUserMessage(msg.content);
  }

  private handleSubscribe(ws: WSClient, msg: any) {
    const session = this.sessions.get(msg.sessionId);
    if (session) {
      session.subscribe(ws);
    }
  }

  private async handleExecuteAction(ws: WSClient, msg: any) {
    if (!this.actionsManager) {
      ws.send(JSON.stringify({
        type: 'action_result',
        instanceId: msg.instanceId,
        success: false,
        message: 'Actions manager not available',
        sessionId: msg.sessionId
      }));
      return;
    }

    const session = this.sessions.get(msg.sessionId);
    if (!session) {
      ws.send(JSON.stringify({
        type: 'action_result',
        instanceId: msg.instanceId,
        success: false,
        message: 'Session not found',
        sessionId: msg.sessionId
      }));
      return;
    }

    const context = this.createActionContext(msg.sessionId, session);
    const result = await this.actionsManager.executeAction(msg.instanceId, context);

    ws.send(JSON.stringify({
      type: 'action_result',
      instanceId: msg.instanceId,
      sessionId: msg.sessionId,
      ...result
    }));
  }

  private handleGetFileContent(ws: WSClient, msg: any) {
    // File content is served by the main app directly
    // This handler exists to confirm the message format
    ws.send(JSON.stringify({
      type: 'file_content',
      codebaseId: msg.codebaseId,
      filePath: msg.filePath,
      content: '' // filled by server route
    }));
  }

  private handleGetFileTree(ws: WSClient, msg: any) {
    ws.send(JSON.stringify({
      type: 'file_tree',
      codebaseId: msg.codebaseId,
      tree: [] // filled by server route
    }));
  }

  // ─── Session management ────────────────────────────

  private getOrCreateSessionId(ws: WSClient): string {
    const existing = this.clientSessions.get(ws);
    if (existing) return existing;
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    this.clientSessions.set(ws, sessionId);
    return sessionId;
  }

  private getOrCreateSession(sessionId: string): Session {
    let session = this.sessions.get(sessionId);
    if (!session) {
      const prompt = getPromptForStatus(this.projectStatus as any);
      session = new Session(sessionId, this.db, this.actionsManager, prompt);
      this.sessions.set(sessionId, session);

      this.db.run(
        'INSERT INTO sessions (id) VALUES (?) ON CONFLICT(id) DO UPDATE SET updated_at = datetime(\'now\')',
        [sessionId]
      );
    }
    return session;
  }

  // ─── ActionContext ──────────────────────────────────

  private createActionContext(sessionId: string, session: any): any {
    const self = this;

    return {
      sessionId,

      codebaseAPI: {
        listCodebases() {
          return self.getCodebases();
        },
        getCodebasePath(name: string) {
          const codebases = self.getCodebases();
          const cb = codebases.find(c => c.name === name || c.id === name);
          return cb?.path || '';
        }
      },

      callAgent: async (options: any) => {
        console.log('[ActionContext] callAgent() called:', {
          model: options.model || "haiku",
          promptLength: options.prompt?.length
        });

        const result = await self.aiClient.querySingle(options.prompt, {
          model: options.model || "haiku",
          maxTurns: 1
        });

        try {
          const jsonMatch = result.match(/```json\s*\n([\s\S]*?)\n```/) || result.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            return JSON.parse(jsonMatch[1] || jsonMatch[0]);
          }
        } catch {
          // Return text if not JSON
        }

        return result;
      },

      notify: (message: string, options?: any) => {
        console.log('Notification:', message, options);
        self.broadcastActionNotification(sessionId, { message, options });
      },

      fetch: async (url: string, options?: RequestInit) => {
        return fetch(url, options);
      },

      log: (message: string, level?: string) => {
        const prefix = level === 'error' ? '❌' : level === 'warn' ? '⚠️' : 'ℹ️';
        console.log(`${prefix} [Action] ${message}`);
      },

      uiState: {
        get: async <T = any>(stateId: string): Promise<T | null> => {
          if (!self.uiStateManager) return null;
          return await self.uiStateManager.getState<T>(stateId);
        },
        set: async <T = any>(stateId: string, data: T): Promise<void> => {
          if (self.uiStateManager) {
            await self.uiStateManager.setState<T>(stateId, data);
          }
        }
      }
    };
  }

  private broadcastActionNotification(sessionId: string, notification: any) {
    for (const session of this.sessions.values()) {
      if (session.id === sessionId) return; // handled by session broadcast
    }
  }

  // ─── Codebase management ───────────────────────────

  private getCodebases(): { id: string; name: string; path: string; type: string }[] {
    const pathsEnv = process.env.CODEBASE_PATHS || '';
    if (!pathsEnv) return [];

    return pathsEnv.split(',').filter(Boolean).map((p, i) => {
      const parts = p.trim().split('/').filter(Boolean);
      const name = parts[parts.length - 1] || `codebase-${i}`;
      return { id: `cb_${i}`, name, path: p.trim(), type: 'codebase' };
    });
  }

  // ─── Public methods for external use ───────────────

  public getActionsManager(): ActionsManager | undefined {
    return this.actionsManager;
  }

  setProjectStatus(status: string) {
    this.projectStatus = status;
  }

  public broadcast(message: any) {
    const messageStr = JSON.stringify(message);
    for (const client of this.clients.values()) {
      try {
        client.send(messageStr);
      } catch {
        // client disconnected
      }
    }
  }

  public broadcastListenerLog(log: any) {
    for (const client of this.clients.values()) {
      try {
        client.send(JSON.stringify({
          type: 'listener_log',
          log
        }));
      } catch {
        // client may have disconnected
      }
    }
  }
}
