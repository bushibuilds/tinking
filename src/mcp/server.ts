import { agentGuide } from "../engine/guide.js";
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
        step.promptEnvelope,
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

export interface AppSyncRequest {
  action:
    | "get"
    | "put_card"
    | "move_card"
    | "toggle_todo"
    | "delete_card"
    | "put_box"
    | "move_box"
    | "delete_box"
    | "put_wire"
    | "delete_wire"
    | "undo"
    | "seed_demo"
    | "tidy"
    | "report_heights"
    | "follow_up"
    | "run_card"
    | "cancel_card"
    | "reset_session"
    | "set_auto_pause"
    | "set_field_defaults"
    | "chat_send"
    | "chat_drop_card"
    | "chat_clear"
    | "redo"
    | "rename_field"
    | "duplicate_field"
    | "delete_field"
    | "search"
    | "answer_ask"
    | "load_demo"
    | "set_box"
    | "create_field";
  field?: string;
  /** rename_field / duplicate_field / create_field: the name as typed. */
  to?: string;
  /** search */
  query?: string;
  limit?: number;
  /** load_demo / seed_demo */
  asNewField?: boolean;
  /** set_box */
  title?: string;
  color?: string;
  /** answer_ask: a chosen option (`answer`) or a typed answer (`text`). */
  answer?: string;
  card?: PutCardInput;
  cardId?: string;
  box?: PutBoxInput;
  boxId?: string;
  wire?: PutWireInput;
  wireId?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  lineIndex?: number;
  mode?: "deoverlap" | "relayout";
  heights?: Record<string, number>;
  followUp?: string;
  message?: string;
  messageId?: string;
  text?: string;
  wireFromChat?: boolean;
  paused?: boolean;
  cancelActive?: boolean;
  defaults?: Record<string, FieldHarnessDefault>;
  clientRevision?: number;
  payload?: Record<string, unknown>;
}

const DELTA_ELIGIBLE_ACTIONS = new Set<AppSyncRequest["action"]>([
  "move_card",
  "move_box",
  "report_heights",
  "put_card",
  "delete_card",
  "put_box",
  "delete_box",
  "put_wire",
  "delete_wire",
  "toggle_todo",
  "set_auto_pause",
  "set_field_defaults",
]);

function loadDocFast(store: FieldStore, fieldName: string): FieldDocument {
  const maybeReadOnly = (
    store as unknown as { loadReadOnly?: (name: string) => FieldDocument }
  ).loadReadOnly;
  return typeof maybeReadOnly === "function"
    ? maybeReadOnly.call(store, fieldName)
    : store.load(fieldName);
}

function cardChanged(a: Card, b: Card): boolean {
  if (a === b) return false;
  if (
    a.updatedAt !== b.updatedAt ||
    a.x !== b.x ||
    a.y !== b.y ||
    a.w !== b.w ||
    a.h !== b.h ||
    a.boxId !== b.boxId ||
    a.status !== b.status ||
    a.text !== b.text ||
    a.color !== b.color ||
    a.locked !== b.locked ||
    a.author !== b.author ||
    a.adoptedHash !== b.adoptedHash ||
    a.lastRunAt !== b.lastRunAt ||
    a.lastError !== b.lastError ||
    a.meta?.measuredH !== b.meta?.measuredH
  ) {
    return true;
  }
  if (
    (a.lastOutput === null || typeof a.lastOutput !== "object") &&
    a.lastOutput !== b.lastOutput
  ) {
    return true;
  }
  return false;
}

function boxChanged(a: Box, b: Box): boolean {
  if (a === b) return false;
  return (
    a.title !== b.title ||
    a.x !== b.x ||
    a.y !== b.y ||
    a.w !== b.w ||
    a.h !== b.h ||
    a.color !== b.color ||
    a.locked !== b.locked ||
    a.author !== b.author
  );
}

function wireChanged(a: Wire, b: Wire): boolean {
  if (a === b) return false;
  return (
    a.fromId !== b.fromId ||
    a.toId !== b.toId ||
    a.kind !== b.kind ||
    a.label !== b.label ||
    a.author !== b.author ||
    a.armedHash !== b.armedHash
  );
}

