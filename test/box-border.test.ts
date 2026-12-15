// A box is bordered, and its border is the person's to style: line, weight, corners, fill.
// Stored on the box as `border`, checked by the engine, carried by undo and redo, the file,
// the agent's tools, a published Field and its picture.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { FieldStore } from "../src/engine/index.js";
import { parsePublished, publishedToDocument, toPublished } from "../src/engine/published.js";
import { fieldPictureSvg } from "../src/engine/picture.js";
import { handleAppSync } from "../src/mcp/sync.js";
import { createTinkingMcpServer } from "../src/mcp/server.js";
import { cleanBoxBorder, nextBoxBorder } from "../src/types.js";

function withStore(fn: (store: FieldStore, dir: string) => void | Promise<void>) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-box-border-"));
    try {
      await fn(new FieldStore(dir), dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

describe("a box's border", () => {
  it("keeps only known keys and values, leaves the defaults out, and merges a change", () => {
    assert.equal(cleanBoxBorder(undefined), undefined);
    assert.equal(cleanBoxBorder("dashed"), undefined);
    assert.equal(cleanBoxBorder([]), undefined);
    assert.equal(cleanBoxBorder({ line: "solid", weight: "thin", corners: "rounded", fill: "off" }), undefined, "all defaults is no border key");
    assert.deepEqual(cleanBoxBorder({ line: "dashed", weight: "thick", corners: "square", fill: "soft" }), { line: "dashed", weight: "thick", corners: "square", fill: "soft" });
    assert.deepEqual(cleanBoxBorder({ line: "wavy", weight: 3, corners: "square", colour: "red", __proto__x: 1 }), { corners: "square" }, "unknown values and keys ignored");
    assert.deepEqual(nextBoxBorder({ line: "dashed" }, { weight: "medium" }), { line: "dashed", weight: "medium" }, "a change keeps the other keys");
    assert.deepEqual(nextBoxBorder({ line: "dashed", weight: "medium" }, { line: "solid" }), { weight: "medium" }, "back to a default drops the key");
    assert.deepEqual(nextBoxBorder({ line: "dotted" }, { line: "zigzag" }), { line: "dotted" }, "an unknown value changes nothing");
    assert.equal(nextBoxBorder({ line: "dotted", fill: "soft" }, null), undefined, "null resets");
  });

  it("is saved with the Field, set from the page, and goes back and forward with undo and redo", withStore(async (store, dir) => {
    const box = store.putBox("f", { id: "b", title: "Plan", x: 0, y: 0, w: 400, h: 300, color: "sky" });
    assert.equal(box.border, undefined, "a new box has the default border: no key");
    await handleAppSync(store, { action: "set_box", field: "f", boxId: "b", border: { line: "dashed" } });
    await handleAppSync(store, { action: "set_box", field: "f", boxId: "b", border: { weight: "thick", corners: "bogus" } });
    assert.deepEqual(store.load("f").boxes[0]!.border, { line: "dashed", weight: "thick" });
    assert.deepEqual(new FieldStore(dir).load("f").boxes[0]!.border, { line: "dashed", weight: "thick" }, "on disk");
    store.undo("f");
    assert.deepEqual(store.load("f").boxes[0]!.border, { line: "dashed" }, "undo");
    store.undo("f");
    assert.equal(store.load("f").boxes[0]!.border, undefined, "undo again");
    store.redo("f");
    store.redo("f");
    assert.deepEqual(store.load("f").boxes[0]!.border, { line: "dashed", weight: "thick" }, "redo");
    await handleAppSync(store, { action: "set_box", field: "f", boxId: "b", border: null });
    assert.equal(store.load("f").boxes[0]!.border, undefined, "null puts the default back");
    assert.equal(store.load("f").boxes[0]!.color, "sky", "the colour is untouched");
  }));

  it("goes through putBox, batch and put_box from the page, each checked", withStore(async (store) => {
    store.putBox("f", { id: "a", title: "A", border: { line: "dotted", fill: "soft", nope: 1 } as never });
    store.batch("f", { boxes: [{ id: "c", title: "C", x: 900, y: 0, border: { corners: "square", weight: "huge" } as never }] });
    await handleAppSync(store, { action: "put_box", field: "f", box: { id: "d", title: "D", x: 0, y: 900, border: { line: "none" } } });
    const by = new Map(store.load("f").boxes.map((b) => [b.id, b.border]));
    assert.deepEqual(by.get("a"), { line: "dotted", fill: "soft" });
    assert.deepEqual(by.get("c"), { corners: "square" });
    assert.deepEqual(by.get("d"), { line: "none" });
    store.batch("f", { boxes: [{ id: "a", title: "A", border: { line: "solid" } }] });
    assert.deepEqual(store.load("f").boxes.find((b) => b.id === "a")!.border, { fill: "soft" }, "batch on an existing box changes the keys named");
    store.putBox("f", { id: "a", title: "A again" });
    assert.deepEqual(store.load("f").boxes.find((b) => b.id === "a")!.border, { fill: "soft" }, "a put without border keeps it");
  }));

  it("travels in a downloaded file and comes back on import, checked again", withStore((store) => {
    store.putBox("f", { id: "b", title: "Plan", x: 0, y: 0, w: 400, h: 300, border: { line: "dashed", weight: "medium", corners: "square", fill: "soft" } });
    const file = JSON.parse(JSON.stringify(store.load("f")));
    const back = store.importField(JSON.stringify(file), "copy");
    assert.deepEqual(back.doc.boxes[0]!.border, { line: "dashed", weight: "medium", corners: "square", fill: "soft" });
    file.boxes[0].border = { line: "<script>", weight: "thick", extra: "x" };
    const odd = store.importField(JSON.stringify(file), "odd");
    assert.deepEqual(odd.doc.boxes[0]!.border, { weight: "thick" }, "a stranger's file keeps only what is known");
  }));

  it("is published, read back, shown read-only, and drawn in the Field's picture", withStore((store) => {
    store.putBox("f", { id: "b", title: "Plan", x: 0, y: 0, w: 400, h: 300, color: "sage", border: { line: "dashed", fill: "soft" } });
    store.putBox("f", { id: "p", title: "Plain", x: 500, y: 0, w: 300, h: 200 });
    const pub = toPublished(store.load("f")).field;
    assert.deepEqual(pub.boxes.find((b) => b.id === "b")!.border, { line: "dashed", fill: "soft" });
    assert.equal("border" in pub.boxes.find((b) => b.id === "p")!, false, "the default sends nothing");
    const raw = JSON.parse(JSON.stringify(pub));
    raw.boxes[0].border = { line: "dashed", fill: "soft", weight: "1px;}" };
    const parsed = parsePublished(raw);
    assert.deepEqual(parsed.boxes[0]!.border, { line: "dashed", fill: "soft" });
    assert.deepEqual(publishedToDocument(parsed).boxes[0]!.border, { line: "dashed", fill: "soft" }, "the read-only document keeps it");
    const svg = fieldPictureSvg(parsed);
    assert.ok(svg.includes('fill="#e6f6ec" fill-opacity=".6" stroke="#15803d" stroke-width="1" stroke-dasharray="4 3"'), svg);
    assert.ok(svg.includes('fill="none" stroke="rgba(30,30,28,.3)" stroke-width="1"'), "an uncoloured box: the ink, faint");
  }));

  it("an AI sets it with field_put_box and field_batch", withStore(async (store) => {
    const server = createTinkingMcpServer({ store });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "box-border-test", version: "1.0.0" }, { capabilities: {} });
    await Promise.all([server.connect(a), client.connect(b)]);
    try {
      const { tools } = await client.listTools();
      const put = tools.find((t) => t.name === "field_put_box")!;
      assert.ok(put.description?.includes("border"), "the tool says boxes are bordered");
      assert.ok(JSON.stringify(put.inputSchema).includes("dashed"), "and lists the choices");
      const r = await client.callTool({ name: "field_put_box", arguments: { field: "f", id: "b", title: "Risks", color: "peach", border: { line: "dotted", weight: "medium", corners: "square", fill: "soft" } } });
      assert.notEqual(r.isError, true, JSON.stringify(r));
      assert.deepEqual(store.load("f").boxes[0]!.border, { line: "dotted", weight: "medium", corners: "square", fill: "soft" });
      await client.callTool({ name: "field_put_box", arguments: { field: "f", id: "b", title: "Risks", border: { line: "solid" } } });
      assert.deepEqual(store.load("f").boxes[0]!.border, { weight: "medium", corners: "square", fill: "soft" });
      await client.callTool({ name: "field_batch", arguments: { field: "f", boxes: [{ id: "b", title: "Risks", border: null }, { id: "n", title: "New", x: 900, y: 0, border: { line: "dashed" } }] } });
      const by = new Map(store.load("f").boxes.map((x) => [x.id, x.border]));
      assert.equal(by.get("b"), undefined, "null resets");
      assert.deepEqual(by.get("n"), { line: "dashed" });
      const bad = await client.callTool({ name: "field_put_box", arguments: { field: "f", id: "n", title: "New", border: { line: "wavy" } } }).catch((e: Error) => ({ isError: true, e }));
      assert.equal(bad.isError, true, "an unknown value is refused by the tool");
      assert.deepEqual(store.load("f").boxes.find((x) => x.id === "n")!.border, { line: "dashed" }, "and changes nothing");
    } finally {
      await client.close().catch(() => {});
    }
  }));
});
