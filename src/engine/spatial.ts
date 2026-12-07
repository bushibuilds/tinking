import { DEFAULT_CARD_H, DEFAULT_CARD_W, DEFAULT_TERM_H } from "../constants.js";
import type { Box, Card, FieldDocument } from "../types.js";
import { parseCard } from "./parser.js";

function boxContainsPoint(box: Box, cx: number, cy: number): boolean {
  return (
    cx >= box.x &&
    cx <= box.x + box.w &&
    cy >= box.y &&
    cy <= box.y + box.h
  );
}

export function estimateCardHeight(card: Card): number {
  const parsed = parseCard(card.text);
  if (parsed.kind === "shell") {
    return Math.max(card.h, DEFAULT_TERM_H, 250);
  }
  const lines = card.text.split(/\r?\n/);
  let visualLines = 0;
  const charsPerLine = Math.max(24, Math.floor((card.w - 32) / 7.5));
  for (const line of lines) {
    visualLines += Math.max(1, Math.ceil(line.length / charsPerLine));
  }
  let est = 52 + visualLines * 20;
  if (parsed.kind === "data") {
    est = Math.max(est, 120 + Math.min(lines.length, 8) * 18);
  }
  if (parsed.kind === "result") {
    est = Math.max(est, 116);
  }
  if (card.meta?.attachments?.length) {
    est += card.meta.attachments.length * 96;
  }
  if (card.meta?.unfurls && Object.keys(card.meta.unfurls).length > 0) {
    est += Object.keys(card.meta.unfurls).length * 96;
  }
  return Math.max(card.h, Math.min(est, 420));
}

export function syncBoxMembership(doc: FieldDocument): FieldDocument {
  for (const card of doc.cards) {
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
  return doc;
}

export function moveBoxWithMembers(
  doc: FieldDocument,
  boxId: string,
  newX: number,
  newY: number,
): FieldDocument {
  const box = doc.boxes.find((b) => b.id === boxId);
  if (!box) return doc;

  const dx = newX - box.x;
  const dy = newY - box.y;
  box.x = newX;
  box.y = newY;

  for (const card of doc.cards) {
    if (card.boxId === boxId) {
      card.x += dx;
      card.y += dy;
    }
  }
  return doc;
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  pad = 28,
): boolean {
  return !(
    ax + aw + pad <= bx ||
    bx + bw + pad <= ax ||
    ay + ah + pad <= by ||
    by + bh + pad <= ay
  );
}

export function findOpenSpot(
  doc: FieldDocument,
  w = DEFAULT_CARD_W,
  h = DEFAULT_CARD_H,
  nearCard?: Card,
): { x: number; y: number } {
  const startX = nearCard ? nearCard.x + nearCard.w + 60 : 80;
  const startY = nearCard ? nearCard.y : 80;

  const isFree = (x: number, y: number): boolean => {
    for (const c of doc.cards) {
      if (rectsOverlap(x, y, w, h, c.x, c.y, c.w, estimateCardHeight(c))) {
        return false;
      }
    }
    return true;
  };

  if (isFree(startX, startY)) {
    return { x: startX, y: startY };
  }

  if (nearCard) {
    const belowY = nearCard.y + estimateCardHeight(nearCard) + 44;
    if (isFree(nearCard.x, belowY)) {
      return { x: nearCard.x, y: belowY };
    }
  }

  const stepX = Math.max(w + 56, 310);
  const stepY = Math.max(h + 44, 160);

  for (let ring = 0; ring < 12; ring++) {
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

export function autoLayoutField(doc: FieldDocument): FieldDocument {
  const cardById = new Map<string, Card>();
  for (const c of doc.cards) cardById.set(c.id, c);

  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  const wiredCardIds = new Set<string>();

  for (const c of doc.cards) {
    inDegree.set(c.id, 0);
    outgoing.set(c.id, []);
  }

  for (const w of doc.wires) {
    if (w.kind === "loop") continue;
    if (cardById.has(w.fromId) && cardById.has(w.toId) && w.fromId !== w.toId) {
      outgoing.get(w.fromId)!.push(w.toId);
      inDegree.set(w.toId, (inDegree.get(w.toId) ?? 0) + 1);
      wiredCardIds.add(w.fromId);
      wiredCardIds.add(w.toId);
    }
  }

  const boxedCardIds = new Set<string>();
  let boxCursorX = 80;
  const boxTopY = 80;
  let maxBoxBottom = 80;

  for (const box of doc.boxes) {
    const members = doc.cards.filter((c) => c.boxId === box.id);
    const padX = 24;
    const padTop = 52;
    const padBottom = 24;
    const gapY = 40;

    box.x = boxCursorX;
    box.y = boxTopY;

    let innerY = box.y + padTop;
    let maxMemberW = Math.max(box.w - padX * 2, DEFAULT_CARD_W);

    for (const m of members) {
      boxedCardIds.add(m.id);
      const mh = estimateCardHeight(m);
      m.x = box.x + padX;
      m.y = innerY;
      innerY += mh + gapY;
      if (m.w > maxMemberW) maxMemberW = m.w;
    }

    box.w = Math.max(box.w, maxMemberW + padX * 2);
    box.h = Math.max(
      box.h,
      members.length > 0 ? innerY - box.y - gapY + padBottom : box.h,
    );

    boxCursorX += box.w + 60;
    if (box.y + box.h > maxBoxBottom) {
      maxBoxBottom = box.y + box.h;
    }
  }

  const colOf = new Map<string, number>();
  const queue: string[] = [];

  for (const id of wiredCardIds) {
    if (boxedCardIds.has(id)) continue;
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
      if (boxedCardIds.has(v)) continue;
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

  for (const id of wiredCardIds) {
    if (!boxedCardIds.has(id) && !colOf.has(id)) {
      colOf.set(id, 0);
    }
  }

  const dagStartY = doc.boxes.length > 0 ? maxBoxBottom + 60 : 80;
  const colCursorY = new Map<number, number>();
  let maxDagY = dagStartY;

  const wiredList = doc.cards.filter(
    (c) => wiredCardIds.has(c.id) && !boxedCardIds.has(c.id),
  );
  wiredList.sort((a, b) => (colOf.get(a.id) ?? 0) - (colOf.get(b.id) ?? 0));

  for (const card of wiredList) {
    const col = colOf.get(card.id) ?? 0;
    const y = colCursorY.get(col) ?? dagStartY;
    const estH = estimateCardHeight(card);
    card.x = 80 + col * 340;
    card.y = y;
    colCursorY.set(col, y + estH + 44);
    if (card.y + estH > maxDagY) {
      maxDagY = card.y + estH;
    }
  }

  const unwired = doc.cards.filter(
    (c) => !wiredCardIds.has(c.id) && !boxedCardIds.has(c.id),
  );
  const gridStartY = wiredList.length > 0 ? maxDagY + 60 : dagStartY;
  const cols = 3;
  const gridColY = new Array<number>(cols).fill(gridStartY);
  unwired.forEach((card, idx) => {
    const col = idx % cols;
    const estH = estimateCardHeight(card);
    card.x = 80 + col * 340;
    card.y = gridColY[col]!;
    gridColY[col] = card.y + estH + 44;
  });

  syncBoxMembership(doc);
  return doc;
}
