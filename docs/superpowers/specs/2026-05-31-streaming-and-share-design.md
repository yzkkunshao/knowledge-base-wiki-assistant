# Streaming Rendering & Snapshot Share Design

Date: 2026-05-31
Status: Approved

## Overview

Two features for the knowledge-base-qa app:

1. **Progressive Rendering** — Optimize frontend message rendering during AI streaming to provide a smoother, ChatGPT-like experience via WebSocket (no SSE).
2. **Snapshot Share + Fork** — Allow sharing conversation history via a snapshot link. Recipients can view the full conversation and fork it into a new independent session to continue chatting.

## Background

### Current Architecture

- **Backend**: Bun + Hono, WebSocket-based chat, `@anthropic-ai/claude-agent-sdk` for AI, bun:sqlite
- **Frontend**: React 18 + Jotai + Vite, @ant-design/x (Bubble.List, Sender), @ant-design/x-markdown (XMarkdown)
- **Streaming**: Agent SDK yields complete messages per turn via `query()` async generator. Each message is broadcast immediately via WebSocket. Frontend accumulates chunks in `messagesAtom`.
- **Share**: `POST /api/sessions/:id/share` generates a UUID token. `GET /api/shared/:token` returns only `{ sessionId, createdAt }`. No share page exists. Messages are NOT persisted to the database.
- **Routing**: Single-page app, no React Router. All routes fall through to `client/dist/index.html`.

### Problem Statement

1. AI responses appear all at once after a long wait. Each `assistant_message` chunk triggers a full `XMarkdown` re-parse, causing rendering jank and the perception of "no streaming."
2. Share feature is non-functional — no message persistence, no shared conversation page, no way to continue a shared session.

---

## Feature 1: Progressive Rendering

### Approach: Dual-Phase Frontend Rendering (Option B)

No backend changes. The Agent SDK continues to send turn-level messages via WebSocket. The optimization is purely in how the frontend renders incoming content.

### Design

#### Phase 1 — Streaming (isStreaming = true)

When `isStreamingAtom` is `true`, the active assistant message renders as lightweight plain text instead of full Markdown:

- Use a `<pre>` or `<div>` with `whiteSpace: 'pre-wrap'` + a blinking cursor character (`|`)
- Content updates via `useRef` + direct DOM manipulation (`textContent`), NOT `setState`
- This eliminates React re-renders and `XMarkdown` re-parsing during streaming
- `requestAnimationFrame` batching for DOM writes when multiple chunks arrive rapidly

#### Phase 2 — Final Render (result received)

When `isStreaming` switches to `false` (on `result` message):

- Switch to full `XMarkdown` rendering with the complete content
- One single `setState` to trigger the transition
- User sees smooth transition from "typing text" to "formatted Markdown"

### File Changes

| File | Change |
|------|--------|
| `client/components/ChatPanel.tsx` | AI `contentRender` passes `isStreaming` flag to `AssistantMessageContent` |
| `client/components/AssistantMessageContent.tsx` | New `isStreaming` prop. When true: plain text + cursor via ref. When false: `XMarkdown` as before |
| `client/hooks/useMessageStream.ts` | Optional: batch `assistant_message` updates with `requestAnimationFrame` to reduce re-render frequency |

### Key Implementation Pattern

```tsx
// AssistantMessageContent.tsx
function AssistantMessageContent({ content, isStreaming, actions, onExecuteAction }) {
  const textRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isStreaming && textRef.current) {
      textRef.current.textContent = content;
    }
  }, [content, isStreaming]);

  if (isStreaming) {
    return (
      <div style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>
        <div ref={textRef}>{content}</div>
        <span className="typing-cursor">|</span>
      </div>
    );
  }

  return (
    <div>
      <XMarkdown content={content} components={markdownComponents} />
      {actions && actions.length > 0 && onExecuteAction && (
        <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {actions.map(action => (
            <ActionButton key={action.instanceId} action={action} onExecute={onExecuteAction} />
          ))}
        </div>
      )}
    </div>
  );
}
```

### CSS for Typing Cursor

```css
.typing-cursor {
  animation: blink 1s step-end infinite;
  color: #1677ff;
  font-weight: bold;
}

@keyframes blink {
  50% { opacity: 0; }
}
```

---

## Feature 2: Snapshot Share + Fork

### Model

Similar to Warp's Cloud Conversations:

- **Sharer**: Continues chatting with the Agent after sharing. New content does NOT sync to share recipients.
- **Recipient**: Views the full conversation history (snapshot). Can fork into a new independent session to continue.

### 2.1 Message Persistence

#### New `messages` Table

```sql
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL,           -- 'user' | 'assistant' | 'system'
  content TEXT NOT NULL,
  metadata TEXT,                -- JSON: actions, tool info, etc.
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES sessions(id)
);

CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
```

#### Write Path

In `Session.broadcastToSubscribers()` (`ccsdk/session.ts`), after broadcasting each message:

- For `assistant` type messages: insert into `messages` table with `role = 'assistant'`
- For `user` type messages (from `handleChat` in `websocket-handler.ts`): insert with `role = 'user'`
- Use `INSERT OR IGNORE` with message ID as primary key to handle duplicates

