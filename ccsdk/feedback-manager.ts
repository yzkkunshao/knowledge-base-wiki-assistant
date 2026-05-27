import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join, resolve, sep } from "path";

export class FeedbackManager {
  private mountPath: string;

  constructor(mountPath: string) {
    this.mountPath = resolve(mountPath);
  }

  private validatePath(relativePath: string): string {
    const resolved = resolve(this.mountPath, relativePath);
    if (!resolved.startsWith(this.mountPath + sep) && resolved !== this.mountPath) {
      throw new Error(`路径越界: ${relativePath}`);
    }
    return resolved;
  }

  writeFeedbackFile(filename: string, content: string): string {
    const feedbackDir = join(this.mountPath, "feedbacks");
    if (!existsSync(feedbackDir)) {
      mkdirSync(feedbackDir, { recursive: true });
    }
    const filePath = join(feedbackDir, filename);
    writeFileSync(filePath, content, "utf-8");
    return `feedbacks/${filename}`;
  }

  readFeedbackFile(filename: string): string {
    const filePath = this.validatePath(`feedbacks/${filename}`);
    return readFileSync(filePath, "utf-8");
  }

  updateFeedbackFile(filename: string, content: string): void {
    const filePath = this.validatePath(`feedbacks/${filename}`);
    writeFileSync(filePath, content, "utf-8");
  }
}
