import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { handleAppSync } from "../src/mcp/sync.js";
import { isDarkBackdrop, parseFieldBackdrop } from "../src/types.js";

describe("A Field has a backdrop of its own", () => {
  it("reads a name or a colour, and nothing else", () => {
    assert.deepEqual(parseFieldBackdrop("bone"), { color: "#ebe6da" });
    assert.deepEqual(parseFieldBackdrop("Black"), { color: "#0c0c0b" });
    assert.deepEqual(parseFieldBackdrop("#ABC"), { color: "#aabbcc" });
    assert.deepEqual(parseFieldBackdrop({ color: "#102030" }), { color: "#102030" });
    assert.equal(parseFieldBackdrop("url(javascript:1)"), null);
    assert.equal(parseFieldBackdrop("red"), null);
    assert.equal(isDarkBackdrop("#0c0c0b"), true);
    assert.equal(isDarkBackdrop("#ebe6da"), false);
  });

  it("is saved with the Field, sent to the page, and taken back", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-backdrop-"));
    try {
      const store = new FieldStore(dir);
      store.putCard("wall", { id: "a", text: "hello", x: 0, y: 0 });
      const set = await handleAppSync(store, { action: "set_backdrop", field: "wall", backdrop: "blueprint" });
      assert.deepEqual(store.load("wall").backdrop, { color: "#1f4e8c" });
      const told = set as { backdrop?: unknown; doc?: { backdrop?: unknown } };
      assert.deepEqual(told.backdrop ?? told.doc?.backdrop, { color: "#1f4e8c" }, "the page is told");
      await assert.rejects(() => handleAppSync(store, { action: "set_backdrop", field: "wall", backdrop: "plaid" }));
      assert.deepEqual(store.load("wall").backdrop, { color: "#1f4e8c" }, "a backdrop that names nothing changes nothing");
      await handleAppSync(store, { action: "set_backdrop", field: "wall", backdrop: null });
      assert.equal(store.load("wall").backdrop, undefined);
      assert.equal(store.load("wall").cards.length, 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
