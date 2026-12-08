<p align="center">
  <img src="assets/logo.svg" width="72" alt="Tinking logo" />
</p>

<h1 align="center">Tinking</h1>

<p align="center">
  <strong>Think spatially. Wire deterministically. Dispatch any AI.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/version-0.6.0-1d4ed8.svg" alt="Version 0.6.0" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg" alt="Node >= 20" />
  <img src="https://img.shields.io/badge/MCP-SEP--1865%20MCP%20App-6f42c1.svg" alt="MCP + SEP-1865 MCP App" />
  <img src="https://img.shields.io/badge/scale-50k%2B%20cards%20%40%2060%20FPS-0e8a16.svg" alt="50k+ cards @ 60 FPS" />
</p>

**Tinking** is a warm, plain-text spatial thinking canvas with a deterministic and agentic workflow runtime built in — shipped as a harness-agnostic **MCP server + interactive MCP App** and a standalone local web desk.

Drop notes, tables, safe compute pipelines, shell terminals, rich media/links, live editorial `/chat` windows, and self-running AI cards onto one shared **Field** (`~/.tinking`) that stays live across **Google Antigravity**, **Claude Code**, **Cursor**, **Codex**, **Gemini CLI**, **Windsurf**, **Claude Desktop**, and your browser.

---

## Table of Contents

