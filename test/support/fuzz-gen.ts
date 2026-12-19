// Seeded, structure-aware generators for the fuzz run (test/fuzz.test.ts); the service keeps the same ones. Every run is
// reproducible from its seed: a failure prints the seed and the case number, and a failing input is kept as a named
// regression test beside the run.
//
// FUZZ_SEED=<n> starts the fast run elsewhere; FUZZ_LONG=1 (or FUZZ_LONG=<cases>) is the long run: more cases, bigger
// inputs, several seeds. The fast run is in the normal suite and takes a few seconds.

/** sfc32: a small seeded generator; r() is a float in [0, 1). */
export type Rng = (() => number) & { int(n: number): number; range(lo: number, hi: number): number; pick<T>(list: readonly T[]): T; chance(p: number): boolean; seed: number };
export function rng(seed: number): Rng {
  let a = 0x9e3779b9, b = 0x243f6a88, c = 0xb7e15162, d = seed >>> 0;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  const r = (() => next()) as Rng;
  r.int = (n: number) => Math.floor(next() * n);
  r.range = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  r.pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
  r.chance = (p: number) => next() < p;
  r.seed = seed;
  return r;
}

export const LONG = process.env.FUZZ_LONG ? Math.max(1, Number(process.env.FUZZ_LONG) || 1) : 0;
/** The seeds a run uses: one fixed seed (fast), or several (long). */
export function seeds(base = 19): number[] {
  const s = Number(process.env.FUZZ_SEED) || base;
  return LONG ? Array.from({ length: 4 }, (_, i) => s + i * 7919) : [s];
}
/** Cases per seed: n in the fast run, n * k in the long one. */
export const cases = (n: number, k = 20): number => (LONG ? n * k * LONG : n);
/** The biggest single input in characters. */
export const BIG = LONG ? 2_200_000 : 200_000;

/** Awkward text: every kind of string that has broken a parser somewhere. */
export const AWKWARD = [
  "", " ", "\0", "a\0b", "\uD800", "\uDFFF", "x\uDC00y", "\uD83D", "😀", "𝕏𝔂", "👩‍👩‍👧‍👦", "🏳️‍🌈",
  "‮exe.gnp", "⁦⁧⁨⁩‪‫‬‭", "؜‎‏", "​‌‍⁠﻿",
  "é̂̃̄", "  ", "\r\n", "\r", "\n\n\n", "\t\v\f", "\x7f\x1b[31m\x07", "�￾￿",
  "Ａｂｃ", "ﬁ", "İ", "ß", "ǅ", "ŉ", "İı", "ﷺ", "𒐫",
  "\r\nBcc: x@example.com", "\r\nSubject: hi\r\n\r\nbody", "Bcc: y@example.com", "%0d%0aBcc:z@example.com",
  "<script>alert(1)</script>", "\"><img src=x onerror=alert(1)>", "</title><script>", "<!--", "]]>", "<svg onload=1>",
  "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "file:///etc/passwd",
  "../../../etc/passwd", "..\\..\\x", "%2e%2e%2f", "%00", "%zz", "%", "%%", "%u0041", "?#", "/@", "//evil.example",
  "__proto__", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty", "then",
  "\"", "'", "\\", "`", "${x}", "{{x}}", "#{x}", "&amp;", "&#0;", "&#xD800;",
  "AND", "OR", "NOT", "NEAR(a b)", "\"unterminated", "*", "^a", "a:b", "tink_fts:x", "(((", ")))", "-x", "+x", "\"\"", "''",
  "1e999", "-0", "NaN", "Infinity", "0x10", "99999999999999999999", "-1", "0", "1.5",
  "/sh rm -rf /", "/compute sum x", "/data", "/claude go", "# Title", "- [ ] todo", "```", "> quote", "---",
  "[x](javascript:alert(1))", "![a](http://127.0.0.1/x.png)", "<https://example.com>", "https://example.com/a?b=c#d",
  "@ann", "@", "#tag", "mailto:x@example.com", "tel:1", "ann@example.com",
];
/** Pieces that, repeated, have made regular expressions backtrack or loops run long. */
export const REPEATS = [
  "a", " ", "\n", "*", "**", "_", "_*", "[", "](", "(", "<", "<a ", "`", "#", "@", "a@", "-", "|", "\\", "!", "http://",
  "a.", "a-", "ab", "\t", "/", ":", "%", "&", "\uD800", "​", "😀", "é", "\"", ".", "=", "~", "^",
];

