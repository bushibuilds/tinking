// Reusable Blueprints & Starter Recipes (.blueprint.json + 1-Click Blueprint Library Drawer).
// Loaded lazily through src/ui/rare.ts so index.html and dist/canvas.html carry almost zero extra bytes.
import { CARD_COLORS, WIRE_KINDS } from "../constants.js";
import {
  cleanBoxBorder,
  type Box,
  type BoxBorder,
  type Card,
  type CardColor,
  type FieldDocument,
  type PutBoxInput,
  type PutCardInput,
  type PutWireInput,
  type Wire,
  type WireKind,
  type WireSide,
} from "../types.js";
import { clearable, h, ownWords } from "./kit.js";

export const BLUEPRINTS_STORAGE_KEY = "tinking:blueprints:v1" as const;

export interface TinkingBlueprintV1 {
  kind: "tinking.blueprint";
  version: 1;
  id: string;
  name: string;
  description: string;
  category?: string;
  createdAt: string;
  boxes: Array<{
    relId: string;
    title: string;
    dx: number;
    dy: number;
    w: number;
    h: number;
    color: CardColor;
    border?: BoxBorder;
  }>;
  cards: Array<{
    relId: string;
    text: string;
    dx: number;
    dy: number;
    w: number;
    h: number;
    color: CardColor;
    boxRelId?: string | null;
  }>;
  wires: Array<{
    fromRelId: string;
    toRelId: string;
    kind: WireKind;
    label: string;
    fromSide?: WireSide;
    toSide?: WireSide;
    live?: boolean;
  }>;
}

export interface InstantiatedBlueprint {
  boxes: Array<PutBoxInput & { id: string; x: number; y: number; w: number; h: number; color: CardColor }>;
  cards: Array<PutCardInput & { id: string; x: number; y: number; w: number; h: number; color: CardColor; boxId: string | null }>;
  wires: Array<PutWireInput & { id: string; kind: WireKind; label: string }>;
  idMap: Record<string, string>;
  bounds: { x: number; y: number; w: number; h: number };
}

export interface BlueprintsHost {
  doc(): Pick<FieldDocument, "boxes" | "cards" | "wires" | "revision">;
  selection(): { boxId: string | null; cardIds: string[] };
  viewWorldRect(): { x: number; y: number; w: number; h: number };
  sync(req: Record<string, unknown>): Promise<unknown>;
  recordUndoGroup(count: number, beforeRevision: number): void;
  selectStamped(boxIds: string[], cardIds: string[]): void;
  chooseFile(onFile: (file: File) => void, accept: string): void;
  toast(msg: string): void;
}

const VALID_COLORS = new Set<string>(CARD_COLORS);
const COLOR_ALIASES: Record<string, CardColor> = {
  mint: "sage",
  green: "sage",
  rose: "peach",
  pink: "peach",
  coral: "peach",
  yellow: "butter",
  blue: "sky",
  purple: "lavender",
  default: "paper",
};
const VALID_WIRE_KINDS = new Set<string>(WIRE_KINDS);
const VALID_WIRE_SIDES = new Set<string>(["top", "right", "bottom", "left"]);

const FORBIDDEN_HEADER_ATTRS = new Set([
  "session",
  "sessionid",
  "session_id",
  "sessionmode",
  "cwd",
  "dir",
  "repo",
]);

const HOLD_RUN_HEAD_RE =
  /^\s*\/(?:ai|agent|claude|claude-code|codex|openai-codex|agy|antigravity|gemini|gemini-cli|chat|sh|term|every|trigger|cron)(?:\s|\[|$)/i;

function cardNeedsHoldRun(text: string): boolean {
  return HOLD_RUN_HEAD_RE.test(text);
}

let idCounter = 0;

function mintId(prefix: "box" | "card" | "wire" | "bp"): string {
  const bytes = new Uint8Array(5);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    let seed = (Date.now() ^ (++idCounter * 0x9e3779b1)) >>> 0;
    for (let i = 0; i < bytes.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      bytes[i] = seed & 0xff;
    }
  }
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, "0");
  }
  const seq = ((++idCounter) & 0xff).toString(16).padStart(2, "0");
  return `${prefix}_${hex}${seq}`;
}

function normalizeColor(raw: unknown, fallback: CardColor = "paper"): CardColor {
  if (typeof raw !== "string") return fallback;
  const clean = raw.trim().toLowerCase();
  if (VALID_COLORS.has(clean)) return clean as CardColor;
  return COLOR_ALIASES[clean] ?? fallback;
}

function sanitizeHeaderBracketBlock(bracketInner: string): string {
  const kept: string[] = [];
  const tokenRe =
    /([a-zA-Z_][a-zA-Z0-9_-]*)\s*([=:])\s*(?:"([^"]*)"|'([^']*)'|([^\s,\]]+))|([^\s,\]=:]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(bracketInner)) !== null) {
    if (m[1] !== undefined) {
      const key = m[1].toLowerCase();
      if (FORBIDDEN_HEADER_ATTRS.has(key)) continue;
      const sep = m[2] || "=";
      if (m[3] !== undefined) {
        kept.push(`${m[1]}${sep}"${m[3]}"`);
      } else if (m[4] !== undefined) {
        kept.push(`${m[1]}${sep}'${m[4]}'`);
      } else {
        kept.push(`${m[1]}${sep}${m[5] ?? ""}`);
      }
    } else if (m[6]) {
      kept.push(m[6]);
    }
  }
  return kept.length > 0 ? `[${kept.join(" ")}]` : "";
}

/**
 * Sanitizes card text for portable Blueprint sharing and fresh instantiation:
 * - Strips `session=...` and local `cwd=` / `dir=` / `repo=` attributes from slash-command header brackets.
 * - Strips `[[file:assets/...]]` (and `[[file:...]]`) attachment tokens cleanly without leaving trailing blank lines.
 * - Optionally remaps `[[tink:oldId]]` / `[[tink:oldId|label]]` tokens when `idMap` is provided.
 */
export function sanitizeBlueprintCardText(
  rawText: string,
  idMap?: ReadonlyMap<string, string>,
): string {
  let text = String(rawText ?? "").replace(/\r\n/g, "\n");

  // 1. Strip [[file:...]] attachment tokens cleanly
  if (text.includes("[[file:")) {
    text = text
      .replace(/^[ \t]*\[\[file:[^\][]+\]\][ \t]*(?:\n|$)/gm, "")
      .replace(/[ \t]*\[\[file:[^\][]+\]\]/g, "");
  }

  // 2. Sanitize command header brackets on the first non-empty command line
  const lines = text.split("\n");
  if (lines.length > 0) {
    const first = lines[0]!;
    const headMatch = first.match(/^(\s*\/[a-zA-Z][a-zA-Z0-9_-]*)((?:\s*\[[^\]]*\])+)([\s\S]*)$/);
    if (headMatch) {
      const cmdPrefix = headMatch[1]!;
      const rawBrackets = headMatch[2]!;
      const tail = headMatch[3] ?? "";
      const cleanedBlocks: string[] = [];
      const blockRe = /\[([^\]]*)\]/g;
      let bm: RegExpExecArray | null;
      while ((bm = blockRe.exec(rawBrackets)) !== null) {
        const cleaned = sanitizeHeaderBracketBlock(bm[1] ?? "");
        if (cleaned) cleanedBlocks.push(cleaned);
      }
      const bracketPart = cleanedBlocks.length > 0 ? ` ${cleanedBlocks.join(" ")}` : "";
      const tailPart = tail ? (/^\s/.test(tail) ? tail : ` ${tail}`) : "";
      lines[0] = `${cmdPrefix}${bracketPart}${tailPart}`;
    }
  }
  text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();

  // 3. Remap [[tink:id]] and [[tink:id|label]] tokens when idMap is supplied
  if (idMap && idMap.size > 0 && text.includes("[[tink:")) {
    text = text.replace(/\[\[tink:([A-Za-z0-9_.:-]+)(\|[^\][]+)?\]\]/g, (full, oldId: string, labelPart?: string) => {
      const mapped = idMap.get(oldId);
      if (!mapped) return full;
      return `[[tink:${mapped}${labelPart ?? ""}]]`;
    });
  }

  return text;
}

export function slugifyBlueprintFilename(name: string): string {
  const base = String(name || "blueprint")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56) || "blueprint";
  return `${base}.blueprint.json`;
}

