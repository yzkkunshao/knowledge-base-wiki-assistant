# 知识库问答助手 — 对齐设计规格

> 日期：2026-05-27
> 状态：待审核
> 参考：`/知识库构建/2026-05-24-knowledge-base-qa-assistant-design.md`

---

## 一、变更范围

将当前实现（email-agent 演化版）对齐到设计规格文档，补充以下能力：

1. Project 单项目挂载（`PROJECT_MOUNT_PATH`）+ Subagent 路径隔离
2. 状态机驱动的 prompt 切换（`appendSystemPrompt`）
3. Feedback 系统（文件存储 + SQLite 元数据）
4. Session 分享（share_token 只读查看）
5. EventBus 事件驱动（复用 ListenersManager）

**不变的部分：**
- 保留 `@anthropic-ai/claude-agent-sdk` Harness 模式，不引入 `@anthropic-ai/sdk`
- 保留 WebSocket 通信架构
- 保留 `CODEBASE_PATHS` 供 codebase-explorer 使用
- 保留 better-sqlite3 + DatabaseManager 单例模式

---

## 二、环境变量与 Project 配置

### 2.1 `.env` 变更

```env
# 现有
ANTHROPIC_API_KEY=onecli_placeholder
CODEBASE_PATHS=/path/to/email-agent
PORT=3000

# 新增
PROJECT_NAME=温升预警
PROJECT_MOUNT_PATH=/path/to/项目文档
PROJECT_STATUS=developing
```

### 2.2 启动时数据文件生成

```
agent/data/
├── CODEBASE_PATHS.MD    ← 现有，供 codebase-explorer 使用
└── PROJECT_MOUNT.MD     ← 新增，供 doc-analyzer 使用
```

`server.ts` 启动时：
- 读取 `PROJECT_MOUNT_PATH`，生成 `agent/data/PROJECT_MOUNT.MD`
- 保留现有 `CODEBASE_PATHS` → `CODEBASE_PATHS.MD` 逻辑

### 2.3 Subagent 路径隔离

通过各 subagent 的 CLAUDE.MD 指令约束：

- **doc-analyzer**：只允许读取 PROJECT_MOUNT.MD 中的路径，禁止访问 CODEBASE_PATHS
- **codebase-explorer**：只允许读取 CODEBASE_PATHS.MD 中的路径，禁止访问 PROJECT_MOUNT_PATH

主 Agent 的 `agent/CLAUDE.MD` 负责路由：文档类 → doc-analyzer，代码类 → codebase-explorer。

### 2.4 DatabaseManager 扩展

新增 `projects` 表：

```sql
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mount_path TEXT NOT NULL,
  status TEXT DEFAULT 'developing',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
```

启动时自动插入一条记录（单项目模式，id 固定为 `default`）。

---

## 三、状态机驱动的 Prompt 切换

### 3.1 Prompt 文件

```
prompts/
├── developing.md   — 面向开发者：技术细节、架构设计、代码逻辑
├── testing.md      — 面向测试：功能描述、测试要点、边界条件
└── released.md     — 面向用户：使用说明、操作流程、常见问题
```

### 3.2 注入机制

在 `ccsdk/ai-client.ts` 的 `queryStream()` 中，通过 `appendSystemPrompt` 参数动态注入：

```
server.ts 启动 → 读取 PROJECT_STATUS → 缓存 prompt 内容
                                ↓
用户提问 → WebSocketHandler → Session → AIClient.queryStream()
                                ↓
                    appendSystemPrompt = getPromptForStatus(status)
                                ↓
                    Claude Agent SDK query({ appendSystemPrompt })
```

### 3.3 状态切换

`POST /api/project/:id/status` 被调用时：

1. 更新数据库 projects 表的 status
2. 通过 ListenersManager 触发 `ProjectStatusChanged` 事件
3. 重新加载对应状态的 prompt
4. 通过 WebSocket 广播状态变更给前端

---

## 四、Feedback 系统

### 4.1 数据库

```sql
CREATE TABLE IF NOT EXISTS feedbacks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  file_path TEXT NOT NULL,
  status TEXT DEFAULT 'open',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
```

### 4.2 REST API

