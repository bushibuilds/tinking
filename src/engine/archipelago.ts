import { randomUUID } from "./host.js";
import type { Author, Box, Card, FieldDocument, TextStyle } from "../types.js";
import { estimateVisualCardSize, moveBoxWithMembers, recomputeBoxBounds } from "./spatial.js";

export type CompassSlot =
  | "center"
  | "north"
  | "northeast"
  | "east"
  | "southeast"
  | "south"
  | "southwest"
  | "west"
  | "northwest";

export interface ArchipelagoZoneSpec {
  id?: string;
  title?: string;
  color?: string;
  headerCardId?: string;
  slot?: CompassSlot;
  topology?: "preserve" | "constellation" | "pods" | "auto";
  heroCardId?: string;
  cardIds?: string[];
  boxIds?: string[];
}

export interface ArchipelagoSpec {
  center?: string[];
  zones: ArchipelagoZoneSpec[];
}

const HEX6_RE = /^#[0-9a-f]{6}$/i;
const BROWSER_RE = /^\s*\/(?:browser|web)\s+https?:\/\/\S+/i;
const MODEL3D_RE = /\.(?:stl|glb|gltf|obj|3mf)$/i;
const DOC_RE = /\.(?:pdf|docx)$/i;
const PALETTE = ["#1d4ed8", "#0f766e", "#7c3aed", "#b45309", "#be123c", "#0284c7", "#4f46e5", "#15803d"];

const SLOT_COORDS: Record<CompassSlot, [number, number]> = {
  northwest: [0, 0],
  north: [1, 0],
  northeast: [2, 0],
  west: [0, 1],
  center: [1, 1],
  east: [2, 1],
  southwest: [0, 2],
  south: [1, 2],
  southeast: [2, 2],
};

const FALLBACK_SLOT_ORDER: CompassSlot[] = [
  "northwest",
  "northeast",
  "west",
  "east",
  "southwest",
  "southeast",
  "north",
  "south",
];

interface PlacedUnit {
  kind: "card" | "box";
  id: string;
  rx: number;
  ry: number;
  w: number;
  h: number;
}

interface IslandLayout {
  slot: CompassSlot;
  units: PlacedUnit[];
  w: number;
  h: number;
}

function isModel3dCard(c: Card): boolean {
  return Boolean(c.meta?.attachments?.some((a) => a.kind === "model3d" || MODEL3D_RE.test(a.name)));
}

function isDocCard(c: Card): boolean {
  return Boolean(c.meta?.attachments?.some((a) => a.kind === "document" || DOC_RE.test(a.name)));
}

function isWideMediaCard(c: Card, sz: { w: number; h: number }): boolean {
  return BROWSER_RE.test(c.text) || isDocCard(c) || sz.w >= 560 || sz.h >= 480;
}

function isShortPillOrLink(c: Card, sz: { w: number; h: number }): boolean {
  if (BROWSER_RE.test(c.text) || (c.meta?.attachments?.length ?? 0) > 0) return false;
  const trimmed = c.text.trim();
  if (!trimmed || trimmed.includes("\n") || trimmed.length > 120) return false;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return true;
  return Boolean(c.meta?.textStyle?.bg) && sz.h <= 240;
}

function rectOverlaps(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  pad = 12,
): boolean {
  return ax < bx + bw + pad && bx < ax + aw + pad && ay < by + bh + pad && by < ay + ah + pad;
}

function unitsAreNonOverlapping(
  cards: Card[],
  sizes: Map<string, { w: number; h: number }>,
  pad = -8,
): boolean {
  for (let i = 0; i < cards.length; i++) {
    const a = cards[i]!;
    const sa = sizes.get(a.id)!;
    for (let j = i + 1; j < cards.length; j++) {
      const b = cards[j]!;
      const sb = sizes.get(b.id)!;
      if (rectOverlaps(a.x, a.y, sa.w, sa.h, b.x, b.y, sb.w, sb.h, pad)) return false;
    }
  }
  return true;
}

/** Finds human-created pill/link cards paired with a human-created image card so they stay fused atomically. */
function findHumanPillPhotoPairs(
  cards: Card[],
  sizes: Map<string, { w: number; h: number }>,
  wires: FieldDocument["wires"],
): { pillByPhotoId: Map<string, Card>; fusedPillIds: Set<string> } {
  const pillByPhotoId = new Map<string, Card>();
  const fusedPillIds = new Set<string>();
  const idSet = new Set(cards.map((c) => c.id));
  const wiredPairs = new Set<string>();
  for (const w of wires) {
    if (idSet.has(w.fromId) && idSet.has(w.toId)) {
      wiredPairs.add(`${w.fromId}|${w.toId}`);
      wiredPairs.add(`${w.toId}|${w.fromId}`);
    }
  }
  const humanPhotos = cards.filter(
    (c) => c.author === "user" && !c.meta?.textOrigin && c.meta?.attachments?.some((a) => a.kind === "image"),
  );
  for (const p of cards) {
    if (p.author !== "user" || p.meta?.textOrigin) continue;
    const ps = sizes.get(p.id)!;
    if (!isShortPillOrLink(p, ps)) continue;
    let bestPhoto: Card | null = null;
    let bestScore = Infinity;
    for (const o of humanPhotos) {
      if (o.id === p.id || pillByPhotoId.has(o.id)) continue;
      const os = sizes.get(o.id)!;
      const isWired = wiredPairs.has(`${p.id}|${o.id}`);
      const xOverlap = Math.min(p.x + ps.w, o.x + os.w) - Math.max(p.x, o.x);
      const vGap = o.y - (p.y + ps.h);
      const isStackedAbove = xOverlap >= 40 && vGap >= -24 && vGap <= 240;
      if (!isWired && !isStackedAbove) continue;
      const score = isStackedAbove ? Math.abs(vGap) : 300 + Math.hypot(p.x - o.x, p.y - o.y);
      if (score < bestScore) {
        bestScore = score;
        bestPhoto = o;
      }
    }
    if (bestPhoto) {
      pillByPhotoId.set(bestPhoto.id, p);
      fusedPillIds.add(p.id);
    }
  }
  return { pillByPhotoId, fusedPillIds };
}