/**
 * Extracts a portable, privacy-sanitized `TinkingBlueprintV1` from a selected Box
 * and/or set of selected Cards on a Field.
 */
export function extractBlueprintFromSelection(
  doc: Pick<FieldDocument, "boxes" | "cards" | "wires">,
  opts: {
    boxId?: string;
    cardIds?: Iterable<string>;
    name: string;
    description?: string;
    category?: string;
  },
): TinkingBlueprintV1 {
  const name = String(opts.name ?? "").trim();
  if (!name) {
    throw new Error("Blueprint name is required.");
  }

  const explicitCardSet = new Set<string>(opts.cardIds ?? []);
  const selectedBoxMap = new Map<string, Box>();
  const selectedCardMap = new Map<string, Card>();

  if (opts.boxId) {
    const box = doc.boxes.find((b) => b.id === opts.boxId);
    if (box) {
      selectedBoxMap.set(box.id, box);
      for (const c of doc.cards) {
        if (c.boxId === box.id) selectedCardMap.set(c.id, c);
      }
    }
  }

  for (const c of doc.cards) {
    if (explicitCardSet.has(c.id)) {
      selectedCardMap.set(c.id, c);
    }
  }

  // Include any Box whose members in doc.cards are selected
  if (selectedCardMap.size > 0) {
    for (const box of doc.boxes) {
      if (selectedBoxMap.has(box.id)) continue;
      const members = doc.cards.filter((c) => c.boxId === box.id);
      if (members.length > 0 && members.every((m) => selectedCardMap.has(m.id))) {
        selectedBoxMap.set(box.id, box);
      }
    }
  }

  const includedBoxes = [...selectedBoxMap.values()];
  const includedCards = [...selectedCardMap.values()];

  if (includedBoxes.length === 0 && includedCards.length === 0) {
    throw new Error("Select a Box or at least one Tink to save as a Blueprint.");
  }

  let minX = Infinity;
  let minY = Infinity;
  for (const b of includedBoxes) {
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
  }
  for (const c of includedCards) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
  }
  if (!Number.isFinite(minX)) minX = 0;
  if (!Number.isFinite(minY)) minY = 0;

  const boxRelByOldId = new Map<string, string>();
  const cardRelByOldId = new Map<string, string>();
  const nodeRelByOldId = new Map<string, string>();

  includedBoxes.forEach((b, idx) => {
    const relId = `b${idx + 1}`;
    boxRelByOldId.set(b.id, relId);
    nodeRelByOldId.set(b.id, relId);
  });
  includedCards.forEach((c, idx) => {
    const relId = `c${idx + 1}`;
    cardRelByOldId.set(c.id, relId);
    nodeRelByOldId.set(c.id, relId);
  });

  const boxes: TinkingBlueprintV1["boxes"] = includedBoxes.map((b) => {
    const border = cleanBoxBorder(b.border);
    const w = b.collapsed && b.expandedW ? b.expandedW : b.w;
    const h = b.collapsed && b.expandedH ? b.expandedH : b.h;
    return {
      relId: boxRelByOldId.get(b.id)!,
      title: String(b.title || "Box").trim() || "Box",
      dx: Math.round(b.x - minX),
      dy: Math.round(b.y - minY),
      w: Math.max(140, Math.round(w || 420)),
      h: Math.max(80, Math.round(h || 280)),
      color: normalizeColor(b.color),
      ...(border ? { border } : {}),
    };
  });

  const cards: TinkingBlueprintV1["cards"] = includedCards.map((c) => {
    const boxRelId = c.boxId && boxRelByOldId.has(c.boxId) ? boxRelByOldId.get(c.boxId)! : null;
    return {
      relId: cardRelByOldId.get(c.id)!,
      text: sanitizeBlueprintCardText(c.text, cardRelByOldId),
      dx: Math.round(c.x - minX),
      dy: Math.round(c.y - minY),
      w: Math.max(140, Math.round(c.w || 248)),
      h: Math.max(56, Math.round(c.h || 98)),
      color: normalizeColor(c.color),
      boxRelId,
    };
  });

  const wires: TinkingBlueprintV1["wires"] = [];
  for (const w of doc.wires) {
    const fromRelId = nodeRelByOldId.get(w.fromId);
    const toRelId = cardRelByOldId.get(w.toId);
    if (!fromRelId || !toRelId) continue;
    wires.push({
      fromRelId,
      toRelId,
      kind: VALID_WIRE_KINDS.has(w.kind) ? w.kind : "flow",
      label: String(w.label ?? ""),
      ...(w.fromSide && VALID_WIRE_SIDES.has(w.fromSide) ? { fromSide: w.fromSide } : {}),
      ...(w.toSide && VALID_WIRE_SIDES.has(w.toSide) ? { toSide: w.toSide } : {}),
      ...(w.live ? { live: true } : {}),
    });
  }

  return {
    kind: "tinking.blueprint",
    version: 1,
    id: mintId("bp"),
    name: name.slice(0, 120),
    description: String(opts.description ?? "").trim().slice(0, 360),
    ...(opts.category ? { category: String(opts.category).trim().slice(0, 48) } : {}),
    createdAt: new Date().toISOString(),
    boxes,
    cards,
    wires,
  };
}

export function blueprintBounds(bp: Pick<TinkingBlueprintV1, "boxes" | "cards">): {
  minX: number;
  minY: number;
  w: number;
  h: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of bp.boxes) {
    if (b.dx < minX) minX = b.dx;
    if (b.dy < minY) minY = b.dy;
    if (b.dx + b.w > maxX) maxX = b.dx + b.w;
    if (b.dy + b.h > maxY) maxY = b.dy + b.h;
  }
  for (const c of bp.cards) {
    if (c.dx < minX) minX = c.dx;
    if (c.dy < minY) minY = c.dy;
    if (c.dx + c.w > maxX) maxX = c.dx + c.w;
    if (c.dy + c.h > maxY) maxY = c.dy + c.h;
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, w: 320, h: 200 };
  return {
    minX,
    minY,
    w: Math.max(140, Math.round(maxX - minX)),
    h: Math.max(80, Math.round(maxY - minY)),
  };
}

/**
 * Stamps a `TinkingBlueprintV1` at `origin` with fresh unique IDs (`box_...`, `card_...`, `wire_...`),
 * remapping `boxRelId`, wire endpoints, and any internal `[[tink:relId|...]]` tokens.
 */
