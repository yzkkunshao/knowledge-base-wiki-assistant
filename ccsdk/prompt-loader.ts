import { readFileSync } from "fs";
import { join } from "path";

export type ProjectStatus = "developing" | "testing" | "released";

const promptsDir = join(process.cwd(), "prompts");

const promptFiles: Record<ProjectStatus, string> = {
  developing: "developing.md",
  testing: "testing.md",
  released: "released.md",
};

let cachedPrompt: { status: ProjectStatus; content: string } | null = null;

export function getPromptForStatus(status: ProjectStatus): string {
  if (cachedPrompt && cachedPrompt.status === status) {
    return cachedPrompt.content;
  }

  const file = promptFiles[status];
  const content = readFileSync(join(promptsDir, file), "utf-8").trim();
  cachedPrompt = { status, content };
  return content;
}

export function invalidatePromptCache(): void {
  cachedPrompt = null;
}
