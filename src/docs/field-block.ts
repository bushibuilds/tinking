// The plain-text form of a docs example: a ```field block in docs/*.md. It is what a person
// would type into the Tinks, plus a few header lines, so it reads well on GitHub and to an AI:
//
//   --- prices
//   /data
//   | item | qty |
//   | --- | --- |
//   | pens | 3 |
//   --- total (sage)
//   /compute sum qty
//   ---
//   prices -> total
//
// `--- <name>` starts a Tink; everything up to the next `---` line is its text. Options may follow
// the name in brackets, separated by commas: a colour (paper, sky, butter, sage, peach, lavender),
// `by <agent>` (written by that agent, so a proposal until a person adopts it), `adopted` (with
// `by`: a person adopted it), `w <px>` (its width), `at <column> <row>` (its place in the grid).
// A bare `---` ends the Tinks. After it, one wire or box a line:
//   a -> b                 a flow wire
//   a -yes-> b             a wire of another kind: flow, context, dep, yes, no, loop, watch
//   a -loop-> b "max:3"    a wire with a label
//   a -> b (by claude)     a wire an agent drew (not armed until a person arms it)
//   box Inputs: a, b       a box titled Inputs around Tinks a and b (a wire may start at Inputs)
// Pure TypeScript, no Node: the docs build, the docs check and the live examples all read it.
import { CARD_COLORS, WIRE_KINDS } from "../constants.js";
import { sha256 } from "../engine/hash.js";

export interface BlockCard {
  name: string;
  text: string;
  color: (typeof CARD_COLORS)[number];
  author: "user" | `agent:${string}`;
  adopted: boolean;
  w?: number;
  at?: [number, number];
  line: number;
}
export interface BlockWire {
  from: string;
  to: string;
  kind: (typeof WIRE_KINDS)[number];
  label: string;
  author: "user" | `agent:${string}`;
  line: number;
}
export interface BlockBox {
  id: string;
  title: string;
  members: string[];
  line: number;
}
export interface FieldBlock {
  cards: BlockCard[];
  wires: BlockWire[];
  boxes: BlockBox[];
}

export class FieldBlockError extends Error {
  constructor(public readonly line: number, message: string) {
    super(`line ${line}: ${message}`);
  }
}

const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const AGENT = /^[a-z0-9][a-z0-9._-]{0,39}$/;

function options(raw: string, line: number): Pick<BlockCard, "color" | "author" | "adopted" | "w" | "at"> {
  const out: Pick<BlockCard, "color" | "author" | "adopted" | "w" | "at"> = { color: "paper", author: "user", adopted: false };
  for (const part of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const words = part.split(/\s+/);
    if ((CARD_COLORS as readonly string[]).includes(part)) out.color = part as BlockCard["color"];
    else if (words[0] === "by" && words.length === 2 && AGENT.test(words[1]!)) out.author = `agent:${words[1]}`;
    else if (part === "adopted") out.adopted = true;
    else if (words[0] === "w" && words.length === 2 && /^\d{2,4}$/.test(words[1]!)) out.w = Number(words[1]);
    else if (words[0] === "at" && words.length === 3 && /^\d$/.test(words[1]!) && /^\d$/.test(words[2]!)) out.at = [Number(words[1]), Number(words[2])];
    else throw new FieldBlockError(line, `unknown option "${part}" (a colour, by <agent>, adopted, w <px>, at <column> <row>)`);
  }
  if (out.adopted && out.author === "user") throw new FieldBlockError(line, "adopted needs by <agent>: a person's own Tink needs no adopting");
  return out;
}

