import {
  DEFAULT_AGENT_W,
  DEFAULT_CARD_W,
  DEFAULT_CHAT_W,
} from "../constants.js";
import { parseCard } from "../engine/parser.js";
import { PURE_PORTAL_RE } from "./wave2-cards.js";
import {
  boundsOf,
  chooseWireSides,
  cubicControls,
  obstacleKey,
  pad,
  polylineHitsRect,
  portOnSide,
  routeWire,
  sideNormalOf,
  spreadOffsets,
  WIRE_CLEARANCE,
  type Obstacle,
  type RouteResult,
} from "./wire-route.js";
import type {
  Box,
  Card,
  EnrichedFieldSnapshot,
  FieldDocument,
  FieldSyncDelta,
  Wire,
  WireKind,
  WireSide,
} from "../types.js";

export type { FieldSyncDelta };

export const COLLAPSED_BOX_W = 280;
export const COLLAPSED_BOX_H = 88;

/** Card id -> the width its longest word needs (render.ts measures it), so a Tink always holds its words. */
export const wordFit = new Map<string, number>();
/** A Tink's width: its own, or wider for its longest word (up to 640 px; past that the word breaks). */
export function effectiveCardWidth(card: Card, kind?: string): number {
  const w = baseWidth(card, kind), f = wordFit.get(card.id);
  return f && f > w ? Math.min(f, Math.max(w, 640)) : w;
}
function baseWidth(card: Card, kind?: string): number {
  const rawW = card.w || DEFAULT_CARD_W;
  if (!card.meta?.userResized && rawW < 360) {
    let k = kind;
    if (!k) {
      const t = card.text;
      // Fast O(1) prefix gate: only slash-command Tinks can be agent or chat!
      if (t && (t.charCodeAt(0) === 47 || (t.charCodeAt(0) <= 32 && /^\s*\//.test(t)))) {
        k = parseCard(t).kind;
      } else {
        k = "idea";
      }
    }
    if (k === "agent" && rawW <= DEFAULT_CARD_W) {
      return DEFAULT_AGENT_W;
    }
    if (k === "chat" && rawW < 360) {
      return DEFAULT_CHAT_W;
    }
    if (k === "data" && rawW < 320) {
      return 320;
    }
    if (k === "idea" && rawW <= DEFAULT_CARD_W + 32) {
      const atts = card.meta?.attachments;
      if (atts && atts.length > 0) {
        for (let i = 0; i < atts.length; i++) {
          const a = atts[i];
          const nm = a.originalName || a.name;
          if (a.mimeType === "application/pdf" || /\.pdf$/i.test(nm)) return Math.max(rawW, 420);
          if (/\.(?:pptx|docx|key|pages)$/i.test(nm) || /officedocument\.(?:wordprocessingml|presentationml)/i.test(a.mimeType)) return Math.max(rawW, 410);
          if (a.kind === "video") return Math.max(rawW, 384);
          if (a.kind === "audio") return Math.max(rawW, 330);
          if (a.kind === "model3d" || /\.(?:glb|gltf|stl)$/i.test(nm) || /^model\/(?:gltf|stl)/i.test(a.mimeType)) return Math.max(rawW, 320);
          if (a.kind === "document" && a.textExcerpt) return Math.max(rawW, 340);
        }
      }
      if (card.meta?.appleNote) return Math.max(rawW, 340);
      const unfurls = card.meta?.unfurls;
      if (unfurls) {
        for (const u of Object.values(unfurls)) {
          if (u.kind === "pdf" || u.mimeType === "application/pdf" || /\.pdf(?:[?#]|$)/i.test(u.url)) {
            return Math.max(rawW, 420);
          }
          if (u.kind === "citation" || u.kind === "github") return Math.max(rawW, 396);
          if (u.kind === "social") return Math.max(rawW, 360);
          if (u.kind === "embed_audio" || u.kind === "map" || u.kind === "apple_note") return Math.max(rawW, 340);
          if (u.kind === "video") return Math.max(rawW, 384);
          if (/(?:youtu\.?be|youtube\.com|vimeo\.com|loom\.com)/i.test(u.url)) {
            return Math.max(rawW, /\/shorts\//i.test(u.url) ? 260 : 384);
          }
        }
      }
      const t = card.text;
      if (t && /^\s*\/(?:browser|preview|site|iframe)(?:\s|\[|$)/i.test(t)) {
        return Math.max(rawW, 520);
      }
      if (t && PURE_PORTAL_RE.test(t.trim())) {
        return Math.max(rawW, 260);
      }
      if (t && /^\s*\/(?:notes|applenotes|applenote|anote)(?:\s|$)/i.test(t)) {
        return Math.max(rawW, 340);
      }
      // A line that starts with a map word. Without the m flag, so a run of line breaks is read once.
      if (t && /(?:^|[\n\r\u2028\u2029])[^\S\n\r\u2028\u2029]*(?:📍|geo:|\/(?:map|location|place|geo)\b)/i.test(t)) {
        return Math.max(rawW, 340);
      }
      if (t && (t.length > 640 || t.split("\n").length > 12)) {
        return Math.max(rawW, 360);
      }
      if (t && t.indexOf("://") !== -1) {
        if (hasPdfAddress(t)) return Math.max(rawW, 420);
        if (/icloud\.com\/notes\//i.test(t)) return Math.max(rawW, 340);
        if (/(?:youtu\.?be\/|youtube\.com\/(?:watch|shorts|embed|live)|vimeo\.com\/\d|loom\.com\/(?:share|embed)|\.(?:mp4|webm|mov|m4v|ogv)(?:[?#)\s]|$))/i.test(t)) {
          return Math.max(rawW, /\/shorts\//i.test(t) ? 260 : 384);
        }
        if (/(?:arxiv\.org\/abs\/|doi\.org\/10\.|pubmed\.ncbi\.nlm\.nih\.gov\/|github\.com\/)/i.test(t)) {
          return Math.max(rawW, 396);
        }
        if (/(?:x\.com\/|twitter\.com\/|bsky\.app\/|reddit\.com\/|tiktok\.com\/|instagram\.com\/)/i.test(t)) {
          return Math.max(rawW, 360);
        }
      }
    }
  }
  return rawW;
}

/** What /https?:\/\/\S+\.pdf(?:[?#)\s]|$)/i said, read once: that pattern read the rest of a word again
 *  from each http:// in it. Only the first address of a word need be tried: a later one sees less of it. */
function hasPdfAddress(t: string): boolean {
  for (let re = /https?:\/\/(\S*)/gi, m; (m = re.exec(t)); ) if (/.\.pdf(?:[?#)]|$)/i.test(m[1]!)) return true;
  return false;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Rect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WireCurveResult {
  d: string;
  p0: Point2D;
  p1: Point2D;
  p2: Point2D;
  p3: Point2D;
  mid: Point2D;
  /** Which way each end faces, out of the thing it is on. */
  n0: Point2D;
  n1: Point2D;
  /** The drawn path as points, when known (a routed wire, or a sampled curve). */
  pts?: Point2D[];
  /** A polyline with rounded corners that goes around other Tinks (not one cubic). */
  routed?: boolean;
  /** No clear path was found: drawn faint, under the Tinks. */
  blocked?: boolean;
}

export function evalCubicBezier(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number,
): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const mt3 = mt2 * mt;
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t3 * p3.x,
    y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t3 * p3.y,
  };
}

export function evalCubicTangent(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number,
): Point2D {
  const mt = 1 - t;
  const dx =
    3 * mt * mt * (p1.x - p0.x) +
    6 * mt * t * (p2.x - p1.x) +
    3 * t * t * (p3.x - p2.x);
  const dy =
    3 * mt * mt * (p1.y - p0.y) +
    6 * mt * t * (p2.y - p1.y) +
    3 * t * t * (p3.y - p2.y);
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

export const WIRE_SIDES: readonly WireSide[] = ["top", "right", "bottom", "left"];

export function getPortAnchor(rect: Rect2D, side: WireSide): Point2D {
  switch (side) {
    case "top":
      return { x: rect.x + rect.w / 2, y: rect.y };
    case "right":
      return { x: rect.x + rect.w, y: rect.y + rect.h / 2 };
    case "bottom":
      return { x: rect.x + rect.w / 2, y: rect.y + rect.h };
    case "left":
      return { x: rect.x, y: rect.y + rect.h / 2 };
  }
}

export function sideNormal(side: WireSide): Point2D {
  switch (side) {
    case "top":
      return { x: 0, y: -1 };
    case "right":
      return { x: 1, y: 0 };
    case "bottom":
      return { x: 0, y: 1 };
    case "left":
      return { x: -1, y: 0 };
  }
}

export function nearestPortSide(rect: Rect2D, wx: number, wy: number): WireSide {
  let best: WireSide = "right";
  let bestDistSq = Infinity;
  for (const side of WIRE_SIDES) {
    const pt = getPortAnchor(rect, side);
    const dx = wx - pt.x;
    const dy = wy - pt.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = side;
    }
  }
  return best;
}

export function computeDraftWirePath(
  p0: Point2D,
  p3: Point2D,
  fromSide: WireSide = "right",
  toSide?: WireSide,
): string {
  const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  const lead = Math.max(44, Math.min(180, dist * 0.45));
  const n0 = sideNormal(fromSide);
  const n1 = toSide ? sideNormal(toSide) : { x: -n0.x, y: -n0.y };
  const p1 = { x: p0.x + n0.x * lead, y: p0.y + n0.y * lead };
  const p2 = { x: p3.x + n1.x * lead, y: p3.y + n1.y * lead };
  return `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`;
}

/** The plain curve between two rectangles, out of the given sides (by default the sides facing each other). */
export function computeWireCurve(
  from: Rect2D,
  to: Rect2D,
  _kind: WireKind,
  fromSide?: WireSide,
  toSide?: WireSide,
): WireCurveResult {
  const auto = chooseWireSides(from, to);
  const sFrom = fromSide ?? auto.fromSide;
  const sTo = toSide ?? auto.toSide;
  const p0 = getPortAnchor(from, sFrom);
  const p3 = getPortAnchor(to, sTo);
  const n0 = sideNormal(sFrom), n1 = sideNormal(sTo);
  let { p1, p2 } = cubicControls(p0, n0, p3, n1);
  if (sFrom === sTo && Math.abs(from.x - to.x) < 1 && Math.abs(from.y - to.y) < 1 && Math.abs(from.w - to.w) < 1 && Math.abs(from.h - to.h) < 1) {
    // A wire from a Tink to itself: a loop out of one side and back in.
    p1 = { x: p0.x + n0.x * 84 + n0.y * 58, y: p0.y + n0.y * 84 - n0.x * 58 };
    p2 = { x: p3.x + n0.x * 84 - n0.y * 58, y: p3.y + n0.y * 84 + n0.x * 58 };
  }
  return { d: `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`, p0, p1, p2, p3, mid: evalCubicBezier(p0, p1, p2, p3, 0.5), n0, n1 };
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  let t = ((px - ax) * vx + (py - ay) * vy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = ax + t * vx;
  const projY = ay + t * vy;
  const dx = px - projX;
  const dy = py - projY;
  return dx * dx + dy * dy;
}

const CELL_SIZE = 512;
const CELL_BIAS = 0x400000; // 4,194,304 cells (~2.1B px offset)
const CELL_STRIDE = 0x800000; // 8,388,608

function makeCellKey(cx: number, cy: number): number {
  return (cx + CELL_BIAS) * CELL_STRIDE + (cy + CELL_BIAS);
}

/**
 * A thing that would cover more cells than this (a long wire, a big box) is kept under one key of
 * its own, WIDE, which every query reads whole. Coordinates reach 10,000,000, so one wire may cross
 * a billion cells: put in each, or looked for in each, it froze the page. Cell keys are never
 * negative, so WIDE is never a cell.
 */
const MAX_ITEM_CELLS = 64;

interface WirePort {
  side: WireSide;
  x: number;
  y: number;
}

/** A box's header text, which wires keep clear of: its title on the left, its count and × on the right. */
function boxLabelRects(box: Box): Obstacle[] {
  const H = 30;
  const tw = Math.min(box.w, 22 + (box.title || "Box").length * 7.4);
  const out: Obstacle[] = [{ id: box.id, x: box.x, y: box.y, w: tw, h: H }];
  const mw = Math.min(box.w - tw, 84);
  if (mw > 0) out.push({ id: box.id, x: box.x + box.w - mw, y: box.y, w: mw, h: H });
  return out;
}
const WIDE = -1;

export class ClientSpatialIndex {
  public readonly cardById = new Map<string, Card>();
  public readonly boxById = new Map<string, Box>();
  public readonly wireById = new Map<string, Wire>();
  public readonly wiresByNodeId = new Map<string, Set<string>>();
  public readonly membersByBoxId = new Map<string, Set<string>>();
  public readonly cardRectById = new Map<string, Rect2D>();
  public readonly wireCurveById = new Map<string, WireCurveResult>();
  public readonly wireBoundsById = new Map<string, Rect2D>();
  private readonly collapsedBoxIds = new Set<string>();

  private readonly cardOrder = new Map<string, number>();
  private readonly cardCells = new Map<number, Set<string>>();
  private readonly cardCellKeys = new Map<string, number[]>();
  private readonly boxCells = new Map<number, Set<string>>();
  private readonly boxCellKeys = new Map<string, number[]>();
  private readonly wireCells = new Map<number, Set<string>>();
  private readonly wireCellKeys = new Map<string, number[]>();

  // Wire routing (wire-route.ts). A wire's geometry is first a plain curve between its ports; it is
  // routed around other Tinks when it is about to be drawn (ensureRoutes), and routed again only when
  // one of its ends, its ports, or an obstacle it bends around or now crosses, changes.
  private readonly validRoutes = new Set<string>();
  private readonly wireBlockers = new Map<string, string[]>();
  private readonly bentAround = new Map<string, Set<string>>();
  private readonly portLayouts = new Map<string, Map<string, WirePort>>();
  private readonly changedWires = new Set<string>();
  /** Kept through rebuild(): each wire's last route and exactly what it was made from. */
  private readonly routeCache = new Map<string, { ends: string; region: Rect2D; obs: string; result: RouteResult }>();
  /** Counters for tests and measurement: routes worked out, routes reused from the cache, time spent. */
  public readonly routeStats = { routed: 0, reused: 0, ms: 0 };

  private bounds: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
  private boundsDirty = true;
  private nextOrder = 1;

  public clear(): void {
    this.cardById.clear();
    this.boxById.clear();
    this.wireById.clear();
    this.wiresByNodeId.clear();
    this.membersByBoxId.clear();
    this.cardRectById.clear();
    this.wireCurveById.clear();
    this.wireBoundsById.clear();
    this.collapsedBoxIds.clear();
    this.cardOrder.clear();
    this.cardCells.clear();
    this.cardCellKeys.clear();
    this.boxCells.clear();
    this.boxCellKeys.clear();
    this.wireCells.clear();
    this.wireCellKeys.clear();
    this.validRoutes.clear();
    this.wireBlockers.clear();
    this.bentAround.clear();
    this.portLayouts.clear();
    this.changedWires.clear();
    this.bounds = null;
    this.boundsDirty = true;
    this.nextOrder = 1;
  }

  public rebuild(doc: FieldDocument, measuredHeights?: Map<string, number>): void {
    this.clear();

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const box of doc.boxes) {
      this.boxById.set(box.id, box);
      if (box.collapsed) this.collapsedBoxIds.add(box.id);
      this.insertGridItem(this.boxCells, this.boxCellKeys, box.id, box.x, box.y, box.w, box.h);
      if (box.x < minX) minX = box.x;
      if (box.y < minY) minY = box.y;
      if (box.x + box.w > maxX) maxX = box.x + box.w;
      if (box.y + box.h > maxY) maxY = box.y + box.h;
    }

    for (let i = 0; i < doc.cards.length; i++) {
      const card = doc.cards[i];
      const h = measuredHeights?.get(card.id) || (card.meta?.userResizedH ? card.h : 0) || card.h || 98;
      this.cardById.set(card.id, card);
      this.cardOrder.set(card.id, this.nextOrder++);
      const rect: Rect2D = { x: card.x, y: card.y, w: effectiveCardWidth(card), h };
      this.cardRectById.set(card.id, rect);
      this.insertGridItem(this.cardCells, this.cardCellKeys, card.id, rect.x, rect.y, rect.w, rect.h);

      if (card.boxId) {
        let members = this.membersByBoxId.get(card.boxId);
        if (!members) {
          members = new Set<string>();
          this.membersByBoxId.set(card.boxId, members);
        }
        members.add(card.id);
      }

      if (!(card.boxId && this.boxById.get(card.boxId)?.collapsed)) {
        if (rect.x < minX) minX = rect.x;
        if (rect.y < minY) minY = rect.y;
        if (rect.x + rect.w > maxX) maxX = rect.x + rect.w;
        if (rect.y + rect.h > maxY) maxY = rect.y + rect.h;
      }
    }

    for (const wire of doc.wires) {
      this.wireById.set(wire.id, wire);
      this.addIncident(wire.fromId, wire.id);
      this.addIncident(wire.toId, wire.id);
    }
    for (const wire of doc.wires) this.provisional(wire);
    if (this.routeCache.size > this.wireById.size) {
      for (const id of this.routeCache.keys()) if (!this.wireById.has(id)) this.routeCache.delete(id);
    }

    this.bounds =
      minX !== Infinity ? { minX, minY, maxX, maxY } : null;
    this.boundsDirty = false;
  }

  public applyDelta(
    snapshot: EnrichedFieldSnapshot,
    delta: FieldSyncDelta,
    measuredHeights?: Map<string, number>,
  ): void {
    const doc = snapshot.doc;
    doc.revision = delta.revision;
    if (delta.autoDispatchPaused !== undefined) {
      doc.autoDispatchPaused = delta.autoDispatchPaused;
    }
    if (delta.defaults !== undefined) {
      doc.defaults = delta.defaults;
    }
    if (delta.anchorTinkId !== undefined) {
      if (delta.anchorTinkId) doc.anchorTinkId = delta.anchorTinkId;
      else delete doc.anchorTinkId;
    }
    if (delta.backdrop !== undefined) {
      if (delta.backdrop) doc.backdrop = delta.backdrop;
      else delete doc.backdrop;
    }
    if (delta.activeDispatches !== undefined) {
      snapshot.activeDispatches = delta.activeDispatches;
    }
    if (delta.presence !== undefined) {
      snapshot.presence = delta.presence;
    }
    if (delta.fields !== undefined) {
      snapshot.fields = delta.fields;
    }
    if (delta.title !== undefined) {
      if (delta.title) doc.title = delta.title;
      else delete doc.title;
    }
    if (delta.updatedStrokes || delta.deletedStrokeIds) {
      const gone = new Set(delta.deletedStrokeIds ?? []);
      const next = new Map((delta.updatedStrokes ?? []).map((s) => [s.id, s]));
      const strokes = (doc.strokes ?? []).filter((s) => !gone.has(s.id)).map((s) => {
        const n = next.get(s.id);
        next.delete(s.id);
        return n ?? s;
      });
      strokes.push(...next.values());
      if (strokes.length) doc.strokes = strokes;
      else delete doc.strokes;
    }

    const touchedNodeIds = new Set<string>();
    // 1. Deleted cards
    if (delta.deletedCardIds && delta.deletedCardIds.length > 0) {
      const delSet = new Set(delta.deletedCardIds);
      doc.cards = doc.cards.filter((c) => !delSet.has(c.id));
      for (const id of delta.deletedCardIds) {
        const old = this.cardById.get(id);
        if (old?.boxId) this.membersByBoxId.get(old.boxId)?.delete(id);
        this.cardById.delete(id);
        this.cardOrder.delete(id);
        this.cardRectById.delete(id);
        this.removeGridItem(this.cardCells, this.cardCellKeys, id);
        touchedNodeIds.add(id);
        delete snapshot.parsed[id];
        delete snapshot.cardTrust[id];
        measuredHeights?.delete(id);
      }
      this.boundsDirty = true;
    }

    // 2. Deleted boxes
    if (delta.deletedBoxIds && delta.deletedBoxIds.length > 0) {
      const delSet = new Set(delta.deletedBoxIds);
      doc.boxes = doc.boxes.filter((b) => !delSet.has(b.id));
      for (const id of delta.deletedBoxIds) {
        this.boxById.delete(id);
        this.collapsedBoxIds.delete(id);
        this.membersByBoxId.delete(id);
        this.removeGridItem(this.boxCells, this.boxCellKeys, id);
        touchedNodeIds.add(id);
      }
      this.boundsDirty = true;
    }

    // 3. Deleted wires
    if (delta.deletedWireIds && delta.deletedWireIds.length > 0) {
      const delSet = new Set(delta.deletedWireIds);
      doc.wires = doc.wires.filter((w) => !delSet.has(w.id));
      for (const id of delta.deletedWireIds) {
        this.removeWire(id);
        delete snapshot.wireTrust[id];
      }
    }

    // 4. Updated / inserted boxes
    const collapseToggledBoxes: Box[] = [];
    if (delta.updatedBoxes && delta.updatedBoxes.length > 0) {
      for (const box of delta.updatedBoxes) {
        const existing = this.boxById.get(box.id);
        if (existing) {
          const prevCollapsed = Boolean(existing.collapsed);
          Object.assign(existing, box);
          if (box.collapsed === undefined) delete existing.collapsed;
          if (box.expandedW === undefined) delete existing.expandedW;
          if (box.expandedH === undefined) delete existing.expandedH;
          if (box.border === undefined) delete existing.border;
          if (existing.collapsed) this.collapsedBoxIds.add(existing.id);
          else this.collapsedBoxIds.delete(existing.id);
          this.removeGridItem(this.boxCells, this.boxCellKeys, box.id);
          this.insertGridItem(this.boxCells, this.boxCellKeys, box.id, existing.x, existing.y, existing.w, existing.h);
          if (Boolean(existing.collapsed) !== prevCollapsed) collapseToggledBoxes.push(existing);
        } else {
          doc.boxes.push(box);
          this.boxById.set(box.id, box);
          if (box.collapsed) this.collapsedBoxIds.add(box.id);
          this.insertGridItem(this.boxCells, this.boxCellKeys, box.id, box.x, box.y, box.w, box.h);
          if (box.collapsed) collapseToggledBoxes.push(box);
        }
        touchedNodeIds.add(box.id);
      }
      this.boundsDirty = true;
    }

    // 5. Updated / inserted cards
    if (delta.updatedCards && delta.updatedCards.length > 0) {
      for (const card of delta.updatedCards) {
        const existing = this.cardById.get(card.id);
        const oldBoxId = existing?.boxId ?? null;
        if (existing) {
          Object.assign(existing, card);
          if (oldBoxId !== existing.boxId) {
            if (oldBoxId) this.membersByBoxId.get(oldBoxId)?.delete(existing.id);
            if (existing.boxId) {
              let set = this.membersByBoxId.get(existing.boxId);
              if (!set) {
                set = new Set<string>();
                this.membersByBoxId.set(existing.boxId, set);
              }
              set.add(existing.id);
            }
          }
          const h = measuredHeights?.get(existing.id) || existing.h || 98;
          if (!this.updateCardGridOnly(existing, h)) continue;
        } else {
          doc.cards.push(card);
          this.cardById.set(card.id, card);
          this.cardOrder.set(card.id, this.nextOrder++);
          const h = measuredHeights?.get(card.id) || card.h || 98;
          this.updateCardGridOnly(card, h);
          if (card.boxId) {
            let set = this.membersByBoxId.get(card.boxId);
            if (!set) {
              set = new Set<string>();
              this.membersByBoxId.set(card.boxId, set);
            }
            set.add(card.id);
          }
        }
        touchedNodeIds.add(card.id);
      }
      this.boundsDirty = true;
    }

    // 6. Updated / inserted wires
    if (delta.updatedWires && delta.updatedWires.length > 0) {
      for (const wire of delta.updatedWires) {
        const existing = this.wireById.get(wire.id);
        if (existing) {
          this.removeWire(wire.id);
          Object.assign(existing, wire);
          this.indexWire(existing);
        } else {
          doc.wires.push(wire);
          this.indexWire(wire);
        }
      }
    }

    // Wires on, or near, any moved/resized/added/removed card or box
    for (const box of collapseToggledBoxes) this.updateBoxCollapse(box);
    for (const nodeId of touchedNodeIds) this.nodeChanged(nodeId);

    // 7. Parsed & Trust deltas
    if (delta.parsedDelta) {
      for (const [id, p] of Object.entries(delta.parsedDelta)) {
        snapshot.parsed[id] = p;
      }
    }
    if (delta.cardTrustDelta) {
      for (const [id, t] of Object.entries(delta.cardTrustDelta)) {
        snapshot.cardTrust[id] = t;
      }
    }
    if (delta.wireTrustDelta) {
      for (const [id, t] of Object.entries(delta.wireTrustDelta)) {
        snapshot.wireTrust[id] = t;
      }
    }
  }

  public updateCardPosition(card: Card, h: number): void {
    this.cardById.set(card.id, card);
    if (this.updateCardGridOnly(card, h)) this.nodeChanged(card.id);
    this.boundsDirty = true;
  }

  public updateBoxPosition(
    box: Box,
    movedMembers: Card[],
    measuredHeights?: Map<string, number>,
  ): void {
    this.boxById.set(box.id, box);
    this.removeGridItem(this.boxCells, this.boxCellKeys, box.id);
    this.insertGridItem(this.boxCells, this.boxCellKeys, box.id, box.x, box.y, box.w, box.h);

    this.nodeChanged(box.id);
    for (const mc of movedMembers) {
      const h = measuredHeights?.get(mc.id) || mc.h || 98;
      if (this.updateCardGridOnly(mc, h)) this.nodeChanged(mc.id);
    }
    this.boundsDirty = true;
  }

  public getIncidentWires(nodeId: string): Wire[] {
    const ids = this.wiresByNodeId.get(nodeId);
    if (!ids || ids.size === 0) return [];
    const out: Wire[] = [];
    for (const wId of ids) {
      const w = this.wireById.get(wId);
      if (w) out.push(w);
    }
    return out;
  }

  public getNodeRect(id: string): Rect2D | null {
    const cr = this.cardRectById.get(id);
    if (cr) return cr;
    const b = this.boxById.get(id);
    if (b) return { x: b.x, y: b.y, w: b.w, h: b.h };
    return null;
  }

  public collapsedBoxOfCard(cardId: string): Box | null {
    if (this.collapsedBoxIds.size === 0) return null;
    const c = this.cardById.get(cardId);
    if (!c || !c.boxId || !this.collapsedBoxIds.has(c.boxId)) return null;
    return this.boxById.get(c.boxId) ?? null;
  }

  public resolveVisibleNodeId(nodeId: string): string {
    if (this.collapsedBoxIds.size === 0) return nodeId;
    const cb = this.collapsedBoxOfCard(nodeId);
    return cb ? cb.id : nodeId;
  }

  public isWireHiddenByCollapse(wire: Pick<Wire, "fromId" | "toId">): boolean {
    if (this.collapsedBoxIds.size === 0) return false;
    const a = this.resolveVisibleNodeId(wire.fromId);
    const b = this.resolveVisibleNodeId(wire.toId);
    return a === b && this.collapsedBoxIds.has(a);
  }

  public updateBoxCollapse(box: Box): void {
    this.boxById.set(box.id, box);
    if (box.collapsed) this.collapsedBoxIds.add(box.id);
    else this.collapsedBoxIds.delete(box.id);
    this.removeGridItem(this.boxCells, this.boxCellKeys, box.id);
    this.insertGridItem(this.boxCells, this.boxCellKeys, box.id, box.x, box.y, box.w, box.h);

    const touched = new Set<string>();
    const neighbours = new Set<string>();
    const allNodes = new Set<string>([box.id]);
    const mems = this.membersByBoxId.get(box.id);
    if (mems) for (const mId of mems) allNodes.add(mId);

    for (const nid of allNodes) {
      this.portLayouts.delete(nid);
      const inc = this.wiresByNodeId.get(nid);
      if (inc) {
        for (const wId of inc) {
          touched.add(wId);
          const w = this.wireById.get(wId);
          if (w) {
            neighbours.add(this.resolveVisibleNodeId(w.fromId));
            neighbours.add(this.resolveVisibleNodeId(w.toId));
          }
        }
      }
      const around = this.bentAround.get(nid);
      if (around) for (const wId of around) this.invalidateRoute(wId);
      for (const r of this.obstacleRectsOf(nid)) this.invalidateCrossing(nid, pad(r, WIRE_CLEARANCE));
    }
    for (const nid of allNodes) neighbours.delete(nid);
    for (const n of neighbours) this.refreshPorts(n, touched);
    this.endsMoved(touched);
    this.boundsDirty = true;
  }

  public getBounds(): { minX: number; minY: number; maxX: number; maxY: number } | null {
    if (!this.boundsDirty) return this.bounds;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const [id, r] of this.cardRectById.entries()) {
      if (this.collapsedBoxOfCard(id)) continue;
      if (r.x < minX) minX = r.x;
      if (r.y < minY) minY = r.y;
      if (r.x + r.w > maxX) maxX = r.x + r.w;
      if (r.y + r.h > maxY) maxY = r.y + r.h;
    }
    for (const b of this.boxById.values()) {
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.w > maxX) maxX = b.x + b.w;
      if (b.y + b.h > maxY) maxY = b.y + b.h;
    }

    this.bounds = minX !== Infinity ? { minX, minY, maxX, maxY } : null;
    this.boundsDirty = false;
    return this.bounds;
  }

  public queryViewport(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
  ): { boxes: Box[]; cards: Card[]; wires: Wire[] } {
    const cx0 = Math.floor(minX / CELL_SIZE);
    const cy0 = Math.floor(minY / CELL_SIZE);
    const cx1 = Math.floor(maxX / CELL_SIZE);
    const cy1 = Math.floor(maxY / CELL_SIZE);
    const cellCount = (cx1 - cx0 + 1) * (cy1 - cy0 + 1);

    const boxes: Box[] = [];
    const cards: Card[] = [];
    const wires: Wire[] = [];

    // Galaxy zoom fast path: when the viewport covers more cells than there are things (or more
    // than 1500), one pass over the things costs less than looking in every cell.
    if (cellCount > 1500 || cellCount > this.cardRectById.size + this.boxById.size + this.wireBoundsById.size) {
      for (const b of this.boxById.values()) {
        if (b.x + b.w >= minX && b.x <= maxX && b.y + b.h >= minY && b.y <= maxY) {
          boxes.push(b);
        }
      }
      for (const [id, r] of this.cardRectById.entries()) {
        if (this.collapsedBoxOfCard(id)) continue;
        if (r.x + r.w >= minX && r.x <= maxX && r.y + r.h >= minY && r.y <= maxY) {
          const c = this.cardById.get(id);
          if (c) cards.push(c);
        }
      }
      for (const [id, r] of this.wireBoundsById.entries()) {
        if (r.x + r.w >= minX && r.x <= maxX && r.y + r.h >= minY && r.y <= maxY) {
          const w = this.wireById.get(id);
          if (w) wires.push(w);
        }
      }
      return { boxes, cards, wires };
    }

    const seenBoxes = new Set<string>();
    const seenCards = new Set<string>();
    const seenWires = new Set<string>();

    const visit = (key: number): void => {
      const bSet = this.boxCells.get(key);
      if (bSet) {
        for (const id of bSet) {
          if (seenBoxes.has(id)) continue;
          seenBoxes.add(id);
          const b = this.boxById.get(id);
          if (b && b.x + b.w >= minX && b.x <= maxX && b.y + b.h >= minY && b.y <= maxY) {
            boxes.push(b);
          }
        }
      }

      const cSet = this.cardCells.get(key);
      if (cSet) {
        for (const id of cSet) {
          if (seenCards.has(id)) continue;
          seenCards.add(id);
          if (this.collapsedBoxOfCard(id)) continue;
          const r = this.cardRectById.get(id);
          if (r && r.x + r.w >= minX && r.x <= maxX && r.y + r.h >= minY && r.y <= maxY) {
            const c = this.cardById.get(id);
            if (c) cards.push(c);
          }
        }
      }

      const wSet = this.wireCells.get(key);
      if (wSet) {
        for (const id of wSet) {
          if (seenWires.has(id)) continue;
          seenWires.add(id);
          const r = this.wireBoundsById.get(id);
          if (r && r.x + r.w >= minX && r.x <= maxX && r.y + r.h >= minY && r.y <= maxY) {
            const w = this.wireById.get(id);
            if (w) wires.push(w);
          }
        }
      }
    };
    visit(WIDE);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) visit(makeCellKey(cx, cy));
    }

    return { boxes, cards, wires };
  }

  public queryNearbyRects(rect: Rect2D): Rect2D[] {
    const pad = 4;
    const minX = rect.x - pad;
    const minY = rect.y - pad;
    const maxX = rect.x + rect.w + pad;
    const maxY = rect.y + rect.h + pad;

    const cx0 = Math.floor(minX / CELL_SIZE);
    const cy0 = Math.floor(minY / CELL_SIZE);
    const cx1 = Math.floor(maxX / CELL_SIZE);
    const cy1 = Math.floor(maxY / CELL_SIZE);

    const seen = new Set<string>();
    const out: Rect2D[] = [];
    const take = (r: Rect2D | undefined): void => {
      if (r && r.x + r.w >= minX && r.x <= maxX && r.y + r.h >= minY && r.y <= maxY) {
        out.push({ x: r.x - 4, y: r.y - 4, w: r.w + 8, h: r.h + 8 });
      }
    };
    // It costs by the Tinks there are, never by the space asked about: the bounds of a wire between
    // two Tinks 20,000,000 px apart hold a billion cells, and looking in each froze the page.
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > this.cardRectById.size + this.boxById.size) {
      for (const [id, r] of this.cardRectById.entries()) {
        if (!this.collapsedBoxOfCard(id)) take(r);
      }
      for (const b of this.boxById.values()) {
        if (b.collapsed) take({ x: b.x, y: b.y, w: b.w, h: b.h });
      }
      return out;
    }
    const takeAll = (ids: Set<string> | undefined): void => {
      if (!ids) return;
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (this.collapsedBoxOfCard(id)) continue;
        take(this.cardRectById.get(id));
      }
    };
    const seenBoxes = new Set<string>();
    const takeCollapsedBoxes = (ids: Set<string> | undefined): void => {
      if (!ids) return;
      for (const id of ids) {
        if (seenBoxes.has(id)) continue;
        seenBoxes.add(id);
        const b = this.boxById.get(id);
        if (b?.collapsed) take({ x: b.x, y: b.y, w: b.w, h: b.h });
      }
    };
    takeAll(this.cardCells.get(WIDE));
    takeCollapsedBoxes(this.boxCells.get(WIDE));
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const key = makeCellKey(cx, cy);
        takeAll(this.cardCells.get(key));
        takeCollapsedBoxes(this.boxCells.get(key));
      }
    }
    return out;
  }

  public hitTestCardAt(wx: number, wy: number): Card | null {
    const key = makeCellKey(Math.floor(wx / CELL_SIZE), Math.floor(wy / CELL_SIZE));
    let best: Card | null = null;
    let bestOrder = -1;
    for (const cSet of [this.cardCells.get(key), this.cardCells.get(WIDE)]) {
      if (!cSet) continue;
      for (const id of cSet) {
        if (this.collapsedBoxOfCard(id)) continue;
        const r = this.cardRectById.get(id);
        if (!r) continue;
        if (wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h) {
          const order = this.cardOrder.get(id) ?? 0;
          if (order > bestOrder) {
            bestOrder = order;
            best = this.cardById.get(id) ?? null;
          }
        }
      }
    }
    return best;
  }

  public hitTestWireAt(wx: number, wy: number, toleranceWorld: number): Wire | null {
    const tol = Math.max(4, toleranceWorld);
    const tolSq = tol * tol;
    const minX = wx - tol;
    const minY = wy - tol;
    const maxX = wx + tol;
    const maxY = wy + tol;

    const cx0 = Math.floor(minX / CELL_SIZE);
    const cy0 = Math.floor(minY / CELL_SIZE);
    const cx1 = Math.floor(maxX / CELL_SIZE);
    const cy1 = Math.floor(maxY / CELL_SIZE);

    const seen = new Set<string>();
    let bestWire: Wire | null = null;
    let bestDistSq = tolSq;

    const keys = [WIDE];
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) keys.push(makeCellKey(cx, cy));
    }
    for (const key of keys) {
      const wSet = this.wireCells.get(key);
      if (!wSet) continue;
      for (const id of wSet) {
        if (seen.has(id)) continue;
        seen.add(id);
        const bounds = this.wireBoundsById.get(id);
        if (
          !bounds ||
          wx < bounds.x - tol ||
          wx > bounds.x + bounds.w + tol ||
          wy < bounds.y - tol ||
          wy > bounds.y + bounds.h + tol
        ) {
          continue;
        }
        const curve = this.wireCurveById.get(id);
        const wire = this.wireById.get(id);
        if (!curve || !wire) continue;

        // Badge rect hit test at curve midpoint
        const bw = 44 + tol;
        const bh = 14 + tol;
        if (Math.abs(wx - curve.mid.x) <= bw && Math.abs(wy - curve.mid.y) <= bh) {
          return wire;
        }

        // The drawn points when known, else 16 samples of the cubic.
        const pts = curve.pts;
        let prev = curve.p0;
        const steps = pts ? pts.length - 1 : 16;
        for (let s = 1; s <= steps; s++) {
          const cur = pts ? pts[s] : evalCubicBezier(curve.p0, curve.p1, curve.p2, curve.p3, s / 16);
          const dSq = pointToSegmentDistSq(wx, wy, prev.x, prev.y, cur.x, cur.y);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestWire = wire;
          }
          prev = cur;
        }
      }
    }

    return bestWire;
  }

  /** Moves a card in the grid; false when its rectangle did not change. */
  private updateCardGridOnly(card: Card, h: number): boolean {
    const rect: Rect2D = { x: card.x, y: card.y, w: effectiveCardWidth(card), h };
    const was = this.cardRectById.get(card.id);
    if (was && was.x === rect.x && was.y === rect.y && was.w === rect.w && was.h === rect.h) return false;
    this.cardRectById.set(card.id, rect);
    this.removeGridItem(this.cardCells, this.cardCellKeys, card.id);
    this.insertGridItem(this.cardCells, this.cardCellKeys, card.id, rect.x, rect.y, rect.w, rect.h);
    return true;
  }

  private indexWire(wire: Wire): void {
    this.wireById.set(wire.id, wire);
    this.addIncident(wire.fromId, wire.id);
    this.addIncident(wire.toId, wire.id);
    const touched = new Set<string>([wire.id]);
    const effFrom = this.resolveVisibleNodeId(wire.fromId);
    const effTo = this.resolveVisibleNodeId(wire.toId);
    this.refreshPorts(effFrom, touched);
    this.refreshPorts(effTo, touched);
    this.endsMoved(touched);
  }

  private removeWire(wireId: string): void {
    const w = this.wireById.get(wireId);
    if (w) {
      this.wiresByNodeId.get(w.fromId)?.delete(wireId);
      this.wiresByNodeId.get(w.toId)?.delete(wireId);
    }
    this.wireById.delete(wireId);
    this.wireCurveById.delete(wireId);
    this.wireBoundsById.delete(wireId);
    this.removeGridItem(this.wireCells, this.wireCellKeys, wireId);
    this.validRoutes.delete(wireId);
    this.changedWires.delete(wireId);
    this.routeCache.delete(wireId);
    this.setBlockers(wireId, []);
    if (w) {
      // The ends that are left on those sides close up.
      const touched = new Set<string>();
      this.refreshPorts(this.resolveVisibleNodeId(w.fromId), touched);
      this.refreshPorts(this.resolveVisibleNodeId(w.toId), touched);
      this.endsMoved(touched);
    }
  }

  /** The geometry of one wire: drawn path, bounds, and its place in the grid. */
  private setWireGeometry(wire: Wire, curve: WireCurveResult): void {
    this.removeGridItem(this.wireCells, this.wireCellKeys, wire.id);
    this.wireCurveById.set(wire.id, curve);
    const pad = 28;
    let minX: number, minY: number, maxX: number, maxY: number;
    if (curve.pts && curve.pts.length) {
      const b = boundsOf(curve.pts);
      minX = b.x - pad;
      minY = b.y - pad;
      maxX = b.x + b.w + pad;
      maxY = b.y + b.h + pad;
    } else {
      minX = Math.min(curve.p0.x, curve.p1.x, curve.p2.x, curve.p3.x) - pad;
      minY = Math.min(curve.p0.y, curve.p1.y, curve.p2.y, curve.p3.y) - pad;
      maxX = Math.max(curve.p0.x, curve.p1.x, curve.p2.x, curve.p3.x) + pad;
      maxY = Math.max(curve.p0.y, curve.p1.y, curve.p2.y, curve.p3.y) + pad;
    }
    const bounds: Rect2D = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    this.wireBoundsById.set(wire.id, bounds);
    this.insertGridItem(this.wireCells, this.wireCellKeys, wire.id, bounds.x, bounds.y, bounds.w, bounds.h);
  }

  private dropWireGeometry(wireId: string): void {
    this.removeGridItem(this.wireCells, this.wireCellKeys, wireId);
    this.wireCurveById.delete(wireId);
    this.wireBoundsById.delete(wireId);
  }

  private collectVisibleIncidentWireIds(visibleNodeId: string): Set<string> | undefined {
    const box = this.boxById.get(visibleNodeId);
    if (!box?.collapsed) return this.wiresByNodeId.get(visibleNodeId);
    const out = new Set<string>();
    const direct = this.wiresByNodeId.get(visibleNodeId);
    if (direct) for (const wId of direct) out.add(wId);
    const mems = this.membersByBoxId.get(visibleNodeId);
    if (mems) {
      for (const mId of mems) {
        const mw = this.wiresByNodeId.get(mId);
        if (mw) for (const wId of mw) out.add(wId);
      }
    }
    return out;
  }

  /**
   * Where each wire meets this node: on the side facing its other end, and when several share a side,
   * spread along it in the order of their other ends (so they do not cross on the way out). Cached.
   */
  private portLayout(nodeId: string): Map<string, WirePort> {
    let lay = this.portLayouts.get(nodeId);
    if (lay) return lay;
    lay = new Map<string, WirePort>();
    this.portLayouts.set(nodeId, lay);
    const rect = this.getNodeRect(nodeId);
    const ids = this.collectVisibleIncidentWireIds(nodeId);
    if (!rect || !ids || ids.size === 0) return lay;
    let groups: Record<WireSide, { id: string; k: number; o: string }[]> | null = null;
    for (const wId of ids) {
      const w = this.wireById.get(wId);
      if (!w || this.isWireHiddenByCollapse(w)) continue;
      const effFrom = this.resolveVisibleNodeId(w.fromId);
      const effTo = this.resolveVisibleNodeId(w.toId);
      if (effFrom === effTo) continue;
      const otherId = effFrom === nodeId ? effTo : effFrom;
      const other = this.getNodeRect(otherId);
      if (!other) continue;
      const side = chooseWireSides(rect, other).fromSide;
      const k = side === "left" || side === "right" ? other.y + other.h / 2 : other.x + other.w / 2;
      groups ??= { top: [], right: [], bottom: [], left: [] };
      groups[side].push({ id: wId, k, o: otherId });
    }
    if (!groups) return lay;
    for (const side of WIRE_SIDES) {
      const g = groups[side];
      if (g.length === 0) continue;
      g.sort((p, q) => p.k - q.k || (p.o < q.o ? -1 : p.o > q.o ? 1 : 0) || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
      const offs = spreadOffsets(g.length, side === "left" || side === "right" ? rect.h : rect.w);
      for (let i = 0; i < g.length; i++) {
        const p = portOnSide(rect, side, offs[i]);
        lay.set(g[i].id, { side, x: p.x, y: p.y });
      }
    }
    return lay;
  }

  /** Lays out a node's ports again; adds to `touched` every wire whose end on it moved. */
  private refreshPorts(nodeId: string, touched: Set<string>): void {
    const old = this.portLayouts.get(nodeId);
    this.portLayouts.delete(nodeId);
    if (!old) return;
    const next = this.portLayout(nodeId);
    for (const [wId, p] of next) {
      const o = old.get(wId);
      if (!o || o.x !== p.x || o.y !== p.y || o.side !== p.side) touched.add(wId);
    }
  }

  /** The plain curve between a wire's ports, drawn until the wire is routed. O(1) with ports cached. */
  private provisional(wire: Wire): void {
    if (this.isWireHiddenByCollapse(wire)) {
      this.dropWireGeometry(wire.id);
      this.validRoutes.add(wire.id);
      return;
    }
    if (wire.fromId === wire.toId) {
      const r = this.getNodeRect(wire.fromId);
      if (!r) return this.dropWireGeometry(wire.id);
      this.setWireGeometry(wire, computeWireCurve(r, r, wire.kind, wire.fromSide ?? "right", wire.toSide ?? wire.fromSide ?? "right"));
      this.validRoutes.add(wire.id);
      return;
    }
    const effFrom = this.resolveVisibleNodeId(wire.fromId);
    const effTo = this.resolveVisibleNodeId(wire.toId);
    const pa = this.getNodeRect(effFrom) && this.portLayout(effFrom).get(wire.id);
    const pb = this.getNodeRect(effTo) && this.portLayout(effTo).get(wire.id);
    if (!pa || !pb) return this.dropWireGeometry(wire.id);
    const n0 = sideNormalOf(pa.side), n1 = sideNormalOf(pb.side);
    const p0 = { x: pa.x, y: pa.y }, p3 = { x: pb.x, y: pb.y };
    const { p1, p2 } = cubicControls(p0, n0, p3, n1);
    this.setWireGeometry(wire, {
      d: `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`,
      p0, p1, p2, p3,
      mid: evalCubicBezier(p0, p1, p2, p3, 0.5),
      n0, n1,
    });
  }

  private endsMoved(touched: Set<string>): void {
    for (const wId of touched) {
      const w = this.wireById.get(wId);
      if (!w) continue;
      this.invalidateRoute(wId);
      this.provisional(w);
    }
  }

  private invalidateRoute(wireId: string): void {
    this.validRoutes.delete(wireId);
    this.changedWires.add(wireId);
  }

  private setBlockers(wireId: string, ids: readonly string[]): void {
    const old = this.wireBlockers.get(wireId);
    if (old) for (const id of old) this.bentAround.get(id)?.delete(wireId);
    if (ids.length === 0) {
      this.wireBlockers.delete(wireId);
      return;
    }
    this.wireBlockers.set(wireId, ids.slice());
    for (const id of ids) {
      let set = this.bentAround.get(id);
      if (!set) {
        set = new Set<string>();
        this.bentAround.set(id, set);
      }
      set.add(wireId);
    }
  }

  /**
   * A card or box moved, changed size, came or went. Its own wires get new ports (and so do the wires
   * of its neighbours whose ends shift along a side); wires that bent around it, and routed wires that
   * now cross it, are routed again when next drawn. Nothing else is touched.
   */
  private nodeChanged(id: string): void {
    const visId = this.resolveVisibleNodeId(id);
    const touched = new Set<string>();
    const neighbours = new Set<string>();
    const inc = this.collectVisibleIncidentWireIds(visId);
    if (inc) {
      for (const wId of inc) {
        touched.add(wId);
        const w = this.wireById.get(wId);
        if (w) {
          const effFrom = this.resolveVisibleNodeId(w.fromId);
          const effTo = this.resolveVisibleNodeId(w.toId);
          neighbours.add(effFrom === visId ? effTo : effFrom);
        }
      }
    }
    neighbours.delete(visId);
    neighbours.delete(id);
    this.portLayouts.delete(visId);
    this.portLayouts.delete(id);
    for (const n of neighbours) this.refreshPorts(n, touched);
    const around = this.bentAround.get(visId);
    if (around) for (const wId of around) this.invalidateRoute(wId);
    for (const r of this.obstacleRectsOf(visId)) this.invalidateCrossing(visId, pad(r, WIRE_CLEARANCE));
    this.endsMoved(touched);
  }

  /** Routed wires (not on `id`) whose drawn path runs through r. */
  private invalidateCrossing(id: string, r: Rect2D): void {
    const cx0 = Math.floor(r.x / CELL_SIZE), cy0 = Math.floor(r.y / CELL_SIZE);
    const cx1 = Math.floor((r.x + r.w) / CELL_SIZE), cy1 = Math.floor((r.y + r.h) / CELL_SIZE);
    const check = (ids: Set<string> | undefined): void => {
      if (!ids) return;
      for (const wId of ids) {
        if (!this.validRoutes.has(wId)) continue;
        const w = this.wireById.get(wId);
        if (!w || this.resolveVisibleNodeId(w.fromId) === id || this.resolveVisibleNodeId(w.toId) === id) continue;
        const b = this.wireBoundsById.get(wId);
        if (!b || b.x > r.x + r.w || b.x + b.w < r.x || b.y > r.y + r.h || b.y + b.h < r.y) continue;
        const pts = this.wireCurveById.get(wId)?.pts;
        if (pts && polylineHitsRect(pts, r)) this.invalidateRoute(wId);
      }
    };
    check(this.wireCells.get(WIDE));
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > MAX_ITEM_CELLS) {
      for (const ids of this.wireCells.values()) check(ids);
      return;
    }
    for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) check(this.wireCells.get(makeCellKey(cx, cy)));
  }

  /** What of a node a wire must keep clear of: a card's whole rectangle; a collapsed box's whole rectangle; an open box's title and count only. */
  private obstacleRectsOf(id: string): Obstacle[] {
    const r = this.cardRectById.get(id);
    if (r) return this.collapsedBoxOfCard(id) ? [] : [{ id, x: r.x, y: r.y, w: r.w, h: r.h }];
    const box = this.boxById.get(id);
    if (!box) return [];
    return box.collapsed ? [{ id: box.id, x: box.x, y: box.y, w: box.w, h: box.h }] : boxLabelRects(box);
  }

  /** Obstacles touching an area, leaving out a wire's own two ends. Costs by the things near it. */
  private obstaclesIn(area: Rect2D, skipA: string, skipB: string): Obstacle[] {
    const out: Obstacle[] = [];
    const minX = area.x, minY = area.y, maxX = area.x + area.w, maxY = area.y + area.h;
    const hit = (o: Rect2D): boolean => o.x < maxX && o.x + o.w > minX && o.y < maxY && o.y + o.h > minY;
    const cx0 = Math.floor(minX / CELL_SIZE), cy0 = Math.floor(minY / CELL_SIZE);
    const cx1 = Math.floor(maxX / CELL_SIZE), cy1 = Math.floor(maxY / CELL_SIZE);
    const many = (cx1 - cx0 + 1) * (cy1 - cy0 + 1);
    const seen = new Set<string>();
    const takeCard = (id: string): void => {
      if (id === skipA || id === skipB || seen.has(id) || this.collapsedBoxOfCard(id)) return;
      seen.add(id);
      const r = this.cardRectById.get(id);
      if (r && hit(r)) out.push({ id, x: r.x, y: r.y, w: r.w, h: r.h });
    };
    const takeBox = (id: string): void => {
      if (id === skipA || id === skipB || seen.has(id)) return;
      seen.add(id);
      const b = this.boxById.get(id);
      if (!b) return;
      if (b.collapsed) {
        if (hit(b)) out.push({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h });
      } else {
        for (const l of boxLabelRects(b)) if (hit(l)) out.push(l);
      }
    };
    if (many > this.cardRectById.size + this.boxById.size) {
      for (const id of this.cardRectById.keys()) takeCard(id);
      for (const id of this.boxById.keys()) takeBox(id);
      return out;
    }
    const visit = (key: number): void => {
      const c = this.cardCells.get(key);
      if (c) for (const id of c) takeCard(id);
      const b = this.boxCells.get(key);
      if (b) for (const id of b) takeBox(id);
    };
    visit(WIDE);
    for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) visit(makeCellKey(cx, cy));
    return out;
  }

  /**
   * Routes the given wires around the Tinks near them, where they are not routed yet (cheap when they
   * are). Call it for the wires about to be drawn; never needed for the rest.
   */
  public ensureRoutes(wires: readonly Wire[]): void {
    let t0 = -1;
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      if (this.validRoutes.has(w.id) || !this.wireById.has(w.id)) continue;
      if (t0 < 0) t0 = performance.now();
      this.routeOne(w);
    }
    if (t0 >= 0) this.routeStats.ms += performance.now() - t0;
  }

  private routeOne(w: Wire): void {
    if (this.isWireHiddenByCollapse(w)) {
      this.setBlockers(w.id, []);
      this.dropWireGeometry(w.id);
      this.validRoutes.add(w.id);
      return;
    }
    if (w.fromId === w.toId) return this.provisional(w);
    const effFrom = this.resolveVisibleNodeId(w.fromId);
    const effTo = this.resolveVisibleNodeId(w.toId);
    const a = this.getNodeRect(effFrom), b = this.getNodeRect(effTo);
    const pa = a && this.portLayout(effFrom).get(w.id);
    const pb = b && this.portLayout(effTo).get(w.id);
    if (!a || !b || !pa || !pb) return this.dropWireGeometry(w.id);
    const ends = `${a.x},${a.y},${a.w},${a.h}|${b.x},${b.y},${b.w},${b.h}|${pa.side}${pa.x},${pa.y}|${pb.side}${pb.x},${pb.y}`;
    const query = (area: Rect2D): Obstacle[] => this.obstaclesIn(area, effFrom, effTo);
    const cached = this.routeCache.get(w.id);
    let result: RouteResult;
    if (cached && cached.ends === ends && cached.obs === obstacleKey(query(cached.region))) {
      result = cached.result;
      this.routeStats.reused++;
    } else {
      result = routeWire({ a, b, pa, pb, sa: pa.side, sb: pb.side, query });
      this.routeStats.routed++;
      this.routeCache.set(w.id, { ends, region: result.region, obs: obstacleKey(query(result.region)), result });
    }
    this.setBlockers(w.id, result.blockers);
    this.setWireGeometry(w, result.curve);
    this.validRoutes.add(w.id);
  }

  /** True when the wire's drawn path is its route for the current layout. */
  public isRouted(wireId: string): boolean {
    return this.validRoutes.has(wireId);
  }

  /** The wires whose drawn path changed (or must be routed again) since the last call; clears the list. */
  public drainChangedWires(): Wire[] {
    const out: Wire[] = [];
    for (const id of this.changedWires) {
      const w = this.wireById.get(id);
      if (w) out.push(w);
    }
    this.changedWires.clear();
    return out;
  }

  private addIncident(nodeId: string, wireId: string): void {
    let set = this.wiresByNodeId.get(nodeId);
    if (!set) {
      set = new Set<string>();
      this.wiresByNodeId.set(nodeId, set);
    }
    set.add(wireId);
  }

  private insertGridItem(
    cells: Map<number, Set<string>>,
    itemKeys: Map<string, number[]>,
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const cx0 = Math.floor(x / CELL_SIZE);
    const cy0 = Math.floor(y / CELL_SIZE);
    const cx1 = Math.floor((x + Math.max(1, w)) / CELL_SIZE);
    const cy1 = Math.floor((y + Math.max(1, h)) / CELL_SIZE);

    const keys: number[] = [];
    const add = (k: number): void => {
      keys.push(k);
      let set = cells.get(k);
      if (!set) {
        set = new Set<string>();
        cells.set(k, set);
      }
      set.add(id);
    };
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > MAX_ITEM_CELLS) {
      add(WIDE);
    } else {
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) add(makeCellKey(cx, cy));
      }
    }
    itemKeys.set(id, keys);
  }

  private removeGridItem(
    cells: Map<number, Set<string>>,
    itemKeys: Map<string, number[]>,
    id: string,
  ): void {
    const keys = itemKeys.get(id);
    if (!keys) return;
    for (let i = 0; i < keys.length; i++) {
      const set = cells.get(keys[i]);
      if (set) {
        set.delete(id);
        if (set.size === 0) cells.delete(keys[i]);
      }
    }
    itemKeys.delete(id);
  }
}
