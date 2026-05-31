import { Database } from "bun:sqlite";
import type { WSClient, SDKMessage } from "./types";
import { AIClient } from "./ai-client";
import type { ActionsManager } from "./actions-manager";
import type { ActionInstance } from "../agent/custom_scripts/types";
import { DatabaseManager } from "../database/database-manager";

// 用独立 Map 跟踪 client→sessionId，不依赖 ws.data（Hono adapter 不保证 ws.data 可写）
const clientSessionMap = new WeakMap<WSClient, string>();

export function getClientSessionId(client: WSClient): string | undefined {
  return clientSessionMap.get(client);
}

export class Session {
  public readonly id: string;
  private queryPromise: Promise<void> | null = null;
  private subscribers: Set<WSClient> = new Set();
  private db: Database;
  private dbManager: DatabaseManager;
  private messageCount = 0;
  private aiClient: AIClient;
  private sdkSessionId: string | null = null;
  private actionsManager?: ActionsManager;
  private appendSystemPrompt?: string;
  private streamMessageCounter = 0;
  private currentAssistantMsgId: string | null = null;
  private debugLog: boolean;

  constructor(id: string, db: Database, actionsManager?: ActionsManager, appendSystemPrompt?: string) {
    this.id = id;
    this.db = db;
    this.dbManager = DatabaseManager.getInstance();
    this.debugLog = process.env.DEBUG_SDK === '1';
    this.aiClient = new AIClient({ debugLog: this.debugLog });
    this.actionsManager = actionsManager;
    this.appendSystemPrompt = appendSystemPrompt;
  }

  async addUserMessage(content: string): Promise<void> {
    if (this.queryPromise) {
      await this.queryPromise;
    }

    this.messageCount++;
    console.log(`Processing message ${this.messageCount} in session ${this.id}`);

    if (this.debugLog) {
      console.log('\n' + '📥'.repeat(40));
      console.log(`[DEBUG][Session] 用户输入 prompt (${content.length} chars):\n${content}`);
      console.log('📥'.repeat(40));
    }

    this.queryPromise = (async () => {
      try {
        const options: any = this.sdkSessionId
          ? { resume: this.sdkSessionId }
          : {};

        if (this.appendSystemPrompt) {
          options.appendSystemPrompt = this.appendSystemPrompt;
        }

        for await (const message of this.aiClient.queryStream(content, options)) {
          this.debugPrintMessage(message);
          this.broadcastToSubscribers(message);

          if (message.type === 'system' && message.subtype === 'init') {
            this.sdkSessionId = message.session_id;
            console.log(`Captured SDK session ID: ${this.sdkSessionId}`);
          }

          if (message.type === 'result') {
            console.log('Result received, ready for next message');
          }
        }
      } catch (error) {
        console.error(`Error in session ${this.id}:`, error);
        this.broadcastError("Query failed: " + (error as Error).message);
      } finally {
        this.queryPromise = null;
      }
    })();

    await this.queryPromise;
  }

  subscribe(client: WSClient) {
    this.subscribers.add(client);
    clientSessionMap.set(client, this.id);

    client.send(JSON.stringify({
      type: 'session_info',
      sessionId: this.id,
      messageCount: this.messageCount,
      isActive: this.queryPromise !== null
    }));
  }

  unsubscribe(client: WSClient) {
    this.subscribers.delete(client);
  }

