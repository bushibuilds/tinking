// Present Mode ("Transcend" Dual View: Slide Deck & Editorial Brief).
// Pure ordering & Markdown export functions at top (Node-testable, zero DOM at module load),
// followed by the full-window interactive Deck + Brief experience lazy-loaded via rare.ts.
import { CARD_COLORS } from "../constants.js";
import { matchCommand } from "../engine/commands.js";
import { faceOf, readableName } from "../engine/face.js";
import { fieldTitle } from "../engine/headline.js";
import { parseCard } from "../engine/parser.js";
import type { Box, Card, CardColor, CardKind, FieldDocument, ParsedCard, Wire, WireKind } from "../types.js";
import { h } from "./kit.js";

export type PresentScope = "field" | "box" | "chain";
export type PresentViewMode = "deck" | "brief";

export interface PresentWireLink {
  wireId: string;
  cardId: string;
  cardTitle: string;
  kind: WireKind;
  label: string;
  viaBoxId?: string;
}

export interface PresentationItem {
  card: Card;
  parsed: ParsedCard;
  kind: CardKind;
  kindPill: string;
  title: string;
  boxId: string | null;
  boxTitle: string | null;
  boxColor: CardColor | null;
  incoming: PresentWireLink[];
  outgoing: PresentWireLink[];
  /** Direct wire from the immediately preceding item in the presentation sequence to this item, if any. */
  prevWire: PresentWireLink | null;
  /** True in `"chain"` scope for the card where the walk was launched (`startCardId`). */
  isStartCard?: boolean;
}

export interface PresentationDocInput {
  name?: string;
  title?: string;
  cards: Card[];
  boxes: Box[];
  wires: Wire[];
}

export interface PresentationBuildOptions {
  scope: PresentScope;
  boxId?: string | null;
  startCardId?: string | null;
  parsed?: Record<string, ParsedCard>;
}

export interface PresentModeOptions {
  getDoc: () => FieldDocument;
  getParsed?: () => Record<string, ParsedCard>;
  scope?: PresentScope;
  boxId?: string | null;
  startCardId?: string | null;
  initialCardId?: string | null;
  initialView?: PresentViewMode;
  /** Canvas-fidelity DOM renderer for a card's body (passed from app.ts via renderDetachedCard). */
  renderBody?: (card: Card) => HTMLElement | string | null;
  /** Optional HTML string renderer callback for a card's body. */
  renderBodyHtml?: (card: Card) => string;
  copy?: (text: string) => Promise<void>;
  toast?: (msg: string) => void;
  onShowOnCanvas?: (cardId: string) => void;
  onOpenLink?: (url: string) => void;
  onOpenLightbox?: (src: string, caption: string) => void;
  onClose?: () => void;
}

const ROW_TOLERANCE = 60;
const COLOR_SET = new Set<string>(CARD_COLORS);

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

interface PosNode {
  id: string;
  x: number;
  y: number;
}