function buildFieldSyncDelta(
  beforeDoc: FieldDocument,
  afterDoc: FieldDocument,
  baseRevision: number,
  action: AppSyncRequest["action"],
  supervisor?: DispatchSupervisor,
  canRedo?: boolean,
): FieldSyncDelta {
  // 1. Cards diff
  const beforeCards = new Map<string, Card>();
  for (let i = 0; i < beforeDoc.cards.length; i++) {
    const c = beforeDoc.cards[i];
    beforeCards.set(c.id, c);
  }
  const updatedCards: Card[] = [];
  let anyCardTextOrBoxChanged = false;
  const touchedBoxIds = new Set<string>();
  for (let i = 0; i < afterDoc.cards.length; i++) {
    const c = afterDoc.cards[i];
    const prev = beforeCards.get(c.id);
    if (!prev) {
      updatedCards.push(c);
      anyCardTextOrBoxChanged = true;
      if (c.boxId) touchedBoxIds.add(c.boxId);
    } else {
      beforeCards.delete(c.id);
      if (cardChanged(prev, c)) {
        updatedCards.push(c);
        if (prev.text !== c.text || prev.boxId !== c.boxId || prev.adoptedHash !== c.adoptedHash) {
          anyCardTextOrBoxChanged = true;
          if (prev.boxId) touchedBoxIds.add(prev.boxId);
          if (c.boxId) touchedBoxIds.add(c.boxId);
        }
      }
    }
  }
  if (beforeCards.size > 0) {
    for (const deletedCard of beforeCards.values()) {
      if (deletedCard.boxId) {
        anyCardTextOrBoxChanged = true;
        touchedBoxIds.add(deletedCard.boxId);
      }
    }
  }
  const deletedCardIds = beforeCards.size > 0 ? [...beforeCards.keys()] : [];

  // 2. Boxes diff
  const beforeBoxes = new Map<string, Box>();
  for (let i = 0; i < beforeDoc.boxes.length; i++) {
    const b = beforeDoc.boxes[i];
    beforeBoxes.set(b.id, b);
  }
  const updatedBoxes: Box[] = [];
  for (let i = 0; i < afterDoc.boxes.length; i++) {
    const b = afterDoc.boxes[i];
    const prev = beforeBoxes.get(b.id);
    if (!prev) {
      updatedBoxes.push(b);
    } else {
      beforeBoxes.delete(b.id);
      if (boxChanged(prev, b)) {
        updatedBoxes.push(b);
      }
    }
  }
  const deletedBoxIds = beforeBoxes.size > 0 ? [...beforeBoxes.keys()] : [];

  // 3. Wires diff
  const beforeWires = new Map<string, Wire>();
  for (let i = 0; i < beforeDoc.wires.length; i++) {
    const w = beforeDoc.wires[i];
    beforeWires.set(w.id, w);
  }
  const updatedWires: Wire[] = [];
  for (let i = 0; i < afterDoc.wires.length; i++) {
    const w = afterDoc.wires[i];
    const prev = beforeWires.get(w.id);
    if (!prev) {
      updatedWires.push(w);
    } else {
      beforeWires.delete(w.id);
      if (wireChanged(prev, w)) {
        updatedWires.push(w);
      }
    }
  }
  const deletedWireIds = beforeWires.size > 0 ? [...beforeWires.keys()] : [];

  // 4. Incremental parsed & trust deltas ONLY for changed entities
  const parsedDelta: Record<string, ParsedCard> = {};
  const cardTrustDelta: Record<string, TrustState> = {};
  for (let i = 0; i < updatedCards.length; i++) {
    const c = updatedCards[i];
    const p = parseCard(c.text);
    parsedDelta[c.id] = p;
    cardTrustDelta[c.id] = computeCardTrust(c, p);
  }

  let lookupIndex: DocLookupIndex | undefined;
  const evalWireTrust = (w: Wire): TrustState => {
    if (w.author !== "user" && w.kind !== "context" && w.armedHash) {
      lookupIndex ??= buildDocLookupIndex(afterDoc);
    }
    return computeWireTrust(afterDoc, w, lookupIndex);
  };

  const wireTrustDelta: Record<string, TrustState> = {};
  for (let i = 0; i < updatedWires.length; i++) {
    const w = updatedWires[i];
    wireTrustDelta[w.id] = evalWireTrust(w);
  }
  if (anyCardTextOrBoxChanged && afterDoc.wires.length > 0 && updatedCards.length <= 16) {
    const changedNodeIds = new Set<string>(touchedBoxIds);
    for (const c of updatedCards) {
      changedNodeIds.add(c.id);
      if (c.boxId) changedNodeIds.add(c.boxId);
    }
    for (let i = 0; i < afterDoc.wires.length; i++) {
      const w = afterDoc.wires[i];
      if (wireTrustDelta[w.id] !== undefined) continue;
      if (changedNodeIds.has(w.fromId) || changedNodeIds.has(w.toId)) {
        wireTrustDelta[w.id] = evalWireTrust(w);
      }
    }
  }

  const delta: FieldSyncDelta = {
    delta: true,
    field: afterDoc.name,
    baseRevision,
    revision: afterDoc.revision ?? baseRevision + 1,
  };
  if (updatedCards.length > 0) {
    delta.updatedCards = updatedCards;
    delta.parsedDelta = parsedDelta;
    delta.cardTrustDelta = cardTrustDelta;
  }
  if (deletedCardIds.length > 0) delta.deletedCardIds = deletedCardIds;
  if (updatedBoxes.length > 0) delta.updatedBoxes = updatedBoxes;
  if (deletedBoxIds.length > 0) delta.deletedBoxIds = deletedBoxIds;
  if (updatedWires.length > 0) delta.updatedWires = updatedWires;
  if (deletedWireIds.length > 0) delta.deletedWireIds = deletedWireIds;
  if (Object.keys(wireTrustDelta).length > 0) delta.wireTrustDelta = wireTrustDelta;
  if (beforeDoc.autoDispatchPaused !== afterDoc.autoDispatchPaused) {
    delta.autoDispatchPaused = afterDoc.autoDispatchPaused;
  }
  if (action === "set_field_defaults") {
    delta.defaults = afterDoc.defaults;
  }
  if (supervisor) {
    delta.activeDispatches = supervisor.listActive(afterDoc.name);
  }
  if (canRedo !== undefined) delta.canRedo = canRedo;
  if (updatedCards.length > 0) {
    // meta.unknownCommand / meta.scope for the changed cards only (one lazy index).
    annotateCards(afterDoc, updatedCards, (c) => parsedDelta[c.id]!);
    if (updatedCards.some((c) => c.meta?.receipt?.costUsd != null)) {
      delta.costUsd = fieldCostUsd(afterDoc);
    }
  }
  return delta;
}

