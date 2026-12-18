type TokenType =
  | "number"
  | "string"
  | "ident"
  | "op"
  | "lparen"
  | "rparen"
  | "comma"
  | "dot"
  | "eof";

interface Token {
  type: TokenType;
  value: string;
}

import { countedJson, countedMatch, countedNumber, countedString, makeChars, readChars, spendRowNames, spendWork, WorkStopped } from "./work.js";

/** String(v), its characters counted as read where work is counted (work.ts). */
function textOf(v: unknown): string {
  const s = countedString(v);
  readChars(s.length);
  return s;
}

const UNRESOLVED_IDENT = Symbol("unresolved_ident");

interface UnresolvedIdent {
  [UNRESOLVED_IDENT]: string;
}

function isUnresolved(v: unknown): v is UnresolvedIdent {
  return typeof v === "object" && v !== null && UNRESOLVED_IDENT in v;
}

function unwrap(v: unknown): unknown {
  return isUnresolved(v) ? undefined : v;
}

function unwrapOrBareString(v: unknown): unknown {
  return isUnresolved(v) ? v[UNRESOLVED_IDENT] : v;
}

const FORBIDDEN_PROPS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Collects what an expression did not understand instead of throwing.
 * `unresolved` holds bare names that were read as values (not as bare-word strings).
 */
export interface ExprDiagnostics {
  messages: string[];
  unresolved: Set<string>;
  skippedChars: string[];
}

export function newExprDiagnostics(): ExprDiagnostics {
  return { messages: [], unresolved: new Set(), skippedChars: [] };
}

function pushDiag(diag: ExprDiagnostics | null | undefined, msg: string): void {
  if (diag && !diag.messages.includes(msg)) diag.messages.push(msg);
}

export const EXPR_FUNCTIONS = [
  "contains",
  "startsWith",
  "endsWith",
  "matches",
  "len",
  "lower",
  "upper",
  "abs",
  "round",
  "num",
  "str",
] as const;

export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/** The closest word within two edits, or null. */
export function closestWord(word: string, candidates: readonly string[]): string | null {
  let best: string | null = null;
  let bestD = 3;
  const w = word.toLowerCase();
  for (const c of candidates) {
    const d = editDistance(w, c.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/**
 * An expression read once is kept (a few at a time), so a filter or map over many rows does not read its
 * text again for every row. Tokens are never changed once made; what tokenizing skipped is kept with them.
 */
const readExprs = new Map<string, { tokens: Token[]; skipped: string[] }>();

/** The tokens of an expression, read once and kept: the first reading pays for its characters, every later one for its tokens. */
function readExpr(input: string, diag?: ExprDiagnostics | null): Token[] {
  const kept = readExprs.get(input);
  if (kept) {
    spendWork(8 + kept.tokens.length * 2); // walked again
    if (diag) diag.skippedChars.push(...kept.skipped);
    return kept.tokens;
  }
  spendWork(16 + input.length * 4); // read and parsed
  const skipped: { skippedChars: string[] } = { skippedChars: [] };
  const tokens = tokenize(input, skipped as ExprDiagnostics);
  if (readExprs.size >= 32) readExprs.clear();
  readExprs.set(input, { tokens, skipped: skipped.skippedChars });
  if (diag) diag.skippedChars.push(...skipped.skippedChars);
  return tokens;
}

function tokenize(input: string, diag?: ExprDiagnostics | null): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = input.length;

  while (i < n) {
    const ch = input[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) || (ch === "." && i + 1 < n && /[0-9]/.test(input[i + 1]!))) {
      let start = i;
      let hasDot = false;
      while (i < n) {
        const c = input[i]!;
        if (/[0-9]/.test(c)) {
          i++;
        } else if (c === "." && !hasDot) {
          hasDot = true;
          i++;
        } else {
          break;
        }
      }
      tokens.push({ type: "number", value: input.slice(start, i) });
      continue;
    }

    // Quoted strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = "";
      while (i < n && input[i] !== quote) {
        if (input[i] === "\\" && i + 1 < n) {
          const next = input[i + 1]!;
          if (next === "n") str += "\n";
          else if (next === "t") str += "\t";
          else if (next === "r") str += "\r";
          else str += next;
          i += 2;
        } else {
          str += input[i]!;
          i++;
        }
      }
      if (i < n && input[i] === quote) {
        i++;
      }
      tokens.push({ type: "string", value: str });
      continue;
    }

    // Two-character operators
    const two = input.slice(i, i + 2);
    if (
      two === "==" ||
      two === "!=" ||
      two === "<=" ||
      two === ">=" ||
      two === "&&" ||
      two === "||"
    ) {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }

    // Single-character punctuation & operators
    if (ch === "(") {
      tokens.push({ type: "lparen", value: "(" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen", value: ")" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma", value: "," });
      i++;
      continue;
    }
    if (ch === ".") {
      tokens.push({ type: "dot", value: "." });
      i++;
      continue;
    }
    if ("=<>!+-*/%".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }

    // Identifiers and keywords
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i;
      i++;
      while (i < n && /[a-zA-Z0-9_$]/.test(input[i]!)) {
        i++;
      }
      tokens.push({ type: "ident", value: input.slice(start, i) });
      continue;
    }

    // Skip unknown characters gracefully, but remember them
    if (diag) diag.skippedChars.push(ch);
    i++;
  }

  tokens.push({ type: "eof", value: "" });
  return tokens;
}

