// A stranger's published Field is drawn in every reader's page. These tests draw whole Fields the
// way the page does: read the JSON, make the document, parse each Tink, build the spatial index, then
// draw the boxes, the Tinks, the wires and the ink. A small fake DOM stands in for the browser.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { installFakeDom, FakeElement } from "./support/fake-dom.js";
import { parsePublished, publishedToDocument, type PublishedField } from "../src/engine/published.js";
import { parseCard } from "../src/engine/parser.js";
import { readingOrder } from "../src/engine/order.js";
import { fieldHeadline } from "../src/engine/headline.js";
import { fieldPictureSvg } from "../src/engine/picture.js";
import { renderBoxes, renderCards, renderWires, type RenderHandlers, type RenderState } from "../src/ui/render.js";
import { renderFieldInkLayer } from "../src/ui/wave2-cards.js";
import { ClientSpatialIndex } from "../src/ui/spatial-index.js";
import type { FieldDocument, ParsedCard } from "../src/types.js";

installFakeDom();

const handlers = new Proxy({ resolveAssetUrl: () => null } as Record<string, unknown>, {
  get: (t, k: string) => (k in t ? t[k] : () => null),
}) as unknown as RenderHandlers;

/** Draws the document as the page does, and gives back the layers. */
function draw(doc: FieldDocument, h: RenderHandlers = handlers, selectedCardIds = new Set<string>()) {
  const parsed: Record<string, ParsedCard> = {};
  for (const c of doc.cards) parsed[c.id] = parseCard(c.text);
  const spatialIndex = new ClientSpatialIndex();
  spatialIndex.rebuild(doc);
  const state: RenderState = {
    snapshot: { doc, parsed, cardTrust: {}, wireTrust: {}, fields: [doc.name], presence: [] },
    zoom: 1, selectedCardIds, selectedBoxId: null, selectedWireId: null, focusedCardId: null,
    dropTargetBoxId: null, wireTargetCardId: null, fileDropCardId: null, expandedResultIds: new Set(),
    canMessage: false, draftWire: null, measuredCardHeights: new Map(), chatDrafts: new Map(),
    spatialIndex, needsInstall: true,
  };
  const boxes = document.createElement("div") as unknown as FakeElement;
  const cards = document.createElement("div") as unknown as FakeElement;
  const wires = document.createElementNS("http://www.w3.org/2000/svg", "svg") as unknown as FakeElement;
  const ink = document.createElementNS("http://www.w3.org/2000/svg", "svg") as unknown as FakeElement;
  renderBoxes(boxes as unknown as HTMLElement, state, h);
  renderCards(cards as unknown as HTMLElement, state, h);
  renderWires(wires as unknown as SVGSVGElement, state, h);
  renderFieldInkLayer(ink as unknown as SVGSVGElement, doc.strokes);
  return { boxes, cards, wires, ink };
}

/** The Tinks drawn in a layer, by id. */
const drawn = (layer: FakeElement) => new Map(layer.children.map((el) => [(el as FakeElement).dataset.cardId, el as FakeElement]));
/** A Tink's text lines as drawn (their markup), so a draw that silently draws nothing fails. */
const linesOf = (el: FakeElement) => el.all().filter((e) => e.classList.contains("card-line")).map((e) => e.innerHTML);

const M = 59_800;
/** Each fills a Tink to M characters. The judge's shapes first, then the ones found after. */
const HOSTILE: Array<(i: number) => string> = [
  (i) => "/portal " + " ".repeat(M - 9) + "]" + i,
  (i) => "[[field:a]]" + " ".repeat(M - 12) + "]" + i,
  (i) => " ".repeat(M) + "x" + i,
  (i) => "\n".repeat(M) + "x" + i,
  (i) => "\r".repeat(M) + "x" + i,
  (i) => "/portal a" + "-".repeat(M - 10) + "a" + i,
  (i) => "$$" + "{".repeat(M - 5) + "x$$" + i,
  (i) => "/math " + "\\frac{".repeat(Math.floor(M / 6)) + i,
  (i) => "$$" + "\\sqrt{".repeat(Math.floor(M / 6)) + "x$$" + i,
  (i) => "$$" + "\\begin{a}".repeat(Math.floor(M / 9)) + "$$" + i,
  (i) => "see http://" + "http://".repeat(Math.floor(M / 7)) + "x " + i,
  (i) => "/ai [" + "a ".repeat(M / 2) + i,
  (i) => "- [ ] " + "  ".repeat(M / 2) + i,
  (i) => "# " + " ".repeat(M) + i,
  (i) => "/table\n" + "1".repeat(M) + "!" + i,
  (i) => "/compute template {{" + " ".repeat(M) + i,
];

