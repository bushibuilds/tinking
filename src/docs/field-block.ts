// The plain-text form of a docs example: a ```field block in docs/*.md. It is what a person
// would type into the Tinks, plus a few header lines, so it reads well on GitHub and to an AI:
//
//   # Friday film night
//   backdrop graphite
//   --- prices (neon, size 28, ink yellow)
//   /data
//   | item | qty |
//   | --- | --- |
//   | pens | 3 |
//   --- total (sage)
//   /compute sum qty
//   ---
//   prices -> total
//   draw amber: loop around total
//
// Before the first Tink, optional lines about the whole thought:
//   # <title>              the example's name (its own address and preview picture use it)
//   face                   the page shows the thought's face over it (its anchor, as the app's top bar does)
//   anchor <name>          the Tink chosen as the anchor (else the first: the oldest)
//   labels                 every wire's label shows (Show all labels in Wire settings)
//   backdrop <colour>      the thought's background, as Background in the thought's menu sets it:
//                          white, bone, fog, sky, sage, butter, rose, clay, blueprint, forest, graphite,
//                          black, or any #rrggbb
//
// `--- <name>` starts a Tink; everything up to the next `---` line is its text. Options may follow
// the name in brackets, separated by commas. Each is something a person can set in the app:
//   paper, sky, butter, sage, peach, lavender     the Tink's colour (Style → Colour)
//   classic, typewriter, strong, serif, neon, marker   its font (Style → Font)
//   behind solid | soft | outline                 a pill or an outline behind the words (Style → Behind)
//   ink <colour>                                  the words' colour (Style → Ink): ink, white, yellow, red,
//                                                 blue, green, purple, or any #rrggbb
//   size <n>                                      the words' size, as A− and A+ reach it: 10 to 24 in
//                                                 twos, then 28 to 96 in fours (14 is the usual size)
//   left, centre (or center), right               alignment (Style → Align)
//   shape pill | rounded | square | circle        a /button's shape; size s, m or l; fill <colour>
//   by <agent>, adopted                           written by an agent (a proposal), or adopted after
//   w <px>                                        its width (as dragging its edge sets it)
//   at <column> <row>, nudge <dx> <dy>            its place in the grid, and a nudge in pixels from there
//   file <name>                                   a picture (or file) of docs/art/ attached, as an upload is; the
//                                                 Tink's words go under it (its file's name alone: no frame)
//   link <page>                                   in the docs, a press on it opens that docs page (/docs/<page>/)
//   deep <thought>                                a deep Tink: the thought inside it is <thought>, below
//   from @<handle>/<thought>/<tink>               a re-tink of <tink> in the thought <thought> below
//   phone <column> <row>, phone w <px>,           on a phone (under 560 px): its place in a portrait grid,
//   phone size <n>                                its width and its size; without them a phone shows the
//                                                 Tinks in one column, in reading order, at full size
// A bare `---` ends the Tinks. After it, one wire, box or drawing a line:
//   a -> b                 a flow wire
//   a -yes-> b             a wire of another kind: flow, context, dep, yes, no, loop, watch
//   a -loop-> b "max:3"    a wire with a label
//   a -> b (by claude)     a wire an agent drew (not armed until a person arms it)
//   box Inputs: a, b       a box titled Inputs around Tinks a and b (a wire may start at Inputs);
//                          box Inputs: a, b (link box) makes a press on its title open that docs page
//   draw amber: loop around a      a drawing on the thought (the dock's Sketch): loop around, underline,
//   draw red: underline a          arrow from a to b, and star, heart, tick, cross or spark by a Tink;
//   draw blue: arrow from a to b   in one of Sketch's six pens: ink, blue, red, green, amber, purple
//   draw purple: heart by a, thick ("ink" is dark on light and light on dark); ", thin" or ", thick" for S or L
// More thoughts may follow, each after a line `=== <name>`, in the same form: the thought inside a deep
// Tink, or the one a re-tink came from. The page shows the first; the others are reached from it.
// Pure TypeScript, no Node: the docs build, the docs check and the live examples all read it.
import { CARD_COLORS, WIRE_KINDS } from "../constants.js";
import { sha256 } from "../engine/hash.js";
import { BUTTON_SHAPES, FIELD_BACKDROPS, TEXT_BGS, TEXT_PRESETS, cleanTextStyle, parseButton, type TextStyle } from "../types.js";

