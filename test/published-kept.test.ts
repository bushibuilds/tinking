// publishedKept: the published form kept between changes is always byte for byte what toPublished builds whole.
// Seeded: random Fields, then random changes (in place and as copies), compared after every change, refusals too.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BRAND } from "../src/constants.js";
import { PUBLISH_LIMITS, publishedKeep, publishedKept, toPublished } from "../src/engine/published.js";
import { parseCard } from "../src/engine/parser.js";
import type { FieldDocument } from "../src/types.js";

type Obj = Record<string, unknown>;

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

const whole = (doc: FieldDocument): string => {
  try {
    return JSON.stringify(toPublished(doc).field);
  } catch (e) {
    return `refused: ${e instanceof Error ? e.message : String(e)}`;
  }
};
const kept = (doc: FieldDocument, keep: ReturnType<typeof publishedKeep>): string => {
  try {
    return JSON.stringify(publishedKept(doc, keep));
  } catch (e) {
    return `refused: ${e instanceof Error ? e.message : String(e)}`;
  }
};

const SOURCES = ["/sh ls -la", "/sh ls", "/sh echo hi", "# Not a command", "plain words"];
const ASSETS = ["a1b2c3d4e5-photo.png", "0123456789-preview.jpg", "abcdef0123-doc.pdf", "ffffffffff-x.mp4"];
const TEXTS = [
  "a plain note", "# A heading", "# **", "## Second heading\nmore", "/sh ls -la", "/term top", "- [ ] one\n- [x] two",
  "/ask Which?\n1. Yes\n2. No", "/chat ideas", "/ai summarise [sees=field]", "/ai look [sees=box]", "∴ Result (ls -la)",
  "∴ Result (something)", "", "   ", "key = sk-abcdefghijklmnopqrstuvwx", "/data file: a.csv", "é".repeat(30), "line\n# late heading",
];

function makeDoc(r: () => number, n: number): FieldDocument {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  let next = 0;
  const id = (p: string) => (r() < 0.01 ? pick(["bad id!", "__proto__", "c1", ""]) : `${p}${next++}`);
  const boxes = Array.from({ length: Math.floor(r() * 4) }, () => makeBox(r, id("b")));
  const cards = Array.from({ length: n }, () => makeCard(r, id("c"), boxes));
  const wires = Array.from({ length: Math.floor(r() * n * 0.6) }, () => makeWire(r, id("w"), cards, boxes));
  // A run's result and the command it came from: its words go up only while they name the command as it is now.
  for (let i = 0; i < 3 && cards.length && r() < 0.6; i++) {
    const src = makeCard(r, id("c"), boxes);
    src.text = pick(SOURCES);
    src.meta = {};
    const res = makeCard(r, id("c"), boxes);
    res.text = `∴ Result (${parseCard(src.text as string).title})\nwhat it printed`;
    res.author = `agent:${BRAND}`;
    res.meta = { sourceStepId: src.id };
    cards.push(src, res);
  }
  const strokes = r() < 0.5 ? Array.from({ length: Math.floor(r() * 4) }, () => makeStroke(r, id("s"))) : undefined;
  return {
    version: 1,
    revision: 1,
    name: pick(["big-thought", "f-x1", "My Thought!"]),
    ...(r() < 0.5 ? { title: pick(["A real title", "big-thought", "  ", "big thought"]) } : {}),
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...(r() < 0.2 ? { backdrop: { color: "#ffeedd" } } : {}),
    ...(r() < 0.3 && cards.length ? { anchorTinkId: pick(cards).id } : {}),
    camera: { x: 0, y: 0, zoom: 1 },
    cards,
    boxes,
    wires,
    ...(strokes ? { strokes } : {}),
  } as unknown as FieldDocument;
}

