import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";

// A board gone wrong: a title card wired to a note in each of six themed boxes, the boxes tall,
// narrow and stacked in one column, and an AI card parked far below.
function strip(store: FieldStore, f: string): void {
  store.putCard(f, { id: "hub", text: "**The Title**\nWhat this board is for.", x: 80, y: 80, author: "agent:claude-code" });
  for (let i = 0; i < 6; i++) {
    const y = 400 + i * 2000;
    store.putBox(f, { id: `b${i}`, title: `Theme ${i}`, x: 560, y, w: 300, h: 1900 });
    for (let k = 0; k < 6; k++) store.putCard(f, { id: `c${i}_${k}`, text: `**Note ${k}**\nA note about theme ${i}.`, x: 580, y: y + 60 + k * 300, boxId: `b${i}`, author: "agent:claude-code" });
  }
  store.putCard(f, { id: "ai", text: "/ai organize this field", x: 80, y: 13000, author: "agent:claude-code" });
}
const withStore = (fn: (s: FieldStore) => void) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "fw-relayout-")); try { fn(new FieldStore(d)); } finally { fs.rmSync(d, { recursive: true, force: true }); } };
const shape = (rs: Array<{ x: number; y: number; w: number; h: number }>) => ({ w: Math.max(...rs.map((r) => r.x + r.w)) - Math.min(...rs.map((r) => r.x)), h: Math.max(...rs.map((r) => r.y + r.h)) - Math.min(...rs.map((r) => r.y)) });

describe("Tidy relayout: a Field comes out as a block, not a strip", () => {
  for (const wired of [false, true]) {
    it(`${wired ? "a title wired to every box" : "nothing wired"}: boxes wider than tall, the Field landscape, nothing overlapping or lost`, () => withStore((store) => {
      strip(store, "s");
      if (wired) for (let i = 0; i < 6; i++) store.putWire("s", { fromId: "hub", toId: `c${i}_0`, kind: "context" });
      const doc = store.tidyField("s", "relayout");
      assert.equal(doc.cards.length, 38);
      for (const b of doc.boxes) assert.ok(b.w >= b.h, `box ${b.id} is ${b.w}x${b.h}`);
      const s = shape(doc.boxes);
      assert.ok(s.h <= s.w * 1.2, `the boxes cover ${s.w}x${s.h}`);
      for (const a of doc.boxes) for (const b of doc.boxes) if (a.id < b.id) assert.ok(a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h, `${a.id} overlaps ${b.id}`);
      for (const c of doc.cards.filter((c) => c.boxId)) { const b = doc.boxes.find((x) => x.id === c.boxId)!; assert.ok(c.x >= b.x && c.y >= b.y && c.x < b.x + b.w && c.y < b.y + b.h, `${c.id} is outside ${b.id}`); }
    }));
  }

  it("order says what is read first", () => withStore((store) => {
    strip(store, "o");
    const doc = store.tidyField("o", "relayout", ["hub", "b4", "b2"]);
    const at = (id: string) => doc.boxes.find((b) => b.id === id) ?? doc.cards.find((c) => c.id === id)!;
    const before = (a: string, b: string) => at(a).y < at(b).y || (at(a).y === at(b).y && at(a).x < at(b).x);
    assert.ok(before("hub", "b4") && before("b4", "b2") && before("b2", "b0"), JSON.stringify(["hub", "b4", "b2", "b0"].map((id) => [id, at(id).x, at(id).y])));
  }));
});
