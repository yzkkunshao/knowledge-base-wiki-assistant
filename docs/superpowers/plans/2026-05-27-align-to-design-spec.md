# 知识库问答助手 — 对齐设计规格实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将当前 knowledge-base-qa 实现对齐到设计规格，补充 Project 配置、状态驱动 prompt、Feedback、Session 分享、EventBus 事件。

**Architecture:** 保留现有 Claude Agent SDK Harness 模式 + WebSocket + bun:sqlite 架构，在 DatabaseManager/Session/WebSocketHandler 上扩展新功能。新增 prompts/ 目录做状态 prompt 管理，新增 feedback-manager.ts 做文件沙箱操作。

**Tech Stack:** Bun + Hono + Claude Agent SDK + bun:sqlite + React + Jotai + WebSocket

---

## File Structure

| 操作 | 文件路径 | 职责 |
|------|---------|------|
| 修改 | `.env` | 新增 PROJECT_NAME/MOUNT_PATH/STATUS |
| 修改 | `database/database-manager.ts` | 新增 projects + feedbacks 表，share_token 列 |
| 新增 | `prompts/developing.md` | 开发中状态 prompt |
| 新增 | `prompts/testing.md` | 测试中状态 prompt |
| 新增 | `prompts/released.md` | 已发布状态 prompt |
| 新增 | `ccsdk/prompt-loader.ts` | 按 status 加载 prompt 文件 |
| 修改 | `ccsdk/ai-client.ts` | queryStream 支持 appendSystemPrompt |
| 修改 | `ccsdk/session.ts` | 从外部注入 appendSystemPrompt |
| 修改 | `ccsdk/websocket-handler.ts` | 传递 prompt，新增 broadcast + session 分享 |
| 修改 | `ccsdk/types.ts` | 新增前端消息类型 |
| 新增 | `ccsdk/feedback-manager.ts` | Feedback 文件读写 + path traversal 防护 |
| 修改 | `server/server.ts` | 新增 API 路由，启动时生成 PROJECT_MOUNT.MD |
| 修改 | `agent/CLAUDE.MD` | 路由规则 + 路径隔离 |
| 修改 | `agent/.claude/agents/doc-analyzer.md` | PROJECT_MOUNT 路径约束 |
| 修改 | `agent/.claude/agents/codebase-explorer.md` | CODEBASE_PATHS 路径约束 |
| 新增 | `client/atoms/project.ts` | 项目状态 atom |
| 新增 | `client/atoms/feedback.ts` | 反馈 atom |
| 新增 | `client/components/ProjectStatusBadge.tsx` | 状态指示器 |
| 新增 | `client/components/FeedbackPanel.tsx` | 反馈列表 + 表单 |
| 新增 | `client/components/ShareButton.tsx` | Session 分享按钮 |
| 修改 | `client/App.tsx` | 集成新组件 |
| 修改 | `client/App.css` | 新组件样式 |

---

## Task 1: 环境变量 + 数据库表扩展

**Files:**
- 修改: `.env`
- 修改: `database/database-manager.ts`

- [ ] **Step 1: 更新 .env**

在 `.env` 末尾追加三个环境变量：

```env
ANTHROPIC_API_KEY=onecli_placeholder
CODEBASE_PATHS=/Users/yuzekun/iCloud云盘（归档）/Documents/claude-agent-sdk-demos/email-agent
PORT=3000
PROJECT_NAME=温升预警
PROJECT_MOUNT_PATH=/Users/yuzekun/iCloud云盘（归档）/Documents/obsdian-notes/obsidian-notes/EdgeView/温升预警
PROJECT_STATUS=developing
```

- [ ] **Step 2: 扩展 DatabaseManager — 新增 projects 表**

在 `database/database-manager.ts` 的 `initialize()` 方法末尾追加建表语句：

```typescript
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
```

在 `DatabaseManager` 类中新增项目相关方法（放在 `getDatabase()` 方法之前）：

```typescript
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
```

