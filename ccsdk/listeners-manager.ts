// ccsdk/listeners-manager.ts
import { readdir, watch } from "fs/promises";
import { join } from "path";
import type {
  ListenerConfig,
  ListenerModule,
  ListenerContext,
  NotifyOptions,
  SubagentOptions,
  EventType,
  ListenerResult,
  FileChangeEventData,
  ProjectStatusChangeEventData,
  ProjectStatus
} from "../agent/custom_scripts/types";
import type { UIStateManager } from "./ui-state-manager";
import { AIClient } from "./ai-client";
import { LogWriter } from "./log-writer";

export interface ListenerStats {
  total: number;
  active: number;
  events: Record<string, number>;
}

export class ListenersManager {
  private listeners: Map<string, ListenerModule> = new Map();
  private notificationCallback: (notification: any) => void;
  private logBroadcastCallback: (log: any) => void;
  private uiStateManager?: UIStateManager;
  private aiClient: AIClient;
  private logWriter: LogWriter;
  private watchers: Map<string, any> = new Map();
  private isLoading = false;
  private listenersPath: string;

  constructor(
    notificationCallback: (notification: any) => void,
    logBroadcastCallback: (log: any) => void,
    uiStateManager?: UIStateManager,
    aiClient?: AIClient
  ) {
    this.notificationCallback = notificationCallback;
    this.logBroadcastCallback = logBroadcastCallback;
    this.uiStateManager = uiStateManager;
    this.aiClient = aiClient || new AIClient();
    this.logWriter = new LogWriter();
    this.listenersPath = join(process.cwd(), 'agent', 'custom_scripts', 'listeners');
  }

  // ─── Loading ───────────────────────────────────────

  async loadAllListeners(): Promise<number> {
    this.isLoading = true;
    this.listeners.clear();

    try {
      const entries = await readdir(this.listenersPath, { withFileTypes: true });
      const files = entries.filter(e => e.isFile() && e.name.endsWith('.ts'));

      for (const file of files) {
        await this.loadListener(file.name);
      }
    } catch (error) {
      console.warn(`[ListenersManager] Failed to read listeners directory: ${error}`);
    }

    this.isLoading = false;
    return this.listeners.size;
  }

  private async loadListener(filename: string) {
    const filePath = join(this.listenersPath, filename);

    try {
      const module = await import(filePath + '?t=' + Date.now());
      if (!module.config || !module.handler) {
        console.warn(`[ListenersManager] Invalid listener module: ${filename}`);
        return null;
      }

      const config = module.config as ListenerConfig;
      if (!config.id || !config.event) {
        console.warn(`[ListenersManager] Listener ${filename} has invalid config`);
        return null;
      }

      if (config.enabled === false) {
        console.log(`[ListenersManager] Listener ${config.id} is disabled, skipping`);
        return null;
      }

      this.listeners.set(config.id, module);
      console.log(`[ListenersManager] Loaded listener: ${config.id}`);
      return config.id;
    } catch (error) {
      console.error(`[ListenersManager] Failed to load listener ${filename}:`, error);
      return null;
    }
  }

  async watchListeners(onChange: (listeners: ListenerModule[]) => void) {
    try {
      const watcher = watch(this.listenersPath, { persistent: true }, async (eventType, filename) => {
        if (!filename || !filename.endsWith('.ts')) return;

        console.log(`[ListenersManager] Listener file ${eventType}: ${filename}`);
        await this.loadAllListeners();
        onChange(this.getAllListeners());
      });

      this.watchers.set('listeners', watcher);
      console.log('[ListenersManager] Watching for listener file changes');
    } catch (error) {
      console.error('[ListenersManager] Failed to watch listeners:', error);
    }
  }

  // ─── File Watcher (replaces IMAP IDLE) ──────────────

  async startFileWatcher(codebasePaths: string[]) {
    for (const codebasePath of codebasePaths) {
      try {
        const watcher = watch(codebasePath, { recursive: true, persistent: true },
          async (eventType, filename) => {
            if (!filename) return;

            const codebaseId = this.getCodebaseIdFromPath(codebasePath);

            // Debounce: skip rapid re-triggers
            const event: FileChangeEventData = {
              filePath: filename,
              event: eventType === 'rename' ? 'rename' : 'change',
              codebaseId,
              timestamp: new Date().toISOString(),
            };

            await this.checkEvent('file_changed', event);
          }
        );

        this.watchers.set(`codebase_${codebasePath}`, watcher);
        console.log(`[ListenersManager] Watching codebase: ${codebasePath}`);
      } catch (error) {
        console.warn(`[ListenersManager] Failed to watch path: ${codebasePath}`, error);
        console.log(`[ListenersManager] Falling back to polling for: ${codebasePath}`);
      }
    }
  }

  stopFileWatcher() {
    for (const [key, watcher] of this.watchers) {
      if (typeof watcher?.close === 'function') {
        watcher.close();
      }
    }
    this.watchers.clear();
    console.log('[ListenersManager] All file watchers stopped');
  }

  private getCodebaseIdFromPath(path: string): string {
    const parts = path.split('/');
    return parts[parts.length - 1] || 'unknown';
  }

  // ─── Project Status State Machine ────────────────────
  // 三态状态机：developing → testing → released
  private projectStatuses: Map<string, ProjectStatus> = new Map();

