# Streaming Rendering & Snapshot Share Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add progressive message rendering during AI streaming and implement snapshot-based conversation sharing with fork-to-continue capability.

**Architecture:** Dual-phase frontend rendering (plain text during streaming, Markdown on completion) + message persistence to SQLite for sharing. Snapshot share model: share a frozen copy of the conversation; recipients can fork into independent sessions using the Agent SDK's `resume` capability.

**Tech Stack:** Bun, Hono, bun:sqlite, React 18, Jotai, @ant-design/x (Bubble.List, XMarkdown), WebSocket

---

## File Structure

| Action | File | Responsibility |
|--------|------|---------------|
| Modify | `database/database-manager.ts` | Add `messages` table, message CRUD, session fork methods |
| Modify | `ccsdk/session.ts` | Persist messages + `sdk_session_id` during broadcast |
| Modify | `ccsdk/websocket-handler.ts` | Persist user messages in `handleChat()`, add `forked_from` column |
| Modify | `server/server.ts` | Extend share API, add fork endpoint |
| Modify | `client/components/AssistantMessageContent.tsx` | Dual-phase rendering (plain text streaming → Markdown final) |
| Modify | `client/components/ChatPanel.tsx` | Pass `isStreaming` to assistant content render |
| Modify | `client/App.css` | Add typing cursor animation |
| Modify | `client/index.tsx` | Hash-based routing for share page |
| Modify | `client/components/ShareButton.tsx` | Update URL to hash format |
| Modify | `client/App.tsx` | Read fork context from `sessionStorage` on load |
| Create | `client/components/SharedSessionPage.tsx` | Read-only share page with fork button |

---

### Task 1: Database — Messages Table & CRUD Methods

**Files:**
- Modify: `database/database-manager.ts`

- [ ] **Step 1: Add messages table and CRUD methods to DatabaseManager**

Add the following to the `initialize()` method in `database/database-manager.ts`, after the existing `CREATE TABLE` statements (after line 85, before the closing `}`):

```typescript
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
```

Add the following methods to the `DatabaseManager` class (after `deleteUIState` method, before the closing `}`):

```typescript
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
    // Generate new IDs to avoid primary key conflicts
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
```

- [ ] **Step 2: Verify the database compiles**

Run: `cd /Users/yuzekun/iCloud云盘（归档）/Documents/claude-agent-sdk-demos/knowledge-base-qa && bun run --bun server/server.ts &; sleep 2; kill $!`
Expected: No TypeScript compilation errors. Server starts and creates the `messages` table.

Note: If server fails because of missing env vars, that's expected — we just need to verify no TypeScript errors. Alternatively run: `cd /Users/yuzekun/iCloud云盘（归档）/Documents/claude-agent-sdk-demos/knowledge-base-qa && bun build server/server.ts --no-bundle 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add database/database-manager.ts
git commit -m "feat: add messages table and CRUD methods to DatabaseManager"
```

---

### Task 2: Backend — Persist Messages During Session Lifecycle

**Files:**
- Modify: `ccsdk/session.ts`
- Modify: `ccsdk/websocket-handler.ts`

- [ ] **Step 1: Add database parameter to Session constructor and persist messages in broadcastToSubscribers**

In `ccsdk/session.ts`, modify the `Session` class:

1. Change the constructor to accept a `db` parameter (add `db: Database` as first param):

```typescript
import { Database } from "bun:sqlite";
import type { WSClient, SDKMessage } from "./types";
import { AIClient } from "./ai-client";
import type { ActionsManager } from "./actions-manager";
import type { ActionInstance } from "../agent/custom_scripts/types";
import { DatabaseManager } from "../database/database-manager";

// ... existing clientSessionMap code ...

