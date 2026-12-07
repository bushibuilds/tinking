# Fieldwork

**Spatial Field Programming** — a plain-text whiteboard with a deterministic and agentic workflow runtime built in, shipped as a harness-agnostic MCP server + interactive MCP App.

Map systems, data pipelines, checklists, terminal commands, and role-based agent steps on one spatial canvas. Deterministic stages (`/data`, `/compute`, `?`, `/sh`) run locally in topological waves; agent steps (`/<role>`) compile structured context from wired cards and Boxes and hand off cleanly to your host agent.

---

## Primitives

A card's first line determines what it is. Everything is plain text stored in `.field.json`.

| Syntax | Kind | What it does |
| --- | --- | --- |
| plain text | `idea` | Notes, `[ ]` / `[x]` checklists, `[[tags]]`, `@mentions`, `∴ Why::notes` |
| `/data` (optional `(shallow)` or `file:<relPath>`) | `data` | Parses inline JSON, CSV, Markdown table, or a workspace-scoped file |
| `/compute <pipeline>` or ```` ```compute ```` | `compute` | Safe, zero-`eval` pipeline: `filter`, `sort`, `pick`, `map`, `dedupe`, `group`, `sum`, `avg`, `min`, `max`, `count`, `limit`, `template`, `calc` |
| `? <expr>` or `/if <expr>` | `condition` | Evaluates predicate; routes to `yes` or `no` wires and skips the other branch |
| `/sh <cmd>` or `/term <cmd>` | `shell` | Runs a shell command with upstream output on `stdin` and `FIELD_INPUT` |
| `/<role> <instruction>` | `agent` | Compiles trusted Box context + flow input into a ready step for the host agent |
| `/ask <question>` | `ask` | Decision card with clickable options on the canvas |
| `∴ ...` | `result` | Materialized output card produced by terminal steps |

### Boxes & Typed Wires

- **Boxes** group cards spatially (by card center). Drag a card in to attach it; drag a Box header to move its members together. A `context` wire from a Box supplies only human-authored or adopted cards inside that Box as **Trusted Context**.
- **Wires**: `flow` (pass output), `context` (attach reference), `dep` (block until upstream `[ ]` items are `[x]`), `yes` / `no` (condition branches), `loop` (repeat with `max:N until:<cond>`), `watch` (reactive link).

### Trust Boundary: Proposal -> Adopt

Actionable cards and executable wires authored by an agent enter the canvas as **Proposals** (`blocked_trust`) and are never executed until a human reviews and clicks **Adopt** / **Arm** (which records a SHA-256 fingerprint of the card text or wire endpoints). Editing an adopted card or wire endpoint automatically disarms it until re-adopted.

---

## Single-Command Installation

Build once:

```bash
npm install && npm run build
```

Then install into your AI harness with one command:

| Harness | Command | What it does |
| --- | --- | --- |
| **Antigravity** | `node bin/fieldwork.mjs install antigravity` | Installs self-contained plugin at `~/.gemini/config/plugins/fieldwork/` (MCP App UI, Side Pane `+` & Global Sidebar entrypoints, skill, rules) and live-refreshes MCP |
| **Claude Code** | `node bin/fieldwork.mjs install claude-code` | Merges `fieldwork` into `.mcp.json` in the current project |
| **Cursor** | `node bin/fieldwork.mjs install cursor` | Merges `fieldwork` into `.cursor/mcp.json` |
| **Codex** | `node bin/fieldwork.mjs install codex` | Prints the `[mcp_servers.fieldwork]` TOML snippet for `~/.codex/config.toml` |
| **Gemini CLI / Windsurf / Claude Desktop** | `node bin/fieldwork.mjs install gemini-cli` (or `windsurf`, `claude-desktop`) | Prints the exact `mcpServers` JSON snippet |
| **All** | `node bin/fieldwork.mjs install all` | Installs Antigravity, Claude Code, Cursor, and prints snippets for the rest |

Add `--print` to any `install` command to preview the generated configuration without writing files.

---

## CLI Commands

```bash
# Start the MCP stdio server (default command)
node bin/fieldwork.mjs mcp [--data-dir ~/.fieldwork]

# Launch the standalone local web canvas (127.0.0.1, live SSE reload)
node bin/fieldwork.mjs web [--port 7420] [--data-dir ~/.fieldwork]

# Seed the showcase starter field
node bin/fieldwork.mjs demo [--field main] [--data-dir ~/.fieldwork]

# Run a field directly from your terminal
node bin/fieldwork.mjs run [--field main] [--data-dir ~/.fieldwork] [--adopt-all]
```

---

## MCP Tools

**Model tools:** `field_open`, `field_read`, `field_put_card`, `field_put_box`, `field_wire`, `field_batch`, `field_run`, `field_complete_step`, `field_ask`, `field_undo`.

**App-only UI tools (`visibility: ["app"]`):** `app_sync`, `app_adopt_and_arm`, `app_run_ui`.

**MCP App resource:** `ui://fieldwork/canvas.html` (`text/html;profile=mcp-app`, single self-contained HTML bundle compatible with strict `default-src 'none'` CSP).

---

## Development & Tests

```bash
npm run build   # Builds dist/canvas.html, bin/fieldwork.mjs, and test bundles
npm test        # Runs unit + end-to-end MCP stdio tests
```
