import type { Card, FieldDocument, TextStyle } from "../types.js";
import { isDarkBackdrop } from "../types.js";
import { parseCard } from "./parser.js";
import { estimateVisualCardSize } from "./spatial.js";

const BROWSER_LINE_RE = /^\s*\/(?:browser|web)\s+(https?:\/\/\S+)/i;
const MODEL_EXT_RE = /\.(?:stl|glb|gltf|obj|3mf)$/i;
const DOC_EXT_RE = /\.(?:pdf|docx)$/i;
const IMG_EXT_RE = /\.(?:png|jpe?g|webp|gif|avif)$/i;

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

function r10(n: number): number {
  return Math.round(n / 10) * 10;
}

function shortLabel(c: Card): string {
  const first = c.text
    .replace(/\[\[file:[^\]]+\]\]/g, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  if (!first) {
    const att = c.meta?.attachments?.[0];
    return att ? att.originalName || att.name : c.id;
  }
  return first.replace(/^#+\s*/, "").slice(0, 48);
}

function styleSummary(ts: TextStyle): string {
  const parts: string[] = [];
  if (ts.size) parts.push(`size=${ts.size}`);
  if (ts.bg) parts.push(`bg=${ts.bg}`);
  if (ts.fill) parts.push(`fill=${ts.fill}`);
  if (ts.color) parts.push(`ink=${ts.color}`);
  if (ts.weight === "bold") parts.push("bold");
  if (ts.preset) parts.push(`preset=${ts.preset}`);
  return parts.join(" ");
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlaps(a: Rect, b: Rect, pad: number): boolean {
  return (
    a.x < b.x + b.w + pad &&
    b.x < a.x + a.w + pad &&
    a.y < b.y + b.h + pad &&
    b.y < a.y + a.h + pad
  );
}

/**
 * Summarizes the human's visual vernacular, layout style, typography, media scale, radial hubs,
 * occupied regions, and collision-free open canvas anchors on this Field.
 * Returns "" in browser site builds (__SITE__) so the frontend bundle stays within its size budget.
 */
export function analyzeBoardDna(doc: FieldDocument, askerId?: string): string {
  if (__SITE__) return "";

  const asker = askerId ? doc.cards.find((c) => c.id === askerId) : undefined;
  const ownAnswer = (c: Card) => Boolean(askerId && c.meta?.sourceStepId === askerId && c.author !== "user");
  const visibleCards = doc.cards.filter((c) => c.id !== askerId && !ownAnswer(c));
  if (visibleCards.length === 0 && doc.boxes.length === 0) return "";

  const humanCards = visibleCards.filter((c) => c.author === "user" && !c.meta?.textOrigin);
  const sample = humanCards.length > 0 ? humanCards : visibleCards;

  const unboxedCount = sample.filter((c) => !c.boxId).length;
  const unboxedPct = sample.length > 0 ? Math.round((unboxedCount / sample.length) * 100) : 0;
  const layoutPersonality =
    unboxedPct >= 70
      ? `freeform open-canvas (${unboxedPct}% unboxed — prefer open-air vignettes/constellations over giant wrapper boxes)`
      : unboxedPct >= 35
        ? `mixed freeform + boxes (${unboxedPct}% unboxed)`
        : `box-structured (${100 - unboxedPct}% boxed)`;

  const backdropColor = doc.backdrop?.color ?? "default";
  const backdropTone =
    backdropColor.startsWith("#") && backdropColor.length === 7
      ? `${backdropColor} (${isDarkBackdrop(backdropColor) ? "dark" : "light"})`
      : backdropColor;

  // Media census & natural human sizing
  const browserW: number[] = [];
  const browserH: number[] = [];
  const imageW: number[] = [];
  const imageH: number[] = [];
  let framelessImages = 0;
  let model3dCount = 0;
  const docW: number[] = [];
  const docH: number[] = [];
  const displayStyles: string[] = [];

  for (const c of sample) {
    const sz = estimateVisualCardSize(c);
    if (BROWSER_LINE_RE.test(c.text)) {
      browserW.push(sz.w);
      browserH.push(sz.h);
    }
    const atts = c.meta?.attachments ?? [];
    for (const att of atts) {
      if (att.kind === "model3d" || MODEL_EXT_RE.test(att.name)) {
        model3dCount++;
      } else if (att.kind === "image" || IMG_EXT_RE.test(att.name)) {
        imageW.push(sz.w);
        imageH.push(sz.h);
        if (c.meta?.imageCardMode !== "card") framelessImages++;
      } else if (att.kind === "document" || DOC_EXT_RE.test(att.name)) {
        docW.push(sz.w);
        docH.push(sz.h);
      }
    }
    const ts = c.meta?.textStyle;
    if (ts && ((ts.size && ts.size >= 28) || Boolean(ts.bg))) {
      const desc = styleSummary(ts);
      if (desc && displayStyles.length < 6) {
        displayStyles.push(`"${shortLabel(c)}" [${desc}]`);
      }
    }
  }

  const mediaBits: string[] = [];
  if (browserW.length > 0) {
    mediaBits.push(`${browserW.length} /browser windows (median ${r10(median(browserW))}x${r10(median(browserH))})`);
  }
  if (imageW.length > 0) {
    mediaBits.push(
      `${imageW.length} photos/images (median ${r10(median(imageW))}x${r10(median(imageH))}${framelessImages > 0 ? ", frameless" : ""})`,
    );
  }
  if (model3dCount > 0) {
    mediaBits.push(`${model3dCount} 3D models (.stl/.glb)`);
  }
  if (docW.length > 0) {
    mediaBits.push(`${docW.length} inline PDF/DOCX docs (median ${r10(median(docW))}x${r10(median(docH))})`);
  }

  // Radial hub detection (cards with >= 3 connected wires)
  const degree = new Map<string, { inIds: string[]; outIds: string[] }>();
  const cardById = new Map(visibleCards.map((c) => [c.id, c]));
  for (const w of doc.wires) {
    if (w.fromId === askerId || w.toId === askerId) continue;
    if (cardById.has(w.toId)) {
      const d = degree.get(w.toId) ?? { inIds: [], outIds: [] };
      d.inIds.push(w.fromId);
      degree.set(w.toId, d);
    }
    if (cardById.has(w.fromId)) {
      const d = degree.get(w.fromId) ?? { inIds: [], outIds: [] };
      d.outIds.push(w.toId);
      degree.set(w.fromId, d);
    }
  }
  const hubs: string[] = [];
  for (const [cid, deg] of degree) {
    const total = deg.inIds.length + deg.outIds.length;
    if (total < 3) continue;
    const c = cardById.get(cid);
    if (!c) continue;
    const p = parseCard(c.text);
    if (p.kind === "agent" || p.kind === "chat") continue;
    hubs.push(`${cid} ("${shortLabel(c)}", ${total} wires)`);
    if (hubs.length >= 4) break;
  }

  // Occupied regions (boxes + human cards bounding box)
  const occupied: Rect[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const track = (r: Rect) => {
    occupied.push(r);
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.w > maxX) maxX = r.x + r.w;
    if (r.y + r.h > maxY) maxY = r.y + r.h;
  };
  for (const b of doc.boxes) {
    track({ x: b.x, y: b.y, w: b.w, h: b.h });
  }
  for (const c of visibleCards) {
    const sz = estimateVisualCardSize(c);
    track({ x: c.x, y: c.y, w: sz.w, h: sz.h });
  }

  const fmtPos = (x: number, y: number): string =>
    asker ? `abs (${r10(x)}, ${r10(y)}) / rel @ ${r10(x - asker.x)},${r10(y - asker.y)}` : `(${r10(x)}, ${r10(y)})`;

  const boxSummaries = doc.boxes.slice(0, 12).map((b) => {
    const count = visibleCards.filter((c) => c.boxId === b.id).length;
    const rel = asker ? `, rel ${r10(b.x - asker.x)},${r10(b.y - asker.y)}` : "";
    return `${b.id} "${(b.title || "Untitled").slice(0, 40)}" (${count} cards, abs ${r10(b.x)},${r10(b.y)} ${r10(b.w)}x${r10(b.h)}${rel})`;
  });

  // Compute 3 clean open-canvas anchor points with >= 280px clearance from all existing boxes & cards.
  const CLEAR_PAD = 280;
  const PROBE_W = 900;
  const PROBE_H = 600;
  const findClear = (startX: number, startY: number, stepX: number, stepY: number): [number, number] => {
    let cx = r10(startX);
    let cy = r10(startY);
    for (let i = 0; i < 40; i++) {
      const probe: Rect = { x: cx, y: cy, w: PROBE_W, h: PROBE_H };
      if (!occupied.some((o) => overlaps(probe, o, CLEAR_PAD))) break;
      cx += stepX;
      cy += stepY;
    }
    return [cx, cy];
  };

  const baseY = asker ? asker.y : Number.isFinite(minY) ? minY : 0;
  const baseX = asker ? asker.x : Number.isFinite(minX) ? minX : 0;
  const rightEdge = Number.isFinite(maxX) ? maxX + CLEAR_PAD + 40 : baseX + 560;
  const bottomEdge = Number.isFinite(maxY) ? maxY + CLEAR_PAD + 60 : baseY + 600;
  const leftEdge = Number.isFinite(minX) ? minX - PROBE_W - CLEAR_PAD - 40 : baseX - 1200;

  const anchorEast = findClear(rightEdge, baseY, 320, 0);
  const anchorWest = findClear(leftEdge, baseY, -320, 0);
  const anchorNorthEast = findClear(rightEdge, Number.isFinite(minY) ? minY : baseY - 600, 320, 0);

  const spanW = Number.isFinite(maxX) && Number.isFinite(minX) ? Math.max(1, r10(maxX - minX)) : 0;
  const spanH = Number.isFinite(maxY) && Number.isFinite(minY) ? Math.max(1, r10(maxY - minY)) : 0;
  const aspectRatio = spanH > 0 ? Math.round((spanW / spanH) * 100) / 100 : 1.6;
  const aspectNote =
    spanH > 3500 && aspectRatio < 0.9
      ? ` — WARNING: currently a tall 1D vertical strip (${aspectRatio}:1)! Spread sections across West / Center / East 2D islands to restore a balanced widescreen (~1.6:1) infinite canvas!`
      : ` (${aspectRatio}:1)`;

  const lines: string[] = [
    `## Board DNA (Match this Field's human visual style)`,
    `- Backdrop: ${backdropTone} · Layout personality: ${layoutPersonality}`,
    `- Current canvas footprint: ${spanW}w x ${spanH}h${aspectNote}`,
  ];
  if (humanCards.length > 0) {
    let hMinY = Infinity;
    let hMaxY = -Infinity;
    for (const c of humanCards) {
      const sz = estimateVisualCardSize(c);
      if (c.y < hMinY) hMinY = c.y;
      if (c.y + sz.h > hMaxY) hMaxY = c.y + sz.h;
    }
    lines.push(
      `- Human-authored zone: ${humanCards.length} cards spanning y=${r10(hMinY)}..${r10(hMaxY)} (preserve human radial .STL constellations & pill-over-photo pairings as cohesive units; use "topology":"preserve" when moving them in an archipelago).`,
    );
  }
  if (mediaBits.length > 0) {
    lines.push(`- Human media vernacular: ${mediaBits.join(" · ")}`);
  }
  if (displayStyles.length > 0) {
    lines.push(`- Display typography & pills used here: ${displayStyles.join("; ")}`);
  }
  if (hubs.length > 0) {
    lines.push(`- Radial hub constellations to preserve radially (NEVER flatten into a 2x3 grid): ${hubs.join("; ")}`);
  }
  if (boxSummaries.length > 0) {
    lines.push(`- Existing boxes (never drop unboxed cards inside these rects): ${boxSummaries.join(" | ")}`);
  }
  lines.push(
    `- Open 2D canvas anchors (clear of existing boxes/cards by >=280px — expand horizontally into 2D wings, NOT a vertical scroll):`,
    `  1. East Wing: ${fmtPos(anchorEast[0], anchorEast[1])}`,
    `  2. West Wing: ${fmtPos(anchorWest[0], anchorWest[1])}`,
    `  3. North-East Gallery: ${fmtPos(anchorNorthEast[0], anchorNorthEast[1])}`,
  );
  return lines.join("\n");
}
