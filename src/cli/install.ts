import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { BRAND, BRAND_DISPLAY, VERSION } from "../constants.js";

const LEGACY_BRAND = ["field", "work"].join("");

export interface InstallOptions {
  binPath: string;
  repoRoot: string;
  dataDir?: string;
  printOnly?: boolean;
  cwd?: string;
}

export interface InstallResult {
  target: string;
  filesWritten: string[];
  output: string;
  refreshedAntigravity?: boolean;
}

const PLUGIN_MANIFEST = {
  name: BRAND,
  displayName: BRAND_DISPLAY,
  version: VERSION,
  description:
    "Spatial Thinking Canvas — map systems, chat with any AI, and run deterministic + agentic workflows on a plain-text desk.",
  logo: "assets/logo.svg",
  suggestedPrompts: [
    "Open Tinking and walk me through the starter workflow on the canvas",
    "Map our service architecture on a Tinking canvas with data checks and a reviewer loop",
    "Run the active Tinking field and complete any ready agent steps",
  ],
};

const TINKING_SKILL_MD = `---
name: tinking
description: >-
  Build, inspect, and execute spatial programs on a Tinking canvas using
  plain-text cards, Boxes, typed wires, rich media/links, live /chat cards,
  deterministic pipelines, and multi-harness agent collaboration. Use whenever
  the user asks to open Tinking, map a workflow or system visually, run a
  spatial pipeline, or collaborate across harnesses on a shared canvas.
---

# Tinking — Spatial Thinking Canvas

Tinking turns a plain-text spatial desk into a live deterministic + agentic workflow runtime shared across AI harnesses (Google Antigravity, Claude Code, Cursor, Codex, Gemini CLI) and the standalone web canvas.

## Card Primitives (First Line Determines Kind)

| Prefix / Syntax | Kind | Behavior |
| --- | --- | --- |
| plain text | \`idea\` | Freeform note, checklist (\`[ ]\` / \`[x]\`), \`[[tag]]\`, \`@mention\`, \`∴ Why::note\` |
| \`/data\` (optional \`(shallow)\` or \`file:rel/path\`) | \`data\` | Parses inline JSON, CSV, Markdown table, attached data file, or workspace file |
| \`/compute <pipeline>\` or \`\`\`compute\`\`\` block | \`compute\` | Deterministic pipeline: \`filter\`, \`sort\`, \`pick\`, \`map\`, \`dedupe\`, \`group\`, \`sum\`, \`avg\`, \`min\`, \`max\`, \`count\`, \`limit\`, \`template\`, \`calc\` |
| \`? <expr>\` or \`/if <expr>\` | \`condition\` | Evaluates expression; routes to \`yes\` or \`no\` wires and skips the other branch |
| \`/sh <cmd>\` or \`/term <cmd>\` | \`shell\` | Runs a shell command with upstream output on \`stdin\` and \`FIELD_INPUT\` |
| \`/chat [harness=claude model=sonnet effort=medium] Optional Title\` | \`chat\` | Live editorial AI chat card with fresh session on drop ($0 spend), bidirectional wiring IN & OUT, and human-only \`chat_send\` (agent-authored \`/chat\` cards remain Proposals until human Adopt) |
| \`/ai <instruction>\` (or \`/claude\`, \`/codex\`, \`/agy\`; a role is an option: \`/ai [role=reviewer] ...\`) | \`agent\` | Dispatches a structured prompt envelope with trusted Box context, attachments, unfurled links, & flow input |
| \`/ask <question>\` | \`ask\` | Places a decision card with clickable options for the human |
| \`∴ ...\` | \`result\` | Materialized output card produced by terminal steps |

Any other \`/word\` is a plain note and never runs (an AI card is only \`/ai\`, \`/agent\`, \`/claude\`, \`/codex\` or \`/agy\`).
An AI card sees, in order: \`[sees=none|wired|box|field]\` if set; only what is wired when a \`context\` wire comes in; its box; otherwise the whole Field.

## Spatial Layout & Zero-Overlap Rule

- **Never guess cramped pixel coordinates**: omit \`x\` and \`y\` when creating cards (use \`boxId\`, \`nearCardId\` + \`placement\` (\`right\` / \`below\` / \`left\` / \`above\`), or \`field_batch\` with \`autoLayout: true\`), and call \`field_tidy\` (\`mode: "deoverlap"\` or \`"relayout"\`) if reorganizing an existing cluttered canvas.
- Tinking automatically expands Boxes and ripples neighbors downward whenever a card grows taller (link unfurl, file attach, \`/data\` table, or \`∴ Result\`).
- Cards given explicit \`x\`, \`y\` with \`autoLayout: false\` keep their positions; only a true overlap moves the later card, the minimum distance.

## Spatial Boxes & Typed Wires

- **Boxes** group cards by geometry (card center inside box). A \`context\` wire from a Box supplies all human/adopted cards inside that Box as **Trusted Context** to an \`/ai\` or \`/chat\` card.
- **Wires**:
  - \`flow\` — passes output downstream
  - \`context\` — attaches reference cards/boxes without triggering execution
  - \`dep\` — blocks downstream execution until every \`[ ]\` checkbox upstream is \`[x]\`
  - \`yes\` / \`no\` — conditional branches out of \`?\` cards
  - \`loop\` — repeats a subgraph up to \`max:N\` (default 3, max 8) until \`until: <cond>\` (e.g. \`max:3 until: contains("APPROVED")\`)
  - \`watch\` — marks reactive dependency (auto-retriggers downstream cards on change within epoch caps)

## Rich Media & Links

- Use \`field_add_link({ url, note?, cardId? })\` to SSRF-safely fetch and unfurl public webpages (OpenGraph title, description, thumbnail), images, or videos onto a card.
- Use \`field_attach_file({ filePath, text?, cardId? })\` to attach workspace-confined local images, videos, PDFs, or text/data documents (text excerpts automatically flow into downstream \`/compute\` and \`/ai\` prompts).

## Multi-Harness Collaboration

All harnesses installed via \`tinking install\` share the same live \`~/.tinking\` directory with cross-process advisory lockfiles and monotonic revisions:

- Call \`field_agents\` to see which harnesses (e.g. Google Antigravity, Claude Code, Cursor, Web Canvas) are currently active on the canvas.
- Target a specific harness in a card with \`/claude\`, \`/agy\`, \`/codex\`, or \`@claude-code\` / \`@antigravity\`.
- Before working on a ready \`/ai\` step, call \`field_claim_step({ cardId })\` to atomically claim it so no other connected harness duplicates the work.
- When finished, call \`field_complete_step({ cardId, output })\` to materialize \`∴ Result\` and hand off downstream waves.

## Trust Boundary (Proposal -> Adopt)

Actionable cards (\`/data\`, \`/compute\`, \`?\`, \`/sh\`, \`/chat\`, \`/ai\`) and executable wires written by an agent enter as **Proposals** (\`blocked_trust\`) until the human clicks **Adopt** / **Arm** on the canvas. Never try to bypass this boundary; instead, call \`field_batch\` / \`field_put_card\`, show the canvas, and let the human click **Adopt**.
`;