  /**
   * 触发项目状态切换事件。
   * 状态机校验：只允许 developing → testing → released 单向流转。
   */
  async triggerProjectStatusChange(
    projectId: string,
    projectName: string,
    newStatus: ProjectStatus,
    triggeredBy?: string
  ): Promise<void> {
    const previousStatus = this.projectStatuses.get(projectId) || "developing";

    // 状态机校验：只允许单向流转
    const validTransitions: Record<ProjectStatus, ProjectStatus[]> = {
      developing: ["testing"],
      testing: ["released"],
      released: [] // released 是终态，不允许再切换
    };

    if (previousStatus === newStatus) {
      console.log(`[ListenersManager] Project ${projectId} already in status ${newStatus}, skipping`);
      return;
    }

    if (!validTransitions[previousStatus].includes(newStatus)) {
      console.warn(
        `[ListenersManager] Invalid status transition: ${previousStatus} → ${newStatus} for project ${projectId}. ` +
        `Allowed transitions from ${previousStatus}: [${validTransitions[previousStatus].join(", ")}]`
      );
      return;
    }

    // 更新状态
    this.projectStatuses.set(projectId, newStatus);

    const event: ProjectStatusChangeEventData = {
      projectId,
      projectName,
      previousStatus,
      currentStatus: newStatus,
      timestamp: new Date().toISOString(),
      triggeredBy
    };

    console.log(
      `[ListenersManager] Project status changed: ${projectName} (${projectId}) ` +
      `${previousStatus} → ${newStatus}`
    );

    await this.checkEvent("project_status_changed", event);
  }

  /**
   * 获取项目当前状态
   */
  getProjectStatus(projectId: string): ProjectStatus {
    return this.projectStatuses.get(projectId) || "developing";
  }

  // ─── Event Handling ─────────────────────────────────

  async checkEvent(eventType: EventType, data: any) {
    const matchingListeners = Array.from(this.listeners.values())
      .filter(l => l.config.event === eventType);

    if (matchingListeners.length === 0) return;

    console.log(`[ListenersManager] checkEvent '${eventType}' → ${matchingListeners.length} matching listener(s)`);

    for (const listener of matchingListeners) {
      const startTime = Date.now();

      try {
        const context = this.createContext(listener.config);
        const result = await listener.handler(data, context);
        const executionTime = Date.now() - startTime;

        result.executionTimeMs = executionTime;

        // Write audit log
        const logEntry = {
          timestamp: new Date().toISOString(),
          listenerId: listener.config.id,
          eventType,
          data: typeof data === 'object' ? JSON.stringify(data) : String(data),
          executed: result.executed,
          reason: result.reason,
          actions: result.actions,
          executionTimeMs: executionTime,
          error: result.error
        };

        this.logWriter.appendLog(listener.config.id, logEntry);
        this.logBroadcastCallback({ listenerId: listener.config.id, ...logEntry });

        console.log(`[ListenersManager] ${listener.config.id}: ${result.executed ? 'executed' : 'skipped'} (${executionTime}ms)`);
      } catch (error: any) {
        const executionTime = Date.now() - startTime;
        console.error(`[ListenersManager] ${listener.config.id} error:`, error);

        const logEntry = {
          timestamp: new Date().toISOString(),
          listenerId: listener.config.id,
          eventType,
          data: typeof data === 'object' ? JSON.stringify(data) : String(data),
          executed: false,
          reason: `Error: ${error.message}`,
          executionTimeMs: executionTime,
          error: error.message
        };

        this.logWriter.appendLog(listener.config.id, logEntry);
      }
    }
  }

  // ─── Context Creation ───────────────────────────────

  private createContext(listenerConfig: ListenerConfig): ListenerContext {
    const self = this;

    return {
      notify(message: string, options?: NotifyOptions) {
        self.notificationCallback({
          listenerId: listenerConfig.id,
          message,
          options,
          timestamp: new Date().toISOString()
        });
      },

      callAgent: async <T = any>(options: SubagentOptions<T>): Promise<T> => {
        console.log(`[ListenerContext] callAgent() called by ${listenerConfig.id}:`, {
          model: options.model || "haiku",
          promptLength: options.prompt?.length
        });

        const result = await self.aiClient.querySingle(options.prompt, {
          model: options.model || "haiku",
          maxTurns: 1
        });

        // If schema/structured output needed, parse the result
        try {
          // Try to extract JSON from agent response
          const jsonMatch = result.match(/```json\s*\n([\s\S]*?)\n```/) || result.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            return JSON.parse(jsonMatch[1] || jsonMatch[0]);
          }
        } catch {
          // Return text if not JSON
        }

        return result as unknown as T;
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
      },

      log: (message: string, level?: "info" | "warn" | "error") => {
        const prefix = level === 'error' ? '❌' : level === 'warn' ? '⚠️' : 'ℹ️';
        console.log(`${prefix} [Listener:${listenerConfig.id}] ${message}`);
      },

      fetch: async (url: string, options?: RequestInit): Promise<Response> => {
        return fetch(url, options);
      }
    };
  }

  // ─── Getters ────────────────────────────────────────

  getAllListeners(): ListenerModule[] {
    return Array.from(this.listeners.values());
  }

  getStats(): ListenerStats {
    const events: Record<string, number> = {};
    let active = 0;

    for (const listener of this.listeners.values()) {
      if (listener.config.enabled !== false) active++;
      events[listener.config.event] = (events[listener.config.event] || 0) + 1;
    }

    return {
      total: this.listeners.size,
      active,
      events
    };
  }

  getLogWriter(): LogWriter {
    return this.logWriter;
  }
}
