import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  annotateCards,
  COLLAPSED_BOX_H,
  COLLAPSED_BOX_W,
  compileSubgraph,
  FieldStore,
  packAndFitBoxes,
  parseCard,
  recomputeBoxBounds,
  ScopeIndex,
} from "../src/engine/index.js";
import { parsePublished, publishedToDocument, toPublished } from "../src/engine/published.js";
import { changeDelta, handleAppSync } from "../src/mcp/sync.js";
import { ClientSpatialIndex } from "../src/ui/spatial-index.js";

function withStore(fn: (store: FieldStore, dir: string) => void | Promise<void>) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-collapsible-boxes-"));
    try {
      await fn(new FieldStore(dir), dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

describe("collapsible & expandable boxes", () => {
  it(
    "1. collapses to 280x88 storing expandedW/expandedH, restores exact dimensions on expand, and round-trips through undo/redo, file import, and publishing",
    withStore(async (store) => {
      const box = store.putBox("f", {
        id: "b1",
        title: "Checkout Flow",
        x: 100,
        y: 120,
        w: 620,
        h: 440,
        color: "sky",
      });
      store.putCard("f", { id: "c1", text: "Screen 1", x: 130, y: 180, w: 220, h: 90, boxId: "b1" });
      store.putCard("f", { id: "c2", text: "Screen 2", x: 400, y: 310, w: 220, h: 90, boxId: "b1" });

      const beforeCollapse = store.load("f").boxes.find((b) => b.id === "b1")!;
      const origW = beforeCollapse.w;
      const origH = beforeCollapse.h;
      assert.ok(origW >= 620 && origH >= 440);
      assert.equal(beforeCollapse.collapsed, undefined);

      // Collapse via app_sync set_box
      await handleAppSync(store, { action: "set_box", field: "f", boxId: "b1", collapsed: true });
      const collapsed = store.load("f").boxes.find((b) => b.id === "b1")!;
      assert.equal(collapsed.collapsed, true);
      assert.equal(collapsed.w, COLLAPSED_BOX_W);
      assert.equal(collapsed.h, COLLAPSED_BOX_H);
      assert.equal(collapsed.expandedW, origW);
      assert.equal(collapsed.expandedH, origH);

      // All members keep their boxId even when their expanded coordinates sit outside 280x88
      store.putCard("f", { id: "outside", text: "Unrelated note", x: 900, y: 120 });
      const afterSaveDoc = store.load("f");
      assert.equal(afterSaveDoc.cards.find((c) => c.id === "c1")!.boxId, "b1");
      assert.equal(afterSaveDoc.cards.find((c) => c.id === "c2")!.boxId, "b1");

      // Published & imported Fields preserve collapsed state and remembered expanded dimensions
      const pub = toPublished(afterSaveDoc).field;
      const pubBox = pub.boxes.find((b) => b.id === "b1")!;
      assert.equal(pubBox.collapsed, true);
      assert.equal(pubBox.w, 280);
      assert.equal(pubBox.h, 88);
      assert.equal(pubBox.expandedW, origW);
      assert.equal(pubBox.expandedH, origH);

      const reparsed = parsePublished(JSON.stringify(pub));
      const importedDoc = publishedToDocument(reparsed);
      const impBox = importedDoc.boxes.find((b) => b.id === "b1")!;
      assert.equal(impBox.collapsed, true);
      assert.equal(impBox.expandedW, origW);
      assert.equal(impBox.expandedH, origH);

      const fileCopy = store.importField(JSON.stringify(afterSaveDoc), "copy");
      const fileBox = fileCopy.doc.boxes.find((b) => b.id === "b1")!;
      assert.equal(fileBox.collapsed, true);
      assert.equal(fileBox.w, 280);
      assert.equal(fileBox.h, 88);
      assert.equal(fileBox.expandedW, origW);
      assert.equal(fileBox.expandedH, origH);

      // Expand via set_box -> restores exact remembered dimensions
      await handleAppSync(store, { action: "set_box", field: "f", boxId: "b1", collapsed: false });
      const expanded = store.load("f").boxes.find((b) => b.id === "b1")!;
      assert.ok(!expanded.collapsed);
      assert.equal(expanded.w, origW);
      assert.equal(expanded.h, origH);
      assert.equal(expanded.expandedW, undefined);
      assert.equal(expanded.expandedH, undefined);

      // Collapse/expand also works through putBox and undo/redo
      store.putBox("f", { id: box.id, title: "Checkout Flow", collapsed: true });
      assert.equal(store.load("f").boxes.find((b) => b.id === "b1")!.collapsed, true);
      assert.equal(store.load("f").boxes.find((b) => b.id === "b1")!.w, 280);
      store.undo("f");
      assert.ok(!store.load("f").boxes.find((b) => b.id === "b1")!.collapsed);
      assert.equal(store.load("f").boxes.find((b) => b.id === "b1")!.w, origW);
      store.redo("f");
      assert.equal(store.load("f").boxes.find((b) => b.id === "b1")!.collapsed, true);
      assert.equal(store.load("f").boxes.find((b) => b.id === "b1")!.w, 280);
    }),
  );

  it(
    "2. moving a collapsed box moves all hidden members in lockstep and preserves their relative offsets",
    withStore((store) => {
      store.putBox("f", { id: "b1", title: "Pipeline", x: 50, y: 60, w: 600, h: 420 });
      store.putCard("f", { id: "m1", text: "Step A", x: 80, y: 120, w: 220, h: 90, boxId: "b1" });
      store.putCard("f", { id: "m2", text: "Step B", x: 370, y: 290, w: 220, h: 90, boxId: "b1" });

      const pre = store.load("f");
      const preB = pre.boxes.find((b) => b.id === "b1")!;
      const preM1 = pre.cards.find((c) => c.id === "m1")!;
      const preM2 = pre.cards.find((c) => c.id === "m2")!;
      const off1 = { dx: preM1.x - preB.x, dy: preM1.y - preB.y };
      const off2 = { dx: preM2.x - preB.x, dy: preM2.y - preB.y };

      store.setBox("f", { boxId: "b1", collapsed: true });
      store.moveBox("f", "b1", 450, 360);

      const moved = store.load("f");
      const movedB = moved.boxes.find((b) => b.id === "b1")!;
      const movedM1 = moved.cards.find((c) => c.id === "m1")!;
      const movedM2 = moved.cards.find((c) => c.id === "m2")!;

      assert.equal(movedB.x, 450);
      assert.equal(movedB.y, 360);
      assert.equal(movedB.w, 280);
      assert.equal(movedB.h, 88);
      assert.equal(movedM1.x - movedB.x, off1.dx);
      assert.equal(movedM1.y - movedB.y, off1.dy);
      assert.equal(movedM2.x - movedB.x, off2.dx);
      assert.equal(movedM2.y - movedB.y, off2.dy);
      assert.equal(movedM1.boxId, "b1");
      assert.equal(movedM2.boxId, "b1");

      // Expanding at the new position restores the box around the shifted members seamlessly
      store.setBox("f", { boxId: "b1", collapsed: false });
      const post = store.load("f");
      const postB = post.boxes.find((b) => b.id === "b1")!;
      assert.equal(postB.x, 450);
      assert.equal(postB.y, 360);
      assert.equal(postB.w, preB.w);
      assert.equal(postB.h, preB.h);
      assert.equal(post.cards.find((c) => c.id === "m1")!.x, 450 + off1.dx);
      assert.equal(post.cards.find((c) => c.id === "m2")!.x, 450 + off2.dx);
    }),
  );

  it(
    "3. recomputeBoxBounds, packAndFitBoxes, and tidyField preserve collapsed 280x88 dimensions without repacking hidden members",
    withStore((store) => {
      store.putBox("f", { id: "b1", title: "Folded Stack", x: 100, y: 100, w: 640, h: 480 });
      store.putCard("f", { id: "m1", text: "First idea", x: 140, y: 160, w: 240, h: 96, boxId: "b1" });
      store.putCard("f", { id: "m2", text: "Far corner idea", x: 450, y: 380, w: 240, h: 96, boxId: "b1" });

      store.setBox("f", { boxId: "b1", collapsed: true });
      const collapsedSnap = store.load("f");
      const m1Before = { ...collapsedSnap.cards.find((c) => c.id === "m1")! };
      const m2Before = { ...collapsedSnap.cards.find((c) => c.id === "m2")! };

      recomputeBoxBounds(collapsedSnap);
      assert.equal(collapsedSnap.boxes[0]!.w, 280);
      assert.equal(collapsedSnap.boxes[0]!.h, 88);

      packAndFitBoxes(collapsedSnap, true);
      assert.equal(collapsedSnap.boxes[0]!.w, 280);
      assert.equal(collapsedSnap.boxes[0]!.h, 88);
      assert.equal(collapsedSnap.cards.find((c) => c.id === "m1")!.x, m1Before.x);
      assert.equal(collapsedSnap.cards.find((c) => c.id === "m2")!.x, m2Before.x);
      assert.equal(collapsedSnap.cards.find((c) => c.id === "m2")!.y, m2Before.y);

      // tidyField (both deoverlap and relayout) keeps 280x88 and preserves relative member offsets
      const deoverlapped = store.tidyField("f", "deoverlap");
      const bDe = deoverlapped.boxes.find((b) => b.id === "b1")!;
      assert.equal(bDe.w, 280);
      assert.equal(bDe.h, 88);
      assert.equal(deoverlapped.cards.find((c) => c.id === "m2")!.x - bDe.x, m2Before.x - 100);
      assert.equal(deoverlapped.cards.find((c) => c.id === "m2")!.y - bDe.y, m2Before.y - 100);

      const relaid = store.tidyField("f", "relayout");
      const bRe = relaid.boxes.find((b) => b.id === "b1")!;
      assert.equal(bRe.w, 280);
      assert.equal(bRe.h, 88);
      assert.equal(relaid.cards.find((c) => c.id === "m1")!.boxId, "b1");
      assert.equal(relaid.cards.find((c) => c.id === "m2")!.boxId, "b1");
      assert.equal(relaid.cards.find((c) => c.id === "m2")!.x - bRe.x, m2Before.x - 100);
      assert.equal(relaid.cards.find((c) => c.id === "m2")!.y - bRe.y, m2Before.y - 100);
    }),
  );

  it(
    "4. ScopeIndex and compileSubgraph still see all members inside a collapsed box",
    withStore((store) => {
      store.putBox("f", { id: "b1", title: "Research Notes", x: 60, y: 60, w: 640, h: 460 });
      store.putCard("f", { id: "n1", text: "Note Alpha: latency target is 8ms", x: 90, y: 120, boxId: "b1" });
      store.putCard("f", { id: "n2", text: "Note Beta: zero floating wires", x: 390, y: 310, boxId: "b1" });
      store.putCard("f", { id: "ai_in_box", text: "/ai [box] Summarize our box notes", x: 90, y: 310, boxId: "b1" });
      store.putCard("f", { id: "ai_wired_box", text: "/ai [wired] Review wired box", x: 820, y: 80 });
      store.putCard("f", { id: "ai_wired_member", text: "/ai [wired] Review wired member", x: 820, y: 300 });
      store.putWire("f", { fromId: "b1", toId: "ai_wired_box", kind: "context" });
      store.putWire("f", { fromId: "n2", toId: "ai_wired_member", kind: "context" });

      store.setBox("f", { boxId: "b1", collapsed: true });
      const doc = store.load("f");
      assert.equal(doc.boxes[0]!.collapsed, true);
      assert.equal(doc.boxes[0]!.w, 280);

      // ScopeIndex counts all hidden members inside the collapsed box
      const scopeIdx = new ScopeIndex(doc);
      const parsedMap = new Map(doc.cards.map((c) => [c.id, parseCard(c.text)]));
      annotateCards(doc, doc.cards, (c) => parsedMap.get(c.id)!, scopeIdx);

      const inBoxScope = doc.cards.find((c) => c.id === "ai_in_box")!.meta?.scope;
      assert.equal(inBoxScope?.mode, "box");
      assert.equal(inBoxScope?.count, 2);

      const wiredBoxScope = doc.cards.find((c) => c.id === "ai_wired_box")!.meta?.scope;
      assert.equal(wiredBoxScope?.mode, "wired");
      assert.equal(wiredBoxScope?.count, 3); // n1, n2, ai_in_box

      // compileSubgraph includes every member's full text whether box-scoped or wired
      const subBox = compileSubgraph(doc, "ai_in_box", undefined);
      const boxSeenIds = new Set(subBox.trustedContext.map((e) => e.sourceId));
      assert.ok(boxSeenIds.has("n1"));
      assert.ok(boxSeenIds.has("n2"));

      const subWiredBox = compileSubgraph(doc, "ai_wired_box", undefined);
      const wiredSeenIds = new Set(subWiredBox.trustedContext.map((e) => e.sourceId));
      assert.ok(wiredSeenIds.has("n1"));
      assert.ok(wiredSeenIds.has("n2"));

      const subWiredMember = compileSubgraph(doc, "ai_wired_member", undefined);
      const memberSeenIds = new Set(subWiredMember.trustedContext.map((e) => e.sourceId));
      assert.ok(memberSeenIds.has("n2"));
    }),
  );

  it(
    "5. ClientSpatialIndex hides collapsed members & internal wires, blocks hitTestCardAt on hidden members, and routes boundary wires to the collapsed box's 280x88 rect",
    withStore((store) => {
      store.putBox("f", { id: "b1", title: "Auth Module", x: 100, y: 100, w: 600, h: 420 });
      store.putCard("f", { id: "m1", text: "Token Parser", x: 130, y: 160, w: 220, h: 90, boxId: "b1" });
      store.putCard("f", { id: "m2", text: "Session Check", x: 410, y: 310, w: 220, h: 90, boxId: "b1" });
      store.putCard("f", { id: "ext_in", text: "HTTP Request", x: -280, y: 140, w: 220, h: 90 });
      store.putCard("f", { id: "ext_out", text: "Audit Logger", x: 920, y: 140, w: 220, h: 90 });

      const wInternal = store.putWire("f", { id: "w_int", fromId: "m1", toId: "m2", kind: "flow" });
      const wBoxToMem = store.putWire("f", { id: "w_box_mem", fromId: "b1", toId: "m2", kind: "context" });
      const wIn = store.putWire("f", { id: "w_in", fromId: "ext_in", toId: "m1", kind: "flow" });
      const wOut = store.putWire("f", { id: "w_out", fromId: "m2", toId: "ext_out", kind: "flow" });

      const expandedDoc = store.load("f");
      store.setBox("f", { boxId: "b1", collapsed: true });
      const collapsedDoc = store.load("f");

      const idx = new ClientSpatialIndex();
      idx.rebuild(collapsedDoc);
      idx.ensureRoutes(collapsedDoc.wires);

      // Hidden members are not in queryViewport and cannot be hit-tested
      const vp = idx.queryViewport(-1000, -1000, 2000, 2000);
      assert.deepEqual(vp.cards.map((c) => c.id).sort(), ["ext_in", "ext_out"]);
      assert.equal(idx.hitTestCardAt(160, 190), null);
      assert.equal(idx.hitTestCardAt(440, 340), null);
      assert.equal(idx.hitTestCardAt(-200, 170)?.id, "ext_in");

      // Internal wires inside collapsed box are hidden (no geometry, omitted from viewport query)
      assert.equal(idx.isWireHiddenByCollapse(wInternal), true);
      assert.equal(idx.isWireHiddenByCollapse(wBoxToMem), true);
      assert.equal(idx.wireCurveById.get("w_int"), undefined);
      assert.equal(idx.wireCurveById.get("w_box_mem"), undefined);
      assert.deepEqual(vp.wires.map((w) => w.id).sort(), ["w_in", "w_out"]);

      // Boundary wires route cleanly to collapsed box B's 280x88 rect (x: 100..380, y: 100..188)
      assert.equal(idx.isWireHiddenByCollapse(wIn), false);
      assert.equal(idx.isWireHiddenByCollapse(wOut), false);
      const curveIn = idx.wireCurveById.get("w_in")!;
      const curveOut = idx.wireCurveById.get("w_out")!;
      assert.ok(curveIn, "incoming boundary wire has a curve");
      assert.ok(curveOut, "outgoing boundary wire has a curve");

      // Incoming wire ends on collapsed box's left edge (x === 100, 100 <= y <= 188)
      assert.equal(curveIn.p3.x, 100);
      assert.ok(curveIn.p3.y >= 100 && curveIn.p3.y <= 188, `p3.y=${curveIn.p3.y} on collapsed box edge`);

      // Outgoing wire starts on collapsed box's right edge (x === 380, 100 <= y <= 188), NOT m2's hidden x=630!
      assert.equal(curveOut.p0.x, 100 + COLLAPSED_BOX_W);
      assert.ok(curveOut.p0.y >= 100 && curveOut.p0.y <= 188, `p0.y=${curveOut.p0.y} on collapsed box edge`);

      // Delta sync expanding the box restores member visibility, internal wires, and member wire endpoints
      const delta = changeDelta(collapsedDoc, expandedDoc);
      const snap = store.enrich(collapsedDoc);
      idx.applyDelta(snap, delta);
      idx.ensureRoutes(snap.doc.wires);

      const vpAfter = idx.queryViewport(-1000, -1000, 2000, 2000);
      assert.equal(vpAfter.cards.length, 4);
      assert.ok(idx.wireCurveById.get("w_int"), "internal wire restored on expand");
      const curveOutExpanded = idx.wireCurveById.get("w_out")!;
      assert.ok(curveOutExpanded.p0.x > 500, `expanded wire starts at m2's right edge (${curveOutExpanded.p0.x})`);
    }),
  );
});
