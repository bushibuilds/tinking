// parseCard is read by strangers: a published Field is parsed in every reader's page and in the
// Worker. Every step must be linear in the text, so no Tink of 60,000 characters can stall it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { parsePublished, toPublished } from "../src/engine/published.js";
import { fieldHeadline } from "../src/engine/headline.js";
import { parseCard } from "../src/engine/parser.js";
import type { Card, FieldDocument } from "../src/types.js";

const T = "2026-12-01T10:00:00.000Z";
const N = 60_000;

const RUNS = [" ", "\t", "[", "]", "(", ")", ".", ",", ":", "=", "a", "/", "-", "*", "#", "`", "|", "$", ">", "!", '"', "'", "0", "_", "∴", "\n",
  // and a few units that walk the option and todo patterns harder
  "a=", 'a="', "a='", " a", "a,", "[ ]", "- [ ] ", " \r", "\r", "\u2028", "http://", "[[a]]", "∴a:"];
const OPENERS = ["", "/ai ", "/ai [", "/claude [", "/chat ", "/sh ", "/data ", "/data file:", "/compute ", "? ", "/ask ", "- [ ] ", "[[", "∴ ", "∴ a::", "http://a", "https://a.b/", "$", "$$", "```", "| a |"];

/** What ends the run: nothing, or the character a pattern would fail on only at the very end. */
const CLOSERS = ["", "x[", "] go", "a", "\"", "=a"];

/** A run of `ch` filling the text to N characters, as one run or cut into 600 lines of 100. */
function shape(opener: string, ch: string, lines: boolean, closer: string): string {
  const n = N - opener.length - closer.length;
  if (!lines) return opener + ch.repeat(Math.ceil(n / ch.length)).slice(0, n) + closer;
  const line = ch.repeat(99).slice(0, 99);
  return opener + Array.from({ length: 600 }, () => line).join("\n").slice(0, n) + closer;
}

function card(id: string, text: string, x: number): Card {
  return {
    id, x, y: 0, w: 248, h: 98, text, color: "paper", boxId: null, locked: false,
    author: "user", adoptedHash: null, status: "idle", lastOutput: null,
    lastError: null, lastRunAt: null, createdAt: T, updatedAt: T,
  } as Card;
}

describe("parseCard is linear in its text", () => {
  const slowest: Array<{ label: string; ms: number }> = [];

  for (const opener of OPENERS) {
    it(`after ${JSON.stringify(opener)}: every run of 60,000 parses in under 100 ms`, () => {
      for (const ch of RUNS) {
        for (const lines of [false, true]) for (const closer of CLOSERS) {
          const text = shape(opener, ch, lines, closer);
          const t0 = performance.now();
          parseCard(text);
          const ms = performance.now() - t0;
          const label = `${JSON.stringify(opener)} + ${JSON.stringify(ch)}${lines ? " in lines" : ""} + ${JSON.stringify(closer)}`;
          slowest.push({ label, ms });
          if (process.env.PARSER_PROBE) continue;
          assert.ok(ms < 100, `${label}: ${ms.toFixed(0)} ms`);
        }
      }
    });
  }

  it("reports the slowest case", () => {
    slowest.sort((a, b) => b.ms - a.ms);
    for (const top of slowest.slice(0, process.env.PARSER_PROBE ? 60 : 1)) {
      console.log(`# slowest parseCard of ${slowest.length} cases: ${top.label} ${top.ms.toFixed(1)} ms`);
    }
  });

  it("an unchanged long text is not parsed again", () => {
    const text = "/ai [" + "a".repeat(N) + "] go";
    const first = parseCard(text);
    assert.equal(parseCard(text), first);
    assert.equal(parseCard(text.slice(0)), first);
  });

  it("a 2 MB Field of 33 hostile Tinks loads, publishes, parses and is named in under 1,500 ms each", () => {
    // The shapes the old patterns stalled on, each made unique so no cache answers for another.
    // Under the 2 MB cap as it goes up (33 x 59,800 characters and the rest of each Tink).
    const M = N - 200;
    const worst = [
      (i: number) => "x\n" + " ".repeat(M) + "x[" + i,
      (i: number) => "https://a.b/" + ",".repeat(M) + "x[" + i,
      (i: number) => "http://" + ".".repeat(M) + "a" + i,
      (i: number) => "see http://x" + "!".repeat(M) + "a" + i,
      (i: number) => "/ai [" + "a".repeat(M) + "] go" + i,
      (i: number) => "/chat [" + "a".repeat(M) + "] go" + i,
      (i: number) => "/claude [" + "a_".repeat(M / 2) + "] go" + i,
    ];
    const cards = Array.from({ length: 33 }, (_, i) => card(`c${i}`, worst[i % worst.length]!(i), i * 300));
    const d: FieldDocument = { version: 1, revision: 1, name: "big", title: "", updatedAt: T, camera: { x: 0, y: 0, zoom: 1 }, cards, boxes: [], wires: [] };
    const store = new FieldStore(fs.mkdtempSync(path.join(os.tmpdir(), "tk-linear-")));
    store.save(d, false);

    const time = (label: string, fn: () => unknown) => {
      const t0 = performance.now();
      const r = fn();
      const ms = performance.now() - t0;
      console.log(`# ${label} ${ms.toFixed(0)} ms`);
      assert.ok(ms < 1500, `${label} ${ms.toFixed(0)} ms`);
      return r;
    };
    time("load + enrich", () => store.enrich(store.loadReadOnly("big")));
    const { field } = time("toPublished", () => toPublished(store.loadReadOnly("big"))) as ReturnType<typeof toPublished>;
    const p = time("parsePublished", () => parsePublished(JSON.parse(JSON.stringify(field)))) as ReturnType<typeof parsePublished>;
    time("fieldHeadline", () => fieldHeadline({ name: "big", title: "", cards: p.cards, wires: p.wires }));
    assert.equal(p.cards.length, 33);
    assert.ok(JSON.stringify(field).length > 1_950_000);
  });
});