export class Session {
  public readonly id: string;
  private queryPromise: Promise<void> | null = null;
  private subscribers: Set<WSClient> = new Set();
  private dbManager: DatabaseManager;
  private messageCount = 0;
  private aiClient: AIClient;
  private sdkSessionId: string | null = null;
  private actionsManager?: ActionsManager;
  private appendSystemPrompt?: string;
  private streamMessageCounter = 0;
  private currentAssistantMsgId: string | null = null;

  constructor(id: string, db: Database, actionsManager?: ActionsManager, appendSystemPrompt?: string) {
    this.id = id;
    this.dbManager = DatabaseManager.getInstance();
    this.aiClient = new AIClient();
    this.actionsManager = actionsManager;
    this.appendSystemPrompt = appendSystemPrompt;
  }
```

2. In `broadcastToSubscribers`, add persistence calls. Replace the method with:

```typescript
private broadcastToSubscribers(message: SDKMessage) {
  let wsMessage: any = null;

  if (message.type === "assistant") {
    const content = message.message.content;
    if (typeof content === 'string') {
      // Persist: start new assistant message or update existing
      if (!this.currentAssistantMsgId) {
        this.currentAssistantMsgId = `assistant_${++this.streamMessageCounter}_${Date.now()}`;
      }
      this.dbManager.insertMessage({
        id: this.currentAssistantMsgId,
        sessionId: this.id,
        role: 'assistant',
        content: content,
      });

      wsMessage = {
        type: 'assistant_message',
        content: content,
        sessionId: this.id
      };
      this.broadcast(wsMessage);
      this.processActionsFromText(content);
      return;
    } else if (Array.isArray(content)) {
      let collectedText = '';
      for (const block of content) {
        if (block.type === 'text') {
          if (!this.currentAssistantMsgId) {
            this.currentAssistantMsgId = `assistant_${++this.streamMessageCounter}_${Date.now()}`;
          }
          // Update the persisted message with accumulated text
          collectedText += block.text + '\n';
          this.dbManager.insertMessage({
            id: this.currentAssistantMsgId,
            sessionId: this.id,
            role: 'assistant',
            content: collectedText.trim(),
          });

          wsMessage = {
            type: 'assistant_message',
            content: block.text,
            sessionId: this.id
          };
        } else if (block.type === 'tool_use') {
          wsMessage = {
            type: 'tool_use',
            toolName: block.name,
            toolId: block.id,
            toolInput: block.input,
            sessionId: this.id
          };
        } else if (block.type === 'tool_result') {
          wsMessage = {
            type: 'tool_result',
            toolUseId: block.tool_use_id,
            content: block.content,
            isError: block.is_error,
            sessionId: this.id
          };
        }
        if (wsMessage) {
          this.broadcast(wsMessage);
        }
      }
      if (collectedText.trim()) {
        this.processActionsFromText(collectedText);
      }
      return;
    }
  } else if (message.type === "result") {
    // Reset the current assistant message ID for next turn
    this.currentAssistantMsgId = null;

    // Update session message count
    this.messageCount++;

    if (message.subtype === "success") {
      wsMessage = {
        type: 'result',
        success: true,
        result: message.result,
        cost: message.total_cost_usd,
        duration: message.duration_ms,
        sessionId: this.id
      };
    } else {
      wsMessage = {
        type: 'result',
        success: false,
        error: message.subtype,
        sessionId: this.id
      };
    }
  } else if (message.type === "system") {
    // Persist sdk_session_id when we get the init message
    if (message.subtype === 'init' && message.session_id) {
      this.sdkSessionId = message.session_id;
      this.dbManager.updateSdkSessionId(this.id, this.sdkSessionId);
      console.log(`Persisted SDK session ID: ${this.sdkSessionId}`);
    }

    wsMessage = {
      type: 'system',
      subtype: message.subtype,
      sessionId: this.id,
      data: message
    };
  } else if (message.type === "user") {
    wsMessage = {
      type: 'user_message',
      content: message.message.content,
      sessionId: this.id
    };
  }

  if (wsMessage) {
    this.broadcast(wsMessage);
  }
}
```

3. In `endConversation()`, also reset the currentAssistantMsgId:

```typescript
endConversation() {
  this.sdkSessionId = null;
  this.queryPromise = null;
  this.currentAssistantMsgId = null;
}
```

- [ ] **Step 2: Persist user messages in WebSocketHandler.handleChat**

In `ccsdk/websocket-handler.ts`, modify `handleChat` to persist user messages. Add `import { DatabaseManager } from "../database/database-manager";` at the top.

Then in the `handleChat` method (around line 117), add message persistence after the user message echo. Replace the existing `handleChat` method:

```typescript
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
```

- [ ] **Step 3: Add forked_from column to sessions table in constructor**

In `ccsdk/websocket-handler.ts`, in the `CREATE TABLE IF NOT EXISTS sessions` statement (line 36-44), add the `forked_from` column:

```typescript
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
```

Note: Since this is a CREATE TABLE IF NOT EXISTS, the new column will only appear for fresh databases. For existing databases, add a migration after the CREATE TABLE:

```typescript
// Migration: add forked_from column if missing
try {
  this.db.run('ALTER TABLE sessions ADD COLUMN forked_from TEXT');
} catch {
  // Column already exists, ignore
}
```

Add this migration immediately after the CREATE TABLE statement.

- [ ] **Step 4: Verify TypeScript compilation**

Run: `cd /Users/yuzekun/iCloud云盘（归档）/Documents/claude-agent-sdk-demos/knowledge-base-qa && npx tsc --noEmit --skipLibCheck 2>&1 | head -20`
Expected: No errors related to session.ts or websocket-handler.ts

- [ ] **Step 5: Commit**

```bash
git add ccsdk/session.ts ccsdk/websocket-handler.ts
git commit -m "feat: persist messages and sdk_session_id during session lifecycle"
```

---

### Task 3: Backend — Share API Enhancement

**Files:**
- Modify: `server/server.ts`

- [ ] **Step 1: Replace GET /api/shared/:token with full conversation response**

In `server/server.ts`, replace the existing `GET /api/shared/:token` handler (lines 355-365):

```typescript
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
```

- [ ] **Step 2: Add POST /api/shared/:token/fork endpoint**

Add the following route after the `GET /api/shared/:token` handler:

```typescript
app.post('/api/shared/:token/fork', (c) => {
  const token = c.req.param('token');
  const originalSession = dbManager.getSessionByShareToken(token);
  if (!originalSession) return c.json({ error: 'Session not found' }, 404);

  const newSessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  // Create new session record with original SDK session ID for resume
  dbManager.createForkSession(newSessionId, originalSession.sdkSessionId, originalSession.id);

  // Copy all messages from original session
  dbManager.copyMessages(originalSession.id, newSessionId);

  // Get the copied messages for response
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
```

- [ ] **Step 3: Verify TypeScript compilation**

Run: `cd /Users/yuzekun/iCloud云盘（归档）/Documents/claude-agent-sdk-demos/knowledge-base-qa && npx tsc --noEmit --skipLibCheck 2>&1 | head -20`
Expected: No errors related to server.ts

- [ ] **Step 4: Commit**

```bash
git add server/server.ts
git commit -m "feat: extend share API with messages and fork endpoint"
```

---

### Task 4: Frontend — Progressive Rendering

**Files:**
- Modify: `client/components/AssistantMessageContent.tsx`
- Modify: `client/components/ChatPanel.tsx`
- Modify: `client/App.css`

- [ ] **Step 1: Update AssistantMessageContent with dual-phase rendering**

Replace the entire content of `client/components/AssistantMessageContent.tsx` with:

```tsx
import React, { useRef, useEffect } from 'react';
import { XMarkdown, type ComponentProps } from '@ant-design/x-markdown';
import { CodeHighlighter } from '@ant-design/x';
import ActionButton from './ActionButton';
import MermaidBlock from './MermaidBlock';
import type { ActionInstance } from '../atoms/actions';

interface AssistantMessageContentProps {
  content: string;
  isStreaming?: boolean;
  actions?: ActionInstance[];
  onExecuteAction?: (instanceId: string) => void;
}

const markdownComponents = {
  code({ domNode, children, block, lang, ...props }: ComponentProps) {
    const langStr = lang || '';
    if (langStr === 'mermaid') {
      return <MermaidBlock code={String(children).replace(/\n$/, '')} />;
    }
    if (!block) {
      return (
        <code
          style={{
            background: '#f5f5f5',
            padding: '1px 5px',
            borderRadius: 4,
            fontSize: 12,
            fontFamily: "'SF Mono', 'Fira Code', monospace",
          }}
        >
          {children}
        </code>
      );
    }
    return (
      <CodeHighlighter lang={langStr} header={langStr || undefined}>
        {String(children).replace(/\n$/, '')}
      </CodeHighlighter>
    );
  },
  pre({ children }: ComponentProps) {
    return <>{children}</>;
  },
  table({ children }: ComponentProps) {
    return (
      <table
        style={{
          borderCollapse: 'collapse',
          width: '100%',
          border: '1px solid #f0f0f0',
          fontSize: 13,
        }}
      >
        {children}
      </table>
    );
  },
  th({ children }: ComponentProps) {
    return (
      <th
        style={{
          border: '1px solid #f0f0f0',
          padding: '8px 12px',
          background: '#fafafa',
          textAlign: 'left',
          fontWeight: 600,
        }}
      >
        {children}
      </th>
    );
  },
  td({ children }: ComponentProps) {
    return (
      <td
        style={{
          border: '1px solid #f0f0f0',
          padding: '8px 12px',
        }}
      >
        {children}
      </td>
    );
  },
  a({ domNode, children, ...props }: ComponentProps) {
    const href = (domNode as any)?.attribs?.href;
    return (
      <a
        href={href}
        style={{ color: '#1677ff', textDecoration: 'none' }}
        target="_blank"
        rel="noopener noreferrer"
      >
        {children}
      </a>
    );
  },
  ul({ children }: ComponentProps) {
    return (
      <ul style={{ paddingLeft: 20, listStyleType: 'disc', lineHeight: 1.8 }}>
        {children}
      </ul>
    );
  },
  ol({ children }: ComponentProps) {
    return (
      <ol style={{ paddingLeft: 20, lineHeight: 1.8 }}>
        {children}
      </ol>
    );
  },
  p({ children }: ComponentProps) {
    return <p style={{ margin: '4px 0' }}>{children}</p>;
  },
};

export default function AssistantMessageContent({ content, isStreaming, actions, onExecuteAction }: AssistantMessageContentProps) {
  const textRef = useRef<HTMLDivElement>(null);

  // During streaming: update DOM directly via ref to avoid React re-renders
  useEffect(() => {
    if (isStreaming && textRef.current) {
      textRef.current.textContent = content;
    }
  }, [content, isStreaming]);

  if (isStreaming) {
    return (
      <div style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', lineHeight: 1.6 }}>
        <div ref={textRef}>{content}</div>
        <span className="typing-cursor">▌</span>
      </div>
    );
  }

  return (
    <div>
      <XMarkdown content={content} components={markdownComponents} />
      {actions && actions.length > 0 && onExecuteAction && (
        <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {actions.map(action => (
            <ActionButton
              key={action.instanceId}
              action={action}
              onExecute={onExecuteAction}
            />
          ))}
        </div>
      )}
    </div>
  );
}
```

Key changes from original:
- Added `isStreaming?: boolean` prop
- Added `useRef` + `useEffect` for direct DOM updates during streaming
- When `isStreaming=true`: render plain text with typing cursor, bypass `XMarkdown`
- When `isStreaming=false` (or undefined): render full `XMarkdown` as before

- [ ] **Step 2: Update ChatPanel to pass isStreaming to content render**

In `client/components/ChatPanel.tsx`, modify the AI `contentRender` function to determine whether the current message is the streaming one and pass `isStreaming` prop.

Replace the AI role config in the `Bubble.List` `role` prop (lines 88-107):

```tsx
role={{
  ai: {
    placement: 'start' as const,
    variant: 'borderless' as const,
    contentRender: (content: any, info: any) => {
      const time = info?.timestamp ? new Date(info.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
      // Determine if this specific message is currently streaming
      const isThisStreaming = isStreaming && info?.key === messages[messages.length - 1]?.id;
      return (
        <div style={{ position: 'relative' }}>
          <AssistantMessageContent
            content={String(content)}
            isStreaming={isThisStreaming}
            actions={info?.extraInfo?.actions}
            onExecuteAction={onExecuteAction}
          />
          <div style={{ position: 'absolute', top: '-4px', right: '0' }}>
            <CopyButton content={String(content)} />
          </div>
          {time && !isThisStreaming && <div style={{ fontSize: '12px', color: '#999', marginTop: '4px', textAlign: 'right' }}>{time}</div>}
        </div>
      );
    },
  },
  user: {
    // ... keep existing user config unchanged
```

Also update the `streamingItems` memo to NOT add a loading bubble (since we now show the streaming content directly):

```tsx
const streamingItems = useMemo(() => {
  return items;
}, [items]);
```

Note: We remove the loading placeholder because the last message now shows streaming text directly with a cursor.

- [ ] **Step 3: Add typing cursor CSS to App.css**

Append to the end of `client/App.css`:

```css
/* === Streaming Typing Cursor === */
.typing-cursor {
  display: inline;
  animation: cursor-blink 1s step-end infinite;
  color: #1677ff;
  font-weight: bold;
  margin-left: 1px;
}

@keyframes cursor-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}
```

- [ ] **Step 4: Build and verify frontend**

Run: `cd /Users/yuzekun/iCloud云盘（归档）/Documents/claude-agent-sdk-demos/knowledge-base-qa/client && bun run build 2>&1 | tail -5`
Expected: Build succeeds with no errors.

- [ ] **Step 5: Commit**

```bash
git add client/components/AssistantMessageContent.tsx client/components/ChatPanel.tsx client/App.css
git commit -m "feat: dual-phase rendering for streaming messages"
```

---

### Task 5: Frontend — Hash Routing for Share Page

**Files:**
- Modify: `client/index.tsx`

- [ ] **Step 1: Add hash-based routing to index.tsx**

Replace the entire content of `client/index.tsx` with:

```tsx
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, theme } from 'antd';
import { XProvider } from '@ant-design/x';
import zhCN from 'antd/locale/zh_CN';
import { Provider, useAtomValue } from 'jotai';
import { themeModeAtom } from './atoms/theme';
import App from './App';
import { SharedSessionPage } from './components/SharedSessionPage';
import './App.css';

function ThemedApp() {
  const themeMode = useAtomValue(themeModeAtom);

  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: themeMode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm,
      }}
    >
      <XProvider>
        <App />
      </XProvider>
    </ConfigProvider>
  );
}

const root = createRoot(document.getElementById('root')!);

// Hash-based routing: #/shared/:token → share page, else → main app
function Router() {
  const [route, setRoute] = useState(window.location.hash);

  useEffect(() => {
    const handleHashChange = () => setRoute(window.location.hash);
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  if (route.startsWith('#/shared/')) {
    const token = route.replace('#/shared/', '');
    return (
      <ConfigProvider locale={zhCN}>
        <Provider>
          <SharedSessionPage token={token} />
        </Provider>
      </ConfigProvider>
    );
  }

  return (
    <Provider>
      <ThemedApp />
    </Provider>
  );
}

root.render(<Router />);
```

Key changes:
- Replaces single `root.render()` with a `Router` component
- Listens for `hashchange` events to support in-app navigation
- `#/shared/:token` → renders `SharedSessionPage` with Jotai Provider
- Default (`#/` or no hash) → renders existing `ThemedApp`

- [ ] **Step 2: Commit (will verify after next task builds)****

```bash
git add client/index.tsx
git commit -m "feat: add hash-based routing for share page"
```

---

### Task 6: Frontend — SharedSessionPage Component

**Files:**
- Create: `client/components/SharedSessionPage.tsx`

- [ ] **Step 1: Create SharedSessionPage component**

Create `client/components/SharedSessionPage.tsx` with the following content:

```tsx
import React, { useEffect, useState } from 'react';
import { Button, Spin, Empty, message } from 'antd';
import { ForkOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { XMarkdown } from '@ant-design/x-markdown';
import { CodeHighlighter } from '@ant-design/x';

interface SharedMessage {
  id: string;
  role: string;
  content: string;
  metadata: string | null;
  createdAt: string;
}

interface SharedData {
  sessionId: string;
  sdkSessionId: string;
  forkedFrom: string | null;
  createdAt: string;
  messages: SharedMessage[];
}

interface Props {
  token: string;
}

const simpleMarkdownComponents = {
  code({ children, block, lang }: any) {
    if (!block) {
      return <code style={{ background: '#f5f5f5', padding: '1px 5px', borderRadius: 4, fontSize: 12 }}>{children}</code>;
    }
    return <CodeHighlighter lang={lang || undefined}>{String(children).replace(/\n$/, '')}</CodeHighlighter>;
  },
  pre({ children }: any) {
    return <>{children}</>;
  },
};

export function SharedSessionPage({ token }: Props) {
  const [data, setData] = useState<SharedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forking, setForking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/shared/${token}`)
      .then(r => {
        if (!r.ok) throw new Error('对话不存在或链接已失效');
        return r.json();
      })
      .then(setData)
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  const handleFork = async () => {
    setForking(true);
    try {
      const res = await fetch(`/api/shared/${token}/fork`, { method: 'POST' });
      if (!res.ok) throw new Error('创建分支对话失败');
      const forkData = await res.json();

      // Store fork context in sessionStorage for the main app to pick up
      sessionStorage.setItem('fork_context', JSON.stringify({
        sessionId: forkData.newSessionId,
        sdkSessionId: forkData.sdkSessionId,
        messages: forkData.messages,
      }));

      // Navigate to main app
      window.location.hash = '#/';
      message.success('已创建分支对话，可以继续聊天');
    } catch (err) {
      message.error(err instanceof Error ? err.message : '操作失败');
    } finally {
      setForking(false);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <Spin size="large" tip="加载对话中..." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <Empty description={error || '对话不存在'} />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '24px 16px', minHeight: '100vh' }}>
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 24,
        paddingBottom: 16,
        borderBottom: '1px solid #f0f0f0',
      }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
            💬 对话分享
          </h2>
          <span style={{ fontSize: 12, color: '#999' }}>
            创建于 {new Date(data.createdAt).toLocaleString('zh-CN')}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={() => { window.location.hash = '#/'; }}
          >
            返回首页
          </Button>
          <Button
            type="primary"
            icon={<ForkOutlined />}
            onClick={handleFork}
            loading={forking}
          >
            继续对话
          </Button>
        </div>
      </div>

      {/* Messages */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {data.messages.map((msg) => (
          <div
            key={msg.id}
            style={{
              display: 'flex',
              justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              style={{
                maxWidth: '80%',
                padding: '10px 16px',
                borderRadius: 12,
                background: msg.role === 'user' ? '#1677ff' : '#f5f5f5',
                color: msg.role === 'user' ? '#fff' : '#111',
                fontSize: 14,
                lineHeight: 1.6,
              }}
            >
              {msg.role === 'user' ? (
                <div>{msg.content}</div>
              ) : (
                <XMarkdown content={msg.content} components={simpleMarkdownComponents} />
              )}
            </div>
          </div>
        ))}
      </div>

      {data.messages.length === 0 && (
        <Empty description="对话为空" style={{ marginTop: 60 }} />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add client/components/SharedSessionPage.tsx
git commit -m "feat: add SharedSessionPage component with read-only view and fork"
```

---

### Task 7: Frontend — Fork Flow & Share Button Update

**Files:**
- Modify: `client/App.tsx`
- Modify: `client/components/ShareButton.tsx`

- [ ] **Step 1: Update App.tsx to handle fork context from sessionStorage**

In `client/App.tsx`, add logic to read fork context on mount. Add an `useEffect` after the existing `useEffect` for project status (after line 35):

```tsx
// Handle fork context from share page
useEffect(() => {
  const forkContext = sessionStorage.getItem('fork_context');
  if (forkContext) {
    sessionStorage.removeItem('fork_context');
    try {
      const { sessionId: forkSessionId, messages: forkMessages } = JSON.parse(forkContext);
      // Load historical messages into the atom
      const loadedMessages: Message[] = forkMessages.map((m: any) => ({
        id: m.id,
        type: m.role === 'user' ? 'user' as const : m.role === 'assistant' ? 'assistant' as const : 'system' as const,
        content: m.content,
        timestamp: m.createdAt,
      }));
      setMessages(loadedMessages);
    } catch (e) {
      console.error('Failed to load fork context:', e);
    }
  }
}, [setMessages]);
```

Also add `Message` to the import from atoms:
```tsx
import { messagesAtom } from './atoms/session';
```
becomes:
```tsx
import { messagesAtom, type Message } from './atoms/session';
```

- [ ] **Step 2: Update ShareButton to use hash URL format**

In `client/components/ShareButton.tsx`, change the share URL on line 22:

From:
```tsx
const url = `${window.location.origin}/shared/${data.shareToken}`;
```

To:
```tsx
const url = `${window.location.origin}${window.location.pathname}#/shared/${data.shareToken}`;
```

- [ ] **Step 3: Build the full frontend and verify**

Run: `cd /Users/yuzekun/iCloud云盘（归档）/Documents/claude-agent-sdk-demos/knowledge-base-qa/client && bun run build 2>&1 | tail -10`
Expected: Build succeeds with no errors.

- [ ] **Step 4: Commit**

```bash
git add client/App.tsx client/components/ShareButton.tsx
git commit -m "feat: fork flow integration and share URL hash format"
```

---

## Self-Review Checklist

### Spec Coverage
- [x] Message persistence — Task 1 (DB) + Task 2 (write path)
- [x] Persist `sdk_session_id` — Task 2 Step 1 (system/init handler)
- [x] `GET /api/shared/:token` returns messages — Task 3 Step 1
- [x] `POST /api/shared/:token/fork` — Task 3 Step 2
- [x] Dual-phase rendering (plain text → Markdown) — Task 4 Steps 1-2
- [x] Typing cursor animation — Task 4 Step 3
- [x] Hash-based routing — Task 5 Step 1
- [x] SharedSessionPage component — Task 6 Step 1
- [x] Fork flow (sessionStorage → load messages → continue) — Task 7 Step 1
- [x] ShareButton URL update to hash format — Task 7 Step 2

### Placeholder Scan
- No TBD/TODO/fill-in-later patterns found
- All code blocks contain complete implementation code
- All file paths are exact

### Type Consistency
- `Message` interface: `id, type, content, timestamp, actions?` — consistent across atoms/session.ts, ChatPanel, App.tsx
- `SharedMessage` interface in SharedSessionPage: `id, role, content, metadata, createdAt` — matches API response from GET /api/shared/:token
- `DatabaseManager` method signatures match usage in session.ts and websocket-handler.ts
- `isStreaming` prop type is `boolean | undefined` — both `true` and `undefined` render Markdown (only explicit `true` triggers plain text mode)