/** A published Field of hostile Tinks just under the 2 MB cap, with a box, wires and ink. */
function hostileField(): string {
  const cards: PublishedField["cards"] = [];
  const wires: PublishedField["wires"] = [];
  const field = (): PublishedField => ({
    published: 1, name: "hostile", title: "t".repeat(120),
    cards, wires, boxes: [{ id: "b", title: " ".repeat(119) + "!", x: 0, y: 0, w: 4000, h: 4000, color: "sky" }],
    strokes: [{ id: "s", c: "#1e1e1c", w: 2, pts: [0, 0, 10, 10, 20, 0] }],
  });
  for (let i = 0; ; i++) {
    cards.push({ id: `c${i}`, x: (i % 6) * 300, y: Math.floor(i / 6) * 200, w: 240, h: 120, text: HOSTILE[i % HOSTILE.length]!(i), color: "paper", boxId: null });
    if (i > 0) wires.push({ id: `w${i}`, fromId: `c${i - 1}`, toId: `c${i}`, kind: "flow", label: "until: " + " ".repeat(60) + "x" });
    if (Buffer.byteLength(JSON.stringify(field())) > 2_000_000) {
      cards.pop();
      wires.pop();
      return JSON.stringify(field());
    }
  }
}

describe("a stranger's Field is drawn whole", () => {
  it("a hostile 2 MB Field is read, drawn and named in under 2 seconds", () => {
    const json = hostileField();
    const t0 = performance.now();
    const field = parsePublished(json);
    const doc = publishedToDocument(field);
    const { cards, wires, ink } = draw(doc);
    readingOrder(field);
    fieldHeadline({ name: field.name, title: field.title, cards: field.cards, wires: field.wires });
    fieldPictureSvg(field);
    const ms = performance.now() - t0;
    console.log(`# ${field.cards.length} Tinks, ${Buffer.byteLength(json)} bytes: ${ms.toFixed(0)} ms`);
    assert.ok(Buffer.byteLength(json) > 1_900_000, "the Field is near the cap");
    assert.equal(drawn(cards).size, field.cards.length, "every Tink is drawn");
    // c2 is 59,800 spaces then "x2": one line, its text kept.
    const c2 = linesOf(drawn(cards).get("c2")!);
    assert.equal(c2.length, 1);
    assert.ok(c2[0]!.endsWith("x2") && c2[0]!.length > 59_800, c2[0]!.slice(-20));
    assert.ok(wires.childNodes.length > 0 && ink.childNodes.length > 0, "the wires and the ink are drawn");
    assert.ok(ms < 2000, `${ms.toFixed(0)} ms`);
  });

  it("a Tink that throws is drawn as plain text, and the rest of the Field is drawn", () => {
    const raw = "<b>not markup</b> & <img src=x onerror=alert(1)>";
    const field = parsePublished(JSON.stringify({
      published: 1, name: "guard", title: "Guard",
      cards: [
        { id: "g1", x: 0, y: 0, w: 240, h: 120, text: "before", color: "paper", boxId: null },
        { id: "g2", x: 300, y: 0, w: 240, h: 120, text: raw, color: "sage", boxId: null },
        { id: "g3", x: 600, y: 0, w: 240, h: 120, text: "# after\n- [ ] one", color: "paper", boxId: null },
      ],
      boxes: [],
      wires: [{ id: "gw1", fromId: "g1", toId: "g2", kind: "flow" }, { id: "gw2", fromId: "g2", toId: "g3", kind: "flow" }],
      strokes: [{ id: "s1", c: "#1e1e1c", w: 2, pts: [0, 0, 50, 50] }],
    }));
    const doc = publishedToDocument(field);
    // The drawing of this one Tink throws, wherever it reads its last error.
    Object.defineProperty(doc.cards[1]!, "lastError", { get() { throw new Error("cannot draw this Tink"); } });
    const warned: unknown[][] = [];
    const warn = console.warn;
    console.warn = (...a: unknown[]) => void warned.push(a);
    try {
      const { cards, wires, ink } = draw(doc);
      const els = drawn(cards);
      assert.deepEqual([...els.keys()], ["g1", "g2", "g3"]);
      // Drawn in full, ports and all: the plain one has none.
      const ports = (id: string) => els.get(id)!.all().filter((e) => e.classList.contains("fw-port")).length;
      assert.equal(ports("g1"), 4, "the Tink before is drawn in full");
      assert.equal(ports("g3"), 4, "the Tink after is drawn in full");
      assert.equal(ports("g2"), 0, "the one that threw is drawn plain");
      assert.deepEqual(linesOf(els.get("g1")!), ["before"], "the Tink before shows its line");
      assert.deepEqual(linesOf(els.get("g3")!), ["after"], "the Tink after shows its heading");
      assert.equal(els.get("g3")!.all().filter((e) => e.classList.contains("card-todo")).length, 1, "and its checkbox line");
      const plain = els.get("g2")!;
      assert.equal(plain.textContent, raw, "the raw text, as text");
      assert.ok(plain.all().every((e) => e.innerHTML === ""), "never as markup");
      assert.equal(wires.childNodes.length, 2, "both wires are drawn");
      assert.ok(ink.childNodes.length > 0, "the ink is drawn");
      // Drawn again, as the page does on every change: told of once, and not built again.
      draw(doc);
      assert.equal(drawn(cards).get("g2"), plain, "the plain one is kept, not built again");
      doc.cards[1]!.text += " changed";
      doc.cards[1]!.updatedAt = "later";
      draw(doc);
      assert.notEqual(drawn(cards).get("g2"), plain, "once the Tink changes it is tried again");
      assert.equal(drawn(cards).get("g2")!.textContent, raw + " changed");
      assert.equal(warned.length, 1, "one warning for the Tink");
      assert.match(String(warned[0]![0]), /g2/);
    } finally {
      console.warn = warn;
    }
  });
});

