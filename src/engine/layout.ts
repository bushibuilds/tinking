// Laying out a Field on purpose. Two halves, both pure functions of a document:
//
//   reviewLayout(doc)            measures a Field and says what is wrong with its layout and which
//                                form would suit it. It changes nothing.
//   applyLayout(doc, form, opts) arranges the top-level things (boxes with their cards, and loose cards)
//                                in one of five forms. The agent decides the form and the order; this
//                                does the geometry, so nothing overlaps and the result is predictable.
//
// The forms (the playbook in guide.ts says when to use each):
//   grid    reading order, left to right and wrapping, about as wide as a screen. The default.
//   columns kanban: one box per column, left to right; loose cards form a header row above.
//   row     a sequence or timeline: left to right, wrapping only when it gets very wide.
//   radial  a mind map: the first thing in the middle, the rest round it clockwise from the top left.
//   flow    wired Tinks as columns left to right (the engine's own relayout).
//
// Cards a person pinned by hand are left where they are, unless includePinned is set.

import type { Box, Card, FieldDocument } from "../types.js";
import { parseCard } from "./parser.js";
import {
  autoLayoutField,
  estimateVisualCardSize,
  packAndFitBoxes,
  resolveFieldOverlaps,
  syncBoxMembership,
} from "./spatial.js";

export const LAYOUT_FORMS = ["grid", "columns", "row", "radial", "flow"] as const;
export type LayoutForm = (typeof LAYOUT_FORMS)[number];

export interface LayoutOptions {
  /** Ids of boxes and loose cards in the order they should be read. Anything left out follows, top to bottom. */
  order?: string[];
  /** radial: the id of the box or card to put in the middle. Default: the first in order. */
  center?: string;
  /** Also move cards a person pinned by hand. */
  includePinned?: boolean;
  /** Columns of cards inside each box. Default: chosen per box so the box comes out wider than tall. */
  boxColumns?: number;
}

const GAP_X = 72;
const GAP_Y = 72;
const ORIGIN = 80;

interface Node {
  id: string;
  kind: "box" | "card";
  x: number;
  y: number;
  w: number;
  h: number;
  box?: Box;
  members?: Card[];
  card?: Card;
}

const cardSize = (c: Card) => estimateVisualCardSize(c, parseCard(c.text));

function nodesOf(doc: FieldDocument, includePinned: boolean): Node[] {
  const boxIds = new Set(doc.boxes.map((b) => b.id));
  const out: Node[] = doc.boxes.map((box) => ({
    id: box.id, kind: "box", x: box.x, y: box.y, w: box.w, h: box.h, box,
    members: doc.cards.filter((c) => c.boxId === box.id),
  }));
  for (const card of doc.cards) {
    if (card.boxId && boxIds.has(card.boxId)) continue;
    if (card.meta?.pinned && !includePinned) continue;
    const { w, h } = cardSize(card);
    out.push({ id: card.id, kind: "card", x: card.x, y: card.y, w, h, card });
  }
  return out;
}

function inReadingOrder(nodes: Node[], order?: string[]): Node[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const named = (order ?? []).map((id) => byId.get(id)).filter((n): n is Node => !!n);
  const seen = new Set(named.map((n) => n.id));
  const rest = nodes.filter((n) => !seen.has(n.id)).sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  return [...named, ...rest];
}

function move(n: Node, x: number, y: number): void {
  const dx = x - n.x, dy = y - n.y;
  n.x = x; n.y = y;
  if (n.box) { n.box.x = x; n.box.y = y; }
  if (n.card) { n.card.x = x; n.card.y = y; }
  for (const m of n.members ?? []) { m.x += dx; m.y += dy; }
}

/** Left to right, wrapping at maxW; each row top-aligned. */
function shelf(nodes: Node[], maxW: number, x0 = 0, y0 = 0): void {
  let x = 0, y = 0, rowH = 0;
  for (const n of nodes) {
    if (x > 0 && x + n.w > maxW) { x = 0; y += rowH + GAP_Y; rowH = 0; }
    move(n, x0 + x, y0 + y);
    x += n.w + GAP_X;
    rowH = Math.max(rowH, n.h);
  }
}