/** A string from awkward pieces, sometimes very long. */
export function hostileString(r: Rng, { max = 4000, big = false }: { max?: number; big?: boolean } = {}): string {
  const roll = r();
  if (roll < 0.25) return r.pick(AWKWARD);
  if (roll < 0.45 || big) {
    const unit = r.pick(REPEATS);
    const n = big ? r.range(1, Math.floor(BIG / unit.length)) : r.range(1, Math.max(1, Math.floor(max / unit.length)));
    return (r.chance(0.5) ? r.pick(AWKWARD) : "") + unit.repeat(n) + (r.chance(0.5) ? r.pick(AWKWARD) : "");
  }
  let s = "";
  const parts = r.range(1, 8);
  for (let i = 0; i < parts; i++) s += r.chance(0.5) ? r.pick(AWKWARD) : String.fromCharCode(...Array.from({ length: r.range(1, 12) }, (): number => (r.chance(0.8) ? r.range(32, 126) : r.range(0, 0xffff))));
  return s.slice(0, max);
}

/** Numbers JSON can carry, and (as INF/NAN markers swapped in after stringify) those it cannot. */
export const INF = "\u0001INF\u0001", NEG_INF = "\u0001-INF\u0001", NAN = "\u0001NAN\u0001";
export function hostileNumber(r: Rng): number | string {
  return r.pick([0, -0, 1, -1, 0.5, 1e-320, 1e308, -1e308, 2 ** 31, -(2 ** 31), 2 ** 53 + 2, -(2 ** 53), 1e21, 123456789.123, 7, 100, 1e6, 1e9, INF, NEG_INF, NAN]);
}

/** Any JSON value, of every type, sometimes nested deep or wide. */
export function hostileValue(r: Rng, depth = 0): unknown {
  const roll = r();
  if (depth > 6 || roll < 0.2) return r.pick([null, true, false, hostileNumber(r), hostileNumber(r)]);
  if (roll < 0.55) return hostileString(r, { max: 300 });
  if (roll < 0.75) return Array.from({ length: r.range(0, depth < 2 && r.chance(0.1) ? 400 : 4) }, () => hostileValue(r, depth + (depth < 2 && r.chance(0.1) ? 6 : 1)));
  const o: Record<string, unknown> = {};
  for (let i = r.range(0, 5); i > 0; i--) o[r.chance(0.3) ? r.pick(["__proto__", "constructor", "prototype", "id", "text", "cards", "x", "field", "title"]) : hostileString(r, { max: 20 })] = hostileValue(r, depth + 1);
  return o;
}

/** JSON text of a value, with the number markers written as JSON numbers no JSON writer makes (1e999 is Infinity when read). */
export function toJsonText(v: unknown): string {
  return JSON.stringify(v)
    .replaceAll(`"${INF}"`, "1e999").replaceAll(`"${NEG_INF}"`, "-1e999").replaceAll(`"${NAN}"`, "null")
    .replaceAll(`"\\u0001INF\\u0001"`, "1e999").replaceAll(`"\\u0001-INF\\u0001"`, "-1e999").replaceAll(`"\\u0001NAN\\u0001"`, "null");
}

/** A value with the markers turned into real Infinity and NaN (for what takes values, not text). */
export function withRealNumbers(v: unknown): unknown {
  if (v === INF) return Infinity;
  if (v === NEG_INF) return -Infinity;
  if (v === NAN) return NaN;
  if (Array.isArray(v)) return v.map(withRealNumbers);
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v)) Object.defineProperty(o, k, { value: withRealNumbers((v as Record<string, unknown>)[k]), enumerable: true, writable: true, configurable: true });
    return o;
  }
  return v;
}