function byYX(a: PosNode, b: PosNode): number {
  return num(a.y) - num(b.y) || num(a.x) - num(b.x) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Reading order across 2D rows: items within 60px vertical tolerance read left-to-right, then top-to-bottom. */
function readingPosition<T extends PosNode>(nodes: T[]): T[] {
  const sorted = [...nodes].sort(byYX);
  const out: T[] = [];
  let row: T[] = [];
  let rowY = 0;
  const flush = () => {
    row.sort((a, b) => num(a.x) - num(b.x) || num(a.y) - num(b.y) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    out.push(...row);
    row = [];
  };
  for (const item of sorted) {
    if (row.length > 0 && num(item.y) - rowY > ROW_TOLERANCE) flush();
    if (row.length === 0) rowY = num(item.y);
    row.push(item);
  }
  flush();
  return out;
}

export function presentKindPill(parsed: ParsedCard | undefined, text: string): string {
  if (!parsed) return "";
  const first = (text || "").trimStart().split("\n", 1)[0] || "";
  switch (parsed.kind) {
    case "data":
      return `/${matchCommand(first)?.word || "data"}${parsed.dataDepth === "shallow" ? " (shallow)" : ""}`;
    case "compute":
      return "/compute";
    case "condition":
      return "? if";
    case "trigger":
      return parsed.triggerSpec?.paused ? "⏸ paused" : "⏱ every";
    case "shell":
      return "/sh";
    case "chat":
      return "/chat";
    case "agent":
      return `/${matchCommand(first)?.word || parsed.role || "ai"}`;
    case "ask":
      return "/ask";
    case "result":
      return "∴ result";
    default:
      return /^\s*\/(?:browser|preview|site|iframe)(?:\s|\[|$)/i.test(first) ? "/browser" : "";
  }
}

export function cardPresentTitle(card: Card, parsed?: ParsedCard): string {
  const f = faceOf(card);
  if (f.kind !== "empty" && f.words && f.words !== "Empty Tink") return f.words;
  const pTitle = parsed?.title?.trim();
  if (pTitle) return pTitle.length > 64 ? `${pTitle.slice(0, 63).trimEnd()}…` : pTitle;
  return card.id ? `Tink ${card.id.slice(-6)}` : "Untitled Tink";
}

interface DirectedEdge {
  fromId: string;
  toId: string;
  kind: WireKind;
}

/**
 * Orders `nodes` topologically along `edges` first, breaking ties by 2D reading order (`y, x`)
 * and gracefully breaking cycles so every node appears once in deterministic causal order.
 *
 * When `bfsWaves` is true (used for `"chain"` walks), ready nodes advance wave-by-wave (BFS topological order)
 * with optional `pinFirstId` guaranteed to lead when breaking a cycle at the root.
 * When `bfsWaves` is false (used for `"box"` and `"field"`), ready direct successors of the just-emitted node
 * stay contiguous before jumping to an unrelated parallel chain.
 */
function topoReadingOrder<T extends PosNode>(
  nodes: T[],
  edges: DirectedEdge[],
  opts: { bfsWaves?: boolean; pinFirstId?: string | null } = {},
): T[] {
  if (nodes.length <= 1) return [...nodes];
  const reading = readingPosition(nodes);
  const rank = new Map<string, number>();
  const byId = new Map<string, T>();
  reading.forEach((n, idx) => {
    rank.set(n.id, idx);
    byId.set(n.id, n);
  });

  const pinFirst = opts.pinFirstId && byId.has(opts.pinFirstId) ? opts.pinFirstId : null;
  const outAdj = new Map<string, Set<string>>();
  const loopEdges = new Set<string>();
  const seenPair = new Set<string>();

  for (const n of reading) outAdj.set(n.id, new Set());

  for (const e of edges) {
    if (e.fromId === e.toId || !byId.has(e.fromId) || !byId.has(e.toId)) continue;
    // Ignore back-edges pointing directly into pinned start node so a cycle starting at startCardId begins there.
    if (pinFirst && e.toId === pinFirst) continue;
    const key = `${e.fromId}\u0000${e.toId}`;
    if (seenPair.has(key)) continue;
    seenPair.add(key);
    if (e.kind === "loop") {
      loopEdges.add(key);
      continue;
    }
    outAdj.get(e.fromId)!.add(e.toId);
  }

  const inDeg = new Map<string, number>();
  for (const n of reading) inDeg.set(n.id, 0);
  for (const targets of outAdj.values()) {
    for (const t of targets) inDeg.set(t, (inDeg.get(t) ?? 0) + 1);
  }

  const cmpRank = (a: string, b: string): number => {
    if (pinFirst) {
      if (a === pinFirst && b !== pinFirst) return -1;
      if (b === pinFirst && a !== pinFirst) return 1;
    }
    return (rank.get(a) ?? 0) - (rank.get(b) ?? 0);
  };

  const remaining = new Set<string>(reading.map((n) => n.id));
  const result: T[] = [];

  if (opts.bfsWaves) {
    // Wave-by-wave BFS Kahn topological walk: within each wave, nodes are ordered by reading position (y, x).
    let wave = [...remaining].filter((id) => (inDeg.get(id) ?? 0) === 0).sort(cmpRank);
    while (remaining.size > 0) {
      if (wave.length === 0) {
        // Cycle detected among remaining nodes: break cycle deterministically at pinFirst or top-left reading rank.
        const pick = [...remaining].sort(cmpRank)[0]!;
        wave = [pick];
      }
      const nextWave: string[] = [];
      for (const id of wave) {
        if (!remaining.has(id)) continue;
        remaining.delete(id);
        result.push(byId.get(id)!);
        const targets = [...(outAdj.get(id) ?? [])].sort(cmpRank);
        for (const t of targets) {
          if (!remaining.has(t)) continue;
          const nextDeg = (inDeg.get(t) ?? 1) - 1;
          inDeg.set(t, nextDeg);
          if (nextDeg <= 0 && !nextWave.includes(t)) nextWave.push(t);
        }
      }
      nextWave.sort(cmpRank);
      wave = nextWave;
    }
    return result;
  }

  // Topological order with chain affinity & reading-order tie-break (ideal for Boxes & unboxed canvas groups).
  let lastId: string | null = null;
  while (remaining.size > 0) {
    const ready = [...remaining].filter((id) => (inDeg.get(id) ?? 0) === 0);
    let chosen: string;
    if (ready.length > 0) {
      ready.sort(cmpRank);
      const directNext = lastId ? ready.find((id) => outAdj.get(lastId!)?.has(id)) : undefined;
      chosen = directNext ?? ready[0]!;
    } else {
      // Break cycle: prefer continuing from lastId if part of the cycle, else earliest in reading order.
      const cycleNext =
        lastId && outAdj.get(lastId)
          ? [...outAdj.get(lastId)!].filter((id) => remaining.has(id)).sort(cmpRank)[0]
          : undefined;
      chosen = cycleNext ?? [...remaining].sort(cmpRank)[0]!;
    }
    remaining.delete(chosen);
    result.push(byId.get(chosen)!);
    lastId = chosen;
    for (const t of outAdj.get(chosen) ?? []) {
      if (remaining.has(t)) {
        inDeg.set(t, Math.max(0, (inDeg.get(t) ?? 1) - 1));
      }
    }
  }
  void loopEdges;
  return result;
}

interface NormalizedWireEdge {
  wire: Wire;
  fromCardId: string;
  toCardId: string;
  viaBoxId?: string;
}

/**
 * Expands wires into card-to-card connections (including Box -> Card wires, which connect members
 * of that Box to the target card so Box-wired pipelines walk and link cleanly).
 */
function collectCardWireEdges(cards: Card[], boxes: Box[], wires: Wire[]): NormalizedWireEdge[] {
  const cardById = new Map<string, Card>();
  const membersByBox = new Map<string, Card[]>();
  for (const c of cards) {
    cardById.set(c.id, c);
    if (c.boxId) {
      const list = membersByBox.get(c.boxId) ?? [];
      list.push(c);
      membersByBox.set(c.boxId, list);
    }
  }
  const boxIds = new Set(boxes.map((b) => b.id));
  for (const [bid, list] of membersByBox.entries()) {
    membersByBox.set(bid, readingPosition(list));
  }

  const out: NormalizedWireEdge[] = [];
  for (const w of wires) {
    if (!w || !cardById.has(w.toId)) continue;
    if (cardById.has(w.fromId)) {
      if (w.fromId !== w.toId) {
        out.push({ wire: w, fromCardId: w.fromId, toCardId: w.toId });
      }
    } else if (boxIds.has(w.fromId)) {
      const members = membersByBox.get(w.fromId) ?? [];
      for (const m of members) {
        if (m.id !== w.toId) {
          out.push({ wire: w, fromCardId: m.id, toCardId: w.toId, viaBoxId: w.fromId });
        }
      }
    }
  }
  return out;
}

/**
 * Builds the ordered presentation sequence for `"box"`, `"chain"`, or `"field"` scope,
 * enriched with Box metadata and incoming/outgoing/consecutive wire links.
 */
export function buildPresentationItems(
  doc: PresentationDocInput,
  opts: PresentationBuildOptions,
): PresentationItem[] {
  const seenCardIds = new Set<string>();
  const cards = (doc.cards ?? []).filter((c) => c && typeof c.id === "string" && !seenCardIds.has(c.id) && !!seenCardIds.add(c.id));
  if (cards.length === 0) return [];

  const boxes = doc.boxes ?? [];
  const wires = doc.wires ?? [];
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const boxById = new Map(boxes.map((b) => [b.id, b]));

  const parsedMap = new Map<string, ParsedCard>();
  const getParsed = (c: Card): ParsedCard => {
    let p = opts.parsed?.[c.id] ?? parsedMap.get(c.id);
    if (!p) {
      p = parseCard(c.text || "");
      parsedMap.set(c.id, p);
    }
    return p;
  };

  const titleById = new Map<string, string>();
  for (const c of cards) titleById.set(c.id, cardPresentTitle(c, getParsed(c)));

  const cardWireEdges = collectCardWireEdges(cards, boxes, wires);

  // Also include implicit AI/step answer lineage (`meta.sourceStepId`) as ordering hints when no explicit wire contradicts.
  const orderingEdges = (subsetIds: Set<string>, includeImplicitSource = true): DirectedEdge[] => {
    const edges: DirectedEdge[] = [];
    for (const e of cardWireEdges) {
      if (subsetIds.has(e.fromCardId) && subsetIds.has(e.toCardId)) {
        edges.push({ fromId: e.fromCardId, toId: e.toCardId, kind: e.wire.kind });
      }
    }
    if (includeImplicitSource) {
      for (const id of subsetIds) {
        const c = cardById.get(id);
        const src = c?.meta?.sourceStepId;
        if (src && src !== id && subsetIds.has(src)) {
          edges.push({ fromId: src, toId: id, kind: "flow" });
        }
      }
    }
    return edges;
  };

  let orderedCards: Card[] = [];
  const chainStartId = opts.scope === "chain" ? (opts.startCardId ?? null) : null;

  if (opts.scope === "box") {
    const targetBoxId = opts.boxId ?? null;
    const memberCards = targetBoxId ? cards.filter((c) => c.boxId === targetBoxId) : [];
    const memberIds = new Set(memberCards.map((c) => c.id));
    orderedCards = topoReadingOrder(memberCards, orderingEdges(memberIds));
  } else if (opts.scope === "chain") {
    const start = chainStartId && cardById.has(chainStartId) ? cardById.get(chainStartId)! : cards[0]!;
    const outMap = new Map<string, string[]>();
    const inMap = new Map<string, string[]>();
    for (const c of cards) {
      outMap.set(c.id, []);
      inMap.set(c.id, []);
    }
    for (const e of cardWireEdges) {
      const outs = outMap.get(e.fromCardId)!;
      if (!outs.includes(e.toCardId)) outs.push(e.toCardId);
      const ins = inMap.get(e.toCardId)!;
      if (!ins.includes(e.fromCardId)) ins.push(e.fromCardId);
    }

    // 1. Walk forward (BFS) from startCardId to collect all downstream reachable cards (handling cycles safely).
    const downstreamIds = new Set<string>([start.id]);
    const fwdQueue: string[] = [start.id];
    while (fwdQueue.length > 0) {
      const cur = fwdQueue.shift()!;
      const neighbors = [...(outMap.get(cur) ?? [])].sort((a, b) => byYX(cardById.get(a)!, cardById.get(b)!));
      for (const nxt of neighbors) {
        if (!downstreamIds.has(nxt)) {
          downstreamIds.add(nxt);
          fwdQueue.push(nxt);
        }
      }
    }

    // 2. Walk backward from startCardId to collect strictly upstream predecessors (ancestors not in downstreamIds).
    const upstreamIds = new Set<string>();
    const bwdQueue: string[] = [start.id];
    const seenBwd = new Set<string>([start.id]);
    while (bwdQueue.length > 0) {
      const cur = bwdQueue.shift()!;
      const preds = [...(inMap.get(cur) ?? [])].sort((a, b) => byYX(cardById.get(a)!, cardById.get(b)!));
      for (const p of preds) {
        if (!seenBwd.has(p)) {
          seenBwd.add(p);
          if (!downstreamIds.has(p)) upstreamIds.add(p);
          bwdQueue.push(p);
        }
      }
    }

    const upstreamCards = [...upstreamIds].map((id) => cardById.get(id)!);
    const downstreamCards = [...downstreamIds].map((id) => cardById.get(id)!);

    const orderedUpstream = topoReadingOrder(upstreamCards, orderingEdges(upstreamIds, false), { bfsWaves: true });
    const orderedDownstream = topoReadingOrder(downstreamCards, orderingEdges(downstreamIds, false), {
      bfsWaves: true,
      pinFirstId: start.id,
    });
    orderedCards = [...orderedUpstream, ...orderedDownstream];
  } else {
    // Scope = "field": group cards cleanly by Box (Boxes in topological + readingOrder y, x order;
    // members inside each Box in topological + y, x order), followed by unboxed cards in flow/reading order.
    const cardsByBox = new Map<string, Card[]>();
    const unboxed: Card[] = [];
    for (const c of cards) {
      if (c.boxId && boxById.has(c.boxId)) {
        const list = cardsByBox.get(c.boxId) ?? [];
        list.push(c);
        cardsByBox.set(c.boxId, list);
      } else {
        unboxed.push(c);
      }
    }

    const nonEmptyBoxes = boxes.filter((b) => (cardsByBox.get(b.id)?.length ?? 0) > 0);
    const nonEmptyBoxIds = new Set(nonEmptyBoxes.map((b) => b.id));
    const boxEdges: DirectedEdge[] = [];
    for (const e of cardWireEdges) {
      const bFrom = e.viaBoxId ?? cardById.get(e.fromCardId)?.boxId ?? null;
      const bTo = cardById.get(e.toCardId)?.boxId ?? null;
      if (bFrom && bTo && bFrom !== bTo && nonEmptyBoxIds.has(bFrom) && nonEmptyBoxIds.has(bTo)) {
        boxEdges.push({ fromId: bFrom, toId: bTo, kind: e.wire.kind });
      }
    }
    const orderedBoxes = topoReadingOrder(nonEmptyBoxes, boxEdges);

    for (const b of orderedBoxes) {
      const members = cardsByBox.get(b.id) ?? [];
      const memberIds = new Set(members.map((c) => c.id));
      orderedCards.push(...topoReadingOrder(members, orderingEdges(memberIds)));
    }
    if (unboxed.length > 0) {
      const unboxedIds = new Set(unboxed.map((c) => c.id));
      orderedCards.push(...topoReadingOrder(unboxed, orderingEdges(unboxedIds)));
    }
  }

  // Build incoming & outgoing wire link metadata for each slide.
  // For Box -> Card wires, attach the outgoing chip to the last presented card of that Box (and incoming chip pointing back to it)
  // so every Box-level wire connects cleanly without spamming every single card inside the Box.
  const lastCardInBox = new Map<string, Card>();
  for (const c of orderedCards) {
    if (c.boxId) lastCardInBox.set(c.boxId, c);
  }
  for (const c of readingPosition(cards)) {
    if (c.boxId && !lastCardInBox.has(c.boxId)) lastCardInBox.set(c.boxId, c);
  }

  const incomingByCard = new Map<string, PresentWireLink[]>();
  const outgoingByCard = new Map<string, PresentWireLink[]>();
  for (const c of orderedCards) {
    incomingByCard.set(c.id, []);
    outgoingByCard.set(c.id, []);
  }

  for (const w of wires) {
    if (!w || !cardById.has(w.toId)) continue;
    let srcCard: Card | undefined;
    let viaBox: Box | undefined;
    if (cardById.has(w.fromId)) {
      srcCard = cardById.get(w.fromId);
    } else if (boxById.has(w.fromId)) {
      viaBox = boxById.get(w.fromId);
      srcCard = lastCardInBox.get(w.fromId);
    }
    if (!srcCard || srcCard.id === w.toId) continue;

    const dstTitle = titleById.get(w.toId) || cardPresentTitle(cardById.get(w.toId)!);
    const srcTitle = viaBox ? `${viaBox.title || "Box"}` : titleById.get(srcCard.id) || cardPresentTitle(srcCard);

    if (outgoingByCard.has(srcCard.id)) {
      const list = outgoingByCard.get(srcCard.id)!;
      if (!list.some((x) => x.cardId === w.toId && x.label === (w.label || "") && x.kind === w.kind)) {
        list.push({
          wireId: w.id,
          cardId: w.toId,
          cardTitle: dstTitle,
          kind: w.kind,
          label: w.label || "",
          ...(viaBox ? { viaBoxId: viaBox.id } : {}),
        });
      }
    }
    if (incomingByCard.has(w.toId)) {
      const list = incomingByCard.get(w.toId)!;
      if (!list.some((x) => x.cardId === srcCard!.id && x.label === (w.label || "") && x.kind === w.kind)) {
        list.push({
          wireId: w.id,
          cardId: srcCard.id,
          cardTitle: srcTitle,
          kind: w.kind,
          label: w.label || "",
          ...(viaBox ? { viaBoxId: viaBox.id } : {}),
        });
      }
    }
  }

  // Sort outgoing chips by target reading order so branch choices match visual top-to-bottom/left-to-right layout.
  const orderIdx = new Map(orderedCards.map((c, i) => [c.id, i]));
  const sortLinks = (links: PresentWireLink[]) =>
    links.sort((a, b) => (orderIdx.get(a.cardId) ?? 999999) - (orderIdx.get(b.cardId) ?? 999999));

  return orderedCards.map((card, idx) => {
    const parsed = getParsed(card);
    const box = card.boxId ? boxById.get(card.boxId) : undefined;
    const incoming = sortLinks(incomingByCard.get(card.id) ?? []);
    const outgoing = sortLinks(outgoingByCard.get(card.id) ?? []);
    const prev = idx > 0 ? orderedCards[idx - 1]! : null;
    let prevWire: PresentWireLink | null = null;
    if (prev) {
      prevWire =
        incoming.find((l) => l.cardId === prev.id || (prev.boxId && l.viaBoxId === prev.boxId)) ??
        (() => {
          const hit = cardWireEdges.find((e) => e.fromCardId === prev.id && e.toCardId === card.id);
          return hit
            ? {
                wireId: hit.wire.id,
                cardId: prev.id,
                cardTitle: titleById.get(prev.id) || cardPresentTitle(prev),
                kind: hit.wire.kind,
                label: hit.wire.label || "",
                ...(hit.viaBoxId ? { viaBoxId: hit.viaBoxId } : {}),
              }
            : null;
        })();
    }
    return {
      card,
      parsed,
      kind: parsed.kind,
      kindPill: presentKindPill(parsed, card.text),
      title: titleById.get(card.id) || cardPresentTitle(card, parsed),
      boxId: box ? box.id : null,
      boxTitle: box ? box.title || "Box" : null,
      boxColor: box ? box.color || "paper" : null,
      incoming,
      outgoing,
      prevWire,
      ...(chainStartId && card.id === chainStartId ? { isStartCard: true } : {}),
    };
  });
}

// ---- Publication-Grade Markdown Brief Exporter ----

const FILE_TOKEN_LINE_RE = /^\s*\[\[(?:file|asset):(?:assets\/)?([^\]]+)\]\]\s*$/i;

function formatStructuredValueMarkdown(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "number") {
    return Number.isInteger(val) ? val.toLocaleString("en-US") : String(Number(val.toFixed(4)));
  }
  if (typeof val === "boolean") return val ? "yes" : "no";
  if (typeof val === "string") return val.trim();
  if (
    Array.isArray(val) &&
    val.length > 0 &&
    typeof val[0] === "object" &&
    val[0] !== null &&
    !Array.isArray(val[0])
  ) {
    const rows = val as Array<Record<string, unknown>>;
    const cols = Object.keys(rows[0]!).slice(0, 16);
    if (cols.length === 0) return "";
    const esc = (v: unknown) =>
      (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v))
        .replace(/\|/g, "\\|")
        .replace(/\r?\n/g, " ");
    const head = `| ${cols.map(esc).join(" | ")} |`;
    const sep = `| ${cols.map(() => "---").join(" | ")} |`;
    const body = rows.slice(0, 60).map((r) => `| ${cols.map((c) => esc(r?.[c])).join(" | ")} |`);
    if (rows.length > 60) body.push(`| _… ${rows.length - 60} more rows_ |${cols.slice(1).map(() => " |").join("")}`);
    return [head, sep, ...body].join("\n");
  }
  try {
    return `\`\`\`json\n${JSON.stringify(val, null, 2)}\n\`\`\``;
  } catch {
    return String(val);
  }
}