const bottom = (nodes: Node[]) => nodes.reduce((m, n) => Math.max(m, n.y + n.h), 0);
const touching = (a: Node, b: Node, pad: number) =>
  a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;


/**
 * Reshapes one box into a landscape block: its cards are dealt into columns, each card going under the
 * shortest column so a tall picture beside short notes leaves no gaps. The box then fits what is in it.
 * Left alone when a card in it is pinned, or when wires run between its cards (their own order wins).
 */
function reflowBox(doc: FieldDocument, box: Box, includePinned: boolean, columns?: number): void {
  const members = doc.cards.filter((c) => c.boxId === box.id);
  if (members.length < 2) return;
  if (!includePinned && members.some((m) => m.meta?.pinned)) return;
  const ids = new Set(members.map((m) => m.id));
  if (doc.wires.some((w) => ids.has(w.fromId) && ids.has(w.toId))) return;
  const padX = 26, padTop = 50, padBottom = 28, gapX = 44, gapY = 36;
  const ordered = [...members].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  const k = Math.max(1, Math.min(members.length, columns ?? Math.round(Math.sqrt(members.length * 1.6))));
  const colW = new Array<number>(k).fill(0), colH = new Array<number>(k).fill(0), at = new Map<string, [number, number]>();
  for (const m of ordered) {
    const sz = cardSize(m);
    let c = 0;
    for (let i = 1; i < k; i++) if (colH[i]! < colH[c]!) c = i;
    at.set(m.id, [c, colH[c]!]);
    colW[c] = Math.max(colW[c]!, sz.w);
    colH[c]! += sz.h + gapY;
  }
  const colX: number[] = [];
  colW.reduce((x, w, i) => { colX[i] = x; return x + w + gapX; }, padX);
  for (const m of ordered) { const [c, y] = at.get(m.id)!; m.x = Math.round(box.x + colX[c]!); m.y = Math.round(box.y + padTop + y); }
  box.w = Math.round(padX * 2 + colW.reduce((a, b) => a + b, 0) + gapX * (k - 1));
  box.h = Math.round(padTop + padBottom + Math.max(...colH) - gapY);
}

function radial(nodes: Node[], centerId?: string): void {
  const hub = nodes.find((n) => n.id === centerId) ?? nodes[0]!;
  const ring = nodes.filter((n) => n !== hub);
  let r = Math.max(hub.w, hub.h) / 2 + Math.max(...ring.map((n) => Math.max(n.w, n.h) / 2)) + 120;
  for (let i = 0; i < 80; i++, r *= 1.1) {
    move(hub, -hub.w / 2, -hub.h / 2);
    ring.forEach((n, k) => { // clockwise from the top left; a little wider than tall, like a screen
      const a = -0.75 * Math.PI + (2 * Math.PI * k) / ring.length;
      move(n, Math.round(Math.cos(a) * r * 1.35 - n.w / 2), Math.round(Math.sin(a) * r - n.h / 2));
    });
    if (!nodes.some((a, i2) => nodes.slice(i2 + 1).some((b) => touching(a, b, 40)))) return;
  }
}

