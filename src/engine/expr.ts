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

function tokenize(input: string): Token[] {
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

    // Skip unknown characters gracefully
    i++;
  }

  tokens.push({ type: "eof", value: "" });
  return tokens;
}

function getDefaultText(ctx: Record<string, unknown>): string {
  if (typeof ctx.text === "string") return ctx.text;
  if (typeof ctx.value === "string") return ctx.value;
  if (ctx.value !== undefined) {
    try {
      return JSON.stringify(ctx.value);
    } catch {
      return String(ctx.value);
    }
  }
  try {
    return JSON.stringify(ctx);
  } catch {
    return "";
  }
}

function callHelper(
  name: string,
  args: unknown[],
  ctx: Record<string, unknown>,
): unknown {
  const fn = name.toLowerCase();
  const cleanArgs = args.map(unwrap);

  switch (fn) {
    case "contains": {
      if (cleanArgs.length === 1) {
        const haystack = getDefaultText(ctx);
        const needle = String(unwrapOrBareString(args[0]) ?? "");
        return haystack.includes(needle);
      }
      const target = cleanArgs[0];
      const needle = unwrapOrBareString(args[1]);
      if (Array.isArray(target)) {
        return target.includes(needle);
      }
      return String(target ?? "").includes(String(needle ?? ""));
    }
    case "startswith": {
      const target = String(cleanArgs[0] ?? "");
      const prefix = String(unwrapOrBareString(args[1]) ?? "");
      return target.startsWith(prefix);
    }
    case "endswith": {
      const target = String(cleanArgs[0] ?? "");
      const suffix = String(unwrapOrBareString(args[1]) ?? "");
      return target.endsWith(suffix);
    }
    case "matches": {
      const target = String(cleanArgs[0] ?? "");
      const pattern = String(unwrapOrBareString(args[1]) ?? "");
      try {
        return new RegExp(pattern).test(target);
      } catch {
        return false;
      }
    }
    case "len": {
      const val = cleanArgs[0];
      if (typeof val === "string" || Array.isArray(val)) return val.length;
      if (val && typeof val === "object") return Object.keys(val).length;
      return 0;
    }
    case "lower":
      return String(cleanArgs[0] ?? "").toLowerCase();
    case "upper":
      return String(cleanArgs[0] ?? "").toUpperCase();
    case "abs":
      return Math.abs(Number(cleanArgs[0] ?? 0));
    case "round":
      return Math.round(Number(cleanArgs[0] ?? 0));
    case "num":
      return Number(cleanArgs[0] ?? 0);
    case "str":
      return String(cleanArgs[0] ?? "");
    default:
      return undefined;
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
  return String(left) === String(right);
}

class ExprParser {
  private tokens: Token[];
  private pos = 0;
  private ctx: Record<string, unknown>;

  constructor(tokens: Token[], ctx: Record<string, unknown>) {
    this.tokens = tokens;
    this.ctx = ctx;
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
      const ln = Number(l);
      const rn = Number(r);
      const bothNum =
        typeof l !== "boolean" &&
        typeof r !== "boolean" &&
        !Number.isNaN(ln) &&
        !Number.isNaN(rn) &&
        String(l).trim() !== "" &&
        String(r).trim() !== "";
      const a = bothNum ? ln : String(l);
      const b = bothNum ? rn : String(r);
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
          left = String(l ?? "") + String(r ?? "");
        } else {
          left = Number(l ?? 0) + Number(r ?? 0);
        }
      } else {
        left = Number(l ?? 0) - Number(r ?? 0);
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
      const l = Number(unwrap(left) ?? 0);
      const r = Number(unwrap(right) ?? 0);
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
      return -Number(unwrap(this.parseUnary()) ?? 0);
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
        }
        return callHelper(tok.value, args, this.ctx);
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

      if (!Object.prototype.hasOwnProperty.call(this.ctx, first)) {
        if (segments.length === 1) {
          return { [UNRESOLVED_IDENT]: first } satisfies UnresolvedIdent;
        }
        return undefined;
      }

      let cur: unknown = this.ctx[first];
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

    return undefined;
  }
}

export function evaluateExpr(expr: string, ctx: Record<string, unknown> = {}): unknown {
  const tokens = tokenize(expr);
  const parser = new ExprParser(tokens, ctx);
  return unwrap(parser.parse());
}

export function evaluatePredicate(
  expr: string,
  ctx: Record<string, unknown> = {},
): boolean {
  return Boolean(evaluateExpr(expr, ctx));
}