export interface BlockCard {
  name: string;
  text: string;
  color: (typeof CARD_COLORS)[number];
  author: "user" | `agent:${string}`;
  adopted: boolean;
  w?: number;
  at?: [number, number];
  nudge?: [number, number];
  style?: TextStyle;
  /** On a phone: its place in a portrait grid, its width and its size, where the automatic column will not do. */
  phone?: { at?: [number, number]; w?: number; size?: number };
  /** A deep Tink: the name of the thought inside it (one of the block's other thoughts). */
  deep?: string;
  /** In the docs, the page a press on it opens. */
  link?: string;
  /** A file of docs/art/ attached to it. */
  file?: string;
  /** A re-tink: where it came from (a Tink of one of the block's other thoughts). */
  from?: { handle: string; field: string; card: string };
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
  /** In the docs, the page a press on its title opens. */
  link?: string;
  members: string[];
  line: number;
}
export type InkShape = "loop" | "underline" | "arrow" | "star" | "heart" | "tick" | "cross" | "spark";
export interface BlockInk {
  color: string;
  shape: InkShape;
  /** The Tink it is drawn on or around; for an arrow, where it starts. */
  on: string;
  /** An arrow's end. */
  to?: string;
  width: number;
  line: number;
}
export interface FieldBlock {
  title?: string;
  backdrop?: string;
  /** Show the thought's face over it. */
  face?: boolean;
  /** Every wire's label shows. */
  labels?: boolean;
  /** The Tink chosen as the anchor. */
  anchor?: string;
  /** The block's other thoughts, by name (`=== <name>`). */
  inner?: Record<string, FieldBlock>;
  cards: BlockCard[];
  wires: BlockWire[];
  boxes: BlockBox[];
  inks: BlockInk[];
}

export class FieldBlockError extends Error {
  constructor(public readonly line: number, message: string) {
    super(`line ${line}: ${message}`);
  }
}

const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const AGENT = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const HEX = /^#[0-9a-f]{6}$/i;

/** The Ink row of Style, by the names its swatches have. */
export const INK_NAMES: Readonly<Record<string, string>> = {
  ink: "#141412", white: "#ffffff", yellow: "#facc15", red: "#dc2626", blue: "#2563eb", green: "#16a34a", purple: "#7c3aed",
};
/** The six pens of Sketch (the dock's Sketch, D), by name. "ink" is drawn dark on a light ground and light on a dark one. */
export const PEN_NAMES: Readonly<Record<string, string>> = {
  ink: "#1e1e1c", blue: "#2563eb", red: "#dc2626", green: "#16a34a", amber: "#d97706", purple: "#7c3aed",
};
/** Every size A− and A+ reach from the usual 14: steps of 2 up to 24, then of 4 up to 96. */
export const REACHABLE_SIZES: readonly number[] = [10, 12, 14, 16, 18, 20, 22, 24, ...Array.from({ length: 18 }, (_, i) => 28 + 4 * i)];
const BUTTON_SIZES: Readonly<Record<string, number>> = { s: 13, m: 16, l: 22 };

function colour(word: string, names: Readonly<Record<string, string>>): string | null {
  const w = word.toLowerCase();
  if (names[w]) return names[w]!;
  return HEX.test(w) ? w : null;
}