describe("a Tink that cannot be drawn costs one try", () => {
  it("four draws in a row build it once", () => {
    const field = parsePublished(JSON.stringify({
      published: 1, name: "retry", title: "Retry",
      cards: [{ id: "r1", x: 0, y: 0, w: 240, h: 120, text: "a picture", color: "paper", boxId: null }],
      boxes: [], wires: [],
    }));
    const doc = publishedToDocument(field);
    doc.cards[0]!.meta = { attachments: [{ assetId: "a.png", name: "a.png", mimeType: "image/png", sizeBytes: 10, kind: "image", createdAt: "2026-01-01T00:00:00.000Z" }] };
    // Only building the Tink asks for its picture's address, and that throws.
    let builds = 0;
    const throwing = new Proxy({ resolveAssetUrl: () => { builds++; throw new Error("no address"); } } as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : () => null),
    }) as unknown as RenderHandlers;
    const warn = console.warn;
    console.warn = () => {};
    try {
      for (let i = 0; i < 4; i++) draw(doc, throwing);
    } finally {
      console.warn = warn;
    }
    assert.equal(builds, 1);
  });

  it("an output row that is not an object is shown as text, without the guard", () => {
    const warned: unknown[][] = [];
    const warn = console.warn;
    console.warn = (...a: unknown[]) => void warned.push(a);
    try {
      for (const [i, text] of ["/data\n| a |\n|---|\n| 1 |", "/compute sum a", "/table\na\n1", "/ai sum it", "/claude look", "∴ result"].entries()) {
        const field = parsePublished(JSON.stringify({
          published: 1, name: "rows", title: "Rows",
          cards: [{ id: `n${i}`, x: 0, y: 0, w: 240, h: 120, text, color: "paper", boxId: null, status: "done", output: [{ a: 1 }, null, 3, "x"] }],
          boxes: [], wires: [],
        }));
        const { cards } = draw(publishedToDocument(field));
        const el = drawn(cards).get(`n${i}`)!;
        assert.ok(el.all().some((e) => e.classList.contains("fw-port")), `${text}: drawn in full`);
      }
      // The /data Tink's table: four rows, the odd ones as their text.
      const field = parsePublished(JSON.stringify({
        published: 1, name: "rows", title: "Rows",
        cards: [{ id: "nt", x: 0, y: 0, w: 240, h: 120, text: "/data\n| a |\n|---|\n| 1 |", color: "paper", boxId: null, status: "done", output: [{ a: 1 }, null, 3, "x"] }],
        boxes: [], wires: [],
      }));
      const rows = drawn(draw(publishedToDocument(field)).cards).get("nt")!.all().filter((e) => e.tagName === "TR").map((e) => e.innerHTML);
      assert.equal(rows.length, 4, rows.join("\n"));
      assert.match(rows[1]!, />null</);
      assert.match(rows[2]!, />3</);
      assert.match(rows[3]!, />x</);
    } finally {
      console.warn = warn;
    }
    assert.deepEqual(warned, []);
  });
});

