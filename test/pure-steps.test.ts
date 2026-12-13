// reactToChange's `pure` option: after an AI's change to a Field kept in the cloud only the pure steps
// (notes, tables, /compute, ?, the state of an /ask) are worked out; a command, an AI Tink and
// everything after them stay exactly as they were. A run is bounded by counted work, never a clock:
// Tinks, rows, expressions, text read and made; and patterns run only for the person's own Tinks, and only
// on the matcher the host hands over (the cloud's cannot backtrack; here a stand-in that counts).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { runComputePipeline } from "../src/engine/compute.js";
import { setWorkBounds, withWorkGuard, PATTERN_NEEDS_COMPUTER, UNTRUSTED_PATTERN_NOTE, type PatternMatcher } from "../src/engine/work.js";

const NOTE = "Stopped: too much to work out here. Run it on your computer.";
const PURE = { maxSteps: 200, maxWork: 1_000_000, maxText: 60_000, stopNote: NOTE };
const AI = "agent:test";
/** A stand-in for the host's matcher: the platform's answer on plain patterns, counted; the rest refused. */
const calls: string[] = [];
const MATCH: PatternMatcher = (p, t, max) => {
  calls.push(p);
  if (/\\1|\(\?=/.test(p)) return { refused: "unsupported" };
  if (/\([^)]*[+*]\)[+*]/.test(p) || p.length * (t.length + 1) > max) return { refused: "too-much" };
  return { found: new RegExp(p).test(t), steps: p.length * (t.length + 1) };
};
const BOUNDS = { maxWork: 1_000_000, stopNote: NOTE, match: MATCH };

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

  it("past the work budget the run stops where it was and says so; what it did not reach says so too", async () => {
    await withStore(async (store) => {
      const rows = Array.from({ length: 2000 }, (_, i) => `r${i},${i}`).join("\n");
      store.batch("w", {
        author: "user",
        cards: [{ id: "d", text: `/data\nk,v\n${rows}` }, { id: "a", text: "/compute filter v > 3 | sum v" }, { id: "b", text: "/compute filter v > 5 | sum v" }, { id: "z", text: "/compute count" }],
        wires: [{ fromId: "d", toId: "a", kind: "flow" }, { fromId: "a", toId: "b", kind: "flow" }, { fromId: "b", toId: "z", kind: "flow" }],
      });
      await store.reactToChange("w", { changedCardIds: ["d"], origin: "commit", pure: { ...PURE, maxWork: 90_000 } });
      assert.equal(cardOf(store, "w", "d").status, "ran");
      assert.equal(cardOf(store, "w", "a").meta?.notice, NOTE, "the filter over 2,000 rows is past what is left of 90,000 units");
      assert.notEqual(cardOf(store, "w", "z").status, "ran");
      // What the run did not reach says so too: its old output is not left looking current.
      for (const id of ["b", "z"]) {
        assert.equal(cardOf(store, "w", id).meta?.notice, NOTE, id);
        assert.equal(cardOf(store, "w", id).lastOutput, null, id);
      }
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

  it("the person's own pattern runs only on the host's matcher: none handed over, it waits for a computer", async () => {
    await withStore(async (store) => {
      store.batch("y", { author: "user", cards: [{ id: "src", text: "x" }, { id: "q", text: "? true" }], wires: [{ fromId: "src", toId: "q", kind: "flow" }] });
      const put = async (text: string) => {
        store.putCard("y", { id: "q", text, author: "user" });
        const t0 = performance.now();
        await store.reactToChange("y", { changedCardIds: ["q"], origin: "commit", pure: PURE });
        return { c: cardOf(store, "y", "q"), ms: performance.now() - t0 };
      };
      const none = await put(`? matches("hello world", "^h.*d$")`);
      assert.equal(none.c.status, "error");
      assert.equal(none.c.lastError, PATTERN_NEEDS_COMPUTER);
      setWorkBounds(BOUNDS);
      try {
        calls.length = 0;
        const ok = await put(`? matches("hello world", "^h.*d$")`);
        assert.equal(ok.c.status, "ran");
        assert.equal(ok.c.meta?.decision?.result, true);
        assert.deepEqual(calls, ["^h.*d$"], "the host's matcher, not the platform's");
        const unknown = await put(`? matches("aa", "(?=a)a")`);
        assert.equal(unknown.c.lastError, PATTERN_NEEDS_COMPUTER);
        const big = await put(`? matches("${"a".repeat(40)}!", "(a+)+$")`);
        assert.equal(big.c.lastError, NOTE, "too much for one match: said on the Tink");
        assert.ok(big.ms < 50, `${big.ms.toFixed(1)} ms`);
      } finally {
        setWorkBounds(null);
      }
    });
  });

  it("text is checked before it is made: a doubling template chain stops at once, with the note, where it happened", async () => {
    await withStore(async (store) => {
      store.batch("t", { author: "user", cards: [{ id: "d", text: '/data\n[{"t":"aaaaaaaaaa"}]' }, { id: "c", text: "/compute count" }, { id: "z", text: "/compute count" }], wires: [{ fromId: "d", toId: "c", kind: "flow" }, { fromId: "c", toId: "z", kind: "flow" }] });
      const chain = (k: number) => "/compute " + ["pick t", 'template "{{t}}"', ...Array(k).fill('template "{{value}}{{value}}"')].join(" | ");
      store.putCard("t", { id: "c", text: chain(30), author: "user" });
      const m0 = process.memoryUsage().heapUsed;
      const t0 = performance.now();
      await store.reactToChange("t", { changedCardIds: ["d", "c"], origin: "commit", pure: PURE });
      const ms = performance.now() - t0;
      assert.ok(ms < 50, `${ms.toFixed(1)} ms`);
      assert.ok(process.memoryUsage().heapUsed - m0 < 50_000_000, "flat memory");
      assert.equal(cardOf(store, "t", "c").meta?.notice, NOTE);
      // An honest chain under 60,000 characters still runs.
      store.putCard("t", { id: "c", text: chain(10), author: "user" });
      await store.reactToChange("t", { changedCardIds: ["d", "c"], origin: "commit", pure: PURE });
      assert.equal(cardOf(store, "t", "c").status, "ran");
      assert.equal((cardOf(store, "t", "c").lastOutput as string[])[0]!.length, 10 * 2 ** 10);
      // Concatenation and upper/lower are checked the same way.
      store.putCard("t", { id: "c", text: "/compute pick t | " + Array(14).fill("map t = t + t").join(" | "), author: "user" });
      await store.reactToChange("t", { changedCardIds: ["d", "c"], origin: "commit", pure: PURE });
      assert.equal(cardOf(store, "t", "c").meta?.notice, NOTE);
    });
  });

  it("a sort where work is counted gives exactly the local order: numbers, accented text, empty and missing values, ties", () => {
    const keys: unknown[] = [10, "9", "abc", "Émile", "émile", "emile", "", null, undefined, true, false, "10", " 3", "ß", "ss", "z", "Z", 2.5, "2.50", "Ångström", "ångström", "zebra", "Zebra", 0, -1, "-1", "1e3", "NaN", "é", "e", "ä", "a", [1], { x: 1 }, 10, "abc", "", "Émile"];
    const rows = keys.map((k, i) => (k === undefined ? { id: i } : { id: i, k }));
    const scalars = keys.filter((k) => k !== undefined);
    for (const [pipe, input] of [["sort k", rows], ["sort -k", rows], ["sort k desc", rows], ["sort", scalars], ["sort -", scalars], ["sort id | sort k", rows]] as const) {
      const local = JSON.stringify(runComputePipeline(pipe, input));
      const counted = JSON.stringify(withWorkGuard({ left: 1e12, patterns: true }, () => runComputePipeline(pipe, input)));
      assert.equal(counted, local, pipe);
    }
  });

  it("a filter or map reads a row's names where they are: the row's own names first, then row, value, index; any width", () => {
    const rows = [{ value: 5, index: 9, row: 1, text: "own", c: 2 }, { c: 3 }, { c: 4, "two words": 1 }];
    const cases: Array<[string, unknown]> = [
      ["filter value == 5 and index == 9 and row == 1", rows],
      ["filter index == 1", rows],
      ['filter contains("own")', rows],
      ["map z = c * 2 + index | pick z", rows],
      ["map value", rows],
      ["filter value > 3", [3, 4, 5]],
      ["map value * index", [3, 4, 5]],
      ["filter c > 2 | map z = c | filter z == 4", rows],
      ["filter constructor == 1", rows],
      ["filter toString == 1", rows],
    ];
    const wide = Array.from({ length: 40 }, (_, r) => Object.fromEntries(Array.from({ length: 300 }, (_, i) => ["c" + i, (r * i) % 7])));
    cases.push(["filter c1 > 2 | filter c299 < 5 | map s = c1 + c299 | sum s", wide]);
    for (const [pipe, input] of cases) {
      const local = JSON.stringify(runComputePipeline(pipe, input));
      for (let k = 0; k < 2; k++) {
        const counted = JSON.stringify(withWorkGuard({ left: 1e12, patterns: true }, () => runComputePipeline(pipe, input)));
        assert.equal(counted, local, pipe);
      }
    }
    assert.equal(JSON.stringify(runComputePipeline("filter value == 5 and index == 9", rows)), JSON.stringify([rows[0]]));
  });

  it("a /compute holds 100 steps at most where work is counted; 100 cheap steps on long rows cost what they touch", async () => {
    await withStore(async (store) => {
      const rows = Array.from({ length: 58 }, (_, i) => "x".repeat(999) + i).join("\n");
      store.batch("r", { author: "user", cards: [{ id: "d", text: "/data\nt\n" + rows }, { id: "c", text: "/compute count" }], wires: [{ fromId: "d", toId: "c", kind: "flow" }] });
      for (const step of ["dedupe", "sort t", "pick t", "limit 999", "filter t > 0"]) {
        store.putCard("r", { id: "c", text: "/compute " + Array(3000).fill(step).join(" | ") + " | count", author: "user" });
        await store.reactToChange("r", { changedCardIds: ["d", "c"], origin: "commit", pure: PURE });
        assert.equal(cardOf(store, "r", "c").lastError, "A /compute can hold 100 steps at most.", step);
        store.putCard("r", { id: "c", text: "/compute " + Array(99).fill(step).join(" | ") + " | count", author: "user" });
        const t0 = performance.now();
        await store.reactToChange("r", { changedCardIds: ["d", "c"], origin: "commit", pure: PURE });
        const ms = performance.now() - t0;
        assert.ok(ms < 100, `${step}: ${ms.toFixed(1)} ms`);
      }
      // Locally nothing changes: 3,000 steps run.
      await withStore(async (local) => {
        local.batch("l", { author: "user", cards: [{ id: "d", text: "/data\nt\na\nb" }, { id: "c", text: "/compute " + Array(3000).fill("limit 9").join(" | ") + " | count" }], wires: [{ fromId: "d", toId: "c", kind: "flow" }] });
        await local.reactToChange("l", { changedCardIds: ["d"], origin: "commit" });
        assert.ok(!cardOf(local, "l", "c").lastError);
        assert.equal(cardOf(local, "l", "c").status, "ran");
      });
    });
  });

  it("a value holding another many times is counted at its full size, never walked more than once", async () => {
    await withStore(async (store) => {
      // Each map puts the row inside the next one: its JSON doubles every step.
      const doubling = Array.from({ length: 60 }, (_, i) => `map a${i} = row`).join(" | ");
      store.batch("n", { author: "user", cards: [{ id: "d", text: "/data\nk\nx" }, { id: "c", text: "/compute count" }, { id: "after", text: "/compute count" }], wires: [{ fromId: "d", toId: "c", kind: "flow" }, { fromId: "c", toId: "after", kind: "flow" }] });
      for (const tail of ["", " | dedupe", ' | template "{{value}}"']) {
        store.putCard("n", { id: "c", text: "/compute " + doubling + tail, author: AI, origin: "model" });
        const t0 = performance.now();
        await store.reactToChange("n", { changedCardIds: ["d", "c"], origin: "commit", pure: PURE });
        const ms = performance.now() - t0;
        const nc = cardOf(store, "n", "c");
        assert.equal(nc.meta?.notice, NOTE, `${tail || "the output itself"}: ${nc.status} ${nc.lastError} ${JSON.stringify(nc.lastOutput)?.slice(0, 80)}`);
        assert.ok(ms < 50, `${tail}: ${ms.toFixed(1)} ms`);
      }
    });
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
      setWorkBounds(BOUNDS);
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
        assert.equal(cardOf(store, "sb", "q").lastError, NOTE, "too much for the matcher: said, never run");
        assert.equal(cardOf(store, "sb", "ok").status, "ran", "an ordinary pattern still works");
        assert.equal(cardOf(store, "sb", "ok").lastOutput, true);
        // The run path (Run) is bounded the same way.
        const t1 = performance.now();
        await store.run("sb", { targetId: "q" });
        assert.ok(performance.now() - t1 < 50);
        assert.equal(cardOf(store, "sb", "q").lastError, NOTE);
        // Past the budget, the run says so on the Tink.
        setWorkBounds({ ...BOUNDS, maxWork: 5 });
        store.batch("sb2", { author: "user", cards: [{ id: "d", text: "/data\nk\n" + Array.from({ length: 50 }, (_, i) => String(i)).join("\n") }, { id: "c", text: "/compute filter k > 3 | count" }], wires: [{ fromId: "d", toId: "c", kind: "flow" }] });
        await store.reactToChange("sb2", { changedCardIds: ["d"], origin: "edit" });
        assert.ok(["d", "c"].some((id) => cardOf(store, "sb2", id).meta?.notice === NOTE), "said on the Tink it reached");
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
