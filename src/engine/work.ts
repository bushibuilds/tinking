/**
 * Counted work, for an engine that runs where a Field is kept for its person (the cloud's object): an AI's
 * run of pure steps (FieldStore.reactToChange's `pure` option) and, with standing bounds set by that host,
 * every run there. With no guard and no bounds, which is every run on a person's own computer, nothing here
 * does anything.
 *
 * A guard is set around one Tink's work and taken off right after it (no await in between):
 * - every expression evaluated, every row a step visits, and every 64 characters read or made spend from
 *   one budget for the whole run; past it the work stops (WorkStopped);
 * - text is checked before it is made: one value of at most 60,000 characters, and 1,000,000 made in all
 *   in a run;
 * - a pattern (`matches`) runs only when the guard allows it (a Tink the person wrote or adopted), and only
 *   on the matcher the host hands over, which cannot backtrack: its steps are counted too.
 */

export type WorkStopReason = "budget" | "pattern" | "untrusted-pattern";

export class WorkStopped extends Error {
  constructor(public readonly reason: WorkStopReason, message: string) {
    super(message);
    this.name = "WorkStopped";
  }
}

export interface WorkGuard {
  /** Work left for the whole run. */
  left: number;
  /** A pattern may run for this Tink. */
  patterns: boolean;
  /** Characters made so far in the run. */
  made?: number;
  /** Matcher steps so far in the run. */
  steps?: number;
}

/**
 * A matcher that cannot backtrack, handed over by the host: whether the pattern is found in the text,
 * within maxSteps (states times characters), and how many steps it took; or why it would not.
 */
export type PatternMatcher = (
  pattern: string,
  text: string,
  maxSteps: number,
) => { found: boolean; steps: number } | { refused: "unsupported" | "too-much" };

/** Units for each Tink a run works out, whatever it does (where work is counted). */
export const TINK_WORK = 2_000;
export const OUTPUT_LIMITS = { valueChars: 60_000, runChars: 1_000_000 } as const;
export const MATCH_LIMITS = { stepsPerMatch: 2_000_000, stepsPerRun: 4_000_000 } as const;
export const UNTRUSTED_PATTERN_NOTE = "Uses a pattern. Adopt it to work it out.";
export const PATTERN_NEEDS_COMPUTER = "This pattern needs your computer to work out.";

let active: WorkGuard | null = null;

/**
 * Standing bounds, for an engine that runs where a Field is kept for its person (inside the cloud's
 * object), so nothing the person or an AI writes can hold the Field. Set once by that host; never set on a
 * person's own computer. With bounds set, every run (FieldStore's run and reactToChange) gets its own
 * budget, and patterns run only on the host's matcher.
 */
export interface WorkBounds {
  maxWork: number;
  stopNote: string;
  match: PatternMatcher;
}

let standing: WorkBounds | null = null;

/** Sets the standing bounds (null: none, the default). */
export function setWorkBounds(bounds: WorkBounds | null): void {
  standing = bounds;
}

/** The standing bounds, or null. */
export function workBounds(): WorkBounds | null {
  return standing;
}

/** Runs fn with the guard set (synchronous work only), then puts back what was there. */
export function withWorkGuard<T>(guard: WorkGuard, fn: () => T): T {
  const prev = active;
  active = guard;
  try {
    return fn();
  } finally {
    active = prev;
  }
}

/** Sets the guard (null: none) and gives back the one that was set: for a Tink's work around an async step. */
export function setWorkGuard(guard: WorkGuard | null): WorkGuard | null {
  const prev = active;
  active = guard;
  return prev;
}

const tooMuch = () => new WorkStopped("budget", "Stopped: too much to work out here.");

/** Work is being counted (a guard is set). */
export function workCounted(): boolean {
  return active !== null;
}

/** Units for each comparison of text in a sort (where work is counted). */
export const SORT_TEXT_UNITS = 2;

/** Spends n units of work; with no guard, nothing. */
export function spendWork(n: number): void {
  if (!active) return;
  active.left -= n;
  if (active.left < 0) throw tooMuch();
}

/** n characters read (compared, copied, hashed, written out): a unit for every 64. */
export function readChars(n: number): void {
  if (active) spendWork(Math.ceil(n / 64));
}

/** Steps a `/compute` may hold where work is counted. */
export const MAX_STEPS = 100;
export const TOO_MANY_STEPS = `A /compute can hold ${MAX_STEPS} steps at most.`;

/**
 * Writing a value out (stored, sent, hashed, made text): a unit for every 12 characters of what is written,
 * counted as its JSON with an entry (a value in a list, a name and its value in an object) as 32 and the
 * indent of each entry by its depth, as a Field is kept (written with an indent, so deep values cost more).
 */
export const OUT_CHARS = 12;
const ENTRY_CHARS = 32;
/** The most one value written out may cost (about four of the largest tables a Tink can hold). */
const MAX_OUTPUT = 4_000_000;

interface Size {
  /** Characters, an entry as 32 more. */
  w: number;
  /** Entries in all. */
  e: number;
  /** Depths of all entries, summed (each one level deeper than what holds it). */
  d: number;
}

// What is known of values already seen (where work is counted). Values are never changed once made, so
// each is measured once, when it is first written out, and never walked again.
const sizes = new WeakMap<object, Size>();
const nameCounts = new WeakMap<object, number>();

const leafSize = (x: unknown): number => (typeof x === "string" ? x.length + 2 : 6);
const weight = (s: Size): number => s.w + 2 * s.d;

