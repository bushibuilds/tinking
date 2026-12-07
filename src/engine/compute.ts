import fs from "node:fs";
import path from "node:path";
import type { AttachmentItem, ParsedCard } from "../types.js";
import { evaluateExpr, evaluatePredicate } from "./expr.js";
import { readAssetBuffer } from "./media.js";

const FORBIDDEN_PROPS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function coerceScalar(raw: string): unknown {
  const s = raw.trim();
  if (s === "") return "";
  if (s === "true") return true;
  if (s === "false") return false;
  if (s === "null") return null;
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(s)) {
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
    const fm = part.match(/^fields\s*:\s*(.+)$/i);
    if (fm?.[1]) {
      spec.fields = fm[1]
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean);
      continue;
    }
    const sm = part.match(/^specifics\s*:\s*(.+)$/i);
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

  const cleanedPayload = payload.replace(/\[\[file:[^\]]+\]\]/g, "").trim();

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
  return tpl.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, key: string) => {
    if (key === "value" || key === ".") {
      return isPlainObject(item) ? JSON.stringify(item) : String(item ?? "");
    }
    const val = getField(item, key);
    return val == null ? "" : String(val);
  });
}

function extractNumbers(arr: unknown[], field?: string): number[] {
  const nums: number[] = [];
  for (const item of arr) {
    const raw = field ? getField(item, field) : item;
    const n = Number(raw);
    if (!Number.isNaN(n) && raw !== "" && raw != null) {
      nums.push(n);
    }
  }
  return nums;
}

export function runComputePipeline(pipeline: string, input: unknown): unknown {
  const stages = splitPipelineStages(pipeline);
  let current: unknown = input;

  for (const stage of stages) {
    const match = stage.match(/^([a-zA-Z_][a-zA-Z0-9_-]*)(?:\s+([\s\S]*))?$/);
    if (!match) continue;

    const op = match[1]!.toLowerCase();
    const arg = (match[2] ?? "").trim();

    switch (op) {
      case "filter": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        current = arr.filter((item, index) => {
          const ctx: Record<string, unknown> = {
            row: item,
            value: item,
            index,
            ...(isPlainObject(item) ? item : {}),
          };
          return evaluatePredicate(arg, ctx);
        });
        break;
      }

      case "sort": {
        const arr = Array.isArray(current) ? [...current] : [];
        let desc = false;
        let field = arg;
        if (field.startsWith("-")) {
          desc = true;
          field = field.slice(1).trim();
        } else if (/\s+desc$/i.test(field)) {
          desc = true;
          field = field.replace(/\s+desc$/i, "").trim();
        } else if (/\s+asc$/i.test(field)) {
          field = field.replace(/\s+asc$/i, "").trim();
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
        if (assignMatch && !FORBIDDEN_PROPS.has(assignMatch[1]!)) {
          const fieldName = assignMatch[1]!;
          const expr = assignMatch[2]!.trim();
          current = arr.map((item, index) => {
            const ctx: Record<string, unknown> = {
              row: item,
              value: item,
              index,
              ...(isPlainObject(item) ? item : {}),
            };
            const val = evaluateExpr(expr, ctx);
            if (isPlainObject(item)) {
              return { ...item, [fieldName]: val };
            }
            return { value: item, [fieldName]: val };
          });
        } else {
          current = arr.map((item, index) => {
            const ctx: Record<string, unknown> = {
              row: item,
              value: item,
              index,
              ...(isPlainObject(item) ? item : {}),
            };
            return evaluateExpr(arg, ctx);
          });
        }
        break;
      }

      case "dedupe": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        const seen = new Set<string>();
        const out: unknown[] = [];
        for (const item of arr) {
          const keyVal = arg ? getField(item, arg) : item;
          const key = typeof keyVal === "string" ? keyVal : JSON.stringify(keyVal);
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

        const buckets = new Map<string, { key: unknown; items: unknown[] }>();
        for (const item of arr) {
          const keyVal = getField(item, groupField);
          const mapKey = String(keyVal ?? "null");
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
        const nums = extractNumbers(arr, arg || undefined);
        current = nums.reduce((a, b) => a + b, 0);
        break;
      }

      case "avg": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        const nums = extractNumbers(arr, arg || undefined);
        current = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
        break;
      }

      case "min": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
        const nums = extractNumbers(arr, arg || undefined);
        current = nums.length ? Math.min(...nums) : null;
        break;
      }

      case "max": {
        const arr = Array.isArray(current) ? current : current == null ? [] : [current];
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
        const n = Math.max(0, parseInt(arg, 10) || 0);
        if (Array.isArray(current)) {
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
        if (Array.isArray(current)) {
          current = current.map((item) => renderTemplate(tpl, item));
        } else {
          current = renderTemplate(tpl, current);
        }
        break;
      }

      case "calc": {
        const ctx: Record<string, unknown> = {
          value: current,
          count: Array.isArray(current) ? current.length : current == null ? 0 : 1,
          ...(isPlainObject(current) ? current : {}),
        };
        current = evaluateExpr(arg, ctx);
        break;
      }

      default:
        break;
    }
  }

  return current;
}
