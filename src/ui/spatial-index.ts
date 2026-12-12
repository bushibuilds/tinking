import {
  DEFAULT_AGENT_W,
  DEFAULT_CARD_W,
  DEFAULT_CHAT_W,
} from "../constants.js";
import { parseCard } from "../engine/parser.js";
import { PURE_PORTAL_RE } from "./wave2-cards.js";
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

export function effectiveCardWidth(card: Card, kind?: string): number {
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
          if (a.mimeType === "application/pdf" || /\.pdf$/i.test(a.name)) return Math.max(rawW, 420);
          if (/\.(?:pptx|docx|key|pages)$/i.test(a.name)) return Math.max(rawW, 384);
          if (a.kind === "video") return Math.max(rawW, 384);
          if (a.kind === "audio") return Math.max(rawW, 330);
          if (a.kind === "model3d") return Math.max(rawW, 320);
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

function autoPickWireSides(
  from: Rect2D,
  to: Rect2D,
  kind: WireKind,
): { fromSide: WireSide; toSide: WireSide } {
  if (kind === "loop") {
    return { fromSide: "top", toSide: "top" };
  }
  const fromRight = from.x + from.w;
  const toRight = to.x + to.w;
  const horizontalOverlap = Math.min(fromRight, toRight) - Math.max(from.x, to.x);
  if (horizontalOverlap > 40 && to.y >= from.y + from.h - 12) {
    return { fromSide: "bottom", toSide: "top" };
  }
  if (horizontalOverlap > 40 && from.y >= to.y + to.h - 12) {
    return { fromSide: "top", toSide: "bottom" };
  }
  if (toRight <= from.x - 16) {
    return { fromSide: "left", toSide: "right" };
  }
  return { fromSide: "right", toSide: "left" };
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

export function computeWireCurve(
  from: Rect2D,
  to: Rect2D,
  kind: WireKind,
  fromSide?: WireSide,
  toSide?: WireSide,
): WireCurveResult {
  let sFrom: WireSide;
  let sTo: WireSide;
  if (fromSide && toSide) {
    sFrom = fromSide;
    sTo = toSide;
  } else {
    const auto = autoPickWireSides(from, to, kind);
    sFrom = fromSide ?? auto.fromSide;
    sTo = toSide ?? auto.toSide;
  }

  const p0 = getPortAnchor(from, sFrom);
  const p3 = getPortAnchor(to, sTo);

  let p1: Point2D;
  let p2: Point2D;

  const isSameRect =
    Math.abs(from.x - to.x) < 1 &&
    Math.abs(from.y - to.y) < 1 &&
    Math.abs(from.w - to.w) < 1 &&
    Math.abs(from.h - to.h) < 1;

  if (isSameRect && sFrom === sTo) {
    const n = sideNormal(sFrom);
    const tx = -n.y;
    const ty = n.x;
    p1 = { x: p0.x + n.x * 84 - tx * 58, y: p0.y + n.y * 84 - ty * 58 };
    p2 = { x: p3.x + n.x * 84 + tx * 58, y: p3.y + n.y * 84 + ty * 58 };
  } else if (!fromSide && !toSide && kind === "loop") {
    const topY = from.y < to.y ? from.y : to.y;
    p1 = { x: p0.x, y: topY - 72 };
    p2 = { x: p3.x, y: topY - 72 };
  } else {
    // One easy arc: the line sets off out of the Tink it starts on, leaning toward where it is
    // going, and then simply goes there. (One bend, written as the cubic the rest of the app reads.)
    const dx = p3.x - p0.x;
    const dy = p3.y - p0.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const lead = Math.max(24, Math.min(90, dist * 0.35));
    const n = sideNormal(sFrom);
    const across = -n.y * dx + n.x * dy;
    const lean = (across < 0 ? -1 : 1) * lead * 0.45;
    const cx = p0.x + n.x * lead - n.y * lean;
    const cy = p0.y + n.y * lead + n.x * lean;
    p1 = { x: p0.x + ((cx - p0.x) * 2) / 3, y: p0.y + ((cy - p0.y) * 2) / 3 };
    p2 = { x: p3.x + ((cx - p3.x) * 2) / 3, y: p3.y + ((cy - p3.y) * 2) / 3 };
  }

  const mid = evalCubicBezier(p0, p1, p2, p3, 0.5);
  return {
    d: `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`,
    p0,
    p1,
    p2,
    p3,
    mid,
    n0: sideNormal(sFrom),
    n1: sideNormal(sTo),
  };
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

  private readonly cardOrder = new Map<string, number>();
  private readonly cardCells = new Map<number, Set<string>>();
  private readonly cardCellKeys = new Map<string, number[]>();
  private readonly boxCells = new Map<number, Set<string>>();
  private readonly boxCellKeys = new Map<string, number[]>();
  private readonly wireCells = new Map<number, Set<string>>();
  private readonly wireCellKeys = new Map<string, number[]>();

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
    this.cardOrder.clear();
    this.cardCells.clear();
    this.cardCellKeys.clear();
    this.boxCells.clear();
    this.boxCellKeys.clear();
    this.wireCells.clear();
    this.wireCellKeys.clear();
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

      if (rect.x < minX) minX = rect.x;
      if (rect.y < minY) minY = rect.y;
      if (rect.x + rect.w > maxX) maxX = rect.x + rect.w;
      if (rect.y + rect.h > maxY) maxY = rect.y + rect.h;
    }

    for (const wire of doc.wires) {
      this.indexWire(wire);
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
        this.membersByBoxId.delete(id);
        this.removeGridItem(this.boxCells, this.boxCellKeys, id);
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
    const touchedNodeIds = new Set<string>();
    if (delta.updatedBoxes && delta.updatedBoxes.length > 0) {
      for (const box of delta.updatedBoxes) {
        const existing = this.boxById.get(box.id);
        if (existing) {
          Object.assign(existing, box);
          this.removeGridItem(this.boxCells, this.boxCellKeys, box.id);
          this.insertGridItem(this.boxCells, this.boxCellKeys, box.id, existing.x, existing.y, existing.w, existing.h);
        } else {
          doc.boxes.push(box);
          this.boxById.set(box.id, box);
          this.insertGridItem(this.boxCells, this.boxCellKeys, box.id, box.x, box.y, box.w, box.h);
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
          this.updateCardGridOnly(existing, h);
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

    // Re-index wires incident to any moved/resized card or box
    for (const nodeId of touchedNodeIds) {
      const incident = this.wiresByNodeId.get(nodeId);
      if (!incident) continue;
      for (const wId of incident) {
        const w = this.wireById.get(wId);
        if (w) this.reindexWireGeometry(w);
      }
    }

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
    this.updateCardGridOnly(card, h);
    const incident = this.wiresByNodeId.get(card.id);
    if (incident) {
      for (const wId of incident) {
        const w = this.wireById.get(wId);
        if (w) this.reindexWireGeometry(w);
      }
    }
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

    const touchedWires = new Set<string>();
    const boxWires = this.wiresByNodeId.get(box.id);
    if (boxWires) {
      for (const wId of boxWires) touchedWires.add(wId);
    }

    for (const mc of movedMembers) {
      const h = measuredHeights?.get(mc.id) || mc.h || 98;
      this.updateCardGridOnly(mc, h);
      const cw = this.wiresByNodeId.get(mc.id);
      if (cw) {
        for (const wId of cw) touchedWires.add(wId);
      }
    }

    for (const wId of touchedWires) {
      const w = this.wireById.get(wId);
      if (w) this.reindexWireGeometry(w);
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

  public getBounds(): { minX: number; minY: number; maxX: number; maxY: number } | null {
    if (!this.boundsDirty) return this.bounds;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const r of this.cardRectById.values()) {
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
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > this.cardRectById.size) {
      for (const r of this.cardRectById.values()) take(r);
      return out;
    }
    const takeAll = (ids: Set<string> | undefined): void => {
      if (!ids) return;
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        take(this.cardRectById.get(id));
      }
    };
    takeAll(this.cardCells.get(WIDE));
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) takeAll(this.cardCells.get(makeCellKey(cx, cy)));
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

        // 16-sample cubic Bezier segment distance
        let prev = curve.p0;
        for (let s = 1; s <= 16; s++) {
          const cur = evalCubicBezier(curve.p0, curve.p1, curve.p2, curve.p3, s / 16);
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

  private updateCardGridOnly(card: Card, h: number): void {
    const rect: Rect2D = { x: card.x, y: card.y, w: effectiveCardWidth(card), h };
    this.cardRectById.set(card.id, rect);
    this.removeGridItem(this.cardCells, this.cardCellKeys, card.id);
    this.insertGridItem(this.cardCells, this.cardCellKeys, card.id, rect.x, rect.y, rect.w, rect.h);
  }

  private indexWire(wire: Wire): void {
    this.wireById.set(wire.id, wire);
    this.addIncident(wire.fromId, wire.id);
    this.addIncident(wire.toId, wire.id);
    this.reindexWireGeometry(wire);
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
  }

  private reindexWireGeometry(wire: Wire): void {
    this.removeGridItem(this.wireCells, this.wireCellKeys, wire.id);
    const fromRect = this.getNodeRect(wire.fromId);
    const toRect = this.getNodeRect(wire.toId);
    if (!fromRect || !toRect) {
      this.wireCurveById.delete(wire.id);
      this.wireBoundsById.delete(wire.id);
      return;
    }
    const curve = computeWireCurve(fromRect, toRect, wire.kind, wire.fromSide, wire.toSide);
    this.wireCurveById.set(wire.id, curve);

    const pad = 28;
    const minX = Math.min(curve.p0.x, curve.p1.x, curve.p2.x, curve.p3.x) - pad;
    const minY = Math.min(curve.p0.y, curve.p1.y, curve.p2.y, curve.p3.y) - pad;
    const maxX = Math.max(curve.p0.x, curve.p1.x, curve.p2.x, curve.p3.x) + pad;
    const maxY = Math.max(curve.p0.y, curve.p1.y, curve.p2.y, curve.p3.y) + pad;
    const bounds: Rect2D = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    this.wireBoundsById.set(wire.id, bounds);
    this.insertGridItem(this.wireCells, this.wireCellKeys, wire.id, bounds.x, bounds.y, bounds.w, bounds.h);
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
