# Yuri: The Agentic Assistant

Yuri is a Discord bot and agentic assistant built on **Bun** and TypeScript, using **Vercel AI SDK (`ToolLoopAgent`)** for ReAct-style agentic reasoning, tool execution, and Model Context Protocol (MCP) integration.

---

## Features

- **Agentic Chat**: A conversational `ToolLoopAgent` powered by OpenAI-compatible endpoints (via `@ai-sdk/openai-compatible`), with automatic reasoning-field stripping, bounded TTL/LRU conversation memory, and streaming support.
- **Extensible Tools & MCP**:
  - `current_time`: Retrieves the current date and time with configurable timezones and locales.
  - **MCP Manager (`mcp.toml`)**: Connects to external MCP servers via `stdio`, `sse`, or Streamable `http` with automatic reconnection and bridges their tools directly into the agent `ToolSet`.
- **Discord UX**:
  - Markdown-aware paragraph and fenced code block chunking (`buildMessageChunks`) for Discord's 2000-character limit.
  - Direct-reply continuity, continuous typing indicator heartbeat, per-channel reply serialization, and graceful fallback when a referenced message is deleted.
- **Discord Commands**:
  - `/now`: Displays the current server time.
  - `/user_id`: Returns the user's Discord username and unique Snowflake ID.
  - `/shell_command`: Runs shell commands directly from Discord (secured strictly to `DISCORD_BOT_OWNER_ID`).
- **LowDB Persistence**: Tracks last startup details and manages slash command synchronization using a local JSON database.
- **Bun Native Runtime & Docker**: Runs TypeScript directly with zero build step (`bun app.ts`) and ships with an `oven/bun:alpine` non-privileged container image.

---

## Project Structure

```text
├── app.ts                 # Main entry point (loads env, starts DB & MCP, registers triggers)
├── mcp.sample.toml        # Sample MCP server configuration
├── tsconfig.json          # TypeScript compiler configuration
├── Dockerfile             # Production Bun container setup
├── src/
│   ├── agents/            # Vercel AI SDK ToolLoopAgent, helpers, and tools
│   │   ├── yuri.ts        # ToolLoopAgent factory
│   │   ├── helpers.ts     # ConversationStore (TTL/LRU), reasoning sanitizer, ToolSet builder
│   │   └── tools/         # Built-in tools (time) and MCP manager/bridger
│   ├── clients/           # Client abstractions (Discord, OpenAI-compatible AI, LowDB)
│   ├── commands/          # Discord slash commands definitions (/now, /user_id, /shell_command)
│   ├── triggers/          # Discord event listeners (ClientReady, MessageCreate, etc.)
│   └── utils/             # Shared utilities (markdown-aware message chunking)
├── tests/                 # Unit tests (bun test)
└── web/
    └── index.html         # Minimal web landing page template
```

---

## Prerequisites

- **Bun** v1.3 or higher
- **Discord Developer App** (Bot Token and Application ID)
- **OpenAI API Key** (or compatible OpenAI-format endpoint)

---

## Setup & Installation

### 1. Clone the repository and install dependencies

```bash
git clone <repository-url>
cd yuri
bun install
```

### 2. Configure Environment Variables

Copy `.env.sample` to `.env` and fill in your configurations:

```bash
cp .env.sample .env
```

| Variable Name | Required | Description |
| --- | --- | --- |
| `OPENAI_API_KEY` | Yes | Your OpenAI API key or compatible credential. |
| `OPENAI_CHAT_MODEL` | Yes | Chat model identifier (e.g., `gpt-4o`, `auto`). |
| `SYSTEM_PROMPT` | Yes | System instructions defining Yuri's behavior. |
| `OPENAI_BASE_URL` | No | Custom API base URL if using a proxy or custom LLM provider. |
| `OPENAI_TEMPERATURE` | No | Sampling temperature override. |
| `AGENT_MAX_STEPS` | No | Maximum tool-loop steps per turn (Default: `10`). |
| `AGENT_TIMEOUT_MS` | No | Per-turn abort timeout in milliseconds (Default: `60000`). |
| `AGENT_MAX_CHANNELS` | No | Maximum channels retained in memory (Default: `500`). |
| `AGENT_CONVERSATION_TTL_MS` | No | In-memory conversation TTL in ms (Default: `7200000`). |
| `DISCORD_APP_ID` | Yes | Your Discord Developer application client ID. |
| `DISCORD_BOT_TOKEN` | Yes | Your Discord bot user token. |
| `DISCORD_BOT_OWNER_ID` | Yes | Discord User ID of the bot owner for restart alerts and `/shell_command`. |
| `LOWDB_FILENAME` | No | Custom path/name for LowDB state storage (Default: `state.json`). |
| `MCP_CONFIG_PATH` | No | Path to MCP server TOML config (Default: `mcp.toml`). |

---

## Running the Application

### Development Mode

```bash
bun run dev
```

### Production Run

```bash
bun start
```

### Tests & Linting

```bash
bun test             # Run unit tests
bun run lint:es      # Check TS files with ESLint
bun run lint:es:fix  # Auto-fix ESLint issues
```

---

## Docker Deployment

```bash
docker build -t yuri-bot .
docker run -d \
  --name yuri-assistant \
  --env-file .env \
  -v $(pwd)/state.json:/workplace/state.json \
  yuri-bot
```

---

## Security Notice

The Discord command `/shell_command` allows running arbitrary terminal commands on the host machine.

- This command is **restricted exclusively** to the user ID matched in `DISCORD_BOT_OWNER_ID`.
- Ensure `DISCORD_BOT_OWNER_ID` is set correctly and never shared.
- When running in production, run Yuri inside a sandboxed container (such as the provided Docker setup) to limit host system access.
