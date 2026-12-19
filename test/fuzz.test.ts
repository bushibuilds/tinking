// The fuzz run on the app's side (the service's CONTRACT section 66): everything someone else can hand the app, from
// seeded, structure-aware generators (test/support/fuzz-gen.ts). A thought's file (`tinking open`, a dropped
// .field.json), a published thought read from a link or the service, the text of other people's Tinks the page draws,
// a paste (HTML, a table, a giant one), a /compute expression. What must hold: a refusal in a sentence or a document
// every reader can use; time in proportion to the input; nothing thrown that a person would see as an error.
// Fast run fixed-seed in the normal suite; FUZZ_LONG=1 runs more, bigger, on several seeds; FUZZ_SEED=<n> moves it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rng, seeds, cases, brokenField, toJsonText, withRealNumbers, hostileJsonText, hostileString, hostileValue, REPEATS, caseLine, LONG } from "./support/fuzz-gen.js";
import { parseFieldFile, FieldRefusal } from "../src/engine/runtime.js";
import { parsePublished, publishedToDocument, toPublished, PublishRefusal, leakKinds } from "../src/engine/published.js";
import { parseCard } from "../src/engine/parser.js";
import { faceWords, faceOf } from "../src/engine/face.js";
import { evaluateExprChecked, newExprDiagnostics } from "../src/engine/expr.js";
import { htmlToAppleNoteMarkdown, parseIcloudNoteUrl } from "../src/engine/apple-notes-format.js";
import { formatInlineMarkdown, renderChatMarkdown, extractDirectImageUrls, extractDirectPdfUrls, extractInlineMapLines, extractDirectEmbedVideos, tinkingAddress, parseEmbedVideoUrl, extractAskOptions, isTableRule } from "../src/ui/render.js";
import { convertSpreadsheetPasteToDataText } from "../src/ui/rich-cards.js";
import { highlightCodeHtml, extractFieldPortalTargets, slugifyPortalTarget } from "../src/ui/wave2-cards.js";
import { latexToMathMl, tokenizeMathExpressions } from "../src/ui/wave3-cards.js";
import { lineOptions } from "../src/ui/hints.js";
import type { Card, FieldDocument } from "../src/types.js";

const SLOW = Number(process.env.TINKING_SLOW) || 1;
const TIMEOUT = LONG ? 3_600_000 : 120_000;

/** What any reader of a document needs of it: usable ids, once each; finite places; boxes and wires that point at something. */
function docFaults(doc: FieldDocument): string[] {
  const out: string[] = [];
  if (!doc || !Array.isArray(doc.cards)) return ["no cards list"];
  const fin = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const seen = new Set<string>();
  for (const it of [...doc.cards, ...(doc.boxes ?? []), ...(doc.wires ?? [])] as Array<{ id: unknown }>) {
    if (typeof it.id !== "string" || !/^[A-Za-z0-9_.:-]{1,128}$/.test(it.id)) out.push(`unusable id ${JSON.stringify(it.id)}`);
    else if (seen.has(it.id)) out.push(`repeated id ${it.id}`);
    seen.add(String(it.id));
  }
  const boxes = new Set((doc.boxes ?? []).map((b) => b.id));
  const cards = new Set(doc.cards.map((c) => c.id));
  for (const c of doc.cards) {
    for (const k of ["x", "y", "w", "h"] as const) if (!fin(c[k])) out.push(`card ${c.id}: ${k} is ${String(c[k])}`);
    if (typeof c.text !== "string") out.push(`card ${c.id}: text is ${typeof c.text}`);
    if (c.boxId != null && !boxes.has(c.boxId)) out.push(`card ${c.id}: in a box that is not there`);
  }
  for (const b of doc.boxes ?? []) for (const k of ["x", "y", "w", "h"] as const) if (!fin(b[k])) out.push(`box ${b.id}: ${k} is ${String(b[k])}`);
  for (const w of doc.wires ?? []) if (!(cards.has(w.fromId) || boxes.has(w.fromId)) || !cards.has(w.toId)) out.push(`wire ${w.id}: joins nothing`);
  return out;
}