/** Lays out a radial constellation pod: optional pill above hero, hero centered, satellites in an arc, wide docs flanking. */
function layoutConstellationPod(
  cards: Card[],
  sizes: Map<string, { w: number; h: number }>,
  wires: FieldDocument["wires"],
  explicitHeroId?: string,
): { units: PlacedUnit[]; w: number; h: number } {
  if (cards.length === 0) return { units: [], w: 0, h: 0 };
  if (cards.length === 1) {
    const c = cards[0]!;
    const s = sizes.get(c.id)!;
    return { units: [{ kind: "card", id: c.id, rx: 0, ry: 0, w: s.w, h: s.h }], w: s.w, h: s.h };
  }
  const idSet = new Set(cards.map((c) => c.id));
  const deg = new Map<string, number>();
  for (const w of wires) {
    if (idSet.has(w.fromId) && idSet.has(w.toId)) {
      deg.set(w.fromId, (deg.get(w.fromId) ?? 0) + 1);
      deg.set(w.toId, (deg.get(w.toId) ?? 0) + 1);
    }
  }
  const { pillByPhotoId, fusedPillIds } = findHumanPillPhotoPairs(cards, sizes, wires);
  const fusedHero = !explicitHeroId ? cards.find((c) => pillByPhotoId.has(c.id)) : undefined;
  const hero =
    (explicitHeroId ? cards.find((c) => c.id === explicitHeroId) : undefined) ??
    fusedHero ??
    [...cards].sort((a, b) => {
      const da = deg.get(a.id) ?? 0;
      const db = deg.get(b.id) ?? 0;
      if (db !== da) return db - da;
      const ia = a.meta?.attachments?.some((x) => x.kind === "image") ? 1 : 0;
      const ib = b.meta?.attachments?.some((x) => x.kind === "image") ? 1 : 0;
      return ib - ia;
    })[0]!;
  const heroSz = sizes.get(hero.id)!;

  const rest = cards.filter((c) => c.id !== hero.id && !fusedPillIds.has(c.id));
  const pill = pillByPhotoId.get(hero.id) ?? rest.find((c) => isShortPillOrLink(c, sizes.get(c.id)!));
  const wideFlank = rest.filter((c) => c.id !== pill?.id && isWideMediaCard(c, sizes.get(c.id)!) && !isModel3dCard(c));
  const sats = rest.filter((c) => c.id !== pill?.id && !wideFlank.includes(c));

  const raw: PlacedUnit[] = [];
  const maxSatW = sats.length ? Math.max(...sats.map((c) => Math.min(sizes.get(c.id)!.w, 420))) : 280;
  const maxSatH = sats.length ? Math.max(...sats.map((c) => Math.min(sizes.get(c.id)!.h, 300))) : 220;
  const rx = Math.round(heroSz.w / 2 + maxSatW / 2 + 96);
  const ry = Math.round(heroSz.h / 2 + maxSatH / 2 + 88);

  const cx = 0;
  const cy = 0;
  raw.push({ kind: "card", id: hero.id, rx: Math.round(cx - heroSz.w / 2), ry: Math.round(cy - heroSz.h / 2), w: heroSz.w, h: heroSz.h });

  if (pill) {
    const ps = sizes.get(pill.id)!;
    raw.push({
      kind: "card",
      id: pill.id,
      rx: Math.round(cx - ps.w / 2),
      ry: Math.round(cy - heroSz.h / 2 - ps.h - 28),
      w: ps.w,
      h: ps.h,
    });
  }

  const n = sats.length;
  sats.forEach((sat, i) => {
    const ss = sizes.get(sat.id)!;
    // Fan 1-5 satellites in a graceful lower/side exploded-anatomy arc; 6+ distribute around full ellipse avoiding top pill
    const angle =
      n <= 5
        ? Math.PI * 0.08 + (n === 1 ? Math.PI * 0.42 : (i / (n - 1)) * Math.PI * 0.84)
        : -Math.PI * 0.12 + (i / n) * Math.PI * 2;
    let sx = Math.round(cx + Math.cos(angle) * rx - ss.w / 2);
    let sy = Math.round(cy + Math.sin(angle) * ry - ss.h / 2);
    for (let t = 0; t < 20; t++) {
      if (!raw.some((o) => rectOverlaps(sx, sy, ss.w, ss.h, o.rx, o.ry, o.w, o.h, 28))) break;
      sx += Math.round(Math.cos(angle) * 44) || 44;
      sy += Math.round(Math.sin(angle) * 44) || 44;
    }
    raw.push({ kind: "card", id: sat.id, rx: sx, ry: sy, w: ss.w, h: ss.h });
  });

  if (wideFlank.length > 0) {
    const curMinX = Math.min(...raw.map((u) => u.rx));
    const curMaxY = Math.max(...raw.map((u) => u.ry + u.h));
    let fx = curMinX;
    let fy = curMaxY + 56;
    for (const wf of wideFlank) {
      const ws = sizes.get(wf.id)!;
      const wfPill = pillByPhotoId.get(wf.id);
      if (wfPill) {
        const wps = sizes.get(wfPill.id)!;
        const blockW = Math.max(ws.w, wps.w);
        raw.push({ kind: "card", id: wfPill.id, rx: Math.round(fx + (blockW - wps.w) / 2), ry: Math.round(fy), w: wps.w, h: wps.h });
        raw.push({ kind: "card", id: wf.id, rx: Math.round(fx + (blockW - ws.w) / 2), ry: Math.round(fy + wps.h + 24), w: ws.w, h: ws.h });
        fx += blockW + 48;
      } else {
        raw.push({ kind: "card", id: wf.id, rx: Math.round(fx), ry: Math.round(fy), w: ws.w, h: ws.h });
        fx += ws.w + 48;
      }
    }
  }

  const minX = Math.min(...raw.map((u) => u.rx));
  const minY = Math.min(...raw.map((u) => u.ry));
  const norm = raw.map((u) => ({ ...u, rx: Math.round(u.rx - minX), ry: Math.round(u.ry - minY) }));
  const w = Math.max(...norm.map((u) => u.rx + u.w));
  const h = Math.max(...norm.map((u) => u.ry + u.h));
  return { units: norm, w, h };
}

