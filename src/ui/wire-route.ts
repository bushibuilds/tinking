// Wire routing: which side of a Tink a wire leaves from, and a path that goes around every other Tink.
//
// Since Tinks are frameless, a wire drawn across one runs over its words. So a wire is first tried as
// one smooth curve between the facing sides of its two ends; when that curve would touch another Tink
// (padded by WIRE_CLEARANCE), it is routed on a small visibility graph made of the padded corners of
// only the obstacles near it (A*, each node's neighbours found only when it is reached), and the
// polyline found is drawn with rounded corners. The caller (ClientSpatialIndex) supplies the obstacles
// from its grid and caches the result, so a wire is routed again only when something it depends on changes.
import type { WireSide } from "../types.js";

export interface Pt {
  x: number;
  y: number;
}

export interface Box2 {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Obstacle extends Box2 {
  /** The node (card or box) this obstacle belongs to. */
  id: string;
}

/** The clear space kept between a wire and any Tink that is not one of its ends (px at zoom 1). */
export const WIRE_CLEARANCE = 10;
/** Routed paths keep this far out, so their rounded corners still keep WIRE_CLEARANCE. */
const ROUTE_PAD = 18;
/** How far a routed wire goes straight out of its side before it turns. */
const STUB = ROUTE_PAD + 4;
/** A* is first given at most this many obstacles (those nearest the wire's straight line). */
const MAX_OBSTACLES = 40;

export function sideNormalOf(side: WireSide): Pt {
  return side === "top" ? { x: 0, y: -1 } : side === "right" ? { x: 1, y: 0 } : side === "bottom" ? { x: 0, y: 1 } : { x: -1, y: 0 };
}

/**
 * The sides of a and b that face each other. Apart along x more than along y: right/left (or left/right);
 * otherwise bottom/top (or top/bottom). Diagonal neighbours go by the larger gap; overlapping rectangles
 * by the direction between their centres, scaled by their sizes. Symmetric: (b, a) gives the same pair swapped.
 */
export function chooseWireSides(a: Box2, b: Box2): { fromSide: WireSide; toSide: WireSide } {
  const gx = Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
  const gy = Math.max(b.y - a.y - a.h, a.y - b.y - b.h);
  const dx = b.x + b.w / 2 - a.x - a.w / 2;
  const dy = b.y + b.h / 2 - a.y - a.h / 2;
  if (gx < 0 && gy < 0 ? Math.abs(dx) / (a.w + b.w || 1) >= Math.abs(dy) / (a.h + b.h || 1) : gx >= gy) {
    return dx >= 0 ? { fromSide: "right", toSide: "left" } : { fromSide: "left", toSide: "right" };
  }
  return dy >= 0 ? { fromSide: "bottom", toSide: "top" } : { fromSide: "top", toSide: "bottom" };
}

/**
 * Where n wire ends sit along one side: centred, at most 28 px apart, never nearer than 12 px to a
 * corner. Returns the offsets from the side's middle, in order.
 */
export function spreadOffsets(n: number, sideLength: number): number[] {
  const gap = n > 1 ? Math.min(28, Math.max(0, sideLength - 24) / (n - 1)) : 0;
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((i - (n - 1) / 2) * gap);
  return out;
}

export function portOnSide(r: Box2, side: WireSide, offset: number): Pt {
  const n = sideNormalOf(side);
  return { x: r.x + r.w / 2 + (n.x ? (n.x * r.w) / 2 : offset), y: r.y + r.h / 2 + (n.y ? (n.y * r.h) / 2 : offset) };
}

/** True when the segment passes through the inside of r (running along an edge or touching a corner is not). */
export function segmentHitsRect(x0: number, y0: number, x1: number, y1: number, r: Box2): boolean {
  const dx = x1 - x0, dy = y1 - y0;
  let t0 = 0, t1 = 1;
  // Liang-Barsky, four edges.
  for (let e = 0; e < 4; e++) {
    const p = e === 0 ? -dx : e === 1 ? dx : e === 2 ? -dy : dy;
    const q = e === 0 ? x0 - r.x : e === 1 ? r.x + r.w - x0 : e === 2 ? y0 - r.y : r.y + r.h - y0;
    if (p === 0) {
      if (q <= 0) return false;
    } else if (p < 0) {
      t0 = Math.max(t0, q / p);
    } else {
      t1 = Math.min(t1, q / p);
    }
    if (t0 >= t1) return false;
  }
  return t1 - t0 > 1e-7;
}

export function pad(r: Box2, p: number): Box2 {
  return { x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p };
}

export function polylineHitsRect(pts: readonly Pt[], r: Box2): boolean {
  for (let i = 1; i < pts.length; i++) {
    if (segmentHitsRect(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, r)) return true;
  }
  return false;
}

export function boundsOf(pts: readonly Pt[]): Box2 {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The point a fraction of the way along a polyline, and the direction there. */
export function pointAlong(pts: readonly Pt[], frac: number): { p: Pt; tan: Pt } {
  let want = 0;
  for (let i = 1; i < pts.length; i++) want += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  want *= frac;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (want <= len || i === pts.length - 1) {
      const t = len ? Math.min(1, want / len) : 0;
      return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, tan: len ? { x: (b.x - a.x) / len, y: (b.y - a.y) / len } : { x: 1, y: 0 } };
    }
    want -= len;
  }
  return { p: pts[0], tan: { x: 1, y: 0 } };
}