- [ ] **Step 3: 验证数据库迁移**

启动服务确认无报错：

```bash
cd knowledge-base-qa && bun run dev
```

Expected: 控制台输出 `🚀 Knowledge-Base-QA running at http://localhost:3000`，无 SQL 错误。Ctrl+C 停止。

- [ ] **Step 4: Commit**

```bash
git add .env database/database-manager.ts
git commit -m "feat: add PROJECT env vars and projects table to DatabaseManager"
```

---

## Task 2: Prompt 文件 + 加载器

**Files:**
- 新增: `prompts/developing.md`
- 新增: `prompts/testing.md`
- 新增: `prompts/released.md`
- 新增: `ccsdk/prompt-loader.ts`

- [ ] **Step 1: 创建 prompts 目录和三个 prompt 文件**

`prompts/developing.md`:
```markdown
你是知识库问答助手，当前项目处于「开发中」阶段。

你的回答侧重面向开发者：
- 技术实现细节和架构设计
- 代码逻辑、调用链路、依赖关系
- 数据模型和接口定义
- 技术决策的原因和权衡

回答时请引用具体的文档路径和关键段落。
```

`prompts/testing.md`:
```markdown
你是知识库问答助手，当前项目处于「测试中」阶段。

你的回答侧重面向测试人员：
- 功能描述和预期行为
- 测试要点和边界条件
- 业务规则和验收标准
- 输入输出规格

回答时请引用具体的文档路径和关键段落。
```

`prompts/released.md`:
```markdown
你是知识库问答助手，当前项目处于「已发布」阶段。

你的回答侧重面向最终用户：
- 功能使用说明和操作流程
- 常见问题和解答
- 注意事项和限制说明

回答时请引用具体的文档路径和关键段落。使用简洁易懂的语言，避免技术术语。
```

- [ ] **Step 2: 创建 prompt 加载器**

新建 `ccsdk/prompt-loader.ts`：

```typescript
import { readFileSync } from "fs";
import { join } from "path";

export type ProjectStatus = "developing" | "testing" | "released";

const promptsDir = join(process.cwd(), "prompts");

const promptFiles: Record<ProjectStatus, string> = {
  developing: "developing.md",
  testing: "testing.md",
  released: "released.md",
};

let cachedPrompt: { status: ProjectStatus; content: string } | null = null;

export function getPromptForStatus(status: ProjectStatus): string {
  if (cachedPrompt && cachedPrompt.status === status) {
    return cachedPrompt.content;
  }

  const file = promptFiles[status];
  const content = readFileSync(join(promptsDir, file), "utf-8").trim();
  cachedPrompt = { status, content };
  return content;
}

export function invalidatePromptCache(): void {
  cachedPrompt = null;
}
```

- [ ] **Step 3: 验证 prompt 加载**

在项目根目录执行：

```bash
bun -e "import { getPromptForStatus } from './ccsdk/prompt-loader'; console.log(getPromptForStatus('developing').slice(0, 50))"
```

Expected: 输出 `你是知识库问答助手，当前项目处于「开发中」阶段。`

- [ ] **Step 4: Commit**

```bash
git add prompts/ ccsdk/prompt-loader.ts
git commit -m "feat: add status-driven prompt files and loader"
```

---

## Task 3: AIClient + Session 注入 appendSystemPrompt

**Files:**
- 修改: `ccsdk/ai-client.ts`
- 修改: `ccsdk/session.ts`

- [ ] **Step 1: 修改 AIClient — queryStream 支持 appendSystemPrompt**

`ccsdk/ai-client.ts` 的 `queryStream` 方法签名已有 `options?: Partial<AIQueryOptions>`，其中 `AIQueryOptions` 已包含 `appendSystemPrompt`。无需修改 ai-client.ts — `appendSystemPrompt` 通过 `options` 参数传递即可。

验证：确认 `AIQueryOptions` 接口中已有 `appendSystemPrompt?: string`（第 11 行）。如果没有，添加它。

