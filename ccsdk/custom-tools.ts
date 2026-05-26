// ccsdk/custom-tools.ts
// Minimal MCP tools for knowledge-base-qa.
// File operations (Read, Grep, Glob, Bash) are handled by SDK built-in tools.
// This file exists for future domain-specific tools (e.g., code-indexer).

import { tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

export const customServer = createSdkMcpServer({
  name: "knowledge-base",
  version: "1.0.0",
  tools: [
    // Domain-specific tools can be added here.
    // File operations should NOT be added — subagents use SDK built-in tools:
    //   Read, Grep, Glob, Bash, LS, WebSearch, WebFetch
  ]
});
