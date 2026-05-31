// agent/custom_scripts/types.ts

/**
 * Types of events that listeners can subscribe to
 */
export type EventType = "file_changed" | "project_status_changed";

/**
 * 项目三态状态机
 * developing → testing → released
 */
export type ProjectStatus = "developing" | "testing" | "released";

/**
 * Configuration for a listener
 */
export interface ListenerConfig {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  event: EventType;
}

/**
 * Notify options
 */
export interface NotifyOptions {
  type?: "info" | "success" | "warning" | "error";
  priority?: "high" | "normal" | "low";
}

/**
 * AI call options
 */
export interface SubagentOptions<T = any> {
  prompt: string;
  model?: "opus" | "sonnet" | "haiku";
  maxTokens?: number;
}

/**
 * Listener result
 */
export interface ListenerResult {
  executed: boolean;
  reason?: string;
  actions?: string[];
  executionTimeMs?: number;
  error?: string;
}

/**
 * Listener context provided at execution time
 */
export interface ListenerContext {
  notify(message: string, options?: NotifyOptions): void;
  callAgent<T = any>(options: SubagentOptions<T>): Promise<T>;
  uiState: {
    get<T = any>(stateId: string): Promise<T | null>;
    set<T = any>(stateId: string, data: T): Promise<void>;
  };
  log(message: string, level?: "info" | "warn" | "error"): void;
  fetch(url: string, options?: RequestInit): Promise<Response>;
}

/**
 * Listener module (what .ts files export)
 */
export interface ListenerModule {
  config: ListenerConfig;
  handler: (data: any, context: ListenerContext) => Promise<ListenerResult>;
}

// ============================================================
// Action types
// ============================================================

/**
 * Action template definition (from .ts file)
 */
export interface ActionTemplate {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  parameterSchema: {
    type: "object";
    properties: Record<string, {
      type: string;
      description: string;
      enum?: string[];
      default?: any;
    }>;
    required?: string[];
  };
}

/**
 * Action instance (created at runtime from agent output)
 */
export interface ActionInstance {
  instanceId: string;
  templateId: string;
  label: string;
  description?: string;
  params: Record<string, any>;
  style?: "primary" | "secondary" | "danger";
  sessionId: string;
  createdAt: string;
}

/**
 * Action result returned by handler
 */
export interface ActionResult {
  success: boolean;
  message: string;
  data?: any;
  suggestedActions?: ActionInstance[];
  refreshInbox?: boolean;
  components?: any[];
}

/**
 * Action context provided at execution time
 */
export interface ActionContext {
  sessionId: string;
  codebaseAPI: {
    listCodebases(): { id: string; name: string; path: string; type: string }[];
    getCodebasePath(name: string): string;
  };
  callAgent<T = any>(options: SubagentOptions<T>): Promise<T>;
  notify(message: string, options?: NotifyOptions): void;
  fetch(url: string, options?: RequestInit): Promise<Response>;
  log(message: string, level?: "info" | "warn" | "error"): void;
  uiState: {
    get<T = any>(stateId: string): Promise<T | null>;
    set<T = any>(stateId: string, data: T): Promise<void>;
  };
}

/**
 * File change event data passed to listeners
 */
export interface FileChangeEventData {
  filePath: string;
  event: "change" | "rename";
  codebaseId: string;
  timestamp: string;
}

/**
 * 项目状态切换事件数据
 * 三态状态机：developing → testing → released
 */
export interface ProjectStatusChangeEventData {
  projectId: string;
  projectName: string;
  previousStatus: ProjectStatus;
  currentStatus: ProjectStatus;
  timestamp: string;
  triggeredBy?: string;
}

// ============================================================
// Action log types
// ============================================================

/**
 * Action log entry for audit trail
 */
export interface ActionLogEntry {
  timestamp: string;
  instanceId: string;
  templateId: string;
  sessionId: string;
  params: Record<string, any>;
  result: ActionResult;
  duration: number;
  error?: string;
}

// ============================================================
// Component types
// ============================================================

/**
 * Component template definition (from .ts file)
 */
export interface ComponentTemplate {
  id: string;
  stateId: string;
  name?: string;
  description?: string;
  [key: string]: any;
}

/**
 * Component instance (created at runtime)
 */
export interface ComponentInstance {
  instanceId: string;
  componentId: string;
  stateId: string;
  sessionId: string;
  createdAt: string;
  [key: string]: any;
}

/**
 * Component module (what .ts files export)
 */
export interface ComponentModule {
  config: ComponentTemplate;
  handler?: Function;
}

// ============================================================
// UI State types
// ============================================================

/**
 * UI state template definition (from .ts file)
 */
export interface UIStateTemplate<T = any> {
  id: string;
  initialState: T;
  name?: string;
  description?: string;
  [key: string]: any;
}

/**
 * UI state module (what .ts files export)
 */
export interface UIStateModule {
  config: UIStateTemplate;
}
