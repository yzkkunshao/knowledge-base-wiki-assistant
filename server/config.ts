import { createServer } from "net";

// 检测端口是否可用，不可用则 +1 重试，最多尝试 100 个端口
function findAvailablePort(startPort: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const tryPort = (port: number) => {
      if (port - startPort > 100) {
        reject(new Error(`端口 ${startPort}-${port - 1} 均被占用`));
        return;
      }
      const server = createServer();
      server.listen(port, () => {
        server.close(() => resolve(port));
      });
      server.on("error", () => {
        tryPort(port + 1);
      });
    };
    tryPort(startPort);
  });
}

export const config = {
  projectName: process.env.PROJECT_NAME ?? "未命名项目",
  mountPath: process.env.PROJECT_MOUNT_PATH ?? "/project-mount",
  projectStatus: (process.env.PROJECT_STATUS ?? "developing") as
    | "developing"
    | "testing"
    | "released",
  port: await findAvailablePort(Number(process.env.PORT ?? 3000)),
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  dbPath: process.env.DB_PATH ?? "./data/kbqa.db",
} as const;