const f1 = (n: number): number => Math.round(n * 10) / 10;

export interface RoutedWire {
  d: string;
  p0: Pt;
  p1: Pt;
  p2: Pt;
  p3: Pt;
  mid: Pt;
  n0: Pt;
  n1: Pt;
  /** The drawn path as points (a cubic sampled, or a route with its corners rounded). */
  pts: Pt[];
  /** True when the path goes around something (a polyline with rounded corners, not one cubic). */
  routed: boolean;
  /** True when no clear path was found: the plain curve is drawn, faint, under the Tinks. */
  blocked: boolean;
}

export interface RouteResult {
  curve: RoutedWire;
  /** Obstacles the path bends around, or crosses when blocked: moving one of them routes this wire again. */
  blockers: string[];
  /** Every area asked about, so a cache can tell whether anything in it changed. */
  region: Box2;
}

/** The control points of the smooth curve: out of one side, into the other. */
export function cubicControls(p0: Pt, n0: Pt, p3: Pt, n1: Pt): { p1: Pt; p2: Pt } {
  const lead = Math.max(18, Math.min(110, Math.hypot(p3.x - p0.x, p3.y - p0.y) * 0.4));
  return { p1: { x: p0.x + n0.x * lead, y: p0.y + n0.y * lead }, p2: { x: p3.x + n1.x * lead, y: p3.y + n1.y * lead } };
}

/** The first obstacle (padded) the path touches, or its own ends it cuts through; undefined when clear. */
function firstHit(pts: readonly Pt[], obstacles: readonly Obstacle[], ownEnds: readonly Box2[]): Box2 | undefined {
  return obstacles.find((o) => polylineHitsRect(pts, pad(o, WIRE_CLEARANCE))) ?? ownEnds.find((r) => polylineHitsRect(pts, r));
}

/** A polyline drawn with rounded corners. */
function rounded(poly: Pt[], rMax: number): { d: string; pts: Pt[] } {
  const pts: Pt[] = [poly[0]];
  let d = `M ${f1(poly[0].x)} ${f1(poly[0].y)}`;
  for (let i = 1; i < poly.length - 1; i++) {
    const a = poly[i - 1], v = poly[i], b = poly[i + 1];
    const la = Math.hypot(v.x - a.x, v.y - a.y) || 1, lb = Math.hypot(b.x - v.x, b.y - v.y) || 1;
    const r = Math.min(rMax, la / 2, lb / 2);
    const s = { x: v.x + ((a.x - v.x) / la) * r, y: v.y + ((a.y - v.y) / la) * r };
    const e = { x: v.x + ((b.x - v.x) / lb) * r, y: v.y + ((b.y - v.y) / lb) * r };
    d += ` L ${f1(s.x)} ${f1(s.y)} Q ${f1(v.x)} ${f1(v.y)} ${f1(e.x)} ${f1(e.y)}`;
    pts.push(s, { x: (s.x + 2 * v.x + e.x) / 4, y: (s.y + 2 * v.y + e.y) / 4 }, e);
  }
  const end = poly[poly.length - 1];
  pts.push(end);
  return { d: `${d} L ${f1(end.x)} ${f1(end.y)}`, pts };
}