describe("a redrawn Tink keeps its video", () => {
  it("the very same <video> after a redraw that changes nothing about it, a new one when Autoplay is switched", () => {
    const withAssets = new Proxy({ resolveAssetUrl: (id: string) => `/assets/${id}` } as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : () => null),
    }) as unknown as RenderHandlers;
    const field = parsePublished(JSON.stringify({
      published: 1, name: "video", title: "Video",
      cards: [
        { id: "clip", x: 0, y: 0, w: 240, h: 120, text: "a clip", color: "paper", boxId: null },
        { id: "post", x: 300, y: 0, w: 240, h: 120, text: "a post", color: "paper", boxId: null },
      ],
      boxes: [], wires: [],
    }));
    const doc = publishedToDocument(field);
    const [clip, post] = doc.cards as [FieldDocument["cards"][number], FieldDocument["cards"][number]];
    clip.text = "a clip\n[[file:assets/0123456789-clip.mp4]]";
    clip.meta = { attachments: [{ assetId: "0123456789-clip.mp4", name: "clip.mp4", mimeType: "video/mp4", sizeBytes: 10, kind: "video", createdAt: "2026-01-01T00:00:00.000Z" }] };
    post.meta = {
      unfurls: {
        "https://x.com/a/status/1": {
          url: "https://x.com/a/status/1", domain: "x.com", kind: "social", title: "A on X", previewAssetId: "0123456789-p.jpg",
          social: { platform: "x", authorName: "A", authorHandle: "@a", text: "post", videoAssetId: "abcdef0123-x-1.mp4" },
          fetchedAt: "2026-12-11T10:00:00Z",
        },
      },
    } as never;
    const videoIn = (layer: FakeElement, id: string) => {
      const v = drawn(layer).get(id)!.all().filter((e) => e.localName === "video");
      assert.equal(v.length, 1, `Tink ${id} holds one video`);
      return v[0]!;
    };
    const first = draw(doc, withAssets).cards;
    const before = { clip: videoIn(first, "clip"), post: videoIn(first, "post") };
    // Selecting each Tink redraws it; neither change touches its video.
    for (const id of ["clip", "post"]) {
      const old = drawn(first).get(id);
      draw(doc, withAssets, new Set([id]));
      assert.notEqual(drawn(first).get(id), old, `Tink ${id} was redrawn`);
      assert.equal(videoIn(first, id), before[id as "clip" | "post"], `Tink ${id} kept its video`);
    }
    clip.meta = { ...clip.meta, videoAutoplay: true };
    clip.updatedAt = "2026-12-11T12:00:00.000Z";
    draw(doc, withAssets);
    assert.notEqual(videoIn(first, "clip"), before.clip);
    assert.equal(videoIn(first, "post"), before.post);
  });
});

