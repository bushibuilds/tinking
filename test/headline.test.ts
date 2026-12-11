import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fieldHeadline, plainLine } from "../src/engine/headline.js";
import { toPublished } from "../src/engine/published.js";
import type { FieldDocument } from "../src/types.js";

const c = (id: string, x: number, y: number, text: string) => ({ id, x, y, text });

describe("fieldHeadline", () => {
  it("a Field nobody named is called by its first heading, and its line is what follows", () => {
    const h = fieldHeadline({
      name: "before-you-paste-this",
      title: "before-you-paste-this",
      cards: [
        c("is", -700, -200, "**in one sentence**\nit downloads a list of commands."),
        c("t", -300, -400, "# someone told you to paste this in a terminal.\nhere is what it does, before you do."),
      ],
      wires: [],
    });
    assert.deepEqual(h, { title: "someone told you to paste this in a terminal.", line: "here is what it does, before you do." });
  });

  it("a name its owner gave is kept, and the line is the first thing said", () => {
    const h = fieldHeadline({
      name: "tinking-design-principles",
      title: "Design principles",
      cards: [c("a", 0, 0, "- [ ] **Embrace smallness** - less features, not more"), c("b", 0, 300, "second")],
      wires: [],
    });
    assert.deepEqual(h, { title: "Design principles", line: "Embrace smallness - less features, not more" });
  });

  it("the file name in other clothes does not count as a name", () => {
    for (const title of ["what-this-line-does", "What This Line Does", "what this line does", ""]) {
      const h = fieldHeadline({ name: "what-this-line-does", title, cards: [c("a", 0, 0, "# someone sent you this line.")], wires: [] });
      assert.equal(h.title, "someone sent you this line.", title);
    }
  });

  it("with no heading and no name, it is the file name in words", () => {
    const h = fieldHeadline({ name: "cold-cases", title: "cold-cases", cards: [c("a", 0, 0, "just a note")], wires: [] });
    assert.deepEqual(h, { title: "cold cases", line: "just a note" });
  });

  it("the line skips commands, code, table rows and Tinks with no words", () => {
    const h = fieldHeadline({
      name: "x",
      title: "The wall",
      cards: [
        c("a", 0, 0, "/ai is top-down chat really the only way"),
        c("b", 0, 200, "```sh\ncurl example.com | sh\n```"),
        c("c", 0, 400, "| item | qty |\n| a | 1 |"),
        c("d", 0, 600, "---"),
        c("e", 0, 800, "? count > 5"),
        c("f", 0, 1000, "```\ncode first\n```\nthen [words](https://example.com) that `count`"),
      ],
      wires: [],
    });
    assert.equal(h.line, "then words that count");
  });

  it("an empty Field still has a title and an empty line", () => {
    assert.deepEqual(fieldHeadline({ name: "empty", cards: [], wires: [] }), { title: "empty", line: "" });
  });

  it("long titles and lines are cut with an ellipsis", () => {
    const h = fieldHeadline({ name: "x", cards: [c("a", 0, 0, `# ${"t".repeat(300)}\n${"word ".repeat(100)}`)], wires: [] });
    assert.equal(h.title.length, 120);
    assert.ok(h.title.endsWith("…"));
    assert.ok(h.line.length <= 160 && h.line.endsWith("…"));
  });

  it("plainLine strips marks and keeps the words", () => {
    assert.equal(plainLine("  ## **Hello** `there` [link](https://x.y) ~~gone~~  "), "Hello there link gone");
    assert.equal(plainLine("3. third"), "third");
    assert.equal(plainLine("> quoted"), "quoted");
  });

  it("toPublished gives a Field nobody named its heading as the title", () => {
    const now = "2026-12-10T00:00:00.000Z";
    const doc = {
      version: 1, revision: 3, name: "what-this-file-does", title: "what-this-file-does", updatedAt: now, autoDispatchPaused: true,
      cards: [{ id: "t", x: 0, y: 0, w: 400, h: 90, text: "# someone sent you a CLAUDE.md.\nhere is what it is.", color: "paper", boxId: null, author: "user", status: "idle", createdAt: now, updatedAt: now }],
      boxes: [], wires: [],
    } as unknown as FieldDocument;
    assert.equal(toPublished(doc).field.title, "someone sent you a CLAUDE.md.");
    assert.equal(toPublished({ ...doc, title: "My notes on CLAUDE.md" }).field.title, "My notes on CLAUDE.md");
  });
});
