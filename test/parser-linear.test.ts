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
import { appendAgentFollowUp, parseCard, rewriteAgentCardHeader, toggleTodoInText } from "../src/engine/parser.js";
import { parseAnswer, safeDrawing, takeDrawings } from "../src/engine/answer.js";
import { loadDataCard, parseStructuredText, runComputePipelineChecked } from "../src/engine/compute.js";
import { parseLoopLabel, slugifyFieldName } from "../src/engine/runtime.js";
import { htmlToAppleNoteMarkdown } from "../src/engine/apple-notes-format.js";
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

describe("a ```compute fence is read in linear time, as before", () => {
  it("an unclosed fence over 60,000 newlines parses in under 100 ms, and grows linearly", () => {
    const t = (n: number, i: number) => {
      const text = "```compute" + "\n".repeat(n - 12) + "x" + i;
      const t0 = performance.now();
      parseCard(text);
      return performance.now() - t0;
    };
    const ms = t(N, 0);
    assert.ok(ms < 100, `${ms.toFixed(0)} ms`);
    const small = Math.min(t(30_000, 1), t(30_000, 2));
    const big = Math.min(t(120_000, 3), t(120_000, 4));
    console.log(`# unclosed fence: ${ms.toFixed(1)} ms at 60,000; ${small.toFixed(1)} -> ${big.toFixed(1)} ms at 30,000 -> 120,000`);
    assert.ok(big < 8 * Math.max(small, 1), `${small.toFixed(1)} -> ${big.toFixed(1)} ms`);
  });

  it("gives the kind and body the old /```compute\\s*\\r?\\n([\\s\\S]*?)```/i gave (taken at a6ba997)", () => {
    const cases: Array<[string, [string, string]]> = [
      ["```compute\nfilter qty > 2\n```",["compute","filter qty > 2"]],
      ["```compute\n\n\nsum qty\n```",["compute","sum qty"]],
      ["```compute  \nsum qty\n```",["compute","sum qty"]],
      ["```compute\t\r\nsum qty\r\n```",["compute","sum qty"]],
      ["```COMPUTE\nsum qty\n```",["compute","sum qty"]],
      ["```compute\n```",["compute",""]],
      ["```compute\n\n```",["compute",""]],
      ["```compute\n  ```",["compute",""]],
      ["```compute\n \n ```",["compute",""]],
      ["```compute sum\n```",["idea","```compute sum\n```"]],
      ["```compute\nsum qty",["idea","```compute\nsum qty"]],
      ["```computex\nsum\n```",["idea","```computex\nsum\n```"]],
      ["note\n```compute\nsum qty\n```\nafter",["compute","sum qty"]],
      ["/compute\n```compute\nsum qty\n```",["compute","sum qty"]],
      ["/compute\n```compute\n\n```\nrest",["compute","```compute\n\n```\nrest"]],
      ["/compute\n```compute\n  ```\nrest",["compute",""]],
      ["/compute count\n```compute\n\n  limit 3\n```",["compute","count\nlimit 3"]],
      ["/compute sum qty",["compute","sum qty"]],
      ["```js\nx\n```",["idea","```js\nx\n```"]],
      ["```compute\n```compute\nsum\n```",["compute",""]],
      ["```compute\n\n\n\n```",["compute",""]],
      ["a ```compute\nsum``` b",["compute","sum"]],
      ["```compute\r\n\r\n sum \r\n```",["compute","sum"]],
      ["```compute\n\u2028\nsum\n```",["compute","sum"]],
      ["```compute\u2028\nsum\n```",["compute","sum"]],
      ["```compute\n```\n```compute\nsum\n```",["compute",""]],
    ];
    for (const [text, want] of cases) {
      const p = parseCard(text);
      assert.deepEqual([p.kind, p.body], want, JSON.stringify(text));
    }
  });
});

