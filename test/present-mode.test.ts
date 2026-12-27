import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Box, Card, FieldDocument, Wire, WireKind } from "../src/types.js";
import {
  buildPresentationItems,
  formatPresentationMarkdown,
} from "../src/ui/present.js";

function makeCard(
  id: string,
  x: number,
  y: number,
  text: string,
  extra: Partial<Card> = {},
): Card {
  return {
    id,
    x,
    y,
    w: 320,
    h: 140,
    text,
    color: "paper",
    boxId: null,
    locked: false,
    author: "user",
    adoptedHash: null,
    status: "idle",
    lastOutput: null,
    lastRunAt: null,
    createdAt: "2026-12-27T00:00:00.000Z",
    updatedAt: "2026-12-27T00:00:00.000Z",
    ...extra,
  };
}

function makeBox(id: string, title: string, x: number, y: number, extra: Partial<Box> = {}): Box {
  return {
    id,
    title,
    x,
    y,
    w: 480,
    h: 320,
    color: "sky",
    locked: false,
    author: "user",
    ...extra,
  };
}

function makeWire(
  id: string,
  fromId: string,
  toId: string,
  kind: WireKind = "flow",
  label = "",
): Wire {
  return {
    id,
    fromId,
    toId,
    kind,
    label,
    author: "user",
    armedHash: null,
  };
}

function makeDoc(
  cards: Card[],
  boxes: Box[] = [],
  wires: Wire[] = [],
  title?: string,
): FieldDocument {
  return {
    version: 1,
    name: "strategy-deck",
    ...(title ? { title } : {}),
    updatedAt: "2026-12-27T00:00:00.000Z",
    camera: { x: 0, y: 0, zoom: 1 },
    cards,
    boxes,
    wires,
  };
}