type Opts = Pick<BlockCard, "color" | "author" | "adopted" | "w" | "at" | "nudge" | "style" | "phone" | "deep" | "from" | "link" | "file">;
function options(raw: string, line: number, text: () => string): Opts {
  const out: Opts = { color: "paper", author: "user", adopted: false };
  const st: TextStyle = {};
  const isButton = () => Boolean(parseButton(text()));
  const bad = (part: string, why?: string): never => {
    throw new FieldBlockError(line, why ?? `unknown option "${part}" (a colour; a font: ${TEXT_PRESETS.join(", ")}; behind <solid|soft|outline>; ink <colour>; size <n>; left, centre, right; shape, fill; by <agent>; adopted; w <px>; at <column> <row>; nudge <dx> <dy>; phone <column> <row>, phone w <px>, phone size <n>)`);
  };
  for (const part of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const words = part.split(/\s+/);
    const [k, v] = [words[0]!.toLowerCase(), words[1]];
    if ((CARD_COLORS as readonly string[]).includes(part)) out.color = part as BlockCard["color"];
    else if ((TEXT_PRESETS as readonly string[]).includes(part)) st.preset = part as TextStyle["preset"];
    else if (k === "behind" && words.length === 2 && (TEXT_BGS as readonly string[]).includes(v!)) st.bg = v as TextStyle["bg"];
    else if (k === "ink" && words.length === 2) st.color = colour(v!, INK_NAMES) ?? bad(part, `"${v}" is not an ink (${Object.keys(INK_NAMES).join(", ")}, or #rrggbb)`);
    else if (k === "size" && words.length === 2) {
      if (/^[sml]$/i.test(v!)) st.size = BUTTON_SIZES[v!.toLowerCase()];
      else if (/^\d{2}$/.test(v!) && REACHABLE_SIZES.includes(Number(v))) st.size = Number(v);
      else bad(part, `size ${v} cannot be reached with A− and A+ (10 to 24 in twos, 28 to 96 in fours; s, m or l on a button)`);
    } else if (part === "left" || part === "right") st.align = part;
    else if (part === "centre" || part === "center") st.align = "center";
    else if (k === "shape" && words.length === 2 && (BUTTON_SHAPES as readonly string[]).includes(v!)) st.shape = v as TextStyle["shape"];
    else if (k === "fill" && words.length === 2) st.fill = colour(v!, INK_NAMES) ?? bad(part, `"${v}" is not a colour`);
    else if (k === "by" && words.length === 2 && AGENT.test(v!)) out.author = `agent:${v}`;
    else if (part === "adopted") out.adopted = true;
    else if (k === "w" && words.length === 2 && /^\d{2,4}$/.test(v!)) out.w = Number(v);
    else if (k === "at" && words.length === 3 && /^\d$/.test(v!) && /^\d$/.test(words[2]!)) out.at = [Number(v), Number(words[2])];
    else if (k === "phone" && words.length === 3 && /^\d$/.test(v!) && /^\d$/.test(words[2]!)) out.phone = { ...out.phone, at: [Number(v), Number(words[2])] };
    else if (k === "phone" && words.length === 3 && v === "w" && /^\d{2,3}$/.test(words[2]!)) out.phone = { ...out.phone, w: Number(words[2]) };
    else if (k === "phone" && words.length === 3 && v === "size" && REACHABLE_SIZES.includes(Number(words[2]))) out.phone = { ...out.phone, size: Number(words[2]) };
    else if (k === "deep" && words.length === 2 && NAME.test(v!)) out.deep = v;
    else if (k === "link" && words.length === 2 && NAME.test(v!)) out.link = v;
    else if (k === "file" && words.length === 2 && /^[a-z0-9-]+\.(svg|png|jpe?g|webp|gif)$/.test(v!)) out.file = v;
    else if (k === "from" && words.length === 2 && /^@[a-z0-9][a-z0-9-]{1,30}\/[a-z0-9][a-z0-9-]{0,39}\/[a-z0-9][a-z0-9-]{0,39}$/.test(v!)) {
      const [hh, ff, cc] = v!.slice(1).split("/");
      out.from = { handle: hh!, field: ff!, card: cc! };
    } else if (k === "nudge" && words.length === 3 && /^-?\d{1,3}$/.test(v!) && /^-?\d{1,3}$/.test(words[2]!)) out.nudge = [Number(v), Number(words[2])];
    else bad(part);
  }
  if (out.adopted && out.author === "user") throw new FieldBlockError(line, "adopted needs by <agent>: a person's own Tink needs no adopting");
  // Only what the app's Style offers this kind of Tink: a button has Shape, Fill and S M L; a Tink has Behind and A− A+.
  if (Object.keys(st).length) {
    const btn = isButton();
    if (!btn && (st.shape || st.fill)) throw new FieldBlockError(line, "shape and fill are a /button's (a Tink's Style has Behind and Ink instead)");
    if (btn && st.bg) throw new FieldBlockError(line, "a /button has no Behind (use fill)");
    if (btn && st.size && !Object.values(BUTTON_SIZES).includes(st.size)) throw new FieldBlockError(line, "a /button's size is s, m or l");
    if (!btn && st.size && !REACHABLE_SIZES.includes(st.size)) throw new FieldBlockError(line, "size s, m and l are a /button's");
    out.style = cleanTextStyle(st);
  }
  return out;
}