describe("a command line holding a line separator is read in linear time, as before", () => {
  // `.` does not cross "\r", "\u2028" or "\u2029": `(?:\s+(.*))?$` then gave back blanks and options
  // one at a time and read the rest of the line again each time.
  const shapes: Array<[string, string, string]> = [
    ["/map ", " ", "a\u2028b"], ["/ai", " [a]", "x\u2028y"], ["/ai ", " ", "a\rb"], ["/chat", " [a]", "x\u2029"],
    ["/chat ", " ", "t\u2028u"], ["/claude", "[a]", "x\u2028"], ["/ai", "a", "\u2028x"],
  ];
  const make = ([pre, unit, post]: [string, string, string], n: number) => pre + unit.repeat(Math.floor((n - pre.length - post.length) / unit.length)) + post;
  const time = (text: string) => {
    const t0 = performance.now();
    parseCard(text);
    rewriteAgentCardHeader(text, { model: "m" });
    return performance.now() - t0;
  };
  it("every shape of 60,000 characters in under 100 ms, and linear growth", () => {
    for (const s of shapes) {
      const ms = time(make(s, N));
      assert.ok(ms < 100, `${JSON.stringify(s)}: ${ms.toFixed(0)} ms`);
      const small = Math.min(time(make(s, 30_000) + "1"), time(make(s, 30_000) + "2"));
      const big = Math.min(time(make(s, 120_000) + "1"), time(make(s, 120_000) + "2"));
      assert.ok(big < 8 * Math.max(small, 1), `${JSON.stringify(s)}: ${small.toFixed(1)} -> ${big.toFixed(1)} ms`);
    }
  });

  it("reads kind, title, body, role and options as the old patterns did (taken at a6ba997)", () => {
    const cases: Array<[string, { kind: string; title: string; body: string; role: string | null; spec: unknown }]> = [
      ["/ai go",{"kind":"agent","title":"/ai go","body":"go","role":"ai","spec":null}],
      ["/ai [model=opus] go now",{"kind":"agent","title":"/ai [model=opus] go now","body":"go now","role":"ai","spec":{"rawAttrs":{"model":"opus"},"model":"opus"}}],
      ["/claude [harness=codex][effort=low] review",{"kind":"agent","title":"/claude [harness=codex][effort=low] review","body":"review","role":"claude","spec":{"rawAttrs":{"harness":"codex","effort":"low"},"harness":"codex","effort":"low"}}],
      ["/ai [a]x",{"kind":"agent","title":"/ai [a]x","body":"[a]x","role":"ai","spec":null}],
      ["/ai [a][b]x",{"kind":"agent","title":"/ai [a][b]x","body":"[a][b]x","role":"ai","spec":null}],
      ["/ai [a] [b]x",{"kind":"agent","title":"/ai [a] [b]x","body":"[b]x","role":"ai","spec":{"rawAttrs":{}}}],
      ["/ai [a] [b] go",{"kind":"agent","title":"/ai [a] [b] go","body":"go","role":"ai","spec":{"rawAttrs":{}}}],
      ["/ai\u2028go",{"kind":"agent","title":"/ai go","body":"go","role":"ai","spec":null}],
      ["/ai go\u2028on",{"kind":"idea","title":"/ai go on","body":"/ai go\u2028on","role":null,"spec":null}],
      ["/ai [model=a\u2028b] go",{"kind":"agent","title":"/ai [model=a b] go","body":"go","role":"ai","spec":{"rawAttrs":{"model":"a"},"model":"a"}}],
      ["/ai [m=a] [n=b]\u2028go",{"kind":"agent","title":"/ai [m=a] [n=b] go","body":"go","role":"ai","spec":{"rawAttrs":{"m":"a","n":"b"}}}],
      ["/ai [m=a]\u2028 [n=b]x",{"kind":"agent","title":"/ai [m=a] [n=b]x","body":"[n=b]x","role":"ai","spec":{"rawAttrs":{"m":"a"}}}],
      ["/ai\rgo",{"kind":"agent","title":"/ai go","body":"go","role":"ai","spec":null}],
      ["/ai go\rx",{"kind":"idea","title":"/ai go x","body":"/ai go\rx","role":null,"spec":null}],
      ["/ai [m=a]\r[n=b] go",{"kind":"agent","title":"/ai [m=a] [n=b] go","body":"go","role":"ai","spec":{"rawAttrs":{"m":"a","n":"b"}}}],
      ["/chat topic",{"kind":"chat","title":"topic","body":"","role":"chat","spec":null}],
      ["/chat [model=x] topic",{"kind":"chat","title":"topic","body":"","role":"chat","spec":{"rawAttrs":{"model":"x"},"model":"x"}}],
      ["/CHAT [a][b]x",{"kind":"chat","title":"[a][b]x","body":"","role":"chat","spec":null}],
      ["/chat \u2029t",{"kind":"chat","title":"t","body":"","role":"chat","spec":null}],
      ["/chat t\u2029u",{"kind":"chat","title":"Live Chat","body":"","role":"chat","spec":null}],
      ["/chat [m=a] [n=b]\u2028z",{"kind":"chat","title":"z","body":"","role":"chat","spec":{"rawAttrs":{"m":"a","n":"b"}}}],
      ["/chat [m=a]x",{"kind":"chat","title":"[m=a]x","body":"","role":"chat","spec":null}],
      ["/codex [effort=high]",{"kind":"agent","title":"/codex [effort=high]","body":"","role":"codex","spec":{"rawAttrs":{"effort":"high"},"effort":"high"}}],
      ["/agy",{"kind":"agent","title":"/agy","body":"","role":"agy","spec":null}],
      ["/ai [unclosed go",{"kind":"agent","title":"/ai [unclosed go","body":"[unclosed go","role":"ai","spec":null}],
      ["/notacommand [a] b",{"kind":"idea","title":"/notacommand [a] b","body":"/notacommand [a] b","role":null,"spec":null}],
    ];
    for (const [text, want] of cases) {
      const p = parseCard(text);
      assert.deepEqual({ kind: p.kind, title: p.title, body: p.body, role: p.role ?? null, spec: p.agentSpec ?? null }, want, JSON.stringify(text));
    }
  });

  it("rewrites a header as before (taken at a6ba997)", () => {
    const cases: Array<[string, string]> = [
      ["/ai go","/ai [model=m] go"],
      ["/ai [model=opus] go now","/ai [model=m] go now"],
      ["/claude [harness=codex][effort=low] review","/claude [harness=codex model=m effort=low] review"],
      ["/ai [a]x","/ai [model=m] [a]x"],
      ["/ai [a][b]x","/ai [model=m] [a][b]x"],
      ["/ai [a] [b]x","/ai [model=m] [b]x"],
      ["/ai [a] [b] go","/ai [model=m] go"],
      ["/ai\u2028go","/ai [model=m] go"],
      ["/ai go\u2028on","/claude [model=m] /ai go\u2028on"],
      ["/ai [model=a\u2028b] go","/ai [model=m] go"],
      ["/ai [m=a] [n=b]\u2028go","/ai [model=m m=a n=b] go"],
      ["/ai [m=a]\u2028 [n=b]x","/ai [model=m m=a] [n=b]x"],
      ["/ai\rgo","/ai [model=m] go"],
      ["/ai go\rx","/claude [model=m] /ai go\rx"],
      ["/ai [m=a]\r[n=b] go","/ai [model=m m=a n=b] go"],
      ["/chat topic","/chat [model=m] topic"],
      ["/chat [model=x] topic","/chat [model=m] topic"],
      ["/CHAT [a][b]x","/chat [model=m] [a][b]x"],
      ["/chat \u2029t","/chat [model=m] t"],
      ["/chat t\u2029u","/claude [model=m] /chat t\u2029u"],
      ["/chat [m=a] [n=b]\u2028z","/chat [model=m m=a n=b] z"],
      ["/chat [m=a]x","/chat [model=m] [m=a]x"],
      ["/codex [effort=high]","/codex [model=m effort=high]"],
      ["/agy","/agy [model=m]"],
      ["/ai [unclosed go","/ai [model=m] [unclosed go"],
      ["/notacommand [a] b","/notacommand [model=m] b"],
    ];
    for (const [text, want] of cases) assert.equal(rewriteAgentCardHeader(text, { model: "m" }), want, JSON.stringify(text));
  });
});