export function instantiateBlueprint(
  bp: TinkingBlueprintV1,
  origin: { x: number; y: number },
): InstantiatedBlueprint {
  const ox = Math.round(Number(origin.x) || 0);
  const oy = Math.round(Number(origin.y) || 0);

  const boxIdByRel = new Map<string, string>();
  const cardIdByRel = new Map<string, string>();
  const nodeIdByRel = new Map<string, string>();

  for (const b of bp.boxes) {
    const fresh = mintId("box");
    boxIdByRel.set(b.relId, fresh);
    nodeIdByRel.set(b.relId, fresh);
  }
  for (const c of bp.cards) {
    const fresh = mintId("card");
    cardIdByRel.set(c.relId, fresh);
    nodeIdByRel.set(c.relId, fresh);
  }

  const boxes: InstantiatedBlueprint["boxes"] = bp.boxes.map((b) => {
    const border = cleanBoxBorder(b.border);
    return {
      id: boxIdByRel.get(b.relId)!,
      title: b.title || "Box",
      x: ox + Math.round(b.dx),
      y: oy + Math.round(b.dy),
      w: Math.round(b.w),
      h: Math.round(b.h),
      color: normalizeColor(b.color),
      ...(border ? { border } : {}),
    };
  });

  const cards: InstantiatedBlueprint["cards"] = bp.cards.map((c) => {
    const boxId = c.boxRelId && boxIdByRel.has(c.boxRelId) ? boxIdByRel.get(c.boxRelId)! : null;
    const text = sanitizeBlueprintCardText(c.text, cardIdByRel);
    return {
      id: cardIdByRel.get(c.relId)!,
      text,
      x: ox + Math.round(c.dx),
      y: oy + Math.round(c.dy),
      w: Math.round(c.w),
      h: Math.round(c.h),
      color: normalizeColor(c.color),
      boxId,
    };
  });

  const wires: InstantiatedBlueprint["wires"] = [];
  for (const w of bp.wires) {
    const fromId = nodeIdByRel.get(w.fromRelId);
    const toId = cardIdByRel.get(w.toRelId);
    if (!fromId || !toId) continue;
    wires.push({
      id: mintId("wire"),
      fromId,
      toId,
      kind: VALID_WIRE_KINDS.has(w.kind) ? w.kind : "flow",
      label: String(w.label ?? ""),
      ...(w.fromSide && VALID_WIRE_SIDES.has(w.fromSide) ? { fromSide: w.fromSide } : {}),
      ...(w.toSide && VALID_WIRE_SIDES.has(w.toSide) ? { toSide: w.toSide } : {}),
      ...(w.live ? { live: true } : {}),
    });
  }

  const bnd = blueprintBounds(bp);
  const idMap: Record<string, string> = {};
  for (const [k, v] of nodeIdByRel.entries()) idMap[k] = v;

  return {
    boxes,
    cards,
    wires,
    idMap,
    bounds: {
      x: ox + Math.round(bnd.minX),
      y: oy + Math.round(bnd.minY),
      w: bnd.w,
      h: bnd.h,
    },
  };
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const REL_ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

/**
 * Validates and normalizes untrusted `.blueprint.json` input into a clean `TinkingBlueprintV1`.
 * Throws a descriptive `Error` on malformed, dangerous, or schema-invalid payloads.
 */
export function parseBlueprintJson(raw: string | unknown): TinkingBlueprintV1 {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length > 2_000_000) {
      throw new Error("Blueprint file is too large (over 2 MB).");
    }
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("Invalid JSON in Blueprint file.");
    }
  }
  if (!isPlainRecord(parsed)) {
    throw new Error("Blueprint must be a JSON object.");
  }
  if (parsed.kind !== "tinking.blueprint") {
    throw new Error('Not a Tinking Blueprint (expected kind "tinking.blueprint").');
  }
  if (parsed.version !== 1) {
    throw new Error(`Unsupported Blueprint version: ${String(parsed.version)}.`);
  }
  if (typeof parsed.name !== "string" || !parsed.name.trim()) {
    throw new Error("Blueprint must have a non-empty name.");
  }
  if (!Array.isArray(parsed.boxes) || !Array.isArray(parsed.cards) || !Array.isArray(parsed.wires)) {
    throw new Error("Blueprint must include boxes, cards, and wires arrays.");
  }
  if (parsed.boxes.length > 100 || parsed.cards.length > 300 || parsed.wires.length > 600) {
    throw new Error("Blueprint exceeds maximum item limits.");
  }
  if (parsed.boxes.length === 0 && parsed.cards.length === 0) {
    throw new Error("Blueprint cannot be empty (needs at least one Box or Tink).");
  }

  const seenRelIds = new Set<string>();
  const boxRelIds = new Set<string>();
  const cardRelIds = new Set<string>();

  const boxes: TinkingBlueprintV1["boxes"] = parsed.boxes.map((item, idx) => {
    if (!isPlainRecord(item)) throw new Error(`Invalid box at index ${idx}.`);
    const relId = typeof item.relId === "string" ? item.relId.trim() : "";
    if (!REL_ID_RE.test(relId)) throw new Error(`Invalid box relId at index ${idx}.`);
    if (seenRelIds.has(relId)) throw new Error(`Duplicate relId "${relId}" in Blueprint.`);
    seenRelIds.add(relId);
    boxRelIds.add(relId);

    const dx = Number(item.dx);
    const dy = Number(item.dy);
    const w = Number(item.w);
    const h = Number(item.h);
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(w) || !Number.isFinite(h)) {
      throw new Error(`Box "${relId}" has non-finite coordinates or dimensions.`);
    }
    if (w <= 0 || h <= 0 || w > 8000 || h > 8000 || Math.abs(dx) > 100_000 || Math.abs(dy) > 100_000) {
      throw new Error(`Box "${relId}" dimensions are out of bounds.`);
    }
    const title = typeof item.title === "string" ? item.title.trim().slice(0, 160) || "Box" : "Box";
    const border = cleanBoxBorder(item.border);
    return {
      relId,
      title,
      dx: Math.round(dx),
      dy: Math.round(dy),
      w: Math.max(120, Math.round(w)),
      h: Math.max(60, Math.round(h)),
      color: normalizeColor(item.color),
      ...(border ? { border } : {}),
    };
  });

  const cards: TinkingBlueprintV1["cards"] = parsed.cards.map((item, idx) => {
    if (!isPlainRecord(item)) throw new Error(`Invalid card at index ${idx}.`);
    const relId = typeof item.relId === "string" ? item.relId.trim() : "";
    if (!REL_ID_RE.test(relId)) throw new Error(`Invalid card relId at index ${idx}.`);
    if (seenRelIds.has(relId)) throw new Error(`Duplicate relId "${relId}" in Blueprint.`);
    seenRelIds.add(relId);
    cardRelIds.add(relId);

    if (typeof item.text !== "string") {
      throw new Error(`Card "${relId}" is missing text.`);
    }
    if (item.text.length > 80_000) {
      throw new Error(`Card "${relId}" text is too long.`);
    }
    const dx = Number(item.dx);
    const dy = Number(item.dy);
    const w = Number(item.w);
    const h = Number(item.h);
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(w) || !Number.isFinite(h)) {
      throw new Error(`Card "${relId}" has non-finite coordinates or dimensions.`);
    }
    if (w <= 0 || h <= 0 || w > 4000 || h > 4000 || Math.abs(dx) > 100_000 || Math.abs(dy) > 100_000) {
      throw new Error(`Card "${relId}" dimensions are out of bounds.`);
    }
    let boxRelId: string | null = null;
    if (item.boxRelId !== undefined && item.boxRelId !== null && item.boxRelId !== "") {
      if (typeof item.boxRelId !== "string" || !boxRelIds.has(item.boxRelId)) {
        throw new Error(`Card "${relId}" references unknown boxRelId "${String(item.boxRelId)}".`);
      }
      boxRelId = item.boxRelId;
    }
    return {
      relId,
      text: sanitizeBlueprintCardText(item.text),
      dx: Math.round(dx),
      dy: Math.round(dy),
      w: Math.max(120, Math.round(w)),
      h: Math.max(48, Math.round(h)),
      color: normalizeColor(item.color),
      boxRelId,
    };
  });

  const wires: TinkingBlueprintV1["wires"] = parsed.wires.map((item, idx) => {
    if (!isPlainRecord(item)) throw new Error(`Invalid wire at index ${idx}.`);
    const fromRelId = typeof item.fromRelId === "string" ? item.fromRelId.trim() : "";
    const toRelId = typeof item.toRelId === "string" ? item.toRelId.trim() : "";
    if (!seenRelIds.has(fromRelId)) {
      throw new Error(`Wire at index ${idx} references unknown fromRelId "${fromRelId}".`);
    }
    if (!cardRelIds.has(toRelId)) {
      throw new Error(`Wire at index ${idx} must target a valid card toRelId ("${toRelId}").`);
    }
    const rawKind = typeof item.kind === "string" ? item.kind.trim().toLowerCase() : "flow";
    if (!VALID_WIRE_KINDS.has(rawKind)) {
      throw new Error(`Wire at index ${idx} has invalid kind "${String(item.kind)}".`);
    }
    const kind = rawKind as WireKind;
    if (fromRelId === toRelId && kind !== "loop") {
      throw new Error(`Self-wire on "${fromRelId}" is only allowed for loop wires.`);
    }
    const label = typeof item.label === "string" ? item.label.slice(0, 140) : "";
    const fromSide =
      typeof item.fromSide === "string" && VALID_WIRE_SIDES.has(item.fromSide)
        ? (item.fromSide as WireSide)
        : undefined;
    const toSide =
      typeof item.toSide === "string" && VALID_WIRE_SIDES.has(item.toSide)
        ? (item.toSide as WireSide)
        : undefined;
    return {
      fromRelId,
      toRelId,
      kind,
      label,
      ...(fromSide ? { fromSide } : {}),
      ...(toSide ? { toSide } : {}),
      ...(item.live === true ? { live: true } : {}),
    };
  });

  const rawId =
    typeof parsed.id === "string" && REL_ID_RE.test(parsed.id.trim())
      ? parsed.id.trim()
      : mintId("bp");
  const createdAt =
    typeof parsed.createdAt === "string" && parsed.createdAt.trim()
      ? parsed.createdAt.trim().slice(0, 48)
      : new Date().toISOString();
  const description =
    typeof parsed.description === "string" ? parsed.description.trim().slice(0, 360) : "";
  const category =
    typeof parsed.category === "string" && parsed.category.trim()
      ? parsed.category.trim().slice(0, 48)
      : undefined;

  return {
    kind: "tinking.blueprint",
    version: 1,
    id: rawId,
    name: parsed.name.trim().slice(0, 120),
    description,
    ...(category ? { category } : {}),
    createdAt,
    boxes,
    cards,
    wires,
  };
}