/** Lays out a cohesive Device/Topic Pod: short blurbs/photos/STLs across top, wide /browser or PDF cleanly below. */
function layoutDevicePod(
  cards: Card[],
  sizes: Map<string, { w: number; h: number }>,
  wires: FieldDocument["wires"],
): { units: PlacedUnit[]; w: number; h: number } {
  if (cards.length === 0) return { units: [], w: 0, h: 0 };
  if (cards.length === 1) {
    const c = cards[0]!;
    const s = sizes.get(c.id)!;
    return { units: [{ kind: "card", id: c.id, rx: 0, ry: 0, w: s.w, h: s.h }], w: s.w, h: s.h };
  }

  // If this pod is a human-crafted radial hub (3+ human cards, non-overlapping, with >= 3 internal wires), preserve it!
  const idSet = new Set(cards.map((c) => c.id));
  const internalWires = wires.filter((w) => idSet.has(w.fromId) && idSet.has(w.toId));
  const humanCount = cards.filter((c) => c.author === "user" && !c.meta?.textOrigin).length;
  if (humanCount >= 4 && internalWires.length >= 3 && unitsAreNonOverlapping(cards, sizes)) {
    const minX = Math.min(...cards.map((c) => c.x));
    const minY = Math.min(...cards.map((c) => c.y));
    const units: PlacedUnit[] = cards.map((c) => {
      const s = sizes.get(c.id)!;
      return { kind: "card", id: c.id, rx: Math.round(c.x - minX), ry: Math.round(c.y - minY), w: s.w, h: s.h };
    });
    return {
      units,
      w: Math.max(...units.map((u) => u.rx + u.w)),
      h: Math.max(...units.map((u) => u.ry + u.h)),
    };
  }

  // If pod has >= 2 3D .STL models + a hero/photo, use exploded-anatomy constellation inside the pod!
  const stlCount = cards.filter(isModel3dCard).length;
  if (stlCount >= 2 && cards.length >= 3) {
    return layoutConstellationPod(cards, sizes, wires);
  }

  // Separate: fused human pill+photo pairs, accent link pills, compact top items (blurb, photo, STL), and wide media (/browser, PDF).
  const { pillByPhotoId, fusedPillIds } = findHumanPillPhotoPairs(cards, sizes, wires);
  const pills: Card[] = [];
  const topCompact: Card[] = [];
  const wideMedia: Card[] = [];
  for (const c of cards) {
    if (fusedPillIds.has(c.id)) continue;
    const s = sizes.get(c.id)!;
    if (isShortPillOrLink(c, s) && cards.length >= 2) pills.push(c);
    else if (isWideMediaCard(c, s) && !isModel3dCard(c)) wideMedia.push(c);
    else topCompact.push(c);
  }

  // Put text blurbs before photos/STLs in topCompact
  topCompact.sort((a, b) => {
    const ma = (a.meta?.attachments?.length ?? 0) > 0 ? 1 : 0;
    const mb = (b.meta?.attachments?.length ?? 0) > 0 ? 1 : 0;
    if (ma !== mb) return ma - mb;
    return a.y - b.y || a.x - b.x;
  });

  const units: PlacedUnit[] = [];
  let curY = 0;
  let maxW = 0;

  if (pills.length > 0 && topCompact.length === 0 && wideMedia.length > 0) {
    // Tight pill-over-photo/browser vignette (e.g. https://github.com/Gliax over Glia photo)
    const firstWideW = sizes.get(wideMedia[0]!.id)!.w;
    let px = 0;
    let pillH = 0;
    for (const p of pills) {
      const ps = sizes.get(p.id)!;
      const centeredX = pills.length === 1 ? Math.max(0, Math.round((firstWideW - ps.w) / 2)) : px;
      units.push({ kind: "card", id: p.id, rx: centeredX, ry: curY, w: ps.w, h: ps.h });
      px += ps.w + 32;
      pillH = Math.max(pillH, ps.h);
      maxW = Math.max(maxW, centeredX + ps.w);
    }
    curY += pillH + 24;
  } else {
    // Any loose pills go with topCompact
    for (const p of pills) topCompact.push(p);
  }

  const placeItem = (c: Card, x: number, y: number): { w: number; h: number } => {
    const s = sizes.get(c.id)!;
    const fp = pillByPhotoId.get(c.id);
    if (!fp) {
      units.push({ kind: "card", id: c.id, rx: x, ry: y, w: s.w, h: s.h });
      return s;
    }
    const ps = sizes.get(fp.id)!;
    const bw = Math.max(s.w, ps.w);
    units.push({ kind: "card", id: fp.id, rx: x + Math.round((bw - ps.w) / 2), ry: y, w: ps.w, h: ps.h });
    units.push({ kind: "card", id: c.id, rx: x + Math.round((bw - s.w) / 2), ry: y + ps.h + 24, w: s.w, h: s.h });
    return { w: bw, h: ps.h + 24 + s.h };
  };

  if (topCompact.length > 0) {
    let tx = 0;
    let rowH = 0;
    for (const c of topCompact) {
      const fp = pillByPhotoId.get(c.id);
      const itemW = fp ? Math.max(sizes.get(c.id)!.w, sizes.get(fp.id)!.w) : sizes.get(c.id)!.w;
      if (tx > 0 && tx + itemW > 1120) {
        tx = 0;
        curY += rowH + 36;
        rowH = 0;
      }
      const placed = placeItem(c, tx, curY);
      tx += placed.w + 38;
      rowH = Math.max(rowH, placed.h);
      maxW = Math.max(maxW, tx - 38);
    }
    curY += rowH + (wideMedia.length > 0 ? 44 : 0);
  }

  if (wideMedia.length > 0) {
    // Prefer /browser before PDFs when stacked
    wideMedia.sort((a, b) => (BROWSER_RE.test(a.text) ? 0 : 1) - (BROWSER_RE.test(b.text) ? 0 : 1));
    let wx = 0;
    let rowH = 0;
    for (const c of wideMedia) {
      const fp = pillByPhotoId.get(c.id);
      const itemW = fp ? Math.max(sizes.get(c.id)!.w, sizes.get(fp.id)!.w) : sizes.get(c.id)!.w;
      if (wx > 0 && wx + itemW > 1200) {
        wx = 0;
        curY += rowH + 44;
        rowH = 0;
      }
      const placed = placeItem(c, wx, curY);
      wx += placed.w + 44;
      rowH = Math.max(rowH, placed.h);
      maxW = Math.max(maxW, wx - 44);
    }
    curY += rowH;
  }

  return { units, w: Math.max(maxW, 248), h: Math.max(curY, 98) };
}