/**
 * A row's names, read where they are: an expression's names are the row's own names first, then the
 * ones beside it (`row`, `value`, `index`). The row is never copied to make them names, so a wide row
 * costs no more to read than a narrow one.
 */
export const ROW_NAMES: unique symbol = Symbol("row names");
type Scope = Record<string, unknown> & { [ROW_NAMES]?: Record<string, unknown> };

function hasName(ctx: Scope, name: string): boolean {
  const row = ctx[ROW_NAMES];
  return (row !== undefined && Object.prototype.hasOwnProperty.call(row, name)) || Object.prototype.hasOwnProperty.call(ctx, name);
}

function nameOf(ctx: Scope, name: string): unknown {
  const row = ctx[ROW_NAMES];
  return row !== undefined && Object.prototype.hasOwnProperty.call(row, name) ? row[name] : ctx[name];
}

function getDefaultText(ctx: Scope): string {
  const text = nameOf(ctx, "text");
  if (typeof text === "string") return text;
  const value = nameOf(ctx, "value");
  if (typeof value === "string") return value;
  if (value !== undefined) {
    try {
      return textOf(countedJson(value));
    } catch (err) {
      if (err instanceof WorkStopped) throw err;
      return textOf(value);
    }
  }
  try {
    return textOf(countedJson(ctx));
  } catch (err) {
    if (err instanceof WorkStopped) throw err;
    return "";
  }
}

function callHelper(
  name: string,
  args: unknown[],
  ctx: Record<string, unknown>,
  diag?: ExprDiagnostics | null,
): unknown {
  const fn = name.toLowerCase();
  if (diag) {
    // Arguments read as bare-word strings are not unknown names.
    const bareIdx =
      fn === "contains" && args.length === 1
        ? [0]
        : fn === "contains" || fn === "startswith" || fn === "endswith" || fn === "matches"
          ? [1]
          : [];
    for (const i of bareIdx) {
      const a = args[i];
      if (isUnresolved(a)) diag.unresolved.delete(a[UNRESOLVED_IDENT]);
    }
  }
  const cleanArgs = args.map(unwrap);
  // Where work is counted (work.ts): every text given to a function is read.
  for (const a of cleanArgs) {
    if (typeof a === "string") readChars(a.length);
    else if (Array.isArray(a)) spendWork(1 + (a.length >> 3));
  }

  switch (fn) {
    case "contains": {
      if (cleanArgs.length === 1) {
        const haystack = getDefaultText(ctx);
        const needle = countedString(unwrapOrBareString(args[0]) ?? "");
        return haystack.includes(needle);
      }
      const target = cleanArgs[0];
      const needle = unwrapOrBareString(args[1]);
      if (Array.isArray(target)) {
        return target.includes(needle);
      }
      return countedString(target ?? "").includes(countedString(needle ?? ""));
    }
    case "startswith": {
      const target = countedString(cleanArgs[0] ?? "");
      const prefix = countedString(unwrapOrBareString(args[1]) ?? "");
      return target.startsWith(prefix);
    }
    case "endswith": {
      const target = countedString(cleanArgs[0] ?? "");
      const suffix = countedString(unwrapOrBareString(args[1]) ?? "");
      return target.endsWith(suffix);
    }
    case "matches": {
      const target = countedString(cleanArgs[0] ?? "");
      const pattern = countedString(unwrapOrBareString(args[1]) ?? "");
      // Where work is counted (work.ts): only the host's matcher, which cannot backtrack.
      const counted = countedMatch(pattern, target);
      if (counted !== undefined) return counted;
      try {
        return new RegExp(pattern).test(target);
      } catch {
        return false;
      }
    }
    case "len": {
      const val = cleanArgs[0];
      if (typeof val === "string" || Array.isArray(val)) return val.length;
      if (val && typeof val === "object") {
        spendRowNames(val);
        return Object.keys(val).length;
      }
      return 0;
    }
    case "lower":
    case "upper": {
      const s = countedString(cleanArgs[0] ?? "");
      makeChars(s.length);
      return fn === "lower" ? s.toLowerCase() : s.toUpperCase();
    }
    case "abs":
      return Math.abs(countedNumber(cleanArgs[0] ?? 0));
    case "round":
      return Math.round(countedNumber(cleanArgs[0] ?? 0));
    case "num":
      return countedNumber(cleanArgs[0] ?? 0);
    case "str":
      return textOf(cleanArgs[0] ?? "");
    default: {
      if (diag) {
        const s = closestWord(name, EXPR_FUNCTIONS);
        pushDiag(
          diag,
          s
            ? `Unknown function "${name}". Did you mean "${s}"?`
            : `Unknown function "${name}". Functions are: ${EXPR_FUNCTIONS.join(", ")}.`,
        );
      }
      return undefined;
    }
  }
}