function inkLine(l: string, n: number, names: Set<string>): BlockInk {
  const m = /^draw ([a-z]+):\s*(.+?)\s*(?:,\s*(thick|thin))?$/i.exec(l);
  if (!m) throw new FieldBlockError(n, `expected "draw <pen>: <drawing>", got "${l}"`);
  const color = PEN_NAMES[m[1]!.toLowerCase()];
  if (!color) throw new FieldBlockError(n, `"${m[1]}" is not one of Sketch's pens (${Object.keys(PEN_NAMES).join(", ")})`);
  // Sketch's pen sizes: S, M (the usual), L.
  const width = m[3] === "thick" ? 8.5 : m[3] === "thin" ? 2.5 : 4.5;
  const what = m[2]!;
  const known = (t: string) => {
    if (!names.has(t)) throw new FieldBlockError(n, `"${t}" is not a Tink here`);
    return t;
  };
  let r: RegExpExecArray | null;
  if ((r = /^loop around ([a-z0-9-]+)$/.exec(what))) return { color, shape: "loop", on: known(r[1]!), width, line: n };
  if ((r = /^underline ([a-z0-9-]+)$/.exec(what))) return { color, shape: "underline", on: known(r[1]!), width, line: n };
  if ((r = /^arrow from ([a-z0-9-]+) to ([a-z0-9-]+)$/.exec(what))) {
    if (r[1] === r[2]) throw new FieldBlockError(n, "an arrow needs two different Tinks");
    return { color, shape: "arrow", on: known(r[1]!), to: known(r[2]!), width, line: n };
  }
  if ((r = /^(star|heart|tick|cross|spark) by ([a-z0-9-]+)$/.exec(what))) return { color, shape: r[1] as InkShape, on: known(r[2]!), width, line: n };
  throw new FieldBlockError(n, `unknown drawing "${what}" (loop around a, underline a, arrow from a to b, star|heart|tick|cross|spark by a)`);
}

export function parseFieldBlock(src: string): FieldBlock {
  const all = src.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const cut = all.findIndex((l) => /^=== /.test(l));
  const main = parseOne(cut < 0 ? all : all.slice(0, cut), 0);
  const inner: Record<string, FieldBlock> = {};
  if (cut >= 0) main.inner = inner;
  let at = cut < 0 ? all.length : cut;
  while (at < all.length) {
    const m = /^=== ([a-z0-9][a-z0-9-]{0,39})\s*$/.exec(all[at]!);
    if (!m) throw new FieldBlockError(at + 1, `expected "=== <name>" to start another thought, got "${all[at]}"`);
    let end = at + 1;
    while (end < all.length && !/^=== /.test(all[end]!)) end++;
    if (inner[m[1]!]) throw new FieldBlockError(at + 1, `two thoughts are named "${m[1]}"`);
    inner[m[1]!] = parseOne(all.slice(at + 1, end), at + 1);
    at = end;
  }
  // A deep Tink and a re-tink name a thought of this block (and a re-tink one of its Tinks).
  const every = [main, ...Object.values(inner)];
  for (const b of every) for (const c of b.cards) {
    if (c.deep && !inner[c.deep]) throw new FieldBlockError(c.line, `deep ${c.deep}: there is no "=== ${c.deep}" in this block`);
    if (c.from && !inner[c.from.field]?.cards.some((x) => x.name === c.from!.card)) throw new FieldBlockError(c.line, `from: "${c.from.field}" has no Tink "${c.from.card}" in this block`);
  }
  return main;
}