/** Lays out one thematic Island internally (header banner + compact 2D grid of Device Pods & Boxes). */
function layoutZoneInternal(
  doc: FieldDocument,
  zone: ArchipelagoZoneSpec,
  zoneCards: Card[],
  zoneBoxes: Box[],
  headerCard: Card | null,
  sizes: Map<string, { w: number; h: number }>,
): { units: PlacedUnit[]; w: number; h: number; preservedIds: Set<string> } {
  const units: PlacedUnit[] = [];
  const preservedIds = new Set<string>();
  let bodyTop = 0;
  let totalW = 0;

  if (headerCard) {
    const hs = sizes.get(headerCard.id)!;
    units.push({ kind: "card", id: headerCard.id, rx: 0, ry: 0, w: hs.w, h: hs.h });
    bodyTop = hs.h + 120;
    totalW = Math.max(totalW, hs.w);
  }

  const bodyCards = zoneCards.filter((c) => !headerCard || c.id !== headerCard.id);
  const topo = zone.topology ?? "auto";

  // Preserve mode (or any human-crafted radial constellation, even if AI wrote topology="constellation"):
  // keep relative (dx, dy) of cards intact and place boxes cleanly beside.
  const humanCardCount = bodyCards.filter((c) => c.author === "user" && !c.meta?.textOrigin).length;
  const bodyIds = new Set(bodyCards.map((c) => c.id));
  const internalWires = doc.wires.filter((w) => bodyIds.has(w.fromId) && bodyIds.has(w.toId));
  const hasHumanConstellation =
    bodyCards.length >= 4 &&
    humanCardCount >= Math.max(4, Math.ceil(bodyCards.length * 0.6)) &&
    internalWires.length >= 3 &&
    unitsAreNonOverlapping(bodyCards, sizes, -36);

  if (
    (topo === "preserve" || (hasHumanConstellation && topo !== "pods")) &&
    bodyCards.length > 0 &&
    unitsAreNonOverlapping(bodyCards, sizes, -36)
  ) {
    const minX = Math.min(...bodyCards.map((c) => c.x));
    const minY = Math.min(...bodyCards.map((c) => c.y));
    let maxRight = 0;
    let maxBot = bodyTop;
    for (const c of bodyCards) {
      const s = sizes.get(c.id)!;
      const rx = Math.round(c.x - minX);
      const ry = Math.round(bodyTop + (c.y - minY));
      units.push({ kind: "card", id: c.id, rx, ry, w: s.w, h: s.h });
      preservedIds.add(c.id);
      maxRight = Math.max(maxRight, rx + s.w);
      maxBot = Math.max(maxBot, ry + s.h);
    }
    let bx = maxRight + 110;
    for (const b of zoneBoxes) {
      units.push({ kind: "box", id: b.id, rx: Math.round(bx), ry: bodyTop, w: b.w, h: b.h });
      maxRight = Math.max(maxRight, bx + b.w);
      maxBot = Math.max(maxBot, bodyTop + b.h);
      bx += b.w + 96;
    }
    return { units, w: Math.max(totalW, maxRight), h: Math.max(bodyTop, maxBot), preservedIds };
  }

  if (topo === "constellation" && bodyCards.length > 0) {
    const cPod = layoutConstellationPod(bodyCards, sizes, doc.wires, zone.heroCardId);
    let maxRight = cPod.w;
    let maxBot = bodyTop + cPod.h;
    for (const u of cPod.units) units.push({ ...u, ry: bodyTop + u.ry });
    let bx = cPod.w + 110;
    for (const b of zoneBoxes) {
      units.push({ kind: "box", id: b.id, rx: Math.round(bx), ry: bodyTop, w: b.w, h: b.h });
      maxRight = Math.max(maxRight, bx + b.w);
      maxBot = Math.max(maxBot, bodyTop + b.h);
      bx += b.w + 96;
    }
    return { units, w: Math.max(totalW, maxRight), h: Math.max(bodyTop, maxBot), preservedIds };
  }

  // Group bodyCards into connected components (Device/Topic Pods) via wires + tight vertical pill-photo proximity.
  const adj = new Map<string, Set<string>>();
  for (const c of bodyCards) adj.set(c.id, new Set());
  for (const w of doc.wires) {
    if (bodyIds.has(w.fromId) && bodyIds.has(w.toId)) {
      adj.get(w.fromId)!.add(w.toId);
      adj.get(w.toId)!.add(w.fromId);
    }
  }
  // Link tightly paired short pill/caption directly above/below a photo or /browser card (within 110px vertically & aligned in X).
  for (const p of bodyCards) {
    const ps = sizes.get(p.id)!;
    if (!isShortPillOrLink(p, ps)) continue;
    let best: Card | null = null;
    let bestDist = 140;
    for (const o of bodyCards) {
      if (o.id === p.id) continue;
      const os = sizes.get(o.id)!;
      if (!isWideMediaCard(o, os) && !(o.meta?.attachments?.length)) continue;
      const xOverlap = Math.min(p.x + ps.w, o.x + os.w) - Math.max(p.x, o.x);
      if (xOverlap < 40) continue;
      const vGap = p.y < o.y ? o.y - (p.y + ps.h) : p.y - (o.y + os.h);
      if (vGap >= -20 && vGap < bestDist) {
        bestDist = vGap;
        best = o;
      }
    }
    if (best) {
      adj.get(p.id)!.add(best.id);
      adj.get(best.id)!.add(p.id);
    }
  }

  const visited = new Set<string>();
  const rawPods: Card[][] = [];
  const sortedBody = [...bodyCards].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const start of sortedBody) {
    if (visited.has(start.id)) continue;
    const comp: Card[] = [];
    const q = [start];
    visited.add(start.id);
    while (q.length > 0) {
      const cur = q.shift()!;
      comp.push(cur);
      for (const nid of adj.get(cur.id) ?? []) {
        if (visited.has(nid)) continue;
        const nc = bodyCards.find((x) => x.id === nid);
        if (nc) {
          visited.add(nid);
          q.push(nc);
        }
      }
    }
    rawPods.push(comp);
  }

  // Build layout blocks for each Pod and each Box
  const blocks: Array<{ units: PlacedUnit[]; w: number; h: number }> = rawPods.map((pod) =>
    layoutDevicePod(pod, sizes, doc.wires),
  );
  for (const b of zoneBoxes) {
    blocks.push({ units: [{ kind: "box", id: b.id, rx: 0, ry: 0, w: b.w, h: b.h }], w: b.w, h: b.h });
  }

  // Arrange blocks in a widescreen 3-column grid (1-2 for small zones) so every Island stays horizontal & scannable
  const cols = blocks.length <= 1 ? 1 : blocks.length === 2 ? 2 : 3;
  const POD_GAP_X = 110;
  const POD_GAP_Y = 100;
  const colWidths = new Array<number>(cols).fill(0);
  blocks.forEach((bl, idx) => {
    const col = idx % cols;
    colWidths[col] = Math.max(colWidths[col]!, bl.w);
  });
  const colX: number[] = [];
  let accX = 0;
  for (let c = 0; c < cols; c++) {
    colX.push(accX);
    accX += colWidths[c]! + POD_GAP_X;
  }

  let curY = bodyTop;
  let maxRight = totalW;
  for (let rowStart = 0; rowStart < blocks.length; rowStart += cols) {
    let rowH = 0;
    for (let c = 0; c < cols && rowStart + c < blocks.length; c++) {
      const bl = blocks[rowStart + c]!;
      const ox = colX[c]!;
      for (const u of bl.units) {
        units.push({ ...u, rx: Math.round(ox + u.rx), ry: Math.round(curY + u.ry) });
      }
      maxRight = Math.max(maxRight, ox + bl.w);
      rowH = Math.max(rowH, bl.h);
    }
    curY += rowH + POD_GAP_Y;
  }
  const finalH = blocks.length > 0 ? curY - POD_GAP_Y : bodyTop;
  return { units, w: Math.max(totalW, maxRight), h: Math.max(bodyTop, finalH), preservedIds };
}