function isEqual(a: unknown, b: unknown): boolean {
  const left = isUnresolved(a) && !isUnresolved(b) ? a[UNRESOLVED_IDENT] : unwrap(a);
  const right = isUnresolved(b) && !isUnresolved(a) ? b[UNRESOLVED_IDENT] : unwrap(b);

  if (left === right) return true;
  if (left == null || right == null) return left == null && right == null;
  if (typeof left === "number" && typeof right === "string" && right.trim() !== "") {
    return left === Number(right);
  }
  if (typeof right === "number" && typeof left === "string" && left.trim() !== "") {
    return Number(left) === right;
  }
  return textOf(left) === textOf(right);
}

class ExprParser {
  private tokens: Token[];
  private pos = 0;
  private ctx: Record<string, unknown>;
  private diag: ExprDiagnostics | null;
  private source: string;

  constructor(
    tokens: Token[],
    ctx: Record<string, unknown>,
    diag: ExprDiagnostics | null = null,
    source = "",
  ) {
    this.tokens = tokens;
    this.ctx = ctx;
    this.diag = diag;
    // Shown in a message as at most 200 characters: each message was made with the whole text, once per token
    // that could not be read, so 60,000 "/" took seconds (fuzz 19).
    const t = source.trim();
    this.source = t.length > 200 ? `${t.slice(0, 199)}…` : t;
  }

  /** True when the whole input was read. */
  atEnd(): boolean {
    return this.peek().type === "eof";
  }

  remainder(): string {
    return this.tokens
      .slice(this.pos)
      .filter((t) => t.type !== "eof")
      .map((t) => (t.type === "string" ? JSON.stringify(t.value) : t.value))
      .join(" ");
  }

  private peek(): Token {
    return this.tokens[this.pos] ?? { type: "eof", value: "" };
  }

