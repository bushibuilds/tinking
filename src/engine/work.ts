/**
 * Counted work, for a run of pure steps only (FieldStore.reactToChange's `pure` option, used where a
 * Field is kept for someone else and the run must end in bounded time). With no guard set, which is
 * every run on a person's own computer, nothing here does anything.
 *
 * A guard is set around one Tink's work and taken off right after it (no await in between):
 * - every expression evaluated, every row a compute step visits, every template filled and every line
 *   of a table read spends from one budget for the whole run; past it, the work stops (WorkStopped);
 * - a pattern (`matches`) runs only when the guard allows patterns (a Tink the person wrote or adopted),
 *   and then only a short one, on a text of bounded length, with no quantifier on a group that itself
 *   repeats or chooses (the shapes that can take exponential time), and few unbounded repeats.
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
  /** A pattern may run (bounded) for this Tink. */
  patterns: boolean;
}

export const PATTERN_LIMITS = { patternChars: 200, textChars: 10_000, unboundedRepeats: 3 } as const;
export const UNTRUSTED_PATTERN_NOTE = "Uses a pattern. Adopt it to work it out.";

let active: WorkGuard | null = null;

/**
 * Standing bounds, for an engine that runs where a Field is kept for its person (inside the cloud's
 * object), so a person's own slow pattern cannot hold the Field. Set once by that host; never set on
 * a person's own computer, where nothing here does anything. With bounds set, every run (FieldStore's
 * run and reactToChange) gets its own budget of work, and a pattern anywhere is checked before it runs.
 */
export interface WorkBounds {
  maxWork: number;
  stopNote: string;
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

/** Spends n units of work; with no guard, nothing. */
export function spendWork(n: number): void {
  if (!active) return;
  active.left -= n;
  if (active.left < 0) throw new WorkStopped("budget", "Stopped: too much to work out here.");
}

/** Before a pattern runs: with no guard, nothing; with one, the pattern and its text must pass. */
export function checkPatternUse(pattern: string, text: string): void {
  if (!active && !standing) return;
  if (active && !active.patterns) throw new WorkStopped("untrusted-pattern", UNTRUSTED_PATTERN_NOTE);
  const why = unsafePattern(pattern) ??
    (text.length > PATTERN_LIMITS.textChars ? `The text given to a pattern can be ${PATTERN_LIMITS.textChars.toLocaleString("en-US")} characters at most here.` : null);
  if (why) throw new WorkStopped("pattern", why);
  spendWork(1 + Math.ceil(text.length / 64));
}

/** A Tink's words use a pattern (every way the expression language compiles one from text). */
export function usesPattern(text: string): boolean {
  return /\bmatches\b/i.test(text);
}

/**
 * Why a pattern may not run in a counted run, or null. Conservative: refuses when unsure.
 * Refused: longer than 200 characters; a back-reference; a quantifier other than `?` on a group that
 * itself repeats or chooses (`(a+)+`, `(a*)*`, `(a|aa)+`, `(?:a{2,})*`); more than three unbounded
 * repeats in all (`.*.*.*.*`).
 */
export function unsafePattern(p: string): string | null {
  if (p.length > PATTERN_LIMITS.patternChars) return `A pattern can be ${PATTERN_LIMITS.patternChars} characters at most here.`;
  const nested = "This pattern repeats a part that itself repeats or chooses, which can take too long. Write it more simply.";
  // Each open group: does it repeat or choose inside?
  const stack: Array<{ inner: boolean }> = [{ inner: false }];
  let unbounded = 0;
  /** The thing just before the current position: a group that repeats or chooses inside, or anything else. */
  let lastGroupInner: boolean | null = null;
  let i = 0;
  const quantifierAt = (j: number): { len: number; unbounded: boolean; onlyOptional: boolean } | null => {
    const c = p[j];
    if (c === "*" || c === "+") return { len: 1 + (p[j + 1] === "?" || p[j + 1] === "+" ? 1 : 0), unbounded: true, onlyOptional: false };
    if (c === "?") return { len: 1 + (p[j + 1] === "?" ? 1 : 0), unbounded: false, onlyOptional: true };
    if (c === "{") {
      const m = /^\{(\d*)(,?)(\d*)\}/.exec(p.slice(j));
      if (!m || (m[1] === "" && m[3] === "")) return null;
      const max = m[2] === "" ? Number(m[1]) : m[3] === "" ? Infinity : Number(m[3]);
      return { len: m[0].length + (p[j + m[0].length] === "?" ? 1 : 0), unbounded: max === Infinity || max > 20, onlyOptional: max <= 1 };
    }
    return null;
  };
  while (i < p.length) {
    const c = p[i]!;
    if (c === "\\") {
      const n = p[i + 1] ?? "";
      if (/[1-9]/.test(n) || n === "k") return "A pattern cannot refer back to a part of itself here.";
      lastGroupInner = null;
      i += 2;
      continue;
    }
    if (c === "[") {
      // A class: skip to its end (what is inside never repeats by itself).
      let j = i + 1;
      if (p[j] === "^") j++;
      if (p[j] === "]") j++;
      while (j < p.length && p[j] !== "]") j += p[j] === "\\" ? 2 : 1;
      i = j + 1;
      lastGroupInner = null;
      continue;
    }
    if (c === "(") {
      stack.push({ inner: false });
      i += p[i + 1] === "?" ? (p[i + 2] === "<" && p[i + 3] !== "=" && p[i + 3] !== "!" ? p.indexOf(">", i) + 1 - i : p[i + 2] === "<" ? 4 : 3) : 1;
      lastGroupInner = null;
      continue;
    }
    if (c === ")") {
      const g = stack.length > 1 ? stack.pop()! : { inner: false };
      lastGroupInner = g.inner;
      if (g.inner) stack[stack.length - 1]!.inner = true;
      i++;
      continue;
    }
    if (c === "|") {
      stack[stack.length - 1]!.inner = true;
      lastGroupInner = null;
      i++;
      continue;
    }
    const q = quantifierAt(i);
    if (q) {
      if (lastGroupInner === true && !q.onlyOptional) return nested;
      if (q.unbounded && ++unbounded > PATTERN_LIMITS.unboundedRepeats) return "This pattern repeats too many parts, which can take too long. Write it more simply.";
      stack[stack.length - 1]!.inner = true;
      lastGroupInner = null;
      i += q.len;
      continue;
    }
    lastGroupInner = null;
    i++;
  }
  return null;
}
