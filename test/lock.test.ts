// A locked Tink (or box) stays where it is, at its size: nothing moves it but the person unlocking it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { parseFieldFile } from "../src/engine/runtime.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createTinkingMcpServer } from "../src/mcp/server.js";

const withStore = (fn: (s: FieldStore) => void) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "tk-lock-"));
  try { fn(new FieldStore(d)); } finally { fs.rmSync(d, { recursive: true, force: true }); }
};
const at = (s: FieldStore, id: string) => {
  const c = s.load("f").cards.find((k) => k.id === id)!;
  return { x: c.x, y: c.y, w: c.w, h: c.h };
};
const AGENT = "agent:claude" as const;

describe("A locked Tink stays where it is", () => {
  it("is not moved or resized by a drag, a resize or a put with a place; text, colour and wires still change", () => withStore((s) => {
    s.putCard("f", { id: "a", text: "keep", x: 100, y: 100, w: 248, h: 98, locked: true });
    s.putCard("f", { id: "b", text: "free", x: 600, y: 100 });
    const home = at(s, "a");
    s.moveCard("f", "a", 400, 500, 320, 200);
    assert.deepEqual(at(s, "a"), home, "a drag or a resize does nothing");
    s.putCard("f", { id: "a", text: "keep, edited", x: 900, y: 900, w: 500, color: "sky", author: "user" });
    const a = s.load("f").cards.find((c) => c.id === "a")!;
    assert.deepEqual(at(s, "a"), home, "a put with a place keeps it there");
    assert.equal(a.text, "keep, edited", "its text stays editable");
    assert.equal(a.color, "sky");
    assert.equal(a.locked, true);
    s.batch("f", { wires: [{ fromId: "a", toId: "b", kind: "flow" }] });
    assert.equal(s.load("f").wires.length, 1, "it can be wired");
    s.putCard("f", { id: "a", text: a.text, x: 300, y: 300, locked: false });
    assert.equal(at(s, "a").x, 300, "unlocked, it moves again");
  }));

  it("Tidy, a full re-layout and a Tink dropped on it move the others, never it", () => withStore((s) => {
    s.putCard("f", { id: "a", text: "keep", x: 0, y: 0, locked: true });
    for (let i = 0; i < 4; i++) s.putCard("f", { id: `n${i}`, text: `note ${i}`, x: 10 + i * 5, y: 10 + i * 5 });
    const home = at(s, "a");
    s.tidyField("f", "deoverlap");
    assert.deepEqual(at(s, "a"), home, "Tidy");
    s.tidyField("f", "relayout");
    assert.deepEqual(at(s, "a"), home, "a full re-layout");
    const doc = s.load("f");
    const a = doc.cards.find((c) => c.id === "a")!;
    for (const c of doc.cards) {
      if (c === a) continue;
      const clear = c.x >= a.x + a.w || c.x + c.w <= a.x || c.y >= a.y + a.h || c.y + c.h <= a.y;
      assert.ok(clear, `${c.id} stepped aside (${c.x},${c.y})`);
    }
  }));

  it("a box drag leaves a locked member where it is; a locked box does not move or resize", () => withStore((s) => {
    s.putBox("f", { id: "bx", title: "Plans", x: 0, y: 0, w: 900, h: 600 });
    s.putCard("f", { id: "a", text: "keep", x: 40, y: 80, boxId: "bx", locked: true });
    s.putCard("f", { id: "b", text: "goes", x: 400, y: 80, boxId: "bx" });
    const a0 = at(s, "a"), b0 = at(s, "b");
    const box0 = s.load("f").boxes[0]!;
    s.moveBox("f", "bx", box0.x + 200, box0.y + 100);
    assert.deepEqual(at(s, "a"), a0, "the locked member stays");
    assert.equal(at(s, "b").x, b0.x + 200, "the other goes with the box");
    s.putBox("f", { id: "bx", title: "Plans", locked: true });
    const box1 = s.load("f").boxes[0]!;
    s.moveBox("f", "bx", box1.x + 300, box1.y, 2000, 2000);
    s.putBox("f", { id: "bx", title: "Plans!", x: 5000, y: 5000, w: 100, h: 100 });
    const box2 = s.load("f").boxes[0]!;
    assert.deepEqual([box2.x, box2.y, box2.w, box2.h], [box1.x, box1.y, box1.w, box1.h], "a locked box holds");
    assert.equal(box2.title, "Plans!", "its title still changes");
  }));

  it("an agent cannot move it and is told so; it can lock and, when asked, unlock", () => withStore((s) => {
    s.putCard("f", { id: "a", text: "keep", x: 0, y: 0, locked: true });
    const home = at(s, "a");
    assert.throws(() => s.putCard("f", { id: "a", text: "keep", x: 500, y: 500, author: AGENT }), /locked: a\. The person locked it so it stays where it is/);
    assert.throws(() => s.batch("f", { author: AGENT, cards: [{ id: "a", text: "keep", x: 500, y: 500 }] }), /locked/);
    assert.throws(() => s.batch("f", { author: AGENT, deleteCardIds: ["a"] }), /locked/);
    assert.deepEqual(at(s, "a"), home);
    s.putBox("f", { id: "bx", title: "B", x: 2000, y: 0, w: 400, h: 300, locked: true });
    assert.throws(() => s.putBox("f", { id: "bx", title: "B", x: 2500, y: 0, author: AGENT }), /Box is locked/);
    s.putCard("f", { id: "z", text: "an agent's", x: 3000, y: 0, author: AGENT });
    s.putCard("f", { id: "z", text: "an agent's", locked: true, author: AGENT });
    assert.equal(s.load("f").cards.find((c) => c.id === "z")!.locked, true, "an agent can lock");
    s.putCard("f", { id: "a", text: "keep", locked: false, author: AGENT });
    assert.equal(s.load("f").cards.find((c) => c.id === "a")!.locked, false, "and unlock, when the person asks it to");
    assert.match(s.renderSummary(s.load("f")), /`z` \([^)]*, locked\)/, "the summary says which are locked");
  }));

  it("undo, redo and the Field's file carry it", () => withStore((s) => {
    s.putCard("f", { id: "a", text: "keep", x: 0, y: 0 });
    s.putCard("f", { id: "a", text: "keep", x: 0, y: 0, locked: true });
    s.putBox("f", { id: "bx", title: "B", x: 2000, y: 0, w: 400, h: 300, locked: true });
    const raw = fs.readFileSync(path.join(s.getDataDir(), "fields", "f.field.json"), "utf8");
    const back = parseFieldFile(raw);
    assert.equal(back.cards.find((c) => c.id === "a")!.locked, true, "a file keeps a locked Tink");
    assert.equal(back.boxes.find((b) => b.id === "bx")!.locked, true, "and a locked box");
    s.undo("f");
    s.undo("f");
    assert.equal(s.load("f").cards[0]!.locked, false, "undo unlocks");
    s.redo("f");
    assert.equal(s.load("f").cards[0]!.locked, true, "redo locks again");
  }));

  it("over MCP, put_card sets and clears it, and an agent's move is refused with the reason", async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "tk-lock-mcp-"));
    const store = new FieldStore(d);
    const server = createTinkingMcpServer({ store });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "lock-test", version: "1.0.0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    try {
      const put = (args: Record<string, unknown>) => client.callTool({ name: "field_put_card", arguments: { field: "f", ...args } });
      store.putCard("f", { id: "a", text: "keep", x: 0, y: 0 });
      assert.ok(!(await put({ id: "a", text: "keep", locked: true })).isError);
      assert.equal(store.load("f").cards[0]!.locked, true, "set");
      const moved = await put({ id: "a", text: "keep", x: 700, y: 700 });
      assert.ok(moved.isError, "a move is refused");
      assert.match(JSON.stringify(moved.content), /locked it so it stays where it is/);
      assert.equal(store.load("f").cards[0]!.x, 0);
      assert.ok(!(await put({ id: "a", text: "keep", locked: false })).isError);
      assert.equal(store.load("f").cards[0]!.locked, false, "cleared");
    } finally {
      await client.close();
      fs.rmSync(d, { recursive: true, force: true });
    }
  });
});