  private next(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length) this.pos++;
    return tok;
  }

  parse(): unknown {
    if (this.peek().type === "eof") return undefined;
    return this.parseOr();
  }

  private parseOr(): unknown {
    let left = this.parseAnd();
    while (
      (this.peek().type === "op" && this.peek().value === "||") ||
      (this.peek().type === "ident" && this.peek().value.toLowerCase() === "or")
    ) {
      this.next();
      const right = this.parseAnd();
      left = Boolean(unwrap(left)) || Boolean(unwrap(right));
    }
    return left;
  }

  private parseAnd(): unknown {
    let left = this.parseEquality();
    while (
      (this.peek().type === "op" && this.peek().value === "&&") ||
      (this.peek().type === "ident" && this.peek().value.toLowerCase() === "and")
    ) {
      this.next();
      const right = this.parseEquality();
      left = Boolean(unwrap(left)) && Boolean(unwrap(right));
    }
    return left;
  }

  private parseEquality(): unknown {
    let left = this.parseComparison();
    while (
      this.peek().type === "op" &&
      (this.peek().value === "==" ||
        this.peek().value === "=" ||
        this.peek().value === "!=")
    ) {
      const op = this.next().value;
      const right = this.parseComparison();
      if (this.diag) {
        // `status = unpaid`: the unresolved side is a bare-word string, not an unknown name.
        if (isUnresolved(right) && !isUnresolved(left)) {
          this.diag.unresolved.delete(right[UNRESOLVED_IDENT]);
        } else if (isUnresolved(left) && !isUnresolved(right)) {
          this.diag.unresolved.delete(left[UNRESOLVED_IDENT]);
        } else if (isUnresolved(left) && isUnresolved(right)) {
          this.diag.unresolved.delete(right[UNRESOLVED_IDENT]);
        }
      }
      if (op === "!=") {
        left = !isEqual(left, right);
      } else {
        left = isEqual(left, right);
      }
    }
    return left;
  }

  private parseComparison(): unknown {
    let left = this.parseAdditive();
    while (
      this.peek().type === "op" &&
      (this.peek().value === "<" ||
        this.peek().value === "<=" ||
        this.peek().value === ">" ||
        this.peek().value === ">=")
    ) {
      const op = this.next().value;
      const right = this.parseAdditive();
      const l = unwrap(left);
      const r = unwrap(right);
      if (l == null || r == null) {
        left = false;
        continue;
      }
      const ln = countedNumber(l);
      const rn = countedNumber(r);
      const bothNum =
        typeof l !== "boolean" &&
        typeof r !== "boolean" &&
        !Number.isNaN(ln) &&
        !Number.isNaN(rn) &&
        countedString(l).trim() !== "" &&
        countedString(r).trim() !== "";
      const a = bothNum ? ln : textOf(l);
      const b = bothNum ? rn : textOf(r);
      if (op === "<") left = a < b;
      else if (op === "<=") left = a <= b;
      else if (op === ">") left = a > b;
      else left = a >= b;
    }
    return left;
  }

  private parseAdditive(): unknown {
    let left = this.parseMultiplicative();
    while (
      this.peek().type === "op" &&
      (this.peek().value === "+" || this.peek().value === "-")
    ) {
      const op = this.next().value;
      const right = this.parseMultiplicative();
      const l = unwrap(left);
      const r = unwrap(right);
      if (op === "+") {
        if (typeof l === "string" || typeof r === "string") {
          const a = countedString(l ?? ""), b = countedString(r ?? "");
          makeChars(a.length + b.length); // before the text is made (work.ts)
          left = a + b;
        } else {
          left = countedNumber(l ?? 0) + countedNumber(r ?? 0);
        }
      } else {
        left = countedNumber(l ?? 0) - countedNumber(r ?? 0);
      }
    }
    return left;
  }

  private parseMultiplicative(): unknown {
    let left = this.parseUnary();
    while (
      this.peek().type === "op" &&
      (this.peek().value === "*" ||
        this.peek().value === "/" ||
        this.peek().value === "%")
    ) {
      const op = this.next().value;
      const right = this.parseUnary();
      const l = countedNumber(unwrap(left) ?? 0);
      const r = countedNumber(unwrap(right) ?? 0);
      if ((op === "/" || op === "%") && r === 0) {
        pushDiag(this.diag, `Division by zero in "${this.source}".`);
      }
      if (op === "*") left = l * r;
      else if (op === "/") left = r === 0 ? 0 : l / r;
      else left = r === 0 ? 0 : l % r;
    }
    return left;
  }

  private parseUnary(): unknown {
    const tok = this.peek();
    if (
      (tok.type === "op" && tok.value === "!") ||
      (tok.type === "ident" && tok.value.toLowerCase() === "not")
    ) {
      this.next();
      return !Boolean(unwrap(this.parseUnary()));
    }
    if (tok.type === "op" && tok.value === "-") {
      this.next();
      return -countedNumber(unwrap(this.parseUnary()) ?? 0);
    }
    return this.parsePrimary();
  }

  private parsePrimary(): unknown {
    const tok = this.peek();

    if (tok.type === "number") {
      this.next();
      return Number(tok.value);
    }

    if (tok.type === "string") {
      this.next();
      return tok.value;
    }

    if (tok.type === "lparen") {
      this.next();
      const val = this.parseOr();
      if (this.peek().type === "rparen") {
        this.next();
      } else {
        pushDiag(this.diag, `Missing ")" in "${this.source}".`);
      }
      return val;
    }

    if (tok.type === "ident") {
      this.next();
      const lower = tok.value.toLowerCase();
      if (lower === "true") return true;
      if (lower === "false") return false;
      if (lower === "null") return null;

      // Function call
      if (this.peek().type === "lparen") {
        this.next();
        const args: unknown[] = [];
        if (this.peek().type !== "rparen" && this.peek().type !== "eof") {
          args.push(this.parseOr());
          while (this.peek().type === "comma") {
            this.next();
            args.push(this.parseOr());
          }
        }
        if (this.peek().type === "rparen") {
          this.next();
        } else {
          pushDiag(this.diag, `Missing ")" in "${this.source}".`);
        }
        return callHelper(tok.value, args, this.ctx, this.diag);
      }

      // Dotted property path
      const segments = [tok.value];
      while (this.peek().type === "dot") {
        this.next();
        if (this.peek().type === "ident" || this.peek().type === "number") {
          segments.push(this.next().value);
        } else {
          break;
        }
      }

      const first = segments[0]!;
      if (FORBIDDEN_PROPS.has(first)) return undefined;

      if (!hasName(this.ctx, first)) {
        if (this.diag && first.toLowerCase() !== "and" && first.toLowerCase() !== "or" && first.toLowerCase() !== "not") {
          this.diag.unresolved.add(first);
        }
        if (segments.length === 1) {
          return { [UNRESOLVED_IDENT]: first } satisfies UnresolvedIdent;
        }
        return undefined;
      }

      let cur: unknown = nameOf(this.ctx, first);
      for (let i = 1; i < segments.length; i++) {
        const seg = segments[i]!;
        if (FORBIDDEN_PROPS.has(seg) || cur == null || typeof cur !== "object") {
          return undefined;
        }
        if (!Object.prototype.hasOwnProperty.call(cur, seg)) {
          return undefined;
        }
        cur = (cur as Record<string, unknown>)[seg];
      }
      return cur;
    }

    if (tok.type === "eof") {
      pushDiag(this.diag, `"${this.source}" is incomplete.`);
    } else {
      pushDiag(this.diag, `Could not read "${this.source}": unexpected "${tok.value}".`);
    }
    return undefined;
  }
}

