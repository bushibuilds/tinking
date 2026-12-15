import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ClientSpatialIndex, type Rect2D } from "../src/ui/spatial-index.js";
import { WIRE_CLEARANCE, chooseWireSides, pad, polylineHitsRect, segmentHitsRect, spreadOffsets } from "../src/ui/wire-route.js";
import type { Box, Card, FieldDocument, Wire } from "../src/types.js";

const NOW = new Date(0).toISOString();

export function card(id: string, x: number, y: number, w = 248, h = 98): Card {
  return {
    id, x, y, w, h, text: `Tink ${id}`, color: "paper", boxId: null, locked: false, author: "user",
    adoptedHash: null, status: "idle", lastOutput: null, lastRunAt: null, createdAt: NOW, updatedAt: NOW,
    meta: { userResized: true, userResizedH: true },
  };
}

export function wire(id: string, fromId: string, toId: string): Wire {
  return { id, fromId, toId, kind: "flow", label: "", author: "user", armedHash: null };
}

function doc(cards: Card[], wires: Wire[], boxes: Box[] = []): FieldDocument {
  return { version: 1, revision: 1, name: "t", updatedAt: NOW, camera: { x: 0, y: 0, zoom: 1 }, boxes, cards, wires };
}

/** Small deterministic generator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n Tinks scattered without touching (at least `gap` apart), and m wires between random pairs. */
function randomField(seed: number, n: number, m: number, size: number, gap = 40): FieldDocument {
  const r = rng(seed);
  const cards: Card[] = [];
  let tries = 0;
  while (cards.length < n && tries++ < 20000) {
    const w = 150 + Math.round(r() * 150), h = 60 + Math.round(r() * 100);
    const c = card(`c${cards.length}`, Math.round(r() * size), Math.round(r() * size * 0.7), w, h);
    const clash = cards.some((o) => c.x < o.x + o.w! + gap && o.x < c.x + w + gap && c.y < o.y + o.h! + gap && o.y < c.y + h + gap);
    if (!clash) cards.push(c);
  }
  const wires: Wire[] = [];
  for (let i = 0; i < m; i++) {
    const a = Math.floor(r() * cards.length);
    let b = Math.floor(r() * cards.length);
    if (b === a) b = (a + 1) % cards.length;
    wires.push(wire(`w${i}`, cards[a].id, cards[b].id));
  }
  return doc(cards, wires);
}

function rectOf(c: Card): Rect2D {
  return { x: c.x, y: c.y, w: c.w!, h: c.h! };
}

describe("Wire routing: adaptive ports", () => {
  const a: Rect2D = { x: 0, y: 0, w: 200, h: 100 };
  const at = (x: number, y: number): Rect2D => ({ x, y, w: 200, h: 100 });

  it("leaves and enters on the facing sides for all eight relative positions", () => {
    const cases: Array<[string, Rect2D, string, string]> = [
      ["right", at(400, 0), "right", "left"],
      ["left", at(-400, 0), "left", "right"],
      ["below", at(0, 300), "bottom", "top"],
      ["above", at(0, -300), "top", "bottom"],
      // Diagonals: the larger gap decides.
      ["right, a little below", at(500, 160), "right", "left"],
      ["left, a little above", at(-500, -160), "left", "right"],
      ["below, a little right", at(260, 400), "bottom", "top"],
      ["above, a little left", at(-260, -400), "top", "bottom"],
    ];
    for (const [name, b, from, to] of cases) {
      const s = chooseWireSides(a, b);
      assert.deepEqual([s.fromSide, s.toSide], [from, to], name);
      const back = chooseWireSides(b, a);
      assert.deepEqual([back.fromSide, back.toSide], [to, from], `${name}, reversed`);
    }
  });

  it("overlapping rectangles go by the direction between their centres", () => {
    assert.equal(chooseWireSides(a, at(150, 10)).fromSide, "right");
    assert.equal(chooseWireSides(a, at(10, 80)).fromSide, "bottom");
  });

  it("spreads several ends along one side, in the order of their other ends, and moves them live", () => {
    const idx = new ClientSpatialIndex();
    const hub = card("hub", 0, 0, 200, 160);
    const others = [card("o1", 500, -200), card("o2", 500, 30), card("o3", 500, 260)];
    idx.rebuild(doc([hub, ...others], [wire("w1", "hub", "o1"), wire("w2", "hub", "o2"), wire("w3", "hub", "o3")]));
    idx.ensureRoutes(Array.from(idx.wireById.values()));
    const ys = ["w1", "w2", "w3"].map((id) => idx.wireCurveById.get(id)!.p0);
    for (const p of ys) assert.equal(p.x, 200, "all on the right side");
    assert.ok(ys[0].y < ys[1].y && ys[1].y < ys[2].y, "in the order of their other ends, not stacked");
    assert.deepEqual(spreadOffsets(1, 100), [0]);

    // Drag o3 to the left of hub: its wire moves to the left side at once, the others close up.
    const o3 = idx.cardById.get("o3")!;
    o3.x = -600;
    o3.y = 0;
    idx.updateCardPosition(o3, 98);
    const changed = idx.drainChangedWires().map((w) => w.id).sort();
    assert.deepEqual(changed, ["w1", "w2", "w3"], "its own wire and the neighbours that shifted");
    idx.ensureRoutes(idx.drainChangedWires().concat(Array.from(idx.wireById.values())));
    assert.equal(idx.wireCurveById.get("w3")!.p0.x, 0, "now on the left side");
    assert.equal(idx.wireCurveById.get("w3")!.p3.x, -600 + 248, "into o3's right side");
    const y1 = idx.wireCurveById.get("w1")!.p0.y, y2 = idx.wireCurveById.get("w2")!.p0.y;
    assert.ok(y1 < y2 && Math.abs(y2 - y1) <= 28 && Math.abs((y1 + y2) / 2 - 80) < 1e-9, "the two left close up round the middle");
  });
});

