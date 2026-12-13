import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";

const withStore = (fn: (s: FieldStore) => void) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "tk-audit-"));
  try { fn(new FieldStore(d)); } finally { fs.rmSync(d, { recursive: true, force: true }); }
};

describe("A locked Tink is the person's to remove", () => {
  it("an agent's batch cannot delete a locked Tink or a wire that touches it; the person can", () => withStore((s) => {
    s.putCard("f", { id: "a", text: "keep me", x: 0, y: 0, locked: true });
    s.putCard("f", { id: "b", text: "free", x: 400, y: 0 });
    const made = s.batch("f", { wires: [{ fromId: "a", toId: "b", kind: "flow" }] });
    const wireId = made.wires[0].id;
    assert.throws(() => s.batch("f", { author: "agent:claude", deleteCardIds: ["a"] }), /locked/);
    assert.throws(() => s.batch("f", { author: "agent:claude", deleteWireIds: [wireId] }), /locked/);
    assert.equal(s.load("f").cards.length, 2);
    assert.equal(s.load("f").wires.length, 1);
    s.batch("f", { author: "agent:claude", deleteCardIds: ["b"] });
    assert.deepEqual(s.load("f").cards.map((c) => c.id), ["a"]);
    s.batch("f", { deleteCardIds: ["a"] });
    assert.equal(s.load("f").cards.length, 0);
  }));
});
