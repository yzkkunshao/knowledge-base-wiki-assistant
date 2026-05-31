import "dotenv/config";
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { config } from "./config";
import { createBunWebSocket } from 'hono/bun';
import { serveStatic } from 'hono/bun';
import { readdir, stat, readFile, mkdir, writeFile } from 'fs/promises';
import { readdirSync, readFileSync } from 'fs';
import { join, relative, resolve, sep } from 'path';
import type { WSClient } from '../ccsdk/types';
import { WebSocketHandler } from '../ccsdk/websocket-handler';
import { ActionsManager } from '../ccsdk/actions-manager';
import { ListenersManager } from '../ccsdk/listeners-manager';
import { UIStateManager } from '../ccsdk/ui-state-manager';
import { ComponentManager } from '../ccsdk/component-manager';
import { DatabaseManager } from '../database/database-manager';
import { DATABASE_PATH } from '../database/config';
import { invalidatePromptCache } from '../ccsdk/prompt-loader';
import type { ProjectStatus } from '../ccsdk/prompt-loader';
import { FeedbackManager } from '../ccsdk/feedback-manager';
import { randomUUID } from "crypto";

// ─── Initialize Managers ────────────────────────────
const dbManager = DatabaseManager.getInstance();
const actionsManager = new ActionsManager();
const uiStateManager = new UIStateManager(dbManager);
const componentManager = new ComponentManager(dbManager);

const wsHandler = new WebSocketHandler(
  DATABASE_PATH,
  actionsManager,
  uiStateManager,
  componentManager
);

const listenersManager = new ListenersManager(
  (notification) => {
    console.log('[Server] Listener notification:', notification);
  },
  (log) => {
    wsHandler.broadcastListenerLog(log);
  },
  uiStateManager
);

// ─── Codebase Helper ────────────────────────────────

function getCodebases(): { id: string; name: string; path: string; type: string }[] {
  const pathsEnv = process.env.CODEBASE_PATHS || '';
  if (!pathsEnv) return [];
  return pathsEnv.split(',').filter(Boolean).map((p, i) => {
    const parts = p.trim().split('/').filter(Boolean);
    const name = parts[parts.length - 1] || `codebase-${i}`;
    return { id: `cb_${i}`, name, path: p.trim(), type: 'codebase' };
  });
}

async function getFileTree(codebaseId: string): Promise<any[]> {
  const codebases = getCodebases();
  const codebase = codebases.find(c => c.id === codebaseId);
  if (!codebase) return [];
  const codebasePath = codebase.path;

  async function readDirRecursive(dirPath: string): Promise<any[]> {
    const entries = await readdir(dirPath, { withFileTypes: true });
    const result: any[] = [];

    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'feedbacks') continue;

      const fullPath = join(dirPath, entry.name);
      const relativePath = relative(codebasePath, fullPath);

      if (entry.isDirectory()) {
        const children = await readDirRecursive(fullPath);
        result.push({
          name: entry.name,
          path: relativePath,
          type: 'directory',
          children: children.length > 0 ? children : undefined
        });
      } else if (entry.isFile()) {
        result.push({
          name: entry.name,
          path: relativePath,
          type: 'file'
        });
      }
    }

    return result.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  try {
    return await readDirRecursive(codebase.path);
  } catch (error) {
    console.error(`[Server] Failed to read file tree for ${codebaseId}:`, error);
    return [];
  }
}

async function getFileContent(codebaseId: string, filePath: string): Promise<string> {
  const codebases = getCodebases();
  const codebase = codebases.find(c => c.id === codebaseId);
  if (!codebase) return '';

  const fullPath = join(codebase.path, filePath);
  try {
    const content = await readFile(fullPath, 'utf-8');
    return content;
  } catch (error) {
    console.error(`[Server] Failed to read file ${filePath}:`, error);
    return '';
  }
}

// ─── Hono App ────────────────────────────────────────
const app = new Hono();
app.use('*', cors());

const { upgradeWebSocket, websocket } = createBunWebSocket();

