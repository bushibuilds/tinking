// An AI Tink holds the question. Its answer is laid on the Field as Tinks.
//
// The reply is Tink text: the plain text a Tink already is, with three marks between Tinks.
//   ---            the next Tink starts
//   === title      a box starts; the Tinks after it go inside (=== alone ends it)
//   <- ref: why    a line from that Tink into this one   } ref is the id of a Tink the AI was shown,
//   -> ref: why    a line from this Tink to that one     } or a number: the nth Tink of this reply
//   @ right of ref a place for this Tink: right of, left of, below or above another (ref as above, or
//   @ x,y          `question` for the Tink that asked), or a spot in the numbers of the Layout it was shown
//   @ ... w 480    (measured from the question's top-left corner). `w` makes it wider or narrower.
// A Tink with no place stands in the answer's column. Where a Tink stands is part of what the answer says.
// A line to a Tink that was already on the Field always starts at that Tink, whichever way it was written:
// the answer may lean on the person's Tinks, and never changes what one of them reads.
// A reply with none of these is one note. Nothing here can fail: what is not a mark is text.
//
// A Tink can be a picture the AI draws: an <svg>...</svg> in the reply is kept as a picture file and the
// Tink shows it, with any words beside it as the caption. A drawing that could do anything but draw
// (a script, a link out, another file) is not kept.
//
// Everything the reply makes is written as the agent, so what can run waits as a proposal,
// like anything else an agent writes. Run the same question again and what it made is replaced,
// except a Tink the person has edited or drawn a line to: that one is theirs. A follow-up is a new
// question: its answer is added, and the earlier answer stays.

import { randomUUID } from "./host.js"; // the host gives ids: Node here, the browser on the site
import { CARD_COLORS, DEFAULT_AGENT_W, DEFAULT_CARD_W, DEFAULT_TERM_W, WIRE_KINDS } from "../constants.js";
import type { AttachmentItem, Author, BatchOps, BoxBorder, Card, CardColor, FieldDocument, PutCardInput, WireKind } from "../types.js";
import { lastBreak, parseCard, trimEnds } from "./parser.js";
import { estimateVisualCardSize } from "./spatial.js";
import { safeDrawing } from "./drawing.js";

export { safeDrawing };

export interface AnswerLine { into: boolean; ref: string; label: string }
export type Side = "right" | "left" | "below" | "above";
export interface AnswerPlace { side?: Side; ref?: string; at?: [number, number]; w?: number }
export type AnswerLayout = "auto" | "flow" | "grid" | "layers" | "hub" | "timeline";
export interface AnswerTink {
  text: string;
  box: string | null;
  boxColor?: CardColor;
  boxBorder?: BoxBorder;
  alias?: string;
  color?: CardColor;
  hero?: boolean;
  layout?: AnswerLayout;
  lines: AnswerLine[];
  place?: AnswerPlace;
}

const MAX_TINKS = 36; // past this the rest stays together in the last Tink
const NEXT = /^\s*-{3,}\s*$/;
const VALID_COLORS = new Set<string>(CARD_COLORS);
const VALID_LAYOUTS = new Set<string>(["auto", "flow", "grid", "layers", "hub", "timeline"]);
const VALID_LINES = new Set(["solid", "dashed", "dotted", "none"]);
const VALID_WEIGHTS = new Set(["thin", "medium", "thick"]);
const VALID_CORNERS = new Set(["rounded", "square"]);
const VALID_FILLS = new Set(["off", "soft"]);
const cleanColor = (v?: string): CardColor | undefined => {
  const c = v?.trim().toLowerCase();
  return c && VALID_COLORS.has(c) ? (c as CardColor) : undefined;
};
// Supports `-> ref: label`, `-> ref "label"`, `<- ref: label`, `-> ref`
const LINE = /^(<-|->)\s*([A-Za-z0-9_-]+)(?:\s*(?::\s*(\S(?:.*\S)?)|"([^"]{1,80})"))?\s*$/;
const PLACE = /^@(?:\s*(right of|left of|below|under|above|over)\s+([A-Za-z0-9_-]+)|\s*(-?\d{1,6})\s*,\s*(-?\d{1,6}))?(?:\s*,)?(?:\s*w(?:\s*=)?\s*(\d{2,4}))?\s*$/i;