// ---- Built-in Starter Recipes ----

export const STARTER_BLUEPRINTS: ReadonlyArray<TinkingBlueprintV1> = [
  {
    kind: "tinking.blueprint",
    version: 1,
    id: "starter-decision-scorecard",
    name: "Decision Scorecard",
    description:
      "Score competing options in a live /data table, compute weighted rankings, gate on a minimum threshold, and synthesize trade-offs with /ai.",
    category: "Strategy",
    createdAt: "2026-12-27T00:00:00.000Z",
    boxes: [
      {
        relId: "b1",
        title: "Decision Scorecard",
        dx: 0,
        dy: 0,
        w: 1080,
        h: 530,
        color: "sky",
        border: { fill: "soft" },
      },
    ],
    cards: [
      {
        relId: "c1",
        boxRelId: "b1",
        dx: 28,
        dy: 56,
        w: 332,
        h: 220,
        color: "sky",
        text: [
          "/data",
          "| option | impact | confidence | effort |",
          "| --- | --- | --- | --- |",
          "| Local-first sync | 9 | 8 | 5 |",
          "| Team blueprints | 8 | 9 | 3 |",
          "| Mobile offline | 7 | 6 | 7 |",
          "| Custom plugins | 6 | 5 | 8 |",
        ].join("\n"),
      },
      {
        relId: "c2",
        boxRelId: "b1",
        dx: 416,
        dy: 56,
        w: 316,
        h: 170,
        color: "lavender",
        text: [
          "/compute",
          "map score = impact * 0.45 + confidence * 0.35 - effort * 0.2 | sort -score | filter score >= 5.5",
        ].join("\n"),
      },
      {
        relId: "c3",
        boxRelId: "b1",
        dx: 788,
        dy: 56,
        w: 256,
        h: 120,
        color: "butter",
        text: "? count >= 1",
      },
      {
        relId: "c4",
        boxRelId: "b1",
        dx: 416,
        dy: 296,
        w: 628,
        h: 196,
        color: "peach",
        text: [
          "/ai [wired]",
          "Compare the top-ranked contenders that cleared the score bar against the full options table.",
          "1. State a clear recommendation and why it wins on weighted value vs. effort.",
          "2. Name the riskiest assumption to validate first and propose a 1-week milestone.",
        ].join("\n"),
      },
    ],
    wires: [
      { fromRelId: "c1", toRelId: "c2", kind: "flow", label: "options", fromSide: "right", toSide: "left" },
      { fromRelId: "c2", toRelId: "c3", kind: "flow", label: "ranked", fromSide: "right", toSide: "left" },
      { fromRelId: "c3", toRelId: "c4", kind: "yes", label: "clears bar", fromSide: "bottom", toSide: "top" },
    ],
  },
  {
    kind: "tinking.blueprint",
    version: 1,
    id: "starter-scheduled-pulse-monitor",
    name: "Scheduled Pulse Monitor",
    description:
      "Run a recurring /every 30m heartbeat into a local /sh health probe and summarize anomalies or drift with /ai.",
    category: "Automation",
    createdAt: "2026-12-27T00:00:00.000Z",
    boxes: [
      {
        relId: "b1",
        title: "Scheduled Pulse Monitor",
        dx: 0,
        dy: 0,
        w: 1100,
        h: 356,
        color: "sage",
        border: { fill: "soft" },
      },
    ],
    cards: [
      {
        relId: "c1",
        boxRelId: "b1",
        dx: 28,
        dy: 64,
        w: 248,
        h: 132,
        color: "butter",
        text: ["/every 30m", "Workspace & service health pulse"].join("\n"),
      },
      {
        relId: "c2",
        boxRelId: "b1",
        dx: 332,
        dy: 56,
        w: 368,
        h: 256,
        color: "sage",
        text: [
          "/sh",
          'echo "=== Uptime ===" && uptime',
          'echo "=== Disk ===" && df -h . | tail -n 1',
          'echo "=== Git ===" && git status -sb 2>/dev/null || true',
        ].join("\n"),
      },
      {
        relId: "c3",
        boxRelId: "b1",
        dx: 756,
        dy: 56,
        w: 312,
        h: 224,
        color: "peach",
        text: [
          "/ai [wired]",
          "Inspect the latest probe output for anomalies (high system load, low disk headroom, unexpected dirty state, or command errors).",
          "Reply with a calm 2-line status verdict and any action required.",
        ].join("\n"),
      },
    ],
    wires: [
      { fromRelId: "c1", toRelId: "c2", kind: "flow", label: "every 30m", fromSide: "right", toSide: "left" },
      { fromRelId: "c2", toRelId: "c3", kind: "flow", label: "probe log", fromSide: "right", toSide: "left" },
    ],
  },
  {
    kind: "tinking.blueprint",
    version: 1,
    id: "starter-story-conversion-funnel",
    name: "Story & Conversion Funnel",
    description:
      "Chain four product narrative stages into an /ai critique & copy synthesizer demonstrating transitive Sees: Wired across hops.",
    category: "Product & Copy",
    createdAt: "2026-12-27T00:00:00.000Z",
    boxes: [
      {
        relId: "b1",
        title: "Story & Conversion Funnel",
        dx: 0,
        dy: 0,
        w: 1180,
        h: 492,
        color: "butter",
        border: { fill: "soft" },
      },
    ],
    cards: [
      {
        relId: "c1",
        boxRelId: "b1",
        dx: 28,
        dy: 56,
        w: 248,
        h: 164,
        color: "paper",
        text: [
          "**1. Hook & Arrival**",
          "Who arrives and what immediate tension brought them?",
          "- Audience: Builders juggling scattered docs & tabs",
          "- Headline: Think, wire, and run on one calm canvas",
        ].join("\n"),
      },
      {
        relId: "c2",
        boxRelId: "b1",
        dx: 320,
        dy: 56,
        w: 248,
        h: 164,
        color: "sky",
        text: [
          "**2. First Aha (30s)**",
          "What tactile win happens before any setup?",
          "- Drop two Tinks, pull one wire, see live structure",
          "- Zero sign-up gate before real value",
        ].join("\n"),
      },
      {
        relId: "c3",
        boxRelId: "b1",
        dx: 612,
        dy: 56,
        w: 248,
        h: 164,
        color: "butter",
        text: [
          "**3. Proof & Trust**",
          "Why trust it with serious daily work?",
          "- Plain-text JSON files you own locally",
          "- Deterministic tables & gates before AI runs",
        ].join("\n"),
      },
      {
        relId: "c4",
        boxRelId: "b1",
        dx: 904,
        dy: 56,
        w: 248,
        h: 164,
        color: "sage",
        text: [
          "**4. Commit & CTA**",
          "What clear next step closes the loop?",
          "- Primary CTA: Start a fresh Thought",
          "- Secondary CTA: Stamp a Starter Blueprint",
        ].join("\n"),
      },
      {
        relId: "c5",
        boxRelId: "b1",
        dx: 612,
        dy: 268,
        w: 540,
        h: 190,
        color: "peach",
        text: [
          "/ai [wired]",
          "Read all 4 upstream funnel stages through the connected wire chain.",
          "1. Diagnose the sharpest narrative drop-off or objection left unanswered.",
          "2. Write crisp, high-conviction headline + subcopy pairs for Stages 1 to 4.",
        ].join("\n"),
      },
    ],
    wires: [
      { fromRelId: "c1", toRelId: "c2", kind: "flow", label: "curiosity", fromSide: "right", toSide: "left" },
      { fromRelId: "c2", toRelId: "c3", kind: "flow", label: "aha", fromSide: "right", toSide: "left" },
      { fromRelId: "c3", toRelId: "c4", kind: "flow", label: "trust", fromSide: "right", toSide: "left" },
      { fromRelId: "c4", toRelId: "c5", kind: "flow", label: "full chain", fromSide: "bottom", toSide: "top" },
    ],
  },
  {
    kind: "tinking.blueprint",
    version: 1,
    id: "starter-three-angle-critique",
    name: "Three-Angle Critique",
    description:
      "Wire one Idea or Draft Tink into three parallel /ai lenses (Skeptic, User Psychology, Simplifier) and converge them into a final Synthesis.",
    category: "Thinking",
    createdAt: "2026-12-27T00:00:00.000Z",
    boxes: [
      {
        relId: "b1",
        title: "Three-Angle Critique",
        dx: 0,
        dy: 0,
        w: 1180,
        h: 640,
        color: "lavender",
        border: { fill: "soft" },
      },
    ],
    cards: [
      {
        relId: "c1",
        boxRelId: "b1",
        dx: 28,
        dy: 224,
        w: 284,
        h: 184,
        color: "paper",
        text: [
          "**Idea / Draft**",
          "Replace this Tink with your product pitch, design spec, essay draft, or architecture proposal.",
          "",
          "Core thesis: Reusable spatial tools let teams share how they think, not just static docs.",
        ].join("\n"),
      },
      {
        relId: "c2",
        boxRelId: "b1",
        dx: 380,
        dy: 56,
        w: 364,
        h: 168,
        color: "peach",
        text: [
          "/ai [wired]",
          "**Lens 1: Skeptic**",
          "Steelman the toughest critique of this draft. Expose hidden assumptions, edge cases, operational risks, and reasons it could fail.",
        ].join("\n"),
      },
      {
        relId: "c3",
        boxRelId: "b1",
        dx: 380,
        dy: 248,
        w: 364,
        h: 168,
        color: "sky",
        text: [
          "/ai [wired]",
          "**Lens 2: User Psychology**",
          "Evaluate how a real person feels encountering this for the first time. Where is the cognitive friction, hesitation, or moment of delight?",
        ].join("\n"),
      },
      {
        relId: "c4",
        boxRelId: "b1",
        dx: 380,
        dy: 440,
        w: 364,
        h: 168,
        color: "sage",
        text: [
          "/ai [wired]",
          "**Lens 3: Simplifier**",
          "Cut 40% of scope, steps, or jargon while making the core value twice as clear. Propose the smallest version worth shipping now.",
        ].join("\n"),
      },
      {
        relId: "c5",
        boxRelId: "b1",
        dx: 812,
        dy: 212,
        w: 340,
        h: 216,
        color: "lavender",
        text: [
          "/ai [wired]",
          "**Synthesis**",
          "Weigh the Skeptic, User Psychology, and Simplifier lenses alongside the original draft. Resolve trade-offs into a decisive revision and 3 next steps.",
        ].join("\n"),
      },
    ],
    wires: [
      { fromRelId: "c1", toRelId: "c2", kind: "flow", label: "draft", fromSide: "right", toSide: "left" },
      { fromRelId: "c1", toRelId: "c3", kind: "flow", label: "draft", fromSide: "right", toSide: "left" },
      { fromRelId: "c1", toRelId: "c4", kind: "flow", label: "draft", fromSide: "right", toSide: "left" },
      { fromRelId: "c2", toRelId: "c5", kind: "flow", label: "skeptic", fromSide: "right", toSide: "left" },
      { fromRelId: "c3", toRelId: "c5", kind: "flow", label: "psychology", fromSide: "right", toSide: "left" },
      { fromRelId: "c4", toRelId: "c5", kind: "flow", label: "simplifier", fromSide: "right", toSide: "left" },
    ],
  },
];