/**
 * What writing v out costs, in characters (see OUT_CHARS), where work is counted (else 0). An object is
 * measured once ever, a unit an entry, and what it holds that is already known is not walked again: so a
 * value that holds another many times is counted at its full size without being walked more than once.
 */
export function sizeOf(v: unknown): number {
  if (!active) return 0;
  if (v === null || typeof v !== "object") return leafSize(v);
  const known = sizes.get(v);
  if (known !== undefined) return weight(known);
  const todo: object[] = [v];
  const open = new Set<object>();
  while (todo.length > 0) {
    const o = todo[todo.length - 1]!;
    if (sizes.has(o)) {
      todo.pop();
      continue;
    }
    open.add(o);
    const size: Size = { w: 2, e: 0, d: 0 };
    let entries = 0, pending = false;
    const add = (x: unknown, keyChars: number) => {
      entries++;
      size.w += keyChars + ENTRY_CHARS;
      size.e += 1;
      size.d += 1;
      if (x === null || typeof x !== "object") size.w += leafSize(x);
      else {
        const s = sizes.get(x);
        if (s !== undefined) {
          size.w += s.w;
          size.e += s.e;
          size.d += s.d + s.e;
        } else if (open.has(x)) size.w = Infinity;
        else {
          todo.push(x);
          pending = true;
        }
      }
    };
    if (Array.isArray(o)) for (const x of o) add(x, 0);
    else for (const k in o) if (Object.prototype.hasOwnProperty.call(o, k)) add((o as Record<string, unknown>)[k], k.length + 2);
    spendWork(1 + entries);
    if (pending && size.w !== Infinity) continue;
    todo.pop();
    open.delete(o);
    sizes.set(o, size);
  }
  return weight(sizes.get(v)!);
}

/** A value written out (a Tink's output, stored and sent; a key; a template's text): paid by its size. */
export function spendOutput(v: unknown): void {
  if (!active || v === null || v === undefined) return;
  const size = sizeOf(v);
  if (size > MAX_OUTPUT) throw tooMuch();
  spendWork(Math.ceil(size / OUT_CHARS));
}

/** JSON.stringify(v), paid for by its size first where work is counted. */
export function countedJson(v: unknown): string {
  if (active && v !== null && typeof v === "object") spendOutput(v);
  return JSON.stringify(v);
}

/** String(v), paid for first where work is counted when it is a list (written out with all it holds). */
export function countedString(v: unknown): string {
  if (typeof v === "string") return v;
  if (active && Array.isArray(v)) spendOutput(v);
  return String(v);
}

/** Number(v), the same: a list is written out as text first. */
export function countedNumber(v: unknown): number {
  if (active && Array.isArray(v)) spendOutput(v);
  return Number(v);
}

/**
 * A row spread into a new row or a calc's names (where work is counted): four units a name, twelve a name
 * in a row of more than 64 names (an object that large is slow to copy). A filter or map reads a row's
 * names where they are and pays nothing here. The count of a row's names is kept, not counted again.
 */
export function spendRowNames(r: unknown): void {
  if (!active || r === null || typeof r !== "object" || Array.isArray(r)) return;
  let names = nameCounts.get(r);
  if (names === undefined) {
    names = 0;
    for (const _ in r) names++;
    nameCounts.set(r, names);
  }
  spendWork(names > 64 ? names * 12 : names * 4);
}

/**
 * Before a value of `total` characters is made, `added` of them new: refused past 60,000 in one value or
 * 1,000,000 made in the run, before anything is built.
 */
export function makeChars(total: number, added = total): void {
  if (!active) return;
  active.made = (active.made ?? 0) + added;
  if (total > OUTPUT_LIMITS.valueChars || active.made > OUTPUT_LIMITS.runChars) throw tooMuch();
  readChars(added);
}

/**
 * Whether the pattern is found in the text, where work is counted (else undefined: the platform's own
 * patterns, as released). An AI's pattern nobody adopted never runs; the person's runs on the host's
 * matcher, never the platform's, and with none handed over it waits for a computer.
 */
export function countedMatch(pattern: string, text: string): boolean | undefined {
  if (!active && !standing) return undefined;
  if (active && !active.patterns) throw new WorkStopped("untrusted-pattern", UNTRUSTED_PATTERN_NOTE);
  const match = standing?.match;
  if (!match) throw new WorkStopped("pattern", PATTERN_NEEDS_COMPUTER);
  const used = active?.steps ?? 0;
  const left = MATCH_LIMITS.stepsPerRun - used;
  const r = match(pattern, text, Math.min(MATCH_LIMITS.stepsPerMatch, left));
  if ("refused" in r) {
    if (r.refused === "unsupported") throw new WorkStopped("pattern", PATTERN_NEEDS_COMPUTER);
    // Past the run's steps the run stops; past one match's bounds, this Tink says so and the run goes on.
    if (left < MATCH_LIMITS.stepsPerMatch) throw tooMuch();
    throw new WorkStopped("pattern", standing!.stopNote);
  }
  if (active) active.steps = used + r.steps;
  spendWork(2 + (r.steps >> 2)); // the matcher's steps are work too: one budget for the run
  readChars(text.length + pattern.length);
  return r.found;
}

/** A Tink's words use a pattern (every way the expression language compiles one from text). */
export function usesPattern(text: string): boolean {
  return /\bmatches\b/i.test(text);
}
