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

/** One line of a Tink as plain words: markdown marks gone, spaces single. */
export function plainLine(l: string): string {
  return l
    .trim()
    .replace(/^#{1,6}\s+/, "")
    .replace(/^>\s?/, "")
    .replace(/^[-*+]\s+\[[ xX]\]\s+/, "")
    .replace(/^[-*+]\s+/, "")
    .replace(/^\d+[.)]\s+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|~~|[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const slugish = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const HEADING = /^#{1,6}\s+\S/;

/** The lines of a Tink a person would read aloud: no command line, no code, no table rows. */
function spoken(text: string): string[] {
  const lines = text.split("\n");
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
    if (l && /[\p{L}\p{N}]/u.test(l)) out.push(l);
  }
  return out;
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

  const given = (p.title ?? "").trim();
  const named = given && slugish(given) !== slugish(p.name) ? given : "";
  let title = named;
  if (!title) {
    for (const c of order) {
      const first = c.text.split("\n").find((l) => l.trim()) ?? "";
      if (HEADING.test(first.trim())) {
        title = plainLine(first);
        break;
      }
    }
  }
  if (!title) title = given && given !== p.name ? given : p.name.replace(/-+/g, " ");
  title = cut(title, TITLE_MAX);

  const same = title.toLowerCase();
  let line = "";
  for (const c of order) {
    const hit = spoken(c.text).find((l) => l.toLowerCase() !== same);
    if (hit) {
      line = cut(hit, LINE_MAX);
      break;
    }
  }
  return { title, line };
}