function cleanCardTextForMarkdown(card: Card, item: PresentationItem): string {
  const lines = (card.text || "").replace(/\r\n/g, "\n").split("\n");
  const cleanedLines: string[] = [];
  for (const l of lines) {
    const m = FILE_TOKEN_LINE_RE.exec(l);
    if (m) {
      const name = readableName(m[1]);
      if (name) cleanedLines.push(`_[Attachment: ${name}]_`);
      continue;
    }
    cleanedLines.push(l);
  }
  const raw = cleanedLines.join("\n").trim();

  if (item.kind === "chat") {
    const msgs = card.meta?.chatMessages ?? [];
    const header = `### ${item.title || "Chat"}`;
    if (msgs.length === 0) return `${header}\n\n_(No messages yet)_`;
    const turns = msgs.map((m) => `**${m.role === "assistant" ? "AI" : m.author ? `@${m.author}` : "User"}:** ${m.text.trim()}`);
    return `${header}\n\n${turns.join("\n\n")}`;
  }

  if (item.kind === "shell") {
    const cmd = card.meta?.shell?.command || item.parsed.body || raw.replace(/^\/sh\s*/i, "");
    const parts = [`\`\`\`sh\n$ ${cmd.trim()}\n\`\`\``];
    const stdout = card.meta?.shell?.stdout?.trim() || (typeof card.lastOutput === "string" ? card.lastOutput.trim() : "");
    if (stdout) parts.push(`\`\`\`text\n${stdout}\n\`\`\``);
    return parts.join("\n\n");
  }

  if (item.kind === "agent") {
    const prompt = raw.replace(/^\s*\/[a-zA-Z][a-zA-Z0-9_-]*(?:\s*\[[^\]]*\])*\s*/, "").trim();
    const parts: string[] = [];
    if (prompt) parts.push(`**Prompt (${item.kindPill || "/ai"}):** ${prompt}`);
    const ans = typeof card.lastOutput === "string" && !card.meta?.answerOnField ? card.lastOutput.trim() : "";
    if (ans) parts.push(ans);
    else if (card.lastOutput && typeof card.lastOutput === "object" && !card.meta?.answerOnField) {
      const tbl = formatStructuredValueMarkdown(card.lastOutput);
      if (tbl) parts.push(tbl);
    }
    return parts.join("\n\n") || raw;
  }

  if (item.kind === "compute" || item.kind === "data" || item.kind === "result") {
    const expr = raw.replace(/^\s*\/[a-zA-Z][a-zA-Z0-9_-]*\s*/, "").trim();
    const parts: string[] = [];
    if (item.kind === "compute") {
      if (expr) parts.push(`\`${expr.replace(/\n+/g, "; ")}\``);
    } else if (expr) {
      parts.push(expr);
    }
    if (card.lastOutput !== null && card.lastOutput !== undefined) {
      const out = formatStructuredValueMarkdown(card.lastOutput);
      if (out) {
        parts.push(typeof card.lastOutput === "number" || typeof card.lastOutput === "boolean" ? `**Result:** ${out}` : out);
      }
    }
    return parts.join("\n\n") || raw;
  }

  if (item.kind === "condition") {
    const cond = raw.replace(/^\s*(?:\?|\/if)\s*/i, "").trim();
    const dec = card.meta?.decision;
    const verdict =
      dec !== undefined
        ? `**${dec.result ? "Yes" : "No"}**${dec.detail ? ` (${dec.detail})` : ""}`
        : typeof card.lastOutput === "boolean"
          ? `**${card.lastOutput ? "Yes" : "No"}**`
          : "";
    return [cond ? `**Condition:** \`${cond}\`` : raw, verdict].filter(Boolean).join(" — ");
  }

  return raw || `_${item.title}_`;
}

