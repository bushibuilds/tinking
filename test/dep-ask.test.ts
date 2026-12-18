import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";

const withStore = async (fn: (s: FieldStore, dir: string) => Promise<void>) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-dep-ask-"));
  try { await fn(new FieldStore(dir), dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};
const card = (s: FieldStore, f: string, id: string) => s.load(f).cards.find((c) => c.id === id)!;

// A dep wire from an /ask holds the Tink after it until the question is answered, on Run and on an edit;
// so does a dep wire from a `?` that an unanswered /ask feeds.
describe("A dep wire waits for an /ask's answer", () => {
  const ask = { id: "q", text: "/ask Go?\n1. yes\n2. no" };
  const after = { id: "after", text: "/compute calc 6 * 7" };

  it("on Run: waits, then runs once answered", () => withStore(async (s, dir) => {
    s.batch("f", { author: "user", cards: [ask, after], wires: [{ fromId: "q", toId: "after", kind: "dep" }] });
    await s.run("f", { cwd: dir });
    assert.equal(card(s, "f", "after").status, "waiting_dep");
    assert.equal(card(s, "f", "after").lastOutput, null);
    await s.answerAsk("f", "q", "yes", dir);
    await s.run("f", { cwd: dir });
    assert.equal(card(s, "f", "after").status, "ran");
    assert.equal(card(s, "f", "after").lastOutput, 42);
  }));

  it("on an edit: waits, then runs once answered", () => withStore(async (s, dir) => {
    s.batch("f", { author: "user", cards: [ask, after], wires: [{ fromId: "q", toId: "after", kind: "dep" }] });
    await s.reactToChange("f", { changedCardIds: ["q", "after"], origin: "edit", cwd: dir });
    assert.equal(card(s, "f", "after").status, "waiting_dep");
    assert.equal(card(s, "f", "after").lastOutput, null);
    await s.answerAsk("f", "q", "yes", dir);
    await s.reactToChange("f", { changedCardIds: ["q"], origin: "edit", cwd: dir });
    assert.equal(card(s, "f", "after").status, "ran");
    assert.equal(card(s, "f", "after").lastOutput, 42);
  }));

  it("a `?` behind an unanswered /ask holds a dep wire too, on Run and on an edit", () => withStore(async (s, dir) => {
    s.batch("f", {
      author: "user",
      cards: [ask, { id: "c", text: '? input == "yes"' }, after],
      wires: [{ fromId: "q", toId: "c", kind: "flow" }, { fromId: "c", toId: "after", kind: "dep" }],
    });
    await s.run("f", { cwd: dir });
    assert.equal(card(s, "f", "after").status, "waiting_dep");
    await s.reactToChange("f", { changedCardIds: ["c"], origin: "edit", cwd: dir });
    assert.equal(card(s, "f", "after").status, "waiting_dep", "editing the ? does not let it through");
    await s.reactToChange("f", { changedCardIds: ["after"], origin: "edit", cwd: dir });
    assert.equal(card(s, "f", "after").status, "waiting_dep", "editing the Tink after does not let it through");
    await s.answerAsk("f", "q", "yes", dir);
    await s.run("f", { cwd: dir });
    assert.equal(card(s, "f", "c").status, "ran");
    assert.equal(card(s, "f", "after").status, "ran");
    assert.equal(card(s, "f", "after").lastOutput, 42);
  }));
});
