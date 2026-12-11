import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readingOrder, type OrderCard, type OrderWire } from "../src/engine/order.js";

const c = (id: string, x: number, y: number, text = id, sourceStepId?: string, sourceTurn?: number): OrderCard => ({
  id, x, y, text, ...(sourceStepId ? { meta: { sourceStepId, ...(sourceTurn ? { sourceTurn } : {}) } } : {}),
});
const w = (fromId: string, toId: string): OrderWire => ({ fromId, toId });

function check(cards: OrderCard[], wires: OrderWire[]): string[] {
  const order = readingOrder({ cards, wires });
  assert.equal(order.length, cards.length, "every id");
  assert.equal(new Set(order).size, cards.length, "once");
  assert.deepEqual(readingOrder({ cards: [...cards].reverse(), wires: [...wires].reverse() }), order, "same input, same order");
  return order;
}

describe("readingOrder (proof f)", () => {
  it("starts at the top-most heading, not the top-left Tink", () => {
    const order = check([c("tl", 0, 0, "just a note"), c("h", 400, 300, "# Title\nbody"), c("h2", 0, 600, "# Lower heading"), c("x", 400, 420)], [w("h", "x")]);
    assert.deepEqual(order, ["h", "x", "tl", "h2"]);
  });

  it("with no heading, starts top-left, and rows allow 60 px", () => {
    // b sits 50 px lower than a but left of it: same row, so b comes first.
    const order = check([c("a", 300, 50), c("b", 0, 100), c("d", 0, 400), c("e", 300, 170)], []);
    assert.deepEqual(order, ["b", "a", "e", "d"]);
  });

  it("walks depth first, branches in order of y then x", () => {
    const order = check(
      [c("root", 0, 0), c("low", 300, 400), c("high", 300, 100), c("highR", 600, 100), c("deep", 900, 900), c("tail", 0, 2000)],
      [w("root", "low"), w("root", "highR"), w("root", "high"), w("high", "deep"), w("deep", "root")],
    );
    assert.deepEqual(order, ["root", "high", "deep", "highR", "low", "tail"]);
  });

  it("puts answer Tinks right after their source, by turn, and unreached Tinks in reading position", () => {
    const order = check(
      [
        c("ask", 0, 0, "# The question"),
        c("ans2", 600, 900, "second", "ask", 2),
        c("ans1", 300, 900, "first", "ask", 1),
        c("next", 300, 0),
        c("lone1", 900, 500),
        c("lone0", 0, 520),
        c("late", 0, 300, "answer of a later Tink", "lone0"),
      ],
      [w("ask", "next"), w("next", "late")],
    );
    // ask, its answers (turn 1 then 2), then the wire target; `late` waits for its source,
    // then the unreached Tinks in reading position (lone0 and lone1 share a row; x decides).
    assert.deepEqual(order, ["ask", "ans1", "ans2", "next", "lone0", "late", "lone1"]);
  });

  it("handles a source cycle, missing ends and an empty Field", () => {
    assert.deepEqual(readingOrder({ cards: [], wires: [] }), []);
    const order = check([c("a", 0, 0, "a", "b"), c("b", 100, 0, "b", "a")], [w("a", "ghost"), w("ghost", "b")]);
    assert.deepEqual(order, ["a", "b"]);
  });
});
