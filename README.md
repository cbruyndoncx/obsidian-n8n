# obsidian-n8n

Manage n8n workflows from Obsidian — bidirectional sync, embedded canvas, and AI-assisted editing. Desktop only.

## Features

- **Bidirectional sync** — Pull workflows from n8n as JSON files in your vault; push local edits back. Powered by `@n8n-as-code/sync` with 3-way merge and conflict detection.
- **Workflow list sidebar** — See all workflows with colored status dots (synced, modified, conflict). Right-click for push/pull/resolve actions.
- **Embedded canvas** — Open the n8n visual editor in an Obsidian pane via a local proxy (strips iframe restrictions, manages cookies/WebSocket).
- **Real-time watch** — Auto-sync on file changes and remote polling.
- **AI context generation** — Generate `AGENTS.md` and node schemas via `@n8n-as-code/skills` (optional dependency).
- **Conflict resolution** — Modal prompts when local and remote changes collide.

## Installation

### Via BRAT (recommended)

1. Install the [BRAT plugin](https://github.com/TfTHacker/obsidian42-brat)
2. Add this repo: `EtienneLescot/obsidian-n8n`
3. Enable the plugin in Settings → Community Plugins

### Manual

1. Clone this repo into your vault's `.obsidian/plugins/obsidian-n8n/`
2. `npm install && npm run build`
3. Enable in Obsidian settings

## Setup

1. Open Settings → **n8n Workflow Manager**
2. Enter your n8n **Host URL** (e.g. `http://localhost:5678`)
3. Enter your **API Key** (Settings → API in n8n)
4. Click **Test Connection** to verify
5. Click **Fetch Projects** and select a project
6. Set your **Sync Folder** (default: `n8n-workflows`)
7. Enable **Auto-start Watch** for real-time sync

## Commands

| Command | Description |
|---------|-------------|
| `n8n: Open workflow list` | Open the sidebar workflow list |
| `n8n: Pull all workflows from n8n` | Download all remote workflows |
| `n8n: Push all workflows to n8n` | Upload all local changes |
| `n8n: Start real-time sync` | Watch for local and remote changes |
| `n8n: Stop real-time sync` | Stop the file/poll watcher |
| `n8n: Open workflow canvas` | Open n8n visual editor in a tab |
| `n8n: Generate AI context files` | Generate AGENTS.md (requires @n8n-as-code/skills) |

## Workflow Status Indicators

| Color | Status |
|-------|--------|
| 🟢 Green | In sync |
| 🟡 Yellow | Modified locally |
| 🔵 Blue | Modified remotely |
| 🔴 Red | Conflict / Deleted |
| 🟠 Orange | Local only (new) |
| 🟣 Purple | Remote only (not pulled) |

## MCP Integration

This plugin does not bundle an MCP server. For AI-assisted workflow editing via MCP, set up an external server:

- [czlonkowski/n8n-mcp](https://github.com/czlonkowski/n8n-mcp) — n8n MCP server
- [salacoste/mcp-n8n-workflow-builder](https://github.com/salacoste/mcp-n8n-workflow-builder) — Workflow builder MCP

Configure these in your AI tool of choice (Claude Desktop, etc.) and point them at the same n8n instance.

## Development

```bash
npm install
npm run dev    # Watch mode with sourcemaps
npm run build  # Production build
```

The build bundles `@n8n-as-code/sync` from source via esbuild. The sync package must be available at `../EtienneLescot__n8n-as-code/packages/sync/`.

## Security

- API key is stored in `.obsidian/plugins/obsidian-n8n/data.json` (local only, never synced)
- Proxy runs on localhost only
- Proxy cookies stored as JSON files in the plugin directory
- Desktop only — no mobile support (requires Node.js fs and http)

## License

MIT