function parseOne(lines: string[], first: number): FieldBlock {
  if (first) {
    const b = parseOne(lines, 0);
    const shift = (n: number) => n + first;
    for (const c of b.cards) c.line = shift(c.line);
    for (const w of b.wires) w.line = shift(w.line);
    return b;
  }
  const cards: BlockCard[] = [];
  const wires: BlockWire[] = [];
  const boxes: BlockBox[] = [];
  const inks: BlockInk[] = [];
  const out: FieldBlock = { cards, wires, boxes, inks };
  let i = 0;
  // The thought's own lines: a title and a backdrop, before the first Tink.
  for (; i < lines.length; i++) {
    const l = lines[i]!.trim();
    if (!l) continue;
    let m: RegExpExecArray | null;
    if ((m = /^# (.+)$/.exec(l))) {
      if (out.title !== undefined) throw new FieldBlockError(i + 1, "two titles");
      out.title = m[1]!.trim();
    } else if (l === "face") {
      out.face = true;
    } else if (l === "labels") {
      out.labels = true;
    } else if ((m = /^anchor ([a-z0-9][a-z0-9-]*)$/.exec(l))) {
      out.anchor = m[1]!;
    } else if ((m = /^backdrop ([#a-z0-9]+)$/i.exec(l))) {
      const v = m[1]!.toLowerCase();
      const named = FIELD_BACKDROPS.find((b) => b.id === v);
      if (!named && !HEX.test(v)) throw new FieldBlockError(i + 1, `"${v}" is not a backdrop (${FIELD_BACKDROPS.map((b) => b.id).join(", ")}, or #rrggbb)`);
      out.backdrop = named ? named.color : v;
    } else break;
  }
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
    i++;
    const body: string[] = [];
    while (i < lines.length && !/^---(?: |\s*$)/.test(lines[i]!)) body.push(lines[i++]!);
    while (body.length && body[body.length - 1]!.trim() === "") body.pop();
    const text = body.join("\n");
    if (!text.trim()) throw new FieldBlockError(n, `Tink "${name}" has no text`);
    const opts = options(m[2] ?? "", n, () => text);
    cards.push({ name, text, ...opts, line: n });
  }
  if (!cards.length) throw new FieldBlockError(1, "no Tinks");
  const byName = new Set(cards.map((c) => c.name));
  if (out.anchor && !byName.has(out.anchor)) throw new FieldBlockError(1, `anchor ${out.anchor}: no Tink of that name`);
  for (; tail && i < lines.length; i++) {
    const n = i + 1;
    const l = lines[i]!.trim();
    if (!l) continue;
    if (/^draw /i.test(l)) {
      inks.push(inkLine(l, n, byName));
      continue;
    }
    const b = /^box (.+?):\s*(.+?)(?:\s+\(link ([a-z0-9][a-z0-9-]*)\))?$/.exec(l);
    if (b) {
      const title = b[1]!.trim();
      const members = b[2]!.split(",").map((s) => s.trim()).filter(Boolean);
      const blink = b[3];
      for (const x of members) if (!byName.has(x)) throw new FieldBlockError(n, `box "${title}" names "${x}", which is not a Tink here`);
      for (const x of members) if (boxes.some((o) => o.members.includes(x))) throw new FieldBlockError(n, `"${x}" is already in a box`);
      const id = `box-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || boxes.length + 1}`;
      if (boxes.some((o) => o.id === id || o.title === title)) throw new FieldBlockError(n, `two boxes are titled "${title}"`);
      boxes.push({ id, title, members, line: n, ...(blink ? { link: blink } : {}) });
      continue;
    }
    const w = /^(.+?) -(?:([a-z]+)-)?> ([a-z0-9][a-z0-9-]*)(?:\s+"([^"]*)")?(?:\s+\(by ([a-z0-9][a-z0-9._-]*)\))?$/.exec(l);
    if (!w) throw new FieldBlockError(n, `expected a wire "a -> b", a box "box Title: a, b" or a drawing "draw <pen>: ...", got "${l}"`);
    const kind = (w[2] ?? "flow") as BlockWire["kind"];
    if (!(WIRE_KINDS as readonly string[]).includes(kind)) throw new FieldBlockError(n, `"${kind}" is not a wire kind (${WIRE_KINDS.join(", ")})`);
    const from = w[1]!.trim();
    const box = boxes.find((o) => o.title === from);
    if (!byName.has(from) && !box) throw new FieldBlockError(n, `"${from}" is not a Tink or a box above this line`);
    if (!byName.has(w[3]!)) throw new FieldBlockError(n, `"${w[3]}" is not a Tink here`);
    if (from === w[3]) throw new FieldBlockError(n, "a wire needs two different ends");
    wires.push({ from: box ? box.id : from, to: w[3]!, kind, label: w[4] ?? "", author: w[5] ? `agent:${w[5]}` : "user", line: n });
  }
  return out;
}

/** Where each Tink goes: a grid by `at`, else one row in order (or one column when narrow). */
export interface Placed { x: number; y: number }
export const GAP = 56;
export { BOX_PAD, BOX_HEAD };
/** The widest a row of Tinks gets before the next one starts (about the docs' reading column). */
export const ROW_MAX = 700;
const BOX_PAD = 22;
const BOX_HEAD = 34;

export function layoutBlock(
  block: FieldBlock,
  size: (c: BlockCard) => { w: number; h: number },
  narrow: boolean,
): { cards: Map<string, Placed & { w: number; h: number }>; boxes: Map<string, { x: number; y: number; w: number; h: number }>; width: number; height: number; minX: number; minY: number } {
  // Without `at`, Tinks go in rows in the order written, a new row when a row would pass ROW_MAX.
  let rowW = 0, col = 0, row = 0;
  const cells = block.cards.map((c, idx) => {
    const sz = size(c);
    if (!c.at && !narrow) {
      if (col > 0 && rowW + GAP + sz.w > ROW_MAX) { row++; col = 0; rowW = 0; }
      rowW += (col ? GAP : 0) + sz.w;
    }
    const at: [number, number] = narrow ? (c.phone?.at ?? [0, 0]) : (c.at ?? [col++, row]);
    return { c, col: at[0], row: at[1], idx, ...sz };
  });
  // Narrow (a phone): the portrait grid the block states with `phone <column> <row>`; else one column, in
  // reading order (row, then column, then as written). Tinks the portrait grid leaves out go below it.
  if (narrow) {
    const stated = cells.filter((x) => x.c.phone?.at);
    const rest = cells.filter((x) => !x.c.phone?.at);
    rest.sort((a, b) => (a.c.at?.[1] ?? 0) - (b.c.at?.[1] ?? 0) || (a.c.at?.[0] ?? 0) - (b.c.at?.[0] ?? 0) || a.idx - b.idx);
    let next = stated.length ? Math.max(...stated.map((x) => x.row)) + 1 : 0;
    for (const x of rest) { x.col = 0; x.row = next++; }
  }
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
    // A nudge moves a Tink off its cell (the grid is a start; in the app every Tink sits where it is put).
    const [dx, dy] = narrow ? [0, 0] : (x.c.nudge ?? [0, 0]);
    out.set(x.c.name, { x: cx.o.get(x.col)! + pad(x.c.name) + dx, y: ry.o.get(x.row)! + pad(x.c.name) + head(x.c.name) + dy, w: x.w, h: x.h });
  }
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const b of block.boxes) {
    const r = b.members.map((n) => out.get(n)!);
    const x0 = Math.min(...r.map((p) => p.x)) - BOX_PAD, y0 = Math.min(...r.map((p) => p.y)) - BOX_PAD - BOX_HEAD;
    const x1 = Math.max(...r.map((p) => p.x + p.w)) + BOX_PAD, y1 = Math.max(...r.map((p) => p.y + p.h)) + BOX_PAD;
    boxes.set(b.id, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  // The extent of everything placed (nudges can reach left of or above the grid).
  const all = [...out.values(), ...boxes.values()];
  const minX = Math.min(0, ...all.map((r) => r.x)), minY = Math.min(0, ...all.map((r) => r.y));
  const maxX = Math.max(cx.total, ...all.map((r) => r.x + r.w)), maxY = Math.max(ry.total, ...all.map((r) => r.y + r.h));
  return { cards: out, boxes, width: maxX - minX, height: maxY - minY, minX, minY };
}

// ---------------------------------------------------------------- drawings
/** A picture of the docs' own (docs/art/<name>), attached as an upload would be; its asset id (docs-art-<name>) says where it lives. */
export function artAttachment(name: string): { assetId: string; name: string; mimeType: string; sizeBytes: number; kind: "image" } {
  const ext = name.split(".").pop()!.toLowerCase();
  const mime = ext === "svg" ? "image/svg+xml" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : `image/${ext}`;
  return { assetId: `docs-art-${name}`, name, mimeType: mime, sizeBytes: 0, kind: "image" };
}

/** A small steady random (the same drawing every time for the same line). */
function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
type Rect = { x: number; y: number; w: number; h: number };
const r1 = (n: number) => Math.round(n * 10) / 10;

/** The strokes of one drawing, as Draw stores them: [x0, y0, x1, y1, ...] in the thought's units. */
export function inkPaths(ink: BlockInk, at: (name: string) => Rect | undefined): number[][] {
  const a = at(ink.on);
  if (!a) return [];
  const rand = rng(`${ink.shape}|${ink.on}|${ink.to ?? ""}|${ink.line}`);
  const j = (n: number) => (rand() - 0.5) * n;
  const pts: number[][] = [];
  const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
  if (ink.shape === "loop") {
    // A hand's loop: a little more than once round, never quite closing on itself.
    const rx = a.w / 2 + 20, ry = a.h / 2 + 18, t0 = -2.2 + j(0.6), turn = Math.PI * 2 * 1.12, tilt = j(0.06);
    const p: number[] = [];
    for (let k = 0; k <= 46; k++) {
      const t = t0 + (turn * k) / 46;
      const wob = 1 + j(0.035) + 0.05 * (k / 46);
      const x = Math.cos(t) * rx * wob, y = Math.sin(t) * ry * wob;
      p.push(r1(cx + x * Math.cos(tilt) - y * Math.sin(tilt)), r1(cy + x * Math.sin(tilt) + y * Math.cos(tilt)));
    }
    pts.push(p);
  } else if (ink.shape === "underline") {
    const y = a.y + a.h + 9, x0 = a.x + 6, x1 = a.x + a.w - 6, p: number[] = [];
    for (let k = 0; k <= 12; k++) p.push(r1(x0 + ((x1 - x0) * k) / 12), r1(y + Math.sin(k / 12 * Math.PI) * 3 + j(2.5)));
    pts.push(p);
    // The flick back a hand gives at the end.
    pts.push([r1(x1 - 4), r1(y + 2), r1(x1 - (x1 - x0) * 0.45), r1(y + 10 + j(3)), r1(x0 + (x1 - x0) * 0.2), r1(y + 9 + j(3))]);
  } else if (ink.shape === "arrow") {
    const b = at(ink.to!);
    if (!b) return [];
    const bx = b.x + b.w / 2, by = b.y + b.h / 2;
    // From a's edge to b's edge, along the line between their centres.
    const edge = (r: Rect, fx: number, fy: number, tx: number, ty: number) => {
      const dx = tx - fx, dy = ty - fy;
      const s = Math.min(Math.abs((r.w / 2 + 14) / (dx || 1e-6)), Math.abs((r.h / 2 + 14) / (dy || 1e-6)));
      return [fx + dx * s, fy + dy * s] as const;
    };
    const [sx, sy] = edge(a, cx, cy, bx, by);
    const [ex, ey] = edge(b, bx, by, cx, cy);
    const mx = (sx + ex) / 2, my = (sy + ey) / 2, len = Math.hypot(ex - sx, ey - sy) || 1;
    const bend = len * (0.18 + j(0.08));
    const qx = mx + (-(ey - sy) / len) * bend, qy = my + ((ex - sx) / len) * bend;
    const p: number[] = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16, u = 1 - t;
      p.push(r1(u * u * sx + 2 * u * t * qx + t * t * ex + j(1.2)), r1(u * u * sy + 2 * u * t * qy + t * t * ey + j(1.2)));
    }
    pts.push(p);
    const ang = Math.atan2(ey - qy, ex - qx), head = 16;
    pts.push([r1(ex - head * Math.cos(ang - 0.5)), r1(ey - head * Math.sin(ang - 0.5)), r1(ex), r1(ey), r1(ex - head * Math.cos(ang + 0.5)), r1(ey - head * Math.sin(ang + 0.5))]);
  } else {
    // A small mark by the Tink's top right corner.
    const ox = a.x + a.w + 4, oy = a.y - 6, p: number[] = [];
    if (ink.shape === "star") {
      for (let k = 0; k <= 5; k++) {
        const t = -Math.PI / 2 + (k * 4 * Math.PI) / 5;
        p.push(r1(ox + Math.cos(t) * 17 + j(2)), r1(oy + Math.sin(t) * 17 + j(2)));
      }
      pts.push(p);
    } else if (ink.shape === "heart") {
      for (let k = 0; k <= 28; k++) {
        const t = (k / 28) * Math.PI * 2;
        p.push(r1(ox + 1.05 * 16 * Math.pow(Math.sin(t), 3) + j(1)), r1(oy - 1.05 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) + j(1)));
      }
      pts.push(p);
    } else if (ink.shape === "tick") {
      pts.push([r1(ox - 14), r1(oy + 2), r1(ox - 4 + j(2)), r1(oy + 13), r1(ox + 18 + j(3)), r1(oy - 16)]);
    } else if (ink.shape === "cross") {
      pts.push([r1(ox - 13), r1(oy - 13), r1(ox + 13 + j(3)), r1(oy + 13)]);
      pts.push([r1(ox + 13), r1(oy - 14), r1(ox - 12 + j(3)), r1(oy + 13)]);
    } else {
      for (const t of [-1.15, -0.45, 0.25]) pts.push([r1(ox + Math.cos(t) * 10), r1(oy + Math.sin(t) * 10), r1(ox + Math.cos(t) * (26 + j(5))), r1(oy + Math.sin(t) * (26 + j(5)))]);
    }
  }
  return pts;
}

