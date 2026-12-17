// Point L: drawings are selected as a Tink is. A tap takes a drawing (the strokes drawn in one go with it); a
// box drawn round several takes them and the Tinks inside. Selected, a drawing moves, grows or shrinks from its
// corners, takes a new colour, is copied or deleted, and Undo puts it back. Pure geometry here; app.ts wires it.
import type { FieldStroke } from "../types.js";

export interface Rect { x: number; y: number; w: number; h: number }
export type Corner = "nw" | "ne" | "sw" | "se";

/** The box round these strokes, their thickness included. */
export function inkBounds(strokes: readonly FieldStroke[]): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) {
    const r = s.w / 2;
    for (let i = 0; i + 1 < s.pts.length; i += 2) {
      x0 = Math.min(x0, s.pts[i]! - r);
      y0 = Math.min(y0, s.pts[i + 1]! - r);
      x1 = Math.max(x1, s.pts[i]! + r);
      y1 = Math.max(y1, s.pts[i + 1]! + r);
    }
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** A stroke and the ones drawn in one go with it. */
export const groupOf = (all: readonly FieldStroke[], s: FieldStroke): string[] => (s.g ? all.filter((x) => x.g === s.g).map((x) => x.id) : [s.id]);

/** Which corner of the box a point is on (within `r`), else null. */
export function cornerAt(b: Rect, x: number, y: number, r: number): Corner | null {
  for (const [c, cx, cy] of [["nw", b.x, b.y], ["ne", b.x + b.w, b.y], ["sw", b.x, b.y + b.h], ["se", b.x + b.w, b.y + b.h]] as const) {
    if (Math.abs(x - cx) <= r && Math.abs(y - cy) <= r) return c;
  }
  return null;
}

/** Strokes moved by (dx, dy), or grown from the corner opposite `c` by k (`k` 1 when only moved). */
export function moved(orig: readonly FieldStroke[], dx: number, dy: number, b?: Rect, c?: Corner | null, k = 1): FieldStroke[] {
  const ax = c ? (c.includes("w") ? b!.x + b!.w : b!.x) : 0, ay = c ? (c.includes("n") ? b!.y + b!.h : b!.y) : 0;
  return orig.map((s) => ({
    ...s,
    pts: s.pts.map((v, i) => Math.round((c ? (i % 2 ? ay + (v - ay) * k : ax + (v - ax) * k) : v + (i % 2 ? dy : dx)) * 2) / 2),
  }));
}

/** How much a corner dragged to (x, y) grows the box: by the longer side, never below a tenth. */
export function growth(b: Rect, c: Corner, x: number, y: number): number {
  const w = c.includes("w") ? b.x + b.w - x : x - b.x, h = c.includes("n") ? b.y + b.h - y : y - b.y;
  return Math.max(0.1, b.w >= b.h ? w / (b.w || 1) : h / (b.h || 1));
}

/** The selection's frame and its four corner handles, drawn on the ink layer (as a Tink's selection looks). */
export function drawInkSelection(svg: SVGSVGElement, b: Rect | null, zoom: number, marquee?: Rect | null): void {
  svg.querySelector(".ink-sel")?.remove();
  if (!b && !marquee) return;
  const ns = "http://www.w3.org/2000/svg", g = document.createElementNS(ns, "g");
  g.setAttribute("class", "ink-sel");
  const rect = (r: Rect, cls: string) => {
    const e = document.createElementNS(ns, "rect");
    for (const [k, v] of Object.entries({ x: r.x, y: r.y, width: r.w, height: r.h, class: cls })) e.setAttribute(k, String(v));
    g.append(e);
  };
  if (marquee) rect(marquee, "ink-box");
  if (b) {
    const p = 4 / zoom, hs = 10 / zoom;
    const f = { x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p };
    rect(f, "ink-frame");
    for (const [cx, cy] of [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]]) rect({ x: cx! - hs / 2, y: cy! - hs / 2, w: hs, h: hs }, "ink-handle");
  }
  svg.append(g);
}