export function applyLayout(
  doc: FieldDocument,
  form: LayoutForm,
  opts: LayoutOptions = {},
): { doc: FieldDocument; moved: number; form: LayoutForm; note?: string } {
  if (form === "flow") { autoLayoutField(doc); return { doc, moved: doc.cards.length + doc.boxes.length, form }; }
  packAndFitBoxes(doc, true); // box sizes become exact before anything is placed round them
  for (const box of doc.boxes) reflowBox(doc, box, !!opts.includePinned, opts.boxColumns); // and every box becomes a landscape block
  const nodes = nodesOf(doc, !!opts.includePinned);
  // keep each box's size current after packing
  for (const n of nodes) if (n.box) { n.w = n.box.w; n.h = n.box.h; }
  if (nodes.length === 0) return { doc, moved: 0, form };
  const ordered = inReadingOrder(nodes, opts.order);

  // A ring spreads its members over a very large area; it only reads well for a few compact themes.
  let used: LayoutForm = form, note: string | undefined;
  if (form === "radial" && (ordered.length < 4 || ordered.length > 12 || ordered.some((n) => n.w > 1300 || n.h > 1300))) {
    used = "grid"; note = "radial needs 4 to 12 compact boxes (none over about 1300px); laid out as grid instead.";
  }
  if (used === "radial") radial(ordered, opts.center);
  else if (form === "row") shelf(ordered, 7000);
  else if (form === "columns" && ordered.some((n) => n.kind === "box")) {
    const boxes = ordered.filter((n) => n.kind === "box"), loose = ordered.filter((n) => n.kind === "card");
    const width = boxes.reduce((s, n) => s + n.w + GAP_X, -GAP_X);
    shelf(loose, Math.max(width, 1200));
    shelf(boxes, boxes.length > 8 ? 6400 : Infinity, 0, loose.length ? bottom(loose) + GAP_Y : 0);
  } else { // grid, and what radial or columns fall back to
    const area = ordered.reduce((s, n) => s + (n.w + GAP_X) * (n.h + GAP_Y), 0);
    shelf(ordered, Math.max(...ordered.map((n) => n.w), Math.sqrt(area * 1.6)));
  }

  // the whole arrangement starts at the same corner the engine's own relayout uses
  const minX = Math.min(...ordered.map((n) => n.x)), minY = Math.min(...ordered.map((n) => n.y));
  for (const n of ordered) move(n, n.x - minX + ORIGIN, n.y - minY + ORIGIN);
  resolveFieldOverlaps(doc);
  syncBoxMembership(doc);
  return { doc, moved: ordered.length, form: used, note };
}

// ------------------------------------------------------------------ review

export interface LayoutReview {
  metrics: {
    cards: number; boxes: number; wires: number; looseCards: number;
    width: number; height: number; aspect: number; overlaps: number; emptiness: number;
  };
  problems: string[];
  recommend: Array<{ form: LayoutForm; score: number; why: string }>;
}