const inside = (p: Pt, rects: readonly Box2[]): boolean => rects.some((r) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h);

/**
 * Shortest path from s to t that does not enter any rect, on the visibility graph of the rects' corners
 * (A*; a small cost per bend). Returns the points after s and, for each corner on it, the index of its
 * rect; null when t cannot be reached.
 */
function visibilityPath(s: Pt, t: Pt, rects: readonly Box2[]): { poly: Pt[]; via: number[] } | null {
  const nodes: Pt[] = [s, t];
  const owner = [-1, -1];
  rects.forEach((r, i) => {
    for (const c of [
      { x: r.x - 0.5, y: r.y - 0.5 },
      { x: r.x + r.w + 0.5, y: r.y - 0.5 },
      { x: r.x + r.w + 0.5, y: r.y + r.h + 0.5 },
      { x: r.x - 0.5, y: r.y + r.h + 0.5 },
    ]) {
      if (!inside(c, rects)) nodes.push(c), owner.push(i);
    }
  });
  const n = nodes.length;
  // Rects as numbers, and a quick look at the segment's own bounds before the exact test.
  const R = new Float64Array(rects.length * 4);
  rects.forEach((r, i) => R.set([r.x, r.y, r.x + r.w, r.y + r.h], i * 4));
  const blocked = (p: Pt, q: Pt): boolean => {
    const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
    for (let i = 0; i < R.length; i += 4) {
      if (x1 <= R[i] || x0 >= R[i + 2] || y1 <= R[i + 1] || y0 >= R[i + 3]) continue;
      if (segmentHitsRect(p.x, p.y, q.x, q.y, rects[i / 4])) return true;
    }
    return false;
  };
  const g = new Float64Array(n).fill(Infinity);
  const f = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const open = [0];
  g[0] = 0;
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[bi]]) bi = i;
    const u = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (u === 1) break;
    if (closed[u]) continue;
    closed[u] = 1;
    const pu = nodes[u];
    for (let v = 1; v < n; v++) {
      const pv = nodes[v];
      const cost = g[u] + Math.hypot(pv.x - pu.x, pv.y - pu.y) + (v === 1 ? 0 : 6);
      if (closed[v] || cost >= g[v] || blocked(pu, pv)) continue;
      g[v] = cost;
      prev[v] = u;
      f[v] = cost + Math.hypot(t.x - pv.x, t.y - pv.y);
      open.push(v);
    }
  }
  if (prev[1] < 0) return null;
  const poly: Pt[] = [];
  const via: number[] = [];
  for (let v = 1; v > 0; v = prev[v]) {
    poly.unshift(nodes[v]);
    if (v > 1) via.push(owner[v]);
  }
  return { poly, via };
}

function unionBox(a: Box2, b: Box2): Box2 {
  return boundsOf([a, b, { x: a.x + a.w, y: a.y + a.h }, { x: b.x + b.w, y: b.y + b.h }]);
}

export interface RouteRequest {
  a: Box2;
  b: Box2;
  pa: Pt;
  pb: Pt;
  sa: WireSide;
  sb: WireSide;
  /** Obstacles (unpadded) overlapping an area: every Tink and box label except this wire's own two ends. */
  query: (area: Box2) => Obstacle[];
}