// The rest of the kernel that reads a stranger's words: an AI's answer and its drawings, the steps of
// a /compute, the cells of a table, a /data header, a todo line, a loop wire's label, a Field's name,
// an Apple Note's lines. Found by pumping every pattern of the page's code, then rewritten.
const KERNEL: Record<string, (t: string) => unknown> = {
  parseAnswer: (t) => parseAnswer(t, (id) => id === "known"),
  takeDrawings: (t) => takeDrawings(t, (svg) => `[${svg.length}]`),
  safeDrawing: (t) => safeDrawing(`<svg>${t}</svg>`),
  template: (t) => runComputePipelineChecked(`template ${t}`, [{ a: 1 }]),
  sort: (t) => runComputePipelineChecked(`sort ${t}`, [{ a: 1 }, { a: 2 }]),
  table: (t) => parseStructuredText(`a,b\n${t},1`),
  dataSpec: (t) => loadDataCard(parseCard(`/data\n[fields:${t}]\na\n1 ${t}`), "/tmp"),
  toggleTodoInText: (t) => toggleTodoInText(t, 0),
  appendAgentFollowUp: (t) => appendAgentFollowUp(t, "more"),
  parseLoopLabel,
  slugifyFieldName,
};

/** [what comes first, the unit repeated, what ends it]. */
const KERNEL_UNITS: Array<[string, string, string]> = [
  ["", " ", "!"], ["", "\t", "x"], ["", " ", "x"], ["", "\r", "x"], ["", "\n", "x"], ["a", "-", "a"], ["a", "_", "a"],
  ["=== ", " ", " x"], ["===", "=", " x y"], ["-> a:", " ", "x y"], ["-> a", " ", "x"], ["@", "\t", "!"], ["@ 1,", " ", "x"], ["w", " ", "!"],
  ["", "<svg", ""], ["", "  ", "<svg>"], ["", "<!--", ""], ["```\n", " ", "<svg></svg>"],
  ["{{", " ", ""], ["", "{{", "x}"], ["", "{", "}x"],
  ["a", " ", "desc!"], ["", "1", "!"], ["", " ", "x\ny"], ["", "[[file:", ""],
  ["", "- [ ", "x"], ["", "  ", "[x"],
  ["until:", " ", "\nx"], ["", "until:a ", "\nx"], ["until: a", " ", "max!"],
  ["", "a\t", "\n"],
];

