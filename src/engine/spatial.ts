import {
  DEFAULT_AGENT_H,
  DEFAULT_AGENT_W,
  DEFAULT_CARD_H,
  DEFAULT_CARD_W,
  DEFAULT_CHAT_H,
  DEFAULT_CHAT_W,
  DEFAULT_TERM_H,
} from "../constants.js";
import type { Box, Card, FieldDocument, ParsedCard } from "../types.js";
import { computeCardTrust, sha256 } from "./hash.js";
import { parseCard } from "./parser.js";

export const COLLAPSED_BOX_W = 280;
export const COLLAPSED_BOX_H = 88;

function boxContainsPoint(box: Box, cx: number, cy: number): boolean {
  return (
    cx >= box.x &&
    cx <= box.x + box.w &&
    cy >= box.y &&
    cy <= box.y + box.h
  );
}

function countAskOptions(card: Card, parsed: ParsedCard): number {
  if (card.meta?.askOptions && card.meta.askOptions.length > 0) {
    return card.meta.askOptions.length;
  }
  let count = 0;
  for (const line of parsed.body.split(/\r?\n/)) {
    if (/^\s*(?:\d+[.)]|[-*])\s+\S/.test(line)) {
      count++;
    }
  }
  return count;
}

export function estimateVisualCardSize(
  card: Card,
  parsed?: ParsedCard,
): { w: number; h: number } {
  const p = parsed ?? parseCard(card.text);
  if (p.kind === "chat") {
    const cw = card.meta?.userResized && card.w ? card.w : Math.max(card.w || DEFAULT_CHAT_W, 360);
    const ch = card.meta?.userResizedH && card.h ? card.h : Math.max(card.h || DEFAULT_CHAT_H, 340);
    return {
      w: Math.max(cw, 220),
      h: Math.max(ch, 200),
    };
  }
  const rawW = card.w || DEFAULT_CARD_W;
  const w =
    !card.meta?.userResized && p.kind === "agent" && rawW <= DEFAULT_CARD_W
      ? DEFAULT_AGENT_W
      : Math.max(rawW, 140);
  if (card.meta?.userResizedH && card.h) {
    return { w, h: Math.max(64, Math.ceil(card.h)) };
  }
  const hasOutput = card.lastOutput !== undefined && card.lastOutput !== null && !card.meta?.answerOnField;

  let heuristicH: number;
  if (p.kind === "shell") {
    heuristicH = Math.max(card.h || DEFAULT_TERM_H, 256);
  } else {
    // Base chrome (header pills + card padding + borders)
    const rawStyleSize = card.meta?.textStyle?.size;
    const fontSize =
      typeof rawStyleSize === "number" && Number.isFinite(rawStyleSize) && rawStyleSize > 14
        ? Math.min(120, rawStyleSize)
        : 14;
    const isDisplay = fontSize >= 24 || Boolean(card.meta?.textStyle?.bg);
    let h = isDisplay ? 64 : 46;

    // Wrapped body text (treat rendered visual fences like ```svg / ```html / ```mermaid
    // as compact preview frames instead of hundreds of raw markup lines, and cap long code blocks)
    const lines = card.text.split(/\r?\n/);
    const horizPad = isDisplay ? 64 : 28;
    const charW =
      fontSize > 14
        ? fontSize * (card.meta?.textStyle?.weight === "bold" || fontSize >= 32 ? 0.6 : 0.54)
        : 7.1;
    const charsPerLine = Math.max(4, Math.floor((w - horizPad) / charW));
    const lineH = fontSize > 14 ? Math.ceil(fontSize * 1.3) : 20.5;
    let wrappedLines = 0;
    let extraVisualH = 0;
    let inFence = false;
    let fenceLang = "";
    let fenceLines: string[] = [];
    const flushFence = () => {
      const lang = fenceLang.toLowerCase();
      const body = fenceLines.join("\n");
      const isVisual =
        /^(svg|html?|mermaid|chart|vega|dot|graphviz|canvas|jsx|tsx)$/.test(lang) ||
        /<svg[\s>]|<!doctype\s+html/i.test(body);
      if (isVisual) {
        let visH = 300;
        const vb = body.match(/viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
        if (vb) {
          const vw = Number(vb[1]);
          const vh = Number(vb[2]);
          if (vw > 0 && vh > 0) {
            visH = Math.max(140, Math.min(520, Math.ceil(((w - 28) * vh) / vw) + 32));
          }
        }
        extraVisualH += visH;
      } else {
        let codeWrapped = 0;
        for (const fl of fenceLines) {
          codeWrapped += Math.max(1, Math.ceil(fl.length / charsPerLine));
        }
        wrappedLines += Math.min(18, Math.max(2, codeWrapped)) + 1;
      }
    };
    for (const line of lines) {
      const m = line.match(/^\s*```([a-zA-Z0-9_-]*)\s*$/);
      if (m) {
        if (!inFence) {
          inFence = true;
          fenceLang = m[1] || "";
          fenceLines = [];
        } else {
          flushFence();
          inFence = false;
          fenceLang = "";
          fenceLines = [];
        }
        continue;
      }
      if (inFence) {
        fenceLines.push(line);
        continue;
      }
      const cleanLine = line
        .replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, "[image]")
        .replace(/\[\[file:assets\/[^\]]+\]\]/gi, "")
        .trim();
      if (!cleanLine && line.includes("[[file:assets/")) continue;
      wrappedLines += Math.max(1, Math.ceil(cleanLine.length / charsPerLine));
    }
    if (inFence) flushFence();
    h += Math.ceil(wrappedLines * lineH) + extraVisualH + (isDisplay ? 10 : 0);

    // Unfurled links
    const unfurls = Object.values(card.meta?.unfurls ?? {});
    for (const u of unfurls) {
      if (u.kind === "pdf" || u.mimeType === "application/pdf") {
        h += 470;
      } else if (u.previewAssetId || u.kind === "image" || u.kind === "video") {
        h += 210;
      } else {
        h += 105;
      }
    }

    // Attachments
    const attachments = card.meta?.attachments ?? [];
    for (const att of attachments) {
      if (att.mimeType === "application/pdf" || /\.(?:pdf|docx)$/i.test(att.name) || att.kind === "document") h += 560;
      else if (att.kind === "model3d" || /\.(?:stl|glb|gltf|obj|3mf)$/i.test(att.name)) h = attachments.length === 1 && wrappedLines <= 2 ? Math.max(h, 240) : h + 210;
      else if (att.kind === "image") h += attachments.length === 1 && wrappedLines <= 2 ? Math.max(220, Math.round(Math.min(w, 960) * 0.88)) : 185;
      else if (att.kind === "video") h += 215;
      else if (att.textExcerpt) h += 235;
      else h += 125;
    }

    // Embedded /browser windows render tall interactive previews even when userResizedH is unset
    if (/^\s*\/(?:browser|web)\s+https?:\/\//i.test(card.text)) {
      h = Math.max(h, 560);
    }

    // Live output preview
    if (hasOutput) {
      if (
        (p.kind === "data" || p.kind === "compute" || p.kind === "result") &&
        Array.isArray(card.lastOutput)
      ) {
        h += 165;
      } else if (p.kind === "result") {
        h += card.text.length > 260 ? 230 : 140;
      } else if (p.kind === "agent" || p.kind === "compute" || p.kind === "data") {
        h += 140;
      }
    } else if (p.kind === "result") {
      h += card.text.length > 260 ? 120 : 48;
    }

    // /ask options
    if (p.kind === "ask") {
      h += Math.max(2, countAskOptions(card, p)) * 40 + 18;
    }

    // Action footer (proposal or /agent)
    const isProposal = /^(proposal|changed_since_adopted)$/.test(computeCardTrust(card, p));
    if (isProposal || p.kind === "agent") {
      h += 38;
    }

    // Generous +18px safety margin so we never under-estimate
    const baseMinH = p.kind === "agent" ? DEFAULT_AGENT_H : DEFAULT_CARD_H;
    heuristicH = Math.max(card.h || baseMinH, Math.ceil(h + 18));
  }

  if (
    typeof card.meta?.measuredH === "number" &&
    Number.isFinite(card.meta.measuredH) &&
    card.meta.measuredH > 0 &&
    card.meta.measuredTextHash === sha256(card.text) &&
    card.meta.measuredHasOutput === hasOutput
  ) {
    const cappedMeasuredH =
      p.kind === "agent" && !card.meta?.userResizedH
        ? Math.min(Math.ceil(card.meta.measuredH), 560)
        : Math.ceil(card.meta.measuredH);
    const isDisplay =
      (typeof card.meta?.textStyle?.size === "number" && card.meta.textStyle.size >= 24) ||
      Boolean(card.meta?.textStyle?.bg);
    return { w, h: Math.max(64, cappedMeasuredH, isDisplay ? heuristicH : 0) };
  }

  return { w, h: heuristicH };
}

export function estimateCardHeight(card: Card): number {
  return estimateVisualCardSize(card).h;
}

export interface SpatialRectItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export class SpatialHashGrid<T extends SpatialRectItem> {
  private readonly cellSize: number;
  private readonly cells = new Map<string, Set<T>>();
  private readonly itemCells = new Map<string, string[]>();

  constructor(cellSize = 512) {
    this.cellSize = Math.max(64, cellSize);
  }

  private getCellKeys(x: number, y: number, w: number, h: number): string[] {
    const cMinX = Math.floor(x / this.cellSize);
    const cMaxX = Math.floor((x + Math.max(0, w)) / this.cellSize);
    const cMinY = Math.floor(y / this.cellSize);
    const cMaxY = Math.floor((y + Math.max(0, h)) / this.cellSize);
    const keys: string[] = [];
    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        keys.push(`${cx},${cy}`);
      }
    }
    return keys;
  }

  insert(item: T): void {
    const keys = this.getCellKeys(item.x, item.y, item.w, item.h);
    this.itemCells.set(item.id, keys);
    for (const key of keys) {
      let bucket = this.cells.get(key);
      if (!bucket) {
        bucket = new Set();
        this.cells.set(key, bucket);
      }
      bucket.add(item);
    }
  }

  remove(item: T): void {
    const keys = this.itemCells.get(item.id);
    if (!keys) return;
    for (const key of keys) {
      const bucket = this.cells.get(key);
      if (bucket) {
        bucket.delete(item);
        if (bucket.size === 0) this.cells.delete(key);
      }
    }
    this.itemCells.delete(item.id);
  }

  update(item: T): void {
    this.remove(item);
    this.insert(item);
  }

  queryRect(minX: number, minY: number, maxX: number, maxY: number): T[] {
    const cMinX = Math.floor(minX / this.cellSize);
    const cMaxX = Math.floor(maxX / this.cellSize);
    const cMinY = Math.floor(minY / this.cellSize);
    const cMaxY = Math.floor(maxY / this.cellSize);
    const seen = new Set<T>();
    const result: T[] = [];
    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        const bucket = this.cells.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (const item of bucket) {
          if (seen.has(item)) continue;
          seen.add(item);
          if (
            item.x + item.w >= minX &&
            item.x <= maxX &&
            item.y + item.h >= minY &&
            item.y <= maxY
          ) {
            result.push(item);
          }
        }
      }
    }
    return result;
  }

  clear(): void {
    this.cells.clear();
    this.itemCells.clear();
  }
}

export function syncSingleCardBoxMembership(
  doc: FieldDocument,
  card: Card,
): void {
  if (doc.boxes.length === 0) {
    card.boxId = null;
    return;
  }
  const cx = card.x + card.w / 2;
  const cy = card.y + card.h / 2;
  let bestBox: Box | null = null;
  let bestArea = Infinity;
  for (const box of doc.boxes) {
    if (boxContainsPoint(box, cx, cy)) {
      const area = box.w * box.h;
      if (area < bestArea) {
        bestArea = area;
        bestBox = box;
      }
    }
  }
  card.boxId = bestBox ? bestBox.id : null;
}

export function syncBoxMembership(doc: FieldDocument): FieldDocument {
  if (doc.boxes.length === 0) {
    for (const card of doc.cards) {
      if (card.boxId !== null) card.boxId = null;
    }
    return doc;
  }

  const collapsedBoxIds = new Set<string>();
  const openBoxes: Box[] = [];
  for (const box of doc.boxes) {
    if (box.collapsed) collapsedBoxIds.add(box.id);
    else openBoxes.push(box);
  }

  if (openBoxes.length > 8) {
    const boxGrid = new SpatialHashGrid<Box>(512);
    for (const box of openBoxes) boxGrid.insert(box);
    for (const card of doc.cards) {
      if (card.boxId && collapsedBoxIds.has(card.boxId)) continue;
      const cx = card.x + card.w / 2;
      const cy = card.y + card.h / 2;
      const candidates = boxGrid.queryRect(cx, cy, cx, cy);
      let bestBox: Box | null = null;
      let bestArea = Infinity;
      for (const box of candidates) {
        if (boxContainsPoint(box, cx, cy)) {
          const area = box.w * box.h;
          if (area < bestArea) {
            bestArea = area;
            bestBox = box;
          }
        }
      }
      card.boxId = bestBox ? bestBox.id : null;
    }
    return doc;
  }

  for (const card of doc.cards) {
    if (card.boxId && collapsedBoxIds.has(card.boxId)) continue;
    const cx = card.x + card.w / 2;
    const cy = card.y + card.h / 2;
    let bestBox: Box | null = null;
    let bestArea = Infinity;

    for (const box of openBoxes) {
      if (boxContainsPoint(box, cx, cy)) {
        const area = box.w * box.h;
        if (area < bestArea) {
          bestArea = area;
          bestBox = box;
        }
      }
    }
    card.boxId = bestBox ? bestBox.id : null;
  }
  return doc;
}

export function recomputeBoxBounds(
  doc: FieldDocument,
  boxId?: string,
): FieldDocument {
  const padX = 26;
  const padTop = 50;
  const padBottom = 28;
  for (const box of doc.boxes) {
    if (boxId !== undefined && box.id !== boxId) continue;
    if (box.locked) continue;
    if (box.collapsed) {
      box.w = COLLAPSED_BOX_W;
      box.h = COLLAPSED_BOX_H;
      continue;
    }
    const members = doc.cards.filter((c) => c.boxId === box.id);
    if (members.length === 0) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxRight = box.x;
    let maxBottom = box.y + padTop;
    for (const m of members) {
      const sz = estimateVisualCardSize(m);
      if (m.x < minX) minX = m.x;
      if (m.y < minY) minY = m.y;
      if (m.x + sz.w > maxRight) maxRight = m.x + sz.w;
      if (m.y + sz.h > maxBottom) maxBottom = m.y + sz.h;
    }
    if (minX < box.x + padX) {
      const nx = Math.floor(minX - padX);
      box.w += box.x - nx;
      box.x = nx;
    }
    if (minY < box.y + padTop) {
      const ny = Math.floor(minY - padTop);
      box.h += box.y - ny;
      box.y = ny;
    }
    box.w = Math.max(box.w, Math.ceil(maxRight - box.x + padX));
    box.h = Math.max(box.h, Math.ceil(maxBottom - box.y + padBottom));
  }
  return doc;
}

/** A locked Tink or box holds its place and size through any layout pass; a locked box keeps its members where they were. */
export function holdLocked<T>(doc: FieldDocument, fn: () => T): T {
  const cs = doc.cards.filter((c) => c.locked).map((c) => [c, c.x, c.y, c.w, c.h] as const);
  const bs = doc.boxes.filter((b) => b.locked).map((b) => [b, b.x, b.y, b.w, b.h] as const);
  const out = fn();
  for (const [b, x, y, w, h] of bs) {
    const dx = x - b.x, dy = y - b.y;
    if (dx || dy) for (const c of doc.cards) if (c.boxId === b.id) { c.x += dx; c.y += dy; }
    Object.assign(b, { x, y, w, h });
  }
  for (const [c, x, y, w, h] of cs) Object.assign(c, { x, y, w, h });
  return out;
}

export function moveBoxWithMembers(
  doc: FieldDocument,
  boxId: string,
  newX: number,
  newY: number,
): FieldDocument {
  const box = doc.boxes.find((b) => b.id === boxId);
  if (!box || box.locked) return doc;

  const dx = newX - box.x;
  const dy = newY - box.y;
  box.x = newX;
  box.y = newY;

  for (const card of doc.cards) {
    if (card.boxId === boxId && !card.locked) {
      card.x += dx;
      card.y += dy;
    }
  }
  return doc;
}

function rectsViolateClearance(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  padX: number,
  padY: number,
): boolean {
  return !(
    ax + aw + padX <= bx ||
    bx + bw + padX <= ax ||
    ay + ah + padY <= by ||
    by + bh + padY <= ay
  );
}

function isPinned(card: Card | undefined): boolean {
  return Boolean(card?.meta?.pinned || card?.locked);
}

/**
 * Moves `mover` the minimum distance (right or down) so it clears `other` by gapX/gapY.
 */
function nudgeClear(
  mover: { x: number; y: number },
  msz: { w: number; h: number },
  other: { x: number; y: number },
  osz: { w: number; h: number },
  gapX: number,
  gapY: number,
): void {
  const dxRight = Math.ceil(other.x + osz.w + gapX - mover.x);
  const dyDown = Math.ceil(other.y + osz.h + gapY - mover.y);
  if (dxRight > 0 && (dyDown <= 0 || dxRight <= dyDown)) mover.x += dxRight;
  else mover.y += Math.max(0, dyDown);
}

/**
 * A box whose members include author-placed (pinned) cards keeps their positions.
 * Only true overlaps move a card, and then the later card moves the minimum distance.
 * Unpinned members still keep the usual clearance. The box grows to fit.
 */
function settleBoxRespectingPins(
  box: Box,
  members: Card[],
  sizes: Map<string, { w: number; h: number }>,
  cardOrder: Map<string, number>,
  padX: number,
  padTop: number,
  minGapX: number,
  minGapY: number,
): void {
  const ordered = [...members].sort(
    (a, b) => (cardOrder.get(a.id) ?? 0) - (cardOrder.get(b.id) ?? 0),
  );
  const moved = new Set<string>();
  const strict = (c: Card) => c.locked || (isPinned(c) && !moved.has(c.id));
  for (let pass = 0; pass < 12; pass++) {
    let any = false;
    for (let i = 0; i < ordered.length; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        const a = ordered[i]!;
        const b = ordered[j]!;
        const sa = sizes.get(a.id)!;
        const sb = sizes.get(b.id)!;
        const bothStrict = strict(a) && strict(b);
        const gx = bothStrict ? 0 : minGapX;
        const gy = bothStrict ? 0 : minGapY;
        if (!rectsViolateClearance(a.x, a.y, sa.w, sa.h, b.x, b.y, sb.w, sb.h, gx, gy)) continue;
        // Move the unpinned one if exactly one is pinned; otherwise the later card.
        const mover = (strict(b) && !strict(a)) || (b.locked && !a.locked) ? a : b;
        const other = mover === a ? b : a;
        nudgeClear(mover, sizes.get(mover.id)!, other, sizes.get(other.id)!, minGapX, minGapY);
        moved.add(mover.id);
        any = true;
      }
    }
    if (!any) break;
  }
  // Grow the box left/up when a member sits outside its top-left corner.
  let minX = Infinity;
  let minY = Infinity;
  for (const m of members) {
    if (m.x < minX) minX = m.x;
    if (m.y < minY) minY = m.y;
  }
  if (minX < box.x + padX) {
    const nx = Math.floor(minX - padX);
    box.w += box.x - nx;
    box.x = nx;
  }
  if (minY < box.y + padTop) {
    const ny = Math.floor(minY - padTop);
    box.h += box.y - ny;
    box.y = ny;
  }
}

export function packAndFitBoxes(doc: FieldDocument, tightFit = false): FieldDocument {
  return holdLocked(doc, () => packAndFitBoxesRaw(doc, tightFit));
}
function packAndFitBoxesRaw(
  doc: FieldDocument,
  tightFit = false,
): FieldDocument {
  const padX = 26;
  const padTop = 50;
  const padBottom = 28;
  const colGap = 44;
  const rowGap = 36;
  const innerColGap = 158;
  const innerRowGap = 44;
  const minGapX = 24;
  const minGapY = 26;

  const cardOrder = new Map<string, number>();
  doc.cards.forEach((c, idx) => cardOrder.set(c.id, idx));

  for (const box of doc.boxes) {
    if (box.collapsed) {
      box.w = COLLAPSED_BOX_W;
      box.h = COLLAPSED_BOX_H;
      continue;
    }
    const members = doc.cards.filter((c) => c.boxId === box.id);
    if (members.length === 0) continue;

    const memberIds = new Set(members.map((m) => m.id));
    const sizes = new Map<string, { w: number; h: number }>();
    for (const m of members) {
      sizes.set(m.id, estimateVisualCardSize(m));
    }

    // Internal non-loop wires connecting two members of this same box
    const internalWires = doc.wires.filter(
      (w) =>
        w.kind !== "loop" &&
        w.fromId !== w.toId &&
        memberIds.has(w.fromId) &&
        memberIds.has(w.toId),
    );

    const hasInternalLoop = doc.wires.some(
      (w) =>
        w.kind === "loop" &&
        memberIds.has(w.fromId) &&
        memberIds.has(w.toId),
    );
    const effPadTop = hasInternalLoop ? 106 : padTop;

    if (!tightFit && members.some(isPinned)) {
      settleBoxRespectingPins(box, members, sizes, cardOrder, padX, padTop, minGapX, minGapY);
      let maxR = box.x;
      let maxB = box.y + padTop;
      for (const m of members) {
        const sz = sizes.get(m.id)!;
        if (m.x + sz.w > maxR) maxR = m.x + sz.w;
        if (m.y + sz.h > maxB) maxB = m.y + sz.h;
      }
      box.w = Math.max(box.w, Math.ceil(maxR - box.x + padX));
      box.h = Math.max(box.h, Math.ceil(maxB - box.y + padBottom));
      continue;
    }

    // Check if any pair overlaps/violates clearance, overflows box, or has a backwards internal wire
    let needsPack = tightFit;
    if (!needsPack) {
      for (const w of internalWires) {
        const src = members.find((m) => m.id === w.fromId)!;
        const dst = members.find((m) => m.id === w.toId)!;
        const ssrc = sizes.get(src.id)!;
        if (src.x + ssrc.w + 24 > dst.x) {
          needsPack = true;
          break;
        }
      }
    }
    for (let i = 0; i < members.length && !needsPack; i++) {
      const a = members[i]!;
      const sa = sizes.get(a.id)!;
      if (
        a.x < box.x + padX - 4 ||
        a.y < box.y + effPadTop - 4 ||
        a.x + sa.w > box.x + box.w - padX + 4 ||
        a.y + sa.h > box.y + box.h - padBottom + 4
      ) {
        needsPack = true;
        break;
      }
      for (let j = i + 1; j < members.length; j++) {
        const b = members[j]!;
        const sb = sizes.get(b.id)!;
        if (rectsViolateClearance(a.x, a.y, sa.w, sa.h, b.x, b.y, sb.w, sb.h, minGapX, minGapY)) {
          needsPack = true;
          break;
        }
      }
    }

    if (needsPack) {
      if (internalWires.length > 0) {
        // Topological sub-column layout inside the Box (Left -> Right)
        const inDeg = new Map<string, number>();
        const out = new Map<string, string[]>();
        const inc = new Map<string, string[]>();
        const wiredSet = new Set<string>();
        for (const m of members) {
          inDeg.set(m.id, 0);
          out.set(m.id, []);
          inc.set(m.id, []);
        }
        const seenEdges = new Set<string>();
        for (const w of internalWires) {
          const key = `${w.fromId}->${w.toId}`;
          if (seenEdges.has(key)) continue;
          seenEdges.add(key);
          out.get(w.fromId)!.push(w.toId);
          inc.get(w.toId)!.push(w.fromId);
          inDeg.set(w.toId, (inDeg.get(w.toId) ?? 0) + 1);
          wiredSet.add(w.fromId);
          wiredSet.add(w.toId);
        }

        const subColOf = new Map<string, number>();
        const q: string[] = [];
        for (const m of members) {
          if (wiredSet.has(m.id) && (inDeg.get(m.id) ?? 0) === 0) {
            subColOf.set(m.id, 0);
            q.push(m.id);
          }
        }
        const vis = new Set<string>(q);
        while (q.length > 0) {
          const u = q.shift()!;
          const uc = subColOf.get(u) ?? 0;
          for (const v of out.get(u) ?? []) {
            subColOf.set(v, Math.max(subColOf.get(v) ?? 0, uc + 1));
            const deg = (inDeg.get(v) ?? 1) - 1;
            inDeg.set(v, deg);
            if (deg <= 0 && !vis.has(v)) {
              vis.add(v);
              q.push(v);
            }
          }
        }
        for (const m of members) {
          if (!subColOf.has(m.id)) subColOf.set(m.id, 0);
        }

        const colGroups = new Map<number, Card[]>();
        let maxSubCol = 0;
        for (const m of members) {
          const sc = subColOf.get(m.id) ?? 0;
          if (sc > maxSubCol) maxSubCol = sc;
          let list = colGroups.get(sc);
          if (!list) {
            list = [];
            colGroups.set(sc, list);
          }
          list.push(m);
        }

        const isLongLinearChain =
          maxSubCol >= 3 &&
          members.every(
            (m) =>
              (out.get(m.id)?.length ?? 0) <= 1 &&
              (inc.get(m.id)?.length ?? 0) <= 1,
          );

        if (isLongLinearChain) {
          // Wrap 4+ linear sequence inside a single Box into a compact 2-column reading grid
          const chainOrdered = [...members].sort((a, b) => {
            const aw = wiredSet.has(a.id) ? 0 : 1;
            const bw = wiredSet.has(b.id) ? 0 : 1;
            if (aw !== bw) return aw - bw;
            const scDiff = (subColOf.get(a.id) ?? 0) - (subColOf.get(b.id) ?? 0);
            if (scDiff !== 0) return scDiff;
            return (cardOrder.get(a.id) ?? 0) - (cardOrder.get(b.id) ?? 0);
          });
          let col0MaxW = DEFAULT_CARD_W;
          for (let i = 0; i < chainOrdered.length; i += 2) {
            const sz = sizes.get(chainOrdered[i]!.id)!;
            if (sz.w > col0MaxW) col0MaxW = sz.w;
          }
          let curY = box.y + effPadTop;
          for (let i = 0; i < chainOrdered.length; i += 2) {
            const left = chainOrdered[i]!;
            const right = chainOrdered[i + 1];
            const sl = sizes.get(left.id)!;
            left.x = box.x + padX;
            left.y = curY;
            let rowH = sl.h;
            if (right) {
              const sr = sizes.get(right.id)!;
              right.x = box.x + padX + col0MaxW + Math.max(colGap, 84);
              right.y = curY;
              if (sr.h > rowH) rowH = sr.h;
            }
            curY += rowH + innerRowGap;
          }
        } else {
          // Compute X offset for each internal sub-column
          const subColX = new Map<number, number>();
          let curX = box.x + padX;
          for (let sc = 0; sc <= maxSubCol; sc++) {
            subColX.set(sc, curX);
            const list = colGroups.get(sc) ?? [];
            const maxW = list.reduce(
              (acc, m) => Math.max(acc, sizes.get(m.id)!.w),
              DEFAULT_CARD_W,
            );
            curX += maxW + innerColGap;
          }

          const placedCenterY = new Map<string, number>();
          for (let sc = 0; sc <= maxSubCol; sc++) {
            const list = colGroups.get(sc) ?? [];
            const desiredY = new Map<string, number>();
            for (const m of list) {
              const parents = (inc.get(m.id) ?? []).filter((pid) =>
                placedCenterY.has(pid),
              );
              if (parents.length > 0) {
                const avgY =
                  parents.reduce((s, pid) => s + placedCenterY.get(pid)!, 0) /
                  parents.length;
                desiredY.set(m.id, avgY - sizes.get(m.id)!.h / 2);
              } else {
                desiredY.set(m.id, box.y + effPadTop);
              }
            }

            list.sort((a, b) => {
              // Put wired sources before unwired helpers in Sub-Col 0
              if (sc === 0) {
                const aw = wiredSet.has(a.id) ? 0 : 1;
                const bw = wiredSet.has(b.id) ? 0 : 1;
                if (aw !== bw) return aw - bw;
              }
              const dy = (desiredY.get(a.id) ?? 0) - (desiredY.get(b.id) ?? 0);
              if (dy !== 0) return dy;
              return (cardOrder.get(a.id) ?? 0) - (cardOrder.get(b.id) ?? 0);
            });

            const x = subColX.get(sc) ?? box.x + padX;
            let cursorY = box.y + effPadTop;
            let first = true;
            for (const m of list) {
              const sz = sizes.get(m.id)!;
              const minY = first ? box.y + effPadTop : cursorY + innerRowGap;
              const hasParents = (inc.get(m.id)?.length ?? 0) > 0;
              const targetY =
                sc > 0 && hasParents
                  ? Math.max(minY, Math.round(desiredY.get(m.id) ?? minY))
                  : minY;
              m.x = x;
              m.y = targetY;
              placedCenterY.set(m.id, m.y + sz.h / 2);
              cursorY = m.y + sz.h;
              first = false;
            }
          }
        }
      } else {
        // Pure note/idea Box: preserve doc.cards order (reading order tie-broken by array index)
        const ordered = [...members].sort((a, b) => {
          if (!tightFit) {
            const rowDiff = Math.round(a.y / 32) - Math.round(b.y / 32);
            if (rowDiff !== 0) return rowDiff;
            if (a.x !== b.x) return a.x - b.x;
          }
          return (cardOrder.get(a.id) ?? 0) - (cardOrder.get(b.id) ?? 0);
        });

        const numCols = ordered.length >= 3 || box.w >= 560 ? 2 : 1;

        if (numCols === 1) {
          let curY = box.y + padTop;
          for (const m of ordered) {
            const sz = sizes.get(m.id)!;
            m.x = box.x + padX;
            m.y = curY;
            curY += sz.h + rowGap;
          }
        } else {
          let col0MaxW = DEFAULT_CARD_W;
          for (let i = 0; i < ordered.length; i += 2) {
            const sz = sizes.get(ordered[i]!.id)!;
            if (sz.w > col0MaxW) col0MaxW = sz.w;
          }
          let curY = box.y + padTop;
          for (let i = 0; i < ordered.length; i += 2) {
            const left = ordered[i]!;
            const right = ordered[i + 1];
            const sl = sizes.get(left.id)!;
            left.x = box.x + padX;
            left.y = curY;
            let rowH = sl.h;
            if (right) {
              const sr = sizes.get(right.id)!;
              right.x = box.x + padX + col0MaxW + colGap;
              right.y = curY;
              if (sr.h > rowH) rowH = sr.h;
            }
            curY += rowH + rowGap;
          }
        }
      }
    }

    // Fit box dimensions around all members with clean padding
    let maxRight = box.x;
    let maxBottom = box.y + padTop;
    for (const m of members) {
      const sz = sizes.get(m.id)!;
      if (m.x + sz.w > maxRight) maxRight = m.x + sz.w;
      if (m.y + sz.h > maxBottom) maxBottom = m.y + sz.h;
    }
    const reqW = Math.ceil(maxRight - box.x + padX);
    const reqH = Math.ceil(maxBottom - box.y + padBottom);
    if (tightFit || needsPack) {
      box.w = Math.max(240, reqW);
      box.h = Math.max(140, reqH);
    } else {
      box.w = Math.max(box.w, reqW);
      box.h = Math.max(box.h, reqH);
    }
  }

  return doc;
}

interface LayoutObstacle {
  kind: "box" | "card";
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  box?: Box;
  members?: Card[];
  card?: Card;
}

function moveObstacle(obs: LayoutObstacle, newX: number, newY: number): void {
  const dx = newX - obs.x;
  const dy = newY - obs.y;
  if (dx === 0 && dy === 0) return;
  obs.x = newX;
  obs.y = newY;
  if (obs.kind === "box" && obs.box) {
    obs.box.x = newX;
    obs.box.y = newY;
    if (obs.members) {
      for (const m of obs.members) {
        m.x += dx;
        m.y += dy;
      }
    }
  } else if (obs.card) {
    obs.card.x = newX;
    obs.card.y = newY;
  }
}

export function resolveSingleCardOverlap(doc: FieldDocument, targetCardId: string, opts?: { padX?: number; padY?: number }): FieldDocument {
  return holdLocked(doc, () => resolveSingleCardOverlapRaw(doc, targetCardId, opts));
}
function resolveSingleCardOverlapRaw(
  doc: FieldDocument,
  targetCardId: string,
  opts?: { padX?: number; padY?: number },
): FieldDocument {
  const target = doc.cards.find((c) => c.id === targetCardId);
  if (!target) return doc;

  const padX = opts?.padX ?? 36;
  const padY = opts?.padY ?? 32;
  const tsz = estimateVisualCardSize(target);

  // Build spatial grid of nearby obstacles only (skip cards far from target's neighborhood)
  const searchRadius = 4096;
  const minX = target.x - searchRadius;
  const minY = target.y - searchRadius;
  const maxX = target.x + tsz.w + searchRadius;
  const maxY = target.y + tsz.h + searchRadius;

  const grid = new SpatialHashGrid<SpatialRectItem>(512);
  for (const card of doc.cards) {
    if (card.id === target.id) continue;
    if (target.boxId && card.boxId !== target.boxId) continue;
    if (!target.boxId && card.boxId) continue;
    if (
      card.x + card.w < minX ||
      card.x > maxX ||
      card.y + card.h < minY ||
      card.y > maxY
    ) {
      continue;
    }
    const sz = estimateVisualCardSize(card);
    grid.insert({ id: card.id, x: card.x, y: card.y, w: sz.w, h: sz.h });
  }
  if (!target.boxId) {
    for (const box of doc.boxes) {
      if (
        box.x + box.w < minX ||
        box.x > maxX ||
        box.y + box.h < minY ||
        box.y > maxY
      ) {
        continue;
      }
      grid.insert({ id: box.id, x: box.x, y: box.y, w: box.w, h: box.h });
    }
  }

  const collidesAt = (x: number, y: number): SpatialRectItem | null => {
    const nearby = grid.queryRect(
      x - padX,
      y - padY,
      x + tsz.w + padX,
      y + tsz.h + padY,
    );
    for (const other of nearby) {
      if (
        rectsViolateClearance(
          other.x,
          other.y,
          other.w,
          other.h,
          x,
          y,
          tsz.w,
          tsz.h,
          padX,
          padY,
        )
      ) {
        return other;
      }
    }
    return null;
  };

  if (isPinned(target)) {
    // Author-placed: keep it unless it truly overlaps something.
    const nearby = grid.queryRect(target.x, target.y, target.x + tsz.w, target.y + tsz.h);
    const trulyOverlaps = nearby.some((o) =>
      rectsViolateClearance(o.x, o.y, o.w, o.h, target.x, target.y, tsz.w, tsz.h, 0, 0),
    );
    if (!trulyOverlaps) return doc;
  }

  let hit: SpatialRectItem | null = null;
  for (let iter = 0; iter < 16; iter++) {
    hit = collidesAt(target.x, target.y);
    if (!hit) return doc;
    const pushRightX = Math.ceil(hit.x + hit.w + padX);
    const pushDownY = Math.ceil(hit.y + hit.h + padY);
    const dxRight = pushRightX - target.x;
    const dyDown = pushDownY - target.y;
    if (dxRight > 0 && dxRight <= dyDown) {
      target.x = pushRightX;
    } else {
      target.y = pushDownY;
    }
  }

  // If still colliding inside a dense grid, place cleanly below the field's lowest card
  if (collidesAt(target.x, target.y)) {
    let maxY = target.y;
    for (const c of doc.cards) {
      if (c.id === target.id) continue;
      if (c.y + c.h > maxY) maxY = c.y + c.h;
    }
    target.y = Math.ceil(maxY + padY + 48);
  }

  return doc;
}

export function resolveFieldOverlaps(doc: FieldDocument, opts?: { padX?: number; padY?: number; boxPad?: number }): FieldDocument {
  return holdLocked(doc, () => resolveFieldOverlapsRaw(doc, opts));
}
function resolveFieldOverlapsRaw(
  doc: FieldDocument,
  opts?: { padX?: number; padY?: number; boxPad?: number },
): FieldDocument {
  // Fast performance guard for massive synthetic fields (e.g. 30,000-card bulk saves)
  if (doc.cards.length > 2000) {
    return doc;
  }

  packAndFitBoxes(doc);

  const padX = opts?.padX ?? 36;
  const padY = opts?.padY ?? 32;
  const boxPad = opts?.boxPad ?? 52;
  const maxPad = Math.max(padX, padY, boxPad);

  const boxIds = new Set(doc.boxes.map((b) => b.id));
  const membersByBox = new Map<string, Card[]>();
  for (const card of doc.cards) {
    if (card.boxId && boxIds.has(card.boxId)) {
      let arr = membersByBox.get(card.boxId);
      if (!arr) {
        arr = [];
        membersByBox.set(card.boxId, arr);
      }
      arr.push(card);
    }
  }

  const obstacles: LayoutObstacle[] = [];
  for (const box of doc.boxes) {
    obstacles.push({
      kind: "box",
      id: box.id,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      box,
      members: membersByBox.get(box.id) ?? [],
    });
  }

  for (const card of doc.cards) {
    if (card.boxId && boxIds.has(card.boxId)) continue;
    const sz = estimateVisualCardSize(card);
    obstacles.push({
      kind: "card",
      id: card.id,
      x: card.x,
      y: card.y,
      w: sz.w,
      h: sz.h,
      card,
    });
  }

  if (obstacles.length <= 1) return doc;

  const cardOrder = new Map<string, number>();
  for (let i = 0; i < doc.cards.length; i++) cardOrder.set(doc.cards[i]!.id, i);
  // Author-placed cards hold still unless they truly overlap; once moved, normal clearance applies.
  const movedPinned = new Set<string>();
  // Locked: a locked Tink, a locked box, or a box holding a locked Tink never moves.
  const held = (o: LayoutObstacle): boolean =>
    o.kind === "card" ? Boolean(o.card?.locked) : Boolean(o.box?.locked || o.members?.some((m) => m.locked));
  const strictPinned = (o: LayoutObstacle): boolean =>
    held(o) || (o.kind === "card" && isPinned(o.card) && !movedPinned.has(o.id));

  const useGrid = obstacles.length > 48;
  const grid = useGrid ? new SpatialHashGrid<LayoutObstacle>(512) : null;
  if (grid) {
    for (const obs of obstacles) grid.insert(obs);
  }

  const MAX_PASSES = 12;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    obstacles.sort((a, b) => {
      if (a.y !== b.y) return a.y - b.y;
      if (a.x !== b.x) return a.x - b.x;
      return a.id.localeCompare(b.id);
    });

    const rankOf = new Map<string, number>();
    if (grid) {
      obstacles.forEach((o, idx) => rankOf.set(o.id, idx));
    }

    let movedAny = false;

    for (let i = 0; i < obstacles.length; i++) {
      const A = obstacles[i]!;
      const candidates = grid
        ? grid.queryRect(
            A.x - maxPad,
            A.y - maxPad,
            A.x + A.w + maxPad,
            A.y + A.h + maxPad,
          )
        : obstacles.slice(i + 1);

      for (const B of candidates) {
        if (B.id === A.id) continue;
        if (grid && (rankOf.get(B.id) ?? 0) <= i) continue;

        const reqX =
          A.kind === "box" && B.kind === "box"
            ? boxPad
            : A.kind === "box" || B.kind === "box"
              ? Math.max(padX, 44)
              : padX;
        const reqY =
          A.kind === "box" && B.kind === "box"
            ? boxPad
            : A.kind === "box" || B.kind === "box"
              ? Math.max(padY, 44)
              : padY;

        const pinA = strictPinned(A);
        const pinB = strictPinned(B);
        if (pinA || pinB) {
          // Who would move: the unpinned one; if both are pinned, the later card.
          let mover: LayoutObstacle = B;
          if (held(A) && held(B)) continue;
          if (pinB && !pinA) mover = A.kind === "card" || held(B) ? A : B;
          else if (pinA && pinB) {
            mover = held(A) ? B : held(B) ? A : (cardOrder.get(A.id) ?? 0) > (cardOrder.get(B.id) ?? 0) ? A : B;
          }
          const moverPinned = strictPinned(mover);
          const gx = moverPinned ? 0 : reqX;
          const gy = moverPinned ? 0 : reqY;
          if (!rectsViolateClearance(A.x, A.y, A.w, A.h, B.x, B.y, B.w, B.h, gx, gy)) {
            continue;
          }
          const other = mover === A ? B : A;
          const pos = { x: mover.x, y: mover.y };
          nudgeClear(pos, mover, other, other, reqX, reqY);
          moveObstacle(mover, pos.x, pos.y);
          grid?.update(mover);
          if (mover.kind === "card") movedPinned.add(mover.id);
          movedAny = true;
          continue;
        }

        if (!rectsViolateClearance(A.x, A.y, A.w, A.h, B.x, B.y, B.w, B.h, reqX, reqY)) {
          continue;
        }

        const pushRightX = Math.ceil(A.x + A.w + reqX);
        const pushDownY = Math.ceil(A.y + A.h + reqY);
        const dxRight = pushRightX - B.x;
        const dyDown = pushDownY - B.y;

        const acx = A.x + A.w / 2;
        const acy = A.y + A.h / 2;
        const bcx = B.x + B.w / 2;
        const bcy = B.y + B.h / 2;

        if (bcx - acx > Math.abs(bcy - acy) * 1.35 && dxRight > 0 && dxRight <= dyDown) {
          moveObstacle(B, pushRightX, B.y);
        } else {
          moveObstacle(B, B.x, pushDownY);
        }
        grid?.update(B);
        movedAny = true;
      }
    }

    if (!movedAny) break;
  }

  return doc;
}

export function findOpenSpot(
  doc: FieldDocument,
  w = DEFAULT_CARD_W,
  h = DEFAULT_CARD_H,
  nearCard?: Card,
): { x: number; y: number } {
  const nearSz = nearCard ? estimateVisualCardSize(nearCard) : null;
  const startX = nearCard && nearSz ? nearCard.x + nearSz.w + 48 : 80;
  const startY = nearCard ? nearCard.y : 80;

  const stepX = Math.max(w + 56, 320);
  const stepY = Math.max(h + 44, 170);
  const maxScanX = startX + 16 * stepX + w + 128;
  const maxScanY = startY + 16 * stepY + h + 128;

  const collapsedBoxIds = new Set(doc.boxes.filter((b) => b.collapsed).map((b) => b.id));
  const useGrid = doc.cards.length > 64;
  let grid: SpatialHashGrid<SpatialRectItem> | null = null;
  if (useGrid) {
    grid = new SpatialHashGrid<SpatialRectItem>(512);
    for (const c of doc.cards) {
      if (c.boxId && collapsedBoxIds.has(c.boxId)) continue;
      if (
        c.x + c.w < startX - 128 ||
        c.x > maxScanX ||
        c.y + c.h < startY - 128 ||
        c.y > maxScanY
      ) {
        continue;
      }
      const sz = estimateVisualCardSize(c);
      grid.insert({ id: c.id, x: c.x, y: c.y, w: sz.w, h: sz.h });
    }
    for (const b of doc.boxes) {
      if (
        b.x + b.w < startX - 128 ||
        b.x > maxScanX ||
        b.y + b.h < startY - 128 ||
        b.y > maxScanY
      ) {
        continue;
      }
      grid.insert({ id: b.id, x: b.x, y: b.y, w: b.w, h: b.h });
    }
  }

  const isFree = (x: number, y: number): boolean => {
    if (grid) {
      const nearby = grid.queryRect(x - 32, y - 32, x + w + 32, y + h + 32);
      for (const item of nearby) {
        if (rectsViolateClearance(x, y, w, h, item.x, item.y, item.w, item.h, 32, 32)) {
          return false;
        }
      }
      return true;
    }
    for (const c of doc.cards) {
      if (c.boxId && collapsedBoxIds.has(c.boxId)) continue;
      const sz = estimateVisualCardSize(c);
      if (rectsViolateClearance(x, y, w, h, c.x, c.y, sz.w, sz.h, 32, 32)) {
        return false;
      }
    }
    for (const b of doc.boxes) {
      if (rectsViolateClearance(x, y, w, h, b.x, b.y, b.w, b.h, 32, 32)) {
        return false;
      }
    }
    return true;
  };

  if (isFree(startX, startY)) {
    return { x: startX, y: startY };
  }

  if (nearCard && nearSz) {
    const belowY = nearCard.y + nearSz.h + 48;
    if (isFree(nearCard.x, belowY)) {
      return { x: nearCard.x, y: belowY };
    }
  }

  for (let ring = 0; ring < 16; ring++) {
    for (let col = 0; col <= ring; col++) {
      for (let row = 0; row <= ring; row++) {
        if (col < ring && row < ring) continue;
        const x = startX + col * stepX;
        const y = startY + row * stepY;
        if (isFree(x, y)) {
          return { x, y };
        }
      }
    }
  }

  return {
    x: startX,
    y: startY + (doc.cards.length + 1) * stepY,
  };
}

/**
 * Deals a box's cards into columns, each card under the shortest column, with as few columns as
 * make the box wider than tall. A box whose cards are wired to each other keeps its own order.
 */
function reflowBox(doc: FieldDocument, box: Box): void {
  if (box.collapsed) return;
  const members = doc.cards.filter((c) => c.boxId === box.id).sort((a, b) => a.y - b.y || a.x - b.x);
  const ids = new Set(members.map((m) => m.id));
  if (members.length < 2 || doc.wires.some((w) => ids.has(w.fromId) && ids.has(w.toId))) return;
  const padX = 26, padTop = 50, padBottom = 28, gapX = 44, gapY = 36;
  const sizes = members.map((m) => estimateVisualCardSize(m));
  for (let k = 1; k <= members.length; k++) {
    const colW = new Array<number>(k).fill(0), colH = new Array<number>(k).fill(0);
    const at = sizes.map((sz) => {
      const c = colH.indexOf(Math.min(...colH));
      const y = colH[c]!;
      colW[c] = Math.max(colW[c]!, sz.w);
      colH[c] = y + sz.h + gapY;
      return [c, y] as const;
    });
    const w = padX * 2 + colW.reduce((a, b) => a + b, 0) + gapX * (k - 1);
    const h = padTop + padBottom + Math.max(...colH) - gapY;
    if (w < h && k < members.length) continue;
    members.forEach((m, i) => {
      const [c, y] = at[i]!;
      m.x = Math.round(box.x + padX + colW.slice(0, c).reduce((a, b) => a + b + gapX, 0));
      m.y = Math.round(box.y + padTop + y);
    });
    box.w = Math.round(w);
    box.h = Math.round(h);
    return;
  }
}

/**
 * Arranges a whole Field. Wired things run left to right in columns; the rest read like lines of
 * text, wrapping to a block about as wide as a screen. `order` (ids of boxes and loose cards) says
 * what is read first; without it, things keep the order they were in.
 */
export function autoLayoutField(doc: FieldDocument, order: string[] = []): FieldDocument {
  return holdLocked(doc, () => autoLayoutFieldRaw(doc, order));
}
function autoLayoutFieldRaw(doc: FieldDocument, order: string[] = []): FieldDocument {
  const rank = new Map(order.map((id, i) => [id, i]));
  const byOrder = (a: LayoutObstacle, b: LayoutObstacle) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9);
  // An explicit relayout replaces author placement.
  for (const c of doc.cards) {
    if (c.meta?.pinned) {
      const { pinned: _p, ...rest } = c.meta;
      c.meta = rest;
    }
  }
  // 1. Pack every box internally with tight topological fit so box dimensions are exact
  packAndFitBoxes(doc, true);
  for (const box of doc.boxes) reflowBox(doc, box);

  const boxIds = new Set(doc.boxes.map((b) => b.id));
  const cardById = new Map<string, Card>();
  for (const c of doc.cards) cardById.set(c.id, c);

  // Build top-level DAG nodes (each Box is one node; each unboxed Card is one node)
  const nodes = new Map<string, LayoutObstacle>();
  for (const box of doc.boxes) {
    if (box.collapsed) {
      box.w = COLLAPSED_BOX_W;
      box.h = COLLAPSED_BOX_H;
      continue;
    }
    const members = doc.cards.filter((c) => c.boxId === box.id);
    nodes.set(box.id, {
      kind: "box",
      id: box.id,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      box,
      members,
    });
  }
  for (const card of doc.cards) {
    if (card.boxId && boxIds.has(card.boxId)) continue;
    const sz = estimateVisualCardSize(card);
    nodes.set(card.id, {
      kind: "card",
      id: card.id,
      x: card.x,
      y: card.y,
      w: sz.w,
      h: sz.h,
      card,
    });
  }

  const mapToNodeId = (id: string): string | null => {
    if (nodes.has(id)) return id;
    const c = cardById.get(id);
    if (c?.boxId && nodes.has(c.boxId)) return c.boxId;
    return null;
  };

  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  const wiredNodeIds = new Set<string>();

  for (const id of nodes.keys()) {
    inDegree.set(id, 0);
    outgoing.set(id, []);
    incoming.set(id, []);
  }

  const edgeSet = new Set<string>();
  for (const w of doc.wires) {
    if (w.kind === "loop") continue;
    const u = mapToNodeId(w.fromId);
    const v = mapToNodeId(w.toId);
    if (!u || !v || u === v) continue;
    const key = `${u}->${v}`;
    if (edgeSet.has(key)) continue;
    edgeSet.add(key);
    outgoing.get(u)!.push(v);
    incoming.get(v)!.push(u);
    inDegree.set(v, (inDegree.get(v) ?? 0) + 1);
    wiredNodeIds.add(u);
    wiredNodeIds.add(v);
  }

  // Topological longest-path column assignment (Kahn's algorithm)
  const colOf = new Map<string, number>();
  const queue: string[] = [];
  for (const id of wiredNodeIds) {
    if ((inDegree.get(id) ?? 0) === 0) {
      colOf.set(id, 0);
      queue.push(id);
    }
  }

  const visited = new Set<string>(queue);
  while (queue.length > 0) {
    const u = queue.shift()!;
    const uCol = colOf.get(u) ?? 0;
    for (const v of outgoing.get(u) ?? []) {
      const nextCol = Math.max(colOf.get(v) ?? 0, uCol + 1);
      colOf.set(v, nextCol);
      const deg = (inDegree.get(v) ?? 1) - 1;
      inDegree.set(v, deg);
      if (deg <= 0 && !visited.has(v)) {
        visited.add(v);
        queue.push(v);
      }
    }
  }

  // Fallback for any nodes in un-looped cycles
  for (const id of wiredNodeIds) {
    if (!colOf.has(id)) colOf.set(id, 0);
  }

  // Group wired nodes by column
  const colGroups = new Map<number, LayoutObstacle[]>();
  let maxCol = -1;
  for (const id of wiredNodeIds) {
    const c = colOf.get(id) ?? 0;
    if (c > maxCol) maxCol = c;
    let list = colGroups.get(c);
    if (!list) {
      list = [];
      colGroups.set(c, list);
    }
    list.push(nodes.get(id)!);
  }

  const colGap = 152;
  const rowGap = 46;
  const boxRowGap = 64;
  let curX = 80;

  // Place each column vertically, aligning downstream nodes to parent centroids
  const placedCenterY = new Map<string, number>();
  let maxDagBottom = 80;

  for (let c = 0; c <= maxCol; c++) {
    const list = colGroups.get(c) ?? [];
    const desiredY = new Map<string, number>();
    for (const node of list) {
      const parents = (incoming.get(node.id) ?? []).filter((pid) =>
        placedCenterY.has(pid),
      );
      if (parents.length > 0) {
        const avgY =
          parents.reduce((s, pid) => s + placedCenterY.get(pid)!, 0) /
          parents.length;
        desiredY.set(node.id, avgY - node.h / 2);
      } else {
        desiredY.set(node.id, node.y);
      }
    }

    list.sort((a, b) => {
      // Put boxes first in col 0 for tidy left-hand context stacking
      if (c === 0 && a.kind !== b.kind) {
        return a.kind === "box" ? -1 : 1;
      }
      const dy = (desiredY.get(a.id) ?? 0) - (desiredY.get(b.id) ?? 0);
      if (dy !== 0) return dy;
      return byOrder(a, b) || a.id.localeCompare(b.id);
    });

    // A column taller than a couple of screens wraps into a block beside itself, so a fan-out
    // (one title wired to every box) never becomes a strip.
    const stackH = list.reduce((sum, n) => sum + n.h + boxRowGap, 0);
    const area = list.reduce((sum, n) => sum + (n.w + boxRowGap) * (n.h + boxRowGap), 0);
    const maxColH = stackH > 2400 ? Math.max(...list.map((n) => n.h), Math.sqrt(area)) : Infinity; // columns are as wide as their widest, so aim squarer than a screen
    let x = curX;
    let colW = DEFAULT_CARD_W;
    let cursorY = 80;
    let prevKind: "box" | "card" | null = null;

    for (const node of list) {
      const gap =
        prevKind === "box" && node.kind === "box" ? boxRowGap : rowGap;
      if (prevKind !== null && cursorY + gap + node.h > 80 + maxColH) {
        x += colW + boxRowGap;
        colW = DEFAULT_CARD_W;
        cursorY = 80;
        prevKind = null;
      }
      const minY = prevKind === null ? 80 : cursorY + gap;
      const targetY =
        c > 0 && (incoming.get(node.id)?.length ?? 0) > 0
          ? Math.max(minY, Math.round(desiredY.get(node.id) ?? minY))
          : minY;
      moveObstacle(node, x, targetY);
      placedCenterY.set(node.id, node.y + node.h / 2);
      cursorY = node.y + node.h;
      colW = Math.max(colW, node.w);
      prevKind = node.kind;
      if (cursorY > maxDagBottom) maxDagBottom = cursorY;
    }
    curX = x + colW + colGap;
  }

  // Place unwired nodes (boxes & standalone cards) neatly below the DAG
  const unwired = [...nodes.values()].filter((n) => !wiredNodeIds.has(n.id));
  if (unwired.length > 0) {
    unwired.sort((a, b) => byOrder(a, b) || a.y - b.y || a.x - b.x);
    const area = unwired.reduce((sum, n) => sum + (n.w + boxRowGap) * (n.h + boxRowGap), 0);
    const maxW = Math.max(...unwired.map((n) => n.w), Math.sqrt(area * 1.6));
    let x = 0;
    let y = wiredNodeIds.size > 0 ? maxDagBottom + boxRowGap : 80;
    let rowH = 0;
    for (const n of unwired) {
      if (x > 0 && x + n.w > maxW) {
        x = 0;
        y += rowH + boxRowGap;
        rowH = 0;
      }
      moveObstacle(n, 80 + x, y);
      x += n.w + boxRowGap;
      rowH = Math.max(rowH, n.h);
    }
  }

  resolveFieldOverlaps(doc);
  syncBoxMembership(doc);
  return doc;
}