// WebSocket upgrade
app.get('/ws', upgradeWebSocket((c) => ({
  onOpen(_evt: Event, ws: any) {
    const client = ws as WSClient;
    wsHandler.onOpen(client);
  },
  onMessage(_event: any, ws: any) {
    wsHandler.onMessage(ws as WSClient, (_event as any).data as string);
  },
  onClose(_event: any, ws: any) {
    wsHandler.onClose(ws as WSClient);
  },
})));

// REST API routes
app.get('/api/codebases', (c) => c.json(getCodebases()));

app.get('/api/codebase/:id/tree', async (c) => {
  const id = c.req.param('id');
  const tree = await getFileTree(id);
  return c.json({ id, tree });
});

app.get('/api/codebase/:id/file', async (c) => {
  const id = c.req.param('id');
  const filePath = c.req.query('path') || '';
  const content = await getFileContent(id, filePath);
  return c.json({ id, filePath, content });
});

app.get('/api/listeners', (c) => {
  const listeners = listenersManager.getAllListeners();
  const stats = listenersManager.getStats();
  return c.json({ listeners, stats });
});

app.get('/api/listener/:id/logs', async (c) => {
  const id = c.req.param('id');
  const limit = parseInt(c.req.query('limit') || '50');
  const logWriter = listenersManager.getLogWriter();
  const logs = await logWriter.readLogs(id, limit);
  return c.json({ logs });
});

// 项目状态机 — 触发状态切换事件
app.post('/api/project/:id/status', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ status: string; name?: string; triggeredBy?: string }>();
  const validStatuses: ProjectStatus[] = ["developing", "testing", "released"];

  if (!validStatuses.includes(body.status as ProjectStatus)) {
    return c.json({ error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` }, 400);
  }

  const oldStatus = dbManager.getProject(id)?.status || 'developing';

  dbManager.updateProjectStatus(id, body.status);
  invalidatePromptCache();
  wsHandler.setProjectStatus(body.status);

  await listenersManager.triggerProjectStatusChange(
    id,
    body.name || id,
    body.status as any,
    body.triggeredBy
  );

  wsHandler.broadcast({
    type: 'project_status_changed',
    projectId: id,
    oldStatus,
    newStatus: body.status,
  });

  return c.json({
    projectId: id,
    oldStatus,
    newStatus: body.status,
  });
});

app.get('/api/project/:id/status', (c) => {
  const id = c.req.param('id');
  return c.json({ projectId: id, status: listenersManager.getProjectStatus(id) });
});

app.get('/api/project', (c) => {
  const project = dbManager.getProject('default');
  return c.json(project || { id: 'default', status: 'developing' });
});

// ─── File Browsing API (基于 PROJECT_MOUNT_PATH) ─────
const resolvedMount = resolve(config.mountPath);
const EXCLUDED_DIRS = new Set(['feedbacks', '.env', 'node_modules', '.git']);

function validateFilePath(relativePath: string): string {
  const fullPath = resolve(resolvedMount, relativePath);
  if (!fullPath.startsWith(resolvedMount + sep) && fullPath !== resolvedMount) {
    throw new Error(`路径越界: ${relativePath}`);
  }
  return fullPath;
}

function listFilesFlat(): string[] {
  const results: string[] = [];
  function walk(dir: string, prefix: string) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (EXCLUDED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      const fullPath = join(dir, entry.name);
      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(fullPath, relPath);
      else if (entry.isFile()) results.push(relPath);
    }
  }
  walk(resolvedMount, '');
  return results;
}

app.get('/api/files', (c) => {
  try {
    return c.json(listFilesFlat());
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

app.get('/api/files/:path{.+}', (c) => {
  try {
    const filePath = validateFilePath(c.req.param('path'));
    const content = readFileSync(filePath, 'utf-8');
    return c.text(content);
  } catch (e: any) {
    return c.json({ error: '文件不存在' }, 404);
  }
});

// ─── Feedback API ────────────────────────────────────
const projectMountPath = config.mountPath;
const feedbackManager = projectMountPath ? new FeedbackManager(projectMountPath) : null;

app.get('/api/feedbacks', (c) => {
  const feedbacks = dbManager.getFeedbacks('default');
  return c.json(feedbacks);
});

app.post('/api/feedbacks', async (c) => {
  if (!feedbackManager) return c.json({ error: 'No project mount path configured' }, 400);

  const { content } = await c.req.json<{ content: string }>();
  const id = randomUUID();
  const filename = `${id}.md`;
  const filePath = feedbackManager.writeFeedbackFile(filename, content);

  dbManager.insertFeedback(id, 'default', filePath);

  wsHandler.broadcast({
    type: 'feedback_created',
    feedback: { id, project_id: 'default', file_path: filePath, status: 'open' },
  });

  return c.json({ id, file_path: filePath, status: 'open' }, 201);
});

app.get('/api/feedbacks/:id', (c) => {
  const feedback = dbManager.getFeedback(c.req.param('id'));
  if (!feedback) return c.json({ error: 'Feedback not found' }, 404);

  const filename = (feedback as any).file_path.replace('feedbacks/', '');
  let content = '';
  if (feedbackManager) {
    try { content = feedbackManager.readFeedbackFile(filename); } catch { /* file may not exist */ }
  }

  return c.json({ ...(feedback as any), content });
});

app.patch('/api/feedbacks/:id/status', async (c) => {
  const { status } = await c.req.json<{ status: string }>();
  const validStatuses = ['open', 'addressed', 'closed'];
  if (!validStatuses.includes(status)) {
    return c.json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` }, 400);
  }

  const feedback = dbManager.getFeedback(c.req.param('id'));
  if (!feedback) return c.json({ error: 'Feedback not found' }, 404);

  dbManager.updateFeedbackStatus(c.req.param('id'), status);

  wsHandler.broadcast({
    type: 'feedback_status_changed',
    feedbackId: c.req.param('id'),
    oldStatus: (feedback as any).status,
    newStatus: status,
  });

  return c.json({ id: c.req.param('id'), status });
});