function makeCard(r: () => number, id: string, boxes: Obj[]): Obj {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const text = pick(TEXTS);
  const c: Obj = {
    id, x: Math.round(r() * 4000 - 2000), y: Math.round(r() * 4000 - 2000), w: 248, h: pick([98, 140, 600]), text,
    color: pick(["paper", "yellow", "nope"]), boxId: boxes.length && r() < 0.3 ? pick(boxes).id : r() < 0.05 ? "missing-box" : null,
    locked: false, author: text.startsWith("∴") && r() < 0.7 ? `agent:${BRAND}` : pick(["user", "imported", "agent:claude"]),
    status: pick(["idle", "ran", "running", "error", "queued"]), lastOutput: pick([null, null, text, "out", { rows: [1, 2] }]),
    createdAt: pick(["2026-01-01T00:00:00.000Z", "2026-02-01T00:00:00.000Z", undefined]),
  };
  if (r() < 0.02) c.x = "nowhere";
  const meta: Obj = {};
  if (r() < 0.2) meta.attachments = [{ assetId: pick(ASSETS), name: "photo.png", mimeType: "image/png", kind: "image", sizeBytes: 1000 }];
  if (r() < 0.1) meta.pdfQuote = { pdfTitle: "A PDF", page: 3, assetId: pick(ASSETS), sourceCardId: "c1" };
  if (r() < 0.1) meta.textOrigin = "command";
  if (r() < 0.1) meta.outputOrigin = "command";
  if (r() < 0.1) meta.sourceStepId = `c${Math.floor(r() * 10)}`;
  if (r() < 0.05) meta.droppedFrom = `c${Math.floor(r() * 10)}`;
  if (r() < 0.1) meta.decision = { result: r() < 0.5 };
  if (r() < 0.1) meta.chatMessages = [{ id: "m1", role: "user", text: "hi", createdAt: "x" }];
  if (r() < 0.1) meta.provenance = { author: "ann", originHandle: "bob", originField: "f", originCardId: "c3" };
  if (r() < 0.1) meta.deep = pick(["@ann/deep", "other", "Not a slug!"]);
  if (r() < 0.1) meta.measuredH = 222;
  if (r() < 0.1) meta.measuredHasOutput = true;
  if (r() < 0.1) meta.userResizedH = true;
  if (r() < 0.05) meta.collaborator = { handle: "cee" };
  if (r() < 0.05) meta.shell = { cwd: "/tmp" };
  if (r() < 0.03) meta.unfurls = { u1: { url: "https://example.com", kind: "link", title: "Ex", previewAssetId: pick(ASSETS) } };
  if (Object.keys(meta).length || r() < 0.3) c.meta = meta;
  return c;
}
function makeBox(r: () => number, id: string): Obj {
  return { id, title: r() < 0.5 ? "Box title" : "", x: Math.round(r() * 1000), y: 0, w: 300, h: r() < 0.02 ? "tall" : 300, color: "paper", author: r() < 0.3 ? "agent:claude" : "user", ...(r() < 0.1 ? { titleOrigin: "command" } : {}) };
}
function makeWire(r: () => number, id: string, cards: Obj[], boxes: Obj[]): Obj {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const ends = [...cards.map((c) => c.id), ...boxes.map((b) => b.id), "gone"];
  return {
    id, fromId: pick(ends), toId: pick(ends), kind: pick(["flow", "context", "flow", "weird"]), label: r() < 0.3 ? "a label" : "",
    author: r() < 0.3 ? "agent:claude" : "user", ...(r() < 0.3 ? { fromSide: pick(["top", "left", "middle"]) } : {}), ...(r() < 0.1 ? { labelOrigin: "command" } : {}),
  };
}
function makeStroke(r: () => number, id: string): Obj {
  const n = r() < 0.05 ? 20_002 : 2 * Math.floor(r() * 6);
  return { id, c: r() < 0.5 ? "#112233" : "red", w: r() < 0.05 ? "thick" : 3, pts: Array.from({ length: n }, (_, i) => (i % 7 === 6 && r() < 0.1 ? null : Math.round(r() * 500))), ...(r() < 0.2 ? { g: "group1" } : {}) };
}