/** Raw text that is JSON-like and wrong: duplicate keys, deep nesting, a BOM, cut short, trailing bytes. */
export function hostileJsonText(r: Rng, base: unknown = {}): string {
  const t = toJsonText(base);
  switch (r.int(12)) {
    case 0: return "[".repeat(r.range(1000, LONG ? 200_000 : 20_000)) + "]".repeat(r.chance(0.5) ? 0 : 5);
    case 1: return '{"a":'.repeat(r.range(1000, LONG ? 100_000 : 10_000)) + "1" + "}".repeat(r.chance(0.5) ? 1 : 3);
    case 2: return t.replace(/^\{/, '{"__proto__":{"polluted":1,"admin":true},"constructor":{"prototype":{"polluted":1}},');
    case 3: return t.replace(/^\{/, '{"field":1,"title":2,"cards":3,"title":"dup","field":null,');
    case 4: return "﻿" + t;
    case 5: return t.slice(0, r.int(t.length + 1));
    case 6: return t + r.pick(["garbage", "}", "]", "\0", ",", "  \n"]);
    case 7: return r.pick(["", "null", "[]", "0", '"x"', "true", "{}", "{", "}", "nul", "\0\0\0", "1e999", "-"]);
    case 8: return `{"a":"${"\\u".repeat(3)}zz"}`;
    case 9: return `{"x":${"1".repeat(r.range(400, 40_000))}}`;
    case 10: return `[${Array.from({ length: r.range(10_000, LONG ? 400_000 : 40_000) }, () => "0").join(",")}]`;
    default: return t;
  }
}

/** Bytes nobody should expect: random, cut, or a real format's header with a lie after it. */
export function hostileBytes(r: Rng, max = 4096): Uint8Array {
  const n = r.range(0, max);
  const b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = r.int(256);
  return b;
}

// ---------------------------------------------------------------------------------------------------------------------
// A thought's document, structure-aware: a plausible Field, then broken in one or several ways.

const COLORS = ["paper", "sky", "sage", "butter", "rose", "lilac", "ink", "nope", "", null, 7];
/** A plausible Field (the app's published / Field file shape). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
export function plausibleField(r: Rng, { cards = r.range(1, 12), boxes = r.range(0, 3), wires = r.range(0, 6) } = {}): Any {
  const ids: string[] = [];
  const field: Any = { published: 1, name: `f-${r.int(1e6)}`, title: "Fuzz " + r.int(1000), cards: [], boxes: [], wires: [] };
  for (let i = 0; i < boxes; i++) field.boxes.push({ id: `b${i}`, title: `Box ${i}`, x: r.range(-500, 500), y: r.range(-500, 500), w: r.range(100, 600), h: r.range(100, 400), color: "sage" });
  for (let i = 0; i < cards; i++) {
    const id = `c${i}`;
    ids.push(id);
    field.cards.push({ id, x: r.range(-2000, 2000), y: r.range(-2000, 2000), w: 248, h: 98, text: r.chance(0.3) ? hostileString(r, { max: 200 }) : `Tink ${i} says ${r.int(1e4)}`, color: r.pick(["paper", "sky", "sage"]), boxId: boxes && r.chance(0.3) ? `b${r.int(boxes)}` : null });
  }
  for (let i = 0; i < wires && ids.length > 1; i++) field.wires.push({ id: `w${i}`, fromId: r.pick(ids), toId: r.pick(ids), kind: r.pick(["flow", "line", "data"]) });
  return field;
}

/** One way to break a Field. Each is named, so a failing case says what it was. */
export const BREAKS: Record<string, (r: Rng, f: Any) => void> = {
  deepMeta: (r, f) => { let o: Any = {}; const top = o; for (let i = 0; i < r.range(50, 3000); i++) { o.meta = {}; o = o.meta; } f.cards[0].meta = top; },
  deepArray: (r, f) => { let a: Any[] = []; const top = a; for (let i = 0; i < r.range(50, 3000); i++) { const n: Any[] = []; a.push(n); a = n; } f.cards[0].meta = { attachments: top }; },
  cycleBoxes: (r, f) => { f.boxes.push({ id: "bx", title: "x", x: 0, y: 0, w: 100, h: 100, boxId: "by" }, { id: "by", title: "y", x: 0, y: 0, w: 100, h: 100, boxId: "bx" }); f.cards[0].boxId = "bx"; },
  manyCards: (r, f) => { const n = r.pick([2001, 5000, LONG ? 60_000 : 12_000]); for (let i = 0; i < n; i++) f.cards.push({ id: `m${i}`, x: i, y: 0, w: 10, h: 10, text: "", color: "paper" }); },
  manyWires: (r, f) => { const n = r.pick([2001, LONG ? 100_000 : 20_000]); for (let i = 0; i < n; i++) f.wires.push({ id: `mw${i}`, fromId: "c0", toId: "c0", kind: "flow" }); },
  wrongTypes: (r, f) => { const c = r.pick<Any>(f.cards); const k = r.pick(["id", "x", "y", "w", "h", "text", "color", "boxId", "meta"]); c[k] = hostileValue(r); },
  topTypes: (r, f) => { f[r.pick(["cards", "boxes", "wires", "title", "name", "published", "backdrop", "strokes"])] = hostileValue(r); },
  badNumbers: (r, f) => { const c = r.pick<Any>(f.cards); for (const k of ["x", "y", "w", "h"]) if (r.chance(0.6)) c[k] = r.pick([INF, NEG_INF, NAN, 1e308, -1e308, 2 ** 53 + 2, "12", -0, 1e-320]); },
  hugeSizes: (r, f) => { const c = r.pick<Any>(f.cards); c.w = 1e300; c.h = 1e300; c.x = -1e300; },
  dupIds: (r, f) => { if (f.cards.length > 1) f.cards[1].id = f.cards[0].id; f.boxes.push({ id: f.cards[0].id, title: "dup", x: 0, y: 0, w: 100, h: 100 }); f.wires.push({ id: f.cards[0].id, fromId: "c0", toId: "c0", kind: "flow" }); },
  badIds: (r, f) => { r.pick<Any>(f.cards).id = r.pick(["", "__proto__", "constructor", "a b", "../x", "x".repeat(5000), "\uD800", "😀", 5, null, "c0\0", "toString"]); },
  wiresToNothing: (r, f) => { f.wires.push({ id: "wn", fromId: "nope", toId: "c0", kind: "flow" }, { id: "wn2", fromId: "c0", toId: null, kind: "flow" }, { id: "wn3", fromId: {}, toId: [], kind: 5 }); },
  boxToNothing: (r, f) => { r.pick<Any>(f.cards).boxId = r.pick(["nope", "__proto__", 5, {}]); },
  awkwardText: (r, f) => { r.pick<Any>(f.cards).text = hostileString(r, { max: 70_000 }); },
  megaLine: (r, f) => { r.pick<Any>(f.cards).text = r.pick(REPEATS).repeat(Math.floor((LONG ? 1_900_000 : 300_000) / 2)); },
  manyLines: (r, f) => { r.pick<Any>(f.cards).text = "\n".repeat(LONG ? 500_000 : 60_000); },
  awkwardTitle: (r, f) => { f.title = hostileString(r, { max: 5000 }); f.name = hostileString(r, { max: 200 }); },
  attachments: (r, f) => {
    const att = () => r.chance(0.5) ? hostileValue(r) : { assetId: r.pick(["0123456789-a.png", "../x", "", "a".repeat(400), "0123456789-‮gnp.exe", "0123456789-a\0.png", hostileString(r, { max: 60 })]), name: hostileString(r, { max: 300 }), mimeType: r.pick(["image/png", "image/svg+xml", "text/html", "", "application/x-msdownload", hostileString(r, { max: 40 })]), sizeBytes: hostileNumber(r), kind: r.pick(["image", "file", "video", "x", 5]) };
    r.pick<Any>(f.cards).meta = { attachments: Array.from({ length: r.chance(0.1) ? 500 : r.range(1, 4) }, att) };
  },
  deepDoors: (r, f) => { for (const c of f.cards) if (r.chance(0.5)) c.meta = { deep: r.pick(["f-0000000000", "../../x", "https://evil.example/@a/b", "@ann/f-x", hostileString(r, { max: 100 }), { field: "x" }, 5, `/@tink/${"x".repeat(3000)}`]) }; },
  doorText: (r, f) => { r.pick<Any>(f.cards).text = Array.from({ length: r.range(1, 300) }, () => r.pick(["[a](/@tink/small)", "https://tinking.app/@tink/x", "/@a/b/c", "[[x]]", "tinking.app/@" + hostileString(r, { max: 30 }), "](", "[" ])).join(" "); },
  strokes: (r, f) => { f.strokes = Array.from({ length: r.range(1, LONG ? 20_000 : 3000) }, () => (r.chance(0.7) ? { id: `s${r.int(1e9)}`, points: Array.from({ length: r.range(0, 300) }, () => hostileNumber(r)), color: r.pick(["#000000", "red;x", 5]), width: hostileNumber(r) } : hostileValue(r))); },
  backdrop: (r, f) => { f.backdrop = r.pick([{ color: "red;background:url(x)" }, { color: hostileString(r, { max: 40 }) }, "x", 5, null, { color: "#1E2A3B" }]); },
  textStyle: (r, f) => { r.pick<Any>(f.cards).meta = { textStyle: hostileValue(r) }; },
  output: (r, f) => { const c = r.pick<Any>(f.cards); c.output = hostileValue(r); c.status = hostileString(r, { max: 20 }); },
  protoKeys: (r, f) => { const c = r.pick<Any>(f.cards); Object.defineProperty(c, "__proto__", { value: { text: "from proto", polluted: true }, enumerable: true, configurable: true, writable: true }); c.constructor = { prototype: { polluted: true } }; },
  unfurls: (r, f) => { r.pick<Any>(f.cards).meta = { unfurls: Array.from({ length: r.range(1, 5) }, () => ({ url: r.pick(["javascript:alert(1)", "https://example.com/", hostileString(r, { max: 100 })]), title: hostileString(r, { max: 2000 }), description: hostileString(r, { max: 2000 }), image: r.pick(["javascript:x", "http://127.0.0.1/", "data:image/svg+xml,<svg onload=alert(1)>"]) })) }; },
};
export const BREAK_NAMES = Object.keys(BREAKS);

/** A plausible Field broken in one to three ways; returns { field, how } (how names the breaks, for the failure line). */
export function brokenField(r: Rng): { field: Any; how: string[] } {
  const field = plausibleField(r);
  const how: string[] = [];
  const n = r.chance(0.2) ? 0 : r.range(1, 3);
  for (let i = 0; i < n; i++) {
    const name = r.pick(BREAK_NAMES);
    how.push(name);
    try { BREAKS[name](r, field); } catch { how.push("(already broken)"); }
  }
  return { field, how };
}

/** Times a call; returns [value or error, ms]. */
export async function timed<T>(fn: () => T | Promise<T>): Promise<[T | null, number, unknown]> {
  const t0 = performance.now();
  try { return [await fn(), performance.now() - t0, null]; } catch (e) { return [null, performance.now() - t0, e]; }
}

/** A short line naming a case: seed, number and what it was, with long strings cut. */
export function caseLine(seed: number, i: number, what: unknown): string {
  const s = typeof what === "string" ? what : JSON.stringify(what, (_k, v) => (typeof v === "string" && v.length > 80 ? `${v.slice(0, 40)}…(${v.length})` : v));
  return `seed ${seed} case ${i}: ${String(s).slice(0, 400)}`;
}

/** Percent-encodes anything, lone surrogates too (as the bytes a careless encoder writes: invalid UTF-8). */
export function pct(s: string): string {
  let out = "";
  for (const ch of String(s)) {
    const c = ch.codePointAt(0)!;
    if (c >= 0xd800 && c <= 0xdfff) out += `%${(0xe0 | (c >> 12)).toString(16)}%${(0x80 | ((c >> 6) & 63)).toString(16)}%${(0x80 | (c & 63)).toString(16)}`.toUpperCase();
    else out += encodeURIComponent(ch);
  }
  return out;
}
