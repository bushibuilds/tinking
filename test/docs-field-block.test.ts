// The docs' example blocks: what they can say about a Tink's look matches what the app can press.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseFieldBlock, blockToFieldFile, inkStrokes, layoutBlock } from "../src/docs/field-block.js";

const SRC = `# A love letter to the last bus
backdrop blueprint
--- anchor (serif, size 36, ink white, w 330, at 0 0)
A love letter to the last bus
--- seat (typewriter, behind solid, ink yellow, centre, at 1 0, nudge 0 20)
Top deck, front left.
---
anchor -> seat
draw red: heart by anchor
draw ink: underline seat, thin`;

describe("docs field blocks", () => {
  it("carries the thought's title, backdrop and each Tink's style", () => {
    const b = parseFieldBlock(SRC);
    assert.equal(b.title, "A love letter to the last bus");
    assert.equal(b.backdrop, "#1f4e8c");
    assert.equal(b.cards[0]!.style?.preset, "serif");
    assert.equal(b.cards[0]!.style?.size, 36);
    assert.equal(b.cards[0]!.style?.color, "#ffffff");
    assert.equal(b.cards[1]!.style?.bg, "solid");
    assert.equal(b.cards[1]!.style?.align, "center");
    assert.equal(b.inks.length, 2);
  });
  it("refuses a size A- and A+ cannot reach, and a pen Sketch does not have", () => {
    assert.throws(() => parseFieldBlock("--- a (size 30)\nhi"), /cannot be reached/);
    assert.throws(() => parseFieldBlock("--- a\nhi\n---\ndraw pink: underline a"), /Sketch's pens/);
  });
  it("draws drawings as strokes the app keeps on import", () => {
    const b = parseFieldBlock(SRC);
    const l = layoutBlock(b, (c) => ({ w: c.w ?? 250, h: 80 }), false);
    const strokes = inkStrokes(b, (n) => l.cards.get(n));
    assert.ok(strokes.length >= 2);
    assert.ok(strokes.every((s) => s.pts.length >= 4 && s.w > 0 && /^#/.test(s.c)));
    const { file } = blockToFieldFile(b, { widthOf: (c) => c.w ?? 250 }) as { file: { strokes?: unknown[]; title?: string; backdrop?: { color?: string } } };
    assert.equal(file.strokes?.length, strokes.length);
    assert.equal(file.title, "A love letter to the last bus");
    assert.equal(file.backdrop?.color, "#1f4e8c");
  });
});
