// reactToChange's `pure` option: after an AI's change to a Field kept in the cloud only the pure steps
// (notes, tables, /compute, ?, the state of an /ask) are worked out; a command, an AI Tink and
// everything after them stay exactly as they were, and a run is bounded in steps and time.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";

const NOTE = "Stopped here.";
const PURE = { maxSteps: 200, maxMs: 50, stopNote: NOTE };

function withStore(fn: (store: FieldStore) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-pure-"));
  return fn(new FieldStore(dir)).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

describe("pure steps", () => {
  it("an AI's /data feeds /compute; the /sh after it and what follows it stay as they were", async () => {
    await withStore(async (store) => {
      store.batch("p", {
        author: "user",
        cards: [
          { id: "d", text: "/data\nk,v\na,1\nb,2" },
          { id: "c", text: "/compute sum v" },
          { id: "s", text: "/sh echo hi" },
          { id: "after", text: "/compute count" },
        ],
        wires: [
          { fromId: "d", toId: "c", kind: "flow" },
          { fromId: "c", toId: "s", kind: "flow" },
          { fromId: "s", toId: "after", kind: "flow" },
        ],
      });
      const before = store.loadReadOnly("p");
      const sBefore = JSON.stringify(before.cards.find((x) => x.id === "s"));
      const afterBefore = JSON.stringify(before.cards.find((x) => x.id === "after"));
      // The AI fills the table: it is its own now (a proposal), and still worked out.
      store.putCard("p", { id: "d", text: "/data\nk,v\na,1\nb,2\nc,40", author: "agent:test", origin: "model" });
      await store.reactToChange("p", { changedCardIds: ["d"], origin: "commit", pure: PURE });
      const doc = store.loadReadOnly("p");
      const c = doc.cards.find((x) => x.id === "c")!;
      assert.equal(c.status, "ran");
      assert.equal(c.lastOutput, 43);
      assert.equal(JSON.stringify(doc.cards.find((x) => x.id === "s")), sBefore, "the /sh is untouched");
      assert.equal(JSON.stringify(doc.cards.find((x) => x.id === "after")), afterBefore, "what follows the /sh is untouched");
    });
  });

  it("an AI Tink is left as it is, ready or not", async () => {
    await withStore(async (store) => {
      store.batch("q", {
        author: "user",
        cards: [{ id: "n", text: "a note" }, { id: "a", text: "/ai summarise" }],
        wires: [{ fromId: "n", toId: "a", kind: "flow" }],
      });
      const was = JSON.stringify(store.loadReadOnly("q").cards.find((x) => x.id === "a"));
      store.putCard("q", { id: "n", text: "another note", author: "agent:test", origin: "model" });
      await store.reactToChange("q", { changedCardIds: ["n"], origin: "commit", pure: PURE });
      assert.equal(JSON.stringify(store.loadReadOnly("q").cards.find((x) => x.id === "a")), was);
    });
  });

  it("past the step cap the run stops and says so on the Tink it reached", async () => {
    await withStore(async (store) => {
      const cards = [{ id: "d0", text: "/data\nv\n1" }];
      const wires = [];
      for (let i = 1; i <= 6; i++) {
        cards.push({ id: `d${i}`, text: "/compute sum v" });
        wires.push({ fromId: `d${i - 1}`, toId: `d${i}`, kind: "flow" as const });
      }
      store.batch("r", { author: "user", cards, wires });
      await store.reactToChange("r", { changedCardIds: ["d0"], origin: "commit", pure: { ...PURE, maxSteps: 3 } });
      const doc = store.loadReadOnly("r");
      const st = (id: string) => doc.cards.find((x) => x.id === id)!;
      assert.equal(st("d2").status, "ran");
      assert.equal(st("d3").meta?.notice, NOTE);
      assert.notEqual(st("d4").status, "ran");
    });
  });

  it("past the time cap the run stops too", async () => {
    await withStore(async (store) => {
      store.batch("t", {
        author: "user",
        cards: [{ id: "x", text: "/data\nv\n1" }, { id: "y", text: "/compute sum v" }],
        wires: [{ fromId: "x", toId: "y", kind: "flow" }],
      });
      let t = 0;
      await store.reactToChange("t", { changedCardIds: ["x"], origin: "commit", pure: { ...PURE, now: () => (t += 40) } });
      const doc = store.loadReadOnly("t");
      assert.equal(doc.cards.find((c) => c.id === "y")!.meta?.notice, NOTE);
    });
  });
});