#### Session Table Update

```sql
ALTER TABLE sessions ADD COLUMN forked_from TEXT;
```

Note: `sdk_session_id` column already exists in the `sessions` table (created in `websocket-handler.ts`). However, it is never written to — the value only exists in `Session.sdkSessionId` (in-memory). We need to persist it by adding an `UPDATE sessions SET sdk_session_id = ?` call in `Session.broadcastToSubscribers()` when the `system/init` message is received.

### 2.2 Share API Enhancement

#### `GET /api/shared/:token` (Modified)

Returns full conversation content:

```json
{
  "sessionId": "session_xxx",
  "sdkSessionId": "sdk_xxx",
  "forkedFrom": null,
  "createdAt": "2026-05-31T10:00:00Z",
  "messages": [
    {
      "id": "msg_1",
      "role": "user",
      "content": "项目的技术栈是什么？",
      "metadata": null,
      "createdAt": "2026-05-31T10:00:01Z"
    },
    {
      "id": "msg_2",
      "role": "assistant",
      "content": "该项目使用以下技术栈：...",
      "metadata": "{\"actions\":[]}",
      "createdAt": "2026-05-31T10:00:15Z"
    }
  ]
}
```

#### `POST /api/shared/:token/fork` (New)

Creates a new session that resumes from the original session's context:

```json
// Request body (empty or optional metadata)
{}

// Response
{
  "newSessionId": "session_yyy",
  "sdkSessionId": "sdk_xxx",
  "forkedFrom": "session_xxx",
  "messages": [ ... ]
}
```

Backend logic:
1. Look up original session by share token
2. Read `sdk_session_id` from the session record
3. Create a new session with `forked_from = original_session_id`
4. Copy all messages from original session to new session (or reference them)
5. Return new session ID + SDK session ID for resume

**Decision: Copy vs Reference messages** — Copy. This ensures the fork is a true snapshot. Original messages can be modified/deleted without affecting the fork.

### 2.3 Share Page UI

#### Routing: Hash-Based (No New Dependencies)

```tsx
// client/index.tsx
const hash = window.location.hash;
if (hash.startsWith('#/shared/')) {
  const token = hash.replace('#/shared/', '');
  root.render(
    <Provider>
      <ConfigProvider locale={zhCN}>
        <SharedSessionPage token={token} />
      </ConfigProvider>
    </Provider>
  );
} else {
  root.render(
    <Provider>
      <ThemedApp />
    </Provider>
  );
}
```

#### New Component: `SharedSessionPage`

```
SharedSessionPage
  +-- Header: "知识库问答 — 对话分享" + Fork Button
  +-- MessageList (read-only)
  |     +-- UserMessage (bubble style, reuse ChatPanel patterns)
  |     +-- AssistantMessage (XMarkdown rendering, read-only)
  +-- Fork Button -> POST /api/shared/:token/fork
        -> Redirect to main app (#/) with new session context
```

#### Fork Flow

1. User opens `https://host/#/shared/xxx`
2. Frontend fetches `GET /api/shared/xxx`, renders read-only conversation
3. User clicks "Continue Conversation" button
4. Frontend calls `POST /api/shared/xxx/fork`
5. Backend creates new session with copied messages + original `sdkSessionId`
6. Frontend receives `{ newSessionId, sdkSessionId, messages }`
7. Frontend redirects to `#/` and stores session info in `sessionStorage`
8. Main `App` loads, reads `sessionStorage`, connects WebSocket with the forked session ID
9. Historical messages loaded into `messagesAtom` from fork response
10. User can continue chatting — Agent SDK resumes from `sdkSessionId` context

#### `ShareButton.tsx` Update

- Update share URL from `/shared/${token}` to `/#/shared/${token}`
- This ensures the SPA handles the route correctly

### 2.4 Database Manager Changes

Add to `DatabaseManager` (`database/database-manager.ts`):

```typescript
// Message persistence
insertMessage(msg: { id: string; sessionId: string; role: string; content: string; metadata?: string }): void;
getMessagesBySession(sessionId: string): Message[];
copyMessages(fromSessionId: string, toSessionId: string): void;

// Session
updateSdkSessionId(sessionId: string, sdkSessionId: string): void;
getSessionByShareToken(token: string): Session | undefined;
createForkSession(newSessionId: string, sdkSessionId: string, forkedFrom: string): void;
```

---

## Implementation Order

1. **Message persistence** — Add `messages` table, write messages in `Session` and `WebSocketHandler`, persist `sdk_session_id`
2. **Share API** — Extend `GET /api/shared/:token`, add `POST /api/shared/:token/fork`
3. **Progressive rendering** — Dual-phase rendering in `AssistantMessageContent` + `ChatPanel`
4. **Share page** — Hash routing in `index.tsx`, `SharedSessionPage` component, fork flow

---

## Out of Scope

- Token-level streaming (would require direct Anthropic API integration)
- Real-time collaborative editing
- Share link expiration / access control
- Message search within shared conversations
- Automatic cleanup of old sessions/messages
