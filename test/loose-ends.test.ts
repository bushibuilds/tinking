import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { runComputePipelineChecked } from "../src/engine/compute.js";

describe("loose ends", () => {
  it("sum, avg, min, max on a table need a column; a plain list does not", () => {
    const rows = [{ qty: 1 }, { qty: 2 }];
    for (const op of ["sum", "avg", "min", "max"]) {
      const r = runComputePipelineChecked(op, rows);
      assert.match(r.diagnostics[0] ?? "", new RegExp(`^${op} needs a column`));
    }
    const list = runComputePipelineChecked("sum", [1, 2, 3]);
    assert.deepEqual(list.diagnostics, []);
    assert.equal(list.output, 6);
  });

  it("an agent's field_run holds /sh on a paused Field; the person's Run does not", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-loose-"));
    try {
      const store = new FieldStore(dir);
      store.batch("main", { author: "user", cards: [{ id: "s1", text: "/sh echo hi" }] });
      const doc = store.load("main");
      doc.autoDispatchPaused = true;
      store.save(doc);
      const held = await store.run("main", { cwd: dir, holdWhenPaused: true });
      assert.ok(held.events.some((e) => e.cardId === "s1" && /paused/.test(e.summary)));
      assert.notEqual(store.load("main").cards[0]!.status, "ran");
      const own = await store.run("main", { cwd: dir });
      assert.ok(own.events.every((e) => !/paused/.test(e.summary)));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