const time = <T>(fn: () => T): [T | undefined, number, unknown] => {
  const t0 = performance.now();
  try {
    return [fn(), performance.now() - t0, null];
  } catch (e) {
    return [undefined, performance.now() - t0, e];
  }
};

describe("fuzz: documents someone else hands the app", { timeout: TIMEOUT }, () => {
  it("a thought's file (parseFieldFile): every broken one is refused in a sentence or read into a document every reader can use, quickly", () => {
    const bad: string[] = [];
    for (const seed of seeds(21)) {
      const r = rng(seed);
      for (let i = 0; i < cases(120); i++) {
        const { field, how } = brokenField(r);
        const text = r.chance(0.15) ? hostileJsonText(r, field) : toJsonText(field);
        const [doc, ms, e] = time(() => parseFieldFile(text));
        if (e && !(e instanceof FieldRefusal)) bad.push(caseLine(seed, i, ["refused with an exception", String(e), how]));
        if (ms > 2000 * SLOW) bad.push(caseLine(seed, i, ["slow", Math.round(ms), how]));
        if (!doc) continue;
        const faults = docFaults(doc);
        if (faults.length) bad.push(caseLine(seed, i, ["read with faults", faults.slice(0, 3), how]));
        // What was read is a thought: it can be saved and read again, and published.
        const [again, , e2] = time(() => parseFieldFile(JSON.stringify(doc)));
        if (e2 || !again || again.cards.length !== doc.cards.length) bad.push(caseLine(seed, i, ["what it read does not read again", String(e2), how]));
        const [, ms3, e3] = time(() => toPublished(doc));
        if (e3 && !(e3 instanceof PublishRefusal)) bad.push(caseLine(seed, i, ["its published form threw", String(e3), how]));
        if (ms3 > 2000 * SLOW) bad.push(caseLine(seed, i, ["its published form is slow", Math.round(ms3), how]));
      }
    }
    assert.deepEqual(bad, []);
  });

  it("a published thought (parsePublished, as a link or the service gives it): refused in a sentence or read whole, and read back the same", () => {
    const bad: string[] = [];
    for (const seed of seeds(22)) {
      const r = rng(seed);
      for (let i = 0; i < cases(120); i++) {
        const { field, how } = brokenField(r);
        const raw: unknown = r.chance(0.5) ? (r.chance(0.15) ? hostileJsonText(r, field) : toJsonText(field)) : withRealNumbers(field);
        const [p, ms, e] = time(() => parsePublished(raw));
        if (e && !(e instanceof PublishRefusal)) bad.push(caseLine(seed, i, ["refused with an exception", String(e), how]));
        if (ms > 2000 * SLOW) bad.push(caseLine(seed, i, ["slow", Math.round(ms), how]));
        if (!p) continue;
        const [d, , e2] = time(() => publishedToDocument(p));
        if (e2 || !d) { bad.push(caseLine(seed, i, ["publishedToDocument threw", String(e2), how])); continue; }
        if (docFaults(d).length) bad.push(caseLine(seed, i, ["a document with faults", docFaults(d).slice(0, 3), how]));
        const [p2, , e3] = time(() => parsePublished(JSON.stringify(p)));
        if (e3 || JSON.stringify(p2) !== JSON.stringify(p)) bad.push(caseLine(seed, i, ["does not read back the same", String(e3), how]));
      }
    }
    assert.deepEqual(bad, []);
  });
});