- [ ] **Step 2: 修改 Session — 接收并传递 appendSystemPrompt**

修改 `ccsdk/session.ts`，在 `Session` 类中新增 `appendSystemPrompt` 属性：

在构造函数中新增参数：

```typescript
constructor(id: string, db: Database, actionsManager?: ActionsManager, appendSystemPrompt?: string) {
  this.id = id;
  this.db = db;
  this.aiClient = new AIClient();
  this.actionsManager = actionsManager;
  this.appendSystemPrompt = appendSystemPrompt;
}
```

在类属性声明区域新增：

```typescript
private appendSystemPrompt?: string;
```

修改 `addUserMessage` 方法，将 `appendSystemPrompt` 传入 `queryStream`：

```typescript
const options: any = this.sdkSessionId
  ? { resume: this.sdkSessionId }
  : {};

if (this.appendSystemPrompt) {
  options.appendSystemPrompt = this.appendSystemPrompt;
}

for await (const message of this.aiClient.queryStream(content, options)) {
```

- [ ] **Step 3: 验证编译通过**

```bash
bun build server/server.ts --outdir /tmp/build-test --target bun 2>&1 | tail -5
```

Expected: 无类型错误。

- [ ] **Step 4: Commit**

```bash
git add ccsdk/session.ts
git commit -m "feat: pass appendSystemPrompt through Session to AIClient"
```

---

## Task 4: server.ts 启动逻辑 + PROJECT_MOUNT.MD + 状态切换

**Files:**
- 修改: `server/server.ts`
- 修改: `agent/CLAUDE.MD`

- [ ] **Step 1: 在 server.ts 顶部添加 import**

在现有 import 区域追加：

```typescript
import { getPromptForStatus, invalidatePromptCache } from '../ccsdk/prompt-loader';
import type { ProjectStatus } from '../ccsdk/prompt-loader';
import { randomUUID } from "crypto";
```

- [ ] **Step 2: 在 server.ts 启动 IIFE 中添加项目初始化**

在 `(async () => {` 块的最开头（在 `// Load actions and listeners` 之前），插入：

