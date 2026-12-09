import { agentGuide } from "../engine/guide.js";
import { LAYOUT_FORMS, reviewLayout } from "../engine/layout.js";
import { listMediaForStep } from "../engine/ai-media.js";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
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
import {
  DispatchSupervisor,
  FieldRefusal,
  FieldStore,
  annotateCards,
  assertFieldId,
  fieldCostUsd,
  buildDocLookupIndex,
  computeCardTrust,
  computeWireTrust,
  getHarnessCatalog,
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

  const server = new McpServer(
    { name: BRAND, version: VERSION },
    { capabilities: { tools: {}, resources: {} }, instructions: agentGuide() },
  );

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
      description: `Open the interactive ${BRAND_DISPLAY} spatial canvas. Seeds the showcase field on first launch if empty.`,
      inputSchema: {
        field: z.string().optional().describe("Field name (defaults to 'main')"),
        seedIfEmpty: z
          .boolean()
          .optional()
          .describe("Seed the starter showcase field if empty (defaults to true)"),
      },
      _meta: PANE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      touch(fieldName, "field_open");
      try {
        store.reconcileOrphanRuns(fieldName);
      } catch {
        // best effort
      }
      let doc = store.load(fieldName);
      if (doc.cards.length === 0 && doc.boxes.length === 0 && args.seedIfEmpty !== false) {
        doc = store.seedDemo(fieldName);
        onFieldChanged?.(fieldName);
      }
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
      return {
        content: [{ type: "text", text: store.renderSummary(doc) }],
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

      const extra: string[] = [store.renderSummary(doc)];
      const readyCards = doc.cards.filter((c) => c.status === "ready");
      const askCards = doc.cards.filter((c) => c.status === "waiting_ask");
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

  // 3. field_put_card
  server.registerTool(
    "field_put_card",
    {
      title: "Put Card",
      description:
        "Create or update a card on the Field (supports plain ideas, /data, /compute, ?, /sh, /ai (or /claude, /codex, /agy; a role is an option: /ai [role=reviewer] ...), and /chat [harness=claude model=sonnet effort=medium] Optional Title). OMIT x and y unless exact manual coordinates are required — prefer boxId, nearCardId + placement, or field_batch(autoLayout: true) so Tinking auto-spaces cards with zero overlap. Actionable cards (including /chat) authored by an agent enter as Proposals until the human clicks Adopt.",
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
        author: z.string().optional(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const card = store.putCard(fieldName, {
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
        author: sanitizeAgentAuthor(args.author, harness),
      });
      touch(fieldName, "field_put_card", "active", card.id);
      onFieldChanged?.(fieldName);
      const doc = store.load(fieldName);
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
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
  server.registerTool(
    "field_put_box",
    {
      title: "Put Box",
      description:
        "Create or update a spatial Box that groups cards and supplies context via outgoing wires.",
      inputSchema: {
        field: z.string().optional(),
        id: z.string().optional(),
        title: z.string(),
        x: z.number().optional(),
        y: z.number().optional(),
        w: z.number().optional(),
        h: z.number().optional(),
        color: z.enum(CARD_COLORS).optional(),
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
        author: defaultAuthor,
      });
      touch(fieldName, "field_put_box");
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
      return {
        content: [
          { type: "text", text: `Saved box \`${box.id}\` ("${box.title}") on \`${fieldName}\`.` },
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
      });
      touch(fieldName, "field_wire");
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
      return {
        content: [
          {
            type: "text",
            text: `Wired \`${wire.fromId}\` -[${wire.kind}${wire.label ? `: ${wire.label}` : ""}]-> \`${wire.toId}\` (trust: ${snapshot.wireTrust[wire.id]}).`,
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
        author: z.string().optional(),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const author = sanitizeAgentAuthor(args.author, harness);
      const doc = store.batch(fieldName, {
        cards: args.cards?.map((c) => ({ ...c, author })),
        boxes: args.boxes?.map((b) => ({ ...b, author })),
        wires: args.wires?.map((w) => ({ ...w, author })),
        deleteCardIds: args.deleteCardIds,
        deleteBoxIds: args.deleteBoxIds,
        deleteWireIds: args.deleteWireIds,
        autoLayout: args.autoLayout,
        author,
      });
      touch(fieldName, "field_batch");
      onFieldChanged?.(fieldName);
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
      return {
        content: [{ type: "text", text: store.renderSummary(doc) }],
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
      const report = await store.run(fieldName, { targetId: args.targetId, cwd });
      touch(fieldName, "field_run", "active");
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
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
      const snapshot = store.enrich(store.load(fieldName));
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
      });
      touch(fieldName, "field_complete_step", "active");
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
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
      });
      touch(fieldName, "field_ask", "active", card.id);
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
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
      const restored = store.undo(fieldName);
      touch(fieldName, "field_undo");
      onFieldChanged?.(fieldName);
      const doc = restored ?? store.load(fieldName);
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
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
      const restored = store.redo(fieldName);
      touch(fieldName, "field_redo");
      onFieldChanged?.(fieldName);
      const doc = restored ?? store.load(fieldName);
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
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
                : fields.map((f) => `- \`${f.id}\`${f.title !== f.id ? ` (${f.title})` : ""}`).join("\n"),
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
      const res = store.duplicateField(fieldName, args.to);
      touch(res.id, "field_duplicate");
      onFieldChanged?.(res.id);
      return {
        content: [{ type: "text", text: `Copied \`${fieldName}\` to \`${res.id}\` ("${res.title}").` }],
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
      return {
        content: [
          {
            type: "text",
            text:
              results.length === 0
                ? `Nothing found for "${args.query}".`
                : results
                    .map((r) => `- \`${r.field}\` ${r.kind} \`${r.cardId}\` at (${Math.round(r.x)}, ${Math.round(r.y)}): ${r.snippet}`)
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
      });
      touch(fieldName, "field_add_link", "active", card.id);
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
      return {
        content: [
          {
            type: "text",
            text: `Unfurled ${unfurl.kind} "${unfurl.title}" (${unfurl.domain}) onto card \`${card.id}\`.`,
          },
        ],
        structuredContent: asRecord({ ...snapshot, card, unfurl }),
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
      });
      touch(fieldName, "field_attach_file", "active", card.id);
      onFieldChanged?.(fieldName);
      const snapshot = store.enrich(store.load(fieldName));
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
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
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
        "Organize card and box spacing with zero overlap. 'deoverlap' (default) separates tight or overlapping cards while keeping the current 2D layout; 'relayout' arranges the entire Field into clean left-to-right topological columns and packed Boxes.",
      inputSchema: {
        field: z.string().optional(),
        mode: z
          .enum(["deoverlap", "relayout"])
          .optional()
          .describe("'deoverlap' (default) preserves current 2D arrangement while removing overlaps; 'relayout' performs full topological column layout."),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const mode = args.mode === "relayout" ? "relayout" : "deoverlap";
      const doc = store.tidyField(fieldName, mode);
      touch(fieldName, `field_tidy:${mode}`);
      onFieldChanged?.(fieldName);
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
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

  // 15b. field_layout_review and field_layout: deciding a layout, then doing it
  server.registerTool(
    "field_layout_review",
    {
      title: "Review Field Layout",
      description:
        "Read-only. Measures the Field's layout (size and shape, overlaps, empty space, box sizes, loose cards, AI cards far from what they read) and returns problems plus a ranked list of layout forms with reasons. Call this before field_layout to decide which form suits the Field.",
      inputSchema: { field: z.string().optional() },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const review = reviewLayout(store.load(fieldName));
      const lines = [
        `Layout of \`${fieldName}\`: ${review.metrics.cards} cards, ${review.metrics.boxes} boxes, ${review.metrics.wires} wires, ${review.metrics.width}x${review.metrics.height}px.`,
        review.problems.length ? `Problems:\n${review.problems.map((p) => `- ${p}`).join("\n")}` : "No layout problems found.",
        `Forms (best first):\n${(review.recommend.length ? review.recommend : [{ form: "grid", score: 1, why: "A neutral default." }]).map((r) => `- ${r.form}: ${r.why}`).join("\n")}`,
      ];
      return { content: [{ type: "text", text: lines.join("\n\n") }], structuredContent: asRecord({ review }) };
    },
  );

  server.registerTool(
    "field_layout",
    {
      title: "Lay Out Field",
      description:
        "Arranges the Field's boxes and loose cards in a chosen form, with no overlaps: 'grid' (reading order, wrapping; the default), 'columns' (kanban: one box per column), 'row' (a sequence or timeline), 'radial' (a mind map: first item in the middle), 'flow' (wired Tinks as columns left to right). Pass 'order' (box and card ids in the order they should be read: overview first, then the story) so the result reads right; anything left out follows top to bottom. Every box is also reflowed into a landscape block, so no box stays a tall narrow column. 'radial' only suits 4 to 12 compact boxes; otherwise it falls back to grid. Pinned cards stay put. You decide the form and order; this does the geometry. Undo with field_undo.",
      inputSchema: {
        field: z.string().optional(),
        form: z.enum(LAYOUT_FORMS),
        order: z.array(z.string()).optional().describe("Ids of boxes and loose cards, in reading order."),
        center: z.string().optional().describe("radial only: id of the box or card to put in the middle."),
        includePinned: z.boolean().optional().describe("Also move cards a person pinned by hand. Default false."),
        boxColumns: z.number().int().min(1).max(8).optional().describe("Columns of cards inside each box. Default: chosen per box so every box comes out wider than tall."),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const { doc, moved, form: used, note } = store.layoutField(fieldName, args.form, { order: args.order, center: args.center, includePinned: args.includePinned, boxColumns: args.boxColumns });
      touch(fieldName, `field_layout:${args.form}`);
      onFieldChanged?.(fieldName);
      const snapshot = enrichWithRuntime(store, fieldName, supervisor, doc);
      const after = reviewLayout(doc);
      return {
        content: [{ type: "text", text: `Laid out \`${fieldName}\` as ${used} (${moved} boxes and loose cards placed, now ${after.metrics.width}x${after.metrics.height}px).${note ? `\n${note}` : ""}${after.problems.length ? `\nStill to fix:\n${after.problems.map((p) => `- ${p}`).join("\n")}` : ""}` }],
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
          "seed_demo",
          "tidy",
          "report_heights",
          "follow_up",
          "run_card",
          "cancel_card",
          "reset_session",
          "set_auto_pause",
          "set_field_defaults",
          "chat_send",
          "chat_drop_card",
          "chat_clear",
          "redo",
          "rename_field",
          "duplicate_field",
          "delete_field",
          "search",
          "answer_ask",
          "load_demo",
          "set_box",
          "create_field",
          "import_field",
          "peek_field",
          "put_stroke",
          "delete_strokes",
          "clear_strokes",
          "list_apple_notes",
          "get_apple_note",
        ]),
        field: z.string().optional(),
        to: z.string().optional(),
        query: z.string().optional(),
        limit: z.number().optional(),
        asNewField: z.boolean().optional(),
        title: z.string().optional(),
        color: z.string().optional(),
        answer: z.string().optional(),
        card: z.record(z.unknown()).optional(),
        cardId: z.string().optional(),
        box: z.record(z.unknown()).optional(),
        boxId: z.string().optional(),
        wire: z.record(z.unknown()).optional(),
        wireId: z.string().optional(),
        stroke: z.record(z.unknown()).optional(),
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
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const fieldName = args.field || "main";
      const buffer = Buffer.from(args.base64Data, "base64");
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
}): Promise<McpServer> {
  const store = new FieldStore(opts.dataDir);
  const server = createTinkingMcpServer({
    store,
    cwd: opts.cwd,
    harness: opts.harness,
    agentName: opts.agentName,
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return server;
}