/** Everything the page and the engine run over other people's words, each on one string. */
const card = (text: string): Card => ({ id: "a", x: 0, y: 0, w: 248, h: 98, text, color: "paper", boxId: null, locked: false, author: "imported", adoptedHash: null, status: "idle", lastOutput: null, lastError: null, lastRunAt: null, createdAt: "", updatedAt: "" }) as Card;
const READERS: Record<string, (s: string) => unknown> = {
  parseCard: (s) => parseCard(s),
  faceWords: (s) => faceWords(s),
  faceOf: (s) => faceOf({ text: s, meta: {} } as never),
  leakKinds: (s) => leakKinds(s),
  formatInlineMarkdown: (s) => formatInlineMarkdown(s),
  renderChatMarkdown: (s) => renderChatMarkdown(s),
  extractDirectImageUrls: (s) => extractDirectImageUrls(s),
  extractDirectPdfUrls: (s) => extractDirectPdfUrls(s),
  extractInlineMapLines: (s) => extractInlineMapLines(s),
  extractDirectEmbedVideos: (s) => extractDirectEmbedVideos(s),
  tinkingAddress: (s) => tinkingAddress(s),
  parseEmbedVideoUrl: (s) => parseEmbedVideoUrl(s),
  extractAskOptions: (s) => extractAskOptions(card(s)),
  isTableRule: (s) => isTableRule(s),
  highlightCodeHtml: (s) => highlightCodeHtml(s),
  extractFieldPortalTargets: (s) => extractFieldPortalTargets(s),
  slugifyPortalTarget: (s) => slugifyPortalTarget(s),
  latexToMathMl: (s) => latexToMathMl(s),
  tokenizeMathExpressions: (s) => tokenizeMathExpressions(s, []),
  lineOptions: (s) => lineOptions(s),
  "paste: htmlToAppleNoteMarkdown": (s) => htmlToAppleNoteMarkdown(s),
  "paste: parseIcloudNoteUrl": (s) => parseIcloudNoteUrl(s),
  "paste: a table (tab-separated)": (s) => convertSpreadsheetPasteToDataText(s, s),
  "paste: a table (plain)": (s) => convertSpreadsheetPasteToDataText("", s),
  "/compute": (s) => evaluateExprChecked(s, { x: 1, rows: [{ a: 1 }] }, newExprDiagnostics()),
};