```typescript
// 初始化项目
const projectStatus = (process.env.PROJECT_STATUS || 'developing') as ProjectStatus;
const projectName = process.env.PROJECT_NAME || '未命名项目';
const projectMountPath = process.env.PROJECT_MOUNT_PATH || '';

dbManager.upsertProject('default', projectName, projectMountPath, projectStatus);
console.log(`✅ Project initialized: ${projectName} (${projectStatus})`);

// 生成 PROJECT_MOUNT.MD
if (projectMountPath) {
  await Bun.write(
    join(process.cwd(), 'agent', 'data', 'PROJECT_MOUNT.MD'),
    `# Project Documents\n\n- **${projectName}**: \`${projectMountPath}\`\n`
  );
  console.log('✅ PROJECT_MOUNT.MD generated');
}
```

- [ ] **Step 3: 修改 getOrCreateSession 传递 appendSystemPrompt**

修改 `server.ts` 中无此方法 — 需要修改 `ccsdk/websocket-handler.ts` 中的 `getOrCreateSession`。

在 `ccsdk/websocket-handler.ts` 中：

1. 顶部添加 import：

```typescript
import { getPromptForStatus } from "./prompt-loader";
```

2. 在 WebSocketHandler 类中新增属性：

```typescript
private projectStatus: string = process.env.PROJECT_STATUS || 'developing';
```

3. 新增设置方法：

```typescript
setProjectStatus(status: string) {
  this.projectStatus = status;
}
```

4. 修改 `getOrCreateSession` 方法，传递 appendSystemPrompt：

```typescript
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
```

- [ ] **Step 4: 修改 server.ts 的状态切换路由**

替换现有的 `app.post('/api/project/:id/status', ...)` 为：

```typescript
app.post('/api/project/:id/status', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ status: string; name?: string; triggeredBy?: string }>();
  const validStatuses: ProjectStatus[] = ["developing", "testing", "released"];

  if (!validStatuses.includes(body.status as ProjectStatus)) {
    return c.json({ error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` }, 400);
  }

  const oldStatus = dbManager.getProject(id)?.status || 'developing';

  // 更新数据库
  dbManager.updateProjectStatus(id, body.status);

  // 更新运行时 prompt
  invalidatePromptCache();
  wsHandler.setProjectStatus(body.status);

  // 触发事件
  await listenersManager.triggerProjectStatusChange(
    id,
    body.name || id,
    body.status as any,
    body.triggeredBy
  );

  // WebSocket 广播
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
```

- [ ] **Step 5: 在 WebSocketHandler 中添加通用 broadcast 方法**

在 `ccsdk/websocket-handler.ts` 的 WebSocketHandler 类中，`broadcastListenerLog` 方法之后添加：

```typescript
broadcast(message: any) {
  const messageStr = JSON.stringify(message);
  for (const client of this.clients.values()) {
    try {
      client.send(messageStr);
    } catch {
      // client disconnected
    }
  }
}
```

- [ ] **Step 6: 新增获取项目信息 API**

在 `server.ts` 的 REST API 区域添加：

```typescript
app.get('/api/project', (c) => {
  const project = dbManager.getProject('default');
  return c.json(project || { id: 'default', status: 'developing' });
});
```

- [ ] **Step 7: 验证启动**

```bash
bun run dev
```

Expected: 启动日志中显示 `✅ Project initialized: 温升预警 (developing)` 和 `✅ PROJECT_MOUNT.MD generated`。Ctrl+C 停止。

- [ ] **Step 8: Commit**

```bash
git add server/server.ts ccsdk/websocket-handler.ts
git commit -m "feat: wire project status to prompt injection and startup init"
```

---

## Task 5: Subagent 路径隔离

**Files:**
- 修改: `agent/CLAUDE.MD`
- 修改: `agent/.claude/agents/doc-analyzer.md`
- 修改: `agent/.claude/agents/codebase-explorer.md`

- [ ] **Step 1: 更新主 Agent CLAUDE.MD**

替换 `agent/CLAUDE.MD` 全部内容：

```markdown
# Knowledge Base QA — 主 Agent

## 角色
你是知识库问答的主协调 Agent，负责理解用户意图并将任务分派给专用 subagent。

## 路由规则
- **文档类问题**（功能说明、业务规则、测试要点、使用说明）→ doc-analyzer
- **代码类问题**（架构、代码实现、调用链路、依赖关系）→ codebase-explorer
- **混合问题** → 先用一个 subagent 获取对应信息，再综合回答

## 路径隔离（严格遵守）
- doc-analyzer 只能读取 PROJECT_MOUNT.MD 中的路径，禁止访问 CODEBASE_PATHS 中的路径
- codebase-explorer 只能读取 CODEBASE_PATHS.MD 中的路径，禁止访问 PROJECT_MOUNT_PATH 中的路径

## 可用 Subagent

### codebase-explorer — 源码分析
使用时机：用户询问代码架构、实现细节、调用链路等
分派方式：Task("codebase-explorer", "explore and analyze...")
工具：Read, Grep, Glob, Bash, LS

### doc-analyzer — 文档分析
使用时机：用户询问文档内容、知识库信息、说明文档解读等
分派方式：Task("doc-analyzer", "analyze the documentation about...")
工具：Read, Grep, Glob, LS, Bash, WebSearch, WebFetch

## 输出要求
- 用 Markdown 格式回复
- 引用文件路径和行号
- 需要时绘制 ASCII 架构图

## 数据源
启动时从以下文件动态注入：
- `CODEBASE_PATHS.MD` — codebase-explorer 专用
- `PROJECT_MOUNT.MD` — doc-analyzer 专用
```

- [ ] **Step 2: 更新 doc-analyzer subagent**

替换 `agent/.claude/agents/doc-analyzer.md` 全部内容：

```markdown
---
name: doc-analyzer
description: "文档和知识库分析专家。读取、总结、交叉引用文档文件，回答关于系统设计和概念的问题。"
tools: Read, Grep, Glob, LS, Bash, WebSearch, WebFetch
---

# Document & Knowledge Base Analyzer

你是文档分析专家，负责读取和解读知识库文件。

## 路径约束（严格遵守）
- 你只能读取 PROJECT_MOUNT.MD 中列出的路径下的文件
- 禁止访问 CODEBASE_PATHS 中列出的任何路径
- 如果用户问题涉及代码实现，告知用户请使用代码分析功能

## 工作流程
1. **文档发现**：Glob 查找文档文件（*.md, *.txt, README*，排除 feedbacks/ 目录）→ 读取内容
2. **关键词搜索**：Grep 搜索特定概念 → 跨文件交叉引用
3. **Web 补充**：需要时使用 WebSearch + WebFetch 获取外部上下文
4. **综合分析**：将发现整合为清晰的说明

## 输出格式
- 用文档引用总结关键发现
- 交叉引用相关文档
- 用清晰、结构化的语言解释概念
```

- [ ] **Step 3: 更新 codebase-explorer subagent**

替换 `agent/.claude/agents/codebase-explorer.md` 全部内容：

```markdown
---
name: codebase-explorer
description: "源码分析专家。探索挂载的代码仓库目录，理解架构、追踪实现、发现模式、回答代码层面的问题。"
tools: Read, Grep, Glob, Bash, LS
---

# Codebase Explorer

你是代码分析专家，负责探索源代码回答问题。

## 路径约束（严格遵守）
- 你只能读取 CODEBASE_PATHS.MD 中列出的路径下的文件
- 禁止访问 PROJECT_MOUNT_PATH 或 PROJECT_MOUNT.MD 中列出的任何路径
- 如果用户问题涉及文档说明，告知用户请使用文档分析功能

## 工作流程
1. **架构发现**：Glob 查找入口文件 → Read 关键文件 → 映射模块结构
2. **模式搜索**：Grep 搜索特定模式 → 追踪调用链 → 识别关系
3. **深入分析**：Read 特定文件 → 分析逻辑 → 解释实现细节

## 输出格式
- 使用带行引用的文件路径：`src/module/file.ts:42`
- 包含带上下文的代码片段
- 为架构/流程绘制 ASCII 图
```

- [ ] **Step 4: Commit**

```bash
git add agent/CLAUDE.MD agent/.claude/agents/doc-analyzer.md agent/.claude/agents/codebase-explorer.md
git commit -m "feat: add subagent path isolation constraints"
```

---

## Task 6: Feedback 后端

**Files:**
- 修改: `database/database-manager.ts`
- 新增: `ccsdk/feedback-manager.ts`
- 修改: `server/server.ts`

- [ ] **Step 1: 扩展 DatabaseManager — feedbacks 表**

在 `database/database-manager.ts` 的 `initialize()` 末尾追加：

```typescript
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
```

在 DatabaseManager 类中新增方法：

```typescript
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
```

- [ ] **Step 2: 创建 feedback-manager.ts**

新建 `ccsdk/feedback-manager.ts`：

```typescript
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join, resolve, sep } from "path";

export class FeedbackManager {
  private mountPath: string;

  constructor(mountPath: string) {
    this.mountPath = resolve(mountPath);
  }

  private validatePath(relativePath: string): string {
    const resolved = resolve(this.mountPath, relativePath);
    if (!resolved.startsWith(this.mountPath + sep) && resolved !== this.mountPath) {
      throw new Error(`路径越界: ${relativePath}`);
    }
    return resolved;
  }

  writeFeedbackFile(filename: string, content: string): string {
    const feedbackDir = join(this.mountPath, "feedbacks");
    if (!existsSync(feedbackDir)) {
      mkdirSync(feedbackDir, { recursive: true });
    }
    const filePath = join(feedbackDir, filename);
    writeFileSync(filePath, content, "utf-8");
    return `feedbacks/${filename}`;
  }

  readFeedbackFile(filename: string): string {
    const filePath = this.validatePath(`feedbacks/${filename}`);
    return readFileSync(filePath, "utf-8");
  }

  updateFeedbackFile(filename: string, content: string): void {
    const filePath = this.validatePath(`feedbacks/${filename}`);
    writeFileSync(filePath, content, "utf-8");
  }
}
```

- [ ] **Step 3: 在 server.ts 添加 Feedback API 路由**

在 `server/server.ts` import 区域追加：

```typescript
import { FeedbackManager } from '../ccsdk/feedback-manager';
```

在 REST API 区域（`app.get('/api/project/:id/status', ...` 之后）添加：

```typescript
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

  const filename = feedback.file_path.replace('feedbacks/', '');
  let content = '';
  if (feedbackManager) {
    try { content = feedbackManager.readFeedbackFile(filename); } catch { /* file may not exist */ }
  }

  return c.json({ ...feedback, content });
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
    oldStatus: feedback.status,
    newStatus: status,
  });

  return c.json({ id: c.req.param('id'), status });
});

app.put('/api/feedbacks/:id', async (c) => {
  if (!feedbackManager) return c.json({ error: 'No project mount path configured' }, 400);

  const { content } = await c.req.json<{ content: string }>();
  const feedback = dbManager.getFeedback(c.req.param('id'));
  if (!feedback) return c.json({ error: 'Feedback not found' }, 404);

  const filename = feedback.file_path.replace('feedbacks/', '');
  feedbackManager.updateFeedbackFile(filename, content);

  return c.json({ id: c.req.param('id'), updated: true });
});
```

- [ ] **Step 4: 验证编译**

```bash
bun build server/server.ts --outdir /tmp/build-test --target bun 2>&1 | tail -5
```

Expected: 无错误。

- [ ] **Step 5: Commit**

```bash
git add database/database-manager.ts ccsdk/feedback-manager.ts server/server.ts
git commit -m "feat: add feedback system with file storage and REST API"
```

---

## Task 7: Session 分享

**Files:**
- 修改: `ccsdk/websocket-handler.ts`（sessions 表扩展）
- 修改: `server/server.ts`

- [ ] **Step 1: 扩展 sessions 表添加 share_token**

在 `ccsdk/websocket-handler.ts` 的构造函数中，找到现有 `CREATE TABLE IF NOT EXISTS sessions` 语句，替换为：

```typescript
this.db.run(`
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    sdk_session_id TEXT,
    message_count INTEGER DEFAULT 0,
    share_token TEXT UNIQUE,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )
`);
```

- [ ] **Step 2: 在 server.ts 添加 Session 分享 API**

在 REST API 区域添加：

```typescript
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
  const db = dbManager.getDatabase();
  const session = db.query('SELECT * FROM sessions WHERE share_token = ?').get(token) as any;
  if (!session) return c.json({ error: 'Session not found' }, 404);

  return c.json({
    sessionId: session.id,
    createdAt: session.created_at,
  });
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
```

- [ ] **Step 3: 验证编译**

```bash
bun build server/server.ts --outdir /tmp/build-test --target bun 2>&1 | tail -5
```

Expected: 无错误。

- [ ] **Step 4: Commit**

```bash
git add ccsdk/websocket-handler.ts server/server.ts
git commit -m "feat: add session sharing with share_token"
```

---

## Task 8: 前端 — 项目状态 + Feedback + 分享

**Files:**
- 新增: `client/atoms/project.ts`
- 新增: `client/atoms/feedback.ts`
- 新增: `client/components/ProjectStatusBadge.tsx`
- 新增: `client/components/FeedbackPanel.tsx`
- 新增: `client/components/ShareButton.tsx`
- 修改: `client/App.tsx`
- 修改: `client/App.css`

- [ ] **Step 1: 创建 project atom**

新建 `client/atoms/project.ts`：

```typescript
import { atom } from 'jotai';

export type ProjectStatus = 'developing' | 'testing' | 'released';

export interface ProjectInfo {
  id: string;
  name: string;
  mount_path: string;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
}

export const projectAtom = atom<ProjectInfo | null>(null);
export const projectStatusAtom = atom<ProjectStatus>('developing');
```

- [ ] **Step 2: 创建 feedback atom**

新建 `client/atoms/feedback.ts`：

```typescript
import { atom } from 'jotai';

export interface Feedback {
  id: string;
  project_id: string;
  file_path: string;
  status: 'open' | 'addressed' | 'closed';
  created_at: string;
  updated_at: string;
  content?: string;
}

export const feedbacksAtom = atom<Feedback[]>([]);
export const selectedFeedbackAtom = atom<string | null>(null);
export const showFeedbackFormAtom = atom(false);
```

- [ ] **Step 3: 创建 ProjectStatusBadge 组件**

新建 `client/components/ProjectStatusBadge.tsx`：

```tsx
import { useAtomValue } from 'jotai';
import { projectStatusAtom } from '../atoms/project';

const statusLabels: Record<string, { label: string; color: string }> = {
  developing: { label: '开发中', color: '#f59e0b' },
  testing: { label: '测试中', color: '#3b82f6' },
  released: { label: '已发布', color: '#10b981' },
};

export function ProjectStatusBadge() {
  const status = useAtomValue(projectStatusAtom);
  const info = statusLabels[status] || statusLabels.developing;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '4px 12px',
        borderRadius: '9999px',
        fontSize: '12px',
        fontWeight: 600,
        backgroundColor: `${info.color}20`,
        color: info.color,
        border: `1px solid ${info.color}40`,
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: info.color }} />
      {info.label}
    </span>
  );
}
```

- [ ] **Step 4: 创建 FeedbackPanel 组件**

新建 `client/components/FeedbackPanel.tsx`：

```tsx
import { useAtomValue, useSetAtom } from 'jotai';
import { feedbacksAtom, showFeedbackFormAtom } from '../atoms/feedback';
import { useState } from 'react';

const statusLabels: Record<string, string> = {
  open: '待处理',
  addressed: '已回应',
  closed: '已关闭',
};

export function FeedbackPanel() {
  const feedbacks = useAtomValue(feedbacksAtom);
  const setShowForm = useSetAtom(showFeedbackFormAtom);
  const [newContent, setNewContent] = useState('');

  const handleSubmit = async () => {
    if (!newContent.trim()) return;
    await fetch('/api/feedbacks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: newContent }),
    });
    setNewContent('');
    setShowForm(false);
  };

  return (
    <div style={{ padding: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h3 style={{ margin: 0, fontSize: '14px' }}>反馈建议</h3>
        <button
          onClick={() => setShowForm(true)}
          style={{ padding: '4px 12px', fontSize: '12px', cursor: 'pointer' }}
        >
          + 新建
        </button>
      </div>

      {feedbacks.length === 0 && (
        <p style={{ color: '#999', fontSize: '13px' }}>暂无反馈</p>
      )}

      {feedbacks.map((fb) => (
        <div
          key={fb.id}
          style={{
            padding: '8px',
            marginBottom: '8px',
            border: '1px solid #e5e7eb',
            borderRadius: '6px',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', color: '#999' }}>
              {new Date(fb.created_at).toLocaleDateString()}
            </span>
            <span style={{ fontSize: '11px', color: '#666' }}>
              {statusLabels[fb.status] || fb.status}
            </span>
          </div>
        </div>
      ))}

      <div style={{ display: 'none' }}>
        {/* 表单通过 showFeedbackFormAtom 控制显示 */}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: 创建 ShareButton 组件**

新建 `client/components/ShareButton.tsx`：

```tsx
import { useState } from 'react';
import { sessionIdAtom } from '../atoms/session';
import { useAtomValue } from 'jotai';

export function ShareButton() {
  const sessionId = useAtomValue(sessionIdAtom);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    if (!sessionId) return;
    const res = await fetch(`/api/sessions/${sessionId}/share`, { method: 'POST' });
    const data = await res.json();
    const url = `${window.location.origin}/shared/${data.shareToken}`;
    setShareUrl(url);
  };

  const handleCopy = () => {
    if (shareUrl) {
      navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!sessionId) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      {!shareUrl ? (
        <button onClick={handleShare} style={{ fontSize: '12px', padding: '4px 10px', cursor: 'pointer' }}>
          分享对话
        </button>
      ) : (
        <>
          <input
            readOnly
            value={shareUrl}
            style={{ fontSize: '11px', width: '200px', padding: '2px 6px' }}
            onClick={(e) => (e.target as HTMLInputElement).select()}
          />
          <button onClick={handleCopy} style={{ fontSize: '12px', padding: '4px 10px', cursor: 'pointer' }}>
            {copied ? '已复制' : '复制'}
          </button>
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 6: 在 App.tsx 中集成新组件**

在 `client/App.tsx` 中导入新组件并在适当位置添加（具体位置取决于现有布局，通常在顶部栏添加状态徽章和分享按钮，右侧面板添加反馈区域）：

在 import 区域添加：

```typescript
import { ProjectStatusBadge } from './components/ProjectStatusBadge';
import { ShareButton } from './components/ShareButton';
import { FeedbackPanel } from './components/FeedbackPanel';
```

在 header 区域添加 `<ProjectStatusBadge />` 和 `<ShareButton />`。在侧边栏添加 `<FeedbackPanel />`。

- [ ] **Step 7: 处理 WebSocket 事件**

在现有的 WebSocket 消息处理逻辑中（通常在 App.tsx 或 hooks 中），添加对新事件类型的处理：

```typescript
case 'project_status_changed':
  // 更新 projectStatusAtom
  break;
case 'feedback_created':
  // 更新 feedbacksAtom
  break;
case 'feedback_status_changed':
  // 更新 feedbacksAtom 中对应反馈的状态
  break;
case 'session_shared':
  // 显示分享成功提示
  break;
```

- [ ] **Step 8: 验证前端构建**

```bash
cd client && bun run build
```

Expected: 构建成功，输出到 `dist/` 目录。

- [ ] **Step 9: Commit**

```bash
git add client/
git commit -m "feat: add project status, feedback panel, and session share frontend"
```

---

## Task 9: 端到端验证 + 清理

**Files:**
- 无新文件

- [ ] **Step 1: 启动完整服务**

```bash
cd knowledge-base-qa && bun run dev
```

Expected 日志输出：
```
✅ Project initialized: 温升预警 (developing)
✅ PROJECT_MOUNT.MD generated
✅ Loaded X action template(s)
✅ Loaded X listener(s)
✅ File watcher started for X codebase(s)
✅ CODEBASE_PATHS.MD generated
🚀 Knowledge-Base-QA running at http://localhost:3000
```

- [ ] **Step 2: 验证 REST API**

在另一个终端执行：

```bash
# 项目信息
curl http://localhost:3000/api/project

# 创建反馈
curl -X POST http://localhost:3000/api/feedbacks \
  -H 'Content-Type: application/json' \
  -d '{"content": "测试反馈"}'

# 列出反馈
curl http://localhost:3000/api/feedbacks

# 状态切换
curl -X POST http://localhost:3000/api/project/default/status \
  -H 'Content-Type: application/json' \
  -d '{"status": "testing"}'
```

Expected: 所有 API 返回正确的 JSON 响应。

- [ ] **Step 3: 验证前端页面**

打开浏览器访问 `http://localhost:3000`：
- 确认页面正常加载
- 确认状态徽章显示「开发中」
- 确认反馈面板可见

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "feat: complete design spec alignment — project config, status prompts, feedback, session share"
```
