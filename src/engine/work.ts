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

/**
 * A step reads its whole input (where work is counted): a unit for every item (a value, a key) and for
 * every 64 characters of text and keys, `times` over (a sort reads its rows about log2(rows) times). Spent as it walks,
 * so a big value stops the walk itself.
 */
export function readValue(v: unknown, times = 1): void {
  if (!active) return;
  let chars = 0, nodes = 0;
  const stack: unknown[] = [v];
  while (stack.length > 0) {
    const x = stack.pop();
    nodes++;
    if (typeof x === "string") chars += x.length;
    else if (Array.isArray(x)) for (const y of x) stack.push(y);
    else if (x !== null && typeof x === "object") {
      for (const [k, y] of Object.entries(x)) {
        chars += k.length;
        stack.push(y);
      }
    }
    if (nodes >= 512 || chars >= 32_768) {
      spendWork(times * (nodes + (chars >> 6)));
      nodes = chars = 0;
    }
  }
  spendWork(times * (nodes + Math.ceil(chars / 64)));
}

/**
 * Rows copied into an expression's names (where work is counted): a unit a name, eight a name for a row of
 * more than 64 names (an object that large is slow to copy).
 */
export function spendNames(v: unknown): void {
  if (!active) return;
  const rows = Array.isArray(v) ? v : [v];
  let units = 0;
  for (const r of rows) {
    if (r !== null && typeof r === "object" && !Array.isArray(r)) {
      let names = 0;
      for (const _ in r) names++;
      units += names > 64 ? names * 8 : names;
    }
    if (units >= 4096) {
      spendWork(units);
      units = 0;
    }
  }
  spendWork(units);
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