export function parseFieldBlock(src: string): FieldBlock {
  const lines = src.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const cards: BlockCard[] = [];
  const wires: BlockWire[] = [];
  const boxes: BlockBox[] = [];
  let i = 0;
  while (i < lines.length && lines[i]!.trim() === "") i++;
  let tail = false;
  while (i < lines.length) {
    const n = i + 1;
    const head = lines[i]!;
    if (/^---\s*$/.test(head)) {
      tail = true;
      i++;
      break;
    }
    const m = /^--- ([^\s(]+)\s*(?:\(([^)]*)\))?\s*$/.exec(head);
    if (!m) throw new FieldBlockError(n, `expected "--- <name>" to start a Tink, got "${head}"`);
    const name = m[1]!;
    if (!NAME.test(name)) throw new FieldBlockError(n, `"${name}" is not a usable name (lower-case letters, digits and dashes)`);
    if (cards.some((c) => c.name === name)) throw new FieldBlockError(n, `two Tinks are named "${name}"`);
    const opts = options(m[2] ?? "", n);
    i++;
    const body: string[] = [];
    while (i < lines.length && !/^---(?: |\s*$)/.test(lines[i]!)) body.push(lines[i++]!);
    while (body.length && body[body.length - 1]!.trim() === "") body.pop();
    const text = body.join("\n");
    if (!text.trim()) throw new FieldBlockError(n, `Tink "${name}" has no text`);
    cards.push({ name, text, ...opts, line: n });
  }
  if (!cards.length) throw new FieldBlockError(1, "no Tinks");
  const byName = new Set(cards.map((c) => c.name));
  for (; tail && i < lines.length; i++) {
    const n = i + 1;
    const l = lines[i]!.trim();
    if (!l) continue;
    const b = /^box (.+?):\s*(.+)$/.exec(l);
    if (b) {
      const title = b[1]!.trim();
      const members = b[2]!.split(",").map((s) => s.trim()).filter(Boolean);
      for (const x of members) if (!byName.has(x)) throw new FieldBlockError(n, `box "${title}" names "${x}", which is not a Tink here`);
      for (const x of members) if (boxes.some((o) => o.members.includes(x))) throw new FieldBlockError(n, `"${x}" is already in a box`);
      const id = `box-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || boxes.length + 1}`;
      if (boxes.some((o) => o.id === id || o.title === title)) throw new FieldBlockError(n, `two boxes are titled "${title}"`);
      boxes.push({ id, title, members, line: n });
      continue;
    }
    const w = /^(.+?) -(?:([a-z]+)-)?> ([a-z0-9][a-z0-9-]*)(?:\s+"([^"]*)")?(?:\s+\(by ([a-z0-9][a-z0-9._-]*)\))?$/.exec(l);
    if (!w) throw new FieldBlockError(n, `expected a wire "a -> b" or a box "box Title: a, b", got "${l}"`);
    const kind = (w[2] ?? "flow") as BlockWire["kind"];
    if (!(WIRE_KINDS as readonly string[]).includes(kind)) throw new FieldBlockError(n, `"${kind}" is not a wire kind (${WIRE_KINDS.join(", ")})`);
    const from = w[1]!.trim();
    const box = boxes.find((o) => o.title === from);
    if (!byName.has(from) && !box) throw new FieldBlockError(n, `"${from}" is not a Tink or a box above this line`);
    if (!byName.has(w[3]!)) throw new FieldBlockError(n, `"${w[3]}" is not a Tink here`);
    if (from === w[3]) throw new FieldBlockError(n, "a wire needs two different ends");
    wires.push({ from: box ? box.id : from, to: w[3]!, kind, label: w[4] ?? "", author: w[5] ? `agent:${w[5]}` : "user", line: n });
  }
  return { cards, wires, boxes };
}

/** Where each Tink goes: a grid by `at`, else one row in order (or one column when narrow). */
export interface Placed { x: number; y: number }
export const GAP = 56;
/** The widest a row of Tinks gets before the next one starts (about the docs' reading column). */
export const ROW_MAX = 700;
const BOX_PAD = 22;
const BOX_HEAD = 34;