export function reviewLayout(doc: FieldDocument): LayoutReview {
  const boxIds = new Set(doc.boxes.map((b) => b.id));
  const rect = (id: string) => {
    const b = doc.boxes.find((x) => x.id === id);
    if (b) return { x: b.x, y: b.y, w: b.w, h: b.h };
    const c = doc.cards.find((x) => x.id === id);
    return c ? { x: c.x, y: c.y, ...cardSize(c) } : null;
  };
  const nodes = nodesOf(doc, true);
  const loose = doc.cards.filter((c) => !c.boxId || !boxIds.has(c.boxId));
  const all = [...doc.boxes.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })), ...doc.cards.map((c) => ({ x: c.x, y: c.y, ...cardSize(c) }))];
  const minX = Math.min(...all.map((r) => r.x)), maxX = Math.max(...all.map((r) => r.x + r.w));
  const minY = Math.min(...all.map((r) => r.y)), maxY = Math.max(...all.map((r) => r.y + r.h));
  const width = all.length ? Math.round(maxX - minX) : 0, height = all.length ? Math.round(maxY - minY) : 0;
  const used = nodes.reduce((s, n) => s + n.w * n.h, 0);
  const emptiness = used ? Math.round((width * height) / used) : 0;
  let overlaps = 0;
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) if (touching(nodes[i]!, nodes[j]!, 0)) overlaps++;

  const problems: string[] = [];
  const aspect = width ? Math.round((height / width) * 10) / 10 : 0;
  if (nodes.length >= 5 && (aspect > 2.5 || aspect < 0.4)) problems.push(`It is a strip: ${width}×${height}px. A Field should fit about one and a half screens each way; use grid.`);
  if (emptiness > 12) problems.push(`Mostly empty space: the Field covers ${emptiness}× the area of what is on it. Repack with applyLayout.`);
  if (overlaps) problems.push(`${overlaps} things overlap. Run a layout, or field_tidy.`);
  for (const b of doc.boxes) {
    const n = doc.cards.filter((c) => c.boxId === b.id).length;
    if (n > 9) problems.push(`Box "${b.title}" holds ${n} cards. Past about nine, split it by theme into two boxes.`);
    if (n === 0) problems.push(`Box "${b.title}" is empty.`);
    else if (n >= 3 && b.h > b.w * 1.5) problems.push(`Box "${b.title}" is tall and narrow (${Math.round(b.w)}x${Math.round(b.h)}px, ${n} cards). field_layout reflows every box into a landscape block.`);
    else if (b.h > 1800) problems.push(`Box "${b.title}" is ${Math.round(b.h)}px tall. Fewer cards per box, or split it by theme.`);
  }
  if (loose.length > 6) problems.push(`${loose.length} cards sit outside any box. Group the related ones in boxes with short titles.`);
  const centre = (r: { x: number; y: number; w: number; h: number }) => [r.x + r.w / 2, r.y + r.h / 2] as const;
  for (const c of doc.cards) {
    if (!["agent", "chat"].includes(parseCard(c.text).kind)) continue;
    const mine = rect(c.id)!;
    const near = [...doc.wires.filter((w) => w.toId === c.id).map((w) => rect(w.fromId)), c.boxId ? rect(c.boxId) : null].filter((r): r is NonNullable<typeof r> => !!r);
    if (!near.length) continue;
    const [ax, ay] = centre(mine);
    const d = Math.min(...near.map((r) => { const [bx, by] = centre(r); return Math.hypot(ax - bx, ay - by); }));
    if (d > 2200) problems.push(`The AI card "${(c.text.split("\n")[0] ?? "").slice(0, 40)}" is ${Math.round(d)}px from what it reads. Put it beside its inputs.`);
  }

  // which form suits it
  const titles = doc.boxes.map((b) => b.title.toLowerCase());
  const hits = (re: RegExp) => titles.filter((t) => re.test(t)).length;
  // a process is a chain: Tinks that pass answers on, three or more links deep. A hub with many
  // lines out to its notes is not one.
  const next = new Map<string, string[]>();
  for (const w of doc.wires) if (w.kind !== "loop") next.set(w.fromId, [...(next.get(w.fromId) ?? []), w.toId]);
  const depth = (id: string, seen: Set<string>): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    const d = Math.max(0, ...(next.get(id) ?? []).map((t) => 1 + depth(t, seen)));
    seen.delete(id);
    return d;
  };
  const chain = Math.max(0, ...[...next.keys()].map((id) => depth(id, new Set())));
  const spokes = Math.max(0, ...[...next.values()].map((t) => t.length));
  const boxHeights = doc.boxes.map((b) => b.h).sort((a, b) => a - b), medianH = boxHeights[Math.floor(boxHeights.length / 2)] ?? 0;
  const score: Record<LayoutForm, { s: number; why: string }> = {
    grid: { s: 1, why: "A neutral default: boxes read left to right, then down." },
    columns: { s: 0, why: "" }, row: { s: 0, why: "" }, radial: { s: 0, why: "" }, flow: { s: 0, why: "" },
  };
  if (chain >= 3) score.flow = { s: 3, why: `Wires chain ${chain} links deep: it is a process, so lay it out as one, left to right.` };
  if (hits(/to ?do|doing|done|backlog|in progress|review|blocked|next|now|later|ideas?$/) >= 2) score.columns = { s: 3, why: "Box titles read as statuses (to do, doing, done): one column each." };
  if (hits(/step|stage|phase|week|day|month|q[1-4]|episode|chapter|part \d|^\d/) >= 3) score.row = { s: 3, why: "Box titles are an ordered sequence (steps, phases, weeks): lay them out in a row." };
  const titleCard = loose.some((c) => /^\*\*[^*]+\*\*/.test(c.text)) || spokes >= 3;
  if (doc.boxes.length >= 4 && doc.boxes.length <= 12 && medianH <= 900 && chain < 3 && titleCard) score.radial = { s: 2, why: "A title card with several themes round it and no process between them: a mind map, title in the middle." };
  const recommend = (Object.entries(score) as Array<[LayoutForm, { s: number; why: string }]>)
    .filter(([, v]) => v.s > 0).sort((a, b) => b[1].s - a[1].s).map(([form, v]) => ({ form, score: v.s, why: v.why }));

  return { metrics: { cards: doc.cards.length, boxes: doc.boxes.length, wires: doc.wires.length, looseCards: loose.length, width, height, aspect, overlaps, emptiness }, problems, recommend };
}