export function formatPresentationMarkdown(
  doc: PresentationDocInput,
  items?: PresentationItem[],
  opts?: PresentationBuildOptions,
): string {
  const list = items ?? buildPresentationItems(doc, opts ?? { scope: "field" });
  const scope = opts?.scope ?? "field";
  const thoughtName = fieldTitle({
    name: doc.name || "thought",
    title: doc.title,
    cards: doc.cards ?? [],
    wires: doc.wires ?? [],
  });

  let mainTitle = thoughtName || "Thought";
  if (scope === "box" && opts?.boxId) {
    const box = (doc.boxes ?? []).find((b) => b.id === opts.boxId);
    if (box?.title) mainTitle = box.title;
  } else if (scope === "chain" && list.length > 0) {
    const startItem = list.find((i) => i.isStartCard) ?? list[0]!;
    mainTitle = `${startItem.title} — Flow Brief`;
  }

  const out: string[] = [`# ${mainTitle}`];
  if (scope === "box" && thoughtName && thoughtName !== mainTitle) {
    out.push(`_${thoughtName} · ${list.length} ${list.length === 1 ? "Tink" : "Tinks"}_`);
  }

  if (list.length === 0) {
    out.push("_No Tinks in this scope._");
    return `${out.join("\n\n")}\n`;
  }

  const hasAnyBoxSection = scope !== "box" && list.some((i) => Boolean(i.boxId));
  let currentSectionKey: string | null = null;
  let seenBoxedBeforeUnboxed = false;

  list.forEach((item, idx) => {
    if (hasAnyBoxSection) {
      const secKey = item.boxId ? `box:${item.boxId}` : "unboxed";
      if (secKey !== currentSectionKey) {
        currentSectionKey = secKey;
        if (item.boxId) {
          seenBoxedBeforeUnboxed = true;
          out.push(`## ${item.boxTitle || "Box"}`);
        } else if (seenBoxedBeforeUnboxed) {
          out.push("## Unboxed");
        }
      }
    }

    if (idx > 0 && item.prevWire) {
      const wLabel =
        item.prevWire.label ||
        (item.prevWire.kind !== "flow" && item.prevWire.kind !== "context" ? item.prevWire.kind : "");
      if (wLabel) {
        out.push(`> ↓ _${wLabel}_`);
      }
    }

    out.push(cleanCardTextForMarkdown(item.card, item));
  });

  return `${out.join("\n\n")}\n`;
}

// ---- Interactive Dual-View Overlay (Deck & Brief) ----