const TINKING_AGENTS_MD = `# Tinking

Tinking is installed as a spatial thinking canvas MCP server (\`field_open\`, \`field_read\`, \`field_batch\`, \`field_tidy\`, \`field_run\`, \`field_claim_step\`, \`field_complete_step\`, \`field_ask\`, \`field_add_link\`, \`field_attach_file\`, \`field_agents\`).

- Use Tinking when the user wants to map a system, visualize a multi-step workflow, attach media/links to a spatial desk, chat with wired context on a canvas, run deterministic data transforms alongside agent steps, or collaborate across multiple AI harnesses on one shared desk.
- **Never guess cramped pixel coordinates**: omit \`x\` and \`y\` when creating cards (use \`boxId\`, \`nearCardId\` + \`placement\`, or \`field_batch\` with \`autoLayout: true\`), and call \`field_tidy\` if reorganizing an existing cluttered canvas.
- Call \`field_claim_step\` before working on a ready \`/ai\` step when multiple harnesses may be active.
- Respect the Proposal -> Adopt trust boundary: agent-authored actionable cards wait for human adoption on the canvas before executing.
`;

export function resolveSharedDataDir(explicit?: string): string {
  if (explicit && explicit.trim().length > 0) {
    return path.resolve(explicit.trim());
  }
  if (process.env.TINKING_HOME && process.env.TINKING_HOME.trim().length > 0) {
    return path.resolve(process.env.TINKING_HOME.trim());
  }
  if (process.env.TINKING_DATA_DIR && process.env.TINKING_DATA_DIR.trim().length > 0) {
    return path.resolve(process.env.TINKING_DATA_DIR.trim());
  }
  return path.join(os.homedir(), `.${BRAND}`);
}

function standardMcpServerEntry(
  binPath: string,
  harness: string,
  sharedDataDir: string,
): Record<string, unknown> {
  return {
    command: "node",
    args: [binPath, "mcp", `--harness=${harness}`, `--data-dir=${sharedDataDir}`],
  };
}