describe("Present Mode — buildPresentationItems & formatPresentationMarkdown", () => {
  it('orders scope="box" topologically along internal wires first and y, x reading order second', () => {
    const boxA = makeBox("box_a", "Funnel Analysis", 0, 0);
    const boxB = makeBox("box_b", "Other Box", 600, 0);

    // Note: "step1" sits visually BELOW "step2" (y=360 vs y=100), but wires step1 -> step2!
    // Topological ordering must put step1 before step2.
    // Meanwhile "noteL" (x=40, y=90) and "noteR" (x=380, y=60) are in the same 60px reading row: noteL comes before noteR.
    const cards = [
      makeCard("step2", 40, 220, "/compute rate = conversions / visits", { boxId: "box_a", lastOutput: 0.125 }),
      makeCard("noteR", 380, 60, "Right-hand note in top row", { boxId: "box_a" }),
      makeCard("step1", 40, 420, "/data Funnel Metrics\nvisits,conversions\n1000,125", { boxId: "box_a" }),
      makeCard("noteL", 40, 90, "Left-hand note in top row", { boxId: "box_a" }),
      makeCard("otherBoxCard", 640, 80, "Inside Box B", { boxId: "box_b" }),
      makeCard("unboxedCard", 900, 80, "Loose note"),
    ];
    const wires = [
      makeWire("w1", "step1", "step2", "flow", "metrics"),
    ];

    const items = buildPresentationItems(makeDoc(cards, [boxA, boxB], wires), {
      scope: "box",
      boxId: "box_a",
    });

    assert.deepEqual(
      items.map((i) => i.card.id),
      ["noteL", "noteR", "step1", "step2"],
    );
    assert.ok(items.every((i) => i.boxId === "box_a" && i.boxTitle === "Funnel Analysis"));
    const step2Item = items.find((i) => i.card.id === "step2")!;
    assert.equal(step2Item.prevWire?.label, "metrics");
    assert.equal(step2Item.incoming[0]?.cardId, "step1");
    assert.equal(step2Item.kind, "compute");
    assert.equal(step2Item.kindPill, "/compute");
  });

  it('walks scope="chain" across branches, diamond merges, and mid-chain upstream predecessors', () => {
    const cards = [
      makeCard("ingest", 0, 100, "/data Raw Signups"),
      makeCard("gate", 300, 100, "? signups > 100", { meta: { decision: { result: true, detail: "signups is 240" } } }),
      makeCard("branchLow", 600, 320, "Low-volume playbook"),
      makeCard("branchHigh", 600, 80, "High-volume playbook"),
      makeCard("synth", 920, 180, "/ai Synthesize launch plan", { status: "ran", lastOutput: "Launch on Tuesday." }),
      makeCard("unrelatedA", 0, 800, "Unrelated chain start"),
      makeCard("unrelatedB", 300, 800, "Unrelated chain end"),
    ];
    const wires = [
      makeWire("w_in", "ingest", "gate", "flow", "rows"),
      makeWire("w_yes", "gate", "branchHigh", "yes", "above target"),
      makeWire("w_no", "gate", "branchLow", "no", "below target"),
      makeWire("w_m1", "branchHigh", "synth", "context"),
      makeWire("w_m2", "branchLow", "synth", "context"),
      makeWire("w_unrel", "unrelatedA", "unrelatedB", "flow"),
    ];
    const doc = makeDoc(cards, [], wires);

    // Starting mid-chain at "gate": includes upstream "ingest", marks "gate" as isStartCard,
    // orders branches top-to-bottom ("branchHigh" then "branchLow") before converging at "synth",
    // and excludes disconnected chain "unrelatedA -> unrelatedB".
    const items = buildPresentationItems(doc, {
      scope: "chain",
      startCardId: "gate",
    });

    assert.deepEqual(
      items.map((i) => i.card.id),
      ["ingest", "gate", "branchHigh", "branchLow", "synth"],
    );

    const gateItem = items.find((i) => i.card.id === "gate")!;
    assert.equal(gateItem.isStartCard, true);
    assert.equal(gateItem.incoming.length, 1);
    assert.equal(gateItem.incoming[0]?.cardId, "ingest");
    assert.equal(gateItem.incoming[0]?.label, "rows");
    assert.deepEqual(
      gateItem.outgoing.map((o) => ({ to: o.cardId, kind: o.kind, label: o.label })),
      [
        { to: "branchHigh", kind: "yes", label: "above target" },
        { to: "branchLow", kind: "no", label: "below target" },
      ],
    );

    const synthItem = items.find((i) => i.card.id === "synth")!;
    assert.deepEqual(
      synthItem.incoming.map((x) => x.cardId),
      ["branchHigh", "branchLow"],
    );
  });

  it('handles cycles safely in scope="chain" and starts the cycle at startCardId regardless of coordinates', () => {
    // Card "a" sits lower on the canvas (y=400) than "b" (y=80) and "c" (y=200), in a 3-cycle a -> b -> c -> a,
    // fed by an upstream predecessor "seed" (y=500).
    const cards = [
      makeCard("seed", 0, 500, "Initial Hypothesis"),
      makeCard("a", 250, 400, "Draft Prototype"),
      makeCard("b", 500, 80, "User Test"),
      makeCard("c", 750, 200, "Critique & Refine"),
    ];
    const wires = [
      makeWire("w0", "seed", "a", "flow"),
      makeWire("w1", "a", "b", "flow", "build"),
      makeWire("w2", "b", "c", "flow", "observe"),
      makeWire("w3", "c", "a", "flow", "iterate"),
    ];

    const items = buildPresentationItems(makeDoc(cards, [], wires), {
      scope: "chain",
      startCardId: "a",
    });

    assert.deepEqual(
      items.map((i) => i.card.id),
      ["seed", "a", "b", "c"],
    );
    assert.equal(items.find((i) => i.card.id === "a")?.isStartCard, true);
    // Outgoing back-edge on "c" still records the cycle wire back to "a" so the presenter can loop interactively!
    const cItem = items.find((i) => i.card.id === "c")!;
    assert.equal(cItem.outgoing[0]?.cardId, "a");
    assert.equal(cItem.outgoing[0]?.label, "iterate");
  });

  it('groups scope="field" cleanly by Box (respecting inter-box flow & reading order) followed by unboxed cards', () => {
    // box2 sits higher (y=0) than box1 (y=300), BUT box1 wires into box2 -> box1 must come before box2!
    // box3 sits at y=600 with no inter-box wires -> comes third, followed by unboxed cards in flow/reading order.
    const boxes = [
      makeBox("box2", "2. Synthesis", 500, 0, { color: "lavender" }),
      makeBox("box1", "1. Research", 0, 300, { color: "sky" }),
      makeBox("box3", "3. Rollout", 0, 650, { color: "sage" }),
      makeBox("boxEmpty", "Empty Box", 900, 0),
    ];
    const cards = [
      makeCard("u2", 400, 1000, "Second unboxed step"),
      makeCard("b2_card", 520, 40, "/ai Synthesize research", { boxId: "box2" }),
      makeCard("b1_second", 220, 340, "Interview notes", { boxId: "box1" }),
      makeCard("b1_first", 20, 340, "Survey baseline", { boxId: "box1" }),
      makeCard("b3_card", 20, 690, "Launch checklist\n- [x] Ship beta\n- [ ] Announce", { boxId: "box3" }),
      makeCard("u1", 40, 1000, "First unboxed step"),
    ];
    const wires = [
      makeWire("w_box", "box1", "b2_card", "context", "all findings"),
      makeWire("w_unboxed", "u1", "u2", "flow", "then"),
    ];

    const items = buildPresentationItems(makeDoc(cards, boxes, wires, "Q4 Product Strategy"), {
      scope: "field",
    });

    assert.deepEqual(
      items.map((i) => i.card.id),
      ["b1_first", "b1_second", "b2_card", "b3_card", "u1", "u2"],
    );
    assert.deepEqual(
      items.map((i) => i.boxTitle),
      ["1. Research", "1. Research", "2. Synthesis", "3. Rollout", null, null],
    );
  });

  it("formats a clean, structured Markdown brief across Boxes, wired steps, tables, AI answers, and attachments", () => {
    const box = makeBox("box_data", "Revenue Model", 0, 0);
    const cards = [
      makeCard(
        "c_table",
        0,
        40,
        "/data Plans\n[[file:assets/0123456789-pricing_sheet.csv]]",
        {
          boxId: "box_data",
          status: "ran",
          lastOutput: [
            { plan: "Starter", arr: 12000 },
            { plan: "Pro", arr: 48000 },
          ],
        },
      ),
      makeCard("c_sum", 0, 220, "/compute total = sum(arr)", {
        boxId: "box_data",
        status: "ran",
        lastOutput: 60000,
      }),
      makeCard("c_ai", 400, 40, "/ai [wired] Write executive takeaway", {
        status: "ran",
        lastOutput: "Pro tier drives **80%** of recurring revenue.",
      }),
    ];
    const wires = [
      makeWire("w1", "c_table", "c_sum", "flow", "rows"),
      makeWire("w2", "c_sum", "c_ai", "flow", "total ARR"),
    ];
    const doc = makeDoc(cards, [box], wires, "Board Update");

    const fieldItems = buildPresentationItems(doc, { scope: "field" });
    const mdField = formatPresentationMarkdown(doc, fieldItems, { scope: "field" });

    assert.match(mdField, /^# Board Update\n/);
    assert.match(mdField, /## Revenue Model/);
    assert.match(mdField, /## Unboxed/);
    assert.ok(!mdField.includes("[[file:assets/"), "strips raw internal asset tokens");
    assert.match(mdField, /\[Attachment: pricing sheet\]/);
    assert.match(mdField, /\| plan \| arr \|/);
    assert.match(mdField, /\| Pro \| 48000 \|/);
    assert.match(mdField, /> ↓ _rows_/);
    assert.match(mdField, /\*\*Result:\*\* 60,000/);
    assert.match(mdField, /\*\*Prompt \(\/ai\):\*\* Write executive takeaway/);
    assert.match(mdField, /Pro tier drives \*\*80%\*\* of recurring revenue\./);

    // Box-scoped Markdown brief uses the Box title as # H1 and omits redundant ## Box subheaders
    const boxItems = buildPresentationItems(doc, { scope: "box", boxId: "box_data" });
    const mdBox = formatPresentationMarkdown(doc, boxItems, { scope: "box", boxId: "box_data" });
    assert.match(mdBox, /^# Revenue Model\n/);
    assert.match(mdBox, /_Board Update · 2 Tinks_/);
    assert.ok(!mdBox.includes("## Revenue Model"));
  });
});