/** Parses optional `[id=foo color=sky role=hero layout=grid line=dashed fill=soft weight=medium corners=square]` attrs. */
function takeMetaBracket(s: string): { rest: string; alias?: string; color?: CardColor; hero?: boolean; layout?: AnswerLayout; border?: BoxBorder } {
  let alias: string | undefined;
  let color: CardColor | undefined;
  let hero = false;
  let layout: AnswerLayout | undefined;
  let border: BoxBorder | undefined;
  const setB = <K extends keyof BoxBorder>(k: K, v: BoxBorder[K]) => { (border ??= {})[k] = v; };
  const rest = s.replace(/\[([^\]]+)\]/g, (full, inner: string) => {
    let matched = false;
    for (const m of inner.matchAll(/\b(id|color|role|layout|line|weight|corners|fill)\s*[=:]\s*([A-Za-z0-9_-]+)/gi)) {
      const k = m[1]!.toLowerCase();
      const v = m[2]!.toLowerCase();
      if (k === "id") { alias = v; matched = true; }
      else if (k === "color") { const c = cleanColor(v); if (c) { color = c; matched = true; } }
      else if (k === "role" && v === "hero") { hero = true; matched = true; }
      else if (k === "layout" && VALID_LAYOUTS.has(v)) { layout = v as AnswerLayout; matched = true; }
      else if (k === "line" && VALID_LINES.has(v)) { setB("line", v as BoxBorder["line"]); matched = true; }
      else if (k === "weight" && VALID_WEIGHTS.has(v)) { setB("weight", v as BoxBorder["weight"]); matched = true; }
      else if (k === "corners" && VALID_CORNERS.has(v)) { setB("corners", v as BoxBorder["corners"]); matched = true; }
      else if (k === "fill" && VALID_FILLS.has(v)) { setB("fill", v as BoxBorder["fill"]); matched = true; }
    }
    return matched ? "" : full;
  }).replace(/\s+/g, " ").trim();
  return { rest, ...(alias ? { alias } : {}), ...(color ? { color } : {}), ...(hero ? { hero } : {}), ...(layout ? { layout } : {}), ...(border ? { border } : {}) };
}

/** The title of a box line, as /^={3,}\s*(.*?)\s*=*\s*$/ took it, or undefined for any other line. */
function boxTitle(raw: string): { title: string; color?: CardColor; border?: BoxBorder } | undefined {
  const n = /^={3,}/.exec(raw)?.[0].length;
  const rawTitle = n ? trimEnds(raw.slice(n).trimEnd(), "=", false).trim() : "\n";
  if (/[\n\r\u2028\u2029]/.test(rawTitle)) return undefined;
  const { rest, color, border } = takeMetaBracket(rawTitle);
  return { title: rest, ...(color ? { color } : {}), ...(border ? { border } : {}) };
}
const SIDES: Record<string, Side> = { "right of": "right", "left of": "left", below: "below", under: "below", above: "above", over: "above" };
export const QUESTION = "question"; // how a reply names the Tink that asked

/** The reply as Tinks. `known` says whether a word is the id of a Tink already on the Field. */
export function parseAnswer(reply: string, known: (id: string) => boolean = () => false): AnswerTink[] {
  const tinks: AnswerTink[] = [];
  let box: string | null = null;
  let boxColor: CardColor | undefined;
  let boxBorder: BoxBorder | undefined;
  let text: string[] = [];
  let lines: AnswerLine[] = [];
  let place: AnswerPlace | undefined;
  let alias: string | undefined;
  let color: CardColor | undefined;
  let hero = false;
  let docLayout: AnswerLayout | undefined;
  const close = () => {
    let body = text.join("\n").trim();
    if (body) {
      // Allow `[id=foo color=sky role=hero]` at the start of the Tink's first line.
      const nl = body.indexOf("\n");
      const first = nl === -1 ? body : body.slice(0, nl);
      if (/^\s*\[[^\]]*\b(?:id|color|role|layout)\s*[=:]/i.test(first)) {
        const meta = takeMetaBracket(first);
        if (meta.alias && !alias) alias = meta.alias;
        if (meta.color && !color) color = meta.color;
        if (meta.hero) hero = true;
        if (meta.layout && !docLayout) docLayout = meta.layout;
        body = (nl === -1 ? meta.rest : `${meta.rest}\n${body.slice(nl + 1)}`).trim();
      }
      if (body) {
        tinks.push({
          text: body,
          box,
          ...(boxColor ? { boxColor } : {}),
          ...(boxBorder ? { boxBorder } : {}),
          ...(alias ? { alias } : {}),
          ...(color ? { color } : {}),
          ...(hero ? { hero } : {}),
          ...(docLayout ? { layout: docLayout } : {}),
          lines,
          ...(place ? { place } : {}),
        });
      }
    }
    text = [];
    lines = [];
    place = undefined;
    alias = undefined;
    color = undefined;
    hero = false;
  };
  const rawLines: Array<{ tinkIdx: number; line: AnswerLine; raw: string }> = [];
  for (const raw of reply.replace(/\r\n?/g, "\n").split("\n")) {
    const standaloneLayout = /^\s*\[layout\s*[=:]\s*(auto|flow|grid|layers|hub|timeline)\]\s*$/i.exec(raw);
    if (standaloneLayout) { docLayout = standaloneLayout[1]!.toLowerCase() as AnswerLayout; continue; }
    if (tinks.length < MAX_TINKS - 1) {
      if (NEXT.test(raw)) { close(); continue; }
      const b = boxTitle(raw);
      if (b !== undefined) { close(); box = b.title || null; boxColor = b.color; boxBorder = b.border; continue; }
    }
    const l = LINE.exec(raw);
    if (l) {
      const ref = l[2]!;
      const label = (l[3] ?? l[4] ?? "").trim();
      if (/^\d+$/.test(ref) || known(ref)) {
        lines.push({ into: l[1] === "<-", ref, label });
        continue;
      }
      // Defer alias resolution until all tinks are parsed (supports forward references like `-> d1: queries`).
      rawLines.push({ tinkIdx: tinks.length, line: { into: l[1] === "<-", ref: ref.toLowerCase(), label }, raw });
      continue;
    }
    const p = PLACE.exec(raw);
    // A place is a place only when it says something: a side of something real, a spot, or a width.
    if (p && (p[1] || p[3] || p[5]) && (!p[1] || /^\d+$/.test(p[2]) || p[2].toLowerCase() === QUESTION || known(p[2]))) {
      place = {
        ...(place ?? {}),
        ...(p[1] ? { side: SIDES[p[1].toLowerCase()], ref: p[2].toLowerCase() === QUESTION ? QUESTION : p[2] } : {}),
        ...(p[3] ? { at: [+p[3], +p[4]] as [number, number] } : {}),
        ...(p[5] ? { w: Math.min(900, Math.max(160, +p[5])) } : {}),
      };
      continue;
    }
    // a width on a line of its own, under a place
    const wide = place ? /^w(?:\s*=)?\s*(\d{2,4})$/i.exec(raw.trim()) : null;
    if (wide) { place = { ...place, w: Math.min(900, Math.max(160, +wide[1])) }; continue; }
    text.push(raw);
  }
  close();
  const aliasSet = new Set(tinks.map((t) => t.alias).filter((a): a is string => Boolean(a)));
  for (const rl of rawLines) {
    const target = tinks[rl.tinkIdx];
    if (!target) continue;
    if (aliasSet.has(rl.line.ref)) {
      target.lines.push(rl.line);
    } else {
      // Not a real alias: keep as plain text on the Tink.
      target.text = `${target.text}\n${rl.raw}`.trim();
    }
  }
  if (tinks.length === 0 && box) tinks.push({ text: box, box: null, lines: [] });
  return tinks.map((t) => ({
    ...t,
    lines: t.lines.filter((l) => !/^\d+$/.test(l.ref) || (+l.ref >= 1 && +l.ref <= tinks.length)),
  }));
}

