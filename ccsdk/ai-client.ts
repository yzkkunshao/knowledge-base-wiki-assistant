import { query, tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import type { HookJSONOutput, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import * as path from "path";

export interface AIQueryOptions {
  maxTurns?: number;
  cwd?: string;
  model?: string;
  allowedTools?: string[];
  systemPrompt?: string;
  appendSystemPrompt?: string;
  mcpServers?: any;
  hooks?: any;
  resume?: string;
  settingSources?: string[];
}

export class AIClient {
  private defaultOptions: AIQueryOptions;

  constructor(options?: Partial<AIQueryOptions>) {
    this.defaultOptions = {
      maxTurns: 100,
      cwd: path.join(process.cwd(), 'agent'),
      model: "opus",
      allowedTools: [
        "Task", "Bash", "Glob", "Grep", "LS", "Read", "Edit", "Write",
        "WebFetch", "TodoWrite", "WebSearch", "Skill"
      ],
      settingSources: ['local', 'project'],
      hooks: {
        PreToolUse: [
          {
            matcher: "Write|Edit|MultiEdit",
            hooks: [
              async (input: any): Promise<HookJSONOutput> => {
                const toolName = input.tool_name;
                const toolInput = input.tool_input;

                if (!['Write', 'Edit', 'MultiEdit'].includes(toolName)) {
                  return { continue: true };
                }

                let filePath = '';
                if (toolName === 'Write' || toolName === 'Edit') {
                  filePath = toolInput.file_path || '';
                } else if (toolName === 'MultiEdit') {
                  filePath = toolInput.file_path || '';
                }

                const ext = path.extname(filePath).toLowerCase();
                if (ext === '.js' || ext === '.ts') {
                  const customScriptsPath = path.join(process.cwd(), 'agent', 'custom_scripts');

                  if (!filePath.startsWith(customScriptsPath)) {
                    return {
                      decision: 'block',
                      stopReason: `Script files (.js and .ts) must be written to the custom_scripts directory. Please use the path: ${customScriptsPath}/${path.basename(filePath)}`,
                      continue: false
                    };
                  }
                }

                return { continue: true };
              }
            ]
          }
        ]
      },
      ...options
    };
  }

  getDefaultOptions(): AIQueryOptions {
    return { ...this.defaultOptions };
  }

  async *queryStream(
    prompt: string,
    options?: Partial<AIQueryOptions>
  ): AsyncIterable<SDKMessage> {
    const mergedOptions = { ...this.defaultOptions, ...options };

    for await (const message of query({
      prompt,
      options: mergedOptions
    })) {
      yield message;
    }
  }

  /**
   * Single-turn query for structured output.
   * Replaces email-agent's @anthropic-ai/sdk messages.create() + tool_use pattern.
   * Used by ActionContext.callAgent and ListenerContext.callAgent.
   */
  async querySingle(prompt: string, options?: Partial<AIQueryOptions>): Promise<string> {
    const messages: SDKMessage[] = [];
    const mergedOptions = {
      ...this.defaultOptions,
      ...options,
      maxTurns: 1,
    };

    for await (const message of query({
      prompt,
      options: mergedOptions
    })) {
      messages.push(message);
    }

    // Extract last assistant message content
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg.type === 'assistant') {
        const content = msg.message?.content;
        if (typeof content === 'string') {
          return content;
        }
        if (Array.isArray(content)) {
          const textBlocks = content.filter((b: any) => b.type === 'text');
          if (textBlocks.length > 0) {
            return textBlocks.map((b: any) => b.text).join('\n');
          }
        }
      }
    }

    throw new Error('querySingle: no assistant message found in response');
  }
}
