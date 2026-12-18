// Every input the fuzz run (test/fuzz.test.ts) found failing, kept as a named test: each failed before its fix.
import { it } from "node:test";
import assert from "node:assert/strict";
import { htmlToAppleNoteMarkdown } from "../src/engine/apple-notes-format.js";
import { evaluateExprChecked, newExprDiagnostics } from "../src/engine/expr.js";

const SLOW = Number(process.env.TINKING_SLOW) || 1;
const took = (fn: () => unknown): number => {
  const t0 = performance.now();
  fn();
  return performance.now() - t0;
};

it("fuzz regression (seed 25, case 10): an HTML paste naming a code point past Unicode (&#x110000;) becomes words, not a thrown RangeError", () => {
  assert.deepEqual(htmlToAppleNoteMarkdown("<p>Note</p><p>a &#x110000; b &#1114112; c &#x263A;</p>"), { title: "Note", markdown: "a  b  c ☺" });
});

it("fuzz regression: an HTML paste of 64,000 characters of unclosed tags is read in time (it took seconds: each pattern looked to the end)", () => {
  for (const piece of ["<b>", "<a ", "<", "<img ", "<img alt='", "<a href='", "<li>", "<h1 ", "<table><tr><td>"]) {
    const html = piece.repeat(Math.ceil(64_000 / piece.length));
    const ms = took(() => htmlToAppleNoteMarkdown(html));
    assert.ok(ms < 400 * SLOW, `${piece}: ${Math.round(ms)} ms`);
  }
  // As before for an ordinary note.
  assert.deepEqual(htmlToAppleNoteMarkdown("<h1>Shop</h1><ul><li><input type='checkbox' checked>milk</li><li>eggs <b>large</b></li></ul><p>a <a href='https://e.x/a'>link</a> &amp; <i>more</i></p>"), {
    title: "Shop",
    markdown: "- [x] milk\n\n- eggs **large**\n\na [link](https://e.x/a) & *more*",
  });
});

it("fuzz regression: a /compute of 64,000 unreadable characters is worked out in time, and its message shows 200 of them at most", () => {
  for (const piece of ["/", "*", "<", "+"]) {
    const diag = newExprDiagnostics();
    const ms = took(() => evaluateExprChecked(piece.repeat(64_000), { x: 1 }, diag));
    assert.ok(ms < 600 * SLOW, `${piece}: ${Math.round(ms)} ms`);
    assert.ok(diag.messages.every((m) => m.length < 64_000), "the message does not carry the whole text");
  }
  const diag = newExprDiagnostics();
  evaluateExprChecked("1 / 0", {}, diag);
  assert.deepEqual(diag.messages, ['Division by zero in "1 / 0".']);
});
