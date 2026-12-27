// Plain sentences the canvas shows: editor hint line, stamp explanations, scope and
// receipt wording. Pure functions, no DOM, so render.ts and app.ts say the same thing.
import { harnessForWord, matchCommand } from "../engine/commands.js";
import type { CardReceipt, CardStatus, HarnessCatalogEntry } from "../types.js";

export type ScopeMode = "none" | "wired" | "box" | "field";
export interface CardScope { mode: ScopeMode; boxId?: string; count: number; pictures?: number; picturesInScope?: number }
/** Engine fields from docs/UX-CONTRACT.md. All optional: older engines omit them. */
export interface UxMeta {
  scope?: CardScope;
  notice?: string;
  diagnostics?: string[];
  unknownCommand?: { word: string; suggestion: string | null };
}

export function uxMeta(meta: unknown): UxMeta {
  return (meta as UxMeta | undefined) ?? {};
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "1 picture", or "8 of 11 pictures" when the per-run limits cut some (meta.scope, set by the engine). */
function picturesText(s: CardScope): string {
  if (s.pictures === undefined) return "";
  if (s.picturesInScope && s.picturesInScope > s.pictures) return `${s.pictures} of ${plural(s.picturesInScope, "picture")}`;
  return plural(s.pictures, "picture");
}

/** Chip words: "Sees this box (5 Tinks)", "Sees this box (3 Tinks, 1 picture)". */
export function scopeChip(s: CardScope): string {
  const pics = picturesText(s);
  if (s.mode === "none") return pics ? `Sees nothing else (${pics})` : "Sees nothing else";
  if (s.mode === "wired") return `Sees ${plural(s.count, "wired Tink")}${pics ? ` (${pics})` : ""}`;
  if (s.mode === "box") return `Sees this box (${plural(s.count, "Tink")}${pics ? `, ${pics}` : ""})`;
  return `Sees everything here (${plural(s.count, "Tink")}${pics ? `, ${pics}` : ""})`;
}

/** Sentence words: "Sees the 5 Tinks in this box." */
export function scopeSentence(s: CardScope): string {
  const pics = picturesText(s);
  const also = pics ? ` It also sees ${pics}.` : "";
  if (s.mode === "none") return `Sees nothing else.${also}`;
  if (s.mode === "wired") return s.count ? `Sees the ${plural(s.count, "Tink")} wired into it.${also}` : `Sees nothing yet: no Tinks are wired in.${also}`;
  if (s.mode === "box") return `Sees the ${plural(s.count, "Tink")} in this box.${also}`;
  return `Sees everything here (${plural(s.count, "Tink")}).${also}`;
}

/** Reads the options at the start of the first line: `[key=value ...]`, one word for what it reads (`[all]`), in one pair of brackets or several. */
export function lineOptions(firstLine: string): Record<string, string> {
  const out: Record<string, string> = {};
  // The lookahead takes the leading spaces whole, so a line of spaces is read once.
  const m = firstLine.match(/^(?=(\s*))\1\/?[\w?-]*((?:\s*\[[^\]]*\])+)/);
  if (!m) return out;
  let word = "";
  for (const tok of m[2].split(/[\s,\[\]]+/)) {
    const i = tok.search(/[=:]/);
    if (i > 0) out[tok.slice(0, i).toLowerCase()] = tok.slice(i + 1);
    else if (!word && /^(all|field|box|wired|none)$/i.test(tok)) word = tok.toLowerCase() === "all" ? "field" : tok.toLowerCase();
  }
  if (word && !out.sees) out.sees = word;
  return out;
}

export function findHarness(list: HarnessCatalogEntry[] | undefined, name?: string | null): HarnessCatalogEntry | undefined {
  if (!list || list.length === 0) return undefined;
  const q = (name || "").toLowerCase();
  return (q && list.find((h) => h.id === q || h.aliases.some((a) => a.toLowerCase() === q))) || list.find((h) => h.available) || list[0];
}

/** "Claude Sonnet" from the catalog label "Claude Sonnet (Balanced)"; falls back to "Codex o4-mini". */
export function modelName(h: HarnessCatalogEntry | undefined, model: string | null | undefined, harnessRaw?: string): string {
  const hName = h?.name || harnessRaw || "your connected AI";
  if (!model) return hName;
  const label = h?.models.find((m) => m.id.toLowerCase() === model.toLowerCase())?.label;
  const clean = (label || "").replace(/\s*\(.*\)\s*$/, "").trim();
  if (clean && clean.toLowerCase() !== model.toLowerCase()) return clean;
  return `${hName} ${model}`;
}

export interface HintContext {
  harnesses?: HarnessCatalogEntry[];
  defaults?: Record<string, { model?: string; effort?: string }>;
  /** Scope the card would have now, worked out by the caller. */
  scope: CardScope;
  /** How many cards are wired into it (any wire kind). */
  wiredIn: number;
}

export interface EditorHint { text: string; suggestion?: string }