describe("Wire routing: never across a Tink", () => {
  it("segment test: through the inside only, edges and corners do not count", () => {
    const r = { x: 0, y: 0, w: 100, h: 100 };
    assert.equal(segmentHitsRect(-10, 50, 110, 50, r), true);
    assert.equal(segmentHitsRect(-10, 0, 110, 0, r), false);
    assert.equal(segmentHitsRect(-10, -10, 0, 0, r), false);
    assert.equal(segmentHitsRect(-10, 110, 110, -10, r), true);
  });

  it("goes around a Tink in the way (the hello Field case) and leaves clear paths alone", () => {
    const idx = new ClientSpatialIndex();
    const from = card("from", 0, 0), mid = card("mid", 400, 0), to = card("to", 800, 0), side = card("side", 0, 400);
    idx.rebuild(doc([from, mid, to, side], [wire("long", "from", "to"), wire("short", "from", "side")]));
    idx.ensureRoutes(Array.from(idx.wireById.values()));
    const long = idx.wireCurveById.get("long")!;
    assert.equal(long.routed, true, "routed around the Tink between");
    assert.equal(long.blocked, false);
    assert.equal(polylineHitsRect(long.pts!, pad(rectOf(mid), WIRE_CLEARANCE)), false);
    assert.equal(long.p0.x, 248, "still leaves from the facing side");
    assert.equal(long.p3.x, 800);
    const short = idx.wireCurveById.get("short")!;
    assert.equal(short.routed, false, "a clear path stays one smooth curve");
    assert.match(short.d, /^M [\d.]+ [\d.]+ C /);
  });

  for (const seed of [1, 7, 42]) {
    it(`random layout, seed ${seed}: 50 routed wires, none through a padded Tink`, () => {
      const field = randomField(seed, 36, 50, 2400);
      const idx = new ClientSpatialIndex();
      idx.rebuild(field);
      idx.ensureRoutes(field.wires);
      let routedAround = 0, blocked = 0;
      for (const w of field.wires) {
        const c = idx.wireCurveById.get(w.id)!;
        assert.ok(c.pts && c.pts.length > 1, `${w.id} has a drawn path`);
        if (c.blocked) {
          blocked++;
          continue;
        }
        if (c.routed) routedAround++;
        for (const o of field.cards) {
          if (o.id === w.fromId || o.id === w.toId) {
            // Its own ends: touched at the port, never cut through.
            const r = rectOf(o);
            assert.equal(polylineHitsRect(c.pts!, { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 }), false, `${w.id} cuts its own end ${o.id}`);
            continue;
          }
          assert.equal(polylineHitsRect(c.pts!, pad(rectOf(o), WIRE_CLEARANCE)), false, `${w.id} crosses ${o.id}`);
        }
      }
      assert.equal(blocked, 0, "every wire found a clear route in a sparse layout");
      assert.ok(routedAround > 5, `random long wires do meet Tinks to go around (${routedAround})`);
    });
  }

  it("a box's title is an obstacle, the box itself is not", () => {
    const box: Box = { id: "bx", title: "A box with a title", x: 300, y: -60, w: 400, h: 400, color: "sage", locked: false, author: "user" };
    const inside = { ...card("in", 380, 120), boxId: "bx" };
    const idx = new ClientSpatialIndex();
    idx.rebuild(doc([card("out", 380, -400), inside], [wire("w", "out", "in")], [box]));
    idx.ensureRoutes(Array.from(idx.wireById.values()));
    const c = idx.wireCurveById.get("w")!;
    assert.equal(c.blocked, false);
    assert.equal(polylineHitsRect(c.pts!, pad({ x: 300, y: -60, w: 22 + box.title.length * 7.4, h: 30 }, WIRE_CLEARANCE)), false, "keeps off the title");
    assert.equal(c.p3.y, 120, "enters the Tink inside the box from the top");
  });

  it("an end shut in by other Tinks falls back to the plain curve, marked blocked (drawn faint, under the Tinks)", () => {
    const ring: Card[] = [card("in", 0, 0, 100, 60)];
    let i = 0;
    for (const [x, y, w, h] of [[-40, -40, 180, 30], [-40, 70, 180, 30], [-40, -10, 30, 80], [110, -10, 30, 80]]) ring.push(card(`r${i++}`, x, y, w, h));
    ring.push(card("far", 600, 0));
    const idx = new ClientSpatialIndex();
    idx.rebuild(doc(ring, [wire("w", "in", "far")]));
    idx.ensureRoutes(Array.from(idx.wireById.values()));
    assert.equal(idx.wireCurveById.get("w")!.blocked, true);
  });
});