/**
 * Arranges a Field as a true 2D Spatial Archipelago around a Central Thesis Plaza (0, 0),
 * with thematic Islands placed across West/Center/East & North/Middle/South compass slots
 * separated by wide negative-space boulevards (target widescreen ~1.5-1.8:1 aspect ratio).
 */
export function applyArchipelagoLayout(
  doc: FieldDocument,
  spec: ArchipelagoSpec,
  askerId: string,
  author: Author,
): { keptCardIds: Set<string> } {
  const keptCardIds = new Set<string>();
  if (__SITE__) return { keptCardIds };
  if (!spec || !Array.isArray(spec.zones) || spec.zones.length === 0) return { keptCardIds };

  const cardById = new Map(doc.cards.map((c) => [c.id, c]));
  const boxById = new Map(doc.boxes.map((b) => [b.id, b]));
  for (const b of doc.boxes) {
    if (!b.locked) recomputeBoxBounds(doc, b.id);
  }

  const sizes = new Map<string, { w: number; h: number }>();
  for (const c of doc.cards) sizes.set(c.id, estimateVisualCardSize(c));

  const assignedCards = new Set<string>([askerId]);
  const assignedBoxes = new Set<string>();

  // 1. Central Thesis Plaza cards (unclip any giant display card whose fixed h is shorter than its wrapped lines)
  const centerCards: Card[] = [];
  for (const cid of spec.center ?? []) {
    const c = cardById.get(cid);
    if (!c || c.locked || assignedCards.has(c.id) || c.boxId) continue;
    if ((c.meta?.textStyle?.size ?? 0) >= 32) {
      const est = estimateVisualCardSize({
        ...c,
        meta: { ...(c.meta ?? {}), userResizedH: undefined, measuredH: undefined },
      });
      if (est.h > (c.h || 0)) {
        c.h = est.h;
        if (c.meta) {
          delete c.meta.userResizedH;
          delete c.meta.measuredH;
        }
        sizes.set(c.id, { w: est.w, h: est.h });
      }
    }
    assignedCards.add(c.id);
    keptCardIds.add(c.id);
    centerCards.push(c);
  }

  // 2. Gather each zone's header, cards, and boxes
  interface ResolvedZone {
    spec: ArchipelagoZoneSpec;
    header: Card | null;
    cards: Card[];
    boxes: Box[];
    slot: CompassSlot;
  }
  const usedSlots = new Set<CompassSlot>();
  if (centerCards.length > 0) usedSlots.add("center");

  const resolvedZones: ResolvedZone[] = [];
  const nowIso = new Date().toISOString();

  spec.zones.slice(0, 10).forEach((z, idx) => {
    const zBoxes: Box[] = [];
    for (const bid of z.boxIds ?? []) {
      const b = boxById.get(bid);
      if (!b || b.locked || assignedBoxes.has(b.id)) continue;
      assignedBoxes.add(b.id);
      zBoxes.push(b);
      for (const m of doc.cards) {
        if (m.boxId === b.id) {
          assignedCards.add(m.id);
          keptCardIds.add(m.id);
        }
      }
    }

    let header: Card | null = null;
    if (z.headerCardId) {
      const hc = cardById.get(z.headerCardId);
      if (hc && !hc.locked && !assignedCards.has(hc.id) && !hc.boxId) {
        header = hc;
        assignedCards.add(hc.id);
        keptCardIds.add(hc.id);
      }
    }

    const zCards: Card[] = [];
    for (const cid of z.cardIds ?? []) {
      const c = cardById.get(cid);
      if (!c || c.locked || assignedCards.has(c.id)) continue;
      if (c.boxId && boxById.has(c.boxId)) {
        // Card belongs to a box — pull its box into this zone if unassigned
        if (!assignedBoxes.has(c.boxId)) {
          const b = boxById.get(c.boxId)!;
          if (!b.locked) {
            assignedBoxes.add(b.id);
            zBoxes.push(b);
            for (const m of doc.cards) {
              if (m.boxId === b.id) {
                assignedCards.add(m.id);
                keptCardIds.add(m.id);
              }
            }
          }
        }
        continue;
      }
      assignedCards.add(c.id);
      keptCardIds.add(c.id);
      zCards.push(c);
    }

    // Create a crisp floating display banner if zone has a title but no existing header card
    if (!header && z.title && z.title.trim() && (zCards.length > 0 || zBoxes.length > 0)) {
      const cleanTitle = z.title.trim().slice(0, 120);
      const fill = typeof z.color === "string" && HEX6_RE.test(z.color) ? z.color.toLowerCase() : PALETTE[idx % PALETTE.length]!;
      const estW = Math.min(1160, Math.max(460, Math.round(cleanTitle.length * 32 + 96)));
      const bannerStyle: TextStyle = { size: 56, weight: "bold", bg: "solid", fill, color: "#ffffff" };
      const newBanner: Card = {
        id: `card_${randomUUID().slice(0, 8)}`,
        x: 0,
        y: 0,
        w: estW,
        h: 112,
        text: cleanTitle,
        color: "paper",
        boxId: null,
        locked: false,
        author,
        adoptedHash: null,
        status: "idle",
        lastOutput: null,
        lastError: null,
        lastRunAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        meta: {
          sourceStepId: askerId,
          textStyle: bannerStyle,
          userResized: true,
          pinned: true,
        },
      };
      doc.cards.push(newBanner);
      cardById.set(newBanner.id, newBanner);
      sizes.set(newBanner.id, { w: estW, h: 112 });
      assignedCards.add(newBanner.id);
      keptCardIds.add(newBanner.id);
      header = newBanner;
    }

    // Auto-fit single-line section banners (both reused and newly minted) so titles stay on 1 crisp horizontal line
    if (header && !header.locked) {
      const cleanBanner = header.text.trim();
      const hFont = header.meta?.textStyle?.size ?? 56;
      if (!cleanBanner.includes("\n") && cleanBanner.length <= 52 && hFont >= 28) {
        header.w = Math.min(1560, Math.max(header.w || 460, Math.ceil(cleanBanner.length * hFont * 0.64 + 112)));
        header.h = Math.ceil(hFont * 1.35 + 56);
        header.meta = { ...(header.meta ?? {}), userResized: true };
        delete header.meta.userResizedH;
        delete header.meta.measuredH;
        sizes.set(header.id, { w: header.w, h: header.h });
      }
    }

    if (zCards.length === 0 && zBoxes.length === 0 && !header) return;

    let slot: CompassSlot =
      z.slot && z.slot in SLOT_COORDS && !usedSlots.has(z.slot)
        ? z.slot
        : FALLBACK_SLOT_ORDER.find((s) => !usedSlots.has(s)) ?? "southeast";
    usedSlots.add(slot);

    resolvedZones.push({ spec: z, header, cards: zCards, boxes: zBoxes, slot });
  });

  // 3. Absorb any unassigned cards/boxes (never leave orphans floating over an island!)
  const zoneByCardId = new Map<string, ResolvedZone>();
  for (const rz of resolvedZones) {
    for (const c of rz.cards) zoneByCardId.set(c.id, rz);
    if (rz.header) zoneByCardId.set(rz.header.id, rz);
  }
  const leftoverBoxes = doc.boxes.filter((b) => !b.locked && !assignedBoxes.has(b.id));
  for (const lb of leftoverBoxes) {
    const target = resolvedZones[0];
    if (target) {
      target.boxes.push(lb);
      assignedBoxes.add(lb.id);
      for (const m of doc.cards) if (m.boxId === lb.id) assignedCards.add(m.id);
    }
  }
  const hasZoneHeaders = resolvedZones.some((rz) => rz.header !== null);
  const staleBannerIds = new Set<string>();
  const leftoverCards = doc.cards.filter((c) => {
    if (c.locked || assignedCards.has(c.id) || c.boxId) return false;
    if (
      hasZoneHeaders &&
      c.author !== "user" &&
      c.meta?.textStyle?.bg === "solid" &&
      (c.meta?.textStyle?.size ?? 0) >= 36 &&
      !(c.meta?.attachments?.length) &&
      c.text.trim().length <= 100
    ) {
      staleBannerIds.add(c.id);
      return false;
    }
    return true;
  });
  if (staleBannerIds.size > 0) {
    doc.cards = doc.cards.filter((c) => !staleBannerIds.has(c.id));
    doc.wires = doc.wires.filter((w) => !staleBannerIds.has(w.fromId) && !staleBannerIds.has(w.toId));
    for (const id of staleBannerIds) cardById.delete(id);
  }
  for (const lc of leftoverCards) {
    // Prefer a zone this card is wired to
    let target: ResolvedZone | undefined;
    for (const w of doc.wires) {
      const otherId = w.fromId === lc.id ? w.toId : w.toId === lc.id ? w.fromId : null;
      if (otherId && zoneByCardId.has(otherId)) {
        target = zoneByCardId.get(otherId);
        break;
      }
    }
    if (!target && resolvedZones.length > 0) {
      // Nearest zone by pre-layout centroid
      let bestDist = Infinity;
      for (const rz of resolvedZones) {
        if (rz.cards.length === 0) continue;
        const cx = rz.cards.reduce((s, x) => s + x.x, 0) / rz.cards.length;
        const cy = rz.cards.reduce((s, x) => s + x.y, 0) / rz.cards.length;
        const d = Math.hypot(lc.x - cx, lc.y - cy);
        if (d < bestDist) {
          bestDist = d;
          target = rz;
        }
      }
    }
    if (target) {
      target.cards.push(lc);
      assignedCards.add(lc.id);
      keptCardIds.add(lc.id);
      zoneByCardId.set(lc.id, target);
    }
  }

  // 4. Lay out Central Thesis Plaza + every Island internally
  const islands: IslandLayout[] = [];
  if (centerCards.length > 0) {
    const units: PlacedUnit[] = [];
    if (centerCards.length >= 2 && unitsAreNonOverlapping(centerCards, sizes)) {
      const minX = Math.min(...centerCards.map((c) => c.x));
      const minY = Math.min(...centerCards.map((c) => c.y));
      for (const c of centerCards) {
        const s = sizes.get(c.id)!;
        units.push({ kind: "card", id: c.id, rx: Math.round(c.x - minX), ry: Math.round(c.y - minY), w: s.w, h: s.h });
      }
    } else {
      let cx = 0;
      for (const c of centerCards) {
        const s = sizes.get(c.id)!;
        units.push({ kind: "card", id: c.id, rx: cx, ry: 0, w: s.w, h: s.h });
        cx += s.w + 64;
      }
    }
    // Tuck the asker prompt card cleanly below the center thesis plaza so it's easy to find
    const asker = cardById.get(askerId);
    let w = Math.max(...units.map((u) => u.rx + u.w));
    let h = Math.max(...units.map((u) => u.ry + u.h));
    if (asker && !asker.locked && !asker.boxId) {
      const as = sizes.get(asker.id)!;
      units.push({ kind: "card", id: asker.id, rx: Math.round(Math.max(0, (w - as.w) / 2)), ry: h + 80, w: as.w, h: as.h });
      w = Math.max(w, as.w);
      h = h + 80 + as.h;
    }
    islands.push({ slot: "center", units, w, h });
  }

  const preservedCardIds = new Set<string>(centerCards.map((c) => c.id));
  for (const rz of resolvedZones) {
    const laid = layoutZoneInternal(doc, rz.spec, rz.cards, rz.boxes, rz.header, sizes);
    for (const pid of laid.preservedIds) preservedCardIds.add(pid);
    islands.push({ slot: rz.slot, units: laid.units, w: laid.w, h: laid.h });
  }

  // 5. Place islands into the 3x3 2D Compass Matrix with wide negative-space boulevards
  const BOULEVARD_X = 640;
  const BOULEVARD_Y = 420;
  const colW = [0, 0, 0];
  const rowH = [0, 0, 0];
  const gridCells = new Map<string, IslandLayout[]>();
  for (const isl of islands) {
    const [col, row] = SLOT_COORDS[isl.slot];
    const key = `${col},${row}`;
    const list = gridCells.get(key) ?? [];
    list.push(isl);
    gridCells.set(key, list);
  }
  for (const [key, list] of gridCells) {
    const [col, row] = key.split(",").map(Number) as [number, number];
    const cellW = list.reduce((m, x) => Math.max(m, x.w), 0);
    const cellH = list.reduce((s, x) => s + x.h, 0) + Math.max(0, list.length - 1) * BOULEVARD_Y;
    colW[col] = Math.max(colW[col]!, cellW);
    rowH[row] = Math.max(rowH[row]!, cellH);
  }

  const colStart = [0, 0, 0];
  const rowStart = [0, 0, 0];
  for (let c = 1; c < 3; c++) colStart[c] = colStart[c - 1]! + (colW[c - 1]! > 0 ? colW[c - 1]! + BOULEVARD_X : 0);
  for (let r = 1; r < 3; r++) rowStart[r] = rowStart[r - 1]! + (rowH[r - 1]! > 0 ? rowH[r - 1]! + BOULEVARD_Y : 0);

  // Shift coordinate system so center cell (1,1) sits around (0, 0)
  const centerOffsetX = colStart[1]! + Math.round(colW[1]! / 2);
  const centerOffsetY = rowStart[1]! + Math.round(rowH[1]! / 2);

  for (const [key, list] of gridCells) {
    const [col, row] = key.split(",").map(Number) as [number, number];
    let curY = rowStart[row]! - centerOffsetY;
    // Vertically center the Central Thesis Plaza inside its middle cell
    const totalCellH = list.reduce((s, x) => s + x.h, 0) + Math.max(0, list.length - 1) * BOULEVARD_Y;
    if (col === 1 && row === 1 && totalCellH < rowH[row]!) {
      curY += Math.round((rowH[row]! - totalCellH) / 2);
    }
    for (const isl of list) {
      const cellOriginX = colStart[col]! - centerOffsetX + Math.round((colW[col]! - isl.w) / 2);
      for (const u of isl.units) {
        const x = Math.round(cellOriginX + u.rx);
        const y = Math.round(curY + u.ry);
        if (u.kind === "box") {
          moveBoxWithMembers(doc, u.id, x, y);
        } else {
          const card = cardById.get(u.id);
          if (card && !card.locked) {
            card.x = x;
            card.y = y;
            card.boxId = null;
            card.meta = { ...(card.meta ?? {}), pinned: true };
          }
        }
      }
      curY += isl.h + BOULEVARD_Y;
    }
  }

  // 6. Final zero-overlap de-collision pass across all top-level cards (keeps preserved human constellations locked)
  const topCards = doc.cards.filter((c) => !c.boxId && !c.locked);
  for (let pass = 0; pass < 16; pass++) {
    let movedAny = false;
    topCards.sort((a, b) => a.y - b.y || a.x - b.x);
    for (let i = 0; i < topCards.length; i++) {
      const a = topCards[i]!;
      const sa = sizes.get(a.id) ?? estimateVisualCardSize(a);
      for (let j = i + 1; j < topCards.length; j++) {
        const b = topCards[j]!;
        if (preservedCardIds.has(a.id) && preservedCardIds.has(b.id)) continue;
        const sb = sizes.get(b.id) ?? estimateVisualCardSize(b);
        if (!rectOverlaps(a.x, a.y, sa.w, sa.h, b.x, b.y, sb.w, sb.h, 16)) continue;
        const mover = preservedCardIds.has(b.id) && !preservedCardIds.has(a.id) ? a : b;
        const anchor = mover === b ? a : b;
        const saAnchor = sizes.get(anchor.id) ?? estimateVisualCardSize(anchor);
        const targetY = Math.round(anchor.y + saAnchor.h + 28);
        if (mover.y < targetY) {
          mover.y = targetY;
          movedAny = true;
        }
      }
    }
    if (!movedAny) break;
  }

  return { keptCardIds };
}