function mergeMcpJsonFile(
  filePath: string,
  serverEntry: Record<string, unknown>,
): { mergedJson: string } {
  let existing: Record<string, unknown> = {};
  if (fs.existsSync(filePath)) {
    try {
      existing = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
    } catch {
      existing = {};
    }
  }
  const mcpServers =
    existing.mcpServers && typeof existing.mcpServers === "object"
      ? { ...(existing.mcpServers as Record<string, unknown>) }
      : {};
  if (LEGACY_BRAND in mcpServers) {
    delete mcpServers[LEGACY_BRAND];
  }
  mcpServers[BRAND] = serverEntry;
  const next = { ...existing, mcpServers };
  const mergedJson = `${JSON.stringify(next, null, 2)}\n`;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, mergedJson, "utf8");
  return { mergedJson };
}

async function tryRefreshAntigravityMcpServer(): Promise<boolean> {
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!csrf) return false;
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS || "localhost:5387";
  const url = `http://${addr}/exa.language_server_pb.LanguageServerService/RefreshMcpServers`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-codeium-csrf-token": csrf,
      },
      body: JSON.stringify({ serverName: `${BRAND}_${BRAND}` }),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function antigravityMcpConfig(sharedDataDir: string): Record<string, unknown> {
  return {
    mcpServers: {
      [BRAND]: {
        command: "node",
        args: [
          `\${PLUGIN_ROOT}/bin/${BRAND}.mjs`,
          "mcp",
          "--harness=antigravity",
          `--data-dir=${sharedDataDir}`,
        ],
        env: {
          TINKING_APP_HTML: "${PLUGIN_ROOT}/dist/canvas.html",
        },
      },
    },
  };
}

