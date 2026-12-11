// A stranger's published Field is drawn in every reader's page. These tests draw whole Fields the
// way the page does: read the JSON, make the document, parse each Tink, build the spatial index, then
// draw the boxes, the Tinks, the wires and the ink. A small fake DOM stands in for the browser.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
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
function draw(doc: FieldDocument) {
  const parsed: Record<string, ParsedCard> = {};
  for (const c of doc.cards) parsed[c.id] = parseCard(c.text);
  const spatialIndex = new ClientSpatialIndex();
  spatialIndex.rebuild(doc);
  const state: RenderState = {
    snapshot: { doc, parsed, cardTrust: {}, wireTrust: {}, fields: [doc.name], presence: [] },
    zoom: 1, selectedCardIds: new Set(), selectedBoxId: null, selectedWireId: null, focusedCardId: null,
    dropTargetBoxId: null, wireTargetCardId: null, fileDropCardId: null, expandedResultIds: new Set(),
    canMessage: false, draftWire: null, measuredCardHeights: new Map(), chatDrafts: new Map(),
    spatialIndex, needsInstall: true,
  };
  const boxes = document.createElement("div") as unknown as FakeElement;
  const cards = document.createElement("div") as unknown as FakeElement;
  const wires = document.createElementNS("http://www.w3.org/2000/svg", "svg") as unknown as FakeElement;
  const ink = document.createElementNS("http://www.w3.org/2000/svg", "svg") as unknown as FakeElement;
  renderBoxes(boxes as unknown as HTMLElement, state, handlers);
  renderCards(cards as unknown as HTMLElement, state, handlers);
  renderWires(wires as unknown as SVGSVGElement, state, handlers);
  renderFieldInkLayer(ink as unknown as SVGSVGElement, doc.strokes);
  return { boxes, cards, wires, ink };
}

/** The Tinks drawn in a layer, by id. */
const drawn = (layer: FakeElement) => new Map(layer.children.map((el) => [(el as FakeElement).dataset.cardId, el as FakeElement]));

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
      const plain = els.get("g2")!;
      assert.equal(plain.textContent, raw, "the raw text, as text");
      assert.ok(plain.all().every((e) => e.innerHTML === ""), "never as markup");
      assert.equal(wires.childNodes.length, 2, "both wires are drawn");
      assert.ok(ink.childNodes.length > 0, "the ink is drawn");
      // Drawn again, as the page does on every change: told of once.
      draw(doc);
      doc.cards[1]!.text += " changed";
      doc.cards[1]!.updatedAt = "later";
      draw(doc);
      assert.equal(warned.length, 1, "one warning for the Tink");
      assert.match(String(warned[0]![0]), /g2/);
    } finally {
      console.warn = warn;
    }
  });
});

describe("the built page starts on every browser it serves", () => {
  it("its script holds no lookbehind, which a Safari before 16.4 cannot read at all", () => {
    const html = fs.readFileSync(path.resolve(import.meta.dirname, "../canvas.html"), "utf8");
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!).join("\n");
    assert.ok(scripts.length > 100_000, "the page's script was found");
    for (const seq of ["(?<!", "(?<="]) {
      const at = scripts.indexOf(seq);
      assert.equal(at, -1, `the page holds ${seq} at ${JSON.stringify(scripts.slice(at - 40, at + 40))}`);
    }
  });
});
