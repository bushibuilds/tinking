<p align="center">
  <img src="assets/logo.svg" width="72" alt="Tinking logo" />
</p>

<h1 align="center">Tinking</h1>

<p align="center">
  <strong>Think spatially. Wire deterministically. Dispatch any AI.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/version-0.8.1-1d4ed8.svg" alt="Version 0.8.1" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg" alt="Node >= 20" />
  <img src="https://img.shields.io/badge/MCP-SEP--1865%20MCP%20App-6f42c1.svg" alt="MCP + SEP-1865 MCP App" />
  <img src="https://img.shields.io/badge/scale-50k%2B%20Tinks%20%40%2060%20FPS-0e8a16.svg" alt="50k+ Tinks @ 60 FPS" />
</p>

**Tinking** is a warm, plain-text spatial thinking canvas with a deterministic and agentic workflow runtime built in — shipped as a harness-agnostic **MCP server + interactive MCP App** and a standalone local web desk.

Drop plain-text **Tinks**, spreadsheet/CSV `/data` tables, voice notes with waveforms & AI-readable transcripts, native social post & academic citation cards, inline PDFs with pull-out page quotes, spinning 3D `.glb` models, freehand sketches, `[[field:...]]` board portals, LaTeX math, syntax-highlighted code & GitHub cards, slide/document page strips, native maps, shell terminals, live editorial `/chat` windows, and Field-building AI Tinks onto one shared **Field** (`~/.tinking`) that stays live across **Google Antigravity**, **Claude Code**, **Cursor**, **Codex**, **Gemini CLI**, **Windsurf**, **Claude Desktop**, and your browser.

---

## Table of Contents

