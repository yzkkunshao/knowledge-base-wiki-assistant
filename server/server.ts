import "dotenv/config";
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createBunWebSocket } from 'hono/bun';
import { serveStatic } from 'hono/bun';
import { readdir, stat, readFile } from 'fs/promises';
import { join, relative } from 'path';
import type { WSClient } from '../ccsdk/types';
import { WebSocketHandler } from '../ccsdk/websocket-handler';
import { ActionsManager } from '../ccsdk/actions-manager';
import { ListenersManager } from '../ccsdk/listeners-manager';
import { UIStateManager } from '../ccsdk/ui-state-manager';
import { ComponentManager } from '../ccsdk/component-manager';
import { DatabaseManager } from '../database/database-manager';
import { DATABASE_PATH } from '../database/config';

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

  async function readDirRecursive(dirPath: string): Promise<any[]> {
    const entries = await readdir(dirPath, { withFileTypes: true });
    const result: any[] = [];

    for (const entry of entries) {
      // Skip hidden directories and feedbacks/
      if (entry.name.startsWith('.') || entry.name === 'feedbacks') continue;

      const fullPath = join(dirPath, entry.name);
      const relativePath = relative(codebase.path, fullPath);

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
  onOpen(event: any, ws: WSClient) {
    wsHandler.onOpen(ws);
  },
  onMessage(event: any, ws: WSClient) {
    wsHandler.onMessage(ws, event.data as string);
  },
  onClose(event: any, ws: WSClient) {
    wsHandler.onClose(ws);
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
  const validStatuses = ["developing", "testing", "released"];

  if (!validStatuses.includes(body.status)) {
    return c.json({ error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` }, 400);
  }

  await listenersManager.triggerProjectStatusChange(
    id,
    body.name || id,
    body.status as any,
    body.triggeredBy
  );

  return c.json({
    projectId: id,
    currentStatus: listenersManager.getProjectStatus(id)
  });
});

app.get('/api/project/:id/status', (c) => {
  const id = c.req.param('id');
  return c.json({ projectId: id, status: listenersManager.getProjectStatus(id) });
});

// Health check
app.get('/api/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Static files (frontend — production mode)
app.get('/*', serveStatic({ root: './client/dist' }));

// ─── Startup ─────────────────────────────────────────
(async () => {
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
const port = parseInt(process.env.PORT || '3000');
Bun.serve({ fetch: app.fetch, websocket, port });

console.log(`🚀 Knowledge-Base-QA running at http://localhost:${port}`);
console.log(`   WebSocket: ws://localhost:${port}/ws`);