export function layoutBlock(
  block: FieldBlock,
  size: (c: BlockCard) => { w: number; h: number },
  narrow: boolean,
): { cards: Map<string, Placed & { w: number; h: number }>; boxes: Map<string, { x: number; y: number; w: number; h: number }>; width: number; height: number } {
  // Without `at`, Tinks go in rows in the order written, a new row when a row would pass ROW_MAX.
  let rowW = 0, col = 0, row = 0;
  const cells = block.cards.map((c, idx) => {
    const sz = size(c);
    if (!c.at && !narrow) {
      if (col > 0 && rowW + GAP + sz.w > ROW_MAX) { row++; col = 0; rowW = 0; }
      rowW += (col ? GAP : 0) + sz.w;
    }
    const at: [number, number] = narrow ? [0, 0] : (c.at ?? [col++, row]);
    return { c, col: at[0], row: at[1], idx, ...sz };
  });
  // Narrow: one column, in reading order (row, then column, then as written).
  if (narrow) cells.sort((a, b) => (a.c.at?.[1] ?? 0) - (b.c.at?.[1] ?? 0) || (a.c.at?.[0] ?? 0) - (b.c.at?.[0] ?? 0) || a.idx - b.idx);
  if (narrow) cells.forEach((x, k) => { x.row = k; });
  const boxed = new Set(block.boxes.flatMap((b) => b.members));
  const pad = (name: string) => (boxed.has(name) ? BOX_PAD : 0);
  const head = (name: string) => (boxed.has(name) ? BOX_HEAD : 0);
  const colW = new Map<number, number>();
  const rowH = new Map<number, number>();
  for (const x of cells) {
    colW.set(x.col, Math.max(colW.get(x.col) ?? 0, x.w + 2 * pad(x.c.name)));
    rowH.set(x.row, Math.max(rowH.get(x.row) ?? 0, x.h + 2 * pad(x.c.name) + head(x.c.name)));
  }
  const offs = (m: Map<number, number>) => {
    const o = new Map<number, number>();
    let at = 0;
    for (const k of [...m.keys()].sort((a, b) => a - b)) { o.set(k, at); at += m.get(k)! + GAP; }
    return { o, total: Math.max(0, at - GAP) };
  };
  const cx = offs(colW), ry = offs(rowH);
  const out = new Map<string, Placed & { w: number; h: number }>();
  for (const x of cells) {
    out.set(x.c.name, { x: cx.o.get(x.col)! + pad(x.c.name), y: ry.o.get(x.row)! + pad(x.c.name) + head(x.c.name), w: x.w, h: x.h });
  }
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const b of block.boxes) {
    const r = b.members.map((n) => out.get(n)!);
    const x0 = Math.min(...r.map((p) => p.x)) - BOX_PAD, y0 = Math.min(...r.map((p) => p.y)) - BOX_PAD - BOX_HEAD;
    const x1 = Math.max(...r.map((p) => p.x + p.w)) + BOX_PAD, y1 = Math.max(...r.map((p) => p.y + p.h)) + BOX_PAD;
    boxes.set(b.id, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  return { cards: out, boxes, width: cx.total, height: ry.total };
}

/** A rough height before anything is drawn (the build sizes the example's frame with it). */
export function guessHeight(c: BlockCard, w: number): number {
  const perLine = Math.max(18, Math.floor((w - 32) / 7.4));
  let rows = 0;
  const lines = c.text.split("\n");
  for (const l of lines) rows += /^\s*\|/.test(l) ? 1.4 : Math.max(1, Math.ceil(l.length / perLine));
  // A table is drawn as a table under a status line; a /compute or ? shows its answer under its words.
  const extra = /^\/(data|table|records|types|csv|sheet)\b/i.test(c.text) ? 40 : /^(\/compute|\?|\/if)\b/i.test(c.text) ? 46 : 0;
  return Math.round(Math.max(98, 52 + rows * 21 + extra));
}

/**
 * The block as a Field file (what parseFieldFile reads), placed with `layoutBlock`. `widthOf`
 * gives each Tink's drawn width (the canvas widens some kinds); heights are guesses here.
 */
export function blockToFieldFile(
  block: FieldBlock,
  opts: { name?: string; title?: string; widthOf: (c: BlockCard) => number; heightOf?: (c: BlockCard, w: number) => number; narrow?: boolean },
): { file: Record<string, unknown>; width: number; height: number } {
  const t = "2026-01-01T00:00:00.000Z";
  const sizes = new Map(block.cards.map((c) => {
    const w = opts.widthOf(c);
    return [c.name, { w, h: (opts.heightOf ?? guessHeight)(c, w) }];
  }));
  const lay = layoutBlock(block, (c) => sizes.get(c.name)!, Boolean(opts.narrow));
  const boxOf = (name: string) => block.boxes.find((b) => b.members.includes(name))?.id ?? null;
  const file = {
    version: 1,
    revision: 0,
    name: opts.name ?? "example",
    title: opts.title ?? "Example",
    updatedAt: t,
    camera: { x: 0, y: 0, zoom: 1 },
    cards: block.cards.map((c) => {
      const p = lay.cards.get(c.name)!;
      return {
        id: c.name, x: p.x, y: p.y, w: c.w ?? p.w, h: p.h, text: c.text, color: c.color, boxId: boxOf(c.name), locked: false,
        author: c.author, adoptedHash: c.adopted ? sha256(c.text) : null, status: "idle", lastOutput: null, lastRunAt: null,
        createdAt: t, updatedAt: t, meta: {},
      };
    }),
    boxes: block.boxes.map((b) => {
      const r = lay.boxes.get(b.id)!;
      return { id: b.id, title: b.title, ...r, color: "paper", locked: false, author: "user" };
    }),
    wires: block.wires.map((w, k) => ({
      id: `w${k + 1}-${w.from}-${w.to}`.slice(0, 60), fromId: w.from, toId: w.to, kind: w.kind, label: w.label, author: w.author, armedHash: null,
    })),
  };
  return { file, width: lay.width, height: lay.height };
}
