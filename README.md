# Fieldwork

**Spatial Field Programming** — a warm, plain-text spatial desk with a deterministic and agentic workflow runtime built in, shipped as a harness-agnostic MCP server + interactive MCP App.

Map systems, data pipelines, checklists, terminal commands, rich media/links, and role-based agent steps on one live canvas shared across **Google Antigravity**, **Claude Code**, **Cursor**, **Codex**, **Gemini CLI**, and the standalone web UI.

---

## Primitives

A card's first line determines what it is. Everything is plain text stored in `.field.json`.

| Syntax | Kind | What it does |
| --- | --- | --- |
| plain text | `idea` | Notes, `[ ]` / `[x]` checklists, `[[tags]]`, `@mentions`, `∴ Why::notes`, attached media & unfurled links |
| `/data` (optional `(shallow)` or `file:<relPath>`) | `data` | Parses inline JSON, CSV, Markdown table, attached data file, or workspace-scoped file |
| `/compute <pipeline>` or ```` ```compute ```` | `compute` | Safe, zero-`eval` pipeline: `filter`, `sort`, `pick`, `map`, `dedupe`, `group`, `sum`, `avg`, `min`, `max`, `count`, `limit`, `template`, `calc` |
| `? <expr>` or `/if <expr>` | `condition` | Evaluates predicate; routes to `yes` or `no` wires and skips the other branch |
| `/sh <cmd>` or `/term <cmd>` | `shell` | Runs a shell command with upstream output on `stdin` and `FIELD_INPUT` |
| `/chat [harness=claude model=sonnet effort=medium] Optional Title` | `chat` | Live editorial AI chat window on the canvas: fresh session on drop ($0 spend), full Markdown + per-response Copy & Drop as Card, bidirectional wiring IN (subgraph context + deltas) & OUT (`lastOutput` -> downstream reactive waves); agent-authored `/chat` cards remain Proposals until human Adopt |
| `/<role> [model=... effort=...] <instruction>` | `agent` | Self-running reactive card with per-harness model/effort validation, multi-turn session resume (`---` / `> follow-up`), and live receipt bar; compiles trusted Box context, attachments, unfurled links, & flow input |
| `/ask <question>` | `ask` | Decision card with clickable options on the canvas |
| `∴ ...` | `result` | Materialized output card produced by terminal steps |

### Boxes, Typed Wires & Rich Media

- **Boxes** group cards spatially (by card center). Drag a card in to attach it; drag a Box header to move its members together. A `context` wire from a Box supplies only human-authored or adopted cards inside that Box as **Trusted Context**.
- **Wires**: `flow` (pass output), `context` (attach reference), `dep` (block until upstream `[ ]` items are `[x]`), `yes` / `no` (condition branches), `loop` (repeat with `max:N until:<cond>`), `watch` (reactive link).
- **Rich Media & Link Unfurling**: Drop images, videos, PDFs, or documents onto the canvas, paste URLs (`Cmd+V`), or call `field_add_link` / `field_attach_file`. Public URLs are SSRF-guarded and unfurled with cached thumbnails; attached document text excerpts flow directly into `/compute` and `/<role>` prompts.

### Multi-Harness Collaboration

All harnesses installed with `fieldwork install` point to the same live **`~/.fieldwork`** directory (override with `$FIELDWORK_HOME` or `--data-dir`):

- **Cross-Process Lockfiles & Monotonic Revisions**: Concurrent writes from Antigravity, Claude Code, Cursor, and `fieldwork web` are serialized atomically with zero lost updates.
- **Live Presence (`field_agents`)**: Connected harnesses publish presence heartbeats and appear as colored chips on the canvas.
- **Atomic Step Claiming (`field_claim_step`)**: Harnesses atomically claim ready `/<role>` steps before working on them so two connected agents never duplicate work, then hand off downstream waves via `field_complete_step`.

### Trust Boundary: Proposal -> Adopt

Actionable cards and executable wires authored by an agent enter the canvas as **Proposals** (`blocked_trust`) and are never executed until a human reviews and clicks **Adopt** / **Arm** (recording a SHA-256 fingerprint of the card text or wire endpoints). Editing an adopted card or wire endpoint automatically disarms it until re-adopted.

---

## Single-Command Installation

Build once:

```bash
npm install && npm run build
```

Then install into your AI harness with one command (all harnesses default to sharing `~/.fieldwork`):

| Harness | Command | What it does |
| --- | --- | --- |
| **Antigravity** | `node bin/fieldwork.mjs install antigravity` | Installs self-contained plugin at `~/.gemini/config/plugins/fieldwork/` (MCP App UI, Side Pane `+` & Global Sidebar entrypoints, skill, rules, `--harness=antigravity`) and live-refreshes MCP |
| **Claude Code** | `node bin/fieldwork.mjs install claude-code` | Merges `fieldwork` (`--harness=claude-code`) into `.mcp.json` |
| **Cursor** | `node bin/fieldwork.mjs install cursor` | Merges `fieldwork` (`--harness=cursor`) into `.cursor/mcp.json` |
| **Codex** | `node bin/fieldwork.mjs install codex` | Prints the `[mcp_servers.fieldwork]` TOML snippet for `~/.codex/config.toml` |
| **Gemini CLI / Windsurf / Claude Desktop** | `node bin/fieldwork.mjs install gemini-cli` (or `windsurf`, `claude-desktop`) | Prints the exact `mcpServers` JSON snippet |
| **All** | `node bin/fieldwork.mjs install all` | Installs Antigravity, Claude Code, Cursor, and prints snippets for the rest |

Add `--print` to any `install` command to preview the generated configuration without writing files.

---

## CLI Commands

```bash
# Start the MCP stdio server (default command)
node bin/fieldwork.mjs mcp [--data-dir ~/.fieldwork] [--harness antigravity] [--agent-name "Google Antigravity"]

# Launch the standalone local web canvas (127.0.0.1, live SSE reload + /assets byte-range streaming)
node bin/fieldwork.mjs web [--port 7420] [--data-dir ~/.fieldwork]

# Seed the showcase starter field
node bin/fieldwork.mjs demo [--field main] [--data-dir ~/.fieldwork]

# Run a field directly from your terminal
node bin/fieldwork.mjs run [--field main] [--data-dir ~/.fieldwork] [--adopt-all]
```

---

## MCP Tools

**Model tools (15):** `field_open`, `field_read`, `field_put_card`, `field_put_box`, `field_wire`, `field_batch`, `field_tidy`, `field_run`, `field_claim_step`, `field_complete_step`, `field_ask`, `field_undo`, `field_add_link`, `field_attach_file`, `field_agents`.

**App-only UI tools (`visibility: ["app"]`, 6):** `app_sync`, `app_adopt_and_arm`, `app_run_ui`, `app_upload_asset`, `app_get_asset`, `app_unfurl`.

**MCP App resource:** `ui://fieldwork/canvas.html` (`text/html;profile=mcp-app`, single self-contained HTML bundle compatible with strict `default-src 'none'` CSP).

---

## Development & Tests

```bash
npm run build   # Builds dist/canvas.html, bin/fieldwork.mjs, and test bundles
npm test        # Runs unit + media/unfurl + multi-harness concurrency + MCP stdio E2E tests
```