app.put('/api/feedbacks/:id', async (c) => {
  if (!feedbackManager) return c.json({ error: 'No project mount path configured' }, 400);

  const { content } = await c.req.json<{ content: string }>();
  const feedback = dbManager.getFeedback(c.req.param('id'));
  if (!feedback) return c.json({ error: 'Feedback not found' }, 404);

  const filename = (feedback as any).file_path.replace('feedbacks/', '');
  feedbackManager.updateFeedbackFile(filename, content);

  return c.json({ id: c.req.param('id'), updated: true });
});

// ─── Session Share API ───────────────────────────────
app.post('/api/sessions/:id/share', (c) => {
  const sessionId = c.req.param('id');
  const token = randomUUID();

  const db = dbManager.getDatabase();
  db.run('UPDATE sessions SET share_token = ?, updated_at = datetime(\'now\') WHERE id = ?', [token, sessionId]);

  wsHandler.broadcast({
    type: 'session_shared',
    sessionId,
    shareToken: token,
  });

  return c.json({ sessionId, shareToken: token, shareUrl: `/shared/${token}` });
});

app.get('/api/shared/:token', (c) => {
  const token = c.req.param('token');
  const session = dbManager.getSessionByShareToken(token);
  if (!session) return c.json({ error: 'Session not found' }, 404);

  const messages = dbManager.getMessagesBySession(session.id);

  return c.json({
    sessionId: session.id,
    sdkSessionId: session.sdkSessionId,
    forkedFrom: session.forkedFrom,
    createdAt: session.createdAt,
    messages: messages.map(m => ({
      id: m.id,
      role: m.role,
      content: m.content,
      metadata: m.metadata,
      createdAt: m.createdAt,
    })),
  });
});

app.post('/api/shared/:token/fork', (c) => {
  const token = c.req.param('token');
  const originalSession = dbManager.getSessionByShareToken(token);
  if (!originalSession) return c.json({ error: 'Session not found' }, 404);

  const newSessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  dbManager.createForkSession(newSessionId, originalSession.sdkSessionId, originalSession.id);
  dbManager.copyMessages(originalSession.id, newSessionId);
  const messages = dbManager.getMessagesBySession(newSessionId);

  return c.json({
    newSessionId,
    sdkSessionId: originalSession.sdkSessionId,
    forkedFrom: originalSession.id,
    messages: messages.map(m => ({
      id: m.id,
      role: m.role,
      content: m.content,
      metadata: m.metadata,
      createdAt: m.createdAt,
    })),
  }, 201);
});

