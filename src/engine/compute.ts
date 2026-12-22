import { fs, path } from "./host.js";
import type { AttachmentItem, ParsedCard } from "../types.js";
import {
  closestWord,
  evaluateExpr,
  evaluateExprChecked,
  evaluatePredicate,
  newExprDiagnostics,
  type ExprDiagnostics,
  ROW_NAMES,
} from "./expr.js";
import { readAssetBuffer } from "./media.js";
import { countedJson, countedNumber, countedString, makeChars, MAX_STEPS, readChars, SORT_TEXT_UNITS, spendRowNames, spendWork, TOO_MANY_STEPS, workCounted, WorkStopped } from "./work.js";

const FORBIDDEN_PROPS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** What an expression in a filter or map sees for one row: the row's own names, then `row`, `value`, `index`. */
function rowScope(item: unknown, index: number): Record<string, unknown> {
  const ctx: Record<string | symbol, unknown> = { row: item, value: item, index };
  if (isPlainObject(item)) ctx[ROW_NAMES] = item;
  return ctx as Record<string, unknown>;
}

function coerceScalar(raw: string): unknown {
  const s = raw.trim();
  if (s === "") return "";
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null") return null;
  if (/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) {
    const n = Number(s);
    if (!Number.isNaN(n)) return n;
  }
  return s;
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  let quoteChar = "";

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === quoteChar) {
        if (line[i + 1] === quoteChar) {
          cur += quoteChar;
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"' || ch === "'") {
      inQuotes = true;
      quoteChar = ch;
    } else if (ch === delimiter) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseMarkdownTable(lines: string[]): Record<string, unknown>[] {
  const cleanLines = lines
    .map((l) => l.trim())
    .filter((l) => l.includes("|"));
  if (cleanLines.length < 2) return [];

  const splitRow = (row: string): string[] => {
    let r = row.trim();
    if (r.startsWith("|")) r = r.slice(1);
    if (r.endsWith("|")) r = r.slice(0, -1);
    return r.split("|").map((c) => c.trim());
  };

  const headers = splitRow(cleanLines[0]!);
  const rows: Record<string, unknown>[] = [];

  for (let i = 1; i < cleanLines.length; i++) {
    const line = cleanLines[i]!;
    // Skip separator row like | --- | ---: |
    if (/^\|?[\s:|-]+\|?$/.test(line) && line.includes("-")) {
      continue;
    }
    const vals = splitRow(line);
    const obj: Record<string, unknown> = {};
    for (let j = 0; j < headers.length; j++) {
      const key = headers[j] || `col_${j}`;
      if (FORBIDDEN_PROPS.has(key)) continue;
      obj[key] = coerceScalar(vals[j] ?? "");
    }
    rows.push(obj);
  }
  return rows;
}

function parseCsvOrTsv(
  lines: string[],
  delimiter: string,
): Record<string, unknown>[] {
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  if (nonEmpty.length < 2) return [];
  const headers = parseDelimitedLine(nonEmpty[0]!, delimiter);
  const rows: Record<string, unknown>[] = [];
  for (let i = 1; i < nonEmpty.length; i++) {
    const vals = parseDelimitedLine(nonEmpty[i]!, delimiter);
    const obj: Record<string, unknown> = {};
    for (let j = 0; j < headers.length; j++) {
      const key = headers[j] || `col_${j}`;
      if (FORBIDDEN_PROPS.has(key)) continue;
      obj[key] = coerceScalar(vals[j] ?? "");
    }
    rows.push(obj);
  }
  return rows;
}

export function parseStructuredText(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  // Where work is counted (work.ts): a table is read once a run, five units for four characters.
  spendWork(1 + trimmed.length + (trimmed.length >> 2));

  // 1. Try JSON
  if (
    trimmed.startsWith("[") ||
    trimmed.startsWith("{") ||
    trimmed.startsWith('"')
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // fall through
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  // 2. Markdown pipe table
  if (lines.length >= 2 && lines[0]!.includes("|") && lines[1]!.includes("|")) {
    const table = parseMarkdownTable(lines);
    if (table.length > 0) return table;
  }

  // 3. CSV / TSV
  if (lines.length >= 2) {
    if (lines[0]!.includes("\t") && lines[1]!.includes("\t")) {
      return parseCsvOrTsv(lines, "\t");
    }
    if (lines[0]!.includes(",") && lines[1]!.includes(",")) {
      return parseCsvOrTsv(lines, ",");
    }
  }

  // 4. Plain lines
  return lines;
}

interface DataBracketSpec {
  fields?: string[];
  specifics?: string[];
}

function extractBracketSpec(body: string): {
  spec: DataBracketSpec | null;
  payload: string;
} {
  const lines = body.split(/\r?\n/);
  const first = (lines[0] ?? "").trim();
  const match = first.match(/^\[([^\]]+)\]$/);
  if (!match) {
    return { spec: null, payload: body };
  }

  const inner = match[1]!;
  // Only treat as bracket spec if it contains `fields:` or `specifics:`
  if (!/\b(?:fields|specifics)\s*:/i.test(inner)) {
    return { spec: null, payload: body };
  }

  const spec: DataBracketSpec = {};
  const parts = inner.split(";").map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const fm = part.match(/^fields\s*:\s*(\S.*)$/i);
    if (fm?.[1]) {
      spec.fields = fm[1]
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean);
      continue;
    }
    const sm = part.match(/^specifics\s*:\s*(\S.*)$/i);
    if (sm?.[1]) {
      spec.specifics = sm[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  return {
    spec,
    payload: lines.slice(1).join("\n").trim(),
  };
}

export function loadDataCard(
  parsed: ParsedCard,
  workspaceDir: string,
  attachments?: AttachmentItem[],
  dataDir?: string,
): unknown {
  const { spec, payload } = extractBracketSpec(parsed.body);
  let data: unknown;

  const cleanedPayload = payload.replace(/\[\[file:[^\][]+\]\]/g, "").trim();

  if (parsed.dataFile) {
    const rel = parsed.dataFile;
    if (rel.includes("\0") || rel.split(/[\\/]/).includes("..")) {
      throw new Error(`Data file path escapes workspace: ${rel}`);
    }
    const baseDir = path.resolve(workspaceDir);
    const resolved = path.resolve(baseDir, rel);
    if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
      throw new Error(`Data file path escapes workspace: ${rel}`);
    }
    const realBase = fs.realpathSync(baseDir);
    const realResolved = fs.realpathSync(resolved);
    if (realResolved !== realBase && !realResolved.startsWith(realBase + path.sep)) {
      throw new Error(`Data file symlink escapes workspace: ${rel}`);
    }
    const content = fs.readFileSync(realResolved, "utf8");
    const ext = path.extname(resolved).toLowerCase();
    if (ext === ".json") {
      data = JSON.parse(content);
    } else if (ext === ".csv") {
      data = parseCsvOrTsv(content.split(/\r?\n/), ",");
    } else if (ext === ".tsv") {
      data = parseCsvOrTsv(content.split(/\r?\n/), "\t");
    } else {
      data = parseStructuredText(content);
    }
  } else if (cleanedPayload) {
    data = parseStructuredText(cleanedPayload);
  } else if (attachments && attachments.length > 0) {
    const dataAttachment = attachments.find((a) => {
      const ext = path.extname(a.name).toLowerCase();
      return (
        ext === ".json" ||
        ext === ".csv" ||
        ext === ".tsv" ||
        a.mimeType === "application/json" ||
        a.mimeType === "text/csv" ||
        Boolean(a.textExcerpt)
      );
    });
    if (dataAttachment) {
      let content = dataAttachment.textExcerpt ?? "";
      if (dataDir) {
        try {
          const loaded = readAssetBuffer(dataDir, dataAttachment.assetId);
          content = loaded.buffer.toString("utf8");
        } catch {
          // fall back to textExcerpt
        }
      }
      const ext = path.extname(dataAttachment.name).toLowerCase();
      if (ext === ".json") {
        data = JSON.parse(content);
      } else if (ext === ".csv") {
        data = parseCsvOrTsv(content.split(/\r?\n/), ",");
      } else if (ext === ".tsv") {
        data = parseCsvOrTsv(content.split(/\r?\n/), "\t");
      } else {
        data = parseStructuredText(content);
      }
    } else {
      data = [];
    }
  } else {
    data = parseStructuredText(payload);
  }

  // Apply bracket filter / projection if array
  if (spec && Array.isArray(data)) {
    let rows: unknown[] = data;
    if (spec.specifics && spec.specifics.length > 0) {
      rows = rows.filter((row, index) => {
        const ctx: Record<string, unknown> = {
          row,
          value: row,
          index,
          ...(isPlainObject(row) ? row : {}),
        };
        return spec.specifics!.every((expr) => evaluatePredicate(expr, ctx));
      });
    }
    if (spec.fields && spec.fields.length > 0) {
      rows = rows.map((row) => {
        if (!isPlainObject(row)) return row;
        const out: Record<string, unknown> = {};
        for (const f of spec.fields!) {
          out[f] = row[f];
        }
        return out;
      });
    }
    data = rows;
  }

  if (parsed.dataDepth === "shallow" && Array.isArray(data)) {
    const firstObj = data.find((r) => isPlainObject(r)) as
      | Record<string, unknown>
      | undefined;
    return {
      count: data.length,
      fields: firstObj ? Object.keys(firstObj) : [],
      sample: data.slice(0, 3),
    };
  }

  return data;
}

function splitPipelineStages(pipeline: string): string[] {
  const stages: string[] = [];
  let cur = "";
  let inQuote: string | null = null;
  let depth = 0;

  for (let i = 0; i < pipeline.length; i++) {
    const ch = pipeline[i]!;
    if (inQuote) {
      cur += ch;
      if (ch === "\\" && i + 1 < pipeline.length) {
        cur += pipeline[i + 1]!;
        i++;
      } else if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      inQuote = ch;
      cur += ch;
      continue;
    }

    if (ch === "(") {
      depth++;
      cur += ch;
      continue;
    }
    if (ch === ")") {
      if (depth > 0) depth--;
      cur += ch;
      continue;
    }

    // Don't split on logical OR `||`
    if (ch === "|" && depth === 0) {
      if (pipeline[i + 1] === "|") {
        cur += "||";
        i++;
        continue;
      }
      const trimmed = cur.trim();
      if (trimmed) stages.push(trimmed);
      cur = "";
      continue;
    }

    if (ch === "\n" && depth === 0) {
      const trimmed = cur.trim();
      if (trimmed && !trimmed.startsWith("#") && !trimmed.startsWith("//")) {
        stages.push(trimmed);
      }
      cur = "";
      continue;
    }

    cur += ch;
  }

  const tail = cur.trim();
  if (tail && !tail.startsWith("#") && !tail.startsWith("//")) {
    stages.push(tail);
  }
  return stages;
}

function getField(item: unknown, field?: string): unknown {
  if (!field) return item;
  if (!isPlainObject(item)) return undefined;
  const parts = field.split(".");
  let cur: unknown = item;
  for (const part of parts) {
    if (FORBIDDEN_PROPS.has(part) || !isPlainObject(cur)) return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

function renderTemplate(tpl: string, item: unknown): string {
  return fillTemplate(tpl, (key) => {
    if (key === "value" || key === ".") {
      if (!isPlainObject(item)) return String(item ?? "");
      return countedJson(item);
    }
    const val = getField(item, key);
    return val == null ? "" : countedString(val);
  });
}

/**
 * What `tpl.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, key) => fill(key))` gave, read once from left to
 * right. The pattern read a run of spaces after `{{` again for each way to split it, and a run of `{`
 * again from each.
 */
function fillTemplate(tpl: string, fill: (key: string) => string): string {
  let out = "", from = 0, at = 0, close = -1;
  for (;;) {
    const open = tpl.indexOf("{{", at);
    if (open < 0) break;
    if (close < open + 2) close = tpl.indexOf("}", open + 2);
    if (close < 0) break;
    if (close === open + 2 || tpl[close + 1] !== "}") {
      at = open + 1;
      continue;
    }
    const raw = tpl.slice(open + 2, close);
    const piece = tpl.slice(from, open) + fill(raw.trim() || raw.slice(-1));
    makeChars(out.length + piece.length, piece.length); // before the text is made (work.ts)
    out += piece;
    from = at = close + 2;
  }
  const tail = tpl.slice(from);
  makeChars(out.length + tail.length, tail.length);
  return out + tail;
}

function extractNumbers(arr: unknown[], field?: string): number[] {
  spendWork(arr.length);
  const nums: number[] = [];
  for (const item of arr) {
    const raw = field ? getField(item, field) : item;
    const n = countedNumber(raw);
    if (!Number.isNaN(n) && raw !== "" && raw != null) {
      nums.push(n);
    }
  }
  return nums;
}

export const COMPUTE_STEPS = [
  "filter",
  "sort",
  "pick",
  "map",
  "dedupe",
  "group",
  "sum",
  "avg",
  "min",
  "max",
  "count",
  "limit",
  "take",
  "template",
  "calc",
  "field",
] as const;

export interface FieldQueryData {
  cards: Record<string, unknown>[];
  boxes: Record<string, unknown>[];
}

const ROW_CTX_NAMES = ["row", "value", "index"];

/** Union of keys over the first rows of a table, or null when the value is not a table. */
function columnsOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const cols = new Set<string>();
  let seenObj = false;
  const n = Math.min(value.length, 50);
  for (let i = 0; i < n; i++) {
    const r = value[i];
    if (isPlainObject(r)) {
      seenObj = true;
      const keys = Object.keys(r);
      spendWork(1 + keys.length * 2);
      for (const k of keys) cols.add(k);
    }
  }
  return seenObj ? [...cols] : null;
}

class StageChecker {
  readonly messages: string[] = [];
  push(msg: string): void {
    if (!this.messages.includes(msg)) this.messages.push(msg);
  }
  /** Reports a field name that is not a column of the current table. */
  column(field: string | undefined, current: unknown, op?: string): void {
    const cols = columnsOf(current);
    if (!cols) return;
    if (!field) {
      if (op) this.push(`${op} needs a column, like: ${op} ${cols[0] ?? "qty"}. Columns are: ${cols.join(", ")}.`);
      return;
    }
    const head = field.split(".")[0]!;
    if (!cols.includes(head)) {
      this.push(`No column "${head}". Columns are: ${cols.join(", ")}.`);
    }
  }
  /** Reports names an expression could not resolve against a table row or a context. */
  names(diag: ExprDiagnostics, current: unknown, extra: string[]): void {
    for (const m of diag.messages) this.push(m);
    if (diag.unresolved.size === 0) return;
    const cols = columnsOf(current);
    for (const name of diag.unresolved) {
      if (extra.includes(name)) continue;
      if (cols) {
        if (!cols.includes(name)) {
          this.push(`No column "${name}". Columns are: ${cols.join(", ")}.`);
        }
      } else {
        this.push(`Unknown name "${name}". Names you can use: ${extra.join(", ")}.`);
      }
    }
  }
}

export interface ComputeResult {
  output: unknown;
  diagnostics: string[];
}

/** Runs a pipeline and reports, in plain sentences, every step or name it did not understand. */
export function runComputePipelineChecked(
  pipeline: string,
  input: unknown,
  fieldData?: () => FieldQueryData,
): ComputeResult {
  const checker = new StageChecker();
  let output: unknown;
  try {
    output = runPipeline(pipeline, input, checker, fieldData);
  } catch (err) {
    if (err instanceof WorkStopped) throw err; // a counted run's stop is not the pipeline's fault
    checker.push(err instanceof Error ? err.message : String(err));
    output = null;
  }
  if (!pipeline.trim()) checker.push("No steps. Try: filter qty > 2 | sum qty");
  return { output, diagnostics: checker.messages };
}

export function runComputePipeline(
  pipeline: string,
  input: unknown,
  fieldData?: () => FieldQueryData,
): unknown {
  return runPipeline(pipeline, input, null, fieldData);
}

let collator: Intl.Collator | null = null;

/**
 * The sort step where work is counted: the order the comparator below gives (nulls first, numbers by
 * value when both are numbers, else text as localeCompare orders it, ties kept), with each key read once.
 */
function sortCounted(arr: unknown[], field: string | undefined, desc: boolean): unknown[] {
  const n = arr.length;
  spendWork(n);
  const keys = arr.map((r) => {
    const v = getField(r, field);
    const num = Number(v);
    return { r, nil: v == null, num, isNum: !Number.isNaN(num) && typeof v !== "boolean", v, text: null as string | null };
  });
  if (n > 1) {
    let chars = 0, texts = 0;
    for (const k of keys) {
      if (k.nil) continue;
      if (!k.isNum) texts++;
      k.text = countedString(k.v);
      chars += k.text.length;
    }
    const compares = n * Math.ceil(Math.log2(n));
    // A comparison of two numbers is cheap; one of text goes through the collator, by its length.
    spendWork(compares >> 2);
    if (texts > 0) {
      spendWork(compares * SORT_TEXT_UNITS);
      readChars(Math.ceil(chars / n) * compares);
    }
  }
  const coll = (collator ??= new Intl.Collator());
  keys.sort((a, b) => {
    if (a.nil && b.nil) return 0;
    if (a.nil) return desc ? 1 : -1;
    if (b.nil) return desc ? -1 : 1;
    const cmp = a.isNum && b.isNum ? a.num - b.num : coll.compare((a.text ??= countedString(a.v)), (b.text ??= countedString(b.v)));
    return desc ? -cmp : cmp;
  });
  return keys.map((k) => k.r);
}

function runPipeline(
  pipeline: string,
  input: unknown,
  check: StageChecker | null,
  fieldData?: () => FieldQueryData,
): unknown {
  const stages = splitPipelineStages(pipeline);
  let current: unknown = input;
  if (stages.length > MAX_STEPS && workCounted()) throw new Error(TOO_MANY_STEPS);

  for (const stage of stages) {
    const match = stage.match(/^([a-zA-Z_][a-zA-Z0-9_-]*)(?:\s+([\s\S]*))?$/);
    if (!match) {
      check?.push(`Could not read step "${stage}".`);
      continue;
    }

    const op = match[1]!.toLowerCase();
    const arg = (match[2] ?? "").trim();
    // Where work is counted (work.ts): each step pays for what it touches (the rows it visits, the names
    // it reads or copies, the text it writes), never for walking its input to measure it.
    spendWork(32);

    switch (op) {
      case "filter": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        if (check && !arg) check.push("filter needs a condition, like: filter qty > 2");
        const diag = check ? newExprDiagnostics() : null;
        const before = current;
        current = arr.filter((item, index) => {
          spendWork(1);
          const ctx = rowScope(item, index);
          return diag ? Boolean(evaluateExprChecked(arg, ctx, diag)) : evaluatePredicate(arg, ctx);
        });
        if (check && diag) check.names(diag, before, ROW_CTX_NAMES);
        break;
      }

      case "sort": {
        const arr = Array.isArray(current) ? [...current] : [];
        let desc = false;
        let field = arg;
        if (field.startsWith("-")) {
          desc = true;
          field = field.slice(1).trim();
        } else if (/\sdesc$/i.test(field)) {
          desc = true;
          field = field.slice(0, -4).trim();
        } else if (/\sasc$/i.test(field)) {
          field = field.slice(0, -3).trim();
        }
        check?.column(field || undefined, current);
        if (workCounted()) {
          // Where work is counted: each row's key made ready once (its number, its text), compared with one
          // collator; the same order as below, and the comparisons charged for what they cost first.
          current = sortCounted(arr, field || undefined, desc);
          break;
        }
        arr.sort((a, b) => {
          const va = getField(a, field || undefined);
          const vb = getField(b, field || undefined);
          if (va == null && vb == null) return 0;
          if (va == null) return desc ? 1 : -1;
          if (vb == null) return desc ? -1 : 1;
          const na = Number(va);
          const nb = Number(vb);
          let cmp: number;
          if (!Number.isNaN(na) && !Number.isNaN(nb) && typeof va !== "boolean" && typeof vb !== "boolean") {
            cmp = na - nb;
          } else {
            cmp = String(va).localeCompare(String(vb));
          }
          return desc ? -cmp : cmp;
        });
        current = arr;
        break;
      }

      case "pick": {
        const fields = arg
          .split(",")
          .map((f) => f.trim())
          .filter(Boolean);
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        for (const f of fields) check?.column(f, current);
        spendWork(arr.length * (4 + fields.length * 2));
        current = arr.map((item) => {
          if (!isPlainObject(item)) return item;
          const out: Record<string, unknown> = {};
          for (const f of fields) {
            if (FORBIDDEN_PROPS.has(f)) continue;
            out[f] = getField(item, f);
          }
          return out;
        });
        break;
      }

      case "map": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        const assignMatch = arg.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=(?!=)\s*([\s\S]+)$/);
        const diag = check ? newExprDiagnostics() : null;
        const before = current;
        const ev = (e: string, ctx: Record<string, unknown>): unknown =>
          diag ? evaluateExprChecked(e, ctx, diag) : evaluateExpr(e, ctx);
        if (assignMatch && !FORBIDDEN_PROPS.has(assignMatch[1]!)) {
          const fieldName = assignMatch[1]!;
          const expr = assignMatch[2]!.trim();
          current = arr.map((item, index) => {
            spendWork(2);
            const ctx = rowScope(item, index);
            const val = ev(expr, ctx);
            if (isPlainObject(item)) {
              spendRowNames(item); // copied into the new row
              return { ...item, [fieldName]: val };
            }
            return { value: item, [fieldName]: val };
          });
        } else {
          current = arr.map((item, index) => {
            spendWork(1);
            const ctx = rowScope(item, index);
            return ev(arg, ctx);
          });
        }
        if (check && diag) check.names(diag, before, ROW_CTX_NAMES);
        break;
      }

      case "dedupe": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        check?.column(arg || undefined, current);
        const seen = new Set<string>();
        const out: unknown[] = [];
        for (const item of arr) {
          const keyVal = arg ? getField(item, arg) : item;
          spendWork(10);
          const key = typeof keyVal === "string" ? keyVal : countedJson(keyVal);
          if (typeof keyVal === "string") spendWork(1 + (keyVal.length >> 4)); // where work is counted: hashed
          if (!seen.has(key)) {
            seen.add(key);
            out.push(item);
          }
        }
        current = out;
        break;
      }

      case "group": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        const parts = arg.split(/\s+/).filter(Boolean);
        const groupField = parts[0];
        if (!groupField) break;
        const agg = parts[1]?.toLowerCase();
        const valField = parts[2];
        check?.column(groupField, current);
        check?.column(valField, current);
        if (check && agg && !["count", "sum", "avg", "min", "max"].includes(agg)) {
          check.push(`Unknown grouping "${agg}". Use count, sum, avg, min or max.`);
        }

        spendWork(arr.length * 10);
        const buckets = new Map<string, { key: unknown; items: unknown[] }>();
        for (const item of arr) {
          const keyVal = getField(item, groupField);
          const mapKey = countedString(keyVal ?? "null");
          let bucket = buckets.get(mapKey);
          if (!bucket) {
            bucket = { key: keyVal, items: [] };
            buckets.set(mapKey, bucket);
          }
          bucket.items.push(item);
        }

        const grouped: Record<string, unknown>[] = [];
        for (const { key, items } of buckets.values()) {
          if (!agg) {
            grouped.push({ [groupField]: key, count: items.length, items });
          } else if (agg === "count") {
            grouped.push({ [groupField]: key, count: items.length });
          } else {
            const nums = extractNumbers(items, valField);
            let aggVal = 0;
            if (agg === "sum") aggVal = nums.reduce((a, b) => a + b, 0);
            else if (agg === "avg")
              aggVal = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
            else if (agg === "min") aggVal = nums.length ? Math.min(...nums) : 0;
            else if (agg === "max") aggVal = nums.length ? Math.max(...nums) : 0;
            grouped.push({
              [groupField]: key,
              [agg]: aggVal,
              count: items.length,
            });
          }
        }
        current = grouped;
        break;
      }

      case "sum": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        check?.column(arg || undefined, current, "sum");
        const nums = extractNumbers(arr, arg || undefined);
        current = nums.reduce((a, b) => a + b, 0);
        break;
      }

      case "avg": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        check?.column(arg || undefined, current, "avg");
        const nums = extractNumbers(arr, arg || undefined);
        current = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
        break;
      }

      case "min": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        check?.column(arg || undefined, current, "min");
        const nums = extractNumbers(arr, arg || undefined);
        current = nums.length ? Math.min(...nums) : null;
        break;
      }

      case "max": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        check?.column(arg || undefined, current, "max");
        const nums = extractNumbers(arr, arg || undefined);
        current = nums.length ? Math.max(...nums) : null;
        break;
      }

      case "count": {
        if (Array.isArray(current)) current = current.length;
        else if (current == null) current = 0;
        else current = 1;
        break;
      }

      case "limit":
      case "take": {
        if (check && !/^\d+$/.test(arg)) check.push(`${op} needs a whole number, like: ${op} 5`);
        const n = Math.max(0, parseInt(arg, 10) || 0);
        if (Array.isArray(current)) {
          spendWork(Math.min(n, current.length) >> 3);
          current = current.slice(0, n);
        }
        break;
      }

      case "template": {
        let tpl = arg;
        if (
          (tpl.startsWith('"') && tpl.endsWith('"')) ||
          (tpl.startsWith("'") && tpl.endsWith("'"))
        ) {
          tpl = tpl.slice(1, -1);
        }
        if (check) {
          const cols = columnsOf(current) ?? (isPlainObject(current) ? Object.keys(current) : null);
          if (cols) {
            fillTemplate(tpl, (key) => {
              const head = key.split(".")[0]!;
              if (key !== "value" && key !== "." && !cols.includes(head)) check.push(`No column "${head}". Columns are: ${cols.join(", ")}.`);
              return "";
            });
          }
        }
        if (Array.isArray(current)) {
          spendWork(current.length * 12);
          current = current.map((item) => renderTemplate(tpl, item));
        } else {
          current = renderTemplate(tpl, current);
        }
        break;
      }

      case "field": {
        const data = fieldData ? fieldData() : { cards: [], boxes: [] };
        const q = arg.toLowerCase();
        spendWork(data.cards.length);
        if (!q || q === "all" || q === "tinks" || q === "cards") current = data.cards;
        else if (q === "images" || q === "image" || q === "pictures" || q === "photos") current = data.cards.filter((c) => Boolean(c.hasImage));
        else if (q === "videos" || q === "video") current = data.cards.filter((c) => Boolean(c.hasVideo));
        else if (q === "audio" || q === "voice") current = data.cards.filter((c) => Boolean(c.hasAudio));
        else if (q === "files" || q === "file" || q === "attachments") current = data.cards.filter((c) => Boolean(c.hasFile));
        else if (q === "links" || q === "link" || q === "urls") current = data.cards.filter((c) => Number(c.links) > 0);
        else if (q === "todos" || q === "tasks") current = data.cards.filter((c) => Number(c.todos) > 0);
        else if (q === "ai") current = data.cards.filter((c) => Boolean(c.isAi));
        else if (q === "notes" || q === "ideas") current = data.cards.filter((c) => c.kind === "idea");
        else if (q === "boxes" || q === "box") current = data.boxes;
        else {
          check?.push(`Unknown field query "${arg}". Use: tinks, images, videos, audio, files, links, todos, ai, notes, boxes.`);
          current = [];
        }
        break;
      }

      case "calc": {
        spendRowNames(current);
        const ctx: Record<string, unknown> = {
          value: current,
          count: Array.isArray(current) ? current.length : current == null ? 0 : 1,
          ...(isPlainObject(current) ? current : {}),
        };
        if (check) {
          const diag = newExprDiagnostics();
          const before = current;
          current = evaluateExprChecked(arg, ctx, diag);
          for (const m of diag.messages) check.push(m);
          for (const name of diag.unresolved) {
            check.push(`Unknown name "${name}". Names you can use: ${Object.keys(ctx).join(", ")}.`);
          }
          void before;
        } else {
          current = evaluateExpr(arg, ctx);
        }
        break;
      }

      default: {
        if (check) {
          const s = closestWord(op, COMPUTE_STEPS);
          check.push(
            s
              ? `Unknown step "${op}". Did you mean "${s}"?`
              : `Unknown step "${op}". Steps are: ${COMPUTE_STEPS.join(", ")}.`,
          );
        }
        break;
      }
    }
  }

  return current;
}
