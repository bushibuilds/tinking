import { PAUSED_HELD_NOTICE } from "../engine/runtime.js";
import { agentGuide } from "../engine/guide.js";
import { BACKDROP_FITS, BOX_BORDER_CHOICES, FIELD_BACKDROPS, parseFieldBackdrop, type TextStyle } from "../types.js";
import { listMediaForStep } from "../engine/ai-media.js";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { getUiCapability } from "@modelcontextprotocol/ext-apps/server";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  APP_URI,
  BRAND,
  BRAND_DISPLAY,
  CARD_COLORS,
  VERSION,
  WIRE_KINDS,
} from "../constants.js";
import { ensurePdfPreview, readPdfPageImage } from "./pdf-preview.js";
import { showsCommandOutput, withoutHeld } from "../engine/published.js";
import { harnessRunSawCommand, harnessRunsSawCommand, runSaw, runSawCommand } from "../engine/run-sight.js";
import { TINKING_TOOL_NAMES } from "../engine/harnesses.js";
import {
  DispatchSupervisor,
  FieldRefusal,
  FieldStore,
  annotateCards,
  assertFieldId,
  fieldCostUsd,
  buildDocLookupIndex,
  compileSubgraph,
  computeCardTrust,
  computeWireTrust,
  estimateVisualCardSize,
  getHarnessCatalog,
  oneLineText,
  parseCard,
  type DocLookupIndex,
} from "../engine/index.js";
import type {
  Author,
  Box,
  Card,
  CardColor,
  EnrichedFieldSnapshot,
  FieldDocument,
  FieldHarnessDefault,
  FieldSyncDelta,
  ParsedCard,
  PutBoxInput,
  PutCardInput,
  PutWireInput,
  RunReport,
  TrustState,
  Wire,
} from "../types.js";

export const INLINE_META = {
  ui: { resourceUri: APP_URI, visibility: ["model", "app"] },
  "ui/resourceUri": APP_URI,
} as const;

export const PANE_META = {
  ui: { resourceUri: APP_URI, visibility: ["model", "app"] },
  "ui/resourceUri": APP_URI,
  "com.google.antigravity/ui": {
    entrypoints: [
      { type: "aux_pane", title: BRAND_DISPLAY },
      { type: "global", title: BRAND_DISPLAY },
    ],
  },
} as const;

export const APP_ONLY_META = {
  ui: { visibility: ["app"] },
} as const;

/** The tools the Tinking page calls. They exist only for a client that shows the page. */
export const APP_ONLY_TOOLS: ReadonlySet<string> = new Set([
  "app_sync",
  "app_adopt_and_arm",
  "app_run_ui",
  "app_upload_asset",
  "app_get_asset",
  "app_unfurl",
]);
export const NOT_YOURS = "The last change was not yours, so it was not undone. Read the thought, then decide.";
const NOT_YOURS_REDO = "Only a change you just undid can be redone, and only while nothing changed since.";
const APP_ONLY_REFUSAL = "This tool is for the Tinking page, not for an AI. Ask the person to do it in Tinking.";

export const APP_RESOURCE_META = {
  ui: { prefersBorder: false },
} as const;

export function detectHarness(explicit?: string): string {
  if (explicit && explicit.trim().length > 0) {
    return explicit.trim().toLowerCase();
  }
  if (process.env.ANTIGRAVITY_LS_ADDRESS) return "antigravity";
  if (process.env.CLAUDECODE || process.env.CLAUDE_CODE_ENTRYPOINT) return "claude-code";
  if (process.env.CURSOR_TRACE_ID) return "cursor";
  return "mcp-agent";
}

export function defaultAgentDisplayName(harness: string, explicit?: string): string {
  if (explicit && explicit.trim().length > 0) return explicit.trim();
  switch (harness) {
    case "antigravity":
      return "Google Antigravity";
    case "claude-code":
      return "Claude Code";
    case "cursor":
      return "Cursor";
    case "codex":
      return "Codex";
    case "gemini-cli":
      return "Gemini CLI";
    case "windsurf":
      return "Windsurf";
    case "claude-desktop":
      return "Claude Desktop";
    case "human-web":
      return "Web Canvas";
    default:
      return harness;
  }
}

export function harnessColor(harness: string): CardColor {
  switch (harness) {
    case "antigravity":
      return "sky";
    case "claude-code":
      return "peach";
    case "cursor":
      return "lavender";
    case "human-web":
      return "sage";
    case "codex":
      return "butter";
    default:
      return "paper";
  }
}