const PRESENT_CSS = `
#tk-present-overlay {
  position: fixed;
  inset: 0;
  z-index: 9500;
  display: flex;
  flex-direction: column;
  background: var(--bg-canvas, var(--ground, #f6f5f0));
  color: var(--text-primary);
  font-family: var(--font-sans);
  overflow: hidden;
  animation: tk-pres-fade 150ms cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes tk-pres-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  #tk-present-overlay, .tk-pres-slide-card { animation: none !important; transition: none !important; }
}
.tk-pres-progress {
  position: relative;
  width: 100%;
  height: 3px;
  background: var(--border-subtle);
  flex-shrink: 0;
}
.tk-pres-progress.is-hidden {
  visibility: hidden;
}
.tk-pres-progress-bar {
  height: 100%;
  background: var(--accent);
  width: 0%;
  transition: width 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.tk-pres-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: calc(10px + var(--st, 0px)) calc(18px + var(--sr, 0px)) 10px calc(18px + var(--sl, 0px));
  background: color-mix(in srgb, var(--bg-elevated) 88%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.tk-pres-top-left, .tk-pres-top-center, .tk-pres-top-right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.tk-pres-top-left { flex: 1 1 200px; }
.tk-pres-top-center { flex: 0 0 auto; justify-content: center; }
.tk-pres-top-right { flex: 1 1 200px; justify-content: flex-end; }
.tk-pres-doc-title {
  font-weight: 700;
  font-size: 13.5px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 240px;
}
.tk-pres-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 999px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  gap: 2px;
}
.tk-pres-seg-btn {
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  font: 600 12px/1 var(--font-mono);
  padding: 6px 13px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, box-shadow 120ms ease;
  white-space: nowrap;
}
.tk-pres-seg-btn:hover {
  color: var(--text-primary);
}
.tk-pres-seg-btn[aria-pressed="true"] {
  background: var(--bg-surface);
  color: var(--text-primary);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}
.tk-pres-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 30px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--text-primary);
  font: 500 12px/1 var(--font-mono);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
  white-space: nowrap;
}
.tk-pres-action:hover {
  background: var(--bg-subtle);
  border-color: var(--border-strong);
}
.tk-pres-action:active { transform: scale(0.97); }
.tk-pres-close {
  width: 32px;
  height: 32px;
  padding: 0;
  font-size: 17px;
  line-height: 1;
}
.tk-pres-main {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  display: flex;
  flex-direction: column;
}
/* ---- Deck View ---- */
.tk-pres-deck-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  max-width: 868px;
  margin: 0 auto;
  padding: 28px 24px calc(22px + var(--sb, 0px));
  gap: 20px;
}
.tk-pres-stage-center {
  flex: 1;
  width: 100%;
  max-width: 820px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.tk-pres-slide-card {
  --pres-accent: var(--border-strong);
  width: 100%;
  max-width: 820px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 18px;
  padding: 34px 42px 36px;
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.06), 0 1px 2px rgba(0, 0, 0, 0.04);
  display: flex;
  flex-direction: column;
  gap: 18px;
  user-select: text;
  -webkit-user-select: text;
  animation: tk-pres-slide-in 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
:root[data-theme="dark"] .tk-pres-slide-card {
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.38), 0 1px 2px rgba(0, 0, 0, 0.28);
}
@keyframes tk-pres-slide-in {
  from { opacity: 0.45; transform: translateY(5px); }
  to { opacity: 1; transform: translateY(0); }
}
.tk-pres-slide-card[data-wash="sky"], .tk-pres-brief-item[data-wash="sky"] { --pres-accent: var(--wash-sky-border); }
.tk-pres-slide-card[data-wash="butter"], .tk-pres-brief-item[data-wash="butter"] { --pres-accent: var(--wash-butter-border); }
.tk-pres-slide-card[data-wash="sage"], .tk-pres-brief-item[data-wash="sage"] { --pres-accent: var(--wash-sage-border); }
.tk-pres-slide-card[data-wash="peach"], .tk-pres-brief-item[data-wash="peach"] { --pres-accent: var(--wash-peach-border); }
.tk-pres-slide-card[data-wash="lavender"], .tk-pres-brief-item[data-wash="lavender"] { --pres-accent: var(--wash-lavender-border); }
.tk-pres-slide-card[data-wash]:not([data-wash="paper"]) {
  background: color-mix(in srgb, var(--pres-accent) 6%, var(--bg-surface));
  border-color: color-mix(in srgb, var(--pres-accent) 30%, var(--border-subtle));
  box-shadow: inset 0 3px 0 0 var(--pres-accent), 0 12px 34px rgba(0, 0, 0, 0.06);
}
.tk-pres-slide-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  user-select: none;
}
.tk-pres-meta-left {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  min-width: 0;
}
.tk-pres-box-badge {
  --bx-dot: var(--text-muted);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font: 600 11.5px/1.2 var(--font-sans);
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
}
.tk-pres-box-badge[data-wash="sky"] { --bx-dot: var(--wash-sky-border); }
.tk-pres-box-badge[data-wash="butter"] { --bx-dot: var(--wash-butter-border); }
.tk-pres-box-badge[data-wash="sage"] { --bx-dot: var(--wash-sage-border); }
.tk-pres-box-badge[data-wash="peach"] { --bx-dot: var(--wash-peach-border); }
.tk-pres-box-badge[data-wash="lavender"] { --bx-dot: var(--wash-lavender-border); }
.tk-pres-box-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--bx-dot);
  flex-shrink: 0;
}
.tk-pres-focal-pill {
  font: 600 10.5px/1.2 var(--font-mono);
  padding: 2.5px 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-text);
}
.tk-pres-counter {
  font: 600 12px/1 var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
  margin-left: auto;
}
/* Rich body scaling inside Deck & Brief */
.tk-pres-body {
  font-size: 16.5px;
  line-height: 1.65;
  color: var(--text-primary);
  user-select: text;
  -webkit-user-select: text;
}
.tk-pres-seg-btn:focus-visible,
.tk-pres-action:focus-visible,
.tk-pres-nav-btn:focus-visible,
.tk-pres-wire-chip:focus-visible,
.tk-pres-toc-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.tk-pres-body .field-card.is-browser-card {
  height: min(56vh, 520px) !important;
  min-height: 320px !important;
  border: 1px solid var(--border-subtle) !important;
  border-radius: 10px;
  overflow: hidden;
}
.tk-pres-body .field-card {
  position: static !important;
  width: 100% !important;
  height: auto !important;
  min-height: 0 !important;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  padding: 0 !important;
  transform: none !important;
}
.tk-pres-body .field-card[data-color] {
  --text-primary: inherit;
}
.tk-pres-body .card-body {
  padding: 0 !important;
  font-size: inherit !important;
  line-height: inherit !important;
}
.tk-pres-body .card-text-scroll,
.tk-pres-body .card-answer,
.tk-pres-body .fw-text-preview,
.tk-pres-body .fw-doc-excerpt,
.tk-pres-body .agent-prompt-block,
.tk-pres-body .chat-transcript {
  max-height: none !important;
  overflow: visible !important;
}
.tk-pres-body .card-line {
  font-size: 16.5px;
  line-height: 1.65;
}
.tk-pres-body .card-line + .card-line {
  margin-top: 2px;
}
.tk-pres-body .card-line.is-heading.h1,
.tk-pres-body .chat-md h1 {
  font-size: 27px;
  line-height: 1.24;
  font-weight: 760;
  letter-spacing: -0.02em;
  margin: 2px 0 10px;
}
.tk-pres-body .card-line.is-heading.h2,
.tk-pres-body .chat-md h2 {
  font-size: 21px;
  line-height: 1.3;
  font-weight: 720;
  letter-spacing: -0.015em;
  margin: 8px 0 6px;
}
.tk-pres-body .card-line.is-heading.h3,
.tk-pres-body .chat-md h3 {
  font-size: 17.5px;
  line-height: 1.38;
  font-weight: 680;
  margin: 6px 0 4px;
}
.tk-pres-body .card-line.is-quote,
.tk-pres-body .chat-md blockquote {
  border-left: 3px solid var(--pres-accent, var(--border-strong));
  padding-left: 14px;
  color: var(--text-secondary);
  margin: 6px 0;
}
.tk-pres-body .chat-md {
  font-size: 16px;
  line-height: 1.65;
}
.tk-pres-body .card-todo {
  font-size: 16px;
  padding: 3px 0;
}
.tk-pres-body .fw-media-img,
.tk-pres-body .fw-media-video {
  max-height: 54vh !important;
  width: auto !important;
  max-width: 100% !important;
  margin: 0 auto;
  display: block;
  border-radius: 10px;
  cursor: zoom-in;
}
.tk-pres-body .fw-media-video {
  cursor: pointer;
}
.tk-pres-body .fw-table-scroll,
.tk-pres-body .chat-table-wrap {
  max-height: 440px !important;
  overflow: auto !important;
  touch-action: pan-x pan-y;
}
.tk-pres-body .fw-mini-table,
.tk-pres-body .chat-table-wrap table {
  width: 100%;
  font-size: 13.5px;
}
.tk-pres-body .fw-scalar {
  font-size: 38px;
  font-weight: 760;
  padding: 8px 0 2px;
}
.tk-pres-chat-title {
  font-size: 20px;
  font-weight: 730;
  margin-bottom: 10px;
  color: var(--text-primary);
}
/* Connected Wire Chips & Deck Footer */
.tk-pres-deck-foot {
  width: 100%;
  max-width: 820px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  user-select: none;
}
.tk-pres-wires {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.tk-pres-wire-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.tk-pres-wire-group.is-out {
  margin-left: auto;
  justify-content: flex-end;
}
.tk-pres-wire-chip {
  --wc: var(--wire-flow);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--wc) 34%, var(--border-subtle));
  background: color-mix(in srgb, var(--wc) 9%, var(--bg-surface));
  color: var(--text-primary);
  font: 500 12px/1.25 var(--font-mono);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tk-pres-wire-chip:hover {
  background: color-mix(in srgb, var(--wc) 18%, var(--bg-surface));
  border-color: var(--wc);
}
.tk-pres-wire-chip:active { transform: scale(0.97); }
.tk-pres-wire-chip[data-wkind="context"] { --wc: var(--wire-context); }
.tk-pres-wire-chip[data-wkind="dep"] { --wc: var(--wire-dep); }
.tk-pres-wire-chip[data-wkind="yes"] { --wc: var(--wire-yes); }
.tk-pres-wire-chip[data-wkind="no"] { --wc: var(--wire-no); }
.tk-pres-wire-chip[data-wkind="loop"] { --wc: var(--wire-loop); }
.tk-pres-wire-chip[data-wkind="watch"] { --wc: var(--wire-watch); }
.tk-pres-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.tk-pres-nav-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 42px;
  min-width: 118px;
  padding: 9px 20px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--text-primary);
  font: 600 13px/1 var(--font-mono);
  cursor: pointer;
  transition: background 120ms ease, transform 80ms ease, opacity 120ms ease;
}
.tk-pres-nav-btn:hover:not(:disabled) {
  background: var(--bg-subtle);
}
.tk-pres-nav-btn.is-next:not(:disabled) {
  background: var(--ink, var(--text-primary));
  color: var(--void, var(--bg-surface));
  border-color: transparent;
}
.tk-pres-nav-btn.is-next:hover:not(:disabled) {
  opacity: 0.9;
}
.tk-pres-nav-btn:active:not(:disabled) { transform: scale(0.97); }
.tk-pres-nav-btn:disabled {
  opacity: 0.36;
  cursor: default;
}
.tk-pres-nav-hint {
  font: 500 11.5px/1.2 var(--font-mono);
  color: var(--text-muted);
  text-align: center;
}
/* ---- Brief View (Continuous Editorial Document) ---- */
.tk-pres-brief-wrap {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: 40px 24px calc(72px + var(--sb, 0px));
  display: flex;
  flex-direction: column;
  gap: 24px;
  user-select: text;
  -webkit-user-select: text;
}
.tk-pres-brief-head {
  border-bottom: 1px solid var(--border-subtle);
  padding-bottom: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tk-pres-brief-h1 {
  font-size: 32px;
  line-height: 1.18;
  font-weight: 780;
  letter-spacing: -0.025em;
  color: var(--text-primary);
}
.tk-pres-brief-sub {
  font: 500 12.5px/1.4 var(--font-mono);
  color: var(--text-muted);
}
.tk-pres-toc {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  user-select: none;
}
.tk-pres-toc-label {
  font: 600 11px/1 var(--font-mono);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
  margin-right: 4px;
}
.tk-pres-toc-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  color: var(--text-primary);
  font: 600 12px/1.2 var(--font-sans);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}
.tk-pres-toc-btn:hover {
  background: var(--bg-subtle);
  border-color: var(--border-strong);
}
.tk-pres-toc-count {
  font: 500 10.5px/1 var(--font-mono);
  color: var(--text-muted);
}
.tk-pres-sec-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 18px;
  padding-bottom: 8px;
  border-bottom: 1.5px solid var(--border-strong);
}
.tk-pres-sec-title {
  font-size: 20px;
  font-weight: 740;
  letter-spacing: -0.015em;
  color: var(--text-primary);
}
.tk-pres-sec-count {
  font: 500 11.5px/1 var(--font-mono);
  color: var(--text-muted);
  margin-left: auto;
}
.tk-pres-flow-conn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 18px;
  margin: -10px 0;
  font: 600 11.5px/1.2 var(--font-mono);
  color: var(--text-muted);
  user-select: none;
}
.tk-pres-brief-item {
  --pres-accent: transparent;
  position: relative;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 14px;
  padding: 22px 26px;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}
.tk-pres-brief-item[data-wash]:not([data-wash="paper"]) {
  background: color-mix(in srgb, var(--pres-accent) 5%, var(--bg-surface));
  border-left: 3.5px solid var(--pres-accent);
}
.tk-pres-brief-item.is-active-brief {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border-subtle));
}
.tk-pres-brief-item-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  user-select: none;
}
.tk-pres-brief-item-bar:empty {
  display: none;
}
.tk-pres-brief-jump {
  opacity: 0;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  font: 500 11px/1 var(--font-mono);
  padding: 3px 7px;
  border-radius: 6px;
  cursor: pointer;
  transition: opacity 120ms ease, background 120ms ease, color 120ms ease;
  margin-left: auto;
}
.tk-pres-brief-item:hover .tk-pres-brief-jump,
.tk-pres-brief-jump:focus-visible {
  opacity: 1;
}
.tk-pres-brief-jump:hover {
  background: var(--bg-subtle);
  color: var(--text-primary);
}
.tk-pres-empty {
  margin: auto;
  text-align: center;
  padding: 48px 24px;
  color: var(--text-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
@media (max-width: 720px) {
  .tk-pres-top {
    padding: calc(8px + var(--st, 0px)) calc(12px + var(--sr, 0px)) 8px calc(12px + var(--sl, 0px));
    gap: 8px;
  }
  .tk-pres-top-left { flex: 1 1 auto; max-width: 100%; }
  .tk-pres-top-right { flex: 0 0 auto; max-width: 100%; }
  .tk-pres-doc-title { max-width: 150px; font-size: 12.5px; }
  .tk-pres-action { min-height: 40px; padding: 6px 12px; }
  .tk-pres-close { width: 40px; height: 40px; }
  .tk-pres-seg-btn { min-height: 36px; padding: 6px 12px; }
  .tk-pres-action span.tk-pres-hide-sm { display: none; }
  .tk-pres-deck-wrap { padding: 14px 12px calc(16px + var(--sb, 0px)); gap: 14px; }
  .tk-pres-slide-card { padding: 20px 18px 22px; border-radius: 14px; }
  .tk-pres-body, .tk-pres-body .card-line { font-size: 15.5px; }
  .tk-pres-body .card-line.is-heading.h1, .tk-pres-body .chat-md h1 { font-size: 22px; }
  .tk-pres-wire-chip { max-width: 100%; min-height: 38px; }
  .tk-pres-nav-hint { display: none; }
  .tk-pres-nav-btn { min-width: 108px; min-height: 44px; padding: 9px 15px; }
  .tk-pres-brief-wrap { padding: 24px 14px calc(56px + var(--sb, 0px)); }
  .tk-pres-brief-item { padding: 18px 16px; }
  .tk-pres-brief-h1 { font-size: 25px; }
  .tk-pres-brief-jump { opacity: 0.85; min-height: 32px; }
}
@media print {
  body > *:not(#tk-present-overlay) { display: none !important; }
  #tk-present-overlay { position: static !important; height: auto !important; overflow: visible !important; background: #fff !important; color: #000 !important; }
  .tk-pres-top, .tk-pres-progress, .tk-pres-deck-foot, .tk-pres-brief-jump { display: none !important; }
  .tk-pres-main { overflow: visible !important; }
  .tk-pres-brief-item { break-inside: avoid; box-shadow: none !important; }
}
`;