describe("Wire routing: cached, and only what changed is routed again", () => {
  it("a drag far away routes nothing again; a drag across a wire routes only that wire and its own", () => {
    const field = randomField(3, 30, 40, 2000);
    field.cards.push(card("lonely", 20000, 20000));
    const idx = new ClientSpatialIndex();
    idx.rebuild(field);
    idx.ensureRoutes(field.wires);
    const routed0 = idx.routeStats.routed;
    assert.equal(routed0, field.wires.length);
    idx.drainChangedWires();

    const lonely = idx.cardById.get("lonely")!;
    for (let f = 0; f < 30; f++) {
      lonely.x += 7;
      lonely.y += 3;
      idx.updateCardPosition(lonely, 98);
      assert.deepEqual(idx.drainChangedWires(), [], "nothing near it changed");
      idx.ensureRoutes(field.wires);
    }
    assert.equal(idx.routeStats.routed, routed0, "not one route worked out again");

    // Rebuild (a full snapshot) reuses every route from the cache.
    idx.rebuild(field);
    idx.ensureRoutes(field.wires);
    assert.equal(idx.routeStats.routed, routed0, "rebuild re-routed nothing");
    assert.equal(idx.routeStats.reused, field.wires.length);

    // Put the lonely Tink right on one wire's path: that wire (and none far away) is routed again.
    const target = field.wires.find((w) => !idx.wireCurveById.get(w.id)!.routed)!;
    const c = idx.wireCurveById.get(target.id)!;
    const mid = c.mid;
    lonely.x = Math.round(mid.x - 20);
    lonely.y = Math.round(mid.y - 20);
    idx.updateCardPosition(lonely, 40);
    const changed = idx.drainChangedWires();
    assert.ok(changed.some((w) => w.id === target.id), "the crossed wire is routed again");
    assert.ok(changed.length < field.wires.length / 4, `only wires near it (${changed.length})`);
    idx.ensureRoutes(changed);
    const after = idx.wireCurveById.get(target.id)!;
    assert.equal(polylineHitsRect(after.pts!, pad({ x: lonely.x, y: lonely.y, w: lonely.w!, h: 40 }, WIRE_CLEARANCE)), false, "now goes around it");

    // Move it away again: the wire that bent around it straightens.
    lonely.x = 20000;
    idx.updateCardPosition(lonely, 40);
    const back = idx.drainChangedWires();
    assert.ok(back.some((w) => w.id === target.id), "a wire bent around a Tink is routed again when it leaves");
    idx.ensureRoutes(back);
    assert.equal(idx.wireCurveById.get(target.id)!.d, c.d, "and is the same smooth curve as before");
  });
});