| 路由 | 方法 | 说明 |
|------|------|------|
| `/api/feedbacks` | GET | 列出当前项目所有反馈 |
| `/api/feedbacks` | POST | 创建反馈（写文件 + SQLite） |
| `/api/feedbacks/:id` | GET | 获取单条反馈内容 |
| `/api/feedbacks/:id/status` | PATCH | 更新状态（open → addressed → closed） |
| `/api/feedbacks/:id` | PUT | 更新反馈内容（覆写文件） |

### 4.3 文件存储

所有反馈文件存储在 `PROJECT_MOUNT_PATH/feedbacks/` 目录内：

```
PROJECT_MOUNT_PATH/
├── (知识库文档...)
└── feedbacks/
    ├── <uuid-1>.md
    ├── <uuid-2>.md
    └── ...
```

通过 `validatePath()` 做 path traversal 防护，限制在 `PROJECT_MOUNT_PATH/feedbacks/` 内。

### 4.4 WebSocket 事件

通过 ListenersManager 触发事件，广播给前端：

- `FeedbackCreated`：新反馈创建
- `FeedbackStatusChanged`：反馈状态变更

### 4.5 前端

新增反馈列表组件 + 提交表单，嵌入三栏布局右侧面板或独立 Tab。

---

## 五、Session 分享

### 5.1 数据库

在现有 session 存储上新增 `share_token` 字段。

### 5.2 REST API

| 路由 | 方法 | 说明 |
|------|------|------|
| `/api/sessions/:id/share` | POST | 生成 share_token，返回分享链接 |
| `/api/sessions/:id` | GET | 获取对话记录 |
| `/api/shared/:token` | GET | 通过 token 只读查看对话 |

### 5.3 分享流程

```
用户点击「分享」
    ↓
POST /api/sessions/:id/share
    ↓
生成 UUID 作为 share_token → 存入 SQLite
    ↓
返回 { shareUrl: '/shared/<token>' }
    ↓
其他用户访问 → 只读渲染，隐藏输入框
```

### 5.4 规则

- 分享为只读模式，查看者不能继续对话
- 同一 session 可重复分享（token 不变）
- 前端通过 URL 路由区分正常模式和分享查看模式

---

## 六、EventBus 集成

复用 ListenersManager，在其基础上注册新事件类型：

| 事件 | 触发点 | 处理逻辑 |
|------|--------|---------|
| `ProjectStatusChanged` | `POST /api/project/:id/status` | 切换 prompt + WebSocket 广播 |
| `FeedbackCreated` | `POST /api/feedbacks` | WebSocket 广播 |
| `FeedbackStatusChanged` | `PATCH /api/feedbacks/:id/status` | WebSocket 广播 |
| `SessionShared` | `POST /api/sessions/:id/share` | WebSocket 广播 |

所有事件通过 `wsHandler.broadcast()` 推送前端，前端根据事件类型更新 UI。

---

## 七、文件变更清单

| 文件 | 变更类型 | 说明 |
|------|---------|------|
| `.env` | 修改 | 新增 PROJECT_NAME/MOUNT_PATH/STATUS |
| `server/server.ts` | 修改 | 新增 Project/Feedback/Session API 路由，启动时生成 PROJECT_MOUNT.MD |
| `database/database-manager.ts` | 修改 | 新增 projects/feedbacks 表，扩展 session 的 share_token |
| `ccsdk/ai-client.ts` | 修改 | queryStream 支持 appendSystemPrompt 注入 |
| `ccsdk/websocket-handler.ts` | 修改 | 新增事件广播消息类型 |
| `agent/CLAUDE.MD` | 修改 | 新增路由规则和路径隔离指令 |
| `agent/.claude/agents/doc-analyzer` | 修改 | 添加 PROJECT_MOUNT 路径约束 |
| `agent/.claude/agents/codebase-explorer` | 修改 | 添加 CODEBASE_PATHS 路径约束 |
| `prompts/developing.md` | 新增 | 开发中状态 prompt |
| `prompts/testing.md` | 新增 | 测试中状态 prompt |
| `prompts/released.md` | 新增 | 已发布状态 prompt |
| `client/` 前端组件 | 修改 | Feedback 列表/表单 + Session 分享 UI + 状态指示器 |