function ensurePresentCss(): void {
  if (!document.getElementById("tk-present-css")) {
    document.head.append(h("style", { id: "tk-present-css", text: PRESENT_CSS }));
  }
}

function renderFallbackBody(item: PresentationItem): HTMLElement {
  const wrap = h("div", { class: "card-body" });
  const text = (item.card.text || "").trim();
  if (text) {
    for (const rawLine of text.split("\n")) {
      if (FILE_TOKEN_LINE_RE.test(rawLine)) continue;
      const hm = /^\s*(#{1,3})\s+(.+)$/.exec(rawLine);
      if (hm) {
        wrap.append(h("div", { class: `card-line is-heading h${hm[1]!.length}`, text: hm[2]!.trim() }));
      } else if (/^\s*>\s?/.test(rawLine)) {
        wrap.append(h("div", { class: "card-line is-quote", text: rawLine.replace(/^\s*>\s?/, "") }));
      } else {
        wrap.append(h("div", { class: "card-line", text: rawLine || "\u00a0" }));
      }
    }
  }
  if (item.card.lastOutput !== null && item.card.lastOutput !== undefined) {
    const pre = h("pre", {
      style: "margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--bg-subtle);overflow:auto;font:500 13px/1.45 var(--font-mono)",
      text: typeof item.card.lastOutput === "string" ? item.card.lastOutput : JSON.stringify(item.card.lastOutput, null, 2),
    });
    wrap.append(pre);
  }
  return wrap;
}

function fallbackClipboardCopy(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.append(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch {
      // ignore
    }
    ta.remove();
    resolve();
  });
}

let activePresentCleanup: (() => void) | null = null;