describe("how far apart things are costs nothing", () => {
  let run = 0;
  /** n pairs of Tinks at -d and +d, a wire across each; fresh ids each time, so no draw is free. */
  function farField(d: number, n = 1): FieldDocument {
    const r = `f${++run}_`;
    const cards: PublishedField["cards"] = [];
    const wires: PublishedField["wires"] = [];
    for (let i = 0; i < n; i++) {
      cards.push({ id: `${r}a${i}`, x: -d, y: -d + i * 200, w: 240, h: 120, text: `a${i}`, color: "paper", boxId: null });
      cards.push({ id: `${r}b${i}`, x: d - 240, y: d - 120 - i * 200, w: 240, h: 120, text: `b${i}`, color: "paper", boxId: null });
      wires.push({ id: `${r}w${i}`, fromId: `${r}a${i}`, toId: `${r}b${i}`, kind: "flow" });
    }
    return publishedToDocument(parsePublished(JSON.stringify({ published: 1, name: "far", title: "Far", cards, wires, boxes: [] })));
  }
  /** The best of a few draws, in ms; stops at the first over the limit (the old code took minutes). */
  function bestDraw(d: number, n: number, limit = Infinity): number {
    let best = Infinity;
    for (let k = 0; k < 5; k++) {
      const doc = farField(d, n);
      const t0 = performance.now();
      const { wires } = draw(doc);
      best = Math.min(best, performance.now() - t0);
      assert.equal(wires.childNodes.length, n, "every wire is drawn");
      if (best > limit) break;
    }
    return best;
  }

  it("one wire costs the same from 312,500 px apart to 10,000,000", () => {
    const base = Math.max(bestDraw(312_500, 1), 2);
    for (let d = 625_000; d <= 10_000_000; d *= 2) {
      const ms = bestDraw(d, 1, base * 4);
      assert.ok(ms < base * 4, `±${d}: ${ms.toFixed(1)} ms, against ${base.toFixed(1)} ms at ±312,500`);
    }
  });

  it("320 wires across the whole Field cost what they cost close by", () => {
    // One first: the old code took 26 s for it.
    assert.ok(bestDraw(10_000_000, 1, 1000) < 1000);
    const near = Math.max(bestDraw(2_000, 320), 5);
    const far = bestDraw(10_000_000, 320, near * 3);
    assert.ok(far < near * 3, `${far.toFixed(0)} ms at ±10,000,000 against ${near.toFixed(0)} ms at ±2,000`);
  });

  it("the judge's 270-byte Field draws at once", () => {
    const json = JSON.stringify({
      published: 1, name: "f", title: "t",
      cards: [
        { id: "a", x: -10_000_000, y: -10_000_000, w: 240, h: 120, color: "paper", text: "a" },
        { id: "b", x: 10_000_000, y: 10_000_000, w: 240, h: 120, color: "paper", text: "b" },
      ],
      wires: [{ id: "w1", fromId: "a", toId: "b", kind: "flow" }],
    });
    assert.ok(json.length < 300, String(json.length));
    const t0 = performance.now();
    const { cards, wires } = draw(publishedToDocument(parsePublished(json)));
    const ms = performance.now() - t0;
    assert.ok(ms < 1000, `${ms.toFixed(0)} ms`);
    assert.deepEqual([...drawn(cards).values()].map(linesOf), [["a"], ["b"]]);
    assert.equal(wires.childNodes.length, 1);
  });

  it("a box and a Tink at the widest size are drawn, found in their middle, and cost nothing", () => {
    const W = 20_000; // the largest size a published Field may give
    const field = parsePublished(JSON.stringify({
      published: 1, name: "wide", title: "Wide",
      boxes: [{ id: "wb", title: "wide", x: -10_000_000, y: -10_000_000, w: W, h: W, color: "sky" }],
      cards: [
        { id: "wc", x: 9_000_000, y: 9_000_000, w: W, h: 120, text: "wide", color: "paper", boxId: null },
        // Enough small ones elsewhere that the index looks in its cells, not through everything.
        ...Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, x: i * 300, y: 5_000_000, w: 240, h: 120, text: `s${i}`, color: "paper" as const, boxId: null })),
      ],
      wires: [],
    }));
    const doc = publishedToDocument(field);
    const t0 = performance.now();
    const { boxes, cards } = draw(doc);
    assert.ok(performance.now() - t0 < 1000);
    assert.equal(boxes.children.length, 1);
    assert.equal(drawn(cards).size, 31);
    assert.deepEqual(linesOf(drawn(cards).get("wc")!), ["wide"]);
    const index = new ClientSpatialIndex();
    index.rebuild(doc);
    // A small view in the middle of each still holds it (it is not looked for only at its corners).
    const mid = index.queryViewport(-10_000_000 + W / 2, -10_000_000 + W / 2, -10_000_000 + W / 2 + 800, -10_000_000 + W / 2 + 600);
    assert.deepEqual(mid.boxes.map((b) => b.id), ["wb"]);
    assert.equal(index.hitTestCardAt(9_000_000 + W / 2, 9_000_060)?.id, "wc");
    // Wider than any Field allows: 20,000,000 px is one entry, not a billion cells.
    const huge: FieldDocument = { ...doc, boxes: [{ ...doc.boxes[0]!, x: -10_000_000, y: -10_000_000, w: 20_000_000, h: 20_000_000 }] };
    const t1 = performance.now();
    index.rebuild(huge);
    const inside = index.queryViewport(0, 0, 800, 600);
    assert.ok(performance.now() - t1 < 50);
    assert.deepEqual(inside.boxes.map((b) => b.id), ["wb"]);
  });
});