/** Every drawing of the block as Draw's strokes, placed on the Tinks where they are. */
export function inkStrokes(block: FieldBlock, at: (name: string) => Rect | undefined): Array<{ id: string; c: string; w: number; pts: number[]; g: string }> {
  return block.inks.flatMap((ink, k) => inkPaths(ink, at).map((pts, s) => ({ id: `ink-${k + 1}-${s + 1}`, c: ink.color, w: ink.width, pts, g: `ink-${k + 1}` })));
}

/** A rough height before anything is drawn (the build sizes the example's frame with it). */
export function guessHeight(c: BlockCard, w: number): number {
  const size = c.style?.size ?? 13.5;
  const scale = size / 13.5;
  const perLine = Math.max(8, Math.floor((w - 32) / (7.4 * scale)));
  let rows = 0;
  const lines = c.text.split("\n");
  if (lines.length === 1 && /^https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg|avif)$/i.test(lines[0]!.trim())) return Math.round(w * 0.75);
  for (const l of lines) rows += /^\s*\|/.test(l) ? 1.4 : Math.max(1, Math.ceil(l.length / perLine));
  // A table is drawn as a table under a status line; a /compute or ? shows its answer under its words.
  const extra = /^\/(data|table|records|types|csv|sheet)\b/i.test(c.text) ? 40 : /^(\/compute|\?|\/if)\b/i.test(c.text) ? 46 : 0;
  return Math.round(Math.max(98, 52 + rows * 21 * scale + extra));
}