function kshape([pre, unit, post]: [string, string, string], n: number): string {
  const k = n - pre.length - post.length;
  return pre + unit.repeat(Math.ceil(k / unit.length)).slice(0, k) + post;
}

function ktime(f: (t: string) => unknown, text: string): number {
  let best = Infinity;
  for (let i = 0; i < 2; i++) {
    const t0 = performance.now();
    f(text);
    best = Math.min(best, performance.now() - t0);
  }
  return best;
}

describe("the kernel's other text helpers are linear in the text", () => {
  const slowest: Array<{ label: string; ms: number; name: string; u: [string, string, string] }> = [];

  for (const [name, f] of Object.entries(KERNEL)) {
    it(`${name}: every shape of 60,000 characters in under 100 ms`, () => {
      for (const u of KERNEL_UNITS) {
        const ms = ktime(f, kshape(u, N));
        const label = `${name} on ${JSON.stringify(u)}`;
        slowest.push({ label, ms, name, u });
        assert.ok(ms < 100, `${label}: ${ms.toFixed(0)} ms`);
      }
    });
  }

  it("an Apple Note's lines lose their trailing spaces in linear time", () => {
    // Only the line trim was rewritten: the rest of this HTML reader is not linear yet (see the report).
    const f = (n: number) => ktime((t) => htmlToAppleNoteMarkdown(t, "T"), "a" + " \t".repeat(n / 2) + "x");
    const small = f(30_000), big = f(120_000);
    assert.ok(f(N) < 100 && big < 8 * Math.max(small, 1), `${small.toFixed(1)} -> ${big.toFixed(1)} ms`);
  });

  it("the slowest shapes grow linearly: 30,000 to 120,000 characters costs under 8 times as much", () => {
    slowest.sort((a, b) => b.ms - a.ms);
    for (const s of slowest.slice(0, 12)) {
      const f = KERNEL[s.name]!;
      const small = ktime(f, kshape(s.u, 30_000));
      const big = ktime(f, kshape(s.u, 120_000));
      console.log(`# ${s.label}: ${s.ms.toFixed(1)} ms at 60,000; ${small.toFixed(1)} -> ${big.toFixed(1)} ms at 30,000 -> 120,000`);
      assert.ok(big < 8 * Math.max(small, 1), `${s.label}: ${small.toFixed(1)} -> ${big.toFixed(1)} ms`);
    }
  });
});