/** One change, as the engine makes them: mostly in place, sometimes on a copy. */
function change(r: () => number, doc: FieldDocument): FieldDocument {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const d = (r() < 0.3 ? JSON.parse(JSON.stringify(doc)) : doc) as unknown as { cards: Obj[]; boxes: Obj[]; wires: Obj[]; strokes?: Obj[]; title?: string; anchorTinkId?: string; backdrop?: unknown };
  const card = () => (d.cards.length ? pick(d.cards) : null);
  const kind = Math.floor(r() * 17);
  const c = card();
  switch (kind) {
    case 0: case 1: case 2: if (c) { c.x = Math.round(r() * 3000); c.y = Math.round(r() * 3000); } break;
    case 3: if (c) c.text = pick(TEXTS) + (r() < 0.5 ? " more" : ""); break;
    case 4: d.cards.push(makeCard(r, `n${Math.floor(r() * 1e9)}`, d.boxes)); break;
    case 5: if (c) d.cards.splice(d.cards.indexOf(c), 1); break;
    case 6: if (c) c.meta = { ...((c.meta as Obj) ?? {}), textOrigin: r() < 0.5 ? "command" : undefined }; break;
    case 7: if (c) { c.lastOutput = pick([null, "x", c.text, { a: 1 }]); c.status = pick(["ran", "idle", "running"]); } break;
    case 8: if (d.boxes.length) { const b = pick(d.boxes); b.x = Math.round(r() * 900); if (r() < 0.3) b.title = "New"; } else d.boxes.push(makeBox(r, `nb${Math.floor(r() * 1e9)}`)); break;
    case 9: if (d.boxes.length && r() < 0.5) d.boxes.splice(Math.floor(r() * d.boxes.length), 1); else d.boxes.push(makeBox(r, `nb${Math.floor(r() * 1e9)}`)); break;
    case 10: d.wires.push(makeWire(r, `nw${Math.floor(r() * 1e9)}`, d.cards, d.boxes)); break;
    case 11: if (d.wires.length) d.wires.splice(Math.floor(r() * d.wires.length), 1); break;
    case 12: d.title = pick(["Named now", "", "big-thought"]); if (r() < 0.3) d.anchorTinkId = c ? (c.id as string) : "none"; break;
    case 13: if (c) c.boxId = d.boxes.length && r() < 0.6 ? pick(d.boxes).id : null; break;
    case 14: (d.strokes ??= []).push(makeStroke(r, `ns${Math.floor(r() * 1e9)}`)); break;
    case 16: { const s = d.cards.filter((x) => SOURCES.includes(x.text as string)); if (s.length) pick(s).text = pick(SOURCES); break; }
    case 15: if (c) { const m = (c.meta ??= {}) as Obj; m.pdfQuote = { pdfTitle: "Q", page: 1, assetId: pick(ASSETS) }; if (r() < 0.5) m.attachments = [{ assetId: pick(ASSETS), name: "f", mimeType: "image/png", kind: "image", sizeBytes: 1 }]; } break;
  }
  return d as unknown as FieldDocument;
}

describe("publishedKept", () => {
  it("is byte for byte toPublished(doc).field after every random change (seeded, refusals too)", () => {
    let steps = 0, refusals = 0, reused = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = rng(seed);
      let doc = makeDoc(r, 5 + Math.floor(r() * 60));
      const keep = publishedKeep();
      for (let i = 0; i < 80; i++) {
        const a = whole(doc), b = kept(doc, keep);
        assert.equal(b, a, `seed ${seed}, change ${i}`);
        if (a.startsWith("refused")) refusals++;
        reused += keep.kept;
        steps++;
        doc = change(r, doc);
      }
    }
    assert.ok(refusals > 50 && refusals < steps * 0.8, `refusals ${refusals} of ${steps}`);
    assert.ok(reused > steps * 10, `items kept ${reused}`);
  });

  it("refuses at the same size and count as a whole build, and makes only what changed", () => {
    const big = (n: number, chars: number): FieldDocument => ({
      version: 1, revision: 1, name: "big", updatedAt: "x", camera: { x: 0, y: 0, zoom: 1 }, boxes: [], wires: [],
      cards: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, x: i, y: 0, w: 248, h: 98, text: "z".repeat(chars), color: "paper", boxId: null, locked: false, author: "user", status: "idle", lastOutput: null })),
    }) as unknown as FieldDocument;
    const keep = publishedKeep();
    const d = big(PUBLISH_LIMITS.cards, 300);
    assert.equal(kept(d, keep), whole(d));
    assert.equal(keep.made, PUBLISH_LIMITS.cards);
    (d.cards[7] as unknown as Obj).x = 999;
    assert.equal(kept(d, keep), whole(d));
    assert.equal(keep.made, 1, "one moved Tink is made again, nothing else");
    // Over the size: found by halving, then a byte either side of it.
    const at = (extra: number) => { (d.cards[3] as unknown as Obj).text = "z".repeat(extra); return whole(d); };
    let lo = 0, hi = 2_000_000;
    assert.ok(!at(lo).startsWith("refused") && at(hi).startsWith("refused"));
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (at(mid).startsWith("refused")) hi = mid; else lo = mid; }
    for (const extra of [lo - 1, lo, hi, hi + 1]) {
      const w = at(extra);
      assert.equal(kept(d, keep), w, `text of ${extra}`);
    }
    assert.match(at(hi), /larger than/);
    d.cards.push({ ...d.cards[0]!, id: "one-more" });
    assert.equal(kept(d, keep), whole(d));
  });
});