/**
 * The block as a Field file (what parseFieldFile reads), placed with `layoutBlock`. `widthOf`
 * gives each Tink's drawn width (the canvas widens some kinds); heights are guesses here, unless
 * `heightOf` knows them (the live example, after drawing).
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
  // On a phone a Tink may be set smaller (`phone size`), so its longest word fits the screen.
  const styleOf = (c: BlockCard): TextStyle | undefined => (opts.narrow && c.phone?.size ? { ...c.style, size: c.phone.size } : c.style);
  const boxOf = (name: string) => block.boxes.find((b) => b.members.includes(name))?.id ?? null;
  const strokes = inkStrokes(block, (n) => lay.cards.get(n));
  const file = {
    version: 1,
    revision: 0,
    name: opts.name ?? "example",
    title: opts.title ?? block.title ?? "Example",
    updatedAt: t,
    camera: { x: 0, y: 0, zoom: 1 },
    ...(block.backdrop ? { backdrop: { color: block.backdrop } } : {}),
    ...(block.anchor ? { anchorTinkId: block.anchor } : {}),
    cards: block.cards.map((c) => {
      const p = lay.cards.get(c.name)!;
      return {
        id: c.name, x: p.x, y: p.y, w: opts.narrow ? p.w : c.w ?? p.w, h: p.h, text: c.text, color: c.color, boxId: boxOf(c.name), locked: false,
        author: c.author, adoptedHash: c.adopted ? sha256(c.text) : null, status: "idle", lastOutput: null, lastRunAt: null,
        createdAt: t, updatedAt: t,
        meta: {
          ...(styleOf(c) ? { textStyle: styleOf(c) } : {}), ...(c.w || (opts.narrow && c.phone?.w) ? { userResized: true } : {}),
          ...(c.deep ? { deep: c.deep } : {}),
          ...(c.file ? { attachments: [artAttachment(c.file)] } : {}),
          ...(c.from ? { provenance: { originHandle: c.from.handle, originField: c.from.field, originCardId: c.from.card, forkedFromHandle: c.from.handle } } : {}),
        },
      };
    }),
    boxes: block.boxes.map((b) => {
      const r = lay.boxes.get(b.id)!;
      return { id: b.id, title: b.title, ...r, color: "paper", locked: false, author: "user" };
    }),
    wires: block.wires.map((w, k) => ({
      id: `w${k + 1}-${w.from}-${w.to}`.slice(0, 60), fromId: w.from, toId: w.to, kind: w.kind, label: w.label, author: w.author, armedHash: null,
    })),
    ...(strokes.length ? { strokes } : {}),
  };
  return { file, width: lay.width, height: lay.height };
}