/** Routes one wire. Pure: the same request (and the same obstacles) always gives the same path. */
export function routeWire(req: RouteRequest): RouteResult {
  const { a, b, pa, pb, query } = req;
  const na = sideNormalOf(req.sa), nb = sideNormalOf(req.sb);
  const { p1, p2 } = cubicControls(pa, na, pb, nb);
  const cubic: Pt[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, mt = 1 - t, k0 = mt * mt * mt, k1 = 3 * mt * mt * t, k2 = 3 * mt * t * t, k3 = t * t * t;
    cubic.push({ x: k0 * pa.x + k1 * p1.x + k2 * p2.x + k3 * pb.x, y: k0 * pa.y + k1 * p1.y + k2 * p2.y + k3 * pb.y });
  }
  const pa2 = pad(a, WIRE_CLEARANCE), pb2 = pad(b, WIRE_CLEARANCE);
  const endsApart = pa2.x >= pb2.x + pb2.w || pb2.x >= pa2.x + pa2.w || pa2.y >= pb2.y + pb2.h || pb2.y >= pa2.y + pa2.h;
  const ownEnds = endsApart ? [pad(a, -1), pad(b, -1)] : [];
  let region = pad(boundsOf(cubic), WIRE_CLEARANCE + 1);
  const near = query(region);
  const done = (d: string, c1: Pt, c2: Pt, pts: Pt[], routed: boolean, blocked: boolean, blockers: string[]): RouteResult => ({
    curve: { d, p0: pa, p1: c1, p2: c2, p3: pb, mid: pointAlong(pts, 0.5).p, n0: na, n1: nb, pts, routed, blocked },
    blockers,
    region,
  });
  const cubicD = `M ${f1(pa.x)} ${f1(pa.y)} C ${f1(p1.x)} ${f1(p1.y)}, ${f1(p2.x)} ${f1(p2.y)}, ${f1(pb.x)} ${f1(pb.y)}`;
  // Clear (or the two ends touch, where there is nothing to go around): one smooth curve.
  if (!endsApart || !firstHit(cubic, near, ownEnds)) return done(cubicD, p1, p2, cubic, false, false, []);

  const s = { x: pa.x + na.x * STUB, y: pa.y + na.y * STUB };
  const t = { x: pb.x + nb.x * STUB, y: pb.y + nb.y * STUB };
  const search = pad(boundsOf([pa, pb, s, t]), 140);
  region = unionBox(region, search);
  // Nearest the straight line first; past MAX_OBSTACLES, the rest are found by the rounds below if the path meets them.
  const dist = (o: Box2): number => {
    const cx = o.x + o.w / 2 - pa.x, cy = o.y + o.h / 2 - pa.y, vx = pb.x - pa.x, vy = pb.y - pa.y;
    const k = Math.max(0, Math.min(1, (cx * vx + cy * vy) / (vx * vx + vy * vy || 1)));
    return Math.hypot(cx - k * vx, cy - k * vy);
  };
  const obs = query(search).sort((p, q) => dist(p) - dist(q)).slice(0, MAX_OBSTACLES);
  const seen = new Set(obs.map((o) => `${o.id}${o.x},${o.y}`));
  for (let round = 0; round < 4; round++) {
    // Keep well out; where a start or end is squeezed in a neighbour's padding, keep just the clearance.
    let path: { poly: Pt[]; via: number[] } | null = null;
    for (const p of [ROUTE_PAD, WIRE_CLEARANCE + 1]) {
      const rects = obs.concat(a as Obstacle, b as Obstacle).map((o) => pad(o, p));
      if (inside(s, rects) || inside(t, rects)) continue;
      path = visibilityPath(s, t, rects);
      break;
    }
    if (!path) break;
    const poly = [pa, s, ...path.poly, pb];
    const best = [28, 10, 0].map((r) => rounded(poly, r)).find((c) => !firstHit(c.pts, obs, ownEnds));
    if (!best) break;
    // Anything the path now reaches that was not looked at yet?
    const reach = pad(boundsOf(best.pts), WIRE_CLEARANCE + 1);
    region = unionBox(region, reach);
    let more = false;
    for (const o of query(reach)) {
      const k = `${o.id}${o.x},${o.y}`;
      if (!seen.has(k) && polylineHitsRect(best.pts, pad(o, WIRE_CLEARANCE))) seen.add(k), obs.push(o), (more = true);
    }
    if (!more) return done(best.d, s, t, best.pts, true, false, [...new Set(path.via.map((i) => obs[i]?.id).filter(Boolean))]);
  }

  // Nowhere clear to go (an end shut in by other Tinks): the plain curve, drawn faint under the Tinks.
  return done(cubicD, p1, p2, cubic, false, true, near.filter((o) => polylineHitsRect(cubic, pad(o, WIRE_CLEARANCE))).map((o) => o.id));
}

/** The obstacles' rectangles as one string, for a route cache. */
export function obstacleKey(obs: readonly Obstacle[]): string {
  return obs.map((o) => `${o.id}:${o.x},${o.y},${o.w},${o.h}`).sort().join(";");
}