const MAX_DRAWINGS = 8;
const SVG = /(?:^[ \t]*```[\w-]*[ \t]*\n)?[ \t]*(<svg\b[\s\S]*?<\/svg>)[ \t]*(?:\n[ \t]*```[ \t]*$)?/imy;

/**
 * Takes the drawings out of a reply. Each is replaced by what `keep` returns for it (the words that show
 * the picture on a Tink), or by nothing when it is not kept.
 */
export function takeDrawings(reply: string, keep: (svg: string) => string | null): string {
  let n = 0;
  return eachDrawing(reply, (svg) => {
    const safe = n < MAX_DRAWINGS ? safeDrawing(svg) : null;
    const words = safe ? keep(safe) : null;
    if (words) n++;
    return words ?? "";
  });
}

/**
 * What `reply.replace(SVG, ...)` gave with SVG global: a drawing with the spaces around it and the code
 * fence it sits in, if any. That read a run of spaces again from each one, and an open <svg to the end
 * again from each, so SVG is tried only where a drawing can start: the line above, or the spaces before.
 */
function eachDrawing(reply: string, fn: (svg: string) => string): string {
  let out = "", from = 0, d: RegExpExecArray | null = null;
  for (let open = /<svg\b/gi, shut = /<\/svg>/gi, m; (m = open.exec(reply)); open.lastIndex = from) {
    shut.lastIndex = m.index;
    if (!shut.test(reply)) break;
    let s = m.index;
    while (s > from && /[ \t]/.test(reply[s - 1]!)) s--;
    for (const p of [from + lastBreak(reply.slice(from, s && s - 1)) + 1, s]) if (((SVG.lastIndex = p), (d = SVG.exec(reply)))) break;
    out += reply.slice(from, d!.index) + fn(d![1]!);
    from = SVG.lastIndex;
  }
  return out + reply.slice(from);
}

const widthOf = (text: string): number => {
  const kind = parseCard(text).kind;
  return kind === "agent" ? DEFAULT_AGENT_W : kind === "shell" ? DEFAULT_TERM_W : text.length > 320 ? 380 : DEFAULT_CARD_W;
};

/** What a line does is its label when the label is a kind of line; otherwise it only relates two Tinks. */
const kindOf = (label: string): { kind: WireKind; label: string } => {
  const word = label.trim().toLowerCase();
  return (WIRE_KINDS as readonly string[]).includes(word) ? { kind: word as WireKind, label: "" } : { kind: "context", label: label.trim() };
};

