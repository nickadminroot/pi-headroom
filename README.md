# @linimin/pi-headroom

A pi extension that manages **one Headroom process per Pi process** with auto-start, health polling, and Windows lifecycle management.

## One Headroom process per Pi process

Each launched Pi process automatically spawns exactly one child Headroom process. This child process:

- starts from the current Pi working directory
- serves the current Pi session
- uses the Code Graph of the current working directory
- supports `openai-codex`
- supports `opencode-go` (with both `anthropic-messages` and `openai-completions` APIs)
- provides CCR retrieval via the native Pi tool `headroom_retrieve`
- starts automatically on session start
- shuts down when Pi shuts down
- works on Windows
- listens on a random localhost port on `127.0.0.1`
- does not use Unix sockets
- does not use a global shared Headroom
- does not spawn separate processes per provider

### Architecture

```text
PowerShell #1
C:\src\project-a
└── Pi process
    └── Headroom process
        ├── Code Graph: C:\src\project-a
        ├── openai-codex
        └── opencode-go

PowerShell #2
C:\src\project-b-worktree
└── Pi process
    └── Headroom process
        ├── Code Graph: C:\src\project-b-worktree
        ├── openai-codex
        └── opencode-go
```

## Quickstart

```bash
# 1) Install Headroom
# Windows:
irm https://raw.githubusercontent.com/chopratejas/headroom/main/scripts/install.ps1 | iex

# macOS/Linux:
curl -fsSL https://raw.githubusercontent.com/chopratejas/headroom/main/scripts/install.sh | bash

# 2) Install this pi package
pi install npm:@linimin/pi-headroom
```

Then open pi and run:

```text
/reload
/model
/headroom-status
```

## What this extension does

When you launch Pi:

1. The extension starts a Headroom child process from your current working directory
2. Headroom builds a Code Graph for that directory
3. The first request waits for Headroom to be ready (may take ~15 seconds for Code Graph)
4. Requests are routed through the local Headroom proxy
5. When Pi closes, Headroom is terminated automatically

## Provider support

### OpenAI Codex

- Routes through `http://127.0.0.1:<port>/backend-api`
- Uses Pi's standard Codex OAuth flow
- Streaming works out of the box

### OpenCode Go

- Anthropic models: routes through `http://127.0.0.1:<port>`
- OpenAI models: routes through `http://127.0.0.1:<port>/v1`
- Both use a single Headroom process (no restart on provider switch)

### Other providers

All existing providers (OpenAI, Anthropic, Google, xAI, etc.) continue to work through the Headroom proxy.

## Commands

| Command | Description |
|---------|-------------|
| `/headroom-status` | Show Headroom process status, port, PID, and log path |
| `/headroom-restart` | Stop and restart Headroom for the current workspace |
| `/headroom-stop` | Stop the current Headroom process (auto-restarts on next request) |
| `/headroom-log` | Show the path to the Headroom log file |

## Environment variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PI_HEADROOM_COMMAND` | Path to Headroom executable | `headroom` (from PATH) |
| `PI_HEADROOM_FAIL_OPEN` | If `1`, allow requests without Headroom | `false` |
| `PI_HEADROOM_USER_ID` | Override user ID sent to Headroom | `USERNAME` env |
| `PI_HEADROOM_PROJECT_ID` | Optional project ID for Code Graph | (none) |
| `PI_HEADROOM_OPENCODE_GO_UPSTREAM` | OpenCode Go upstream URL | `https://opencode.ai/zen/go` |

## Windows notes

- Supports `.exe` and `.cmd` launchers
- Supports paths with spaces and Cyrillic characters
- Process tree is terminated via `taskkill /T /F`
- Orphaned Headroom processes are cleaned up on startup

## How startup works

1. On `session_start`, Headroom starts warming up (non-blocking)
2. On `before_agent_start`, the extension waits for Headroom health readiness
3. Once ready, provider routing is applied
4. The request is sent through the Headroom proxy

If Headroom takes more than a second to start, the user sees a notification.

## Two Pi sessions in one folder

This is supported. Each Pi gets its own:

- Runtime ID
- Port
- Headroom PID
- Process lifecycle

They do not interfere with each other.

## License

MIT