app.get('/api/sessions/:id', (c) => {
  const sessionId = c.req.param('id');
  const db = dbManager.getDatabase();
  const session = db.query('SELECT * FROM sessions WHERE id = ?').get(sessionId) as any;
  if (!session) return c.json({ error: 'Session not found' }, 404);

  return c.json({
    id: session.id,
    sdkSessionId: session.sdk_session_id,
    messageCount: session.message_count,
    shareToken: session.share_token,
    createdAt: session.created_at,
  });
});

// Health check
app.get('/api/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Static files (frontend — production mode)
app.get('/*', serveStatic({ root: './client/dist' }));

// ─── Startup ─────────────────────────────────────────
(async () => {
  // 初始化项目
  const projectStatus = (config.projectStatus ) as ProjectStatus;
  const projectName = config.projectName ;
  const projectMountPath = config.mountPath;

  dbManager.upsertProject('default', projectName, projectMountPath, projectStatus);
  console.log(`✅ Project initialized: ${projectName} (${projectStatus})`);

  if (projectMountPath) {
    await Bun.write(
      join(process.cwd(), 'agent', 'data', 'PROJECT_MOUNT.MD'),
      `# Project Documents\n\n- **${projectName}**: \`${projectMountPath}\`\n`
    );
    console.log('✅ PROJECT_MOUNT.MD generated');
  }

  // Load actions and listeners
  const templates = await actionsManager.loadAllTemplates();
  console.log(`✅ Loaded ${templates.length} action template(s)`);

  actionsManager.watchTemplates((templates) => {
    console.log(`[Server] Action templates reloaded: ${templates.length} template(s)`);
  }).catch((error) => {
    console.error('[Server] Failed to start action watcher:', error);
  });

  const listenerCount = await listenersManager.loadAllListeners();
  console.log(`✅ Loaded ${listenerCount} listener(s)`);

  listenersManager.watchListeners((listeners) => {
    console.log(`[Server] Listeners reloaded: ${listeners.length} listener(s)`);
  }).catch((error) => {
    console.error('[Server] Failed to start listener watcher:', error);
  });

  // Start file watcher for codebases
  const codebasePaths = getCodebases().map(cb => cb.path);
  if (codebasePaths.length > 0) {
    await listenersManager.startFileWatcher(codebasePaths);
    console.log(`✅ File watcher started for ${codebasePaths.length} codebase(s)`);
  }

  // Load UI state and component templates
  const uiStateTemplates = await uiStateManager.loadAllTemplates();
  console.log(`✅ Loaded ${uiStateTemplates.length} UI state template(s)`);
  uiStateManager.watchTemplates(() => {}).catch(() => {});

  const componentTemplates = await componentManager.loadAllTemplates();
  console.log(`✅ Loaded ${componentTemplates.length} component template(s)`);
  componentManager.watchTemplates(() => {}).catch(() => {});

  // Generate CODEBASE_PATHS.MD for the agent
  const mdContent = getCodebases()
    .map(cb => `- **${cb.name}**: \`${cb.path}\``)
    .join('\n');

  await Bun.write(
    join(process.cwd(), 'agent', 'data', 'CODEBASE_PATHS.MD'),
    `# Available Codebases\n\n${mdContent || 'No codebases configured.\n\nSet CODEBASE_PATHS in .env to mount codebases.'}\n`
  );
  console.log('✅ CODEBASE_PATHS.MD generated');
})();

// ─── Launch ──────────────────────────────────────────
Bun.serve({ fetch: app.fetch, websocket, port: config.port });

console.log(`🚀 Knowledge-Base-QA running at http://localhost:${config.port}`);
console.log(`   WebSocket: ws://localhost:${config.port}/ws`);
