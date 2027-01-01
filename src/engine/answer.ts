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
import {
  cleanTextStyle,
  isDarkBackdrop,
  type AttachmentItem,
  type Author,
  type BatchOps,
  type BoxBorder,
  type Card,
  type CardColor,
  type CardMeta,
  type FieldDocument,
  type PutCardInput,
  type TextStyle,
  type WireKind,
} from "../types.js";
import { lastBreak, parseCard, trimEnds } from "./parser.js";
import { estimateVisualCardSize } from "./spatial.js";
import { safeDrawing } from "./drawing.js";

export { safeDrawing };

export interface AnswerLine { into: boolean; ref: string; label: string }
export type Side = "right" | "left" | "below" | "above";
export interface AnswerPlace { side?: Side; ref?: string; at?: [number, number]; w?: number; h?: number }
export type AnswerLayout = "auto" | "flow" | "grid" | "layers" | "hub" | "timeline" | "constellation" | "vignettes";
export interface AnswerTink {
  text: string;
  box: string | null;
  boxColor?: CardColor;
  boxBorder?: BoxBorder;
  alias?: string;
  color?: CardColor;
  hero?: boolean;
  layout?: AnswerLayout;
  textStyle?: TextStyle;
  frameless?: boolean;
  h?: number;
  lines: AnswerLine[];
  place?: AnswerPlace;
}

const MAX_TINKS = 36; // past this the rest stays together in the last Tink
const NEXT = /^\s*-{3,}\s*$/;
const VALID_COLORS = new Set<string>(CARD_COLORS);
const VALID_LAYOUTS = new Set<string>(["auto", "flow", "grid", "layers", "hub", "timeline", "constellation", "vignettes"]);
const VALID_LINES = new Set(["solid", "dashed", "dotted", "none"]);
const VALID_WEIGHTS = new Set(["thin", "medium", "thick"]);
const VALID_CORNERS = new Set(["rounded", "square"]);
const VALID_FILLS = new Set(["off", "soft"]);
const HEX6_RE = /^#[0-9a-f]{6}$/i;
const BROWSER_RE = /^\s*\/(?:browser|web)\s+https?:\/\/\S+/i;
const MODEL3D_RE = /\.(?:stl|glb|gltf|obj|3mf)$/i;
const DOC_RE = /\.(?:pdf|docx)$/i;
const VIGNETTE_PILL_COLORS = ["#2563eb", "#0d9488", "#7c3aed", "#d97706", "#db2777", "#16a34a"];

const cleanColor = (v?: string): CardColor | undefined => {
  const c = v?.trim().toLowerCase();
  return c && VALID_COLORS.has(c) ? (c as CardColor) : undefined;
};
// Supports `-> ref: label`, `-> ref "label"`, `<- ref: label`, `-> ref`
const LINE = /^(<-|->)\s*([A-Za-z0-9_-]+)(?:\s*(?::\s*(\S(?:.*\S)?)|"([^"]{1,80})"))?\s*$/;
const PLACE = /^@(?:\s*(right of|left of|below|under|above|over)\s+([A-Za-z0-9_-]+)|\s*(-?\d{1,6})\s*,\s*(-?\d{1,6}))?(?:\s*,)?(?:\s*w(?:\s*=)?\s*(\d{2,4}))?(?:\s*,)?(?:\s*h(?:\s*=)?\s*(\d{2,4}))?\s*$/i;

interface ParsedBracket {
  rest: string;
  alias?: string;
  color?: CardColor;
  hero?: boolean;
  layout?: AnswerLayout;
  border?: BoxBorder;
  w?: number;
  h?: number;
  textStyle?: TextStyle;
  frameless?: boolean;
}

/**
 * Parses optional `[id=foo color=sky role=hero layout=vignettes w=920 h=600 size=48 bg=solid fill=#2563eb ink=#ffffff frame=off]` attrs.
 */