export interface ReactiveContext {
  cwd?: string;
  supervisor?: DispatchSupervisor;
  onFieldChanged?: (fieldName: string) => void;
}

export function enrichWithRuntime(
  store: FieldStore,
  fieldName: string,
  supervisor?: DispatchSupervisor,
  docOverride?: FieldDocument,
): EnrichedFieldSnapshot {
  const snap = store.enrich(docOverride ?? loadDocFast(store, fieldName));
  return {
    ...snap,
    harnesses: snap.harnesses ?? getHarnessCatalog(),
    activeDispatches: supervisor ? supervisor.listActive(fieldName) : (snap.activeDispatches ?? []),
  };
}

export async function handleAppSync(
  store: FieldStore,
  raw: AppSyncRequest,
  ctx?: ReactiveContext | ((fieldName: string) => void),
): Promise<(EnrichedFieldSnapshot & { field?: string }) | FieldSyncDelta> {
  const reactive: ReactiveContext =
    typeof ctx === "function" ? { onFieldChanged: ctx } : (ctx ?? {});
  const { cwd, supervisor, onFieldChanged } = reactive;
  const input: AppSyncRequest = raw.payload
    ? { ...raw, ...(raw.payload as Partial<AppSyncRequest>) }
    : raw;
  const fieldName = input.field || "main";

  // Honest running state: a card left running/queued with no live job (server restart,
  // crashed process) is shown as stale or ready. Cheap scan; never dispatches.
  if (input.action === "get") {
    try {
      store.reconcileOrphanRuns(fieldName);
    } catch {
      // best effort
    }
  }

  const wantDelta =
    typeof input.clientRevision === "number" &&
    DELTA_ELIGIBLE_ACTIONS.has(input.action);
  let beforeDocForDelta: FieldDocument | null = null;
  let baseRevisionForDelta = 0;
  if (wantDelta) {
    const pre = loadDocFast(store, fieldName);
    const preRev = pre.revision ?? 0;
    if (preRev === input.clientRevision) {
      beforeDocForDelta = pre;
      baseRevisionForDelta = preRev;
    }
  }

  const finishSync = (
    docOverride?: FieldDocument,
  ): EnrichedFieldSnapshot | FieldSyncDelta => {
    if (beforeDocForDelta) {
      const afterDoc = docOverride ?? loadDocFast(store, fieldName);
      return buildFieldSyncDelta(
        beforeDocForDelta,
        afterDoc,
        baseRevisionForDelta,
        input.action,
        supervisor,
        store.canRedo(fieldName),
      );
    }
    return enrichWithRuntime(store, fieldName, supervisor, docOverride);
  };

  if (input.action === "rename_field" || input.action === "duplicate_field" || input.action === "create_field") {
    // A name that is taken or a run in progress is an answer for the person, not a failure.
    try {
      return await handleAppSyncAction(store, input, fieldName, reactive, finishSync, beforeDocForDelta);
    } catch (e) {
      if (e instanceof FieldRefusal) return { refused: e.message } as unknown as EnrichedFieldSnapshot;
      throw e;
    }
  }
  return handleAppSyncAction(store, input, fieldName, reactive, finishSync, beforeDocForDelta);
}

