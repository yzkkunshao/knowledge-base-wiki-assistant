// agent/custom_scripts/listeners/example-status-watcher.ts
import type {
  ListenerConfig,
  ProjectStatusChangeEventData,
  ListenerContext,
  ListenerResult
} from "../types";

/**
 * 示例 Listener：监听项目状态切换，在 releasing 时自动触发文档生成
 */
export const config: ListenerConfig = {
  id: "example_status_watcher",
  name: "项目状态变更分析",
  description: "监听项目三态状态机切换，在 releasing 时自动生成发布文档",
  enabled: false, // 改为 true 以启用
  event: "project_status_changed"
};

export async function handler(
  data: ProjectStatusChangeEventData,
  context: ListenerContext
): Promise<ListenerResult> {
  const actions: string[] = [];

  context.log(
    `项目状态变更: ${data.projectName} ${data.previousStatus} → ${data.currentStatus}`,
    "info"
  );

  // 进入 testing 阶段时通知团队
  if (data.currentStatus === "testing") {
    await context.notify(
      `🧪 项目 ${data.projectName} 进入测试阶段`,
      { priority: "normal", type: "info" }
    );
    actions.push("notified_testing");
  }

  // 进入 released 阶段时生成发布摘要
  if (data.currentStatus === "released") {
    const releaseSummary = await context.callAgent<{
      version: string;
      highlights: string[];
      breakingChanges: string[];
    }>({
      prompt: `项目 ${data.projectName} 已发布。请生成一份简洁的发布摘要，包含：
1. 推测版本号
2. 主要亮点（3-5 点）
3. 破坏性变更（如有）

用 JSON 格式输出。`,
      model: "sonnet"
    });

    await context.notify(
      `🎉 项目 ${data.projectName} 已发布！\n` +
      releaseSummary.highlights.map((h: string) => `• ${h}`).join("\n"),
      { priority: "high", type: "success" }
    );
    actions.push("generated_release_notes");
  }

  return {
    executed: true,
    reason: `状态切换 ${data.previousStatus} → ${data.currentStatus}`,
    actions
  };
}