describe("the built page starts on every browser it serves", () => {
  // Syntax a Safari before 16.4 cannot read at all: one such pattern and the whole page is a blank.
  // esbuild reads each script twice, once told these features are missing: a script that uses one
  // comes out different. Strings that become a pattern (new RegExp) are looked for as text.
  const FEATURES = ["regexp-lookbehind-assertions", "regexp-match-indices", "regexp-set-notation", "class-static-blocks"];
  const CHECK = `import * as esbuild from "esbuild";
import * as fs from "node:fs";
const code = fs.readFileSync(0, "utf8");
const plain = (await esbuild.transform(code, { format: "esm" })).code;
const used = [];
for (const f of ${JSON.stringify(FEATURES)}) {
  if ((await esbuild.transform(code, { format: "esm", supported: { [f]: false } })).code !== plain) used.push(f);
}
console.log(JSON.stringify(used));`;
  const ROOT = path.resolve(import.meta.dirname, "../..");
  const scriptsOf = (html: string) => [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!);
  function problems(name: string, code: string): string[] {
    const out: string[] = [];
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", CHECK], { cwd: ROOT, input: code, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    assert.equal(r.status, 0, r.stderr);
    for (const f of JSON.parse(r.stdout) as string[]) out.push(`${name}: ${f}`);
    for (const seq of ["(?<!", "(?<="]) {
      const at = code.indexOf(seq);
      if (at >= 0) out.push(`${name}: ${seq} at ${JSON.stringify(code.slice(Math.max(0, at - 40), at + 40))}`);
    }
    const flags = /RegExp\([^()]*,\s*["'`][a-z]*[dv][a-z]*["'`]\s*\)/.exec(code);
    if (flags) out.push(`${name}: ${flags[0]}`);
    return out;
  }

  it("the local app's page and the page a visitor downloads hold none of it", () => {
    const local = fs.readFileSync(path.resolve(import.meta.dirname, "../canvas.html"), "utf8");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-safari-"));
    try {
      const siteDir = path.join(tmp, "app");
      const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
      assert.equal(built.status, 0, built.stderr);
      const site = fs.readFileSync(path.join(siteDir, "index.html"), "utf8");
      // The visitor's page holds what only it has: the shared view and the engine in the page.
      assert.ok(site.includes("This thought is not here. It may be private, or it may have been taken down."), "the site page's script was found");
      const found: string[] = [];
      scriptsOf(local).forEach((s, i) => found.push(...problems(`canvas.html script ${i}`, s)));
      scriptsOf(site).forEach((s, i) => found.push(...problems(`site index.html script ${i}`, s)));
      found.push(...problems("site sw.js", fs.readFileSync(path.join(siteDir, "sw.js"), "utf8")));
      assert.ok(scriptsOf(local).join("").length > 100_000 && scriptsOf(site).join("").length > 100_000, "both pages' scripts were read");
      assert.deepEqual(found, []);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
