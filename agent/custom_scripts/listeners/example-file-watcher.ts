// agent/custom_scripts/listeners/example-file-watcher.ts
import type {
  ListenerConfig,
  FileChangeEventData,
  ListenerContext,
  ListenerResult
} from "../types";

/**
 * 示例 Listener：监听 codebase 文件变更，使用 AI 分析变更意图
 */
export const config: ListenerConfig = {
  id: "example_file_watcher",
  name: "文件变更分析",
  description: "监听 codebase 文件变更，使用 subagent 分析变更内容并通知",
  enabled: false, // 改为 true 以启用
  event: "file_changed"
};

export async function handler(
  data: FileChangeEventData,
  context: ListenerContext
): Promise<ListenerResult> {
  const actions: string[] = [];

  context.log(
    `检测到文件变更: ${data.filePath} (${data.event})`,
    "info"
  );

  // 使用 subagent 分析文件变更
  const analysis = await context.callAgent<{
    summary: string;
    impact: "high" | "medium" | "low";
    suggestion: string;
  }>({
    prompt: `分析以下文件变更事件：

文件路径: ${data.filePath}
变更类型: ${data.event}
Codebase: ${data.codebaseId}
时间: ${data.timestamp}

请简要分析这个文件变更可能的影响范围和建议。`,
    model: "haiku"
  });

  // 高影响变更通知用户
  if (analysis.impact === "high") {
    await context.notify(
      `⚠️ 重要文件变更: ${data.filePath}\n${analysis.summary}`,
      { priority: "high", type: "warning" }
    );
    actions.push("notified");
  }

  return {
    executed: true,
    reason: analysis.summary,
    actions
  };
}