export function evaluateExpr(expr: string, ctx: Record<string, unknown> = {}): unknown {
  const tokens = readExpr(expr);
  const parser = new ExprParser(tokens, ctx);
  return unwrap(parser.parse());
}

/**
 * Like evaluateExpr, but never throws and records what it did not understand in `diag`:
 * unknown functions, unreadable input, missing parentheses, division by zero, and the
 * bare names it could not resolve (`diag.unresolved`, for the caller to judge).
 */
export function evaluateExprChecked(
  expr: string,
  ctx: Record<string, unknown>,
  diag: ExprDiagnostics,
): unknown {
  try {
    const tokens = readExpr(expr, diag);
    if (diag.skippedChars.length > 0) {
      pushDiag(diag, `Could not read "${expr.trim()}": unexpected "${diag.skippedChars[0]}".`);
      diag.skippedChars.length = 0;
    }
    const parser = new ExprParser(tokens, ctx, diag, expr);
    if (parser.atEnd()) {
      pushDiag(diag, "The expression is empty.");
      return undefined;
    }
    const out = unwrap(parser.parse());
    if (!parser.atEnd()) {
      pushDiag(diag, `Could not read "${expr.trim()}" (stopped at "${parser.remainder()}").`);
    }
    return out;
  } catch (err) {
    if (err instanceof WorkStopped) throw err; // a counted run's stop is not the expression's fault
    pushDiag(diag, `Could not read "${expr.trim()}": ${err instanceof Error ? err.message : String(err)}.`);
    return undefined;
  }
}

export function evaluatePredicate(
  expr: string,
  ctx: Record<string, unknown> = {},
): boolean {
  return Boolean(evaluateExpr(expr, ctx));
}
