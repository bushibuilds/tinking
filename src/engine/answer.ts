// An AI Tink holds the question. Its answer is laid on the Field as Tinks.
//
// The reply is Tink text: the plain text a Tink already is, with three marks between Tinks.
//   ---            the next Tink starts
//   === title      a box starts; the Tinks after it go inside (=== alone ends it)
//   <- ref: why    a line from that Tink into this one   } ref is the id of a Tink the AI was shown,
//   -> ref: why    a line from this Tink to that one     } or a number: the nth Tink of this reply
// A line to a Tink that was already on the Field always starts at that Tink, whichever way it was written:
// the answer may lean on the person's Tinks, and never changes what one of them reads.
// A reply with none of these is one note. Nothing here can fail: what is not a mark is text.
//
// Everything the reply makes is written as the agent, so what can run waits as a proposal,
// like anything else an agent writes. Run the same question again and what it made is replaced,
// except a Tink the person has edited or drawn a line to: that one is theirs. A follow-up is a new
// question: its answer is added, and the earlier answer stays.

import { randomUUID } from "./host.js"; // the host gives ids: Node here, the browser on the site
import { DEFAULT_AGENT_W, DEFAULT_CARD_W, DEFAULT_TERM_W, WIRE_KINDS } from "../constants.js";
import type { Author, BatchOps, Card, FieldDocument, PutCardInput, WireKind } from "../types.js";
import { parseCard } from "./parser.js";
import { estimateVisualCardSize } from "./spatial.js";

export interface AnswerLine { into: boolean; ref: string; label: string }
export interface AnswerTink { text: string; box: string | null; lines: AnswerLine[] }

const MAX_TINKS = 24; // past this the rest stays together in the last Tink
const NEXT = /^\s*-{3,}\s*$/;
const BOX = /^={3,}\s*(.*?)\s*=*\s*$/;
const LINE = /^(<-|->)\s*([A-Za-z0-9_-]+)\s*(?::\s*(.*?))?\s*$/;

/** The reply as Tinks. `known` says whether a word is the id of a Tink already on the Field. */
export function parseAnswer(reply: string, known: (id: string) => boolean = () => false): AnswerTink[] {
  const tinks: AnswerTink[] = [];
  let box: string | null = null;
  let text: string[] = [];
  let lines: AnswerLine[] = [];
  const close = () => {
    const body = text.join("\n").trim();
    if (body) tinks.push({ text: body, box, lines });
    text = [];
    lines = [];
  };
  for (const raw of reply.replace(/\r\n?/g, "\n").split("\n")) {
    if (tinks.length < MAX_TINKS - 1) {
      if (NEXT.test(raw)) { close(); continue; }
      const b = BOX.exec(raw);
      if (b) { close(); box = b[1] || null; continue; }
    }
    const l = LINE.exec(raw);
    // Only a line that points at something real is a line; anything else is the Tink's own words.
    if (l && (/^\d+$/.test(l[2]) || known(l[2]))) { lines.push({ into: l[1] === "<-", ref: l[2], label: l[3] ?? "" }); continue; }
    text.push(raw);
  }
  close();
  return tinks.map((t) => ({ ...t, lines: t.lines.filter((l) => !/^\d+$/.test(l.ref) || (+l.ref >= 1 && +l.ref <= tinks.length)) }));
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
export function answerOps(doc: FieldDocument, asker: Card, reply: string, author: Author, shown?: ReadonlySet<string>): BatchOps | null {
  // Lines reach only the Tinks it was shown (all of them when the caller does not say), so they stay within what it reads.
  const ids = new Set(doc.cards.map((c) => c.id));
  const tinks = parseAnswer(reply, (id) => ids.has(id) && id !== asker.id && (!shown || shown.has(id)));
  if (tinks.length === 0) return null;

  // What this Tink made for this same question last time. The person's own are kept: edited, or with a line of theirs.
  const turn = parseCard(asker.text).turns?.length || 1;
  const all = doc.cards.filter((c) => c.meta?.sourceStepId === asker.id);
  const made = all.filter((c) => (c.meta?.sourceTurn ?? turn) === turn);
  const theirs = (c: Card) => c.author === "user" || doc.wires.some((w) => w.author === "user" && w.fromId !== asker.id && (w.fromId === c.id || w.toId === c.id));
  const gone = made.filter((c) => !theirs(c));
  const goneIds = new Set(gone.map((c) => c.id));
  const emptied = doc.boxes.filter((b) => b.author !== "user" && b.id !== asker.boxId && doc.cards.some((c) => c.boxId === b.id) && doc.cards.every((c) => c.boxId !== b.id || goneIds.has(c.id)));

  const inBox = asker.boxId ?? null; // inside a box the answer joins it; boxes do not nest
  const size = estimateVisualCardSize(asker);
  const top = asker.y, tall = Math.max(1100, size.h);
  // To the right of the question, and of any earlier answer still standing beside it.
  const beside = all.filter((c) => !goneIds.has(c.id) && c.x > asker.x && Math.abs(c.y - top) < 1200).map((c) => c.x + estimateVisualCardSize(c).w + 56);
  let x = Math.max(asker.x + size.w + 96, ...beside), y = top, colW = 0, openBox: string | null = null, openBoxId: string | null = null;
  const column = () => { if (y > top || colW) { x += colW + 56; y = top; colW = 0; } };

  const cards: PutCardInput[] = [], boxes: NonNullable<BatchOps["boxes"]> = [], newIds: string[] = [];
  tinks.forEach((t, k) => {
    const id = `card_${randomUUID().slice(0, 8)}`, w = widthOf(t.text), was = gone[k];
    newIds.push(id);
    const base = { id, text: t.text, w, author, meta: { sourceStepId: asker.id, sourceTurn: turn } };
    const wantBox = inBox ? null : t.box;
    if (was && !wantBox && (was.boxId ?? null) === inBox) { cards.push({ ...base, x: was.x, y: was.y, boxId: inBox }); return; }
    if (wantBox !== openBox) { // a box is a column of its own
      column(); openBox = wantBox; openBoxId = null;
      if (wantBox) { openBoxId = `box_${randomUUID().slice(0, 8)}`; boxes.push({ id: openBoxId, title: wantBox, x, y: top, author }); x += 26; y = top + 50; }
    }
    const h = estimateVisualCardSize({ ...asker, id, text: t.text, w, h: 0, lastOutput: null, meta: undefined }).h;
    if (y > top + (openBoxId ? 50 : 0) && y + h > top + tall) { const bx = openBoxId; column(); if (bx) y = top + 50; }
    cards.push({ ...base, x, y, boxId: openBoxId ?? inBox });
    y += h + 30; colW = Math.max(colW, w);
  });

  const at = (ref: string) => (/^\d+$/.test(ref) ? newIds[+ref - 1] : ref);
  // One line shows where the answer came from, wherever its Tinks are moved to later. It only relates the two
  // (the question is the answer's background), so it starts nothing and there is nothing to adopt. An AI Tink
  // is passed over: a line into it would narrow what it reads to the question alone.
  const first = tinks.findIndex((t) => parseCard(t.text).kind !== "agent" && parseCard(t.text).kind !== "chat");
  const wires: NonNullable<BatchOps["wires"]> = first < 0 ? [] : [{ fromId: asker.id, toId: newIds[first], kind: "context", label: "∴", author }];
  const seen = new Set<string>();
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