describe("fuzz: other people's words, as the page and the engine read them", { timeout: TIMEOUT }, () => {
  it("every reader takes time in proportion to its input (no backtracking regular expression, no loop over the rest)", () => {
    const bad: string[] = [];
    const pieces = [...REPEATS, "[a](", "<a href='x'", "<b>", "<li>", "<table><tr><td>", "<img ", "<img alt='", "<a href='", "<h1 ", "&#x110000;", "((", "a.b", "**a", "~~a", "](x", "[[field:", "[[file:", "$$", "\\frac{", "{", "a\t", "a,", "\"a\",", "@a/", "1+", "(1", "sum(", "/data\n", "- [ ] "];
    const small = LONG ? 20_000 : 4000, big = small * 4;
    for (const [name, fn] of Object.entries(READERS)) {
      for (const piece of pieces) {
        const run = (n: number) => {
          const s = piece.repeat(Math.ceil(n / piece.length));
          const t0 = performance.now();
          try {
            fn(s);
          } catch {
            // a refusal is an answer
          }
          return performance.now() - t0;
        };
        run(small);
        const a = Math.min(run(small), run(small)), b = Math.min(run(big), run(big));
        if (b > 60 * SLOW && b / Math.max(a, 0.5) > 9) bad.push(`${name} on ${JSON.stringify(piece)}: ${small} chars ${a.toFixed(1)} ms, ${big} chars ${b.toFixed(1)} ms`);
        if (b > 1000 * SLOW) bad.push(`${name} on ${JSON.stringify(piece)}: ${big} chars took ${Math.round(b)} ms`);
      }
    }
    assert.deepEqual(bad, []);
  });

  it("on awkward strings (surrogates, bidi controls, zero-width, null bytes, megabyte lines) every reader answers without throwing", () => {
    const bad: string[] = [];
    for (const seed of seeds(23)) {
      const r = rng(seed);
      for (let i = 0; i < cases(300); i++) {
        const s = hostileString(r, { max: r.chance(0.1) ? 60_000 : 2000 });
        for (const [name, fn] of Object.entries(READERS)) {
          const [, ms, e] = time(() => fn(s));
          if (e && name !== "/compute") bad.push(caseLine(seed, i, [name, "threw", String(e), s]));
          if (ms > 500 * SLOW) bad.push(caseLine(seed, i, [name, "slow", Math.round(ms), s]));
        }
      }
    }
    assert.deepEqual(bad, []);
  });

  it("a /compute expression of any shape is worked out or refused, never thrown, in time", () => {
    const bad: string[] = [];
    const atoms = ["1", "x", "a", "rows", "'s'", "\"t\"", "sum(", "len(", "(", ")", "+", "-", "*", "/", "%", "^", "==", "&&", "||", "!", ",", ".", "[", "]", "1e999", "NaN", "__proto__", "constructor", "?", ":"];
    for (const seed of seeds(24)) {
      const r = rng(seed);
      for (let i = 0; i < cases(1500); i++) {
        const expr = r.chance(0.15) ? hostileString(r, { max: 3000 }) : r.chance(0.05) ? "(".repeat(r.range(100, 20_000)) + "1" : Array.from({ length: r.range(1, 30) }, () => r.pick(atoms)).join(r.pick(["", " "]));
        const diag = newExprDiagnostics();
        const [, ms, e] = time(() => evaluateExprChecked(expr, { x: 2, a: "s", rows: [{ a: 1 }, { a: 2 }] }, diag));
        if (e) bad.push(caseLine(seed, i, ["threw", String(e), expr]));
        if (ms > 500 * SLOW) bad.push(caseLine(seed, i, ["slow", Math.round(ms), expr]));
      }
    }
    assert.deepEqual(bad, []);
  });

  it("a paste of HTML of any shape becomes words, and a table paste becomes a table only when it is one", () => {
    const bad: string[] = [];
    const tags = ["<b>", "</b>", "<h1>", "</h1>", "<ul>", "<li>", "</li>", "<table>", "<tr>", "<td>", "<br>", "<div>", "</div>", "<input type=checkbox checked>", "<script>alert(1)</script>", "<!--", "-->", "<a href='javascript:x'>", "&amp;", "&#0;", "&#x110000;", "<", ">"];
    for (const seed of seeds(25)) {
      const r = rng(seed);
      for (let i = 0; i < cases(400); i++) {
        const html = Array.from({ length: r.range(1, 200) }, () => (r.chance(0.6) ? r.pick(tags) : hostileString(r, { max: 40 }))).join("");
        const [out, ms, e] = time(() => htmlToAppleNoteMarkdown(html, hostileString(r, { max: 40 })));
        if (e) bad.push(caseLine(seed, i, ["htmlToAppleNoteMarkdown threw", String(e), html]));
        if (ms > 500 * SLOW) bad.push(caseLine(seed, i, ["slow", Math.round(ms)]));
        if (out && /<script/i.test(out.markdown)) bad.push(caseLine(seed, i, ["a script tag came through as words", html]));
        const table = Array.from({ length: r.range(0, 6) }, () => Array.from({ length: r.range(1, 4) }, () => hostileString(r, { max: 10 }).replace(/[\t\n]/g, "")).join(r.pick(["\t", ","]))).join(r.pick(["\n", "\r\n"]));
        const [, ms2, e2] = time(() => convertSpreadsheetPasteToDataText(r.chance(0.5) ? table : "", table));
        if (e2) bad.push(caseLine(seed, i, ["a table paste threw", String(e2), table]));
        if (ms2 > 500 * SLOW) bad.push(caseLine(seed, i, ["a table paste slow", Math.round(ms2)]));
      }
    }
    assert.deepEqual(bad, []);
  });

  it("random values where a reader expects text are refused or read, never thrown (a published thought's fields)", () => {
    const bad: string[] = [];
    for (const seed of seeds(26)) {
      const r = rng(seed);
      for (let i = 0; i < cases(300); i++) {
        const v = withRealNumbers(hostileValue(r));
        const [, , e] = time(() => parsePublished({ published: 1, name: "f-x", title: v, cards: [{ id: "c1", x: 0, y: 0, w: 10, h: 10, text: "t", meta: v, output: v, status: v }], boxes: [], wires: [], backdrop: v, strokes: [v] }));
        if (e && !(e instanceof PublishRefusal)) bad.push(caseLine(seed, i, ["parsePublished threw", String(e), v]));
      }
    }
    assert.deepEqual(bad, []);
  });
});