export async function installHarness(
  rawTarget: string,
  opts: InstallOptions,
): Promise<InstallResult> {
  const target = (rawTarget || "antigravity").toLowerCase();
  const cwd = opts.cwd ?? process.cwd();
  const binPath = path.resolve(opts.binPath);
  const repoRoot = path.resolve(opts.repoRoot);
  const sharedDataDir = resolveSharedDataDir(opts.dataDir);

  if (target === "all") {
    const ag = await installHarness("antigravity", opts);
    const cc = await installHarness("claude-code", opts);
    const cur = await installHarness("cursor", opts);
    const others = await installHarness("claude-desktop", { ...opts, printOnly: true });
    return {
      target: "all",
      filesWritten: [...ag.filesWritten, ...cc.filesWritten, ...cur.filesWritten],
      refreshedAntigravity: ag.refreshedAntigravity,
      output: [ag.output, cc.output, cur.output, others.output].join("\n\n"),
    };
  }

  if (target === "antigravity") {
    const mcpConfig = antigravityMcpConfig(sharedDataDir);
    if (opts.printOnly) {
      return {
        target,
        filesWritten: [],
        output: [
          `# Antigravity Plugin (~/.gemini/config/plugins/${BRAND}/)`,
          "## plugin.json",
          JSON.stringify(PLUGIN_MANIFEST, null, 2),
          "## mcp_config.json",
          JSON.stringify(mcpConfig, null, 2),
        ].join("\n"),
      };
    }

    const pluginsRoot = path.join(os.homedir(), ".gemini", "config", "plugins");
    const legacyDir = path.join(pluginsRoot, LEGACY_BRAND);
    if (fs.existsSync(legacyDir)) {
      fs.rmSync(legacyDir, { recursive: true, force: true });
    }

    const pluginDir = path.join(pluginsRoot, BRAND);
    const filesWritten: string[] = [];

    fs.mkdirSync(path.join(pluginDir, "assets"), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, "bin"), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, "dist"), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, "skills", BRAND), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, "rules"), { recursive: true });

    const manifestPath = path.join(pluginDir, "plugin.json");
    fs.writeFileSync(manifestPath, `${JSON.stringify(PLUGIN_MANIFEST, null, 2)}\n`, "utf8");
    filesWritten.push(manifestPath);

    const mcpConfigPath = path.join(pluginDir, "mcp_config.json");
    fs.writeFileSync(mcpConfigPath, `${JSON.stringify(mcpConfig, null, 2)}\n`, "utf8");
    filesWritten.push(mcpConfigPath);

    const skillPath = path.join(pluginDir, "skills", BRAND, "SKILL.md");
    fs.writeFileSync(skillPath, TINKING_SKILL_MD, "utf8");
    filesWritten.push(skillPath);

    const rulesPath = path.join(pluginDir, "rules", "AGENTS.md");
    fs.writeFileSync(rulesPath, TINKING_AGENTS_MD, "utf8");
    filesWritten.push(rulesPath);

    // Copy logo.svg
    const logoSrc = path.join(repoRoot, "assets", "logo.svg");
    const logoDst = path.join(pluginDir, "assets", "logo.svg");
    if (fs.existsSync(logoSrc)) {
      fs.copyFileSync(logoSrc, logoDst);
      filesWritten.push(logoDst);
    }

    // Copy dist/canvas.html
    const canvasSrc = path.join(repoRoot, "dist", "canvas.html");
    const canvasDst = path.join(pluginDir, "dist", "canvas.html");
    if (fs.existsSync(canvasSrc)) {
      fs.copyFileSync(canvasSrc, canvasDst);
      filesWritten.push(canvasDst);
    }

    // Copy bin/tinking.mjs so ${PLUGIN_ROOT} is 100% self-contained
    const binDst = path.join(pluginDir, "bin", `${BRAND}.mjs`);
    if (fs.existsSync(binPath)) {
      fs.copyFileSync(binPath, binDst);
      fs.chmodSync(binDst, 0o755);
      filesWritten.push(binDst);
    }

    const refreshed = await tryRefreshAntigravityMcpServer();
    return {
      target,
      filesWritten,
      refreshedAntigravity: refreshed,
      output: [
        `Installed ${BRAND_DISPLAY} plugin for Antigravity at ${pluginDir}`,
        `Shared data directory: ${sharedDataDir}`,
        `Files: ${filesWritten.length} written`,
        refreshed
          ? `Refreshed Antigravity MCP server (${BRAND}_${BRAND}) live.`
          : `Antigravity will auto-discover ${BRAND_DISPLAY} (open Side Pane "+" or Global Sidebar).`,
      ].join("\n"),
    };
  }

  if (target === "claude-code") {
    const entry = standardMcpServerEntry(binPath, "claude-code", sharedDataDir);
    const snippet = { mcpServers: { [BRAND]: entry } };
    if (opts.printOnly) {
      return {
        target,
        filesWritten: [],
        output: [
          "# Claude Code (.mcp.json)",
          JSON.stringify(snippet, null, 2),
          "",
          "# Or via CLI:",
          `claude mcp add ${BRAND} -- node ${binPath} mcp --harness=claude-code --data-dir=${sharedDataDir}`,
        ].join("\n"),
      };
    }
    const mcpJsonPath = path.join(cwd, ".mcp.json");
    mergeMcpJsonFile(mcpJsonPath, entry);
    return {
      target,
      filesWritten: [mcpJsonPath],
      output: [
        `Updated ${mcpJsonPath} with ${BRAND_DISPLAY} MCP server (shared data: ${sharedDataDir}).`,
        `You can also run: claude mcp add ${BRAND} -- node ${binPath} mcp --harness=claude-code --data-dir=${sharedDataDir}`,
      ].join("\n"),
    };
  }

  if (target === "cursor") {
    const entry = standardMcpServerEntry(binPath, "cursor", sharedDataDir);
    const snippet = { mcpServers: { [BRAND]: entry } };
    if (opts.printOnly) {
      return {
        target,
        filesWritten: [],
        output: ["# Cursor (.cursor/mcp.json)", JSON.stringify(snippet, null, 2)].join("\n"),
      };
    }
    const cursorPath = path.join(cwd, ".cursor", "mcp.json");
    mergeMcpJsonFile(cursorPath, entry);
    return {
      target,
      filesWritten: [cursorPath],
      output: `Updated ${cursorPath} with ${BRAND_DISPLAY} MCP server (shared data: ${sharedDataDir}).`,
    };
  }

  if (target === "codex") {
    const entry = standardMcpServerEntry(binPath, "codex", sharedDataDir);
    const argsToml = (entry.args as string[]).map((a) => JSON.stringify(a)).join(", ");
    return {
      target,
      filesWritten: [],
      output: [
        "# OpenAI Codex (~/.codex/config.toml)",
        `[mcp_servers.${BRAND}]`,
        `command = "node"`,
        `args = [${argsToml}]`,
      ].join("\n"),
    };
  }

  if (target === "windsurf" || target === "claude-desktop" || target === "gemini-cli") {
    const entry = standardMcpServerEntry(binPath, target, sharedDataDir);
    const snippet = { mcpServers: { [BRAND]: entry } };
    const locations: Record<string, string> = {
      windsurf: "~/.codeium/windsurf/mcp_config.json",
      "claude-desktop": "~/Library/Application Support/Claude/claude_desktop_config.json",
      "gemini-cli": "~/.gemini/settings.json",
    };
    return {
      target,
      filesWritten: [],
      output: [
        `# ${target} (${locations[target]})`,
        JSON.stringify(snippet, null, 2),
      ].join("\n"),
    };
  }

  throw new Error(
    `Unknown install target "${rawTarget}". Supported: antigravity, claude-code, cursor, windsurf, claude-desktop, gemini-cli, codex, all`,
  );
}
