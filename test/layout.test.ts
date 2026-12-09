import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore, LAYOUT_FORMS, reviewLayout } from "../src/engine/index.js";
import { agentGuide, LAYOUT_PLAYBOOK_SHORT } from "../src/engine/guide.js";
import type { FieldDocument } from "../src/types.js";

function withStore(fn: (store: FieldStore) => void | Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-layout-"));
  return Promise.resolve().then(() => fn(new FieldStore(dir))).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

// A Field shaped like a board gone wrong: one title card, six themed boxes in a single tall column,
// and an AI card parked far below everything.
function strip(store: FieldStore, f: string, titles = ["Plan", "Episode one", "Concept", "Money", "Production", "Links"]): void {
  store.putCard(f, { id: "hub", text: "**The Title**\nWhat this board is for.", x: 80, y: 80, author: "agent:claude-code" });
  titles.forEach((t, i) => {
    const y = 400 + i * 1500;
    store.putBox(f, { id: `b${i}`, title: t, x: 560, y, w: 700, h: 1300 });
    for (let k = 0; k < 4; k++) store.putCard(f, { id: `c${i}_${k}`, text: `**${t} ${k}**\nA note about ${t}.`, x: 600 + (k % 2) * 330, y: y + 80 + Math.floor(k / 2) * 500, boxId: `b${i}`, author: "agent:claude-code" });
  });
  store.putCard(f, { id: "ai", text: "/ai organize this field", x: 80, y: 400 + titles.length * 1500 + 300, author: "agent:claude-code" });
  unpin(store, f); // cards written with x and y count as placed by hand; these fixtures are not
}
function unpin(store: FieldStore, f: string): void {
  const d = store.load(f);
  for (const c of d.cards) if (c.meta?.pinned) { const { pinned: _p, ...m } = c.meta; c.meta = m; }
  store.save(d, false);
}

const rect = (doc: FieldDocument, id: string) => { const b = doc.boxes.find((x) => x.id === id); if (b) return b; return doc.cards.find((c) => c.id === id)!; };
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

describe("Layout: review and apply", () => {
  it("review flags a strip and an AI card far from its inputs", async () => {
    await withStore((store) => {
      strip(store, "s");
      store.putWire("s", { fromId: "c0_0", toId: "ai", kind: "context" });
      const r = reviewLayout(store.load("s"));
      assert.ok(r.metrics.aspect > 2.5, `aspect ${r.metrics.aspect}`);
      assert.ok(r.problems.some((p) => /strip/i.test(p)), r.problems.join("\n"));
      assert.ok(r.problems.some((p) => /AI card/.test(p)), r.problems.join("\n"));
    });
  });

  it("every form places everything without overlaps, and grid turns the strip into a landscape", async () => {
    await withStore((store) => {
      for (const form of LAYOUT_FORMS) {
        strip(store, form);
        const { doc } = store.layoutField(form, form);
        const tops = [...doc.boxes, ...doc.cards.filter((c) => !c.boxId)];
        for (let i = 0; i < tops.length; i++) for (let j = i + 1; j < tops.length; j++) assert.equal(overlap(tops[i]!, tops[j]!), false, `${form}: ${tops[i]!.id} overlaps ${tops[j]!.id}`);
        assert.equal(doc.cards.length, 6 * 4 + 2, `${form} lost cards`);
        for (const c of doc.cards.filter((c) => c.boxId)) { const b = doc.boxes.find((x) => x.id === c.boxId)!; assert.ok(c.x >= b.x && c.y >= b.y, `${form}: ${c.id} fell out of ${b.id}`); }
      }
      const r = reviewLayout(store.load("grid"));
      assert.ok(r.metrics.aspect < 1.5, `grid aspect ${r.metrics.aspect} (${r.metrics.width}x${r.metrics.height})`);
      assert.equal(r.metrics.overlaps, 0);
    });
  });

  it("order decides who comes first: the named things lead, in that order", async () => {
    await withStore((store) => {
      strip(store, "o");
      const { doc } = store.layoutField("o", "row", { order: ["hub", "b3", "b1"] });
      const x = (id: string) => rect(doc, id).x, y = (id: string) => rect(doc, id).y;
      assert.ok(y("hub") <= y("b3") && (y("b3") < y("b1") || x("hub") < x("b3")), "hub, then b3, then b1");
      assert.ok(x("b3") < x("b1") || y("b3") < y("b1"));
      const rest = ["b0", "b2"].map((id) => ({ id, x: x(id), y: y(id) }));
      assert.ok(rest.every((r) => r.y > y("b3") || r.x > x("b1")), "unnamed boxes follow the named ones");
    });
  });

  it("columns puts boxes side by side, tops aligned, loose cards above", async () => {
    await withStore((store) => {
      strip(store, "c", ["To do", "Doing", "Done"]);
      const { doc } = store.layoutField("c", "columns");
      const tops = doc.boxes.map((b) => b.y);
      assert.equal(new Set(tops).size, 1, `box tops ${tops}`);
      assert.ok(doc.boxes.every((b) => b.y > rect(doc, "hub").y), "boxes sit below the header row");
      assert.deepEqual([...doc.boxes].sort((a, b) => a.x - b.x).map((b) => b.id), ["b0", "b1", "b2"]);
    });
  });

  it("radial puts the first thing in the middle and the rest round it", async () => {
    await withStore((store) => {
      strip(store, "r");
      const { doc } = store.layoutField("r", "radial", { center: "hub" });
      const h = rect(doc, "hub"), hx = h.x + (("w" in h && h.w) || 320) / 2, hy = h.y + 70;
      const ring = doc.boxes.map((b) => Math.hypot(b.x + b.w / 2 - hx, b.y + b.h / 2 - hy));
      assert.ok(ring.every((d) => d > 300), `ring distances ${ring.map(Math.round)}`);
      const first = doc.boxes.find((b) => b.id === "b0")!; // clockwise from the top left
      assert.ok(first.x + first.w / 2 < hx && first.y + first.h / 2 < hy, "the first box is top left of the middle");
    });
  });

  it("a card a person pinned stays where it is, unless includePinned", async () => {
    await withStore((store) => {
      strip(store, "p");
      const d = store.load("p"); const ai = d.cards.find((c) => c.id === "ai")!; ai.meta = { ...ai.meta, pinned: true }; store.save(d, false);
      const at = [ai.x, ai.y];
      const kept = store.layoutField("p", "grid").doc.cards.find((c) => c.id === "ai")!;
      assert.deepEqual([kept.x, kept.y], at);
      const moved = store.layoutField("p", "grid", { includePinned: true }).doc.cards.find((c) => c.id === "ai")!;
      assert.notDeepEqual([moved.x, moved.y], at);
    });
  });

  it("recommends columns for status boxes, row for steps, flow for a wired process", async () => {
    await withStore((store) => {
      strip(store, "k", ["To do", "Doing", "Done"]);
      assert.equal(reviewLayout(store.load("k")).recommend[0]!.form, "columns");
      strip(store, "t", ["Week 1", "Week 2", "Week 3", "Week 4"]);
      assert.equal(reviewLayout(store.load("t")).recommend[0]!.form, "row");
      strip(store, "w");
      for (const [a, b] of [["c0_0", "c1_0"], ["c1_0", "c2_0"], ["c2_0", "c3_0"], ["c3_0", "c4_0"]]) store.putWire("w", { fromId: a!, toId: b!, kind: "flow" });
      assert.equal(reviewLayout(store.load("w")).recommend[0]!.form, "flow");
      strip(store, "h"); // a hub with many lines out is not a process
      for (let i = 0; i < 5; i++) store.putWire("h", { fromId: "hub", toId: `c${i}_0`, kind: "context" });
      assert.notEqual(reviewLayout(store.load("h")).recommend[0]!.form, "flow");
    });
  });

  it("a tall narrow box is reflowed into a landscape block, and radial refuses to sprawl", async () => {
    await withStore((store) => {
      const f = "t";
      store.putCard(f, { id: "hub", text: "**Title**\nx", x: 80, y: 80, author: "agent:claude-code" });
      for (let i = 0; i < 7; i++) {
        store.putBox(f, { id: `b${i}`, title: `Theme ${i}`, x: 500 + i * 5, y: 200 + i * 2000, w: 300, h: 1900 });
        for (let k = 0; k < 8; k++) store.putCard(f, { id: `c${i}_${k}`, text: `**Note ${k}**\nsome words about it`, x: 520, y: 260 + i * 2000 + k * 230, boxId: `b${i}`, author: "agent:claude-code" });
      }
      unpin(store, f);
      assert.ok(reviewLayout(store.load(f)).problems.some((p) => /tall and narrow/.test(p)));
      const res = store.layoutField(f, "radial", { center: "hub" }); // eight cards a box, boxes over 1300 tall once reflowed? they must not
      for (const b of res.doc.boxes) assert.ok(b.w >= b.h * 0.7, `box ${b.id} ${b.w}x${b.h} is still a tall column`);
      const r = reviewLayout(res.doc);
      assert.ok(r.metrics.aspect < 1.6 && r.metrics.aspect > 0.4, `shape ${r.metrics.width}x${r.metrics.height}`);
      assert.equal(r.metrics.overlaps, 0);
      assert.ok(!r.problems.some((p) => /tall and narrow/.test(p)));
      assert.ok(r.metrics.width < 7000 && r.metrics.height < 7000, `sprawl ${r.metrics.width}x${r.metrics.height}`);
      const g = store.layoutField(f, "grid", { boxColumns: 2 }).doc;
      assert.ok(g.boxes.every((b) => b.w > 400));
    });
  });

  it("the playbook reaches the agent: in the guide and in the card prompt", () => {
    assert.match(agentGuide(), /Laying out a Field/);
    assert.match(agentGuide(), /field_layout_review/);
    assert.match(LAYOUT_PLAYBOOK_SHORT, /field_layout/);
  });
});