/** What will happen when this text is saved. Empty string: say nothing. */
export function editorHint(text: string, ctx: HintContext): EditorHint {
  const first = text.trimStart().split("\n")[0] || "";
  if (!text.trim()) return { text: "" };
  const m = matchCommand(first);
  if (!m) return { text: "" };
  const c = m.command;
  if (!c) {
    return { text: "Not a command. This will be saved as a note.", suggestion: m.suggestion ?? undefined };
  }
  if (c.kind === "agent" || c.kind === "chat") {
    const opts = lineOptions(first);
    const h = findHarness(ctx.harnesses, opts.harness || harnessForWord(m.word));
    const model = opts.model || (h && ctx.defaults?.[h.id]?.model) || h?.defaultModel;
    const who = modelName(h, model);
    const lead = c.kind === "chat" ? `A conversation with ${who}.` : `Asks ${who}.`;
    return { text: `${lead} ${scopeSentence(ctx.scope)}` };
  }
  if (c.needsInput) {
    if (ctx.wiredIn === 0) return { text: "Needs a data Tink wired in." };
    return { text: c.hint.replace(/\s*Needs a data (?:Tink|card) wired in\.\s*$/, "") };
  }
  return { text: c.hint };
}

export interface StampInfo { sentence: string; action?: { label: string; id: "run" | "stop" | "cancel" | "adopt" | "install" } }

export const NEEDS_INSTALL_SENTENCE = "This Tink runs on your computer. Connect AI to run it.";

/** The proposal sentence for cards and wires that came from a Field file someone handed us. */
export const IMPORTED_SENTENCE = "This came from someone else. It will not run until you adopt it.";

/** Who wrote a proposal, in the words the card shows. `"imported"` means a file. */
export function proposalSentence(author: string | undefined, who: string, changed: boolean, what = "this"): string {
  if (author === "imported") return changed ? `This came from someone else and changed after you adopted it. It will not run until you adopt it again.` : IMPORTED_SENTENCE;
  return changed ? `${who} changed ${what} after you adopted it. It will not run until you adopt it again.` : `${who} wrote ${what}. It will not run until you adopt it.`;
}

export function stampInfo(status: CardStatus | "needs_install", author: string, lastError?: string | null): StampInfo {
  switch (status) {
    case "needs_install": return { sentence: NEEDS_INSTALL_SENTENCE, action: { label: "Connect AI to run", id: "install" } };
    case "ready": return { sentence: "Ready to run.", action: { label: "Run now", id: "run" } };
    case "queued": return { sentence: "Queued: waiting for its turn to run.", action: { label: "Cancel", id: "cancel" } };
    case "running": return { sentence: "Tinking: working on it now.", action: { label: "Stop", id: "stop" } };
    case "ran": return { sentence: "Ran: the result below is up to date.", action: { label: "Run again", id: "run" } };
    case "stale": return { sentence: "Out of date: something it depends on changed.", action: { label: "Run again", id: "run" } };
    case "blocked_trust": return { sentence: author === "imported" ? IMPORTED_SENTENCE : `${author} wrote this. It will not run until you adopt it.`, action: { label: "Adopt", id: "adopt" } };
    case "blocked_permission": return { sentence: "Paused: needs your permission on your computer to run.", action: { label: "Run again", id: "run" } };
    case "waiting_dep": return { sentence: "Waiting for a Tink it depends on to finish." };
    case "waiting_ask": return { sentence: "Waiting for your answer on this Tink." };
    case "error": return { sentence: `It stopped with a problem${lastError ? `: ${lastError.split("\n")[0].slice(0, 160)}` : "."}`, action: { label: "Run again", id: "run" } };
    case "skipped": return { sentence: "Skipped: the condition before it took the other path." };
    case "canceled": return { sentence: "Canceled before it finished.", action: { label: "Run again", id: "run" } };
    default: return { sentence: "" };
  }
}

function seconds(ms: number): string {
  if (ms < 1000) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** "Claude Sonnet · 6 s · $0.09 · turn 2" */
export function receiptLine(r: CardReceipt, harnesses?: HarnessCatalogEntry[]): string {
  const raw = r.harness || r.actor.replace(/^agent:/, "");
  const parts = [modelName(findHarness(harnesses, raw), r.model, raw)];
  if (r.durationMs > 0) parts.push(seconds(r.durationMs));
  if (typeof r.costUsd === "number") parts.push(r.costUsd < 0.01 ? "under $0.01" : `$${r.costUsd.toFixed(2)}`);
  if (r.turn && r.turn > 1) parts.push(`turn ${r.turn}`);
  return parts.join(" · ");
}

export function receiptDetail(r: CardReceipt & { sawCount?: number; sawTruncated?: boolean }): string {
  const parts: string[] = [];
  if (r.effort) parts.push(`Effort ${r.effort}.`);
  if (typeof r.sawCount === "number") parts.push(`It saw ${plural(r.sawCount, "Tink")}${r.sawTruncated ? ", cut short to fit" : ""}.`);
  if (r.sessionId) parts.push(`Session ${r.sessionId.slice(0, 8)}${r.resumed ? ", continued" : ""}.`);
  if (r.finishedAt) parts.push(`Finished ${new Date(r.finishedAt).toLocaleString()}.`);
  return parts.join(" ") || "No more detail recorded.";
}
