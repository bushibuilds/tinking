// reactToChange's `pure` option: after an AI's change to a Field kept in the cloud only the pure steps
// (notes, tables, /compute, ?, the state of an /ask) are worked out; a command, an AI Tink and
// everything after them stay exactly as they were. A run is bounded by counted work, never a clock:
// Tinks, rows, expressions, table text; and patterns run only for the person's own Tinks, bounded.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { setWorkBounds, unsafePattern, UNTRUSTED_PATTERN_NOTE } from "../src/engine/work.js";

const NOTE = "Stopped: too much to work out here. Run it on your computer.";
const PURE = { maxSteps: 200, maxWork: 200_000, maxText: 60_000, stopNote: NOTE };
const AI = "agent:test";

function withStore(fn: (store: FieldStore) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-pure-"));
  return fn(new FieldStore(dir)).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}
const cardOf = (store: FieldStore, f: string, id: string) => store.loadReadOnly(f).cards.find((c) => c.id === id)!;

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
      store.putCard("p", { id: "d", text: "/data\nk,v\na,1\nb,2\nc,40", author: AI, origin: "model" });
      await store.reactToChange("p", { changedCardIds: ["d"], origin: "commit", pure: PURE });
      const c = cardOf(store, "p", "c");
      assert.equal(c.status, "ran");
      assert.equal(c.lastOutput, 43);
      assert.equal(JSON.stringify(cardOf(store, "p", "s")), sBefore, "the /sh is untouched");
      assert.equal(JSON.stringify(cardOf(store, "p", "after")), afterBefore, "what follows the /sh is untouched");
    });
  });

  it("an AI Tink is left as it is, ready or not", async () => {
    await withStore(async (store) => {
      store.batch("q", { author: "user", cards: [{ id: "n", text: "a note" }, { id: "a", text: "/ai summarise" }], wires: [{ fromId: "n", toId: "a", kind: "flow" }] });
      const was = JSON.stringify(cardOf(store, "q", "a"));
      store.putCard("q", { id: "n", text: "another note", author: AI, origin: "model" });
      await store.reactToChange("q", { changedCardIds: ["n"], origin: "commit", pure: PURE });
      assert.equal(JSON.stringify(cardOf(store, "q", "a")), was);
    });
  });

  it("past the step cap the run stops and says so on the Tink it reached", async () => {
    await withStore(async (store) => {
      const cards = [{ id: "d0", text: "/data\nk,v\na,1" }];
      const wires = [];
      for (let i = 1; i <= 6; i++) {
        cards.push({ id: `d${i}`, text: "/compute limit 5" });
        wires.push({ fromId: `d${i - 1}`, toId: `d${i}`, kind: "flow" as const });
      }
      store.batch("r", { author: "user", cards, wires });
      await store.reactToChange("r", { changedCardIds: ["d0"], origin: "commit", pure: { ...PURE, maxSteps: 3 } });
      assert.equal(cardOf(store, "r", "d2").status, "ran");
      assert.equal(cardOf(store, "r", "d3").meta?.notice, NOTE);
      assert.notEqual(cardOf(store, "r", "d4").status, "ran");
    });
  });

  it("past the work budget the run stops where it was and says so; nothing after it changes", async () => {
    await withStore(async (store) => {
      const rows = Array.from({ length: 2000 }, (_, i) => `r${i},${i}`).join("\n");
      store.batch("w", {
        author: "user",
        cards: [{ id: "d", text: `/data\nk,v\n${rows}` }, { id: "a", text: "/compute filter v > 3 | sum v" }, { id: "b", text: "/compute filter v > 5 | sum v" }, { id: "z", text: "/compute count" }],
        wires: [{ fromId: "d", toId: "a", kind: "flow" }, { fromId: "a", toId: "b", kind: "flow" }, { fromId: "b", toId: "z", kind: "flow" }],
      });
      await store.reactToChange("w", { changedCardIds: ["d"], origin: "commit", pure: { ...PURE, maxWork: 5000 } });
      assert.equal(cardOf(store, "w", "d").status, "ran");
      assert.equal(cardOf(store, "w", "a").meta?.notice, NOTE, "the filter over 2,000 rows is past 5,000 units");
      assert.notEqual(cardOf(store, "w", "z").status, "ran");
    });
  });

  it("an AI's `?` or `/compute` with a pattern is not worked out, at any length, and fast; nothing after it", async () => {
    await withStore(async (store) => {
      store.batch("x", {
        author: "user",
        cards: [{ id: "src", text: "x" }, { id: "q", text: "? true" }, { id: "after", text: "/compute count" }, { id: "c", text: "/compute count" }],
        wires: [{ fromId: "src", toId: "q", kind: "flow" }, { fromId: "q", toId: "after", kind: "flow" }, { fromId: "src", toId: "c", kind: "flow" }],
      });
      const afterWas = JSON.stringify(cardOf(store, "x", "after"));
      for (const n of [30, 40, 200]) {
        const a = "a".repeat(n) + "!";
        store.putCard("x", { id: "q", text: `? matches("${a}", "(a+)+$")`, author: AI, origin: "model" });
        store.putCard("x", { id: "c", text: `/compute calc matches("${a}", "(a+)+$")`, author: AI, origin: "model" });
        const t0 = performance.now();
        await store.reactToChange("x", { changedCardIds: ["q", "c"], origin: "commit", pure: PURE });
        const ms = performance.now() - t0;
        assert.ok(ms < 50, `n=${n}: ${ms.toFixed(1)} ms`);
        assert.equal(cardOf(store, "x", "q").meta?.notice, UNTRUSTED_PATTERN_NOTE);
        assert.equal(cardOf(store, "x", "c").meta?.notice, UNTRUSTED_PATTERN_NOTE);
        assert.equal(cardOf(store, "x", "q").lastOutput, null);
      }
      assert.equal(JSON.stringify(cardOf(store, "x", "after")), afterWas, "the path stops there");
    });
  });

  it("the person's own pattern runs, bounded: a nested repeat, a long pattern, a long text are refused on the Tink", async () => {
    await withStore(async (store) => {
      store.batch("y", { author: "user", cards: [{ id: "src", text: "x" }, { id: "q", text: "? true" }], wires: [{ fromId: "src", toId: "q", kind: "flow" }] });
      const put = async (text: string) => {
        store.putCard("y", { id: "q", text, author: "user" });
        const t0 = performance.now();
        await store.reactToChange("y", { changedCardIds: ["q"], origin: "commit", pure: PURE });
        return { c: cardOf(store, "y", "q"), ms: performance.now() - t0 };
      };
      const ok = await put(`? matches("hello world", "^h.*d$")`);
      assert.equal(ok.c.status, "ran");
      assert.equal(ok.c.meta?.decision !== undefined || ok.c.lastOutput !== undefined, true);
      const nested = await put(`? matches("${"a".repeat(40)}!", "(a+)+$")`);
      assert.equal(nested.c.status, "error");
      assert.match(nested.c.lastError ?? "", /repeats a part that itself repeats/);
      assert.ok(nested.ms < 50, `${nested.ms.toFixed(1)} ms`);
      const long = await put(`? matches("abc", "${"a".repeat(201)}")`);
      assert.match(long.c.lastError ?? "", /200 characters/);
      const bigText = await put(`? matches("${"b".repeat(10_001)}", "^b")`);
      assert.match(bigText.c.lastError ?? "", /10,000 characters/);
    });
  });

  it("the checker refuses the slow shapes and lets plain ones through", () => {
    for (const p of ["(a+)+$", "(a*)*", "(a|aa)+", "(?:a{2,})*", "((ab)*c)+", "(a?)+", "(x+x+)+y", "(\\w+\\s?)*$", "(a)\\1", ".*.*.*.*x", "(?<n>a+)+"]) {
      assert.notEqual(unsafePattern(p), null, p);
    }
    for (const p of ["^h.*d$", "\\d+-\\d+", "[a-z]+@[a-z]+\\.com", "(ab)?c", "(abc)+", "colou?r", "^(foo|bar)$", "[(+*]+", "a{2,5}"]) {
      assert.equal(unsafePattern(p), null, p);
    }
  });

  it("the default path (no pure option) is unchanged: an AI's `?` is a proposal and is not worked out; a person's pattern runs as before", async () => {
    await withStore(async (store) => {
      store.batch("z", { author: "user", cards: [{ id: "src", text: "x" }, { id: "q", text: `? matches("aaaa", "(a+)+$")` }], wires: [{ fromId: "src", toId: "q", kind: "flow" }] });
      await store.reactToChange("z", { changedCardIds: ["q"], origin: "commit" });
      const q = cardOf(store, "z", "q");
      assert.equal(q.status, "ran", "the person's own nested pattern runs on their computer as it always did");
      assert.equal(q.meta?.notice, undefined);
      store.putCard("z", { id: "q", text: `? matches("aaaaa", "(a+)+$")`, author: AI, origin: "model" });
      await store.reactToChange("z", { changedCardIds: ["q"], origin: "commit" });
      assert.equal(cardOf(store, "z", "q").status, "blocked_trust", "an agent's ? waits for Adopt, as before");
      // An agent's context wire still counts as live on the default path.
      store.batch("z", { author: "user", cards: [{ id: "n", text: "note" }, { id: "k", text: "/compute count" }] });
      store.putWire("z", { id: "cw", fromId: "n", toId: "k", kind: "context", author: AI, origin: "model" });
      assert.equal(cardOf(store, "z", "k").meta?.notice, undefined);
      await store.reactToChange("z", { changedCardIds: ["n"], origin: "commit" });
      assert.ok(cardOf(store, "z", "k").meta?.notice, "reached along the agent's context wire (and says it has no input)");
    });
  });

  it("standing bounds (a host that keeps Fields for people) bound the person's own runs; cleared, nothing changes", async () => {
    await withStore(async (store) => {
      setWorkBounds({ maxWork: 200_000, stopNote: PURE.stopNote });
      try {
        const slow = `? matches("${"a".repeat(40)}!", "(a+)+$")`;
        store.batch("sb", {
          author: "user",
          cards: [{ id: "src", text: "x" }, { id: "q", text: slow }, { id: "ok", text: `? matches("tink-42", "^tink-[0-9]+$")` }],
          wires: [{ fromId: "src", toId: "q", kind: "flow" }, { fromId: "src", toId: "ok", kind: "flow" }],
        });
        const t0 = performance.now();
        await store.reactToChange("sb", { changedCardIds: ["q", "ok"], origin: "edit" });
        assert.ok(performance.now() - t0 < 50, "answers at once");
        assert.equal(cardOf(store, "sb", "q").status, "error");
        assert.match(cardOf(store, "sb", "q").lastError ?? "", /repeats a part that itself repeats/);
        assert.equal(cardOf(store, "sb", "ok").status, "ran", "an ordinary pattern still works");
        assert.equal(cardOf(store, "sb", "ok").lastOutput, true);
        // The run path (Run) is bounded the same way.
        const t1 = performance.now();
        await store.run("sb", { targetId: "q" });
        assert.ok(performance.now() - t1 < 50);
        assert.match(cardOf(store, "sb", "q").lastError ?? "", /repeats a part that itself repeats/);
        // Past the budget, the run says so on the Tink.
        setWorkBounds({ maxWork: 5, stopNote: PURE.stopNote });
        store.batch("sb2", { author: "user", cards: [{ id: "d", text: "/data\nk\n" + Array.from({ length: 50 }, (_, i) => String(i)).join("\n") }, { id: "c", text: "/compute filter k > 3 | count" }], wires: [{ fromId: "d", toId: "c", kind: "flow" }] });
        await store.reactToChange("sb2", { changedCardIds: ["d"], origin: "edit" });
        assert.equal(cardOf(store, "sb2", "c").meta?.notice ?? cardOf(store, "sb2", "c").lastError, PURE.stopNote);
      } finally {
        setWorkBounds(null);
      }
      // Cleared (every person's own computer): a person's nested pattern runs as it always did.
      store.batch("sb3", { author: "user", cards: [{ id: "src", text: "x" }, { id: "q", text: `? matches("aaaa", "(a+)+$")` }], wires: [{ fromId: "src", toId: "q", kind: "flow" }] });
      await store.reactToChange("sb3", { changedCardIds: ["q"], origin: "edit" });
      assert.equal(cardOf(store, "sb3", "q").status, "ran");
    });
  });

  it("a pure run does not spread along an agent's context wire", async () => {
    await withStore(async (store) => {
      store.batch("cx", { author: "user", cards: [{ id: "n", text: "note" }, { id: "k", text: "/compute count" }] });
      store.putWire("cx", { id: "cw", fromId: "n", toId: "k", kind: "context", author: AI, origin: "model" });
      const was = JSON.stringify(cardOf(store, "cx", "k"));
      store.putCard("cx", { id: "n", text: "note, changed", author: AI, origin: "model" });
      await store.reactToChange("cx", { changedCardIds: ["n"], origin: "commit", pure: PURE });
      assert.equal(JSON.stringify(cardOf(store, "cx", "k")), was);
    });
  });

  it("outputs worked out from an AI's words carry the mark three Tinks down", async () => {
    await withStore(async (store) => {
      store.batch("m", {
        author: "user",
        cards: [{ id: "d", text: "/data\nk,v\na,1" }, { id: "c1", text: "/compute limit 9" }, { id: "c2", text: "/compute limit 9" }, { id: "c3", text: "/compute sum v" }],
        wires: [{ fromId: "d", toId: "c1", kind: "flow" }, { fromId: "c1", toId: "c2", kind: "flow" }, { fromId: "c2", toId: "c3", kind: "flow" }],
      });
      await store.reactToChange("m", { changedCardIds: ["d"], origin: "commit" });
      assert.equal(cardOf(store, "m", "c3").meta?.outputOrigin, undefined, "the person's own chain has no mark");
      store.putCard("m", { id: "d", text: "/data\nk,v\na,1\nb,5", author: AI, origin: "model" });
      await store.reactToChange("m", { changedCardIds: ["d"], origin: "commit", pure: PURE });
      for (const id of ["d", "c1", "c2", "c3"]) assert.equal(cardOf(store, "m", id).meta?.outputOrigin, "model", id);
      assert.equal(cardOf(store, "m", "c3").lastOutput, 6);
    });
  });

  it("a /data longer than maxText is left for a computer; the honest worst case fits the budget", async () => {
    await withStore(async (store) => {
      // 59,000 characters of table into three pipelines, in a Field of 2,000 Tinks.
      const lines: string[] = [];
      let n = 0;
      while (lines.join("\n").length < 58_900) lines.push(`row${n},${n++ % 97},${"x".repeat(8)}`);
      const data = `/data\nk,v,t\n${lines.join("\n")}`.slice(0, 59_000);
      const cards = [{ id: "d", text: data }, { id: "p1", text: "/compute filter v > 50 | sort -v | limit 10" }, { id: "p2", text: "/compute group v count | sort -count | limit 5" }, { id: "p3", text: "/compute map w = v * 2 | sum w" }];
      for (let i = 0; i < 1996; i++) cards.push({ id: `n${i}`, text: `note ${i}`, x: (i % 50) * 300, y: 2000 + Math.floor(i / 50) * 200 } as never);
      store.batch("big", { author: "user", cards, wires: [{ fromId: "d", toId: "p1", kind: "flow" }, { fromId: "d", toId: "p2", kind: "flow" }, { fromId: "d", toId: "p3", kind: "flow" }] });
      store.putCard("big", { id: "d", text: data.replace("row0,", "row0x,"), author: AI, origin: "model" });
      const t0 = performance.now();
      await store.reactToChange("big", { changedCardIds: ["d"], origin: "commit", pure: PURE });
      const ms = performance.now() - t0;
      for (const id of ["p1", "p2", "p3"]) {
        const c = cardOf(store, "big", id);
        assert.equal(c.status, "ran", `${id}: ${c.meta?.notice ?? c.lastError ?? ""}`);
      }
      console.log(`honest worst case: ${n} rows, ${data.length} characters, three pipelines, 2,000 Tinks: ${ms.toFixed(0)} ms`);
      store.putCard("big", { id: "d", text: `${data}\n${"y".repeat(1100)}`, author: AI, origin: "model" });
      await store.reactToChange("big", { changedCardIds: ["d"], origin: "commit", pure: { ...PURE, maxText: 60_000 } });
      assert.match(String(cardOf(store, "big", "d").meta?.notice ?? ""), /longer than 60,000 characters/);
    });
  });
});
