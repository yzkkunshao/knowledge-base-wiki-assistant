FROM oven/bun:1

WORKDIR /app

# Copy dependency files first for layer caching
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Copy source code
COPY . .

# Build frontend
WORKDIR /app/client
RUN bun install --frozen-lockfile && bun run build
WORKDIR /app

# codebase read-only mount point
VOLUME ["/mnt/codebases"]

# OneCLI Gateway proxy
ENV HTTPS_PROXY=http://onecli-gateway:10255
ENV PORT=3000
ENV CODEBASE_PATHS=

EXPOSE 3000
CMD ["bun", "run", "server/server.ts"]