// ---- Local Library Storage (localStorage key `tinking:blueprints:v1`) ----

function resolveStorage(
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): Pick<Storage, "getItem" | "setItem"> | null {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadSavedBlueprints(
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): TinkingBlueprintV1[] {
  const st = resolveStorage(storage);
  if (!st) return [];
  try {
    const raw = st.getItem(BLUEPRINTS_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const out: TinkingBlueprintV1[] = [];
    for (const item of arr) {
      try {
        out.push(parseBlueprintJson(item));
      } catch {
        // Skip corrupted entries without breaking the library
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveUserBlueprint(
  bp: TinkingBlueprintV1,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): TinkingBlueprintV1[] {
  const clean = parseBlueprintJson(bp);
  const st = resolveStorage(storage);
  const existing = loadSavedBlueprints(st).filter((x) => x.id !== clean.id);
  const next = [clean, ...existing].slice(0, 200);
  if (st) {
    try {
      st.setItem(BLUEPRINTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage quota or private-mode restriction
    }
  }
  return next;
}

export function deleteUserBlueprint(
  id: string,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): TinkingBlueprintV1[] {
  const st = resolveStorage(storage);
  const next = loadSavedBlueprints(st).filter((x) => x.id !== id);
  if (st) {
    try {
      st.setItem(BLUEPRINTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }
  return next;
}

export function downloadBlueprintJson(bp: TinkingBlueprintV1): string {
  const filename = slugifyBlueprintFilename(bp.name);
  const blob = new Blob([JSON.stringify(bp, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = h("a", { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  return filename;
}

/**
 * Finds an open collision-free world coordinate for a `bpW x bpH` Blueprint,
 * preferring the center of the current viewport and expanding outward cleanly so
 * multiple consecutive drops never overlap existing Boxes or Tinks.
 */
export function findOpenBlueprintSpot(
  doc: Pick<FieldDocument, "boxes" | "cards">,
  viewRect: { x: number; y: number; w: number; h: number },
  bpW: number,
  bpH: number,
): { x: number; y: number } {
  const gap = 44;
  const occupied: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const b of doc.boxes) {
    occupied.push({ x: b.x, y: b.y, w: b.w || 420, h: b.h || 280 });
  }
  for (const c of doc.cards) {
    occupied.push({ x: c.x, y: c.y, w: c.w || 248, h: c.h || 120 });
  }

  const fitsW = viewRect.w >= bpW;
  const cx = Math.round(fitsW ? viewRect.x + (viewRect.w - bpW) / 2 : viewRect.x + 16);
  const cy = Math.round(viewRect.h >= bpH ? viewRect.y + (viewRect.h - bpH) / 2 : viewRect.y + 16);

  const isFree = (x: number, y: number): boolean => {
    for (let i = 0; i < occupied.length; i++) {
      const r = occupied[i]!;
      if (
        r.x < x + bpW + gap &&
        r.x + r.w > x - gap &&
        r.y < y + bpH + gap &&
        r.y + r.h > y - gap
      ) {
        return false;
      }
    }
    return true;
  };

  if (isFree(cx, cy)) return { x: cx, y: cy };

  // Prefer neat downward or rightward slots near the viewport center first
  const stepX = Math.max(180, Math.round(bpW * 0.55) + gap);
  const stepY = Math.max(160, Math.round(bpH * 0.55) + gap);
  const priorityOffsets: Array<[number, number]> = [
    [0, bpH + gap + 12],
    [bpW + gap + 12, 0],
    [0, -(bpH + gap + 12)],
    [-(bpW + gap + 12), 0],
  ];
  for (const [ox, oy] of priorityOffsets) {
    if (isFree(cx + ox, cy + oy)) return { x: cx + ox, y: cy + oy };
  }

  for (let ring = 1; ring <= 18; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const x = cx + dx * stepX;
        const y = cy + dy * stepY;
        if (isFree(x, y)) return { x, y };
      }
    }
  }
  return { x: cx, y: cy + bpH + gap + 12 };
}

/**
 * Stamps a Blueprint onto the current Field (`put_box`, `put_card`, `put_wire`),
 * groups all writes for single-step Undo, selects the stamped unit for immediate dragging,
 * and toasts `"Dropped “<Name>”"`.
 */
export async function stampBlueprint(
  host: BlueprintsHost,
  bp: TinkingBlueprintV1,
  exactOrigin?: { x: number; y: number },
): Promise<InstantiatedBlueprint> {
  const docBefore = host.doc();
  const beforeRev = docBefore.revision ?? 0;
  const bnd = blueprintBounds(bp);
  const spot = exactOrigin ?? findOpenBlueprintSpot(docBefore, host.viewWorldRect(), bnd.w, bnd.h);
  const origin = { x: Math.round(spot.x - bnd.minX), y: Math.round(spot.y - bnd.minY) };
  const inst = instantiateBlueprint(bp, origin);

  let steps = 0;
  for (const box of inst.boxes) {
    await host.sync({ action: "put_box", box });
    steps++;
  }
  for (const card of inst.cards) {
    const holdRun = cardNeedsHoldRun(card.text);
    await host.sync({ action: "put_card", card, ...(holdRun ? { holdRun: true } : {}) });
    steps++;
  }
  for (const wire of inst.wires) {
    await host.sync({ action: "put_wire", wire });
    steps++;
  }

  if (steps > 1) {
    host.recordUndoGroup(steps, beforeRev);
  }
  host.selectStamped(
    inst.boxes.map((b) => b.id),
    inst.cards.map((c) => c.id),
  );
  host.toast(`Dropped “${bp.name}”`);
  return inst;
}

// ---- Blueprints Drawer & Save Dialog UI ----

const BP_CSS = `
dialog.fw-dialog.bp-dialog{width:min(720px,calc(100vw - 24px));max-width:none;height:min(740px,85vh,calc(100dvh - 28px));max-height:min(85vh,calc(100dvh - 28px));display:flex;flex-direction:column;overflow:hidden}
dialog.fw-dialog.bp-save-dialog{width:min(460px,calc(100vw - 24px));max-width:none}
.bp-head-right{display:flex;align-items:center;gap:8px}
.bp-kbd{font:500 11px var(--font-mono);color:var(--text-secondary);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px}
.bp-toolbar{padding:12px 16px 10px;border-bottom:1px solid var(--rule);display:flex;flex-direction:column;gap:8px;background:var(--void)}
.bp-toolbar .srch{display:flex;width:100%}
.bp-toolbar .dialog-input{padding:8px 30px 8px 11px;font-size:13px}
.bp-scroll{padding:14px 16px 20px;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:18px;flex:1 1 auto;min-height:0}
.bp-sec{display:flex;flex-direction:column;gap:10px}
.bp-sec-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.bp-sec-title{display:flex;align-items:center;gap:7px;font:700 11.5px/1.2 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted)}
.bp-count{font:600 10.5px/1 var(--font-mono);padding:2px 6px;border-radius:999px;background:var(--chrome-hover);color:var(--text-secondary)}
.bp-sec-acts{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.bp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px}
.bp-card{position:relative;display:flex;flex-direction:column;justify-content:space-between;gap:10px;padding:12px 13px 12px 15px;border-radius:13px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--text-primary);box-shadow:var(--shadow-pill);transition:border-color .14s ease,transform .14s ease}
.bp-card:hover{border-color:var(--border-strong)}
.bp-card::before{content:"";position:absolute;left:0;top:10px;bottom:10px;width:3.5px;border-radius:0 4px 4px 0;background:var(--bp-accent,var(--border-strong))}
.bp-card[data-color="sky"]{--bp-accent:var(--wash-sky-border)}
.bp-card[data-color="butter"]{--bp-accent:var(--wash-butter-border)}
.bp-card[data-color="sage"]{--bp-accent:var(--wash-sage-border)}
.bp-card[data-color="peach"]{--bp-accent:var(--wash-peach-border)}
.bp-card[data-color="lavender"]{--bp-accent:var(--wash-lavender-border)}
.bp-card-top{display:flex;flex-direction:column;gap:5px}
.bp-card-title-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.bp-card-title{font:700 13.5px/1.3 var(--font-sans);color:var(--text-primary)}
.bp-cat{font:600 10px/1.2 var(--font-mono);padding:2px 6px;border-radius:5px;background:var(--bg-subtle);color:var(--text-secondary);white-space:nowrap}
.bp-card-desc{font:400 12.2px/1.42 var(--font-sans);color:var(--text-secondary);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.bp-pills{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:2px}
.bp-pill{font:600 10.5px/1.2 var(--font-mono);padding:2px 6.5px;border-radius:6px;background:var(--bg-subtle);color:var(--text-secondary)}
.bp-pill.cmd{background:var(--accent-soft);color:var(--accent-text)}
.bp-card-acts{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--border-subtle)}
.bp-card-acts-sub{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.bp-empty{padding:14px 16px;border-radius:12px;border:1px dashed var(--border-strong);background:var(--bg-subtle);color:var(--text-secondary);font-size:12.5px;line-height:1.45;display:flex;flex-direction:column;gap:8px}
.bp-save-meta{padding:8px 10px;border-radius:9px;background:var(--bg-subtle);color:var(--text-secondary);font:500 11.5px/1.4 var(--font-mono)}
.bp-save-acts{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:4px}
.bp-save-acts-right{display:flex;align-items:center;gap:8px;margin-left:auto;flex-wrap:wrap}
#bp-register-offer{position:fixed;bottom:calc(96px + var(--sb,0px));left:50%;transform:translateX(-50%);z-index:92;display:flex;align-items:center;gap:8px;padding:7px 10px 7px 14px;border-radius:999px;background:var(--bg-elevated);color:var(--text-primary);border:1px solid var(--border-strong);box-shadow:var(--shadow-float);font:600 12px/1.3 var(--font-sans);max-width:calc(100vw - 24px)}
#bp-register-offer span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:640px){
  dialog.fw-dialog.bp-dialog{width:calc(100vw - 12px);max-width:calc(100vw - 12px);height:calc(100dvh - 16px - var(--st,0px) - var(--sb,0px));max-height:calc(100dvh - 16px - var(--st,0px) - var(--sb,0px))}
  dialog.fw-dialog.bp-save-dialog{width:calc(100vw - 16px);max-width:calc(100vw - 16px)}
  .bp-kbd{display:none}
  .bp-grid{grid-template-columns:1fr}
  .bp-card-acts .btn,.bp-sec-acts .btn{min-height:40px}
}
`;

function ensureBpCss(): void {
  if (!document.getElementById("blueprints-css")) {
    document.head.append(h("style", { id: "blueprints-css", text: BP_CSS }));
  }
}

function blueprintAccentColor(bp: TinkingBlueprintV1): CardColor {
  if (bp.boxes[0] && bp.boxes[0].color !== "paper") return bp.boxes[0].color;
  const coloredCard = bp.cards.find((c) => c.color !== "paper");
  return coloredCard?.color ?? bp.boxes[0]?.color ?? "paper";
}

function blueprintCommandTags(bp: TinkingBlueprintV1): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  const add = (label: string) => {
    if (!seen.has(label)) {
      seen.add(label);
      tags.push(label);
    }
  };
  for (const c of bp.cards) {
    const first = (c.text || "").trimStart().split("\n")[0]?.trim() ?? "";
    if (/^\/(?:data|records|types|table|csv|sheet)(?:\s|\(|\[|$)/i.test(first)) add("/data");
    else if (/^\/compute(?:\s|$)/i.test(first) || /```compute\b/i.test(c.text)) add("/compute");
    else if (/^(?:\?|\/if)(?:\s|$)/i.test(first)) add("?");
    else if (/^\/(?:every|trigger|cron)(?:\s|$)/i.test(first)) add("/every");
    else if (/^\/(?:sh|term)(?:\s|\[|$)/i.test(first)) add("/sh");
    else if (/^\/chat(?:\s|\[|$)/i.test(first)) add("/chat");
    else if (/^\/(?:browser|preview|site|iframe)(?:\s|\[|$)/i.test(first)) add("/browser");
    else if (/^\/ask(?:\s|$)/i.test(first)) add("/ask");
    else if (
      /^\/(?:ai|agent|claude|claude-code|codex|openai-codex|agy|antigravity|gemini|gemini-cli)(?:\s|\[|$)/i.test(first)
    ) {
      add("/ai");
    }
  }
  return tags.slice(0, 5);
}

function matchesBlueprintQuery(bp: TinkingBlueprintV1, q: string): boolean {
  if (!q) return true;
  const hay = [
    bp.name,
    bp.description,
    bp.category ?? "",
    ...bp.boxes.map((b) => b.title),
    ...bp.cards.map((c) => c.text.slice(0, 240)),
  ]
    .join(" ")
    .toLowerCase();
  return q
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => hay.includes(term));
}

function suggestDefaultName(
  doc: Pick<FieldDocument, "boxes" | "cards">,
  sel: { boxId?: string; cardIds?: string[] },
): string {
  if (sel.boxId) {
    const box = doc.boxes.find((b) => b.id === sel.boxId);
    if (box?.title && !/^Box(?:\s+\d+)?$/i.test(box.title.trim())) {
      return box.title.trim().slice(0, 72);
    }
  }
  const ids = new Set(sel.cardIds ?? []);
  const firstCard =
    doc.cards.find((c) => ids.has(c.id)) ??
    (sel.boxId ? doc.cards.find((c) => c.boxId === sel.boxId) : undefined);
  if (firstCard) {
    const firstLine = (firstCard.text || "").trim().split("\n")[0] ?? "";
    const bold = firstLine.match(/\*\*([^*]+)\*\*/)?.[1];
    const cleaned = (bold ?? firstLine)
      .replace(/^#+\s*/, "")
      .replace(/^\/[a-zA-Z0-9_-]+(?:\s*\[[^\]]*\])*\s*/, "")
      .trim();
    if (cleaned) return cleaned.slice(0, 64);
  }
  return sel.boxId ? "Box Blueprint" : "Custom Blueprint";
}

/**
 * Opens the sleek mini dialog for saving a selected Box or Tinks as a reusable Blueprint
 * (Save to Library & Download `.blueprint.json`).
 */
export function openSaveBlueprintDialog(
  host: BlueprintsHost,
  target?: { boxId?: string; cardIds?: string[] },
  onSaved?: () => void,
): void {
  ensureBpCss();
  document.getElementById("bp-save-dialog")?.remove();

  const doc = host.doc();
  const curSel = host.selection();
  const sel = {
    boxId: target?.boxId ?? (target?.cardIds?.length ? undefined : curSel.boxId ?? undefined),
    cardIds: target?.cardIds ?? curSel.cardIds,
  };

  let preview: TinkingBlueprintV1;
  try {
    preview = extractBlueprintFromSelection(doc, {
      boxId: sel.boxId,
      cardIds: sel.cardIds,
      name: "Preview",
    });
  } catch (err) {
    host.toast(ownWords(err));
    return;
  }

  const prevFocus = document.activeElement as HTMLElement | null;
  const dlg = h("dialog", {
    id: "bp-save-dialog",
    class: "fw-dialog bp-save-dialog",
    "aria-labelledby": "bp-save-title",
  });

  const closeBtn = h("button", { type: "button", class: "btn", text: "✕", "aria-label": "Close" });
  closeBtn.addEventListener("click", () => dlg.close());

  const nameInput = h("input", {
    type: "text",
    class: "dialog-input",
    placeholder: "e.g. Weekly Release Scorecard",
    "aria-label": "Blueprint name",
    autocomplete: "off",
  }) as HTMLInputElement;
  nameInput.value = suggestDefaultName(doc, sel);

  const descInput = h("input", {
    type: "text",
    class: "dialog-input",
    placeholder: "Optional 1-line description of what it does",
    "aria-label": "Blueprint description",
    autocomplete: "off",
  }) as HTMLInputElement;

  const summaryParts: string[] = [];
  if (preview.boxes.length > 0) {
    summaryParts.push(`${preview.boxes.length} Box${preview.boxes.length === 1 ? "" : "es"}`);
  }
  summaryParts.push(`${preview.cards.length} Tink${preview.cards.length === 1 ? "" : "s"}`);
  summaryParts.push(`${preview.wires.length} Wire${preview.wires.length === 1 ? "" : "s"}`);

  const metaNote = h("div", {
    class: "bp-save-meta",
    text: `${summaryParts.join(" · ")} · Sanitized (fresh AI sessions, no outputs or local paths)`,
  });

  const errLine = h("p", { class: "dialog-error", role: "alert" });
  errLine.hidden = true;

  const buildCurrent = (): TinkingBlueprintV1 | null => {
    const name = nameInput.value.trim();
    if (!name) {
      errLine.textContent = "Enter a name for this Blueprint.";
      errLine.hidden = false;
      nameInput.focus();
      return null;
    }
    try {
      return extractBlueprintFromSelection(host.doc(), {
        boxId: sel.boxId,
        cardIds: sel.cardIds,
        name,
        description: descInput.value.trim(),
      });
    } catch (err) {
      errLine.textContent = ownWords(err);
      errLine.hidden = false;
      return null;
    }
  };

  nameInput.addEventListener("input", () => {
    if (!errLine.hidden) errLine.hidden = true;
  });

  const cancelBtn = h("button", { type: "button", class: "btn", text: "Cancel" });
  cancelBtn.addEventListener("click", () => dlg.close());

  const downloadBtn = h("button", {
    type: "button",
    class: "btn",
    text: "Download .blueprint.json",
  });
  downloadBtn.addEventListener("click", () => {
    const bp = buildCurrent();
    if (!bp) return;
    const fname = downloadBlueprintJson(bp);
    dlg.close();
    host.toast(`Downloaded ${fname}`);
  });

  const saveBtn = h("button", {
    type: "submit",
    class: "btn primary",
    text: "Save to Library",
  });

  const form = h(
    "form",
    { method: "dialog" },
    h("div", { class: "dialog-head" }, h("span", { id: "bp-save-title", text: "Save as Blueprint" }), closeBtn),
    h(
      "div",
      { class: "dialog-body" },
      metaNote,
      h("label", { class: "dialog-section" }, h("span", { class: "dialog-label", text: "Name" }), nameInput),
      h(
        "label",
        { class: "dialog-section" },
        h("span", { class: "dialog-label", text: "Description (optional)" }),
        descInput,
      ),
      errLine,
      h(
        "div",
        { class: "bp-save-acts" },
        cancelBtn,
        h("div", { class: "bp-save-acts-right" }, downloadBtn, saveBtn),
      ),
    ),
  );

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const bp = buildCurrent();
    if (!bp) return;
    saveUserBlueprint(bp);
    dlg.close();
    onSaved?.();
    host.toast(`Saved “${bp.name}” to Your Blueprints`);
  });

  dlg.append(form);
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  dlg.addEventListener("close", () => {
    dlg.remove();
    prevFocus?.focus?.();
  });
  document.body.append(dlg);
  dlg.showModal();
  nameInput.focus();
  nameInput.select();
}

function buildBlueprintCardEl(
  bp: TinkingBlueprintV1,
  opts: {
    starter: boolean;
    onDrop: (bp: TinkingBlueprintV1) => void;
    onExport: (bp: TinkingBlueprintV1) => void;
    onDelete?: (bp: TinkingBlueprintV1) => void;
  },
): HTMLElement {
  const pills = h("div", { class: "bp-pills" });
  if (bp.boxes.length > 0) {
    pills.append(h("span", { class: "bp-pill", text: `${bp.boxes.length} Box${bp.boxes.length === 1 ? "" : "es"}` }));
  }
  pills.append(
    h("span", { class: "bp-pill", text: `${bp.cards.length} Tink${bp.cards.length === 1 ? "" : "s"}` }),
    h("span", { class: "bp-pill", text: `${bp.wires.length} Wire${bp.wires.length === 1 ? "" : "s"}` }),
  );
  for (const cmd of blueprintCommandTags(bp)) {
    pills.append(h("span", { class: "bp-pill cmd", text: cmd }));
  }

  const dropBtn = h("button", {
    type: "button",
    class: "btn primary",
    text: opts.starter ? "Drop onto Thought" : "Drop here",
  }) as HTMLButtonElement;
  dropBtn.addEventListener("click", () => {
    dropBtn.disabled = true;
    opts.onDrop(bp);
  });

  const exportBtn = h("button", {
    type: "button",
    class: "btn",
    text: "Export",
    title: `Download ${slugifyBlueprintFilename(bp.name)}`,
  });
  let exportTimer: number | null = null;
  exportBtn.addEventListener("click", () => {
    opts.onExport(bp);
    exportBtn.textContent = "Exported ✓";
    if (exportTimer !== null) window.clearTimeout(exportTimer);
    exportTimer = window.setTimeout(() => {
      exportTimer = null;
      exportBtn.textContent = "Export";
    }, 1400);
  });

  const copyBtn = h("button", {
    type: "button",
    class: "btn",
    text: "Copy",
    title: "Copy Blueprint JSON to clipboard",
  });
  let copyTimer: number | null = null;
  copyBtn.addEventListener("click", () => {
    const json = JSON.stringify(bp, null, 2) + "\n";
    const done = () => {
      copyBtn.textContent = "Copied ✓";
      if (copyTimer !== null) window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => {
        copyTimer = null;
        copyBtn.textContent = "Copy";
      }, 1400);
    };
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).then(done, () => {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = json;
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.append(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove();
      done();
    }
  });

  const subActs = h("div", { class: "bp-card-acts-sub" }, copyBtn, exportBtn);
  if (opts.onDelete) {
    const delBtn = h("button", {
      type: "button",
      class: "btn danger",
      text: "Delete",
      "aria-label": `Delete ${bp.name}`,
    });
    delBtn.addEventListener("click", () => opts.onDelete!(bp));
    subActs.append(delBtn);
  }

  return h(
    "article",
    { class: "bp-card", "data-color": blueprintAccentColor(bp), "data-bp-id": bp.id },
    h(
      "div",
      { class: "bp-card-top" },
      h(
        "div",
        { class: "bp-card-title-row" },
        h("span", { class: "bp-card-title", text: bp.name }),
        bp.category ? h("span", { class: "bp-cat", text: bp.category }) : null,
      ),
      bp.description ? h("p", { class: "bp-card-desc", text: bp.description }) : null,
      pills,
    ),
    h("div", { class: "bp-card-acts" }, subActs, dropBtn),
  );
}

/**
 * Opens the 1-Click Blueprints & Starter Recipes Library Drawer / Modal (`Shift B` or `More > Blueprints`).
 */
export function openBlueprintsSheet(host: BlueprintsHost): void {
  const existing = document.getElementById("blueprints-dialog") as HTMLDialogElement | null;
  if (existing?.open) {
    existing.close();
    return;
  }
  existing?.remove();
  ensureBpCss();

  const prevFocus = document.activeElement as HTMLElement | null;
  const dlg = h("dialog", {
    id: "blueprints-dialog",
    class: "fw-dialog bp-dialog",
    "aria-labelledby": "bp-title",
  });

  const doneBtn = h("button", { type: "button", class: "btn", text: "Done" });
  doneBtn.addEventListener("click", () => dlg.close());

  const head = h(
    "div",
    { class: "dialog-head" },
    h("span", { id: "bp-title", text: "Blueprints & Starter Recipes" }),
    h("div", { class: "bp-head-right" }, h("kbd", { class: "bp-kbd", text: "Shift B" }), doneBtn),
  );

  const searchInput = h("input", {
    type: "search",
    class: "dialog-input",
    placeholder: "Filter blueprints, starter recipes, or commands (/data, /ai, /browser, /sh)…",
    "aria-label": "Filter blueprints and starter recipes",
  }) as HTMLInputElement;

  const toolbar = h("div", { class: "bp-toolbar" }, clearable(searchInput));
  const scrollWrap = h("div", { class: "bp-scroll" });

  const sel = host.selection();
  const canSaveSel = Boolean(sel.boxId || sel.cardIds.length >= 2);

  const doDrop = (bp: TinkingBlueprintV1) => {
    dlg.close();
    void stampBlueprint(host, bp).catch((err) => host.toast(ownWords(err)));
  };

  const doExport = (bp: TinkingBlueprintV1) => {
    const fname = downloadBlueprintJson(bp);
    host.toast(`Exported ${fname}`);
  };

  const renderSections = () => {
    const q = searchInput.value.trim().toLowerCase();
    const savedAll = loadSavedBlueprints();
    const savedFiltered = savedAll.filter((b) => matchesBlueprintQuery(b, q));
    const startersFiltered = STARTER_BLUEPRINTS.filter((b) => matchesBlueprintQuery(b, q));

    // 1. Your Blueprints Section
    const userActs = h("div", { class: "bp-sec-acts" });
    if (canSaveSel) {
      const saveSelBtn = h("button", {
        type: "button",
        class: "btn primary",
        text: "+ Save current selection",
      });
      saveSelBtn.addEventListener("click", () => {
        openSaveBlueprintDialog(host, undefined, renderSections);
      });
      userActs.append(saveSelBtn);
    }
    const importBtn = h("button", {
      type: "button",
      class: "btn",
      text: "Import .blueprint.json",
    });
    importBtn.addEventListener("click", () => {
      host.chooseFile((file) => {
        void file.text().then(
          (raw) => {
            try {
              const imported = parseBlueprintJson(raw);
              saveUserBlueprint(imported);
              renderSections();
              host.toast(`Imported “${imported.name}”`);
            } catch (err) {
              host.toast(ownWords(err));
            }
          },
          (err) => host.toast(ownWords(err)),
        );
      }, ".blueprint.json,.json,application/json");
    });
    userActs.append(importBtn);

    const userSec = h(
      "section",
      { class: "bp-sec", "aria-label": "Your Blueprints" },
      h(
        "div",
        { class: "bp-sec-head" },
        h(
          "div",
          { class: "bp-sec-title" },
          h("span", { text: "Your Blueprints" }),
          h("span", { class: "bp-count", text: String(savedFiltered.length) }),
        ),
        userActs,
      ),
    );

    if (savedFiltered.length === 0) {
      userSec.append(
        h(
          "div",
          { class: "bp-empty" },
          h("span", {
            text: q
              ? `No saved Blueprints match “${searchInput.value.trim()}”.`
              : "No custom Blueprints saved yet. Select any Box or multi-Tink workflow to save it here, or import a .blueprint.json file.",
          }),
        ),
      );
    } else {
      const userGrid = h("div", { class: "bp-grid" });
      for (const bp of savedFiltered) {
        userGrid.append(
          buildBlueprintCardEl(bp, {
            starter: false,
            onDrop: doDrop,
            onExport: doExport,
            onDelete: (targetBp) => {
              deleteUserBlueprint(targetBp.id);
              renderSections();
              host.toast(`Deleted “${targetBp.name}”`);
            },
          }),
        );
      }
      userSec.append(userGrid);
    }

    // 2. Starter Recipes Section
    const starterSec = h(
      "section",
      { class: "bp-sec", "aria-label": "Starter Recipes" },
      h(
        "div",
        { class: "bp-sec-head" },
        h(
          "div",
          { class: "bp-sec-title" },
          h("span", { text: "Starter Recipes" }),
          h("span", { class: "bp-count", text: String(startersFiltered.length) }),
        ),
      ),
    );

    if (startersFiltered.length === 0) {
      starterSec.append(
        h("div", { class: "bp-empty" }, h("span", { text: `No Starter Recipes match “${searchInput.value.trim()}”.` })),
      );
    } else {
      const starterGrid = h("div", { class: "bp-grid" });
      for (const bp of startersFiltered) {
        starterGrid.append(
          buildBlueprintCardEl(bp, {
            starter: true,
            onDrop: doDrop,
            onExport: doExport,
          }),
        );
      }
      starterSec.append(starterGrid);
    }

    scrollWrap.replaceChildren(userSec, starterSec);
  };

  searchInput.addEventListener("input", renderSections);
  renderSections();

  dlg.append(head, toolbar, scrollWrap);
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  dlg.addEventListener("close", () => {
    dlg.remove();
    prevFocus?.focus?.();
  });
  document.body.append(dlg);
  dlg.showModal();
  searchInput.focus();
}

function showRegisterDroppedOffer(host: BlueprintsHost, bp: TinkingBlueprintV1): void {
  const already = loadSavedBlueprints().some((x) => x.id === bp.id && x.name === bp.name);
  if (already) return;
  ensureBpCss();
  document.getElementById("bp-register-offer")?.remove();

  let timer: number | null = null;
  const dismiss = () => {
    if (timer !== null) window.clearTimeout(timer);
    bar.remove();
  };

  const saveBtn = h("button", { type: "button", class: "btn primary", text: "Save to Your Blueprints" });
  saveBtn.addEventListener("click", () => {
    saveUserBlueprint(bp);
    dismiss();
    host.toast(`Saved “${bp.name}” to Your Blueprints`);
  });

  const closeBtn = h("button", { type: "button", class: "btn", text: "✕", "aria-label": "Dismiss" });
  closeBtn.addEventListener("click", dismiss);

  const bar = h(
    "div",
    { id: "bp-register-offer", role: "status" },
    h("span", { text: `Add “${bp.name}” to Your Blueprints?` }),
    saveBtn,
    closeBtn,
  );
  document.body.append(bar);
  timer = window.setTimeout(dismiss, 9500);
}

/**
 * Validates and stamps a dropped `.blueprint.json` file onto the current Field at `origin`
 * (`screenToWorld(e.clientX, e.clientY)`), and offers 1-click registration into Your Blueprints.
 */
export async function handleDroppedBlueprintText(
  host: BlueprintsHost,
  rawText: string,
  origin: { x: number; y: number },
): Promise<boolean> {
  let bp: TinkingBlueprintV1;
  try {
    bp = parseBlueprintJson(rawText);
  } catch (err) {
    host.toast(ownWords(err));
    return false;
  }
  try {
    await stampBlueprint(host, bp, origin);
    showRegisterDroppedOffer(host, bp);
    return true;
  } catch (err) {
    host.toast(ownWords(err));
    return false;
  }
}
