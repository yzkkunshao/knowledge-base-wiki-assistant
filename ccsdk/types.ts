// ccsdk/types.ts
import type { ServerWebSocket } from "bun";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

// WebSocket client type
export type WSClient = ServerWebSocket<{ sessionId: string }>;

// Message types for WebSocket communication
export interface ChatMessage {
  type: "chat";
  content: string;
  sessionId?: string;
  newConversation?: boolean;
  codebaseId?: string;
}

export interface SubscribeMessage {
  type: "subscribe";
  sessionId: string;
}

export interface UnsubscribeMessage {
  type: "unsubscribe";
  sessionId: string;
}

export interface ExecuteActionMessage {
  type: "execute_action";
  instanceId: string;
  sessionId: string;
}

export interface GetFileContentMessage {
  type: "get_file_content";
  codebaseId: string;
  filePath: string;
}

export interface GetFileTreeMessage {
  type: "get_file_tree";
  codebaseId: string;
}

export type IncomingMessage =
  | ChatMessage
  | SubscribeMessage
  | UnsubscribeMessage
  | ExecuteActionMessage
  | GetFileContentMessage
  | GetFileTreeMessage;

// Re-export SDK types for convenience
export type { SDKMessage };

// Codebase info
export interface Codebase {
  id: string;
  name: string;
  path: string;
  type: string;
}

// File tree node
export interface FileNode {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: FileNode[];
}

// File change event for listeners
export interface FileChangeEvent {
  filePath: string;
  event: "change" | "rename";
  codebaseId: string;
  timestamp: string;
}