- [What is Tinking?](#what-is-tinking)
- [Quickstart](#quickstart)
- [The Card Commands](#the-card-commands)
- [Boxes, Typed Wires & Rich Media](#boxes-typed-wires--rich-media)
- [Multi-Harness Installation](#multi-harness-installation)
- [Security, Trust & Cost Guardrails](#security-trust--cost-guardrails)
- [CLI Reference](#cli-reference)
- [MCP Tool Surface](#mcp-tool-surface)
- [Architecture](#architecture)
- [Benchmarks & Tests](#benchmarks--tests)
- [Contributing & License](#contributing--license)

---

## What is Tinking?

Most AI tools trap your work in linear chat threads or opaque node editors. **Tinking** keeps every artifact as readable plain text on a tactile 2D desk while giving every card real execution semantics:

- **Plain-Text Spatial Cards**: A card's first line determines its behavior (`/data`, `/compute`, `?`, `/sh`, `/chat`, `/claude`, `/ask`, `∴`, or plain notes). Everything persists in human-readable `.field.json`.
- **Self-Running Dirty-Cone Reactivity**: Editing an upstream card immediately recomputes only its forward reachable subgraph. Sibling pipelines stay untouched; downstream AI cards flip to `STALE` until you click `Re-run ▸` (or auto-update across armed `watch ⟳` wires).
- **Live Editorial `/chat` Cards**: Drop a `/chat` card (`+ Chat` or `C`) to mint a fresh isolated session at `$0` spend. Wire `/data` or Boxes **in** as live context (with automatic context-delta injection on Turn 2+), wire `/compute` or `?` **out** to react to every reply, and use one-click **`Copy`** or **`Drop as Card ↗`** on any response.
- **Infinite-Scale 60/120 FPS Dual-Tier Virtualized Canvas**: Powered by a 512px 2D uniform spatial hash index (`ClientSpatialIndex`), retained incremental DOM mounting (`0` off-screen DOM nodes), a batched HTML5 `<canvas>` galaxy renderer down to `1.2%` zoom (`<= 6` card fill batches + `<= 7` wire stroke batches per frame), `O(1 + deg)` single-card drag updates, and `< 1 KB` `FieldSyncDelta` sync acks — handling **50,000+ cards and 50,000+ wires** on one Field with zero FPS drop.
- **Multi-Harness Shared `~/.tinking` Desk**: Antigravity, Claude Code, Cursor, Codex, and `tinking web` read and write the exact same `~/.tinking` directory with cross-process advisory lockfiles, monotonic revisions, live presence chips (`field_agents`), and atomic `field_claim_step` mutual exclusion.
- **SHA-256 `Proposal -> Adopt` Trust**: Agent-authored actionable cards and wires enter as **Proposals** (`blocked_trust`) and never execute until a human reviews and clicks **Adopt** / **Arm**. Editing an adopted card or wire endpoint automatically disarms it.

---

## Quickstart

```bash
git clone https://github.com/bushibuilds/tinking.git
cd tinking
npm install && npm run build
```

Launch the standalone local spatial desk in your browser (`http://127.0.0.1:7420`):

```bash
node bin/tinking.mjs web
```

Or link the `tinking` binary globally and install into all your AI harnesses in one command:

```bash
npm link
tinking install all
```

---

## The Card Commands

| Syntax (Line 1) | Kind | Behavior |
| --- | --- | --- |
| plain text | `idea` | Notes, `[ ]` / `[x]` checklists, `[[tags]]`, `@mentions`, `∴ Why::notes`, attached media & unfurled links |
| `/data` (`(shallow)` or `file:<relPath>`) | `data` | Parses inline JSON, CSV, Markdown tables, attached data files, or workspace-scoped files |
| `/compute <pipeline>` or ```` ```compute ```` | `compute` | Safe, zero-`eval` pipeline: `filter`, `sort`, `pick`, `map`, `dedupe`, `group`, `sum`, `avg`, `min`, `max`, `count`, `limit`, `template`, `calc` |
| `? <expr>` or `/if <expr>` | `condition` | Evaluates predicate; routes upstream value to `yes` or `no` wires and skips the other branch |
| `/sh <cmd>` or `/term <cmd>` | `shell` | Runs a shell command with upstream output on `stdin` and `FIELD_INPUT`; supports zoom-out LOD & Focus Mode |
| `/chat [harness=claude model=sonnet effort=medium] Optional Title` | `chat` | Live editorial AI chat window on the canvas: fresh session on drop (`$0` spend), full safe Markdown, `Copy` & `Drop as Card ↗`, bidirectional wiring IN & OUT |
| `/ai [model=... effort=... role=... sees=...] <instruction>` (or `/agent`, `/claude`, `/codex`, `/agy`) | `agent` | Self-running reactive card with per-harness model/effort validation, multi-turn `---` / `> follow-up` session resume, and live receipt bar. A role is an option: `/ai [role=reviewer] Triage these` |
| `/ask <question>` | `ask` | Structured decision card with clickable options on the canvas |
| `∴ ...` | `result` | Materialized output card produced by terminal workflow steps |

`src/engine/commands.ts` is the one list of slash commands. Any other `/word` (a typo like `/comput`, or `/reviewer`) is a plain note that never runs; the card shows the closest real command.

**What an AI card sees.** First match wins: `[sees=none|wired|box|field]`; an incoming `context` wire (only what is wired); the box the card sits in; otherwise the whole Field. Box and Field cards go in nearest first, owner cards as trusted context and unadopted agent cards as untrusted data, within the 800 / 32,000 character limits ("N more cards not shown" when cut). Flow input is always included. Reading the box or Field never marks the card stale and never starts a run.

**Compute and conditions** with nothing wired in show "No input. Wire a data card into this one." and stay idle (a `/compute calc ...` needs no input). Unknown steps, unknown columns, bad expressions and division by zero show as plain sentences on the card with status error.

### Copy-Paste Card Examples

```text
/data
service,latency_ms,errors
auth,42,0
checkout,310,14
search,185,7
```

```text
/compute filter errors > 5 | sort -latency_ms | pick service,latency_ms,errors
```

```text
? count > 0
```

```text
/chat [harness=claude model=sonnet effort=medium] Incident Triage
Summarize the failing services wired into this card and propose a rollback plan.
```

```text
/claude [model=haiku effort=low]
Draft a 2-bullet status update from the wired table.
---
> Tighten it for an executive Slack post.
```

```text
/sh node -v && uname -srm
```

```text
/ask Which deployment region should we drain first?
1. us-east-1
2. eu-west-1
3. Hold and monitor
```

---

## Boxes, Typed Wires & Rich Media

- **Spatial Boxes**: Draw a Box (`+ Box`) around cards to group them by geometry. Dragging a Box header moves its members together without kidnapping bystanders. Boxes auto-pack and auto-expand to keep **zero pairwise overlap**. A `context` wire from a Box supplies only human-authored or adopted cards inside that Box as **Trusted Context**.
- **Typed Wires**:
  - `flow` — passes output downstream (marks already-ran downstream AI cards `STALE` on upstream change)
  - `context` — attaches reference cards or Boxes without triggering execution
  - `watch ⟳` — reactive trigger that auto-dispatches downstream cards when upstream changes (bounded by epoch budgets)
  - `dep` — blocks downstream execution until every `[ ]` checkbox upstream is `[x]`
  - `yes` / `no` — conditional branches out of `?` cards
  - `loop ↻` — repeats a subgraph with `max:N` (clamped `1..8`) and `until: <cond>` (e.g. `max:3 until: contains("APPROVED")`)
- **Wire Settings Inspector (`⇄ Reverse` & `Delete`)**: Click any wire curve or badge pill on the canvas to highlight it and open its floating inspector — view the live `From → To` route and arm status, switch Wire Type chips with inline behavior descriptions, edit edge/loop rules, **reverse direction** (`⇄ Reverse` or `R`), or **delete** (`Delete` / `Backspace`).
- **Rich Media & Link Unfurling**: Drag-and-drop images, videos, PDFs, or documents onto the canvas, paste URLs (`Cmd+V`), or call `field_add_link` / `field_attach_file`. Public URLs are SSRF-guarded and unfurled with cached thumbnails; video assets stream via HTTP `206 Partial Content` byte ranges in web mode and CSP-safe `blob:` URLs in MCP App mode; attached document `textExcerpt`s flow directly into `/compute` and AI prompts, and an AI card sees the pictures (and, on Claude Code, reads the PDFs) on the cards in its scope.

---

## Multi-Harness Installation

Every harness installed via `tinking install` shares **`~/.tinking`** (override with `$TINKING_HOME`, `$TINKING_DATA_DIR`, or `--data-dir`):

| Harness | Command | What it does |
| --- | --- | --- |
| **Antigravity** | `tinking install antigravity` | Installs self-contained plugin at `~/.gemini/config/plugins/tinking/` (MCP App UI, Side Pane `+` & Global Sidebar entrypoints, `skills/tinking/SKILL.md`, `rules/AGENTS.md`) and live-refreshes MCP |
| **Claude Code** | `tinking install claude-code` | Merges `tinking` (`--harness=claude-code`) into `.mcp.json` |
| **Cursor** | `tinking install cursor` | Merges `tinking` (`--harness=cursor`) into `.cursor/mcp.json` |
| **Codex** | `tinking install codex` | Prints the `[mcp_servers.tinking]` TOML snippet for `~/.codex/config.toml` |
| **Gemini CLI** | `tinking install gemini-cli` | Prints the `mcpServers` snippet for `~/.gemini/settings.json` |
| **Windsurf** | `tinking install windsurf` | Prints the `mcpServers` snippet for `~/.codeium/windsurf/mcp_config.json` |
| **Claude Desktop** | `tinking install claude-desktop` | Prints the `mcpServers` snippet for `claude_desktop_config.json` |
| **All** | `tinking install all` | Installs Antigravity, Claude Code, Cursor, and prints snippets for the rest |

Add `--print` to preview any generated configuration without writing files.

---

## Security, Trust & Cost Guardrails

- **Proposal -> Adopt Boundary**: Model tool writes (`field_put_card`, `field_batch`, `field_wire`) are stamped `agent:<harness>` and can never spoof `"user"`. Actionable cards (including `/chat` and `/sh`) and executable wires stay `blocked_trust` until adopted/armed with SHA-256 tamper checks.
- **Human-Only Chat Spend**: `chat_send`, `chat_drop_card`, `chat_clear`, `follow_up`, `run_card`, `cancel_card`, and `app_adopt_and_arm` live strictly on `visibility: ["app"]` tools hidden from external models.
- **`$0` Pre-Spawn Model & Effort Validation**: Unknown harness, misspelled model, or unsupported effort levels immediately set `status = "error"` with a visible card banner and spawn **0** subprocesses.
- **Concurrency, Budgets & Kill Switch**: Per-field concurrency cap (`MAX_CONCURRENT_DISPATCHES = 2`), watch/cron epoch budgets (`MAX_WATCH_DISPATCHES_PER_EPOCH = 4`), per-card `Stop ■` cancellation (exact child PID `SIGTERM` -> `SIGKILL`), and a top-bar `Auto: LIVE / PAUSED` master switch.
- **Zero `eval` & Hardened I/O**: Custom recursive-descent expression evaluator with prototype-chain blocking (`__proto__`, `constructor`, `prototype`), `spawn(bin, args, { shell: false })`, `realpathSync` workspace confinement for `/data file:` and `assets/`, SSRF-hardened URL unfurling (blocking private/loopback/link-local/IPv6-mapped IPs across DNS and manual redirects), zero-XSS Markdown rendering, and strict `default-src 'none'` MCP App CSP.

---

## CLI Reference

```bash
# Start the MCP stdio server (default command)
tinking [mcp] [--data-dir ~/.tinking] [--harness antigravity] [--agent-name "Google Antigravity"]

# Install into one or all supported AI harnesses
tinking install [antigravity|claude-code|cursor|windsurf|claude-desktop|gemini-cli|codex|all] [--print] [--data-dir <dir>]

# Launch the standalone local web canvas (127.0.0.1, live SSE + /assets byte-range streaming)
tinking web [--port 7420] [--data-dir ~/.tinking]

# Seed the starter showcase field
tinking demo [--field main] [--data-dir ~/.tinking]

# Execute a field directly from your terminal
tinking run [--field main] [--data-dir ~/.tinking] [--adopt-all]
```

---

## MCP Tool Surface

- **Model tools (19):** `field_open`, `field_read`, `field_put_card`, `field_put_box`, `field_wire`, `field_batch`, `field_tidy`, `field_run`, `field_claim_step`, `field_complete_step`, `field_ask`, `field_undo`, `field_redo`, `field_list`, `field_duplicate`, `field_search`, `field_add_link`, `field_attach_file`, `field_agents`.
- **`app_sync` actions** include `redo`, `rename_field`, `duplicate_field`, `delete_field`, `search`, `answer_ask` (with `answer`, or `text` for an `/ask` with no options), `load_demo` (`asNewField: true` creates `demo`, `demo-2`, ...) and `set_box`. Snapshots carry `canRedo`, `fieldTitles` and `costUsd`.
- **App-only UI tools (`visibility: ["app"]`, 6):** `app_sync`, `app_adopt_and_arm`, `app_run_ui`, `app_upload_asset`, `app_get_asset`, `app_unfurl`.
- **MCP App resource:** `ui://tinking/canvas.html` (`text/html;profile=mcp-app`, single self-contained HTML bundle).

---

## Architecture

```text
src/
├── constants.ts         # Brand, version (v0.6.0), limits, and default dimensions
├── types.ts             # FieldDocument IR, FieldSyncDelta, card/wire/chat/harness types
├── engine/
│   ├── parser.ts        # 9-primitive plain-text card parser with 65k-entry LRU memoization
│   ├── expr.ts          # Zero-eval recursive-descent expression & predicate evaluator
│   ├── compute.ts       # /data loader (JSON/CSV/MD/file) & /compute pipeline operators
│   ├── hash.ts          # SHA-256 Proposal -> Adopt, LRU hash cache & O(N+W) DocLookupIndex
│   ├── media.ts         # Content-addressed asset store & SSRF-guarded link unfurling
│   ├── presence.ts      # Multi-harness atomic presence heartbeats
│   ├── spatial.ts       # 512px SpatialHashGrid, Box packing, O(1) local de-overlap & Kahn layout
│   ├── harnesses.ts     # TTL-cached per-harness capability registry & $0 config validator
│   ├── supervisor.ts    # Concurrency queue, session create/resume & exact-PID cancel
│   └── runtime.ts       # FieldStore, statSync doc cache, wave engine & CoW dirty-cone reactivity
├── mcp/
│   ├── server.ts        # MCP stdio server (15 model tools, 6 app-only tools, <1KB FieldSyncDelta)
│   └── web.ts           # 127.0.0.1 HTTP + revision-tagged SSE server + /assets HTTP 206 streaming
├── cli/
│   ├── index.ts         # Single-binary CLI (mcp, install, web, demo, run)
│   └── install.ts       # Harness-agnostic installer & Antigravity plugin bundler
└── ui/
    ├── template.html    # Tactile light/dark desk CSS, editorial /chat & Wire Settings Inspector
    ├── spatial-index.ts # 512px 46-bit uniform spatial grid, O(1) maps & Bezier wire hit-testing
    ├── macro-canvas.ts  # Batched 2D <canvas> galaxy renderer (MIN_ZOOM = 0.012, <=13 draw calls)
    ├── transport.ts     # Dual SEP-1865 MCP App & HTTP/SSE revision-aware delta bridge
    ├── render.ts        # Retained incremental DOM virtualizer & zero-XSS Markdown formatter
    └── app.ts           # rAF-coalesced pan/zoom, O(1+deg) drag, hysteresis fidget & Focus Mode
```

See [docs/SPEC.md](docs/SPEC.md) for the formal language, layout, reactive engine, infinite-scale virtualization, and security specification.

---

## Benchmarks & Tests

<p align="center">
  <img src="docs/bench/performance.svg" alt="Tinking Engine & 50,000-Card Spatial Benchmarks" width="100%" />
</p>

```bash
npm run build   # Builds dist/canvas.html (<500 KB), bin/tinking.mjs, and test bundles
npm test        # Runs all 59 tests across 15 suites (unit, security, spatial, reactive, /chat, 50k scale & MCP E2E)
node scripts/bench-plot.mjs
```

| Benchmark | Scale | Measured Performance |
| --- | --- | --- |
| **Spatial Bulk Save & Box Containment** | `30,000` cards, `20` Boxes | **`45.73 ms`** (`656,024` cards/s) |
| **Multi-Wave `/compute` + `?` DAG** | `10,000` rows, `4` waves | **`50.44 ms`** (`198,255` rows/s) |
| **Viewport Pan / Zoom Spatial Query** | `50,000` cards + `50,000` wires | **`0.0424 ms` / frame** (`> 23,000 FPS` spatial budget) |
| **Single-Card Drag Update (`O(1 + deg)`)** | `50,000` cards + `50,000` wires | **`0.0079 ms` / frame** (`> 126,000 FPS` drag budget) |
| **Card + Cubic-Bezier Wire Hit-Test** | `50,000` cards + `50,000` wires | **`0.19 ms`** (`O(1)` cell lookup) |
| **Warm `FieldStore.enrich` (`O(N + W)`)** | `25,000` cards + `25,000` wires | **`18.7 ms`** (`> 150×` faster than `O(W × N)`) |
| **`move_card` HTTP Sync (`FieldSyncDelta`)** | `10,000` cards + `9,975` wires | **`862 bytes`** (`~8,700×` smaller than full snapshot) |

---

## Contributing & License

Issues and pull requests are welcome at [github.com/bushibuilds/tinking](https://github.com/bushibuilds/tinking). Please run `npx tsc --noEmit && npm test` before submitting changes.

Released under the [MIT License](LICENSE).