function takeMetaBracket(s: string): ParsedBracket {
  let alias: string | undefined;
  let color: CardColor | undefined;
  let hero = false;
  let layout: AnswerLayout | undefined;
  let border: BoxBorder | undefined;
  let w: number | undefined;
  let h: number | undefined;
  let rawStyle: Record<string, unknown> | undefined;
  let frameless: boolean | undefined;
  const setB = <K extends keyof BoxBorder>(k: K, v: BoxBorder[K]) => { (border ??= {})[k] = v; };
  const setS = (k: string, v: unknown) => { (rawStyle ??= {})[k] = v; };
  const rest = s.replace(/\[([^\]]+)\]/g, (full, inner: string) => {
    let matched = false;
    for (const m of inner.matchAll(
      /\b(id|color|role|layout|line|weight|corners|fill|w|h|size|bg|ink|font|italic|align|preset|shape|frame)\s*[=:]\s*(#[0-9a-fA-F]{6}|[A-Za-z0-9_-]+)/gi,
    )) {
      const k = m[1]!.toLowerCase();
      const rawV = m[2]!;
      const v = rawV.toLowerCase();
      if (k === "id") { alias = v; matched = true; }
      else if (k === "color") {
        if (HEX6_RE.test(rawV)) { setS("color", v); matched = true; }
        else { const c = cleanColor(v); if (c) { color = c; matched = true; } }
      }
      else if (k === "ink" && HEX6_RE.test(rawV)) { setS("color", v); matched = true; }
      else if (k === "role" && v === "hero") { hero = true; matched = true; }
      else if (k === "layout" && VALID_LAYOUTS.has(v)) { layout = v as AnswerLayout; matched = true; }
      else if (k === "line" && VALID_LINES.has(v)) { setB("line", v as BoxBorder["line"]); matched = true; }
      else if (k === "weight") {
        if (VALID_WEIGHTS.has(v)) { setB("weight", v as BoxBorder["weight"]); matched = true; }
        else if (v === "bold" || v === "normal") { setS("weight", v); matched = true; }
      }
      else if (k === "corners" && VALID_CORNERS.has(v)) { setB("corners", v as BoxBorder["corners"]); matched = true; }
      else if (k === "fill") {
        if (HEX6_RE.test(rawV)) { setS("fill", v); matched = true; }
        else if (VALID_FILLS.has(v)) { setB("fill", v as BoxBorder["fill"]); matched = true; }
      }
      else if (k === "w" && /^\d{2,4}$/.test(v)) { w = Math.min(1600, Math.max(160, +v)); matched = true; }
      else if (k === "h" && /^\d{2,4}$/.test(v)) { h = Math.min(1400, Math.max(64, +v)); matched = true; }
      else if (k === "size" && /^\d{2,3}$/.test(v)) { setS("size", +v); matched = true; }
      else if (k === "bg") { setS("bg", v); matched = true; }
      else if (k === "font") { setS("font", v); matched = true; }
      else if (k === "italic") { setS("italic", v === "true" || v === "1" || v === "yes"); matched = true; }
      else if (k === "align") { setS("align", v); matched = true; }
      else if (k === "preset") { setS("preset", v); matched = true; }
      else if (k === "shape") { setS("shape", v); matched = true; }
      else if (k === "frame") {
        if (v === "off" || v === "frameless" || v === "none") { frameless = true; matched = true; }
        else if (v === "card" || v === "on") { frameless = false; matched = true; }
      }
    }
    return matched ? "" : full;
  }).replace(/\s+/g, " ").trim();
  const textStyle = rawStyle ? cleanTextStyle(rawStyle) : undefined;
  return {
    rest,
    ...(alias ? { alias } : {}),
    ...(color ? { color } : {}),
    ...(hero ? { hero } : {}),
    ...(layout ? { layout } : {}),
    ...(border ? { border } : {}),
    ...(w !== undefined ? { w } : {}),
    ...(h !== undefined ? { h } : {}),
    ...(textStyle ? { textStyle } : {}),
    ...(frameless !== undefined ? { frameless } : {}),
  };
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
  let textStyle: TextStyle | undefined;
  let frameless: boolean | undefined;
  let explicitH: number | undefined;
  const close = () => {
    let body = text.join("\n").trim();
    if (body) {
      // Allow `[id=foo color=sky role=hero size=48 bg=solid fill=#2563eb w=920 h=600]` at the start of the Tink's first line.
      const nl = body.indexOf("\n");
      const first = nl === -1 ? body : body.slice(0, nl);
      if (/^\s*\[[^\]]*\b(?:id|color|role|layout|w|h|size|bg|fill|ink|font|weight|italic|align|preset|shape|frame)\s*[=:]/i.test(first)) {
        const meta = takeMetaBracket(first);
        if (meta.alias && !alias) alias = meta.alias;
        if (meta.color && !color) color = meta.color;
        if (meta.hero) hero = true;
        if (meta.layout && !docLayout) docLayout = meta.layout;
        if (meta.textStyle) textStyle = { ...(textStyle ?? {}), ...meta.textStyle };
        if (meta.frameless !== undefined) frameless = meta.frameless;
        if (meta.w !== undefined) place = { ...(place ?? {}), w: meta.w };
        if (meta.h !== undefined) explicitH = meta.h;
        let firstRest = meta.rest;
        // Support `[size=56 ...] @ 128,-5831` or `[id=x] <- card_y: why` on the same first line.
        const trailingPlace = PLACE.exec(firstRest);
        if (trailingPlace && (trailingPlace[1] || trailingPlace[3] || trailingPlace[5] || trailingPlace[6])) {
          const wVal = trailingPlace[5] ? Math.min(900, Math.max(160, +trailingPlace[5])) : undefined;
          const hVal = trailingPlace[6] ? Math.min(1400, Math.max(64, +trailingPlace[6])) : undefined;
          if (!trailingPlace[1] || /^\d+$/.test(trailingPlace[2]!) || trailingPlace[2]!.toLowerCase() === QUESTION || known(trailingPlace[2]!)) {
            place = {
              ...(place ?? {}),
              ...(trailingPlace[1] ? { side: SIDES[trailingPlace[1].toLowerCase()], ref: trailingPlace[2]!.toLowerCase() === QUESTION ? QUESTION : trailingPlace[2] } : {}),
              ...(trailingPlace[3] ? { at: [+trailingPlace[3], +trailingPlace[4]!] as [number, number] } : {}),
              ...(wVal !== undefined ? { w: wVal } : {}),
              ...(hVal !== undefined ? { h: hVal } : {}),
            };
            if (hVal !== undefined && explicitH === undefined) explicitH = hVal;
          } else {
            deferredPlaces.push({
              tinkIdx: tinks.length,
              side: SIDES[trailingPlace[1].toLowerCase()]!,
              ref: trailingPlace[2]!.toLowerCase(),
              ...(wVal !== undefined ? { w: wVal } : {}),
              ...(hVal !== undefined ? { h: hVal } : {}),
              raw: firstRest,
            });
          }
          firstRest = "";
        } else {
          const trailingLine = LINE.exec(firstRest);
          if (trailingLine) {
            const ref = trailingLine[2]!;
            const label = (trailingLine[3] ?? trailingLine[4] ?? "").trim();
            if (/^\d+$/.test(ref) || known(ref)) {
              lines.push({ into: trailingLine[1] === "<-", ref, label });
            } else {
              rawLines.push({ tinkIdx: tinks.length, line: { into: trailingLine[1] === "<-", ref: ref.toLowerCase(), label }, raw: firstRest });
            }
            firstRest = "";
          }
        }
        body = (nl === -1 ? firstRest : firstRest ? `${firstRest}\n${body.slice(nl + 1)}` : body.slice(nl + 1)).trim();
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
          ...(textStyle ? { textStyle } : {}),
          ...(frameless !== undefined ? { frameless } : {}),
          ...(explicitH !== undefined ? { h: explicitH } : {}),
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
    textStyle = undefined;
    frameless = undefined;
    explicitH = undefined;
  };
  const rawLines: Array<{ tinkIdx: number; line: AnswerLine; raw: string }> = [];
  const deferredPlaces: Array<{ tinkIdx: number; side: Side; ref: string; w?: number; h?: number; raw: string }> = [];
  for (const raw of reply.replace(/\r\n?/g, "\n").split("\n")) {
    const standaloneLayout = /^\s*\[layout\s*[=:]\s*(auto|flow|grid|layers|hub|timeline|constellation|vignettes)\]\s*$/i.exec(raw);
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
    // A place is a place only when it says something: a side of something real, a spot, or a width/height.
    if (p && (p[1] || p[3] || p[5] || p[6])) {
      const wVal = p[5] ? Math.min(900, Math.max(160, +p[5])) : undefined;
      const hVal = p[6] ? Math.min(1400, Math.max(64, +p[6])) : undefined;
      if (!p[1] || /^\d+$/.test(p[2]!) || p[2]!.toLowerCase() === QUESTION || known(p[2]!)) {
        place = {
          ...(place ?? {}),
          ...(p[1] ? { side: SIDES[p[1].toLowerCase()], ref: p[2]!.toLowerCase() === QUESTION ? QUESTION : p[2] } : {}),
          ...(p[3] ? { at: [+p[3], +p[4]!] as [number, number] } : {}),
          ...(wVal !== undefined ? { w: wVal } : {}),
          ...(hVal !== undefined ? { h: hVal } : {}),
        };
        if (hVal !== undefined) explicitH = hVal;
        continue;
      }
      // Defer alias target in `@ right of hero` until all tinks are parsed.
      deferredPlaces.push({
        tinkIdx: tinks.length,
        side: SIDES[p[1].toLowerCase()]!,
        ref: p[2]!.toLowerCase(),
        ...(wVal !== undefined ? { w: wVal } : {}),
        ...(hVal !== undefined ? { h: hVal } : {}),
        raw,
      });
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
  for (const dp of deferredPlaces) {
    const target = tinks[dp.tinkIdx];
    if (!target) continue;
    if (aliasSet.has(dp.ref)) {
      target.place = {
        ...(target.place ?? {}),
        side: dp.side,
        ref: dp.ref,
        ...(dp.w !== undefined ? { w: dp.w } : {}),
        ...(dp.h !== undefined ? { h: dp.h } : {}),
      };
      if (dp.h !== undefined && target.h === undefined) target.h = dp.h;
    } else {
      target.text = `${target.text}\n${dp.raw}`.trim();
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

/** Computes natural human-grade width, height, and presentation metadata for a generated Tink. */
function naturalSizeOf(
  t: AnswerTink,
  asker: Card,
  id: string,
  atts: readonly AttachmentItem[],
  ratios: Readonly<Record<string, number>>,
): {
  w: number;
  h: number;
  userResized?: true;
  userResizedH?: true;
  imageCardMode?: "frameless" | "card";
} {
  const explicitW = t.place?.w;
  const explicitH = t.h ?? t.place?.h;
  const hasBrowser = BROWSER_RE.test(t.text);
  const hasModel3d = atts.some((a) => a.kind === "model3d" || MODEL3D_RE.test(a.name));
  const hasDoc = atts.some((a) => a.kind === "document" || DOC_RE.test(a.name));
  const images = atts.filter((a) => a.kind === "image");
  const hasRasterImg = images.some((a) => a.mimeType !== "image/svg+xml");
  const hasSvgOnly = images.length > 0 && !hasRasterImg;
  const words = t.text.replace(/\[\[file:[^\][]*\]\]/g, "").trim();

  if (hasBrowser) {
    const w = explicitW ? Math.min(1500, Math.max(480, explicitW)) : 920;
    const h = explicitH ? Math.min(1100, Math.max(360, explicitH)) : 600;
    return { w, h, userResized: true, userResizedH: true };
  }
  if (hasModel3d) {
    const w = explicitW ?? 300;
    const h = explicitH ?? (words ? 290 : 250);
    return {
      w,
      h,
      userResized: true,
      userResizedH: true,
      imageCardMode: t.frameless === false ? "card" : "frameless",
    };
  }
  if (hasDoc) {
    const w = explicitW ?? 660;
    const h = explicitH ?? 760;
    return { w, h, userResized: true, userResizedH: true };
  }
  if (images.length > 0) {
    const defaultW = hasRasterImg ? (t.hero ? 640 : 520) : 320;
    const w = explicitW ?? defaultW;
    const imgH = images.reduce((sum, p) => sum + Math.round(w * (ratios[p.assetId] ?? (hasRasterImg ? 0.72 : 0.75))), 0);
    const h = explicitH ?? imgH + (words ? 70 + Math.ceil(words.length / 40) * 20 : 8);
    return {
      w,
      h,
      ...(explicitW || hasRasterImg ? { userResized: true as const } : {}),
      ...(explicitH ? { userResizedH: true as const } : {}),
      ...(t.frameless !== undefined
        ? { imageCardMode: t.frameless ? "frameless" : "card" }
        : hasRasterImg && !words
          ? { imageCardMode: "frameless" }
          : {}),
    };
  }
  if (t.textStyle?.size && t.textStyle.size >= 36) {
    const textLines = t.text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const longest = Math.max(...textLines.map((l) => l.length), 8);
    const estW = Math.min(1100, Math.max(360, Math.round(longest * t.textStyle.size * 0.62 + 84)));
    const w = explicitW ?? estW;
    const wrapped = Math.max(textLines.length, Math.ceil((longest * t.textStyle.size * 0.6) / Math.max(240, w - 64)));
    const estH = Math.max(Math.round(t.textStyle.size * 1.55 + 36), wrapped * Math.round(t.textStyle.size * 1.25) + 44);
    const h = explicitH ?? estH;
    return { w, h, userResized: true, ...(explicitH ? { userResizedH: true as const } : {}) };
  }
  const w = explicitW ?? (t.hero ? 460 : widthOf(t.text));
  const h =
    explicitH ??
    estimateVisualCardSize({ ...asker, id, text: t.text, w, h: 0, lastOutput: null, meta: t.textStyle ? { textStyle: t.textStyle } : undefined }).h;
  return {
    w,
    h,
    ...(explicitW ? { userResized: true as const } : {}),
    ...(explicitH ? { userResizedH: true as const } : {}),
    ...(t.frameless !== undefined ? { imageCardMode: t.frameless ? "frameless" : "card" } : {}),
  };
}

const META_SLOP_RE =
  /^(?:i(?:'ve| have| will| am| can't| cannot)|here(?:'s| is| are) (?:the |a |your |an )|below (?:is|are)|done[!.]|sure[,!.]|let me |i reorganized|i laid out|i arranged|i updated)/i;

function isMetaNarrationTink(t: AnswerTink, atts: readonly AttachmentItem[]): boolean {
  if (t.box || t.hero || t.textStyle || atts.length > 0 || t.lines.length > 0 || t.place?.at || t.place?.side) return false;
  if (BROWSER_RE.test(t.text)) return false;
  const trimmed = t.text.trim();
  return trimmed.length > 0 && trimmed.length <= 380 && META_SLOP_RE.test(trimmed);
}

export function answerOps(
  doc: FieldDocument,
  asker: Card,
  reply: string,
  author: Author,
  shown?: ReadonlySet<string>,
  pictures: readonly AttachmentItem[] = [],
  ratios: Readonly<Record<string, number>> = {},
  opts?: { dissolve?: boolean; extraAttachments?: ReadonlyMap<string, AttachmentItem>; keepCardIds?: ReadonlySet<string> },
): BatchOps | null {
  if (__SITE__) return null;
  // Lines reach only the Tinks it was shown (all of them when the caller does not say), so they stay within what it reads.
  const ids = new Set(doc.cards.map((c) => c.id));
  let tinks = parseAnswer(reply, (id) => ids.has(id) && id !== asker.id && (!shown || shown.has(id)));
  if (tinks.length === 0) return null;
  const dissolve = opts?.dissolve ?? false;

  // Build lookup of all attachments available to this answer (drawings + ingested local files).
  const allAtts = new Map<string, AttachmentItem>();
  for (const p of pictures) allAtts.set(p.assetId, p);
  if (opts?.extraAttachments) {
    for (const [k, v] of opts.extraAttachments) allAtts.set(k, v);
  }
  const attsFor = (text: string): AttachmentItem[] => {
    const out: AttachmentItem[] = [];
    const seenIds = new Set<string>();
    for (const m of text.matchAll(/\[\[file:assets\/([^\]]+)\]\]/g)) {
      const aid = m[1]!;
      if (seenIds.has(aid)) continue;
      const item = allAtts.get(aid);
      if (item) {
        seenIds.add(aid);
        out.push(item);
      }
    }
    return out;
  };

  // Strip pure leading meta-narration sticky notes when there are real content cards following and nothing refs card "1".
  if (tinks.length >= 2 && isMetaNarrationTink(tinks[0]!, attsFor(tinks[0]!.text))) {
    const hasNumericRef = tinks.some(
      (t) =>
        t.lines.some((l) => /^\d+$/.test(l.ref)) ||
        (t.place?.ref !== undefined && /^\d+$/.test(t.place.ref)),
    );
    if (!hasNumericRef) {
      const layoutCarry = tinks[0]!.layout;
      tinks = tinks.slice(1);
      if (layoutCarry && !tinks[0]!.layout) tinks[0] = { ...tinks[0]!, layout: layoutCarry };
    }
  }

  const parsedAsker = parseCard(asker.text);
  const sourceModel = typeof asker.meta?.receipt?.model === "string" && asker.meta.receipt.model.trim() ? asker.meta.receipt.model.trim().slice(0, 80) : undefined;
  const rawPrompt = (parsedAsker.turns?.length ? parsedAsker.turns[parsedAsker.turns.length - 1] : parsedAsker.body || parsedAsker.title || "").trim();
  const sourcePrompt = rawPrompt ? rawPrompt.slice(0, 400) : undefined;

  // What this Tink made for this same question last time. The person's own are kept: edited, or with a line of theirs.
  const turn = parsedAsker.turns?.length || 1;
  const all = doc.cards.filter(
    (c) =>
      c.meta?.sourceStepId === asker.id ||
      (!c.meta?.sourceStepId && c.author !== "user" && sourcePrompt && c.meta?.sourcePrompt === sourcePrompt),
  );
  const made = all.filter((c) => (c.meta?.sourceTurn ?? turn) === turn);
  const theirs = (c: Card) =>
    c.author === "user" ||
    Boolean(opts?.keepCardIds?.has(c.id)) ||
    doc.wires.some((w) => w.author === "user" && w.fromId !== asker.id && (w.fromId === c.id || w.toId === c.id));
  const gone = made.filter((c) => !theirs(c));
  const goneIds = new Set(gone.map((c) => c.id));
  const emptied = doc.boxes.filter((b) => b.author !== "user" && b.id !== asker.boxId && doc.cards.some((c) => c.boxId === b.id) && doc.cards.every((c) => c.boxId !== b.id || goneIds.has(c.id)));
  const emptiedIds = new Set(emptied.map((b) => b.id));

  // If a /chat emits explicit `=== Box Title` groups, or any reply defines 2+ distinct Boxes, create real
  // side-by-side Boxes in a clean open region rather than flattening everything into the asker's parent box.
  const distinctBoxes = new Set(tinks.map((t) => t.box).filter((b): b is string => Boolean(b)));
  const isChatAsker = parsedAsker.kind === "chat";
  const requestedLayout = tinks.find((t) => t.layout)?.layout ?? "auto";
  const hasExplicitBoxes = tinks.length >= 2 && (distinctBoxes.size >= 2 || (isChatAsker && distinctBoxes.size >= 1));
  const inBox = hasExplicitBoxes || requestedLayout === "vignettes" || requestedLayout === "constellation" ? null : (asker.boxId ?? null);
  const parentBox = asker.boxId ? doc.boxes.find((b) => b.id === asker.boxId) : undefined;
  const size = estimateVisualCardSize(asker);
  const top = (hasExplicitBoxes || requestedLayout === "vignettes" || requestedLayout === "constellation") && parentBox ? parentBox.y : asker.y;
  const tall = Math.max(1100, size.h);
  // When dissolving in-place, the conjured Tinks stand right where the prompt stood; otherwise in a clean open region to the right.
  const remainingCards = doc.cards.filter((c) => !goneIds.has(c.id) && (!dissolve || c.id !== asker.id));
  const remainingBoxes = doc.boxes.filter((b) => !emptiedIds.has(b.id));
  const beside = dissolve
    ? []
    : (hasExplicitBoxes || requestedLayout !== "auto"
        ? [
            ...(parentBox ? [parentBox.x + parentBox.w + 96] : []),
            ...remainingBoxes
              .filter((b) => b.x + b.w >= asker.x && b.y < top + tall + 400 && b.y + b.h > top - 240)
              .map((b) => b.x + b.w + 180),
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
  const extraAutoWires: Array<{ fromId: string; toId: string; kind: WireKind; label: string }> = [];
  // An answer of the same shape takes the places of the one it replaces. A different one is laid out afresh.
  const sameShape = !dissolve && gone.length === tinks.length && !allAtts.size && gone.every((c) => !c.meta?.attachments?.length);
  // Where things are, for a Tink that asks to stand somewhere: what was already there, and what this answer has put down.
  type Rect = { x: number; y: number; w: number; h: number; boxId: string | null };
  const there: Rect[] = remainingCards.map((c) => { const s = estimateVisualCardSize(c); return { x: c.x, y: c.y, w: s.w, h: s.h, boxId: c.boxId ?? null }; });
  const rectOf = new Map<string, Rect>(remainingCards.map((c, i) => [c.id, there[i]!]));
  const existingBoxRects = remainingBoxes.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h }));
  const insideAnyExistingBox = (r: Rect): { x: number; y: number; w: number; h: number } | undefined => {
    if (r.boxId !== null) return undefined;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    return existingBoxRects.find(
      (b) => cx >= b.x - 36 && cx <= b.x + b.w + 36 && cy >= b.y - 36 && cy <= b.y + b.h + 36,
    );
  };
  const GAP = 40;
  const hits = (r: Rect) =>
    there.some((o) => r.x < o.x + o.w + 16 && o.x < r.x + r.w + 16 && r.y < o.y + o.h + 16 && o.y < r.y + r.h + 16) ||
    Boolean(insideAnyExistingBox(r));
  const keepOutOfBoxes = (r: Rect): Rect => {
    if (r.boxId !== null) return r;
    for (let i = 0; i < 24; i++) {
      const b = insideAnyExistingBox(r);
      if (!b) break;
      const pushRight = b.x + b.w + 64 - r.x;
      const pushDown = b.y + b.h + 64 - r.y;
      if (pushRight <= pushDown) r.x = Math.round(b.x + b.w + 64);
      else r.y = Math.round(b.y + b.h + 64);
    }
    return r;
  };
  const placed = (t: AnswerTink, w: number, h: number): Rect | null => {
    const p = t.place; if (!p || (!p.side && !p.at)) return null;
    if (p.at) { // a spot, measured from the question's corner; moved clear of anything it would cover or boxes
      const r: Rect = { x: asker.x + p.at[0], y: asker.y + p.at[1], w, h, boxId: inBox };
      keepOutOfBoxes(r);
      // Display banners/section headers should nudge UP into empty headroom before ever being shoved down beneath their own row.
      if (hits(r) && t.textStyle?.size && t.textStyle.size >= 36) {
        const up: Rect = { ...r };
        for (let i = 0; i < 8 && hits(up); i++) { up.y -= 40; keepOutOfBoxes(up); }
        if (!hits(up)) return up;
      }
      for (let i = 0; i < 40 && hits(r); i++) { r.y += 40; keepOutOfBoxes(r); }
      return r;
    }
    const rawRef = p.ref!;
    const ref = rawRef === QUESTION ? asker.id : /^\d+$/.test(rawRef) ? newIds[+rawRef - 1] : aliasToId.get(rawRef.toLowerCase()) ?? rawRef;
    const o = ref ? rectOf.get(ref) : undefined;
    if (!o) return null; // beside a Tink of this reply that is not down yet: it stands in the column
    const dx = p.side === "right" ? 1 : p.side === "left" ? -1 : 0, dy = p.side === "below" ? 1 : p.side === "above" ? -1 : 0;
    const r: Rect = { x: dx > 0 ? o.x + o.w + GAP : dx < 0 ? o.x - w - GAP : o.x, y: dy > 0 ? o.y + o.h + GAP : dy < 0 ? o.y - h - GAP : o.y, w, h, boxId: inBox ?? o.boxId };
    keepOutOfBoxes(r);
    for (let i = 0; i < 60 && hits(r); i++) { r.x += dx * 40; r.y += dy * 40; keepOutOfBoxes(r); } // further the same way, until it covers nothing
    return r;
  };

  const useStructuredLayout = !inBox && tinks.length >= 2 && (hasExplicitBoxes || requestedLayout !== "auto");
  const layoutMode: Exclude<AnswerLayout, "auto"> =
    requestedLayout !== "auto"
      ? requestedLayout
      : distinctBoxes.size >= 4
        ? "grid"
        : "flow";

  const buildMeta = (
    t: AnswerTink,
    atts: AttachmentItem[],
    sized: ReturnType<typeof naturalSizeOf>,
    pinned = false,
  ): Partial<CardMeta> => ({
    sourceStepId: asker.id,
    sourceTurn: turn,
    ...(sourceModel ? { sourceModel } : {}),
    ...(sourcePrompt ? { sourcePrompt } : {}),
    ...(t.hero ? { role: "hero" as const } : {}),
    ...(atts.length ? { attachments: atts } : {}),
    ...(t.textStyle ? { textStyle: t.textStyle } : {}),
    ...(sized.imageCardMode ? { imageCardMode: sized.imageCardMode } : {}),
    ...(sized.userResized ? { userResized: true } : {}),
    ...(sized.userResizedH ? { userResizedH: true } : {}),
    ...(pinned ? { pinned: true } : {}),
  });

  if (!__SITE__ && useStructuredLayout) {
    const BOX_PAD_X = 30, BOX_PAD_TOP = 54, BOX_PAD_BOT = 30, CARD_GAP = 40;
    const BOX_GAP_X = layoutMode === "flow" ? 112 : 96, BOX_GAP_Y = 84;
    type Item = {
      idx: number;
      id: string;
      t: AnswerTink;
      w: number;
      h: number;
      atts: AttachmentItem[];
      sized: ReturnType<typeof naturalSizeOf>;
    };
    const items: Item[] = tinks.map((t, idx) => {
      const id = `card_${randomUUID().slice(0, 8)}`;
      const atts = attsFor(t.text);
      const sized = naturalSizeOf(t, asker, id, atts, ratios);
      newIds.push(id);
      if (t.alias) aliasToId.set(t.alias, id);
      return { idx, id, t, w: sized.w, h: sized.h, atts, sized };
    });

    const emitCard = (it: Item, cx: number, cy: number, boxId: string | null, pinned = false) => {
      let r: Rect = { x: Math.round(cx), y: Math.round(cy), w: it.w, h: it.h, boxId };
      if (boxId === null) r = keepOutOfBoxes(r);
      const meta = buildMeta(it.t, it.atts, it.sized, pinned);
      const keepExplicitH =
        it.sized.userResizedH ||
        it.atts.length > 0 ||
        BROWSER_RE.test(it.t.text) ||
        (it.t.textStyle?.size ?? 0) >= 36;
      cards.push({
        id: it.id,
        text: it.t.text,
        w: it.w,
        ...(keepExplicitH ? { h: it.h } : {}),
        x: r.x,
        y: r.y,
        boxId,
        ...(it.t.color ? { color: it.t.color } : {}),
        author,
        meta,
      });
      there.push(r);
      rectOf.set(it.id, r);
    };

    const startX = x;
    let startY = top;

    if (layoutMode === "constellation") {
      // Exploded-anatomy radial constellation: title pill above, central hero visual, satellites arrayed radially & wired in.
      const heroIdx = (() => {
        const explicit = items.findIndex((it) => it.t.hero);
        if (explicit >= 0) return explicit;
        const visual = items.findIndex((it) => it.atts.some((a) => a.kind === "image") || BROWSER_RE.test(it.t.text));
        return visual >= 0 ? visual : 0;
      })();
      const hero = items[heroIdx]!;
      const titleItem = items.find(
        (it, i) =>
          i !== heroIdx &&
          it.atts.length === 0 &&
          !BROWSER_RE.test(it.t.text) &&
          ((it.t.textStyle?.size ?? 0) >= 32 || it.t.textStyle?.bg === "solid") &&
          it.t.text.length <= 120,
      );
      const satellites = items.filter((it) => it.id !== hero.id && it.id !== titleItem?.id);
      const maxSatW = satellites.length ? Math.max(...satellites.map((s) => Math.min(s.w, 420))) : 280;
      const maxSatH = satellites.length ? Math.max(...satellites.map((s) => Math.min(s.h, 320))) : 220;
      const rx = Math.round(hero.w / 2 + maxSatW / 2 + 120);
      const ry = Math.round(hero.h / 2 + maxSatH / 2 + 100);
      const centerX = startX + rx + maxSatW / 2;
      const centerY = startY + (titleItem ? titleItem.h + 44 : 0) + (satellites.length >= 5 ? ry + maxSatH / 2 : hero.h / 2 + 24);

      if (titleItem) {
        emitCard(titleItem, centerX - titleItem.w / 2, centerY - hero.h / 2 - titleItem.h - 28, null, true);
      }
      emitCard(hero, centerX - hero.w / 2, centerY - hero.h / 2, null, true);

      const n = satellites.length;
      satellites.forEach((sat, i) => {
        const spot = sat.t.place?.at || sat.t.place?.side ? placed(sat.t, sat.w, sat.h) : null;
        if (spot) {
          emitCard(sat, spot.x, spot.y, null, true);
        } else {
          // 1-4 satellites fan gracefully in a lower/right arc (like exploded CAD parts); 5+ encircle the hero.
          const angle =
            n <= 4
              ? Math.PI * 0.12 + (n === 1 ? Math.PI * 0.38 : (i / (n - 1)) * Math.PI * 0.76)
              : -Math.PI * 0.15 + (i / n) * Math.PI * 2;
          const sx = centerX + Math.cos(angle) * rx - sat.w / 2;
          const sy = centerY + Math.sin(angle) * ry - sat.h / 2;
          const r: Rect = { x: Math.round(sx), y: Math.round(sy), w: sat.w, h: sat.h, boxId: null };
          keepOutOfBoxes(r);
          for (let tries = 0; tries < 24 && hits(r); tries++) {
            r.x += Math.round(Math.cos(angle) * 44) || 44;
            r.y += Math.round(Math.sin(angle) * 44) || 44;
            keepOutOfBoxes(r);
          }
          emitCard(sat, r.x, r.y, null, true);
        }
        const alreadyWired =
          sat.t.lines.some((l) => {
            const targetId = /^\d+$/.test(l.ref) ? newIds[+l.ref - 1] : aliasToId.get(l.ref.toLowerCase()) ?? l.ref;
            return targetId === hero.id;
          }) ||
          hero.t.lines.some((l) => {
            const targetId = /^\d+$/.test(l.ref) ? newIds[+l.ref - 1] : aliasToId.get(l.ref.toLowerCase()) ?? l.ref;
            return targetId === sat.id;
          });
        if (!alreadyWired) {
          extraAutoWires.push({ fromId: sat.id, toId: hero.id, kind: "context", label: "" });
        }
      });
    } else if (layoutMode === "vignettes") {
      // Open-air unboxed editorial gallery: each `=== Theme` becomes a bold floating display headline above its
      // unboxed visual cluster, with hero media + satellite cards arranged with generous breathing room.
      const darkBoard = Boolean(doc.backdrop?.color && isDarkBackdrop(doc.backdrop.color));
      const freeTop: Item[] = [];
      const groupOrder: string[] = [];
      const groupMap = new Map<string, { title: string; items: Item[] }>();
      for (const it of items) {
        if (it.t.box) {
          let g = groupMap.get(it.t.box);
          if (!g) { g = { title: it.t.box, items: [] }; groupMap.set(it.t.box, g); groupOrder.push(it.t.box); }
          g.items.push(it);
        } else {
          freeTop.push(it);
        }
      }
      // If the reply emitted no `=== Theme` sections at all, treat all items as one open gallery.
      if (groupOrder.length === 0 && freeTop.length > 0) {
        const cols = Math.min(3, Math.max(2, Math.ceil(Math.sqrt(freeTop.length))));
        let gx = startX, gy = startY, rowH = 0, col = 0;
        for (const it of freeTop) {
          const spot = it.t.place?.at || it.t.place?.side ? placed(it.t, it.w, it.h) : null;
          if (spot) { emitCard(it, spot.x, spot.y, null, true); continue; }
          if (col >= cols) { gx = startX; gy += rowH + 120; rowH = 0; col = 0; }
          emitCard(it, gx, gy, null, true);
          gx += it.w + 140;
          rowH = Math.max(rowH, it.h);
          col++;
        }
      } else {
        // Place any unboxed intro/banner items across the top of the gallery.
        if (freeTop.length > 0) {
          let hx = startX;
          let maxH = 0;
          for (const it of freeTop) {
            const spot = it.t.place?.at || it.t.place?.side ? placed(it.t, it.w, it.h) : null;
            if (spot) { emitCard(it, spot.x, spot.y, null, true); continue; }
            emitCard(it, hx, startY, null, true);
            hx += it.w + 64;
            maxH = Math.max(maxH, it.h);
          }
          if (maxH > 0) startY += maxH + 120;
        }
        // Lay out each vignette cluster cleanly in 2-col (or 3-col for 5+ vignettes) open gallery with big breathing room.
        type VignettePlan = {
          title: string;
          pillHex: string;
          titleW: number;
          titleH: number;
          bw: number;
          bh: number;
          rel: Array<{ it: Item; rx: number; ry: number }>;
        };
        const plans: VignettePlan[] = groupOrder.map((name, gIdx) => {
          const g = groupMap.get(name)!;
          const pillHex = VIGNETTE_PILL_COLORS[gIdx % VIGNETTE_PILL_COLORS.length]!;
          const titleW = Math.min(760, Math.max(320, Math.round(g.title.length * 26 + 80)));
          const titleH = 92;
          const rel: Array<{ it: Item; rx: number; ry: number }> = [];
          const bodyTop = titleH + 36;
          // Put wide visual items (/browser, hero, raster photos) first, then supporting cards cleanly beside/below.
          const big = g.items.filter((it) => it.t.hero || BROWSER_RE.test(it.t.text) || it.w >= 480);
          const rest = g.items.filter((it) => !big.includes(it));
          let curY = bodyTop;
          let maxW = titleW;
          if (big.length > 0) {
            let bx = 0;
            let rowH = 0;
            for (let i = 0; i < big.length; i++) {
              const it = big[i]!;
              if (i > 0 && bx + it.w > 1400) {
                bx = 0;
                curY += rowH + 44;
                rowH = 0;
              }
              rel.push({ it, rx: bx, ry: curY });
              bx += it.w + 48;
              rowH = Math.max(rowH, it.h);
              maxW = Math.max(maxW, bx - 48);
            }
            curY += rowH + 48;
          }
          if (rest.length > 0) {
            const subCols = rest.length >= 4 ? 3 : 2;
            let rx = 0;
            let rowH = 0;
            let col = 0;
            for (const it of rest) {
              if (col >= subCols || (col > 0 && rx + it.w > Math.max(maxW, 960))) {
                rx = 0;
                curY += rowH + 40;
                rowH = 0;
                col = 0;
              }
              rel.push({ it, rx, ry: curY });
              rx += it.w + 44;
              rowH = Math.max(rowH, it.h);
              maxW = Math.max(maxW, rx - 44);
              col++;
            }
            curY += rowH;
          }
          return { title: g.title, pillHex, titleW, titleH, bw: maxW, bh: curY, rel };
        });

        const cols = plans.length <= 1 ? 1 : plans.length <= 2 ? 2 : plans.length <= 6 ? 3 : 4;
        const VIGNETTE_GAP_X = 320;
        const VIGNETTE_GAP_Y = 260;
        let gx = startX;
        let gy = startY;
        let rowH = 0;
        let col = 0;
        for (const pl of plans) {
          if (col >= cols) { gx = startX; gy += rowH + VIGNETTE_GAP_Y; rowH = 0; col = 0; }
          // Emit floating display headline card for the vignette (unboxed!)
          const titleId = `card_${randomUUID().slice(0, 8)}`;
          const titleStyle: TextStyle = darkBoard
            ? { size: 42, weight: "bold", bg: "solid", fill: pl.pillHex, color: "#ffffff" }
            : { size: 42, weight: "bold", bg: "solid", fill: pl.pillHex, color: "#ffffff" };
          let tr: Rect = { x: Math.round(gx), y: Math.round(gy), w: pl.titleW, h: pl.titleH, boxId: null };
          tr = keepOutOfBoxes(tr);
          const ox = tr.x;
          const oy = tr.y;
          cards.push({
            id: titleId,
            text: pl.title,
            w: pl.titleW,
            x: ox,
            y: oy,
            boxId: null,
            author,
            meta: {
              sourceStepId: asker.id,
              sourceTurn: turn,
              ...(sourceModel ? { sourceModel } : {}),
              ...(sourcePrompt ? { sourcePrompt } : {}),
              textStyle: titleStyle,
              userResized: true,
              pinned: true,
            },
          });
          there.push(tr);
          rectOf.set(titleId, tr);

          for (const { it, rx, ry } of pl.rel) {
            const spot = it.t.place?.at || it.t.place?.side ? placed(it.t, it.w, it.h) : null;
            if (spot) emitCard(it, spot.x, spot.y, null, true);
            else emitCard(it, ox + rx, oy + ry, null, true);
          }
          gx = ox + pl.bw + VIGNETTE_GAP_X;
          rowH = Math.max(rowH, pl.bh);
          col++;
        }
      }
    } else {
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

      const emitBox = (lb: ReturnType<typeof layBox>, bx: number, by: number) => {
        const bid = `box_${randomUUID().slice(0, 8)}`;
        boxes.push({ id: bid, title: lb.title, ...(lb.color ? { color: lb.color } : {}), ...(lb.border ? { border: lb.border } : {}), x: Math.round(bx), y: Math.round(by), w: Math.round(lb.bw), h: Math.round(lb.bh), author });
        for (const { it, rx, ry } of lb.rel) emitCard(it, bx + rx, by + ry, bid);
      };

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
        for (const it of freeItems) {
          const spot = it.t.place?.at || it.t.place?.side ? placed(it.t, it.w, it.h) : null;
          if (spot) emitCard(it, spot.x, spot.y, null, true);
          else { emitCard(it, cx + (centerW - it.w) / 2, cy, null); cy += it.h + CARD_GAP; }
        }
        const rx = cx + centerW + BOX_GAP_X;
        let ry = startY + Math.max(0, (totalH - rightH) / 2);
        for (const lb of rightBoxes) { emitBox(lb, rx, ry); ry += lb.bh + BOX_GAP_Y; }
      } else {
        // Place any unboxed intro/hero cards cleanly above the boxes (or in a grid if there are no boxes).
        if (laidBoxes.length === 0) {
          const cols = layoutMode === "layers" ? 1 : layoutMode === "timeline" || layoutMode === "flow" ? freeItems.length : Math.min(3, Math.max(2, Math.ceil(Math.sqrt(freeItems.length))));
          let gx = startX, gy = startY, rowH = 0, col = 0;
          for (const it of freeItems) {
            const spot = it.t.place?.at || it.t.place?.side ? placed(it.t, it.w, it.h) : null;
            if (spot) { emitCard(it, spot.x, spot.y, null, true); continue; }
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
            const unplacedFree = freeItems.filter((it) => !it.t.place?.at && !it.t.place?.side);
            const heroW = unplacedFree.reduce((s, it) => s + it.w, 0) + Math.max(0, unplacedFree.length - 1) * 40;
            let hx = startX + Math.max(0, (firstRowW - heroW) / 2);
            let maxHeroH = 0;
            for (const it of freeItems) {
              const spot = it.t.place?.at || it.t.place?.side ? placed(it.t, it.w, it.h) : null;
              if (spot) { emitCard(it, spot.x, spot.y, null, true); continue; }
              emitCard(it, hx, startY, null);
              hx += it.w + 40;
              maxHeroH = Math.max(maxHeroH, it.h);
            }
            if (maxHeroH > 0) startY += maxHeroH + 56;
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
    }
  } else {
    tinks.forEach((t, k) => {
      const id = `card_${randomUUID().slice(0, 8)}`, was = sameShape && !t.place ? gone[k] : undefined;
      const atts = attsFor(t.text);
      const sized = naturalSizeOf(t, asker, id, atts, ratios);
      const w = sized.w;
      const h = sized.h;
      newIds.push(id);
      if (t.alias) aliasToId.set(t.alias, id);
      const meta = buildMeta(t, atts, sized, Boolean(t.place?.at || t.place?.side));
      const keepExplicitH =
        sized.userResizedH ||
        atts.length > 0 ||
        BROWSER_RE.test(t.text) ||
        (t.textStyle?.size ?? 0) >= 36;
      const base = {
        id,
        text: t.text,
        w,
        ...(keepExplicitH ? { h } : {}),
        ...(t.color ? { color: t.color } : {}),
        author,
        meta,
      };
      const wantBox = inBox || tinks.length < 2 ? null : t.box;
      if (was && !wantBox && (was.boxId ?? null) === inBox) { cards.push({ ...base, x: was.x, y: was.y, boxId: inBox }); return; }
      if (wantBox !== openBox) { // a box is a column of its own
        column(); openBox = wantBox; openBoxId = null;
        if (wantBox) { openBoxId = `box_${randomUUID().slice(0, 8)}`; boxes.push({ id: openBoxId, title: wantBox, ...(t.boxColor ? { color: t.boxColor } : {}), ...(t.boxBorder ? { border: t.boxBorder } : {}), x, y: top, author }); x += 26; y = top + 50; }
      }
      const spot = wantBox ? null : placed(t, w, h);
      if (spot) { cards.push({ ...base, x: spot.x, y: spot.y, boxId: spot.boxId }); there.push(spot); rectOf.set(id, spot); return; }
      if (y > top + (openBoxId ? 50 : 0) && y + h > top + tall) { const bx = openBoxId; column(); if (bx) y = top + 50; }
      const r: Rect = keepOutOfBoxes({ x, y, w, h, boxId: openBoxId ?? inBox });
      cards.push({ ...base, x: r.x, y: r.y, boxId: r.boxId });
      there.push(r);
      rectOf.set(id, r);
      y = r.y + h + 30; colW = Math.max(colW, w);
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
  const wires: NonNullable<BatchOps["wires"]> = dissolve || first < 0 ? [] : [{ fromId: asker.id, toId: newIds[first]!, kind: "context", label: "∴", author }];
  const seen = new Set<string>();
  if (dissolve && newIds.length > 0) {
    const dissolveTarget = newIds[first >= 0 ? first : 0]!;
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
      const other = at(l.ref), me = newIds[k]!;
      if (!other || other === me || goneIds.has(other)) continue;
      const [fromId, toId] = l.into || !newIds.includes(other) ? [other, me] : [me, other], key = `${fromId}>${toId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      wires.push({ fromId, toId, ...kindOf(l.label), author });
    }
  });
  for (const aw of extraAutoWires) {
    const key = `${aw.fromId}>${aw.toId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    wires.push({ ...aw, author });
  }

  return { deleteCardIds: [...goneIds], deleteBoxIds: emptied.map((b) => b.id), boxes, cards, wires, autoLayout: false, author };
}