// The same results as before on ordinary text: every value below was taken by running 7516919.
const ANSWER: Array<[string, unknown]> = [
  ["=== Plan ===\nfirst\n---\nsecond",[{"text":"first","box":"Plan","lines":[]},{"text":"second","box":"Plan","lines":[]}]],
  ["===Box==\nx",[{"text":"x","box":"Box","lines":[]}]],
  ["=====\ny",[{"text":"y","box":null,"lines":[]}]],
  ["=== a = b ===\nz",[{"text":"z","box":"a = b","lines":[]}]],
  ["===  t  ===\nq",[{"text":"q","box":"t","lines":[]}]],
  ["===a b\nw",[{"text":"===a b\nw","box":null,"lines":[]}]],
  ["-> 1: feeds\ntext\n---\nmore",[{"text":"text","box":null,"lines":[{"into":false,"ref":"1","label":"feeds"}]},{"text":"more","box":null,"lines":[]}]],
  ["<- known\nx",[{"text":"x","box":null,"lines":[{"into":true,"ref":"known","label":""}]}]],
  ["-> known :  label with spaces  \nx",[{"text":"x","box":null,"lines":[{"into":false,"ref":"known","label":"label with spaces"}]}]],
  ["-> nope: x\ny",[{"text":"-> nope: x\ny","box":null,"lines":[]}]],
  ["@ right of known\nx",[{"text":"x","box":null,"lines":[],"place":{"side":"right","ref":"known"}}]],
  ["@ below 1, w=300\ny",[{"text":"y","box":null,"lines":[],"place":{"side":"below","ref":"1","w":300}}]],
  ["@ 10, 20\nz",[{"text":"z","box":null,"lines":[],"place":{"at":[10,20]}}]],
  ["@ w 250\nq",[{"text":"q","box":null,"lines":[],"place":{"w":250}}]],
  ["@ right of known\nw = 320\nx",[{"text":"x","box":null,"lines":[],"place":{"side":"right","ref":"known","w":320}}]],
  ["@\nx",[{"text":"@\nx","box":null,"lines":[]}]],
  ["@ above question\ny",[{"text":"y","box":null,"lines":[],"place":{"side":"above","ref":"question"}}]],
];
const DRAWINGS: Array<[string, string]> = [
  ["a <svg><rect/></svg> b","a[<svg xmlns=\"http://www.w3.org/2000/svg\"><rect/></svg>]b"],
  ["```svg\n<svg><circle/></svg>\n```\nafter","[<svg xmlns=\"http://www.w3.org/2000/svg\"><circle/></svg>]\nafter"],
  ["  \t<SVG width=\"1\"></Svg>  \nx","[<SVG width=\"1\"></Svg>]\nx"],
  ["<svgx></svg>","<svgx></svg>"],
  ["<svg>open","<svg>open"],
  ["x\n```\n<svg></svg>\n```","x\n[<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>]"],
  ["<svg><!-- c --></svg><svg></svg>","[<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>][<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>]"],
  ["a```\n<svg></svg>","a```\n[<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>]"],
];
const TEMPLATE: Array<[string, unknown]> = [
  ["{{a}}-{{ b.c }}",{"output":["1-z"],"diagnostics":[]}],
  ["{{value}}",{"output":["{\"a\":1,\"b\":{\"c\":\"z\"}}"],"diagnostics":[]}],
  ["{{ }}",{"output":[""],"diagnostics":["No column \" \". Columns are: a, b."]}],
  ["{{}}",{"output":["{{}}"],"diagnostics":[]}],
  ["{{{a}}}",{"output":["}"],"diagnostics":["No column \"{a\". Columns are: a, b."]}],
  ["x {{a} y",{"output":["x {{a} y"],"diagnostics":[]}],
  ["{{a\n}}",{"output":["{{a"],"diagnostics":["Could not read step \"}}\"."]}],
  ["no braces",{"output":["no braces"],"diagnostics":[]}],
];
const SORT: Array<[string, unknown]> = [
  ["a desc",{"output":[{"a":3},{"a":2},{"a":1}],"diagnostics":[]}],
  ["a DESC",{"output":[{"a":3},{"a":2},{"a":1}],"diagnostics":[]}],
  ["-a",{"output":[{"a":3},{"a":2},{"a":1}],"diagnostics":[]}],
  ["a asc",{"output":[{"a":1},{"a":2},{"a":3}],"diagnostics":[]}],
  ["a  \t desc",{"output":[{"a":3},{"a":2},{"a":1}],"diagnostics":[]}],
  ["adesc",{"output":[{"a":1},{"a":3},{"a":2}],"diagnostics":["No column \"adesc\". Columns are: a."]}],
  ["a",{"output":[{"a":1},{"a":2},{"a":3}],"diagnostics":[]}],
];
const DATA_SPEC: Array<[string, unknown]> = [
  ["[fields: a, b]\na,b,c\n1,2,3",[{"a":1,"b":2}]],
  ["[specifics:  x ; fields:a]\na,x\n1,2",[{"a":1}]],
  ["[fields:]\na\n1",["a","1"]],
  ["x,y\n1,2 [[file:a.csv]]",[{"x":1,"y":2}]],
];
const TODO: Array<[string, string]> = [
  ["- [ ] a","- [x] a"], ["  * [x] b","  * [ ] b"], ["[X] c","[ ] c"], ["\t-  [ ] d","\t-  [x] d"], [" -x [ ] e"," -x [ ] e"], ["-[ ]f","-[x]f"],
];
const LOOP: Array<[string, unknown]> = [
  ["max:5 until: done",{"max":5,"until":"done"}],
  ["until: unchanged max: 2",{"max":2,"until":"unchanged"}],
  ["loop until:x",{"max":3,"until":"x"}],
  ["until:  ",{"max":3,"until":""}],
  ["until: a\nb",{"max":3,"until":null}],
  ["until:\n  ok",{"max":3,"until":"ok"}],
  ["Until : contains yes  max:9 left",{"max":8,"until":"contains yes"}],
  ["until: ",{"max":3,"until":null}],
  ["x until: a until: b",{"max":3,"until":"a until: b"}],
  ["untilx: a",{"max":3,"until":null}],
  ["max: 4",{"max":4,"until":null}],
];