describe("the rewritten patterns read ordinary text as before", () => {
  it("todo lines", () => {
    const cases: Array<[string, boolean, string] | [string, null]> = [
      ["- [ ] buy milk", false, "buy milk"],
      ["* [x] done", true, "done"],
      ["[X] shout", true, "shout"],
      ["[ ] bare", false, "bare"],
      ["   - [ ]   indented  ", false, "indented"],
      ["\t*\t[x]\ttabs", true, "tabs"],
      ["-[ ]tight", false, "tight"],
      ["- [ ]", null],
      ["- [ ]   ", false, ""],
      ["- [y] no", null],
      ["-- [ ] no", null],
      ["text [ ] no", null],
      ["- [ ] a b", false, "a b"],
    ];
    for (const c of cases) {
      const text = `head\n${c[0]}`;
      const todos = parseCard(text).todos;
      const old = c[0].match(/^\s*[-*]?\s*\[([ xX])\]\s*(.+)$/);
      if (c[1] === null) {
        assert.deepEqual(todos, [], c[0]);
        assert.equal(old, null, c[0]);
      } else {
        assert.deepEqual(todos, [{ checked: c[1], text: c[2], lineIndex: 1 }], c[0]);
        assert.equal(old![2]!.trim(), c[2], c[0]);
      }
    }
  });

  it("todo lines match the old pattern on random short lines", () => {
    let seed = 11;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
    const alphabet = [" ", "\t", "-", "*", "[", "]", "x", "X", "a", " ", "\r"];
    for (let n = 0; n < 4000; n++) {
      const s = Array.from({ length: 1 + rnd(10) }, () => alphabet[rnd(alphabet.length)]).join("");
      const want = s
        .split(/\r?\n/)
        .flatMap((line, i) => {
          if (!line.includes("[")) return [];
          const m = line.match(/^\s*[-*]?\s*\[([ xX])\]\s*(.+)$/);
          return m ? [{ checked: m[1]!.toLowerCase() === "x", text: m[2]!.trim(), lineIndex: i }] : [];
        });
      assert.deepEqual(parseCard(s).todos, want, JSON.stringify(s));
    }
  });

  it("web addresses lose their trailing punctuation", () => {
    const cases: Array<[string, string[]]> = [
      ["see https://a.com/x.", ["https://a.com/x"]],
      ["see https://a.com/x, and", ["https://a.com/x"]],
      ["(https://a.com/x)", ["https://a.com/x"]],
      ["is it https://a.com/x?", ["https://a.com/x"]],
      ["wow https://a.com/x!", ["https://a.com/x"]],
      ["end https://a.com/x.;:!?,", ["https://a.com/x"]],
      ["q https://a.com/x?y=1", ["https://a.com/x?y=1"]],
      ["[https://a.com/x]", ["https://a.com/x"]],
      ["http://a.b http://a.b.", ["http://a.b"]],
    ];
    for (const [text, urls] of cases) assert.deepEqual(parseCard(text).urls, urls, text);
  });

  it("every option form reads as before", () => {
    const spec = (t: string) => parseCard(t).agentSpec;
    assert.deepEqual(spec("/ai [harness=codex model=gpt-5 effort=High role=reviewer sees=box session=fresh] go"), {
      rawAttrs: { harness: "codex", model: "gpt-5", effort: "High", role: "reviewer", sees: "box", session: "fresh" },
      harness: "codex", model: "gpt-5", effort: "high", sessionMode: "fresh",
    });
    assert.deepEqual(spec("/ai [model=\"big one\", effort: 'low'] go")!.rawAttrs, { model: "big one", effort: "low" });
    assert.deepEqual(spec("/ai [model = opus,effort=low]")!.rawAttrs, { model: "opus", effort: "low" });
    assert.deepEqual(spec("/claude [Model=opus][effort=max] hi")!.rawAttrs, { model: "opus", effort: "max" });
    assert.deepEqual(spec("/ai [sessionMode=resume]"), { rawAttrs: { sessionmode: "resume" }, sessionMode: "resume" });
    assert.equal(parseCard("/ai [role=Reviewer] look").role, "reviewer");
    for (const [w, sees] of [["all", "field"], ["field", "field"], ["box", "box"], ["wired", "wired"], ["none", "none"]]) {
      assert.deepEqual(spec(`/ai [${w}] go`)!.rawAttrs, { sees }, w);
      assert.deepEqual(spec(`/chat [model=opus, ${w}] topic`)!.rawAttrs, { model: "opus", sees }, w);
    }
    assert.deepEqual(spec("/ai [sees=none all] go")!.rawAttrs, { sees: "none" });
    assert.deepEqual(spec("/chat [harness=agy] t")!.rawAttrs, { harness: "agy" });
    assert.equal(parseCard("/chat [harness=agy] t").targetHarness, "agy");
    assert.deepEqual(spec("/ai [x_1-y=2 a=] go")!.rawAttrs, { "x_1-y": "2" });
  });

  it("options match the old pattern on random brackets", () => {
    const oldAttrs = (raw: string) => {
      const re = /([a-zA-Z_][a-zA-Z0-9_-]*)\s*[=:]\s*(?:"([^"]*)"|'([^']*)'|([^\s,\]]+))/g;
      const out: Record<string, string> = {};
      let m: RegExpExecArray | null;
      while ((m = re.exec(raw)) !== null) {
        const v = (m[2] ?? m[3] ?? m[4] ?? "").trim();
        if (v) out[m[1]!.toLowerCase()] = v;
      }
      if (!out.sees) {
        for (const word of raw.replace(re, " ").toLowerCase().split(/[\s,\[\]]+/)) {
          if (word === "all" || word === "field") out.sees = "field";
          else if (word === "box" || word === "wired" || word === "none") out.sees = word;
          if (out.sees) break;
        }
      }
      return out;
    };
    let seed = 5;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
    const alphabet = ["model", "=", ":", " ", ",", "\"", "'", "a", "box", "_", "-", "1", "x", "[", "\t"];
    let checked = 0;
    for (let n = 0; n < 4000; n++) {
      const inner = Array.from({ length: 1 + rnd(8) }, () => alphabet[rnd(alphabet.length)]).join("");
      const raw = `[${inner}]`;
      const got = parseCard(`/ai ${raw} go`).agentSpec?.rawAttrs ?? {};
      // The one change: a key starts only after a space, a comma or `[` (`"a"b=c` no longer reads b=c).
      const re = /([a-zA-Z_][a-zA-Z0-9_-]*)\s*[=:]\s*(?:"([^"]*)"|'([^']*)'|([^\s,\]]+))/g;
      const glued = [...raw.matchAll(re)].some((m) => !/[\s,\[]/.test(raw[m.index! - 1] ?? ""));
      if (!glued) {
        assert.deepEqual(got, oldAttrs(raw), raw);
        checked++;
      }
    }
    assert.ok(checked > 2000, `${checked} compared`);
  });
});