/**
 * The changes that lay `reply` on the Field as the answer of `asker`, or null when there is nothing to lay.
 * Positions are planned here: the answer stands in a column to the right of its question, read top to
 * bottom (a long one starts a second column), and a Tink that replaces an earlier answer takes that one's
 * place, so an answer you have arranged stays arranged.
 */
/** Height over width of a drawing, from its viewBox (or its width and height); 0.75 when it does not say. */
export function drawingRatio(svg: string): number {
  const head = /^<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
  const box = /\bviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(head);
  const w = box ? +box[1] : +(/\bwidth\s*=\s*["']([\d.]+)/.exec(head)?.[1] ?? 0), h = box ? +box[2] : +(/\bheight\s*=\s*["']([\d.]+)/.exec(head)?.[1] ?? 0);
  return w > 0 && h > 0 ? Math.min(3, Math.max(0.2, h / w)) : 0.75;
}

/**
 * True when an interactive `/ai` prompt (`meta.conjure`) should dissolve into its generated Tinks once it finishes:
 * it stays on the Field only when `[keep]`/`[pin]`/`[session=resume]` is set, or when wired into a reactive pipeline
 * (an incoming non-context wire like `flow`/`watch`/`loop`/`dep`/`yes`/`no`, or an outgoing wire to a non-answer Tink).
 */
export function shouldDissolveAi(doc: FieldDocument, card: Card): boolean {
  if (!card.meta?.conjure) return false;
  const parsed = parseCard(card.text);
  if (parsed.kind !== "agent") return false;
  const firstLine = (card.text.trimStart().split("\n")[0] ?? "").toLowerCase();
  const brackets = firstLine.match(/\[[^\]]*\]/g)?.join(" ") ?? "";
  if (/\b(?:keep|pin)\b/.test(brackets) || parsed.agentSpec?.sessionMode === "resume") return false;
  const byId = new Map(doc.cards.map((c) => [c.id, c]));
  for (const w of doc.wires) {
    if (w.toId === card.id && w.kind !== "context") return false;
    if (w.fromId === card.id) {
      const target = byId.get(w.toId);
      if (!target || target.meta?.sourceStepId !== card.id) return false;
    }
  }
  return true;
}

export function answerOps(
  doc: FieldDocument,
  asker: Card,
  reply: string,
  author: Author,
  shown?: ReadonlySet<string>,
  pictures: readonly AttachmentItem[] = [],
  ratios: Readonly<Record<string, number>> = {},
  opts?: { dissolve?: boolean },
): BatchOps | null {
  if (__SITE__) return null;
  // Lines reach only the Tinks it was shown (all of them when the caller does not say), so they stay within what it reads.
  const ids = new Set(doc.cards.map((c) => c.id));
  const tinks = parseAnswer(reply, (id) => ids.has(id) && id !== asker.id && (!shown || shown.has(id)));
  if (tinks.length === 0) return null;
  const dissolve = opts?.dissolve ?? false;

  // What this Tink made for this same question last time. The person's own are kept: edited, or with a line of theirs.
  const turn = parseCard(asker.text).turns?.length || 1;
  const all = doc.cards.filter((c) => c.meta?.sourceStepId === asker.id);
  const made = all.filter((c) => (c.meta?.sourceTurn ?? turn) === turn);
  const theirs = (c: Card) => c.author === "user" || doc.wires.some((w) => w.author === "user" && w.fromId !== asker.id && (w.fromId === c.id || w.toId === c.id));
  const gone = made.filter((c) => !theirs(c));
  const goneIds = new Set(gone.map((c) => c.id));
  const emptied = doc.boxes.filter((b) => b.author !== "user" && b.id !== asker.boxId && doc.cards.some((c) => c.boxId === b.id) && doc.cards.every((c) => c.boxId !== b.id || goneIds.has(c.id)));

  // If a /chat emits explicit `=== Box Title` groups, or any reply defines 2+ distinct Boxes, create real
  // side-by-side Boxes in a clean open region rather than flattening everything into the asker's parent box.
  const distinctBoxes = new Set(tinks.map((t) => t.box).filter((b): b is string => Boolean(b)));
  const isChatAsker = parseCard(asker.text).kind === "chat";
  const hasExplicitBoxes = tinks.length >= 2 && (distinctBoxes.size >= 2 || (isChatAsker && distinctBoxes.size >= 1));
  const inBox = hasExplicitBoxes ? null : (asker.boxId ?? null);
  const parentBox = asker.boxId ? doc.boxes.find((b) => b.id === asker.boxId) : undefined;
  const size = estimateVisualCardSize(asker);
  const top = hasExplicitBoxes && parentBox ? parentBox.y : asker.y;
  const tall = Math.max(1100, size.h);
  // When dissolving in-place, the conjured Tinks stand right where the prompt stood; otherwise in a clean open region to the right.
  const remainingCards = doc.cards.filter((c) => !goneIds.has(c.id) && (!dissolve || c.id !== asker.id));
  const beside = dissolve
    ? []
    : (hasExplicitBoxes
        ? [
            ...(parentBox ? [parentBox.x + parentBox.w + 96] : []),
            ...remainingCards
              .filter((c) => c.x >= asker.x && c.y < top + tall + 200 && c.y + estimateVisualCardSize(c).h > top - 120)
              .map((c) => c.x + estimateVisualCardSize(c).w + 96),
          ]
        : all
            .filter((c) => !goneIds.has(c.id) && c.x > asker.x && Math.abs(c.y - top) < 1200)
            .map((c) => c.x + estimateVisualCardSize(c).w + 56));
  let x = dissolve ? asker.x : Math.max(asker.x + size.w + 96, ...beside), y = top, colW = 0, openBox: string | null = null, openBoxId: string | null = null;
  const column = () => { if (y > top || colW) { x += colW + 64; y = top; colW = 0; } };

  const cards: PutCardInput[] = [], boxes: NonNullable<BatchOps["boxes"]> = [], newIds: string[] = [];
  const aliasToId = new Map<string, string>();
  // An answer of the same shape takes the places of the one it replaces. A different one is laid out afresh.
  const sameShape = !dissolve && gone.length === tinks.length && !pictures.length && gone.every((c) => !c.meta?.attachments?.length);
  // Where things are, for a Tink that asks to stand somewhere: what was already there, and what this answer has put down.
  type Rect = { x: number; y: number; w: number; h: number; boxId: string | null };
  const there: Rect[] = remainingCards.map((c) => { const s = estimateVisualCardSize(c); return { x: c.x, y: c.y, w: s.w, h: s.h, boxId: c.boxId ?? null }; });
  const rectOf = new Map<string, Rect>(remainingCards.map((c, i) => [c.id, there[i]]));
  const GAP = 40, hits = (r: Rect) => there.some((o) => r.x < o.x + o.w + 8 && o.x < r.x + r.w + 8 && r.y < o.y + o.h + 8 && o.y < r.y + r.h + 8);
  const placed = (t: AnswerTink, w: number, h: number): Rect | null => {
    const p = t.place; if (!p || (!p.side && !p.at)) return null;
    if (p.at) { // a spot, measured from the question's corner; moved down past anything it would cover
      const r: Rect = { x: asker.x + p.at[0], y: asker.y + p.at[1], w, h, boxId: inBox };
      for (let i = 0; i < 40 && hits(r); i++) r.y += 30;
      return r;
    }
    const ref = p.ref === QUESTION ? asker.id : /^\d+$/.test(p.ref!) ? newIds[+p.ref! - 1] : p.ref!, o = ref ? rectOf.get(ref) : undefined;
    if (!o) return null; // beside a Tink of this reply that is not down yet: it stands in the column
    const dx = p.side === "right" ? 1 : p.side === "left" ? -1 : 0, dy = p.side === "below" ? 1 : p.side === "above" ? -1 : 0;
    const r: Rect = { x: dx > 0 ? o.x + o.w + GAP : dx < 0 ? o.x - w - GAP : o.x, y: dy > 0 ? o.y + o.h + GAP : dy < 0 ? o.y - h - GAP : o.y, w, h, boxId: inBox ?? o.boxId };
    for (let i = 0; i < 60 && hits(r); i++) { r.x += dx * 40; r.y += dy * 40; } // further the same way, until it covers nothing
    return r;
  };
  const parsedAsker = parseCard(asker.text);
  const sourceModel = typeof asker.meta?.receipt?.model === "string" && asker.meta.receipt.model.trim() ? asker.meta.receipt.model.trim().slice(0, 80) : undefined;
  const rawPrompt = (parsedAsker.turns?.length ? parsedAsker.turns[parsedAsker.turns.length - 1] : parsedAsker.body || parsedAsker.title || "").trim();
  const sourcePrompt = rawPrompt ? rawPrompt.slice(0, 400) : undefined;

  const requestedLayout = tinks.find((t) => t.layout)?.layout ?? "auto";
  const useStructuredLayout = !inBox && tinks.length >= 2 && (hasExplicitBoxes || requestedLayout !== "auto");
  const layoutMode: Exclude<AnswerLayout, "auto"> =
    requestedLayout !== "auto"
      ? requestedLayout
      : distinctBoxes.size >= 4
        ? "grid"
        : "flow";

  if (!__SITE__ && useStructuredLayout) {
    const BOX_PAD_X = 30, BOX_PAD_TOP = 54, BOX_PAD_BOT = 30, CARD_GAP = 38;
    const BOX_GAP_X = layoutMode === "flow" ? 112 : 96, BOX_GAP_Y = 84;
    type Item = { idx: number; id: string; t: AnswerTink; w: number; h: number; pics: AttachmentItem[] };
    const items: Item[] = tinks.map((t, idx) => {
      const id = `card_${randomUUID().slice(0, 8)}`;
      const pics = pictures.filter((p) => t.text.includes(`[[file:assets/${p.assetId}]]`));
      const w = t.place?.w ?? (t.hero ? 460 : pics.length ? 320 : widthOf(t.text));
      const words = t.text.replace(/\[\[file:[^\][]*\]\]/g, "").trim();
      const h = pics.length
        ? pics.reduce((sum, p) => sum + Math.round(w * (ratios[p.assetId] ?? 0.75)), 0) + (words ? 70 + Math.ceil(words.length / 40) * 20 : 8)
        : estimateVisualCardSize({ ...asker, id, text: t.text, w, h: 0, lastOutput: null, meta: undefined }).h;
      newIds.push(id);
      if (t.alias) aliasToId.set(t.alias, id);
      return { idx, id, t, w, h, pics };
    });

    // Partition into unboxed intro/hero items and ordered Box groups.
    const freeItems: Item[] = [];
    const groupOrder: string[] = [];
    const groupMap = new Map<string, { title: string; color?: CardColor; border?: BoxBorder; items: Item[] }>();
    for (const it of items) {
      if (it.t.box) {
        let g = groupMap.get(it.t.box);
        if (!g) { g = { title: it.t.box, color: it.t.boxColor, border: it.t.boxBorder, items: [] }; groupMap.set(it.t.box, g); groupOrder.push(it.t.box); }
        else { if (!g.color && it.t.boxColor) g.color = it.t.boxColor; if (!g.border && it.t.boxBorder) g.border = it.t.boxBorder; }
        g.items.push(it);
      } else {
        freeItems.push(it);
      }
    }

    // 1-pass barycenter wire-crossing minimization across Boxes.
    if (groupOrder.length >= 2 && layoutMode !== "layers") {
      const idxByRef = new Map<string, number>();
      items.forEach((it, i) => { idxByRef.set(String(i + 1), i); if (it.t.alias) idxByRef.set(it.t.alias, i); });
      const neighbors = items.map(() => [] as number[]);
      items.forEach((it, i) => {
        for (const l of it.t.lines) {
          const j = idxByRef.get(l.ref.toLowerCase());
          if (j !== undefined && j !== i && items[j]!.t.box !== it.t.box) { neighbors[i]!.push(j); neighbors[j]!.push(i); }
        }
      });
      const rank = new Map<number, number>();
      groupOrder.forEach((name) => groupMap.get(name)!.items.forEach((it, pos) => rank.set(it.idx, pos)));
      for (const name of groupOrder.slice(1)) {
        const g = groupMap.get(name)!;
        if (g.items.length < 2) continue;
        g.items.sort((a, b) => {
          const avg = (it: Item) => {
            const ns = neighbors[it.idx]!;
            return ns.length ? ns.reduce((s, j) => s + (rank.get(j) ?? 0), 0) / ns.length : rank.get(it.idx) ?? 0;
          };
          return avg(a) - avg(b) || a.idx - b.idx;
        });
        g.items.forEach((it, pos) => rank.set(it.idx, pos));
      }
    }

    // Compute natural box sizes (vertical stack for flow/grid/hub/timeline, horizontal row for layers).
    const layBox = (g: { title: string; color?: CardColor; border?: BoxBorder; items: Item[] }) => {
      const horiz = layoutMode === "layers";
      const rel: Array<{ it: Item; rx: number; ry: number }> = [];
      let bw = 280, bh = 140;
      if (horiz) {
        const maxPerRow = 4;
        let cx = BOX_PAD_X, cy = BOX_PAD_TOP, rowH = 0, inRow = 0;
        for (const it of g.items) {
          if (inRow >= maxPerRow) { cx = BOX_PAD_X; cy += rowH + CARD_GAP; rowH = 0; inRow = 0; }
          rel.push({ it, rx: cx, ry: cy });
          cx += it.w + CARD_GAP;
          rowH = Math.max(rowH, it.h);
          bw = Math.max(bw, cx - CARD_GAP + BOX_PAD_X);
          bh = Math.max(bh, cy + rowH + BOX_PAD_BOT);
          inRow++;
        }
      } else {
        let cy = BOX_PAD_TOP;
        for (const it of g.items) {
          rel.push({ it, rx: BOX_PAD_X, ry: cy });
          cy += it.h + CARD_GAP;
          bw = Math.max(bw, it.w + BOX_PAD_X * 2);
          bh = Math.max(bh, cy - CARD_GAP + BOX_PAD_BOT);
        }
      }
      return { ...g, bw, bh, rel };
    };
    const laidBoxes = groupOrder.map((name) => layBox(groupMap.get(name)!));

    const emitCard = (it: Item, cx: number, cy: number, boxId: string | null) => {
      const meta = {
        sourceStepId: asker.id,
        sourceTurn: turn,
        ...(sourceModel ? { sourceModel } : {}),
        ...(sourcePrompt ? { sourcePrompt } : {}),
        ...(it.t.hero ? { role: "hero" as const } : {}),
        ...(it.pics.length ? { attachments: it.pics } : {}),
      };
      cards.push({ id: it.id, text: it.t.text, w: it.w, x: Math.round(cx), y: Math.round(cy), boxId, ...(it.t.color ? { color: it.t.color } : {}), author, meta });
      const r = { x: Math.round(cx), y: Math.round(cy), w: it.w, h: it.h, boxId };
      there.push(r);
      rectOf.set(it.id, r);
    };
    const emitBox = (lb: ReturnType<typeof layBox>, bx: number, by: number) => {
      const bid = `box_${randomUUID().slice(0, 8)}`;
      boxes.push({ id: bid, title: lb.title, ...(lb.color ? { color: lb.color } : {}), ...(lb.border ? { border: lb.border } : {}), x: Math.round(bx), y: Math.round(by), w: Math.round(lb.bw), h: Math.round(lb.bh), author });
      for (const { it, rx, ry } of lb.rel) emitCard(it, bx + rx, by + ry, bid);
    };

    const startX = x;
    let startY = top;
    if (layoutMode === "hub" && freeItems.length > 0 && laidBoxes.length > 0) {
      // Hub layout: left flank boxes | center hero card(s) | right flank boxes.
      const leftBoxes = laidBoxes.filter((_, i) => i % 2 === 0);
      const rightBoxes = laidBoxes.filter((_, i) => i % 2 === 1);
      const leftW = leftBoxes.length ? Math.max(...leftBoxes.map((b) => b.bw)) : 0;
      const centerW = Math.max(...freeItems.map((it) => it.w));
      const leftH = leftBoxes.reduce((s, b) => s + b.bh, 0) + Math.max(0, leftBoxes.length - 1) * BOX_GAP_Y;
      const rightH = rightBoxes.reduce((s, b) => s + b.bh, 0) + Math.max(0, rightBoxes.length - 1) * BOX_GAP_Y;
      const centerH = freeItems.reduce((s, it) => s + it.h, 0) + Math.max(0, freeItems.length - 1) * CARD_GAP;
      const totalH = Math.max(leftH, rightH, centerH);
      let ly = startY + Math.max(0, (totalH - leftH) / 2);
      for (const lb of leftBoxes) { emitBox(lb, startX, ly); ly += lb.bh + BOX_GAP_Y; }
      const cx = startX + (leftW ? leftW + BOX_GAP_X : 0);
      let cy = startY + Math.max(0, (totalH - centerH) / 2);
      for (const it of freeItems) { emitCard(it, cx + (centerW - it.w) / 2, cy, null); cy += it.h + CARD_GAP; }
      const rx = cx + centerW + BOX_GAP_X;
      let ry = startY + Math.max(0, (totalH - rightH) / 2);
      for (const lb of rightBoxes) { emitBox(lb, rx, ry); ry += lb.bh + BOX_GAP_Y; }
    } else {
      // Place any unboxed intro/hero cards cleanly above the boxes (or in a grid if there are no boxes).
      if (laidBoxes.length === 0) {
        const cols = layoutMode === "layers" ? 1 : layoutMode === "timeline" || layoutMode === "flow" ? freeItems.length : Math.min(3, Math.max(2, Math.ceil(Math.sqrt(freeItems.length))));
        let gx = startX, gy = startY, rowH = 0, col = 0;
        for (const it of freeItems) {
          if (col >= cols) { gx = startX; gy += rowH + CARD_GAP + 24; rowH = 0; col = 0; }
          emitCard(it, gx, gy, null);
          gx += it.w + 64;
          rowH = Math.max(rowH, it.h);
          col++;
        }
      } else {
        const cols = layoutMode === "layers" ? 1 : layoutMode === "grid" ? (laidBoxes.length === 4 ? 2 : 3) : laidBoxes.length;
        // Precompute total width of the first row so any hero card centers above it.
        const firstRowW = laidBoxes.slice(0, cols).reduce((s, b) => s + b.bw, 0) + Math.max(0, Math.min(cols, laidBoxes.length) - 1) * BOX_GAP_X;
        if (freeItems.length > 0) {
          const heroW = freeItems.reduce((s, it) => s + it.w, 0) + Math.max(0, freeItems.length - 1) * 40;
          let hx = startX + Math.max(0, (firstRowW - heroW) / 2);
          let maxHeroH = 0;
          for (const it of freeItems) { emitCard(it, hx, startY, null); hx += it.w + 40; maxHeroH = Math.max(maxHeroH, it.h); }
          startY += maxHeroH + 56;
        }
        let gx = startX, gy = startY, rowH = 0, col = 0;
        for (const lb of laidBoxes) {
          if (col >= cols) { gx = startX; gy += rowH + BOX_GAP_Y; rowH = 0; col = 0; }
          emitBox(lb, gx, gy);
          gx += lb.bw + BOX_GAP_X;
          rowH = Math.max(rowH, lb.bh);
          col++;
        }
      }
    }
  } else {
    tinks.forEach((t, k) => {
      const id = `card_${randomUUID().slice(0, 8)}`, was = sameShape && !t.place ? gone[k] : undefined;
      const pics = pictures.filter((p) => t.text.includes(`[[file:assets/${p.assetId}]]`));
      const w = t.place?.w ?? (t.hero ? 460 : pics.length ? 320 : widthOf(t.text));
      newIds.push(id);
      if (t.alias) aliasToId.set(t.alias, id);
      const meta = { sourceStepId: asker.id, sourceTurn: turn, ...(sourceModel ? { sourceModel } : {}), ...(sourcePrompt ? { sourcePrompt } : {}), ...(t.hero ? { role: "hero" as const } : {}), ...(pics.length ? { attachments: pics } : {}) };
      const base = { id, text: t.text, w, ...(t.color ? { color: t.color } : {}), author, meta };
      const wantBox = inBox || tinks.length < 2 ? null : t.box;
      if (was && !wantBox && (was.boxId ?? null) === inBox) { cards.push({ ...base, x: was.x, y: was.y, boxId: inBox }); return; }
      if (wantBox !== openBox) { // a box is a column of its own
        column(); openBox = wantBox; openBoxId = null;
        if (wantBox) { openBoxId = `box_${randomUUID().slice(0, 8)}`; boxes.push({ id: openBoxId, title: wantBox, ...(t.boxColor ? { color: t.boxColor } : {}), ...(t.boxBorder ? { border: t.boxBorder } : {}), x, y: top, author }); x += 26; y = top + 50; }
      }
      // A picture Tink is as tall as its pictures at the Tink's width, plus its caption.
      const words = t.text.replace(/\[\[file:[^\][]*\]\]/g, "").trim();
      const h = pics.length
        ? pics.reduce((sum, p) => sum + Math.round(w * (ratios[p.assetId] ?? 0.75)), 0) + (words ? 70 + Math.ceil(words.length / 40) * 20 : 8)
        : estimateVisualCardSize({ ...asker, id, text: t.text, w, h: 0, lastOutput: null, meta: undefined }).h;
      const spot = wantBox ? null : placed(t, w, h);
      if (spot) { cards.push({ ...base, x: spot.x, y: spot.y, boxId: spot.boxId }); there.push(spot); rectOf.set(id, spot); return; }
      if (y > top + (openBoxId ? 50 : 0) && y + h > top + tall) { const bx = openBoxId; column(); if (bx) y = top + 50; }
      cards.push({ ...base, x, y, boxId: openBoxId ?? inBox });
      { const r = { x, y, w, h, boxId: openBoxId ?? inBox }; there.push(r); rectOf.set(id, r); }
      y += h + 30; colW = Math.max(colW, w);
    });

    for (const b of boxes) {
      const inside = cards.filter((c) => c.boxId === b.id).map((c) => (c.id ? rectOf.get(c.id) : undefined)).filter((r): r is Rect => Boolean(r));
      if (inside.length > 0) {
        const bx = b.x ?? x;
        const by = b.y ?? top;
        const maxRight = Math.max(...inside.map((r) => r.x + r.w));
        const maxBottom = Math.max(...inside.map((r) => r.y + r.h));
        b.w = Math.max(280, maxRight - bx + 26);
        b.h = Math.max(140, maxBottom - by + 26);
      }
    }
  }

  const at = (ref: string) => (/^\d+$/.test(ref) ? newIds[+ref - 1] : aliasToId.get(ref.toLowerCase()) ?? ref);
  // One line shows where the answer came from, wherever its Tinks are moved to later. It only relates the two
  // (the question is the answer's background), so it starts nothing and there is nothing to adopt. An AI Tink
  // is passed over: a line into it would narrow what it reads to the question alone.
  const first = tinks.findIndex((t) => parseCard(t.text).kind !== "agent" && parseCard(t.text).kind !== "chat");
  const wires: NonNullable<BatchOps["wires"]> = dissolve || first < 0 ? [] : [{ fromId: asker.id, toId: newIds[first], kind: "context", label: "∴", author }];
  const seen = new Set<string>();
  if (dissolve && newIds.length > 0) {
    const dissolveTarget = newIds[first >= 0 ? first : 0];
    for (const w of doc.wires) {
      if (w.toId !== asker.id || w.fromId === asker.id || goneIds.has(w.fromId)) continue;
      const key = `${w.fromId}>${dissolveTarget}`;
      if (seen.has(key)) continue;
      seen.add(key);
      wires.push({ fromId: w.fromId, toId: dissolveTarget, kind: w.kind, label: w.label, author: w.author });
    }
  }
  tinks.forEach((t, k) => {
    for (const l of t.lines) {
      const other = at(l.ref), me = newIds[k];
      if (!other || other === me || goneIds.has(other)) continue;
      const [fromId, toId] = l.into || !newIds.includes(other) ? [other, me] : [me, other], key = `${fromId}>${toId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      wires.push({ fromId, toId, ...kindOf(l.label), author });
    }
  });

  return { deleteCardIds: [...goneIds], deleteBoxIds: emptied.map((b) => b.id), boxes, cards, wires, autoLayout: false, author };
}