describe("the rewritten kernel helpers read ordinary text as before", () => {
  it("an AI's answer: boxes, lines, places and widths", () => {
    for (const [t, want] of ANSWER) assert.deepEqual(parseAnswer(t, (id) => id === "known"), want, JSON.stringify(t));
  });
  it("an AI's drawings, with their fences and comments", () => {
    for (const [t, want] of DRAWINGS) assert.equal(takeDrawings(t, (s) => `[${s}]`), want, JSON.stringify(t));
  });
  it("/compute template and sort", () => {
    for (const [t, want] of TEMPLATE) assert.deepEqual(runComputePipelineChecked(`template ${t}`, [{ a: 1, b: { c: "z" } }]), want, JSON.stringify(t));
    for (const [t, want] of SORT) assert.deepEqual(runComputePipelineChecked(`sort ${t}`, [{ a: 1 }, { a: 3 }, { a: 2 }]), want, JSON.stringify(t));
  });
  it("numbers in table cells, and a /data header", () => {
    assert.deepEqual(parseStructuredText("a,b\n1,-2.5\n.5,3.\n1.2.3,-.5\n-,x"), [{"a":1,"b":-2.5},{"a":0.5,"b":3},{"a":"1.2.3","b":-0.5},{"a":"-","b":"x"}]);
    for (const [t, want] of DATA_SPEC) assert.deepEqual(loadDataCard(parseCard(`/data\n${t}`), "/tmp"), want, JSON.stringify(t));
  });
  it("todo lines, follow-ups, loop labels, Field names and Apple Note lines", () => {
    for (const [t, want] of TODO) assert.equal(toggleTodoInText(t, 0), want, JSON.stringify(t));
    assert.equal(appendAgentFollowUp("ask  \n\n", "more"), "ask\n---\n> more");
    assert.equal(appendAgentFollowUp("ask  \t", "more"), "ask\n---\n> more");
    for (const [t, want] of LOOP) assert.deepEqual(parseLoopLabel(t), want, JSON.stringify(t));
    for (const [t, want] of [["Q3 Plans!","q3-plans"],["__a--b__","a-b"],["-_-x-_-","x"],["Ünïcödé","unicode"],["a".repeat(70) + "-_b","a".repeat(64)]]) {
      assert.equal(slugifyFieldName(t!), want, JSON.stringify(t));
    }
    assert.deepEqual(htmlToAppleNoteMarkdown("a  \t\nb  \n☑ done  \n• item\t", "T"), {"title":"T","markdown":"a\nb\n- [x] done\n- item"});
  });
  it("differs only where it should: a file token holding [ is no longer taken out", () => {
    // [^\]] became [^\][], as in the page's own file tokens, so a run of "[[file:" is read once.
    assert.deepEqual(loadDataCard(parseCard("/data\nx,y\n1,2 [[file:a[b]]"), "/tmp"), [{"x":1,"y":"2 [[file:a[b]]"}]);
  });
});
