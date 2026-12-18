// What a published Field is called, and its one line: for the shelf, a link's preview and the view.
// A Field nobody named is called by its own first heading, not by its file name.
// Pure: no Node, no DOM.
import { readingOrder } from "./order.js";

export interface Headline {
  title: string;
  line: string;
}

interface HeadlineCard {
  id: string;
  x: number;
  y: number;
  text: string;
  meta?: { sourceStepId?: string; sourceTurn?: number } | null;
}

const TITLE_MAX = 120;
const LINE_MAX = 160;
/** Every pattern below runs on at most this much of a line, and on at most this many lines of a Tink. */
const LINE_SCAN = 1000;
const LINES_SCAN = 200;

/** The first lines of a Tink, each cut short, without splitting the whole text. */
function headLines(text: string): string[] {
  const out: string[] = [];
  let at = 0;
  while (out.length < LINES_SCAN && at <= text.length) {
    let nl = text.indexOf("\n", at);
    if (nl === -1) nl = text.length;
    out.push(text.slice(at, Math.min(nl, at + LINE_SCAN)));
    at = nl + 1;
  }
  return out;
}

/**
 * One line of a Tink as plain words: markdown marks gone, spaces single. Linear: the line is cut
 * to 1,000 characters first and the link pattern is bounded, so hostile text cannot stall it.
 */
export function plainLine(l: string): string {
  return l
    .slice(0, LINE_SCAN)
    .trim()
    .replace(/^#{1,6}\s+/, "")
    .replace(/^>\s?/, "")
    .replace(/^[-*+]\s+\[[ xX]\]\s+/, "")
    .replace(/^[-*+]\s+/, "")
    .replace(/^\d+[.)]\s+/, "")
    .replace(/!?\[([^[\]]{0,500})\]\([^()\s]{0,2000}\)/g, "$1")
    .replace(/\*\*|__|~~|[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const slugish = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const HEADING = /^#{1,6}\s+\S/;

/** The lines of a Tink a person would read aloud: no command line, no code, no table rows. */
function spoken(text: string, stopAt?: string): string[] {
  const lines = headLines(text);
  const first = (lines[0] ?? "").trim();
  if (first.startsWith("/") || first.startsWith("?")) return [];
  const out: string[] = [];
  let fenced = false;
  for (const raw of lines) {
    const t = raw.trim();
    if (t.startsWith("```")) {
      fenced = !fenced;
      continue;
    }
    if (fenced || t.startsWith("|")) continue;
    const l = plainLine(raw);
    if (l && /[\p{L}\p{N}]/u.test(l)) {
      out.push(l);
      if (stopAt !== undefined && l.toLowerCase() !== stopAt) break;
    }
  }
  return out;
}

/** The first spoken line that is not `same`, reading no further than it. */
function firstSpoken(text: string, same: string): string | undefined {
  return spoken(text, same).find((l) => l.toLowerCase() !== same);
}

/** A Tink's first line when it is a heading, as the title would read it (it may read as ""); else null. */
export function headingOf(text: string): string | null {
  const first = headLines(text).find((l) => l.trim()) ?? "";
  return HEADING.test(first.trim()) ? plainLine(first) : null;
}

/** The title: the given one, else the first heading in reading order (`order` is asked only when needed), else the name. */
function titleOf(
  p: { name: string; title?: string; cards: HeadlineCard[] },
  order: HeadlineCard[] | (() => HeadlineCard[]),
  heading: (c: HeadlineCard) => string | null,
): string {
  const given = (p.title ?? "").trim();
  const named = given && slugish(given) !== slugish(p.name) ? given : "";
  let title = named;
  if (!title && p.cards.some((c) => heading(c) !== null)) {
    for (const c of typeof order === "function" ? order() : order) {
      const h = heading(c);
      if (h !== null) {
        title = h;
        break;
      }
    }
  }
  if (!title) title = given && given !== p.name ? given : p.name.replace(/-+/g, " ");
  return cut(title, TITLE_MAX);
}

/**
 * The title alone, as fieldHeadline gives it, without the reading order unless a Tink has a heading. `heading` may be
 * a kept copy of headingOf(c.text) (the published form kept between changes, published.ts publishedKept).
 */
export function fieldTitle(
  p: { name: string; title?: string; cards: HeadlineCard[]; wires: Array<{ fromId: string; toId: string }> },
  heading: (c: HeadlineCard) => string | null = (c) => headingOf(c.text),
): string {
  return titleOf(p, () => {
    const byId = new Map(p.cards.map((c) => [c.id, c]));
    return readingOrder({ cards: p.cards, wires: p.wires })
      .map((id) => byId.get(id))
      .filter((c): c is HeadlineCard => !!c);
  }, heading);
}

/**
 * The title and the one line of a published Field.
 * Title: the name its owner gave it; when that is only the file name, the first heading; else the file name in words.
 * Line: the first spoken line, in reading order, that is not the title.
 */
export function fieldHeadline(p: {
  name: string;
  title?: string;
  cards: HeadlineCard[];
  wires: Array<{ fromId: string; toId: string }>;
}): Headline {
  const byId = new Map(p.cards.map((c) => [c.id, c]));
  const order = readingOrder({ cards: p.cards, wires: p.wires })
    .map((id) => byId.get(id))
    .filter((c): c is HeadlineCard => !!c);
  const title = titleOf(p, order, (c) => headingOf(c.text));
  const same = title.toLowerCase();
  let line = "";
  for (const c of order) {
    const hit = firstSpoken(c.text, same);
    if (hit) {
      line = cut(hit, LINE_MAX);
      break;
    }
  }
  return { title, line };
}
