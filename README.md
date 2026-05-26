# Knowledge Base QA

An AI-powered knowledge base Q&A system using Claude Agent SDK. Mount your codebases and documentation, then ask questions about architecture, implementation details, or documentation content through a three-panel chat interface.

## Quick Start

```bash
# Clone and install
cd knowledge-base-qa
bun install

# Configure codebase paths
echo "CODEBASE_PATHS=/path/to/your/project" > .env
echo "ANTHROPIC_API_KEY=your-key" >> .env

# Build frontend
cd client && bun run build && cd ..

# Start server
bun run dev
```

Open http://localhost:3000

## Architecture

- **Main Agent** (`agent/CLAUDE.MD`): Routes user questions to specialized subagents
- **codebase-explorer**: Analyzes source code architecture, traces implementations
- **doc-analyzer**: Reads and cross-references documentation
- **Action/Listener**: Template-based reusable operations and file-change listeners

## Tech Stack

- **Runtime**: Bun
- **HTTP**: Hono
- **Frontend**: React + Jotai
- **AI**: @anthropic-ai/claude-agent-sdk
- **Database**: bun:sqlite
- **Sandbox**: Docker
- **API Protection**: OneCLI Gateway

## Docker

```bash
docker compose up -d
```

## License

MIT — Demo application by Anthropic