async function handleAppSyncAction(
  store: FieldStore,
  input: AppSyncRequest,
  fieldName: string,
  reactive: ReactiveContext,
  finishSync: (docOverride?: FieldDocument) => EnrichedFieldSnapshot | FieldSyncDelta,
  beforeDocForDelta: FieldDocument | null,
): Promise<(EnrichedFieldSnapshot & { field?: string }) | FieldSyncDelta> {
  const { cwd, supervisor, onFieldChanged } = reactive;
  switch (input.action) {
    case "get": {
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "put_card": {
      if (!input.card) throw new Error("put_card requires `card` payload");
      const prevText = input.card.id
        ? loadDocFast(store, fieldName).cards.find((c) => c.id === input.card!.id)?.text
        : undefined;
      const card = store.putCard(fieldName, { ...input.card, author: "user" });
      // Only a new card or a change to the text is a commit. A colour, size or position
      // change on an AI card must never start a run.
      if (prevText === undefined || prevText !== card.text) {
        await store.reactToChange(fieldName, {
          changedCardIds: [card.id],
          origin: "commit",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "move_card": {
      if (!input.cardId || input.x === undefined || input.y === undefined) {
        throw new Error("move_card requires cardId, x, y");
      }
      store.moveCard(fieldName, input.cardId, input.x, input.y, input.w, input.h);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "toggle_todo": {
      if (!input.cardId || input.lineIndex === undefined) {
        throw new Error("toggle_todo requires cardId and lineIndex");
      }
      store.toggleTodo(fieldName, input.cardId, input.lineIndex);
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "commit",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "delete_card": {
      if (!input.cardId) throw new Error("delete_card requires cardId");
      supervisor?.cancelCard(fieldName, input.cardId);
      store.deleteCard(fieldName, input.cardId);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "put_box": {
      if (!input.box) throw new Error("put_box requires `box` payload");
      store.putBox(fieldName, { ...input.box, author: "user" });
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "move_box": {
      if (!input.boxId || input.x === undefined || input.y === undefined) {
        throw new Error("move_box requires boxId, x, y");
      }
      store.moveBox(fieldName, input.boxId, input.x, input.y, input.w, input.h);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "delete_box": {
      if (!input.boxId) throw new Error("delete_box requires boxId");
      store.deleteBox(fieldName, input.boxId);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "put_wire": {
      if (!input.wire) throw new Error("put_wire requires `wire` payload");
      const beforeDoc = beforeDocForDelta ?? loadDocFast(store, fieldName);
      const prevWire = input.wire.id
        ? beforeDoc.wires.find((w) => w.id === input.wire!.id)
        : undefined;
      const wire = store.putWire(fieldName, { ...input.wire, author: "user" });
      const doc = loadDocFast(store, fieldName);
      const cardIdSet = new Set(doc.cards.map((c) => c.id));
      const candidateIds = new Set<string>();
      if (prevWire) {
        if (cardIdSet.has(prevWire.fromId)) candidateIds.add(prevWire.fromId);
        if (cardIdSet.has(prevWire.toId)) candidateIds.add(prevWire.toId);
      }
      if (cardIdSet.has(wire.fromId)) candidateIds.add(wire.fromId);
      if (cardIdSet.has(wire.toId)) candidateIds.add(wire.toId);
      const changedCardIds = [...candidateIds];
      if (changedCardIds.length > 0) {
        await store.reactToChange(fieldName, {
          changedCardIds,
          origin: "edit",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "delete_wire": {
      if (!input.wireId) throw new Error("delete_wire requires wireId");
      const beforeDoc = beforeDocForDelta ?? loadDocFast(store, fieldName);
      const prevWire = beforeDoc.wires.find((w) => w.id === input.wireId);
      store.deleteWire(fieldName, input.wireId);
      if (prevWire && beforeDoc.cards.some((c) => c.id === prevWire.toId)) {
        await store.reactToChange(fieldName, {
          changedCardIds: [prevWire.toId],
          origin: "edit",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "undo": {
      store.undo(fieldName);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "seed_demo":
    case "load_demo": {
      if (input.asNewField) {
        // Never overwrites the current Field: the demo opens as `demo`, `demo-2`, ...
        const doc = store.loadDemoAsNewField();
        onFieldChanged?.(doc.name);
        return { ...enrichWithRuntime(store, doc.name, supervisor, doc), field: doc.name };
      }
      store.seedDemo(fieldName);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "redo": {
      const redone = store.redo(fieldName) !== null;
      if (redone) onFieldChanged?.(fieldName);
      return { ...enrichWithRuntime(store, fieldName, supervisor), redone } as EnrichedFieldSnapshot;
    }
    case "rename_field": {
      if (typeof input.to !== "string" || !input.to.trim()) {
        throw new Error("rename_field requires `to`");
      }
      assertFieldId(fieldName);
      const res = store.renameField(fieldName, input.to);
      onFieldChanged?.(res.id);
      return { ...enrichWithRuntime(store, res.id, supervisor, res.doc), field: res.id };
    }
    case "create_field": {
      const name = typeof input.to === "string" ? input.to : typeof input.title === "string" ? input.title : "";
      if (!name.trim()) throw new Error("create_field requires `to` (the name as typed)");
      const res = store.createField(name);
      onFieldChanged?.(res.id);
      return { ...enrichWithRuntime(store, res.id, supervisor, res.doc), field: res.id };
    }
    case "duplicate_field": {
      assertFieldId(fieldName);
      const res = store.duplicateField(fieldName, input.to);
      onFieldChanged?.(res.id);
      return { ...enrichWithRuntime(store, res.id, supervisor, res.doc), field: res.id };
    }
    case "delete_field": {
      assertFieldId(fieldName);
      if (supervisor) {
        for (const id of supervisor.listActive(fieldName)) supervisor.cancelCard(fieldName, id);
      }
      const res = store.deleteField(fieldName);
      onFieldChanged?.(res.next);
      return { ...enrichWithRuntime(store, res.next, supervisor), field: res.next };
    }
    case "search": {
      const results = await store.searchFields(
        typeof input.query === "string" ? input.query : "",
        typeof input.limit === "number" ? input.limit : 50,
      );
      return { results } as unknown as EnrichedFieldSnapshot;
    }
    case "answer_ask": {
      const answer = input.answer ?? input.text;
      if (!input.cardId || typeof answer !== "string") {
        throw new Error("answer_ask requires cardId and answer (or text)");
      }
      const report = await store.answerAsk(fieldName, input.cardId, answer, cwd);
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "adopt",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return { ...enrichWithRuntime(store, fieldName, supervisor), report } as EnrichedFieldSnapshot;
    }
    case "set_box": {
      if (!input.boxId) throw new Error("set_box requires boxId");
      store.setBox(fieldName, { boxId: input.boxId, title: input.title, color: input.color });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "tidy": {
      const mode = input.mode === "relayout" ? "relayout" : "deoverlap";
      const doc = store.tidyField(fieldName, mode);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor, doc);
    }
    case "report_heights": {
      const heights = input.heights;
      if (heights && typeof heights === "object") {
        const doc = store.reportCardHeights(fieldName, heights);
        return finishSync(doc);
      }
      return finishSync();
    }
    case "follow_up": {
      if (!input.cardId || !input.followUp || !input.followUp.trim()) {
        throw new Error("follow_up requires cardId and non-empty followUp");
      }
      await store.followUpCard(fieldName, input.cardId, input.followUp, {
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "run_card": {
      if (!input.cardId) throw new Error("run_card requires cardId");
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "manual",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "cancel_card": {
      if (!input.cardId) throw new Error("cancel_card requires cardId");
      supervisor?.cancelCard(fieldName, input.cardId);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "reset_session": {
      if (!input.cardId) throw new Error("reset_session requires cardId");
      store.resetCardSession(fieldName, input.cardId);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "set_auto_pause": {
      const paused = Boolean(input.paused);
      if (supervisor) {
        supervisor.setPaused(fieldName, paused, Boolean(input.cancelActive));
      } else {
        store.setAutoDispatchPaused(fieldName, paused, Boolean(input.cancelActive));
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "set_field_defaults": {
      store.setFieldDefaults(fieldName, input.defaults ?? {});
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "chat_send": {
      if (!input.cardId || !input.message || !input.message.trim()) {
        throw new Error("chat_send requires cardId and non-empty message");
      }
      await store.sendChatMessage(fieldName, input.cardId, input.message, {
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "chat_drop_card": {
      if (!input.cardId) {
        throw new Error("chat_drop_card requires cardId");
      }
      const { doc } = store.dropChatResponseAsCard(fieldName, {
        cardId: input.cardId,
        messageId: input.messageId,
        text: input.text,
        wireFromChat: input.wireFromChat,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor, doc);
    }
    case "chat_clear": {
      if (!input.cardId) {
        throw new Error("chat_clear requires cardId");
      }
      supervisor?.cancelCard(fieldName, input.cardId);
      store.resetCardSession(fieldName, input.cardId);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    default:
      throw new Error(`Unknown app_sync action: ${String((input as { action: unknown }).action)}`);
  }
}

export interface AppAdoptRequest {
  action: "adopt_card" | "arm_wire" | "answer_ask" | "adopt_all";
  field?: string;
  cardId?: string;
  expectedText?: string;
  wireId?: string;
  answer?: string;
  /** A typed answer for an /ask card that lists no options. */
  text?: string;
}

export async function handleAppAdopt(
  store: FieldStore,
  input: AppAdoptRequest,
  cwd?: string,
  onFieldChanged?: (fieldName: string) => void,
  supervisor?: DispatchSupervisor,
): Promise<{ snapshot: EnrichedFieldSnapshot; report?: RunReport }> {
  const fieldName = input.field || "main";

  switch (input.action) {
    case "adopt_card": {
      if (!input.cardId) throw new Error("adopt_card requires cardId");
      store.adoptCard(fieldName, input.cardId, input.expectedText);
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "adopt",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return { snapshot: enrichWithRuntime(store, fieldName, supervisor) };
    }
    case "arm_wire": {
      if (!input.wireId) throw new Error("arm_wire requires wireId");
      const wire = store.armWire(fieldName, input.wireId);
      await store.reactToChange(fieldName, {
        changedCardIds: [wire.toId],
        origin: "adopt",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return { snapshot: enrichWithRuntime(store, fieldName, supervisor) };
    }
    case "answer_ask": {
      const answer = input.answer ?? input.text;
      if (!input.cardId || answer === undefined) {
        throw new Error("answer_ask requires cardId and answer (or text)");
      }
      const report = await store.answerAsk(fieldName, input.cardId, answer, cwd);
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "adopt",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return { snapshot: enrichWithRuntime(store, fieldName, supervisor), report };
    }
    case "adopt_all": {
      const changedIds: string[] = [];
      const snap = store.enrich(store.load(fieldName));
      for (const card of snap.doc.cards) {
        const trust = snap.cardTrust[card.id];
        if (trust === "proposal" || trust === "changed_since_adopted") {
          store.adoptCard(fieldName, card.id);
          changedIds.push(card.id);
        }
      }
      const snapAfterCards = store.enrich(store.load(fieldName));
      for (const wire of snapAfterCards.doc.wires) {
        const wTrust = snapAfterCards.wireTrust[wire.id];
        if (wTrust === "unarmed" || wTrust === "disarmed_by_change") {
          store.armWire(fieldName, wire.id);
          changedIds.push(wire.toId);
        }
      }
      if (changedIds.length > 0 && supervisor) {
        await store.reactToChange(fieldName, {
          changedCardIds: Array.from(new Set(changedIds)),
          origin: "adopt",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      return { snapshot: enrichWithRuntime(store, fieldName, supervisor) };
    }
    default:
      throw new Error(
        `Unknown app_adopt_and_arm action: ${String((input as { action: unknown }).action)}`,
      );
  }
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
        x: z.number().optional(),
        y: z.number().optional(),
        w: z.number().optional(),
        h: z.number().optional(),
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
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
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