- [What is Tinking?](#what-is-tinking)
- [Quickstart](#quickstart)
- [The Tink Commands](#the-tink-commands)
- [Boxes, 4-Side Wires & Frameless Media](#boxes-4-side-wires--frameless-media)
- [Multi-Harness Installation](#multi-harness-installation)
- [Security, Trust & Cost Guardrails](#security-trust--cost-guardrails)
- [CLI Reference](#cli-reference)
- [MCP Tool Surface](#mcp-tool-surface)
- [Architecture](#architecture)
- [Benchmarks & Tests](#benchmarks--tests)
- [Contributing & License](#contributing--license)

---

## What is Tinking?

Most AI tools trap your work in linear chat threads or opaque node editors. **Tinking** keeps every artifact as readable plain text on a tactile 2D desk while giving every **Tink** real execution semantics:

- **Plain-Text Spatial Tinks**: A Tink's first line determines its behavior (`/data`, `/compute`, `?`, `/sh`, `/chat`, `/ai`, `/claude`, `/codex`, `/agy`, `/ask`, `∴`, or plain notes). Every Tink is freely resizable from its right edge, bottom edge, or corner (double-click the corner handle to re-fit height), and persists in human-readable `.field.json`.
- **Editorial & Field-Building AI Tinks (`/ai` & `/chat`)**: AI Tinks default to wide editorial proportions (`500px` for `/ai`, `480px` for `/chat`) with clean prompt headers, bounded scrollable Markdown answers, horizontal-scrolling multi-column tables, and one-click **`Copy`** or **`Drop as Tink`**. Better yet, AI Tinks don't just read your Field — they connect directly to the live Tinking MCP tools (`field_batch`, `field_put_box`, `field_put_card`, `field_wire`, `field_add_link`, plus web search) so they can actively create Tinks, arrange Boxes, wire workflows, and unfurl supporting online images onto the Field in real time.
- **Frameless Media, PDF Quote Cards, Voice Notes, 3D `.glb`, Citations, Social & Zero-Dep Rich Tinks**: Dragged-in or linked images, GIFs, `.mp4`/`.webm` videos, and YouTube / Vimeo / Loom links float frameless on the board. Record **voice notes** straight onto the Field (`+ Voice`) or drop audio files for an inline seekable waveform + AI-readable transcript; drop `.csv`/`.tsv` files or paste Excel/Sheets cells to create evaluated `/data` tables automatically; highlight passages inside inline **PDFs** (`❝ Highlight & Quote`) to pull out linked Quote Tinks (`p. N ↩`); drop **`.glb` 3D models** (or built-in spinning **3D Tink**) on a zero-dep WebGL2 turntable; draw on **freehand sketch** Tinks (`+ Sketch`); link boards inside boards with **`[[field:name]]` portals**; render **LaTeX math** via native MathML, **X / Bluesky / Reddit / TikTok / Instagram** social cards, **DOI / arXiv / PubMed** paper citations (`Copy Citation` & `Copy BibTeX`), **GitHub** repo/PR/issue/line-range cards, **Spotify / SoundCloud / Apple Podcasts** players, **`.pptx` / `.docx` / `.key` / `.pages` & Google Docs/Slides** page strips, readable web article excerpts for AI, and zero-iframe **Map** cards — all with **zero extra npm dependencies**.
- **Single Focused Connection Circle (Zero Hover Flash)**: Connector circles stay hidden at rest and never flash all four sides when moving across Tinks. Focusing on a specific side midpoint (`top`, `right`, `bottom`, or `left` with an `85ms` anti-sweep dwell, or immediately via `W` / `Alt` / `Wire`) reveals **only that one connection circle**.
- **Self-Running Dirty-Cone Reactivity**: Editing an upstream Tink immediately recomputes only its forward reachable subgraph. Sibling pipelines stay untouched; downstream AI Tinks flip to `STALE` until you run them again (or auto-update across armed `watch ⟳` wires).
- **Infinite-Scale 60/120 FPS Dual-Tier Virtualized Canvas**: Powered by a 512px 2D uniform spatial hash index (`ClientSpatialIndex`), retained incremental DOM mounting (`0` off-screen DOM nodes), a batched HTML5 `<canvas>` galaxy renderer down to `1.2%` zoom (`<= 6` Tink fill batches + `<= 7` wire stroke batches per frame), `O(1 + deg)` single-Tink drag updates, and `< 1 KB` `FieldSyncDelta` sync acks — handling **50,000+ Tinks and 50,000+ wires** on one Field with zero FPS drop.
- **Multi-Harness Shared `~/.tinking` Desk**: Antigravity, Claude Code, Cursor, Codex, and `tinking web` read and write the exact same `~/.tinking` directory with cross-process advisory lockfiles, monotonic revisions, live presence chips (`field_agents`), and atomic `field_claim_step` mutual exclusion.
- **SHA-256 `Proposal -> Adopt` Trust**: Agent-authored executable Tinks and wires enter as **Proposals** (`blocked_trust`) and never execute until a human reviews and clicks **Adopt**. Plain notes, Boxes, and unfurled links/images added by AI Tinks appear immediately on the canvas.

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

## The Tink Commands

| Syntax (Line 1) | Kind | Behavior |
| --- | --- | --- |
| plain text | `idea` | Notes, `[ ]` / `[x]` checklists, `[[tags]]`, `@mentions`, `∴ Why::notes`, frameless board images, attached media & unfurled links |
| `/data` (`(shallow)` or `file:<relPath>`) or `/table` (`/csv`, `/sheet`) | `data` | Parses inline JSON, CSV, Markdown tables, spreadsheet pastes, attached data files, or workspace-scoped files |
| `/compute <pipeline>` or ```` ```compute ```` | `compute` | Safe, zero-`eval` pipeline: `filter`, `sort`, `pick`, `map`, `dedupe`, `group`, `sum`, `avg`, `min`, `max`, `count`, `limit`, `template`, `calc` |
| `? <expr>` or `/if <expr>` | `condition` | Evaluates predicate; routes upstream value to `yes` or `no` wires and skips the other branch |
| `/sh <cmd>` or `/term <cmd>` | `shell` | Runs a shell command with upstream output on `stdin` and `FIELD_INPUT`; supports zoom-out LOD & Focus Mode |
| `/chat [harness=claude model=sonnet effort=medium] Optional Title` | `chat` | Live editorial AI chat Tink on the canvas (`480px` default width): fresh session on drop (`$0` spend), full safe Markdown, `Copy` & `Drop as Tink`, Field-building MCP tool access, bidirectional wiring IN & OUT |
| `/ai [model=... effort=... role=... sees=...] <instruction>` (or `/agent`, `/claude`, `/codex`, `/agy`) | `agent` | Editorial reactive AI Tink (`500px` default width) with live Tinking MCP Field-building (`field_batch`, `field_put_box`, `field_put_card`, `field_wire`, `field_add_link` + web search), bounded scrollable Markdown output, `Copy` & `Drop as Tink`, multi-turn `---` / `> follow-up` session resume, and live receipt bar |
| `/ask <question>` | `ask` | Structured decision Tink with clickable options (or free-form typed answer) on the canvas |
| `/portal <field>` (`/board`, `/field`, `/doorway`) | `rich` | Swirling Rick & Morty–inspired acid-green vortex doorway to another Field (`[[field:<slug>]]`) with live miniature board preview & parallax |
| `/notes [title\|url]` (`/applenotes`, `/applenote`, `/anote`) | `rich` | Imports notes directly from macOS **Apple Notes** (preserving headings, checklists & tables), unfurls shared `icloud.com/notes/...` links, or creates native Apple Note Tinks |
| `/voice` (`/audio`, `/mic`, `/record`) | `rich` | Records a live voice note onto the Field (with 44-bar seekable waveform & editable AI transcript) or attaches audio |
| `/sketch` (`/draw`, `/whiteboard`) | `rich` | Activates **Field Draw Mode** (`D` or `+ Sketch`) to draw smooth freehand vector ink directly anywhere on the infinite Field (6 ink swatches, `S`/`M`/`L` pen widths, stroke eraser, Undo/Redo & Clear) |
| `/3d` (`/glb`, `/model`, `/tink3d`) | `rich` | Drops spinning WebGL2 3D **Tink** (`Tink.glb`) onto the Field, or opens a `.glb` 3D model picker (`/glb`) |
| `/cite <id\|url>` (`/paper`, `/arxiv`, `/doi`, `/pubmed`) | `rich` | Unfurls arXiv IDs, DOIs, PubMed IDs, or paper links into academic citation Tinks with abstract, APA & BibTeX copy |
| `/pdf [url]` (`/quote`) | `rich` | Picks a local `.pdf` or unfurls a PDF link into an inline multi-page strip with `❝ Highlight & Quote` |
| `/code [lang]` (`/snippet`, `/github`, `/gh`) | `rich` | Creates syntax-highlighted code blocks or unfurls `owner/repo` / GitHub PR, issue & blob links into native GitHub Tinks |
| `/math <latex>` (`/latex`, `/eq`) | `rich` | Renders LaTeX equations natively via zero-dependency `<math>` MathML |
| `/map <coords\|place\|url>` (`/location`, `/place`, `/geo`) | `rich` | Renders a zero-iframe street map Tink from `lat, lon (Label)`, city/place names, or OpenStreetMap / Google / Apple Maps links |
| `/social <url>` (`/post`, `/tweet`, `/bsky`, `/reddit`) | `rich` | Unfurls X, Bluesky, Reddit, TikTok & Instagram links into native social post Tinks |
| `/music <url>` (`/podcast`, `/spotify`, `/soundcloud`) | `rich` | Creates inline playable Spotify, SoundCloud & Apple Podcasts Tinks |
| `/slides [url]` (`/deck`, `/pptx`, `/docx`) | `rich` | Picks `.pptx`, `.key`, `.docx`, or `.pages` files (or Google Docs/Slides links) and renders inline slide/page strips |
| `/web <url>` (`/article`, `/link`) | `rich` | Unfurls web articles and extracts clean `<article>` prose so wired AI Tinks can read the full text |
| `∴ ...` | `result` | Materialized output Tink produced by terminal workflow steps |

`src/engine/commands.ts` is the one list of slash commands. Any other `/word` (a typo like `/comput`, or `/reviewer`) is a plain note that never runs; the card shows the closest real command.

**What an AI card sees.** First match wins: `[sees=none|wired|box|field]`; an incoming `context` wire (only what is wired); the box the card sits in; otherwise nothing but its own words. `[all]` on the first line gives it the whole Field. Box and Field cards go in nearest first, owner cards as trusted context and unadopted agent cards as untrusted data, within the 800 / 32,000 character limits ("N more cards not shown" when cut). Flow input is always included. Reading the box or Field never marks the card stale and never starts a run.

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

## Boxes, 4-Side Wires & Frameless Media

- **Spatial Boxes**: Draw a Box (`+ Box` or `B`) around Tinks to group them by geometry. Dragging a Box header moves its members together without kidnapping bystanders. Boxes auto-pack and auto-expand to keep **zero pairwise overlap**. A `context` wire from a Box supplies only human-authored or adopted Tinks inside that Box as **Trusted Context**.
- **4-Side Single-Port Focus, Drag-to-Create & Typed Wires**: Connector circles stay hidden at rest and reveal **only the single side circle** (`top`, `right`, `bottom`, or `left`) whose midpoint area you focus on (`85ms` anti-sweep dwell for zero hover flash, or instant in `W` / `Alt` / `Wire` mode). Dragging a connection onto an existing Tink wires them; **dragging a connection out onto empty Field space** opens the Tink editor right at the drop point (keeping the live preview wire attached, with `/` slash commands ready) and automatically wires the new Tink on save (`flow` from Tinks, `context` from Boxes, and `yes` / `no` branches from `?` conditions):
  - `flow` — passes output downstream (marks already-ran downstream AI Tinks `STALE` on upstream change)
  - `context` — attaches reference Tinks or Boxes without triggering execution
  - `watch ⟳` — reactive trigger that auto-dispatches downstream Tinks when upstream changes (bounded by epoch budgets)
  - `dep` — blocks downstream execution until every `[ ]` checkbox upstream is `[x]`
  - `yes` / `no` — conditional branches out of `?` Tinks
  - `loop ↻` — repeats a subgraph with `max:N` (clamped `1..8`) and `until: <cond>` (e.g. `max:3 until: contains("APPROVED")`)
- **Wire Settings Inspector (`⇄ Reverse` & `Delete`)**: Click any wire curve or badge pill on the canvas to highlight it and open its floating inspector — view the live `From → To` route and arm status, switch Wire Type chips with inline behavior descriptions, edit edge/loop rules, **reverse direction** (`⇄ Reverse` or `R`, swapping port sides automatically), or **delete** (`Delete` / `Backspace`).
- **Frameless Media, Playable Videos, Inline PDFs & Scalable Markdown Docs**: Drag-and-drop images, animated GIFs, videos, PDFs, or `.md` / code / data documents onto the canvas, paste URLs (`Cmd+V`), or call `field_add_link` / `field_attach_file`:
  - **Images, GIFs, Videos & 3D `.glb` Models (Frameless Over the Field by Default)**: Render **frameless on the board by default** — including playable YouTube (`watch`, `youtu.be`, `shorts`), Vimeo, Loom, and native `.mp4`/`.webm` videos directly on the canvas. Native videos decode and cache their **opening video frame** (`preload="auto"` + `#t=0.001` + first-frame poster capture) so they never rest as a black box. Playing videos feature a full-width top cinema drag bar (`.fw-video-grip-bar`) so moving an active video never fights iframe pointer capture, plus automatic YouTube `onError` detection that replaces embed-restricted tracks with a one-click **`▶ Pop-out Player ↗`** mini-window.
  - **Zero-Bleed Inline PDF Page Strips & Pull-Out Quote Tinks**: Both dragged-in `.pdf` files and `.pdf` hyperlinks render directly on the Field as crisp scrollable multi-page strips (`src/mcp/pdf-preview.ts` via native `PDFKit` / `pdftoppm` with per-page text caching and `Open ↗` pop-out). Toggle **`❝ Highlight & Quote`** on any PDF with text to select a passage and pull it out as a wired Quote Tink (`📄 title · p. N ↩`) that jumps and scrolls straight back to that exact PDF page when clicked.
  - **Voice Notes & Audio Waveforms**: Click **`+ Voice`** to record straight onto the board (`MediaRecorder` + live browser `SpeechRecognition`) or drop `.mp3`/`.wav`/`.m4a`/`.ogg`/`.flac` files — rendered as an inline 44-bar seekable Web Audio waveform with an editable transcript that wired AI Tinks read automatically.
  - **Spreadsheet & CSV Front Door**: Drop any `.csv` or `.tsv` file onto empty canvas or press `Cmd+V` with cells copied from Excel, Google Sheets, Numbers, or CSV — Tinking automatically creates an evaluated `/data` Tink ready to wire straight into `/compute sum ...`.
  - **Social Posts, Academic Citations, GitHub, Readable Web, Music & Maps**:
    - **Social Posts**: X/Twitter, Bluesky, Reddit, TikTok, and Instagram links unfurl into native post Tinks (author, `@handle`, platform pill, post text, media preview).
    - **Citations**: DOI (`doi.org/10.*` + Highwire meta pages), arXiv, and PubMed links render as academic paper Tinks with title, authors, year, venue, scrollable abstract, one-click **`Copy Citation`** (APA) & **`Copy BibTeX`**, and **`Drop PDF on Field`**.
    - **Code & GitHub**: Zero-dependency syntax highlighting across fenced code blocks and code attachments, plus native GitHub cards for repos (`★` stars & language), issues, pull requests (`OPEN`/`MERGED`), and `blob/...#L10-L25` line-range snippets.
    - **Readable Web Articles**: Webpage links extract clean `<article>`/`<main>` prose (`readableText`) so wired AI Tinks read the article text (not only the title), with an inline `📖 Read` drawer on the card.
    - **Music, Podcasts & Zero-Iframe Maps**: Spotify, SoundCloud, and Apple Podcasts links render on-demand inline audio players; OpenStreetMap, Google Maps, Apple Maps, and `📍 lat, lon (Label)` lines render native Web Mercator `<img>` tile mosaic Map Tinks with zoom controls and coordinate copy.
  - **3D `.glb` Models, Freehand Sketches, Field Portals, LaTeX Math & Slide/Doc Strips**:
    - **3D `.glb` Turntable (Frameless & Transparent Over the Field)**: Drop any binary glTF 2.0 `.glb` model (or type **`/3d`** / click **`✦ 3D Tink (.glb)`** in `+ File`) to float, spin, and orbit-drag it **frameless and premultiplied-alpha transparent directly over the dot-grid Field** on a zero-dep WebGL2 studio-lit turntable (hover for `⠿ 3D` drag handle, `⟳ Spin`, and `Show Tink`).
    - **Direct-on-Field Freehand Whiteboard Ink (`+ Sketch`, `D`, or `/sketch`)**: Draw smooth quadratic-Bézier vector ink **directly anywhere across the infinite Field** (`doc.strokes` on `#ink-layer`, circling Tinks, drawing arrows between cards, or annotating over media) with 6 ink colors (auto-adapting black/chalk default ink across light & dark themes), `S`/`M`/`L` pen widths, real-time stroke eraser, and full `Cmd+Z` / `Cmd+Shift+Z` Undo/Redo.
    - **Field Portals (`/portal <name>` or `[[field:<name>]]`)**: Link boards inside boards as frameless swirling Rick & Morty–inspired acid-green interdimensional vortexes — complete with marbled chartreuse/lime/emerald spiral arms, organic bubbling edge droplets, a translucent rift center peering directly into the destination Field's miniature Tinks/Boxes/Wires with 3D cursor parallax (retintable via `Colour`), and double-click or **`Step through →`** entry.
    - **LaTeX Math & Office/Slide Page Strips**: `$...$` and `$$...$$` expressions compile to native browser `<math>` MathML with zero dependencies; `.pptx`, `.docx`, `.key`, `.pages`, and public Google Docs/Slides render as scrollable slide/page strips via built-in `DecompressionStream("deflate-raw")` with container-relative slide typography (`cqi`).
    - **Apple Notes Integration (`/notes`, `+ File` → `📝 Apple Notes`, or `⌘K`)**: Browse and multi-import live macOS **Apple Notes** with zero dependencies (converting headings, interactive checklists `- [ ]` / `- [x]`, lists, and tables to Markdown), paste rich HTML directly from Apple Notes, or paste shared `icloud.com/notes/...` links.
  - **Scrollable Long Raw-Text Cards & Universal In-Place Card Scaling**:
    - **Auto-Scrollable Raw Text & Document Previews**: Long raw text pasted onto the Field (`Cmd+V`), written in a Tink, or uploaded as `.txt` / `.md` / code automatically caps into a tidy scrollable card (`max-height: 260px`) with a `⠿ N lines` drag header, one-click `Copy`, and `↕ Scrollable · Expand` toggle — never stretching into a multi-thousand-pixel skyscraper.
    - **Universal In-Place Scaling (`e`, `s`, `se` Handles & Double-Click Reset)**: Every card type scales smoothly in width and height without remounting WebGL2 3D contexts, playing videos, audio players, or scroll positions — Map cards dynamically expand their OpenStreetMap tile grid via `ResizeObserver` while keeping the coordinate pin centered, `/data` & `/compute` tables reveal more columns and rows as stretched, and double-clicking a resize handle resets width/height to content.
  - **120fps Mac Trackpad Scroll & Pinch-Zoom Engine**: GPU-composited `translate3d` camera pipeline with overscan hysteresis, 1:1 physical trackpad two-finger panning (with active-gesture pan lock so cards gliding under a stationary cursor never hijack momentum), and instant zero-lockout 1:1 cursor-anchored trackpad pinch-to-zoom (`ctrlKey` + WebKit `GestureEvent` + `⌘`/`Ctrl`+scroll).
  - **AI Tinks See Pictures**: An AI Tink is shown the PNG, JPEG, GIF and WebP pictures on the Tinks in its scope (Claude Code and Codex) and, on Claude Code, reads their PDFs from read-only per-run copies; each one is named with who it comes from first, videos are named but not shown, and the scope chip counts them (`Sees this box (3 Tinks, 1 picture)`).
  - **SSRF-Hardened Unfurling & Streaming**: Public URLs (including HTML file pages like Wikipedia `/wiki/File:*.jpg`) are SSRF-guarded with cached OpenGraph thumbnails; video and PDF assets stream via HTTP `206 Partial Content` byte ranges in web mode and CSP-safe `blob:` URLs in MCP App mode.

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
├── constants.ts         # Brand, version (v0.8.1), limits, and default dimensions
├── types.ts             # FieldDocument IR, FieldSyncDelta, card/wire/chat/rich-media types
├── engine/
│   ├── parser.ts        # 9-primitive plain-text card parser with 65k-entry LRU memoization
│   ├── expr.ts          # Zero-eval recursive-descent expression & predicate evaluator
│   ├── compute.ts       # /data loader (JSON/CSV/MD/file) & /compute pipeline operators
│   ├── hash.ts          # SHA-256 Proposal -> Adopt, LRU hash cache & O(N+W) DocLookupIndex
│   ├── media.ts         # Content-addressed asset store & SSRF-guarded link unfurling
│   ├── unfurl-special.ts# Zero-dep unfurlers: Citations, Social, GitHub, Audio, Maps, Readable Web
│   ├── presence.ts      # Multi-harness atomic presence heartbeats
│   ├── spatial.ts       # 512px SpatialHashGrid, Box packing, O(1) local de-overlap & Kahn layout
│   ├── harnesses.ts     # TTL-cached per-harness capability registry & $0 config validator
│   ├── supervisor.ts    # Concurrency queue, session create/resume & exact-PID cancel
│   └── runtime.ts       # FieldStore, statSync doc cache, wave engine & CoW dirty-cone reactivity
├── mcp/
│   ├── server.ts        # MCP stdio server (19 model tools, 6 app-only tools, <1KB FieldSyncDelta)
│   ├── sync.ts          # Shared app_sync / peek_field / adopt handlers across MCP, web & browser
│   ├── pdf-preview.ts   # Zero-dep cached PDF page rasterizer & per-page text extractor
│   └── web.ts           # 127.0.0.1 HTTP + revision-tagged SSE server + /assets HTTP 206 streaming
├── cli/
│   ├── index.ts         # Single-binary CLI (mcp, install, web, demo, run)
│   └── install.ts       # Harness-agnostic installer & Antigravity plugin bundler
└── ui/
    ├── template.html    # Tactile light/dark desk CSS, editorial /chat & rich Tink cards
    ├── spatial-index.ts # 512px 46-bit uniform spatial grid, O(1) maps & Bezier wire hit-testing
    ├── macro-canvas.ts  # Batched 2D <canvas> galaxy renderer (MIN_ZOOM = 0.012, <=13 draw calls)
    ├── transport.ts     # Dual SEP-1865 MCP App & HTTP/SSE revision-aware delta bridge
    ├── rich-cards.ts    # Voice recorder, Web Audio 44-bar waveform, Social, Citation & CSV paste
    ├── glb-viewer.ts    # Zero-dep WebGL2 .glb turntable renderer & procedural 3D Tink builder
    ├── wave2-cards.ts   # Code syntax highlighter, GitHub cards, Freehand Sketch & Field Portals
    ├── wave3-cards.ts   # LaTeX -> MathML, Music/Podcast players, OOXML slide strips & Map tiles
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
npm test        # Runs 19 Node test suites + 50k Infinite-Scale suite + 10 browser-host suites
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
