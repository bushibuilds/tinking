// Overlay looks and button Tinks in the engine: a Tink's text style keeps only known looks,
// backgrounds, shapes and colours; a button's link is a web address (https, http, mailto), a Tink
// or a Field, and nothing else. Both go through the page, putCard, batch, undo and redo, the file,
// a published (cloud, read-only) Field, its picture, and the agent's tools.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { FieldStore } from "../src/engine/index.js";
import { parseCard } from "../src/engine/parser.js";
import { parsePublished, publishedToDocument, toPublished } from "../src/engine/published.js";
import { fieldPictureSvg } from "../src/engine/picture.js";
import { handleAppSync } from "../src/mcp/sync.js";
import { createTinkingMcpServer } from "../src/mcp/server.js";
import { cleanTextStyle, parseButton } from "../src/types.js";

function withStore(fn: (store: FieldStore, dir: string) => void | Promise<void>) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-textbtn-"));
    try {
      await fn(new FieldStore(dir), dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

const LOOK = { preset: "neon", bg: "soft", color: "#22d3ee", fill: "#111111", size: 24 } as const;
const BUTTON = { shape: "circle", fill: "#facc15", color: "#000000", preset: "marker", size: 22 } as const;

describe("overlay looks: a Tink's text style", () => {
  it("keeps only known looks, backgrounds, shapes and #rrggbb colours", () => {
    assert.deepEqual(cleanTextStyle({ ...LOOK }), { ...LOOK });
    assert.deepEqual(cleanTextStyle({ ...BUTTON }), { ...BUTTON });
    for (const preset of ["classic", "typewriter", "strong", "serif", "neon", "marker"]) assert.deepEqual(cleanTextStyle({ preset }), { preset });
    for (const bg of ["solid", "soft", "outline"]) assert.deepEqual(cleanTextStyle({ bg }), { bg });
    for (const shape of ["pill", "rounded", "square", "circle"]) assert.deepEqual(cleanTextStyle({ shape }), { shape });
    assert.deepEqual(cleanTextStyle({ preset: "comic", bg: "none", shape: "star", fill: "red", color: "#FFF", italic: true }), { italic: true }, "unknown values ignored");
    assert.deepEqual(cleanTextStyle({ preset: "neon", fill: "#ABCDEF", "--x": "y" }), { preset: "neon", fill: "#abcdef" }, "unknown keys ignored");
    assert.equal(cleanTextStyle({ bg: "url(javascript:1)", fill: "#12345g" }), undefined, "nothing left is no style");
  });

  it("goes through the page, putCard and batch, each checked, and back and forward with undo and redo", withStore(async (store) => {
    await handleAppSync(store, { action: "put_card", field: "f", card: { id: "a", text: "Hello", x: 0, y: 0, meta: { textStyle: { ...LOOK, bg: "glitter" } as never } } });
    assert.deepEqual(store.load("f").cards[0]!.meta?.textStyle, { preset: "neon", color: "#22d3ee", fill: "#111111", size: 24 }, "the page's style, checked");
    await handleAppSync(store, { action: "put_card", field: "f", card: { id: "a", text: "Hello", x: 0, y: 0, meta: { textStyle: { preset: "strong", bg: "outline" } } } });
    assert.deepEqual(store.load("f").cards[0]!.meta?.textStyle, { preset: "strong", bg: "outline" });
    store.undo("f");
    assert.deepEqual(store.load("f").cards[0]!.meta?.textStyle, { preset: "neon", color: "#22d3ee", fill: "#111111", size: 24 }, "undo");
    store.redo("f");
    assert.deepEqual(store.load("f").cards[0]!.meta?.textStyle, { preset: "strong", bg: "outline" }, "redo");
    store.batch("f", { cards: [{ id: "b", text: "Two", x: 300, y: 0, meta: { textStyle: { bg: "solid", shape: "blob", preset: 7 } as never } }] });
    assert.deepEqual(store.load("f").cards.find((c) => c.id === "b")!.meta?.textStyle, { bg: "solid" }, "batch keeps only what is known");
    store.batch("f", { cards: [{ id: "b", text: "Two", meta: { textStyle: { bg: "nope" } as never } }] });
    assert.equal(store.load("f").cards.find((c) => c.id === "b")!.meta?.textStyle, undefined, "nothing known left: no style");
  }));

  it("travels in a file, a published (cloud, read-only) Field and its picture", withStore((store) => {
    store.putCard("f", { id: "a", text: "Words on a pill", x: 0, y: 0, w: 220, h: 80, meta: { textStyle: { ...LOOK, bg: "solid" } } });
    store.putCard("f", { id: "b", text: "/button Go\nhttps://example.com", x: 300, y: 0, w: 160, h: 60, meta: { textStyle: { ...BUTTON } } });
    const file = JSON.parse(JSON.stringify(store.load("f")));
    const back = store.importField(JSON.stringify(file), "copy");
    assert.deepEqual(back.doc.cards.find((c) => c.id === "a")!.meta?.textStyle, { ...LOOK, bg: "solid" });
    assert.deepEqual(back.doc.cards.find((c) => c.id === "b")!.meta?.textStyle, { ...BUTTON });
    file.cards[0].meta.textStyle = { preset: "<script>", bg: "solid", fill: "javascript:x" };
    assert.deepEqual(store.importField(JSON.stringify(file), "odd").doc.cards.find((c) => c.id === "a")!.meta?.textStyle, { bg: "solid" }, "a stranger's file keeps only what is known");

    const raw = JSON.parse(JSON.stringify(toPublished(store.load("f")).field));
    raw.cards.find((c: { id: string }) => c.id === "b").meta.textStyle.shape = "hexagon";
    const pub = parsePublished(raw);
    assert.deepEqual(pub.cards.find((c) => c.id === "a")!.meta?.textStyle, { ...LOOK, bg: "solid" });
    const { shape: _s, ...rest } = BUTTON;
    assert.deepEqual(pub.cards.find((c) => c.id === "b")!.meta?.textStyle, rest, "an unknown shape is dropped");
    assert.deepEqual(publishedToDocument(pub).cards.find((c) => c.id === "a")!.meta?.textStyle, { ...LOOK, bg: "solid" }, "read-only keeps it");
    const svg = fieldPictureSvg(toPublished(store.load("f")).field);
    assert.match(svg, /fill="#facc15"/, "the button in its fill");
    assert.match(svg, /<path d="[^"]+" fill="#111111"\/>/, "the words' pill in its colour");
  }));
});

describe("button Tinks", () => {
  it("read a label and a link; a web address, a Tink or a Field", () => {
    assert.deepEqual(parseButton("/button Sign up\nhttps://example.com/join"), { label: "Sign up", link: { kind: "web", url: "https://example.com/join" } });
    assert.deepEqual(parseButton("/button Docs\nexample.com/docs"), { label: "Docs", link: { kind: "web", url: "https://example.com/docs" } }, "a bare address is https");
    assert.deepEqual(parseButton("/btn Old\nhttp://example.org"), { label: "Old", link: { kind: "web", url: "http://example.org/" } });
    assert.deepEqual(parseButton("/button Write\nmailto:tink@tinking.app"), { label: "Write", link: { kind: "web", url: "mailto:tink@tinking.app" } });
    assert.deepEqual(parseButton("/button See it\n[[tink:card_42]]"), { label: "See it", link: { kind: "tink", id: "card_42" } });
    assert.deepEqual(parseButton("/button Next\n[[field:ideas]]"), { label: "Next", link: { kind: "field", to: "ideas" } });
    assert.deepEqual(parseButton("/button Theirs\n[[field:@alice/plan]]"), { label: "Theirs", link: { kind: "field", to: "@alice/plan" } });
    assert.deepEqual(parseButton("/button Soon"), { label: "Soon", link: null }, "no link yet");
    assert.equal(parseButton("A note\n/button no"), null, "only a first line makes a button");
    assert.equal(parseButton("/buttons x"), null);
  });

  it("refuse every other scheme", () => {
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>1</script>", "file:///etc/passwd", "vbscript:x", "blob:https://x/1", "ftp://example.com", "mailto:nobody", "[[tink:<x>]]", "//evil.example"]) {
      const b = parseButton(`/button Click\n${bad}`)!;
      assert.equal(b.link, null, `${bad} is refused`);
      assert.match(b.refused ?? "", /only web/, `${bad} says why`);
    }
  });

  it("is a rich Tink: never a run, no link preview fetched", () => {
    const p = parseCard("/button Sign up\nhttps://example.com/join");
    assert.equal(p.kind, "idea");
    assert.equal(p.isActionable, false);
    assert.deepEqual(p.urls, [], "its address is where it goes, not a link to preview");
    assert.equal(p.unknownCommand, undefined, "/button is a command");
  });
});

describe("the agent's tools", () => {
  it("field_put_card and field_batch take a style and a button, checked", withStore(async (store) => {
    const server = createTinkingMcpServer({ store });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "textbtn-test", version: "1.0.0" }, { capabilities: {} });
    await Promise.all([server.connect(a), client.connect(b)]);
    try {
      const { tools } = await client.listTools();
      const put = tools.find((t) => t.name === "field_put_card")!;
      assert.match(put.description ?? "", /\/button <label>/, "the tool says how to make a button");
      const schema = JSON.stringify(put.inputSchema);
      for (const word of ["typewriter", "outline", "circle", "fill"]) assert.ok(schema.includes(word), `the style's options are listed: ${word}`);
      const r = await client.callTool({ name: "field_put_card", arguments: { field: "f", id: "btn", text: "/button Join\nhttps://example.com", style: { ...BUTTON, shape: "star" } } });
      assert.notEqual(r.isError, true, JSON.stringify(r));
      const { shape: _s, ...rest } = BUTTON;
      assert.deepEqual(store.load("f").cards[0]!.meta?.textStyle, rest, "unknown values ignored");
      await client.callTool({ name: "field_put_card", arguments: { field: "f", id: "btn", text: "/button Join\nhttps://example.com", style: null } });
      assert.equal(store.load("f").cards[0]!.meta?.textStyle, undefined, "null clears it");
      await client.callTool({ name: "field_batch", arguments: { field: "f", cards: [{ id: "t", text: "Big words", style: { preset: "strong", bg: "solid", color: "#dc2626" } }, { id: "bad", text: "/button Evil\njavascript:alert(1)" }] } });
      const by = new Map(store.load("f").cards.map((c) => [c.id, c]));
      assert.deepEqual(by.get("t")!.meta?.textStyle, { preset: "strong", bg: "solid", color: "#dc2626" });
      assert.equal(parseButton(by.get("bad")!.text)!.link, null, "a javascript: button stores no link to follow");
      assert.notEqual(by.get("bad")!.author, undefined);
    } finally {
      await client.close().catch(() => {});
    }
  }));
});
