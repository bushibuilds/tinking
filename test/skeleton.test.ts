// A command picked from the slash menu starts the editor with its skeleton: the caret mark `|` is never left in
// the words, and a row typed at the caret reads as the table's first row.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { COMMANDS, startOf } from "../src/engine/commands.js";
import { FieldStore } from "../src/engine/index.js";

describe("a command's starting words", () => {
  it("keeps no caret mark, wherever it stands", () => {
    for (const c of COMMANDS) {
      const { text, caret } = startOf(c.skeleton);
      assert.ok(caret >= 0 && caret <= text.length, c.name);
      const stray = text.split("\n").filter((l) => l.includes("|") && !/^\|.*\|$/.test(l.trim()));
      assert.deepEqual(stray, [], `/${c.name}: ${JSON.stringify(text)}`);
    }
    assert.deepEqual(startOf("/table\nitem,qty\n|"), { text: "/table\nitem,qty\n", caret: 16 });
    assert.deepEqual(startOf("/code ts\n|"), { text: "/code ts\n", caret: 9 });
    assert.deepEqual(startOf("/compute |"), { text: "/compute ", caret: 9 });
  });

  it("/table: a row typed at the caret is its first row", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-skel-"));
    try {
      const s = new FieldStore(dir);
      const { text, caret } = startOf(COMMANDS.find((c) => c.name === "table")!.skeleton);
      s.putCard("f", { id: "t", text: text.slice(0, caret) + "apple,3" + text.slice(caret), author: "user" });
      await s.run("f", { cwd: dir });
      assert.deepEqual(s.load("f").cards[0]!.lastOutput, [{ item: "apple", qty: 3 }]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