  private debugPrintMessage(message: SDKMessage) {
    if (!this.debugLog) return;

    if (message.type === 'assistant') {
      const content = message.message.content;
      const usage = (message.message as any).usage;
      console.log('\n' + '🤖'.repeat(40));
      console.log(`[DEBUG][Session] AI 响应 (assistant):`);

      if (typeof content === 'string') {
        console.log(`  text: ${content.slice(0, 3000)}`);
      } else if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === 'text') {
            console.log(`  [text] ${block.text.slice(0, 2000)}`);
          } else if (block.type === 'tool_use') {
            const inputStr = JSON.stringify(block.input, null, 2) ?? '';
            console.log(`  [tool_use] id=${block.id} name=${block.name}`);
            console.log(`    input: ${inputStr.slice(0, 2000)}`);
          } else if (block.type === 'thinking') {
            console.log(`  [thinking] ${(block as any).thinking?.slice(0, 1000) ?? '(empty)'}`);
          }
        }
      }

      if (usage) {
        console.log(`  usage: input_tokens=${usage.input_tokens} output_tokens=${usage.output_tokens} cache_read=${usage.cache_read_input_tokens ?? 0} cache_creation=${usage.cache_creation_input_tokens ?? 0}`);
      }
      console.log('🤖'.repeat(40));
    } else if (message.type === 'user') {
      const content = message.message.content;
      console.log('\n' + '👤'.repeat(20));
      if (typeof content === 'string') {
        console.log(`[DEBUG][Session] 用户消息 (user): ${content.slice(0, 2000)}`);
      } else if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === 'tool_result') {
            console.log(`[DEBUG][Session] 工具结果 (tool_result) id=${(block as any).tool_use_id}:\n  ${JSON.stringify(block.content, null, 2)?.slice(0, 2000)}`);
          } else if (block.type === 'text') {
            console.log(`[DEBUG][Session] 用户文本: ${block.text.slice(0, 2000)}`);
          }
        }
      }
      console.log('👤'.repeat(20));
    } else if (message.type === 'system' && message.subtype === 'init') {
      console.log(`\n[DEBUG][Session] 系统初始化: model=${message.model} tools=[${message.tools?.join(', ')}] permissionMode=${message.permissionMode}`);
    } else if (message.type === 'result') {
      if (message.subtype === 'success') {
        console.log(`\n[DEBUG][Session] 结果: turns=${message.num_turns} cost=$${message.total_cost_usd?.toFixed(4)} duration=${message.duration_ms}ms result=${message.result?.slice(0, 500)}`);
      } else {
        console.log(`\n[DEBUG][Session] 结果异常: subtype=${message.subtype} errors=${(message as any).errors}`);
      }
    }
  }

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

  private broadcast(message: any) {
    const messageStr = JSON.stringify(message);
    for (const client of this.subscribers) {
      try {
        client.send(messageStr);
      } catch (error) {
        console.error('Error broadcasting to client:', error);
        this.subscribers.delete(client);
      }
    }
  }

  private broadcastError(error: string) {
    this.broadcast({
      type: 'error',
      error: error,
      sessionId: this.id
    });
  }

  hasSubscribers(): boolean {
    return this.subscribers.size > 0;
  }

  async cleanup() {
    this.subscribers.clear();
  }

  endConversation() {
    this.sdkSessionId = null;
    this.queryPromise = null;
    this.currentAssistantMsgId = null;
  }

  getAIQueryOptions() {
    return this.aiClient.getDefaultOptions();
  }

  /**
   * Parse actions JSON from agent text response, register instances, broadcast to frontend.
   * Supports two formats:
   * 1. ```json code block with "actions" key
   * 2. Inline {"actions": [...]} JSON
   */
  private processActionsFromText(text: string) {
    if (!this.actionsManager) return;

    const actionDefs = this.parseActionsFromText(text);
    if (actionDefs.length === 0) return;

    const instances: ActionInstance[] = actionDefs.map((def: any) => {
      const instance: ActionInstance = {
        instanceId: `act_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
        templateId: def.templateId,
        label: def.label || def.templateId,
        description: def.description,
        params: def.params || {},
        style: def.style || "primary",
        sessionId: this.id,
        createdAt: new Date().toISOString(),
      };

      this.actionsManager!.registerInstance(instance);
      return instance;
    });

    console.log(`[Session] Parsed and registered ${instances.length} action instance(s)`);

    this.broadcast({
      type: 'action_instances',
      actions: instances,
      sessionId: this.id,
    });
  }

  private parseActionsFromText(text: string): any[] {
    const allActions: any[] = [];

    const codeBlockRegex = /```json\s*\n([\s\S]*?)\n```/g;
    let match;
    while ((match = codeBlockRegex.exec(text)) !== null) {
      this.tryExtractActions(match[1], allActions);
    }

    const inlineRegex = /\{"actions"\s*:\s*\[[\s\S]*?\]\s*\}/g;
    while ((match = inlineRegex.exec(text)) !== null) {
      this.tryExtractActions(match[0], allActions);
    }

    return allActions;
  }

  private tryExtractActions(jsonStr: string, collector: any[]) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.actions && Array.isArray(parsed.actions)) {
        collector.push(...parsed.actions);
      }
    } catch {
      // ignore invalid JSON
    }
  }
}