/**
 * Safety net against 1D linear vertical stacking: if a whole-field reorganization leaves >= 16 cards
 * arranged in a tall vertical receipt strip (spanH > 5200 && spanW / spanH < 0.85), partitions the
 * strip at natural empty horizontal bands (>= 220px gaps) and tiles the bands rigidly into a 2D
 * widescreen Archipelago (~1.55:1 aspect ratio) without disturbing internal band layouts or wires.
 */
export function rebalanceVerticalStripTo2D(doc: FieldDocument, askerId?: string): boolean {
  if (__SITE__) return false;
  if (doc.cards.length < 16) return false;

  const boxIds = new Set(doc.boxes.map((b) => b.id));
  type Unit = {
    kind: "box" | "card";
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    locked: boolean;
  };
  const units: Unit[] = [];
  for (const b of doc.boxes) {
    units.push({ kind: "box", id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, locked: b.locked });
  }
  for (const c of doc.cards) {
    if (c.id === askerId) continue;
    if (c.boxId && boxIds.has(c.boxId)) continue;
    const s = estimateVisualCardSize(c);
    units.push({ kind: "card", id: c.id, x: c.x, y: c.y, w: s.w, h: s.h, locked: c.locked });
  }
  if (units.length < 8 || units.some((u) => u.locked)) return false;

  const minX = Math.min(...units.map((u) => u.x));
  const maxX = Math.max(...units.map((u) => u.x + u.w));
  const minY = Math.min(...units.map((u) => u.y));
  const maxY = Math.max(...units.map((u) => u.y + u.h));
  const spanW = maxX - minX;
  const spanH = maxY - minY;
  if (spanH <= 5200 || spanW / Math.max(spanH, 1) >= 0.85) return false;

  // Partition into horizontal bands separated by >= 220px vertical empty channels
  const byY = [...units].sort((a, b) => a.y - b.y || a.x - b.x);
  type Band = { units: Unit[]; minX: number; minY: number; maxX: number; maxY: number; w: number; h: number };
  const bands: Band[] = [];
  let cur: Unit[] = [];
  let curBottom = -Infinity;
  const flush = () => {
    if (cur.length === 0) return;
    const bMinX = Math.min(...cur.map((u) => u.x));
    const bMinY = Math.min(...cur.map((u) => u.y));
    const bMaxX = Math.max(...cur.map((u) => u.x + u.w));
    const bMaxY = Math.max(...cur.map((u) => u.y + u.h));
    bands.push({ units: cur, minX: bMinX, minY: bMinY, maxX: bMaxX, maxY: bMaxY, w: bMaxX - bMinX, h: bMaxY - bMinY });
    cur = [];
  };
  for (const u of byY) {
    if (cur.length > 0 && u.y >= curBottom + 220) {
      flush();
      curBottom = -Infinity;
    }
    cur.push(u);
    curBottom = Math.max(curBottom, u.y + u.h);
  }
  flush();

  if (bands.length < 4) return false;

  const cardById = new Map(doc.cards.map((c) => [c.id, c]));
  const shiftBand = (band: Band, targetX: number, targetY: number) => {
    const dx = Math.round(targetX - band.minX);
    const dy = Math.round(targetY - band.minY);
    for (const u of band.units) {
      if (u.kind === "box") {
        moveBoxWithMembers(doc, u.id, u.x + dx, u.y + dy);
      } else {
        const c = cardById.get(u.id);
        if (c) {
          c.x += dx;
          c.y += dy;
          c.meta = { ...(c.meta ?? {}), pinned: true };
        }
      }
    }
  };

  // Optional small thesis crown stays centered on top; remaining bands tile into 2 or 3 widescreen columns
  const hasCrown = bands[0]!.units.length <= 4 && bands[0]!.h < 900;
  const crown = hasCrown ? bands[0]! : null;
  const rest = hasCrown ? bands.slice(1) : bands;
  const cols = rest.length >= 5 ? 3 : 2;
  const BOULEVARD_X = 560;
  const BOULEVARD_Y = 460;

  const colW = new Array<number>(cols).fill(0);
  rest.forEach((b, i) => {
    const col = i % cols;
    colW[col] = Math.max(colW[col]!, b.w);
  });
  const totalGridW = colW.reduce((s, w) => s + w, 0) + (cols - 1) * BOULEVARD_X;
  const colX: number[] = [];
  let cx = -Math.round(totalGridW / 2);
  for (let c = 0; c < cols; c++) {
    colX.push(cx);
    cx += colW[c]! + BOULEVARD_X;
  }

  let startY = 0;
  if (crown) {
    shiftBand(crown, -Math.round(crown.w / 2), -crown.h - BOULEVARD_Y);
  }
  for (let rowStart = 0; rowStart < rest.length; rowStart += cols) {
    let rowH = 0;
    for (let c = 0; c < cols && rowStart + c < rest.length; c++) {
      const b = rest[rowStart + c]!;
      shiftBand(b, colX[c]!, startY);
      rowH = Math.max(rowH, b.h);
    }
    startY += rowH + BOULEVARD_Y;
  }
  return true;
}