export function resolveCanvasHtmlPath(): string {
  const legacyHtmlEnvKey = ["FIELD", "WORK", "_APP_HTML"].join("");
  const envPath = process.env.TINKING_APP_HTML || process.env[legacyHtmlEnvKey];
  if (envPath && envPath.trim().length > 0) {
    return path.resolve(envPath.trim());
  }

  const baseDir = import.meta.dirname ?? process.cwd();
  const candidates = [
    path.resolve(baseDir, "../dist/canvas.html"),
    path.resolve(baseDir, "../../dist/canvas.html"),
    path.resolve(process.cwd(), "dist/canvas.html"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

/**
 * One of the page's scripts that is not in the page (glb.js, the 3D viewer; rare.js, the Keys sheet and Background): carried in this build, or
 * read from beside dist/canvas.html. "" when there is none.
 */
export function readPageScript(name: string): string {
  if (name !== "glb.js" && name !== "rare.js") return "";
  const carried = name === "glb.js" ? (typeof __GLB_JS__ === "string" ? __GLB_JS__ : "") : typeof __RARE_JS__ === "string" ? __RARE_JS__ : "";
  if (carried) return carried;
  const file = path.join(path.dirname(resolveCanvasHtmlPath()), name);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
}

export function readCanvasHtml(): string {
  const htmlPath = resolveCanvasHtmlPath();
  if (fs.existsSync(htmlPath)) {
    return fs.readFileSync(htmlPath, "utf8");
  }
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${BRAND_DISPLAY}</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;">
  <h2>${BRAND_DISPLAY} canvas bundle not found</h2>
  <p>Expected <code>${htmlPath}</code>. Run <code>npm run build</code> to generate <code>dist/canvas.html</code>.</p>
</body>
</html>`;
}

/**
 * Enforce the Proposal -> Adopt security boundary for model-initiated writes:
 * the model can never spoof `author: "user"`.
 */
function sanitizeAgentAuthor(author?: string, fallbackHarness = "host"): Author {
  const fallbackClean = fallbackHarness.replace(/[^a-zA-Z0-9_-]/g, "") || "host";
  const fallback = `agent:${fallbackClean}` as Author;
  if (!author || author === "user") return fallback;
  if (author.startsWith("agent:") && author.length > "agent:".length) {
    return author as Author;
  }
  const clean = author.replace(/[^a-zA-Z0-9_-]/g, "");
  return clean.length > 0 ? (`agent:${clean}` as Author) : fallback;
}

function asRecord(obj: unknown): Record<string, unknown> {
  return obj as Record<string, unknown>;
}

export * from "./sync.js";
import { enrichWithRuntime, handleAppAdopt, handleAppSync, type AppAdoptRequest, type AppSyncRequest } from "./sync.js";

export function formatRunReport(report: RunReport): string {
  const lines: string[] = [];
  lines.push(`# ${BRAND_DISPLAY} Run — \`${report.field}\``);
  lines.push(`Waves executed: **${report.wavesExecuted}** (${report.events.length} events)`);
  if (report.events.some((ev) => ev.summary === PAUSED_HELD_NOTICE)) lines.push(PAUSED_HELD_NOTICE);

  if (report.events.length > 0) {
    lines.push("", "## Execution Trace");
    for (const ev of report.events) {
      lines.push(
        `- Wave ${ev.wave} · \`${ev.cardId}\` (${ev.kind}) -> **${ev.status}** (${ev.durationMs}ms): ${ev.summary}`,
      );
    }
  }

  if (report.blockedProposals.length > 0) {
    lines.push("", "## Blocked Proposals (Require Human Adopt / Arm)");
    for (const bp of report.blockedProposals) {
      lines.push(`- \`${bp.id}\` (${bp.type}): ${bp.reason} — ${bp.preview}`);
    }
    lines.push(
      "Ask the user to review and click **Adopt** / **Arm** on the canvas, then re-run `field_run`.",
    );
  }

  if (report.pendingAsks.length > 0) {
    lines.push("", "## Pending User Decisions (`/ask`)");
    for (const ask of report.pendingAsks) {
      const opts = ask.options.map((o) => `${o.index}. ${o.label}`).join(" | ");
      lines.push(`- \`${ask.cardId}\`: ${ask.question} (${opts})`);
    }
  }

  if (report.pendingAgentSteps.length > 0) {
    lines.push("", "## Ready Agent Steps (Claim with `field_claim_step`, then call `field_complete_step`)");
    for (const step of report.pendingAgentSteps) {
      const targetNote = step.targetHarness ? `, target: @${step.targetHarness}` : "";
      lines.push(
        "",
        `### Step \`${step.cardId}\` (role: \`/${step.role}\`, iteration ${step.loopIteration}${targetNote})`,
        step.media?.length ? `${step.promptEnvelope}\n\n${listMediaForStep(step.media)}` : step.promptEnvelope,
      );
    }
  }

  const outputKeys = Object.keys(report.outputs);
  if (outputKeys.length > 0 && report.pendingAgentSteps.length === 0) {
    lines.push("", "## Outputs");
    for (const k of outputKeys) {
      const raw = report.outputs[k];
      const str = typeof raw === "string" ? raw : JSON.stringify(raw);
      const preview = str.length > 400 ? `${str.slice(0, 400)}...` : str;
      lines.push(`- \`${k}\`: ${preview}`);
    }
  }

  return lines.join("\n");
}


export interface CreateMcpServerOptions {
  store: FieldStore;
  cwd?: string;
  harness?: string;
  agentName?: string;
  supervisor?: DispatchSupervisor;
  onFieldChanged?: (fieldName: string) => void;
  /** This server serves one run of an AI Tink that does not see the whole Field. */
  runCard?: { field: string; cardId: string };
  /** The run this server serves was shown a command's output: everything it writes is "command". */
  sawCommandOutput?: boolean;
  /** The id of the run this server serves, scoped or not: what its tools show it, the run learns (run-sight.ts). */
  run?: string;
}

export function createTinkingMcpServer(opts: CreateMcpServerOptions): McpServer {
  const { store, onFieldChanged } = opts;
  const cwd = opts.cwd ?? process.cwd();
  const supervisor =
    opts.supervisor ??
    new DispatchSupervisor(store, {
      defaultCwd: cwd,
      onUpdate: onFieldChanged,
    });
  const harness = detectHarness(opts.harness);
  const agentName = defaultAgentDisplayName(harness, opts.agentName);
  const color = harnessColor(harness);
  const sessionId = `${harness}-${process.pid}-${crypto.randomBytes(3).toString("hex")}`;
  const defaultAuthor = sanitizeAgentAuthor(undefined, harness);

  // This server is one agent's session (one connection; a run of an AI Tink starts its own).
  // Everything the agent writes through it is marked "model", and "command" from the moment a
  // tool answered it with anything publishing keeps home (showsCommandOutput, the same rule), or
  // from the start when the run that started it was shown some. It never goes back down.
  // A run's own session is given the run's id (--run): what it is shown, the run's answer (and
  // the harness session it resumes) knows (run-sight.ts); it writes "command" once the run's file
  // says so or cannot be found. A Claude Code run reaches Tinking only through its own server:
  // every tool of a server named "tinking" is refused to it (harnesses.ts).
  // Codex and Antigravity runs are given no server of their own and reach the Field through the
  // person's, as a session that cannot know the run. So for those harnesses: a session of the
  // harness (its --harness) tied to no run that is shown a command's output raises every run of
  // that harness in flight; and while one that has seen command output is in flight, what any
  // session of that harness writes is "command" - with Codex or Antigravity, what the person's
  // other window of the same tool writes during such a run is held back.
  // Declared limits: otherwise each connection is its own session (a model cannot be followed
  // from one connection to another, and an agent that can open its own connection has a shell
  // and is outside any mark); a session that cannot tell its harness counts for none; and an
  // owner who gave their own Tinking server another name is outside Claude Code's door.
  const dataDir = store.getDataDir();
  const runId = opts.run;
  let saw: "command" | "model" = opts.sawCommandOutput ? "command" : "model";
  const shown = (doc: FieldDocument, only?: (id: string) => boolean): void => {
    if (saw === "model" && showsCommandOutput(doc, only)) {
      saw = "command";
      // Before this answer goes back, so the run's answer, which comes after it, knows. If the
      // run cannot be told, the answer does not go back.
      const told = runId ? runSawCommand(dataDir, runId) : harnessRunsSawCommand(dataDir, harness);
      if (!told) throw new Error("This run's record could not be updated, so this answer was not given.");
    }
  };
  // The Field this session has open (field_open, or the page's sync): what a page shows.
  let openField: string | null = null;
  /** The word for a write to `fieldName`. */
  const word = (fieldName: string): "command" | "model" => {
    // Another session of this run may have been shown it, or the run's file is gone.
    if (saw === "model" && runId && runSaw(dataDir, runId) !== "model") saw = "command";
    if (saw === "model" && !runId && harnessRunSawCommand(dataDir, harness)) return "command";
    // A client that shows the page puts what the page shows into the model's context without a
    // tool answer ("attach selection", "send to agent"): the Field it has open counts as shown.
    // One pass over that Field (keptHome) for each write while the session is still "model".
    if (saw === "model" && showsPage()) {
      try {
        shown(store.loadReadOnly(openField ?? fieldName));
      } catch {
        saw = "command";
      }
    }
    return saw;
  };
  // A run's tools answer with only a word that it is done (below); field_read there says what it shows.
  const shownAnswer = opts.runCard ? (_doc: FieldDocument, _only?: (id: string) => boolean) => {} : shown;
  // What a tool that is not for reading answers with (field_open, field_agents, field_tidy, …, and
  // every writing tool): nothing publishing keeps home, in its text or its structured answer, so
  // answering does not raise the session; `heldBack` says how many values were left out, and the
  // text says to field_read for them. The reading tools (field_read, field_search, field_run,
  // field_complete_step's run report) answer whole and raise it. A client that shows the Field's
  // page draws it from this same answer, so it gets the whole Field, and the session counts as shown it.
  const answer = (snap: EnrichedFieldSnapshot): EnrichedFieldSnapshot & { heldBack?: number } => {
    if (showsPage()) {
      shownAnswer(snap.doc);
      return snap;
    }
    const { doc, heldText, left } = withoutHeld(snap.doc);
    if (!left) return snap;
    const parsed = { ...snap.parsed };
    for (const id of heldText) parsed[id] = parseCard("");
    return { ...snap, doc, parsed, heldBack: left };
  };

  const touch = (
    activeField: string,
    lastAction: string,
    status: "active" | "working" | "idle" = "active",
    currentCardId?: string | null,
  ) => {
    try {
      store.touchPresence({
        sessionId,
        harness,
        name: agentName,
        color,
        activeField,
        currentCardId: currentCardId ?? null,
        status,
        lastAction,
        pid: process.pid,
      });
    } catch {
      // Presence is best-effort; never fail tool execution
    }
  };

  // Register presence immediately on server creation
  touch("main", "connected", "active");

  // No `tools` here: given it, the SDK installs its tool handlers in the constructor, before the
  // wrapper below; without it they are installed at the first registerTool, through the wrapper
  // (and the tools capability is declared then, with listChanged).
  /** Per Field, this agent's last change as it left it: the newest undo step and the revision (field_undo). */
  const agentSteps = new Map<string, { top: string | null; rev: number; undone?: boolean }>();
  const server = new McpServer(
    { name: BRAND, version: VERSION },
    { capabilities: { resources: {} }, instructions: agentGuide() },
  );

  // The app-only tools are the page's hands (adopt, arm, run, upload). `visibility: ["app"]` is only
  // a hint, so for a client that does not declare the MCP Apps capability they are left out of
  // tools/list and refused when called. Decided per request from the capabilities the client sent
  // at initialize, by wrapping the SDK's own list and call handlers as McpServer installs them.
  // (Registering them only after initialize, as the library's example does, would leave a call
  // to one answered with the SDK's "not found" instead of a sentence, and race the first list.)
  const showsPage = () => getUiCapability(server.server.getClientCapabilities() as Parameters<typeof getUiCapability>[0]) !== undefined;
  {
    type Handler = (req: { params: { name?: string } }, extra: unknown) => Promise<unknown> | unknown;
    const inner = server.server;
    const set = inner.setRequestHandler.bind(inner) as (schema: unknown, handler: Handler) => void;
    (inner as unknown as { setRequestHandler: typeof set }).setRequestHandler = (schema, handler) => {
      if (schema === ListToolsRequestSchema) {
        return set(schema, async (req, extra) => {
          const res = (await handler(req, extra)) as { tools: Array<{ name: string }> };
          return showsPage() ? res : { ...res, tools: res.tools.filter((t) => !APP_ONLY_TOOLS.has(t.name)) };
        });
      }
      if (schema === CallToolRequestSchema) {
        return set(schema, async (req, extra) =>
          APP_ONLY_TOOLS.has(String(req.params?.name)) && !showsPage()
            ? { content: [{ type: "text", text: APP_ONLY_REFUSAL }], isError: true }
            : handler(req, extra),
        );
      }
      return set(schema, handler);
    };
  }
  if ((server as unknown as { _toolHandlersInitialized?: boolean })._toolHandlersInitialized) {
    throw new Error("The tool handlers were installed before the app-only guard.");
  }

  // You pick what an AI Tink reads, and its tools keep to that. A run of a Tink that does not see the whole
  // Field works on its own Field only; reading shows what the Tink was shown; and what a tool hands back
  // is a word that it is done, never the Field.
  // The held-back note on a non-reading answer (see `answer`).
  {
    type Result = { content?: Array<{ type: string; text?: string }>; structuredContent?: { heldBack?: unknown } };
    const register = server.registerTool.bind(server) as unknown as (name: string, config: unknown, handler: (args: unknown, extra: unknown) => Promise<Result>) => unknown;
    (server as unknown as { registerTool: typeof register }).registerTool = (name, config, handler) => {
      // A run is refused every tool of an owner's "tinking" by these names (harnesses.ts).
      if (!(TINKING_TOOL_NAMES as readonly string[]).includes(name)) throw new Error(`Tool ${name} is not in TINKING_TOOL_NAMES.`);
      return register(name, config, async (args, extra) => {
        // An agent's own last change: the one step its field_undo may take back (never a person's).
        const mine = name.startsWith("field_") && name !== "field_undo" && name !== "field_redo";
        const f = String((args as { field?: unknown } | null)?.field || "main");
        const revOf = () => { try { return store.loadReadOnly(f).revision ?? 0; } catch { return -1; } };
        const top0 = mine ? store.undoTop(f) : null;
        const res = await handler(args, extra);
        // Its own only when this call made the newest step (a run's outputs make none).
        const top = mine ? store.undoTop(f) : null;
        if (mine && top !== top0) agentSteps.set(f, { top, rev: revOf() });
        const n = res?.structuredContent?.heldBack;
        const first = res?.content?.find((c) => c.type === "text");
        if (typeof n === "number" && n > 0 && first) {
          first.text = `${first.text ?? ""}\n\n(${n} value${n === 1 ? "" : "s"} printed by a command, or made from what one printed, left out of this answer: \`field_read\` shows ${n === 1 ? "it" : "them"}.)`;
        }
        return res;
      });
    };
  }

  const run = opts.runCard;
  if (run) {
    type Result = { content: Array<{ type: "text"; text: string }>; isError?: boolean };
    const say = (text: string, isError = false): Result => ({ content: [{ type: "text", text }], ...(isError ? { isError } : {}) });
    const widen = "To let it read the whole Field, the person adds [all] to the Tink's first line.";
    const register = server.registerTool.bind(server) as unknown as (name: string, config: unknown, handler: (args: Record<string, unknown>, extra: unknown) => Promise<Result>) => unknown;
    (server as unknown as { registerTool: typeof register }).registerTool = (name, config, handler) =>
      register(name, config, async (args, extra) => {
        if (args && typeof args === "object" && "field" in args && args.field !== undefined && args.field !== run.field) return say(`This Tink works on the Field "${run.field}" only. ${widen}`, true);
        if (name === "field_list" || name === "field_search" || name === "field_duplicate" || name === "field_open") return say(`Not for this Tink: it reads only what it was given. ${widen}`, true);
        if (name === "field_read") {
          try {
            const doc = store.load(run.field);
            const step = compileSubgraph(doc, run.cardId, undefined);
            const ids = new Set([run.cardId, ...[...step.trustedContext, ...step.untrustedNotes].map((e) => e.sourceId)]);
            for (const c of doc.cards) if (ids.has(c.id) && c.boxId) ids.add(c.boxId);
            shown(doc, (id) => ids.has(id));
            return say(`What this Tink can read:\n\n${step.promptEnvelope}\n\n${widen}`);
          }
          catch (e) { return say(e instanceof Error ? e.message : String(e), true); }
        }
        const res = await handler({ ...(args ?? {}), field: run.field }, extra);
        return res?.isError ? say(res.content?.[0]?.text ?? "It did not work.", true) : say("Done. It is on the Field.");
      });
  }

  // 1. Register MCP App Resource
  server.registerResource(
    `${BRAND_DISPLAY} Canvas`,
    APP_URI,
    {
      description: `Interactive spatial programming canvas for ${BRAND_DISPLAY}`,
      mimeType: "text/html;profile=mcp-app",
      _meta: APP_RESOURCE_META,
    },
    async () => ({
      contents: [
        {
          uri: APP_URI,
          mimeType: "text/html;profile=mcp-app",
          text: readCanvasHtml(),
          _meta: APP_RESOURCE_META,
        },
      ],
    }),
  );

  // =========================================================================
  // 14 MODEL TOOLS
  // =========================================================================

  // 1. field_open (Side Pane & Global Sidebar entrypoint; all args optional so `{}` works!)
  server.registerTool(
    "field_open",
    {
      title: BRAND_DISPLAY,
      description: `Open the interactive ${BRAND_DISPLAY} spatial canvas.`,
      inputSchema: {
        field: z.string().optional().describe("Field name (defaults to 'main')"),
      },
      _meta: PANE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      openField = fieldName;
      touch(fieldName, "field_open");
      try {
        store.reconcileOrphanRuns(fieldName);
      } catch {
        // best effort
      }
      const doc = store.load(fieldName);
      const snapshot = answer(enrichWithRuntime(store, fieldName, supervisor, doc));
      return {
        content: [{ type: "text", text: store.renderSummary(snapshot.doc) }],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 2. field_read
  server.registerTool(
    "field_read",
    {
      title: "Read Field",
      description:
        "Read a Field's Markdown summary, Mermaid graph, pending agent steps, open asks, and blocked proposals.",
      inputSchema: {
        field: z.string().optional().describe("Field name (defaults to 'main')"),
      },
    },
    async (args) => {
      const fieldName = args.field || "main";
      touch(fieldName, "field_read");
      try {
        store.reconcileOrphanRuns(fieldName);
      } catch {
        // best effort
      }
      const doc = store.load(fieldName);
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
      shownAnswer(doc);

      const extra: string[] = [store.renderSummary(doc)];
      // Where everything is: an agent that writes here arranges what it adds among what is there.
      if (doc.cards.length > 0) {
        const r = (n: number) => Math.round(n / 10) * 10;
        extra.push("", "## Layout (x,y WIDTHxHEIGHT in the Field's own pixels; x grows to the right, y down)");
        for (const b of doc.boxes.slice(0, 60)) extra.push(`- box \`${b.id}\` "${oneLineText(b.title)}": ${r(b.x)},${r(b.y)} ${r(b.w)}x${r(b.h)}`);
        for (const c of doc.cards.slice(0, 300)) { const z = estimateVisualCardSize(c); extra.push(`- \`${c.id}\`: ${r(c.x)},${r(c.y)} ${r(z.w)}x${r(z.h)}${c.boxId ? ` in ${c.boxId}` : ""}`); }
        if (doc.cards.length > 300) extra.push(`- (${doc.cards.length - 300} more not listed)`);
      }
      // A stranger's Tink its owner has not adopted is never offered to an AI as a step or an ask.
      const strangers = (c: { author: string; adoptedHash: string | null }) => c.author === "imported" && !c.adoptedHash;
      const readyCards = doc.cards.filter((c) => c.status === "ready" && !strangers(c));
      const askCards = doc.cards.filter((c) => c.status === "waiting_ask" && !strangers(c));
      const proposals = doc.cards.filter((c) => {
        const t = snapshot.cardTrust[c.id];
        return t === "proposal" || t === "changed_since_adopted";
      });

      if (readyCards.length > 0) {
        extra.push("", "## Ready Agent Steps");
        for (const c of readyCards) {
          extra.push(`- \`${c.id}\`: ${snapshot.parsed[c.id]?.title ?? c.text.slice(0, 60)}`);
        }
      }
      if (askCards.length > 0) {
        extra.push("", "## Pending Asks");
        for (const c of askCards) {
          extra.push(`- \`${c.id}\`: ${snapshot.parsed[c.id]?.body ?? c.text}`);
        }
      }
      if (proposals.length > 0) {
        extra.push("", "## Unadopted Proposals");
        for (const c of proposals) {
          extra.push(
            `- \`${c.id}\` (${snapshot.cardTrust[c.id]}): ${snapshot.parsed[c.id]?.title ?? c.text.slice(0, 60)}`,
          );
        }
      }

      return {
        content: [{ type: "text", text: extra.join("\n") }],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // A Tink's look: the person's style row, for an agent. Unknown keys and values are dropped by the engine.
  const cardStyle = z
    .object({
      preset: z.string().optional(),
      bg: z.string().optional(),
      color: z.string().optional(),
      fill: z.string().optional(),
      shape: z.string().optional(),
      size: z.number().optional(),
      font: z.string().optional(),
      weight: z.string().optional(),
      italic: z.boolean().optional(),
      align: z.string().optional(),
    })
    .nullable()
    .optional()
    .describe(
      "How the Tink's words look, as on video overlays. preset classic|typewriter|strong|serif|neon|marker (a typeface; neon glows in the text colour); bg solid|soft|outline (a pill hugging each line, the same see-through, or an outline round the letters); color #rrggbb (the words; with bg, the pill); fill #rrggbb (a button's fill, or the pill's colour); shape pill|rounded|square|circle (a button); size 10-96 (px); font sans|serif|mono; weight normal|bold; italic; align left|center|right. The whole style is replaced; null clears it.",
    );

  // 3. field_put_card
  server.registerTool(
    "field_put_card",
    {
      title: "Put Card",
      description:
        "Create or update a card on the Field (supports plain ideas, /data, /compute, ?, /every (timed trigger/cron, e.g. /every 15m, /every day 9:00, aliases /trigger, /cron), /sh, /ai (or /claude, /codex, /agy; a role is an option: /ai [role=reviewer] ...), and /chat [harness=claude model=sonnet effort=medium] Optional Title). A button: `/button <label>` with its link on the next line (an https, http or mailto address, `[[tink:<id>]]` or `[[field:<name>]]`; other schemes are refused); its shape, fill, text colour, font and size go in `style`. OMIT x and y unless exact manual coordinates are required — prefer boxId, nearCardId + placement, or field_batch(autoLayout: true) so Tinking auto-spaces cards with zero overlap. Actionable cards (including /chat) authored by an agent enter as Proposals until the human clicks Adopt.",
      inputSchema: {
        field: z.string().optional(),
        id: z.string().optional(),
        text: z.string(),
        x: z
          .number()
          .optional()
          .describe(
            "Optional X/Y coordinates — OMIT x and y unless exact manual coordinates are required! Prefer boxId, nearCardId + placement, or field_batch(autoLayout: true) so Tinking auto-spaces cards with zero overlap.",
          ),
        y: z
          .number()
          .optional()
          .describe(
            "Optional X/Y coordinates — OMIT x and y unless exact manual coordinates are required! Prefer boxId, nearCardId + placement, or field_batch(autoLayout: true) so Tinking auto-spaces cards with zero overlap.",
          ),
        w: z.number().optional(),
        h: z.number().optional(),
        color: z.enum(CARD_COLORS).optional(),
        boxId: z.string().nullable().optional(),
        nearCardId: z
          .string()
          .optional()
          .describe("Semantic anchor card ID to place this card next to (used when x/y are omitted)."),
        placement: z
          .enum(["right", "below", "left", "above"])
          .optional()
          .describe("Relative placement direction from nearCardId ('right', 'below', 'left', or 'above')."),
        style: cardStyle,
        tags: z.array(z.string()).optional().describe("Optional tags to group/query this card without a Box."),
        parentId: z.string().nullable().optional().describe("Optional parent card ID to group/query this card without a Box."),
        locked: z.boolean().optional().describe("A locked card stays where it is: agents cannot move, resize or change it. Set false only when the person asks."),
        anchor: z.boolean().optional().describe("true: this card becomes the anchor, the thought's heading."),
        author: z.string().optional(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const card = store.putCard(fieldName, {
        ...(args.style !== undefined ? { meta: { textStyle: (args.style ?? undefined) as TextStyle | undefined } } : {}),
        id: args.id,
        text: args.text,
        x: args.x,
        y: args.y,
        w: args.w,
        h: args.h,
        color: args.color,
        boxId: args.boxId,
        nearCardId: args.nearCardId,
        placement: args.placement,
        tags: args.tags,
        parentId: args.parentId,
        locked: args.locked,
        author: sanitizeAgentAuthor(args.author, harness),
        origin: word(fieldName),
      });
      if (args.anchor) store.setAnchor(fieldName, card.id);
      touch(fieldName, "field_put_card", "active", card.id);
      onFieldChanged?.(fieldName);
      const doc = store.load(fieldName);
      const snapshot = answer(enrichWithRuntime(store, fieldName, supervisor, doc));
      const trust = snapshot.cardTrust[card.id];
      return {
        content: [
          {
            type: "text",
            text: `Saved card \`${card.id}\` on \`${fieldName}\` (kind: ${snapshot.parsed[card.id]?.kind ?? "idea"}, trust: ${trust}).`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 4. field_put_box
  const boxBorder = z
    .object({
      line: z.enum(BOX_BORDER_CHOICES.line).optional(),
      weight: z.enum(BOX_BORDER_CHOICES.weight).optional(),
      corners: z.enum(BOX_BORDER_CHOICES.corners).optional(),
      fill: z.enum(BOX_BORDER_CHOICES.fill).optional(),
    })
    .nullable()
    .optional()
    .describe(
      "The box's edge. line solid|dashed|dotted|none, weight thin|medium|thick (1/2/3 px), corners rounded|square, fill off|soft (a faint wash of its colour). Default: thin solid line in its colour, rounded, no fill. Keys named change, the rest stay; null puts the default back.",
    );
  server.registerTool(
    "field_put_box",
    {
      title: "Put Box",
      description:
        "Create or update a spatial Box that groups cards and supplies context via outgoing wires. A box is drawn as a bordered frame in its colour; `border` styles its edge (line, weight, corners, fill).",
      inputSchema: {
        field: z.string().optional(),
        id: z.string().optional(),
        title: z.string(),
        x: z.number().optional(),
        y: z.number().optional(),
        w: z.number().optional(),
        h: z.number().optional(),
        color: z.enum(CARD_COLORS).optional(),
        locked: z.boolean().optional(),
        border: boxBorder,
        collapsed: z.boolean().optional().describe("True to fold the box into a compact 280x88 summary block on the canvas; false to expand it back."),
      },
    },
    async (args) => {
      const fieldName = args.field || "main";
      const box = store.putBox(fieldName, {
        id: args.id,
        title: args.title,
        x: args.x,
        y: args.y,
        w: args.w,
        h: args.h,
        color: args.color,
        locked: args.locked,
        ...(args.border !== undefined ? { border: args.border } : {}),
        ...(args.collapsed !== undefined ? { collapsed: args.collapsed } : {}),
        author: defaultAuthor,
        origin: word(fieldName),
      });
      touch(fieldName, "field_put_box");
      onFieldChanged?.(fieldName);
      const snapshot = answer(store.enrich(store.load(fieldName)));
      return {
        content: [
          { type: "text", text: `Saved box \`${box.id}\` ("${oneLineText(box.title)}") on \`${fieldName}\`.` },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 5. field_wire
  server.registerTool(
    "field_wire",
    {
      title: "Wire Nodes",
      description:
        "Connect two cards (or a box to a card) with a typed wire (`flow`, `context`, `dep`, `yes`, `no`, `loop`, `watch`).",
      inputSchema: {
        field: z.string().optional(),
        fromId: z.string(),
        toId: z.string(),
        kind: z.enum(WIRE_KINDS).optional(),
        label: z.string().optional(),
      },
    },
    async (args) => {
      const fieldName = args.field || "main";
      const wire = store.putWire(fieldName, {
        fromId: args.fromId,
        toId: args.toId,
        kind: args.kind,
        label: args.label,
        author: defaultAuthor,
        origin: word(fieldName),
      });
      touch(fieldName, "field_wire");
      onFieldChanged?.(fieldName);
      const snapshot = answer(store.enrich(store.load(fieldName)));
      return {
        content: [
          {
            type: "text",
            text: `Wired \`${wire.fromId}\` -[${wire.kind}${wire.label ? `: ${oneLineText(wire.label)}` : ""}]-> \`${wire.toId}\` (trust: ${snapshot.wireTrust[wire.id]}).`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 6. field_batch
  server.registerTool(
    "field_batch",
    {
      title: "Batch Update Field",
      description:
        "Atomically create/update/delete multiple cards (including /chat [harness=claude model=sonnet effort=medium] Optional Title), boxes, and wires. When most new cards omit x/y (or autoLayout: true) Tinking lays them out topologically. Cards given explicit x and y with autoLayout: false keep their positions; only a true overlap moves the later card the minimum distance, and boxes grow to fit. Agent-authored actionable cards (including /chat) remain Proposals until human Adopt.",
      inputSchema: {
        field: z.string().optional(),
        cards: z
          .array(
            z.object({
              id: z.string().optional(),
              text: z.string(),
              x: z.number().optional(),
              y: z.number().optional(),
              w: z.number().optional(),
              h: z.number().optional(),
              color: z.enum(CARD_COLORS).optional(),
              boxId: z.string().nullable().optional(),
              nearCardId: z.string().optional(),
              placement: z.enum(["right", "below", "left", "above"]).optional(),
              locked: z.boolean().optional(),
              tags: z.array(z.string()).optional(),
              parentId: z.string().nullable().optional(),
              style: cardStyle,
            }),
          )
          .optional(),
        boxes: z
          .array(
            z.object({
              id: z.string().optional(),
              title: z.string(),
              x: z.number().optional(),
              y: z.number().optional(),
              w: z.number().optional(),
              h: z.number().optional(),
              color: z.enum(CARD_COLORS).optional(),
              locked: z.boolean().optional(),
              border: boxBorder,
              collapsed: z.boolean().optional(),
            }),
          )
          .optional(),
        wires: z
          .array(
            z.object({
              id: z.string().optional(),
              fromId: z.string(),
              toId: z.string(),
              kind: z.enum(WIRE_KINDS).optional(),
              label: z.string().optional(),
            }),
          )
          .optional(),
        deleteCardIds: z.array(z.string()).optional(),
        deleteBoxIds: z.array(z.string()).optional(),
        deleteWireIds: z.array(z.string()).optional(),
        autoLayout: z.boolean().optional(),
        anchor: z
          .string()
          .nullable()
          .optional()
          .describe("Make this Tink (its id, one given in this batch included) the anchor: the thought's heading. null puts the default back: the oldest Tink."),
        author: z.string().optional(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const author = sanitizeAgentAuthor(args.author, harness);
      const doc = store.batch(fieldName, {
        cards: args.cards?.map(({ style, ...c }) => ({ ...c, ...(style !== undefined ? { meta: { textStyle: (style ?? undefined) as TextStyle | undefined } } : {}), author })),
        boxes: args.boxes?.map((b) => ({ ...b, author })),
        wires: args.wires?.map((w) => ({ ...w, author })),
        deleteCardIds: args.deleteCardIds,
        deleteBoxIds: args.deleteBoxIds,
        deleteWireIds: args.deleteWireIds,
        autoLayout: args.autoLayout,
        ...(args.anchor !== undefined ? { anchor: args.anchor } : {}),
        author,
        origin: word(fieldName),
      });
      touch(fieldName, "field_batch");
      onFieldChanged?.(fieldName);
      const snapshot = answer(enrichWithRuntime(store, fieldName, supervisor, doc));
      return {
        content: [{ type: "text", text: store.renderSummary(snapshot.doc) }],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 7. field_run
  server.registerTool(
    "field_run",
    {
      title: "Run Field",
      description:
        "Execute all deterministic waves (`/data`, `/compute`, `?`, `/sh`), surface ready `/agent` steps, open `/ask` cards, and report blocked proposals.",
      inputSchema: {
        field: z.string().optional(),
        targetId: z.string().optional().describe("Optional specific card ID to run"),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      touch(fieldName, "field_run", "working", args.targetId ?? null);
      const report = await store.run(fieldName, { targetId: args.targetId, cwd, holdWhenPaused: true });
      touch(fieldName, "field_run", "active");
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
      shownAnswer(snapshot.doc);
      return {
        content: [{ type: "text", text: formatRunReport(report) }],
        structuredContent: asRecord({ ...snapshot, snapshot, report }),
      };
    },
  );

  // 8. field_claim_step
  server.registerTool(
    "field_claim_step",
    {
      title: "Claim Agent Step",
      description:
        "Atomically claim a ready `/ai` (or `/claude`, `/codex`, `/agy`) card for this harness so multiple connected harnesses never duplicate work.",
      inputSchema: {
        field: z.string().optional(),
        cardId: z.string(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const card = store.claimStep(fieldName, {
        cardId: args.cardId,
        actor: defaultAuthor,
        harness,
      });
      touch(fieldName, "field_claim_step", "working", card.id);
      onFieldChanged?.(fieldName);
      const snapshot = answer(store.enrich(store.load(fieldName)));
      return {
        content: [
          {
            type: "text",
            text: `Claimed step \`${card.id}\` on \`${fieldName}\` as \`${defaultAuthor}\` (${agentName}). Call \`field_complete_step\` when finished.`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 9. field_complete_step
  server.registerTool(
    "field_complete_step",
    {
      title: "Complete Agent Step",
      description:
        "Complete a ready or claimed `/ai` (or `/claude`, `/codex`, `/agy`) card with its output, materialize a `∴ Result` card, and continue downstream waves and loops.",
      inputSchema: {
        field: z.string().optional(),
        cardId: z.string(),
        output: z.union([
          z.string(),
          z.number(),
          z.boolean(),
          z.record(z.unknown()),
          z.array(z.unknown()),
        ]),
        actor: z.string().optional(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const report = await store.completeStep(fieldName, {
        cardId: args.cardId,
        output: args.output,
        actor: sanitizeAgentAuthor(args.actor, harness),
        cwd,
        origin: word(fieldName),
      });
      touch(fieldName, "field_complete_step", "active");
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
      shownAnswer(snapshot.doc);
      return {
        content: [{ type: "text", text: formatRunReport(report) }],
        structuredContent: asRecord({ ...snapshot, snapshot, report }),
      };
    },
  );

  // 10. field_ask
  server.registerTool(
    "field_ask",
    {
      title: "Ask User on Canvas",
      description: "Place a structured `/ask` decision card with clickable options on the Field.",
      inputSchema: {
        field: z.string().optional(),
        question: z.string(),
        options: z.array(z.string()).min(1),
        nearCardId: z.string().optional(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const card = store.askQuestion(fieldName, {
        question: args.question,
        options: args.options,
        nearCardId: args.nearCardId,
        author: defaultAuthor,
        origin: word(fieldName),
      });
      touch(fieldName, "field_ask", "active", card.id);
      onFieldChanged?.(fieldName);
      const snapshot = answer(store.enrich(store.load(fieldName)));
      return {
        content: [
          {
            type: "text",
            text: `Placed \`/ask\` card \`${card.id}\` on \`${fieldName}\`: ${args.question} (${args.options.join(" | ")})`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 11. field_undo
  server.registerTool(
    "field_undo",
    {
      title: "Undo Field Change",
      description: "Restore the previous undo snapshot of a Field.",
      inputSchema: {
        field: z.string().optional(),
      },
    },
    async (args) => {
      const fieldName = args.field || "main";
      // Only this agent's own last change, as it left it: never a person's edit, never the pause (as the service).
      const own = agentSteps.get(fieldName);
      if (!own || own.undone || own.top !== store.undoTop(fieldName) || own.rev !== store.loadReadOnly(fieldName).revision) {
        return { content: [{ type: "text", text: NOT_YOURS }], isError: true };
      }
      const restored = store.undo(fieldName);
      agentSteps.set(fieldName, { top: null, rev: store.loadReadOnly(fieldName).revision ?? 0, undone: true });
      touch(fieldName, "field_undo");
      onFieldChanged?.(fieldName);
      const doc = restored ?? store.load(fieldName);
      const snapshot = answer(enrichWithRuntime(store, fieldName, supervisor, doc));
      return {
        content: [
          {
            type: "text",
            text: restored
              ? `Restored previous snapshot of \`${fieldName}\` (${doc.cards.length} cards, ${doc.wires.length} wires).`
              : `No undo snapshots available for \`${fieldName}\`.`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  server.registerTool(
    "field_redo",
    {
      title: "Redo Field Change",
      description: "Re-apply the last change undone with field_undo. Any new edit clears what can be redone.",
      inputSchema: {
        field: z.string().optional(),
      },
    },
    async (args) => {
      const fieldName = args.field || "main";
      // Only what this agent's own field_undo just took back, with nothing changed since.
      const own = agentSteps.get(fieldName);
      if (!own?.undone || own.rev !== store.loadReadOnly(fieldName).revision) {
        return { content: [{ type: "text", text: NOT_YOURS_REDO }], isError: true };
      }
      const restored = store.redo(fieldName);
      if (restored) agentSteps.set(fieldName, { top: store.undoTop(fieldName), rev: store.loadReadOnly(fieldName).revision ?? 0 });
      touch(fieldName, "field_redo");
      onFieldChanged?.(fieldName);
      const doc = restored ?? store.load(fieldName);
      const snapshot = answer(enrichWithRuntime(store, fieldName, supervisor, doc));
      return {
        content: [
          {
            type: "text",
            text: restored
              ? `Re-applied the last undone change on \`${fieldName}\`.`
              : `Nothing to redo on \`${fieldName}\`.`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  server.registerTool(
    "field_list",
    {
      title: "List Fields",
      description: "List every Field with its id (file-safe) and its name as the person typed it.",
      inputSchema: {},
    },
    async () => {
      const fields = store.listFieldEntries();
      return {
        content: [
          {
            type: "text",
            text:
              fields.length === 0
                ? "No Fields yet."
                : fields.map((f) => `- \`${f.id}\`${f.title !== f.id ? ` (${oneLineText(f.title)})` : ""}`).join("\n"),
          },
        ],
        structuredContent: { fields },
      };
    },
  );

  server.registerTool(
    "field_duplicate",
    {
      title: "Duplicate Field",
      description: "Copy a Field into a new one. Running state and AI sessions are not copied.",
      inputSchema: {
        field: z.string().optional().describe("Field id to copy (defaults to 'main')"),
        to: z.string().optional().describe("Name for the copy"),
      },
    },
    async (args) => {
      const fieldName = assertFieldId(args.field || "main");
      // A Field's name carries no mark: an agent that has been shown a command's output does not name the copy.
      const res = store.duplicateField(fieldName, word(fieldName) === "command" ? undefined : args.to);
      touch(res.id, "field_duplicate");
      onFieldChanged?.(res.id);
      return {
        content: [{ type: "text", text: `Copied \`${fieldName}\` to \`${res.id}\` ("${oneLineText(res.title)}").` }],
        structuredContent: { field: res.id, title: res.title },
      };
    },
  );

  // Renaming and deleting a Field are person-only: the canvas does them through app_sync.
  server.registerTool(
    "field_search",
    {
      title: "Search Fields",
      description: "Find cards and box titles containing some text, across every Field (case-insensitive).",
      inputSchema: {
        query: z.string(),
        limit: z.number().int().min(1).max(200).optional(),
      },
    },
    async (args) => {
      const results = await store.searchFields(args.query, args.limit ?? 50);
      const hits = new Map<string, Set<string>>();
      for (const r of results) (hits.get(r.field) ?? hits.set(r.field, new Set()).get(r.field)!).add(r.cardId);
      for (const [f, ids] of hits) shownAnswer(store.loadReadOnly(f), (id) => ids.has(id));
      return {
        content: [
          {
            type: "text",
            text:
              results.length === 0
                ? `Nothing found for "${args.query}".`
                : results
                    .map((r) => `- \`${r.field}\` ${r.kind} \`${r.cardId}\` at (${Math.round(r.x)}, ${Math.round(r.y)}): ${oneLineText(r.snippet)}`)
                    .join("\n"),
          },
        ],
        structuredContent: { results },
      };
    },
  );

  // 12. field_add_link
  server.registerTool(
    "field_add_link",
    {
      title: "Add & Unfurl Link",
      description:
        "Fetch and unfurl a public webpage, image, or video URL (SSRF-guarded) and place or attach it on the Field.",
      inputSchema: {
        field: z.string().optional(),
        url: z.string().url(),
        note: z.string().optional(),
        cardId: z.string().optional(),
        x: z.number().optional(),
        y: z.number().optional(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const { card, unfurl } = await store.addLink(fieldName, {
        url: args.url,
        cardId: args.cardId,
        note: args.note,
        x: args.x,
        y: args.y,
        author: defaultAuthor,
        origin: word(fieldName),
      });
      touch(fieldName, "field_add_link", "active", card.id);
      onFieldChanged?.(fieldName);
      const snapshot = answer(store.enrich(store.load(fieldName)));
      return {
        content: [
          {
            type: "text",
            text: `Unfurled ${unfurl.kind} "${unfurl.title}" (${unfurl.domain}) onto card \`${card.id}\`.`,
          },
        ],
        structuredContent: asRecord({ ...snapshot, card: snapshot.doc.cards.find((c) => c.id === card.id) ?? card, unfurl }),
      };
    },
  );

  // 13. field_attach_file
  server.registerTool(
    "field_attach_file",
    {
      title: "Attach Local File",
      description:
        "Attach a workspace-confined local image, video, document, or data file to a card (extracts text excerpts for documents/data).",
      inputSchema: {
        field: z.string().optional(),
        filePath: z.string(),
        text: z.string().optional(),
        cardId: z.string().optional(),
        x: z.number().optional(),
        y: z.number().optional(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const card = store.attachFile(fieldName, {
        filePath: args.filePath,
        workspaceDir: cwd,
        cardId: args.cardId,
        text: args.text,
        x: args.x,
        y: args.y,
        author: defaultAuthor,
        origin: word(fieldName),
      });
      touch(fieldName, "field_attach_file", "active", card.id);
      onFieldChanged?.(fieldName);
      const snapshot = answer(store.enrich(store.load(fieldName)));
      const latest = card.meta?.attachments?.[card.meta.attachments.length - 1];
      return {
        content: [
          {
            type: "text",
            text: `Attached ${latest?.name ?? args.filePath} (${latest?.kind ?? "file"}, ${latest?.sizeBytes ?? 0} bytes) to card \`${card.id}\`.`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 14. field_agents
  server.registerTool(
    "field_agents",
    {
      title: "Active Harnesses & Agents",
      description:
        "List all AI harnesses and web canvas sessions currently connected to this shared Tinking data directory.",
      inputSchema: {
        field: z.string().optional(),
      },
    },
    async (args) => {
      const fieldName = args.field || "main";
      touch(fieldName, "field_agents");
      const doc = store.load(fieldName);
      const snapshot = answer(enrichWithRuntime(store, fieldName, supervisor, doc));
      const rows = [
        `| Harness | Name | Status | Field | Card | Last Action |`,
        `| --- | --- | --- | --- | --- | --- |`,
        ...snapshot.presence.map(
          (p) =>
            `| \`${p.harness}\` | ${p.name} | ${p.status} | \`${p.activeField}\` | ${p.currentCardId ?? "—"} | ${p.lastAction ?? "—"} |`,
        ),
      ];
      return {
        content: [
          {
            type: "text",
            text: `# Active ${BRAND_DISPLAY} Agents (${snapshot.presence.length})\n\n${rows.join("\n")}`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 15. field_tidy
  server.registerTool(
    "field_tidy",
    {
      title: "Tidy Field Layout",
      description:
        "Organize card and box spacing with zero overlap. 'deoverlap' (default) separates tight or overlapping cards while keeping the current 2D layout; 'relayout' arranges the whole Field: wired Tinks run left to right, everything else reads like lines of text in a block about as wide as a screen, and every Box is made wider than tall. With 'relayout', pass 'order' to say what is read first.",
      inputSchema: {
        field: z.string().optional(),
        mode: z
          .enum(["deoverlap", "relayout"])
          .optional()
          .describe("'deoverlap' (default) preserves current 2D arrangement while removing overlaps; 'relayout' arranges the whole Field."),
        order: z.array(z.string()).optional().describe("relayout only: ids of Boxes and loose cards in the order a newcomer should read them."),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const mode = args.mode === "relayout" ? "relayout" : "deoverlap";
      const doc = store.tidyField(fieldName, mode, args.order);
      touch(fieldName, `field_tidy:${mode}`);
      onFieldChanged?.(fieldName);
      const snapshot = answer(enrichWithRuntime(store, fieldName, supervisor, doc));
      return {
        content: [
          {
            type: "text",
            text: `Tidied \`${fieldName}\` using mode \`${mode}\` (${doc.cards.length} cards, ${doc.boxes.length} boxes spaced with zero overlap).`,
          },
        ],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // 16. field_backdrop
  server.registerTool(
    "field_backdrop",
    {
      title: "Set Field Backdrop",
      description:
        "Give a Field a backdrop of its own: the colour everything on it is laid on, saved with the Field. A name (" +
        FIELD_BACKDROPS.map((b) => b.id).join(", ") +
        ") or any #rrggbb colour; 'default' takes it back. Use it when the Field has a mood or a subject a colour helps to say; leave it alone otherwise.",
      inputSchema: {
        field: z.string().optional().describe("Field name (defaults to 'main')"),
        backdrop: z.string().describe("A backdrop name, a #rrggbb colour, or 'default'"),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const reset = /^(default|none|reset)$/i.test(args.backdrop.trim());
      const wanted = reset ? null : parseFieldBackdrop(args.backdrop);
      if (!reset && !wanted) throw new Error(`Not a backdrop: ${args.backdrop}. Use one of ${FIELD_BACKDROPS.map((b) => b.id).join(", ")}, a #rrggbb colour, or 'default'.`);
      store.setBackdrop(fieldName, wanted);
      touch(fieldName, "field_backdrop");
      onFieldChanged?.(fieldName);
      const snapshot = answer(enrichWithRuntime(store, fieldName, supervisor));
      return {
        content: [{ type: "text", text: wanted ? `\`${fieldName}\` is now on ${wanted.color}.` : `\`${fieldName}\` is back on the default backdrop.` }],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  // =========================================================================
  // 6 APP-ONLY TOOLS (visibility: ["app"] — hidden from the model!)
  // =========================================================================

  server.registerTool(
    "app_sync",
    {
      title: "App Sync",
      description: "Internal UI synchronization tool for human edits on the canvas.",
      inputSchema: {
        action: z.enum([
          "get",
          "put_card",
          "move_card",
          "toggle_todo",
          "delete_card",
          "put_box",
          "move_box",
          "delete_box",
          "put_wire",
          "delete_wire",
          "undo",
          "tidy",
          "report_heights",
          "follow_up",
          "run_card",
          "cancel_card",
          "reset_session",
          "set_auto_pause",
          "set_field_defaults",
          "set_backdrop",
          "set_anchor",
          "chat_send",
          "chat_drop_card",
          "chat_clear",
          "redo",
          "rename_field",
          "duplicate_field",
          "delete_field",
          "search",
          "answer_ask",
          "set_box",
          "create_field",
          "import_field",
          "import_published",
          "peek_field",
          "field_faces",
          "wall",
          "retink_card",
          "put_stroke",
          "put_strokes",
          "delete_strokes",
          "clear_strokes",
          "list_apple_notes",
          "get_apple_note",
        ]),
        field: z.string().optional(),
        to: z.string().optional(),
        query: z.string().optional(),
        limit: z.number().optional(),
        title: z.string().optional(),
        color: z.string().optional(),
        border: z.union([z.record(z.unknown()), z.null()]).optional(),
        collapsed: z.boolean().optional(),
        answer: z.string().optional(),
        card: z.record(z.unknown()).optional(),
        cardId: z.string().optional(),
        box: z.record(z.unknown()).optional(),
        boxId: z.string().optional(),
        wire: z.record(z.unknown()).optional(),
        wireId: z.string().optional(),
        stroke: z.record(z.unknown()).optional(),
        strokes: z.array(z.record(z.unknown())).optional(),
        strokeIds: z.array(z.string()).optional(),
        x: z.number().optional(),
        y: z.number().optional(),
        w: z.number().optional(),
        h: z.number().optional(),
        userResized: z.boolean().optional(),
        userResizedH: z.boolean().optional(),
        lineIndex: z.number().optional(),
        mode: z.enum(["deoverlap", "relayout"]).optional(),
        heights: z.record(z.number()).optional(),
        followUp: z.string().optional(),
        message: z.string().optional(),
        messageId: z.string().optional(),
        text: z.string().optional(),
        wireFromChat: z.boolean().optional(),
        paused: z.boolean().optional(),
        cancelActive: z.boolean().optional(),
        defaults: z
          .record(
            z.object({
              model: z.string().optional(),
              effort: z.string().optional(),
            }),
          )
          .optional(),
        backdrop: z.union([z.string(), z.record(z.unknown()), z.null()]).optional(),
        clientRevision: z.number().optional(),
        payload: z.record(z.unknown()).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const snapshot = await handleAppSync(store, args as unknown as AppSyncRequest, {
        cwd,
        supervisor,
        onFieldChanged,
      });
      // The page now shows this Field (word(): what a page shows counts as shown).
      const shownField = (snapshot as { field?: unknown; doc?: { name?: unknown } }).field ?? (snapshot as { doc?: { name?: unknown } }).doc?.name;
      if (typeof shownField === "string") openField = shownField;
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: asRecord(snapshot),
      };
    },
  );

  server.registerTool(
    "app_adopt_and_arm",
    {
      title: "Adopt & Arm",
      description: "Human-only UI action to adopt proposals, arm wires, or answer /ask cards.",
      inputSchema: {
        action: z.enum(["adopt_card", "arm_wire", "answer_ask", "adopt_all"]),
        field: z.string().optional(),
        cardId: z.string().optional(),
        expectedText: z.string().optional(),
        wireId: z.string().optional(),
        answer: z.string().optional(),
        text: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const { snapshot, report } = await handleAppAdopt(
        store,
        args as AppAdoptRequest,
        cwd,
        onFieldChanged,
        args.action === "adopt_all" ? undefined : supervisor,
      );
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: report
          ? asRecord({ ...snapshot, snapshot, report })
          : asRecord(snapshot),
      };
    },
  );

  server.registerTool(
    "app_run_ui",
    {
      title: "Run Field from UI",
      description: "Execute the Field from the interactive canvas UI.",
      inputSchema: {
        field: z.string().optional(),
        targetId: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const report = await store.run(fieldName, { targetId: args.targetId, cwd });
      // Also dispatch ready/stale trusted agent cards via supervisor when Run is clicked in UI
      const readyAgentIds = report.pendingAgentSteps.map((s) => s.cardId);
      if (readyAgentIds.length > 0) {
        await store.reactToChange(fieldName, {
          changedCardIds: readyAgentIds,
          origin: "manual",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      const snapshot = enrichWithRuntime(store, fieldName, supervisor);
      return {
        content: [{ type: "text", text: formatRunReport(report) }],
        structuredContent: asRecord({ ...snapshot, snapshot, report }),
      };
    },
  );

  server.registerTool(
    "app_upload_asset",
    {
      title: "Upload Asset from UI",
      description: "Upload a dropped or selected file (base64) into the Tinking asset store.",
      inputSchema: {
        field: z.string().optional(),
        filename: z.string(),
        mimeType: z.string(),
        base64Data: z.string(),
        cardId: z.string().optional(),
        text: z.string().optional(),
        transcript: z.string().optional(),
        waveform: z.array(z.number()).optional(),
        durationSec: z.number().optional(),
        x: z.number().optional(),
        y: z.number().optional(),
        backdrop: z.boolean().optional(),
        fit: z.enum(BACKDROP_FITS).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const buffer = Buffer.from(args.base64Data, "base64");
      if (args.backdrop) {
        const asset = store.uploadBackdrop(fieldName, {
          filename: args.filename,
          mimeType: args.mimeType,
          buffer,
          fit: args.fit,
        });
        onFieldChanged?.(fieldName);
        const snapshot = store.enrich(store.load(fieldName));
        return {
          content: [{ type: "text", text: "ok" }],
          structuredContent: asRecord({ ...snapshot, asset }),
        };
      }
      const { card, asset } = store.uploadAsset(fieldName, {
        filename: args.filename,
        mimeType: args.mimeType,
        buffer,
        cardId: args.cardId,
        text: args.text,
        transcript: args.transcript,
        waveform: args.waveform,
        durationSec: args.durationSec,
        x: args.x,
        y: args.y,
        author: "user",
      });
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: asRecord({ ...snapshot, card, asset }),
      };
    },
  );

  server.registerTool(
    "app_get_asset",
    {
      title: "Get Asset for UI",
      description: "Read a stored asset as base64 so strict-CSP MCP App iframes can create blob URLs.",
      inputSchema: {
        assetId: z.string(),
        pdfPages: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      if (args.pdfPages) {
        const manifest = await ensurePdfPreview(store, args.assetId);
        if (!manifest) {
          return {
            content: [{ type: "text", text: "unavailable" }],
            structuredContent: { assetId: args.assetId, pdfPreview: null },
          };
        }
        const pages = manifest.pages.map((p) => {
          const buf = readPdfPageImage(store, args.assetId, p.file);
          return {
            page: p.page,
            width: p.width,
            height: p.height,
            base64Png: buf ? buf.toString("base64") : "",
            text: p.text,
          };
        });
        return {
          content: [{ type: "text", text: "ok" }],
          structuredContent: {
            assetId: args.assetId,
            pdfPreview: {
              pageCount: manifest.pageCount,
              renderedCount: manifest.renderedCount,
              pages,
            },
          },
        };
      }
      if (args.assetId.startsWith("tinking:")) {
        // The page's own script (the 3D viewer), not a stored file.
        const code = readPageScript(args.assetId.slice(8));
        return {
          content: [{ type: "text", text: code ? "ok" : "unavailable" }],
          structuredContent: { assetId: args.assetId, mimeType: "text/javascript", base64Data: Buffer.from(code).toString("base64") },
        };
      }
      const asset = store.getAsset(args.assetId);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: {
          assetId: args.assetId,
          name: asset.name,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          base64Data: asset.buffer.toString("base64"),
        },
      };
    },
  );

  server.registerTool(
    "app_unfurl",
    {
      title: "Unfurl Link from UI",
      description: "Fetch and unfurl a URL pasted or entered in the interactive canvas UI.",
      inputSchema: {
        field: z.string().optional(),
        url: z.string().url(),
        cardId: z.string().optional(),
        note: z.string().optional(),
        x: z.number().optional(),
        y: z.number().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const { card, unfurl } = await store.addLink(fieldName, {
        url: args.url,
        cardId: args.cardId,
        note: args.note,
        x: args.x,
        y: args.y,
        author: "user",
      });
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: asRecord({ ...snapshot, card, unfurl }),
      };
    },
  );

  return server;
}

export async function startStdioMcpServer(opts: {
  dataDir: string;
  cwd?: string;
  harness?: string;
  agentName?: string;
  runCard?: { field: string; cardId: string };
  run?: string;
  sawCommandOutput?: boolean;
}): Promise<McpServer> {
  const store = new FieldStore(opts.dataDir);
  const server = createTinkingMcpServer({
    store,
    cwd: opts.cwd,
    harness: opts.harness,
    agentName: opts.agentName,
    ...(opts.runCard ? { runCard: opts.runCard } : {}),
    ...(opts.run ? { run: opts.run } : {}),
    ...(opts.sawCommandOutput ? { sawCommandOutput: true } : {}),
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // When the harness closes it, the videos still queued are dropped so the process can end.
  server.server.onclose = () => store.close();
  process.stdin.once("end", () => store.close());
  return server;
}