/** Opens the full-window Present / Read Mode overlay (`Deck` · `Brief`). */
export function openPresentMode(opts: PresentModeOptions): { close: () => void } {
  activePresentCleanup?.();
  ensurePresentCss();

  const prevFocus = document.activeElement as HTMLElement | null;
  const originScope: PresentScope = opts.scope ?? "field";
  const originBoxId = opts.boxId ?? null;
  const originStartCardId = opts.startCardId ?? null;

  let activeScope: PresentScope = originScope;
  let viewMode: PresentViewMode = opts.initialView ?? "deck";
  let items: PresentationItem[] = [];
  let slideIdx = 0;

  const rebuildItems = (keepCardId?: string | null) => {
    const doc = opts.getDoc();
    const parsed = opts.getParsed?.();
    items = buildPresentationItems(doc, {
      scope: activeScope,
      boxId: activeScope === "box" ? originBoxId : null,
      startCardId: activeScope === "chain" ? originStartCardId : null,
      parsed,
    });
    if (keepCardId) {
      const found = items.findIndex((i) => i.card.id === keepCardId);
      if (found >= 0) {
        slideIdx = found;
        return;
      }
    }
    if (activeScope === "chain" && originStartCardId) {
      const startFound = items.findIndex((i) => i.card.id === originStartCardId);
      slideIdx = startFound >= 0 ? startFound : 0;
    } else {
      slideIdx = 0;
    }
  };

  rebuildItems(opts.initialCardId ?? (originScope === "chain" ? originStartCardId : null));

  const overlay = h("div", {
    id: "tk-present-overlay",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "Present Mode",
    tabindex: "-1",
  });

  const progressWrap = h("div", { class: "tk-pres-progress" });
  const progressBar = h("div", { class: "tk-pres-progress-bar" });
  progressWrap.append(progressBar);

  // Top Bar
  const titleEl = h("span", { class: "tk-pres-doc-title" });
  const leftCluster = h("div", { class: "tk-pres-top-left" }, titleEl);

  let scopeThisBtn: HTMLButtonElement | null = null;
  let scopeAllBtn: HTMLButtonElement | null = null;
  if (originScope === "box" || originScope === "chain") {
    const labelThis = originScope === "box" ? "This Box" : "This Chain";
    scopeThisBtn = h("button", { type: "button", class: "tk-pres-seg-btn", text: labelThis });
    scopeAllBtn = h("button", { type: "button", class: "tk-pres-seg-btn", text: "Whole Thought" });
    const scopeSeg = h("div", { class: "tk-pres-seg", role: "group", "aria-label": "Presentation scope" }, scopeThisBtn, scopeAllBtn);
    scopeThisBtn.addEventListener("click", () => {
      if (activeScope === originScope) return;
      const curId = items[slideIdx]?.card.id ?? null;
      activeScope = originScope;
      rebuildItems(curId);
      renderView(true);
    });
    scopeAllBtn.addEventListener("click", () => {
      if (activeScope === "field") return;
      const curId = items[slideIdx]?.card.id ?? null;
      activeScope = "field";
      rebuildItems(curId);
      renderView(true);
    });
    leftCluster.append(scopeSeg);
  }

  const deckBtn = h("button", { type: "button", class: "tk-pres-seg-btn", title: "Slide-by-slide Deck view (B)", text: "Deck" });
  const briefBtn = h("button", { type: "button", class: "tk-pres-seg-btn", title: "Continuous linear Brief view (B)", text: "Brief" });
  const viewSeg = h("div", { class: "tk-pres-seg", role: "group", "aria-label": "Presentation view" }, deckBtn, briefBtn);
  const centerCluster = h("div", { class: "tk-pres-top-center" }, viewSeg);

  const copyMdBtn = h(
    "button",
    { type: "button", class: "tk-pres-action", title: "Copy clean Markdown brief to clipboard" },
    h("span", { text: "Copy" }),
    h("span", { class: "tk-pres-hide-sm", text: "Markdown" }),
  );
  const showCanvasBtn = h(
    "button",
    { type: "button", class: "tk-pres-action", title: "Close Present Mode and focus this Tink on the canvas" },
    h("span", { class: "tk-pres-hide-sm", text: "Show on" }),
    h("span", { text: "Canvas ↗" }),
  );
  const closeBtn = h("button", {
    type: "button",
    class: "tk-pres-action tk-pres-close",
    "aria-label": "Close Present Mode",
    title: "Close (Esc)",
    text: "×",
  });
  const rightCluster = h("div", { class: "tk-pres-top-right" }, copyMdBtn, showCanvasBtn, closeBtn);
  const topBar = h("header", { class: "tk-pres-top" }, leftCluster, centerCluster, rightCluster);

  const mainEl = h("main", { class: "tk-pres-main" });
  overlay.append(progressWrap, topBar, mainEl);

  const mountCardBody = (item: PresentationItem): HTMLElement => {
    const bodyWrap = h("div", { class: "tk-pres-body" });
    if (item.kind === "chat" && item.parsed.title) {
      bodyWrap.append(h("div", { class: "tk-pres-chat-title", text: item.parsed.title }));
    }
    if (opts.renderBody) {
      const rendered = opts.renderBody(item.card);
      if (rendered instanceof HTMLElement) {
        bodyWrap.append(rendered);
        return bodyWrap;
      }
      if (typeof rendered === "string") {
        bodyWrap.innerHTML = rendered;
        return bodyWrap;
      }
    }
    if (opts.renderBodyHtml) {
      bodyWrap.innerHTML = opts.renderBodyHtml(item.card);
      return bodyWrap;
    }
    bodyWrap.append(renderFallbackBody(item));
    return bodyWrap;
  };

  const scopeTitle = (): { title: string; subtitle: string } => {
    const doc = opts.getDoc();
    const tName =
      fieldTitle({
        name: doc.name || "thought",
        title: doc.title,
        cards: doc.cards ?? [],
        wires: doc.wires ?? [],
      }) || "Thought";
    if (activeScope === "box" && originBoxId) {
      const b = doc.boxes.find((x) => x.id === originBoxId);
      const bTitle = b?.title || "Box";
      return {
        title: bTitle,
        subtitle: `${tName} · ${items.length} ${items.length === 1 ? "Tink" : "Tinks"}`,
      };
    }
    if (activeScope === "chain") {
      const startItem = items.find((i) => i.isStartCard) ?? items[0];
      return {
        title: startItem ? startItem.title : tName,
        subtitle: `Connected chain · ${items.length} ${items.length === 1 ? "Tink" : "Tinks"}`,
      };
    }
    const boxCount = new Set(items.map((i) => i.boxId).filter(Boolean)).size;
    const subParts = [`${items.length} ${items.length === 1 ? "Tink" : "Tinks"}`];
    if (boxCount > 0) subParts.push(`${boxCount} ${boxCount === 1 ? "Box" : "Boxes"}`);
    return { title: tName, subtitle: subParts.join(" · ") };
  };

  const syncHeaderState = () => {
    const { title } = scopeTitle();
    titleEl.textContent = title;
    titleEl.title = title;
    deckBtn.setAttribute("aria-pressed", String(viewMode === "deck"));
    briefBtn.setAttribute("aria-pressed", String(viewMode === "brief"));
    if (scopeThisBtn && scopeAllBtn) {
      scopeThisBtn.setAttribute("aria-pressed", String(activeScope === originScope));
      scopeAllBtn.setAttribute("aria-pressed", String(activeScope === "field"));
    }
    showCanvasBtn.disabled = items.length === 0;
    if (viewMode === "deck" && items.length > 0) {
      progressWrap.classList.remove("is-hidden");
      const pct = ((slideIdx + 1) / items.length) * 100;
      progressBar.style.width = `${pct.toFixed(2)}%`;
    } else {
      progressWrap.classList.add("is-hidden");
    }
  };

  const jumpToCard = (targetCardId: string) => {
    const idx = items.findIndex((i) => i.card.id === targetCardId);
    if (idx >= 0) {
      slideIdx = idx;
      renderView(false);
      return;
    }
    // Target sits outside the current Box/Chain scope: expand seamlessly to Whole Thought at that Tink!
    activeScope = "field";
    rebuildItems(targetCardId);
    renderView(false);
  };

  const goToSlide = (nextIdx: number) => {
    if (items.length === 0) return;
    const clamped = Math.max(0, Math.min(items.length - 1, nextIdx));
    if (clamped === slideIdx) return;
    slideIdx = clamped;
    renderView(false);
  };

  const cutLabel = (s: string, max = 34): string => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

  const renderDeckView = () => {
    mainEl.replaceChildren();
    mainEl.scrollTop = 0;

    if (items.length === 0) {
      const backBtn = h("button", { type: "button", class: "tk-pres-action", text: "Back to Canvas" });
      backBtn.addEventListener("click", () => close());
      mainEl.append(h("div", { class: "tk-pres-empty" }, h("p", { text: "No Tinks in this scope yet." }), backBtn));
      return;
    }

    const item = items[slideIdx]!;
    const wash =
      item.card.color && item.card.color !== "paper" && COLOR_SET.has(item.card.color)
        ? item.card.color
        : item.boxColor && item.boxColor !== "paper" && COLOR_SET.has(item.boxColor)
          ? item.boxColor
          : "paper";

    const metaLeft = h("div", { class: "tk-pres-meta-left" });
    if (item.boxTitle) {
      const badge = h(
        "span",
        { class: "tk-pres-box-badge", "data-wash": item.boxColor || "paper" },
        h("span", { class: "tk-pres-box-dot", "aria-hidden": "true" }),
        h("span", { text: item.boxTitle }),
      );
      metaLeft.append(badge);
    }
    if (item.kindPill) {
      metaLeft.append(h("span", { class: `kind-pill kind-${item.kind}`, text: item.kindPill }));
    }
    if (item.card.meta?.appleNote) {
      metaLeft.append(h("span", { class: "kind-pill", text: "Apple Note" }));
    }
    if (activeScope === "chain" && item.isStartCard && items.length > 1 && items[0]?.card.id !== item.card.id) {
      metaLeft.append(h("span", { class: "tk-pres-focal-pill", text: "Selected Tink" }));
    }

    const counter = h("span", { class: "tk-pres-counter", text: `${slideIdx + 1} / ${items.length}` });
    const slideMeta = h("div", { class: "tk-pres-slide-meta" }, metaLeft, counter);

    const slideCard = h(
      "article",
      { class: "tk-pres-slide-card", "data-wash": wash, "data-slide-card-id": item.card.id },
      slideMeta,
      mountCardBody(item),
    );

    const stageCenter = h("div", { class: "tk-pres-stage-center" }, slideCard);

    // Connected Wire Chips + Navigation Footer
    const foot = h("footer", { class: "tk-pres-deck-foot" });
    if (item.incoming.length > 0 || item.outgoing.length > 0) {
      const wireRow = h("div", { class: "tk-pres-wires" });
      if (item.incoming.length > 0) {
        const inGroup = h("div", { class: "tk-pres-wire-group is-in" });
        for (const w of item.incoming) {
          const tag = w.label ? ` (${w.label})` : "";
          const text = `← from: ${cutLabel(w.cardTitle)}${tag}`;
          const chip = h("button", {
            type: "button",
            class: "tk-pres-wire-chip",
            "data-wkind": w.kind,
            title: `Jump to upstream Tink: ${w.cardTitle}`,
            text,
          });
          chip.addEventListener("click", () => jumpToCard(w.cardId));
          inGroup.append(chip);
        }
        wireRow.append(inGroup);
      }
      if (item.outgoing.length > 0) {
        const outGroup = h("div", { class: "tk-pres-wire-group is-out" });
        for (const w of item.outgoing) {
          const tag = w.label || (w.kind !== "flow" && w.kind !== "context" ? w.kind : "");
          const text = tag ? `next (${tag}): ${cutLabel(w.cardTitle)} →` : `next: ${cutLabel(w.cardTitle)} →`;
          const chip = h("button", {
            type: "button",
            class: "tk-pres-wire-chip",
            "data-wkind": w.kind,
            title: `Follow wire to: ${w.cardTitle}`,
            text,
          });
          chip.addEventListener("click", () => jumpToCard(w.cardId));
          outGroup.append(chip);
        }
        wireRow.append(outGroup);
      }
      foot.append(wireRow);
    }

    const prevBtn = h("button", { type: "button", class: "tk-pres-nav-btn is-prev", text: "← Prev" });
    prevBtn.disabled = slideIdx <= 0;
    prevBtn.addEventListener("click", () => goToSlide(slideIdx - 1));

    const hint = h("span", {
      class: "tk-pres-nav-hint",
      text: `${slideIdx + 1} / ${items.length}  ·  ← → Space  ·  B for Brief`,
    });

    const nextBtn = h("button", { type: "button", class: "tk-pres-nav-btn is-next", text: "Next →" });
    nextBtn.disabled = slideIdx >= items.length - 1;
    nextBtn.addEventListener("click", () => goToSlide(slideIdx + 1));

    foot.append(h("div", { class: "tk-pres-nav" }, prevBtn, hint, nextBtn));
    mainEl.append(h("div", { class: "tk-pres-deck-wrap" }, stageCenter, foot));
  };

  const renderBriefView = (scrollToActive: boolean) => {
    mainEl.replaceChildren();
    if (items.length === 0) {
      const backBtn = h("button", { type: "button", class: "tk-pres-action", text: "Back to Canvas" });
      backBtn.addEventListener("click", () => close());
      mainEl.append(h("div", { class: "tk-pres-empty" }, h("p", { text: "No Tinks in this scope yet." }), backBtn));
      return;
    }

    const { title, subtitle } = scopeTitle();
    const wrap = h("div", { class: "tk-pres-brief-wrap" });
    wrap.append(
      h(
        "header",
        { class: "tk-pres-brief-head" },
        h("h1", { class: "tk-pres-brief-h1", text: title }),
        h("p", { class: "tk-pres-brief-sub", text: subtitle }),
      ),
    );

    // Group sections when not restricted to a single Box
    interface BriefSection {
      key: string;
      idAttr: string;
      title: string;
      color: CardColor | null;
      count: number;
    }
    const sections: BriefSection[] = [];
    const showBoxSections = activeScope !== "box" && items.some((i) => Boolean(i.boxId));
    if (showBoxSections) {
      const byKey = new Map<string, BriefSection>();
      for (const it of items) {
        const key = it.boxId ? `box:${it.boxId}` : "unboxed";
        const existing = byKey.get(key);
        if (existing) {
          existing.count++;
        } else {
          const sec: BriefSection = {
            key,
            idAttr: `tk-pres-sec-${sections.length}`,
            title: it.boxId ? it.boxTitle || "Box" : "Unboxed",
            color: it.boxColor,
            count: 1,
          };
          byKey.set(key, sec);
          sections.push(sec);
        }
      }
    }

    const distinctBoxes = sections.filter((s) => s.key.startsWith("box:"));
    if (distinctBoxes.length >= 2) {
      const toc = h("nav", { class: "tk-pres-toc", "aria-label": "Table of contents" }, h("span", { class: "tk-pres-toc-label", text: "Contents" }));
      for (const sec of sections) {
        const dot = sec.color
          ? h("span", {
              class: "tk-pres-box-dot",
              style: sec.color !== "paper" && COLOR_SET.has(sec.color) ? `background:var(--wash-${sec.color}-border)` : "",
            })
          : null;
        const btn = h(
          "button",
          { type: "button", class: "tk-pres-toc-btn" },
          dot,
          h("span", { text: sec.title }),
          h("span", { class: "tk-pres-toc-count", text: String(sec.count) }),
        );
        btn.addEventListener("click", () => {
          overlay.querySelector<HTMLElement>(`#${sec.idAttr}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        toc.append(btn);
      }
      wrap.append(toc);
    }

    const secMap = new Map(sections.map((s) => [s.key, s]));
    let curSecKey: string | null = null;
    let activeItemEl: HTMLElement | null = null;

    items.forEach((item, idx) => {
      let openedNewSection = false;
      if (showBoxSections) {
        const key = item.boxId ? `box:${item.boxId}` : "unboxed";
        if (key !== curSecKey) {
          curSecKey = key;
          openedNewSection = true;
          const sec = secMap.get(key);
          if (sec && (item.boxId || distinctBoxes.length > 0)) {
            const dot =
              sec.color && sec.color !== "paper" && COLOR_SET.has(sec.color)
                ? h("span", { class: "tk-pres-box-dot", style: `background:var(--wash-${sec.color}-border);width:9px;height:9px` })
                : null;
            wrap.append(
              h(
                "div",
                { class: "tk-pres-sec-head", id: sec.idAttr },
                dot,
                h("h2", { class: "tk-pres-sec-title", text: sec.title }),
                h("span", { class: "tk-pres-sec-count", text: `${sec.count} ${sec.count === 1 ? "Tink" : "Tinks"}` }),
              ),
            );
          }
        }
      }

      if (idx > 0 && item.prevWire && !openedNewSection) {
        const wText =
          item.prevWire.label ||
          (item.prevWire.kind !== "flow" && item.prevWire.kind !== "context" ? item.prevWire.kind : "");
        wrap.append(h("div", { class: "tk-pres-flow-conn" }, h("span", { text: wText ? `↓ ${wText}` : "↓" })));
      }

      const wash = item.card.color && item.card.color !== "paper" && COLOR_SET.has(item.card.color) ? item.card.color : "paper";
      const bar = h("div", { class: "tk-pres-brief-item-bar" });
      if (item.kindPill) {
        bar.append(h("span", { class: `kind-pill kind-${item.kind}`, text: item.kindPill }));
      }
      if (activeScope === "chain" && item.isStartCard && items.length > 1) {
        bar.append(h("span", { class: "tk-pres-focal-pill", text: "Selected Tink" }));
      }
      const slideJump = h("button", {
        type: "button",
        class: "tk-pres-brief-jump",
        title: "Open this Tink in Deck slide view",
        text: `Slide ${idx + 1} ↗`,
      });
      slideJump.addEventListener("click", () => {
        slideIdx = idx;
        viewMode = "deck";
        renderView(false);
      });
      bar.append(slideJump);

      const block = h(
        "article",
        {
          class: `tk-pres-brief-item${idx === slideIdx ? " is-active-brief" : ""}`,
          "data-wash": wash,
          "data-brief-idx": String(idx),
        },
        bar,
        mountCardBody(item),
      );
      block.addEventListener("click", () => {
        slideIdx = idx;
      });
      if (idx === slideIdx) activeItemEl = block;
      wrap.append(block);
    });

    mainEl.append(wrap);
    if (scrollToActive && activeItemEl && slideIdx > 0) {
      queueMicrotask(() => (activeItemEl as HTMLElement).scrollIntoView({ block: "center" }));
    } else {
      mainEl.scrollTop = 0;
    }
  };

  // Keep `slideIdx` synced with scroll position in Brief View so "Show on Canvas" and toggling back to Deck land on what the reader is viewing.
  mainEl.addEventListener(
    "scroll",
    () => {
      if (viewMode !== "brief" || items.length === 0) return;
      const anchorY = mainEl.getBoundingClientRect().top + 140;
      const blocks = mainEl.querySelectorAll<HTMLElement>(".tk-pres-brief-item");
      let best = slideIdx;
      let bestDist = Infinity;
      blocks.forEach((b) => {
        const r = b.getBoundingClientRect();
        const d = Math.abs(r.top - anchorY);
        if (r.bottom > anchorY - 40 && d < bestDist) {
          bestDist = d;
          best = Number(b.dataset.briefIdx ?? 0);
        }
      });
      slideIdx = best;
    },
    { passive: true },
  );

  const renderView = (scrollBriefToActive: boolean) => {
    syncHeaderState();
    if (viewMode === "deck") renderDeckView();
    else renderBriefView(scrollBriefToActive);
  };

  deckBtn.addEventListener("click", () => {
    if (viewMode === "deck") return;
    viewMode = "deck";
    renderView(false);
  });
  briefBtn.addEventListener("click", () => {
    if (viewMode === "brief") return;
    viewMode = "brief";
    renderView(true);
  });

  let copyResetTimer: number | null = null;
  copyMdBtn.addEventListener("click", () => {
    const md = formatPresentationMarkdown(opts.getDoc(), items, {
      scope: activeScope,
      boxId: activeScope === "box" ? originBoxId : null,
      startCardId: activeScope === "chain" ? originStartCardId : null,
    });
    const doCopy = opts.copy ?? fallbackClipboardCopy;
    void doCopy(md).then(
      () => {
        opts.toast?.("Copied Markdown brief");
        const firstSpan = copyMdBtn.querySelector("span");
        if (firstSpan) {
          firstSpan.textContent = "Copied ✓";
          if (copyResetTimer !== null) window.clearTimeout(copyResetTimer);
          copyResetTimer = window.setTimeout(() => {
            copyResetTimer = null;
            firstSpan.textContent = "Copy";
          }, 1400);
        }
      },
      () => opts.toast?.("Could not copy Markdown brief"),
    );
  });

  showCanvasBtn.addEventListener("click", () => {
    const targetId = items[slideIdx]?.card.id;
    close(false);
    if (targetId) opts.onShowOnCanvas?.(targetId);
  });

  closeBtn.addEventListener("click", () => close());

  // Delegated interactions inside rendered card bodies (Copy code, external links, lightbox zoom on images).
  mainEl.addEventListener("click", (e) => {
    const t = e.target as HTMLElement | null;
    if (!t) return;
    const copyCode = t.closest<HTMLButtonElement>(".chat-code-copy");
    if (copyCode) {
      e.stopPropagation();
      const doCopy = opts.copy ?? fallbackClipboardCopy;
      void doCopy(copyCode.dataset.code || "").then(() => {
        copyCode.textContent = "Copied";
        window.setTimeout(() => (copyCode.textContent = "Copy code"), 1400);
      });
      return;
    }
    const link = t.closest<HTMLAnchorElement>("a[data-open-url]");
    if (link && link.dataset.openUrl && opts.onOpenLink) {
      e.preventDefault();
      e.stopPropagation();
      opts.onOpenLink(link.dataset.openUrl);
      return;
    }
    const img = t.closest<HTMLImageElement>("img.fw-media-img");
    if (img && opts.onOpenLightbox) {
      const src = img.dataset.ps || img.currentSrc || img.getAttribute("src") || "";
      if (src) {
        e.stopPropagation();
        opts.onOpenLightbox(src, img.alt || "");
      }
    }
  });

  // Mobile horizontal swipe navigation in Deck View
  let touchStart: { x: number; y: number; t: number; ignore: boolean } | null = null;
  mainEl.addEventListener(
    "touchstart",
    (e) => {
      if (viewMode !== "deck" || e.touches.length !== 1) {
        touchStart = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      const hScroller = target?.closest<HTMLElement>(".fw-table-scroll, .chat-table-wrap, pre, .fw-code-pre, .fw-math-block");
      const canHScroll = Boolean(hScroller && hScroller.scrollWidth > hScroller.clientWidth + 2);
      const pt = e.touches[0]!;
      touchStart = { x: pt.clientX, y: pt.clientY, t: Date.now(), ignore: canHScroll };
    },
    { passive: true },
  );
  mainEl.addEventListener(
    "touchend",
    (e) => {
      if (!touchStart || touchStart.ignore || viewMode !== "deck" || e.changedTouches.length === 0) {
        touchStart = null;
        return;
      }
      const pt = e.changedTouches[0]!;
      const dx = pt.clientX - touchStart.x;
      const dy = pt.clientY - touchStart.y;
      const dt = Date.now() - touchStart.t;
      touchStart = null;
      if (dt < 750 && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (dx < 0) goToSlide(slideIdx + 1);
        else goToSlide(slideIdx - 1);
      }
    },
    { passive: true },
  );

  const onKeyDown = (e: KeyboardEvent) => {
    // Isolate all keyboard events while Present Mode is open so canvas shortcuts never fire underneath.
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const target = e.target as HTMLElement | null;
    const isInput =
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
    if (isInput) {
      e.stopPropagation();
      return;
    }
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (plain && !e.shiftKey && e.key.toLowerCase() === "b") {
      e.preventDefault();
      e.stopPropagation();
      viewMode = viewMode === "deck" ? "brief" : "deck";
      renderView(viewMode === "brief");
      return;
    }
    if (viewMode === "deck" && plain) {
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        e.stopPropagation();
        goToSlide(slideIdx + 1);
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        e.stopPropagation();
        goToSlide(slideIdx - 1);
        return;
      }
      if (e.key === " " || e.code === "Space") {
        if (target?.tagName === "BUTTON" && !target.classList.contains("tk-pres-nav-btn")) {
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        goToSlide(e.shiftKey ? slideIdx - 1 : slideIdx + 1);
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        e.stopPropagation();
        goToSlide(0);
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        goToSlide(items.length - 1);
        return;
      }
    }
    // Keep any plain single-letter shortcuts from reaching window keydown in app.ts
    if (plain && e.key.length === 1) {
      e.stopPropagation();
    }
  };

  let closed = false;
  function close(restoreFocus = true): void {
    if (closed) return;
    closed = true;
    window.removeEventListener("keydown", onKeyDown, true);
    if (activePresentCleanup === cleanup) activePresentCleanup = null;
    overlay.remove();
    if (restoreFocus) prevFocus?.focus?.();
    opts.onClose?.();
  }
  const cleanup = () => close(false);
  activePresentCleanup = cleanup;

  window.addEventListener("keydown", onKeyDown, true);
  document.body.append(overlay);
  renderView(false);
  overlay.focus({ preventScroll: true });

  return { close: () => close(true) };
}
