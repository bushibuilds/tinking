import type { AgentCardSpec, CardKind, ParsedCard, ProgramRunOptions, TodoItem } from "../types.js";
import { harnessForWord, matchCommand } from "./commands.js";
import { parseDurationMs, parseTriggerSpec } from "./trigger.js";

// Harnesses that have an adapter. An @mention of one of these picks it inside a real
// agent or chat card. Anything else (cursor, windsurf, ...) is just a word.
const KNOWN_HARNESSES = new Set([
  "claude",
  "claude-code",
  "agy",
  "antigravity",
  "codex",
  "openai-codex",
  "gemini",
  "gemini-cli",
]);

function normalizeHarness(raw: string | undefined): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase().trim();
  if (KNOWN_HARNESSES.has(lower)) return lower;
  return null;
}

const COMMAND_HEAD_RE = /^\/([a-zA-Z][a-zA-Z0-9_-]*)((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/;
const LINE_BREAK_RE = /[\r\u2028\u2029]/;

/**
 * `line.match(re)` for a whole-line pattern whose groups follow one another from `from` and whose last
 * group is a `(.*)` at the end, in linear time. A line break (which `.` does not cross) let the
 * pattern give the options back one at a time and read the rest again each time. So the line is
 * read with spaces for its breaks (`.*` then always reaches the end), and a break in the last group
 * then means no match, as before: giving options back only made that group longer.
 */
function headMatch(line: string, re: RegExp, from: number): RegExpMatchArray | null {
  const m = line.replace(/[\r\u2028\u2029]/g, " ").match(re);
  if (!m || m[0] === line) return m;
  const last = m.length - 1;
  const tail = m[last] && line.slice(-m[last]!.length);
  if (tail && LINE_BREAK_RE.test(tail)) return null;
  for (let i = 1; i < last; i++) if (m[i] !== undefined) from += (m[i] = line.substr(from, m[i]!.length)).length;
  if (tail) m[last] = tail;
  m[0] = line;
  return m;
}

function extractTitle(firstLine: string): string {
  const boldMatch = firstLine.match(/\*\*([^*]+)\*\*/);
  if (boldMatch?.[1]) {
    return boldMatch[1].trim().slice(0, 60);
  }
  const clean = firstLine
    .replace(/^#+\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= 60) return clean;
  return `${clean.slice(0, 57)}...`;
}

function parseAgentSpecAttrs(rawBracket: string): AgentCardSpec {
  const rawAttrs: Record<string, string> = {};
  // A key starts only after a space, a comma or `[`, and the pattern takes that one character too:
  // otherwise `[aaaa…]` was retried from every letter to the end, which is quadratic. (No lookbehind:
  // older Safari cannot parse one.) `rawBracket` always begins with a space or `[`.
  const attrRegex =
    /[\s,[]([a-zA-Z_][a-zA-Z0-9_-]*)\s*[=:]\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(rawBracket)) !== null) {
    const key = m[1]!.toLowerCase();
    const rawVal = (m[2] ?? m[3] ?? m[4] ?? "").trim();
    const val = m[4] !== undefined ? rawVal.replace(/,+$/, "") : rawVal;
    if (key && val) {
      rawAttrs[key] = val;
    }
  }

  // What the Tink reads can be said in one word: [all] (the whole Field), [box], [wired], [none].
  if (!rawAttrs.sees) {
    for (const word of rawBracket.replace(attrRegex, " ").toLowerCase().split(/[\s,\[\]]+/)) {
      if (word === "all" || word === "field") rawAttrs.sees = "field";
      else if (word === "box" || word === "wired" || word === "none") rawAttrs.sees = word;
      if (rawAttrs.sees) break;
    }
  }
  const spec: AgentCardSpec = { rawAttrs };
  if (rawAttrs.harness) spec.harness = rawAttrs.harness.toLowerCase();
  if (rawAttrs.model) spec.model = rawAttrs.model;
  if (rawAttrs.effort) spec.effort = rawAttrs.effort.toLowerCase();
  if (rawAttrs.session === "resume" || rawAttrs.session === "fresh") {
    spec.sessionMode = rawAttrs.session;
  } else if (rawAttrs.sessionmode === "resume" || rawAttrs.sessionmode === "fresh") {
    spec.sessionMode = rawAttrs.sessionmode;
  }
  const rawCwd = rawAttrs.cwd || rawAttrs.dir || rawAttrs.repo;
  if (rawCwd) spec.cwd = rawCwd;
  if (rawAttrs.mode === "plan" || rawAttrs.mode === "accept-edits" || rawAttrs.mode === "auto") {
    spec.mode = rawAttrs.mode;
  }
  return spec;
}

const RUN_OPTION_KEYS = new Set(["after", "when", "timeout", "retries", "ttl", "parent", "tags"]);

function parseRunOptionsFromAttrs(rawAttrs: Record<string, string>): ProgramRunOptions | undefined {
  const out: ProgramRunOptions = {};
  if (rawAttrs.after) {
    const list = rawAttrs.after
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^[A-Za-z0-9_.:-]{1,80}$/.test(s));
    if (list.length > 0) out.after = [...new Set(list)];
  }
  if (rawAttrs.when) {
    out.when = rawAttrs.when.trim();
  }
  if (rawAttrs.timeout) {
    const ms = parseDurationMs(rawAttrs.timeout);
    if (ms !== null) out.timeoutMs = Math.min(ms, 3_600_000);
  }
  if (rawAttrs.retries !== undefined) {
    const n = Number(rawAttrs.retries);
    if (Number.isInteger(n) && n >= 0) out.retries = Math.min(n, 5);
  }
  if (rawAttrs.ttl) {
    const ms = parseDurationMs(rawAttrs.ttl);
    if (ms !== null) out.ttlMs = ms;
  }
  if (rawAttrs.parent && /^[A-Za-z0-9_.:-]{1,80}$/.test(rawAttrs.parent.trim())) {
    out.parentId = rawAttrs.parent.trim();
  }
  if (rawAttrs.tags) {
    const list = rawAttrs.tags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length > 0) out.tags = [...new Set(list)];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseRunOptionsFromBracket(rawBracket: string): ProgramRunOptions | undefined {
  const spec = parseAgentSpecAttrs(rawBracket);
  return parseRunOptionsFromAttrs(spec.rawAttrs ?? {});
}

function hasKnownRunOptionKey(rawBracket: string): boolean {
  const spec = parseAgentSpecAttrs(rawBracket);
  return Object.keys(spec.rawAttrs ?? {}).some((k) => RUN_OPTION_KEYS.has(k));
}

function splitAgentTurns(body: string): string[] {
  const segments = body.split(/\r?\n---\r?\n/);
  return segments.map((seg, idx) => {
    const trimmed = seg.trim();
    if (idx === 0) return trimmed;
    return trimmed.replace(/^>\s*/, "").trim();
  });
}

const MAX_PARSE_CACHE = 65_536;
const MAX_PARSE_CACHE_LEN = 16_384;
const parseCache = new Map<string, ParsedCard>();
/** Longer texts: only the last 64, so an unchanged long Tink is not parsed on every read. */
const MAX_LONG_CACHE = 64;
const longCache = new Map<string, ParsedCard>();

export function parseCard(text: string): ParsedCard {
  const long = text.length > MAX_PARSE_CACHE_LEN;
  const cache = long ? longCache : parseCache;
  const cached = cache.get(text);
  if (cached !== undefined) return cached;
  const result = parseCardUncached(text);
  if (long) {
    if (cache.size >= MAX_LONG_CACHE) cache.delete(cache.keys().next().value!);
  } else if (cache.size >= MAX_PARSE_CACHE) {
    let drop = MAX_PARSE_CACHE >> 1;
    for (const k of cache.keys()) {
      cache.delete(k);
      if (--drop <= 0) break;
    }
  }
  cache.set(text, result);
  return result;
}

// The three scans below find exactly what their regular expressions did
// (/\[\[([^\]]+)\]\]/g, /∴\s*([^:]+)::(.+)/ and /(\[[^\]]+\])/), but in linear time: those
// patterns retried from every `[` or `∴` to the end of the text, so 60,000 of them took seconds.

/** Every `[[tag]]` body, in order. */
function tagMatches(text: string): string[] {
  const out: string[] = [];
  let close = -1; // the first "]" at or after the current start's body
  let i = text.indexOf("[[");
  while (i !== -1) {
    if (close < i + 2) close = text.indexOf("]", i + 2);
    if (close === -1) break;
    if (close > i + 2 && text.charCodeAt(close + 1) === 93) {
      out.push(text.slice(i + 2, close));
      i = text.indexOf("[[", close + 2);
    } else {
      i = text.indexOf("[[", i + 1);
    }
  }
  return out;
}

const isLineEnd = (c: number) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;

/** The first `∴ label::body` on a line, as [label, body] before trimming. */
function foldMatch(line: string): [string, string] | null {
  let colon = -1;
  for (let i = line.indexOf("∴"); i !== -1; i = line.indexOf("∴", i + 1)) {
    if (colon < i + 1) colon = line.indexOf(":", i + 1);
    if (colon === -1) return null;
    if (colon > i + 1 && line.charCodeAt(colon + 1) === 58) {
      let end = colon + 2;
      while (end < line.length && !isLineEnd(line.charCodeAt(end))) end++;
      if (end > colon + 2) {
        let from = i + 1;
        while (from < colon - 1 && /\s/.test(line[from]!)) from++;
        return [line.slice(from, colon), line.slice(colon + 2, end)];
      }
    }
  }
  return null;
}

/** The first `[...]` with something inside. */
function firstBracket(s: string): string | null {
  let close = -1;
  for (let i = s.indexOf("["); i !== -1; i = s.indexOf("[", i + 1)) {
    if (close < i + 1) close = s.indexOf("]", i + 1);
    if (close === -1) return null;
    if (close > i + 1) return s.slice(i, close + 1);
  }
  return null;
}

function parseCardUncached(text: string): ParsedCard {
  const trimmed = text.trim();
  const hasNewline = text.includes("\n");
  const firstNl = trimmed.indexOf("\n");
  const firstLine = (firstNl === -1 ? trimmed : trimmed.slice(0, firstNl)).trim();
  const restLines = firstNl === -1 ? "" : trimmed.slice(firstNl + 1).trim();

  // Extract todos with original line indices (fast-path skip when no `[`)
  const todos: TodoItem[] = [];
  if (text.includes("[")) {
    const rawLines = hasNewline ? text.split(/\r?\n/) : [text];
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i]!;
      if (!line.includes("[")) continue;
      // What /^\s*[-*]?\s*\[([ xX])\]\s*(.+)$/ found, in linear time: that pattern was quadratic
      // on a long run of spaces. The rest after `]` needs something that is not a line end after
      // its last line end, and only space before it.
      const t = line.trimStart();
      const m = t.match(/^[-*]?\s*\[([ xX])\]/);
      if (m) {
        const rest = t.slice(m[0].length);
        let j = rest.length;
        while (j-- && !isLineEnd(rest.charCodeAt(j)));
        if (j < rest.length - 1 && !rest.slice(0, j + 1).trim()) {
          todos.push({
            checked: m[1]!.toLowerCase() === "x",
            text: rest.trim(),
            lineIndex: i,
          });
        }
      }
    }
  }

  // Extract [[tags]] (fast-path skip when no `[[`)
  const tags: string[] = [];
  if (text.includes("[[")) {
    const tagSet = new Set<string>();
    for (const raw of tagMatches(text)) {
      const tag = raw.trim();
      if (tag && !tagSet.has(tag)) {
        tagSet.add(tag);
        tags.push(tag);
      }
    }
  }

  // Extract @mentions (fast-path skip when no `@`)
  const mentions: string[] = [];
  if (text.includes("@")) {
    const mentionSet = new Set<string>();
    const mentionRegex = /(?:^|[\s(])@([a-zA-Z][a-zA-Z0-9_-]*)/g;
    let mm: RegExpExecArray | null;
    while ((mm = mentionRegex.exec(text)) !== null) {
      const mention = mm[1]!;
      if (!mentionSet.has(mention)) {
        mentionSet.add(mention);
        mentions.push(mention);
      }
    }
  }

  // Extract http/https URLs (fast-path skip when no `://`)
  const urls: string[] = [];
  // A button's address is where it goes, not a link to preview.
  if (text.includes("://") && !/^\s*\/(?:button|btn)(?:\s|$)/i.test(text)) {
    const urlSet = new Set<string>();
    const urlRegex = /https?:\/\/[^\s)\]>]+/gi;
    let um: RegExpExecArray | null;
    while ((um = urlRegex.exec(text)) !== null) {
      // Trailing punctuation goes, by a loop from the end: /[.,;:!?]+$/ was quadratic on a run of dots.
      const u = um[0]!;
      let e = u.length;
      while (e && ".,;:!?".includes(u[e - 1]!)) e--;
      const cleaned = u.slice(0, e);
      if (cleaned && !urlSet.has(cleaned)) {
        urlSet.add(cleaned);
        urls.push(cleaned);
      }
    }
  }

  // Extract folded notes: `∴ label::body` (fast-path skip when no `∴`)
  const foldedNotes: Array<{ label: string; body: string }> = [];
  if (text.includes("∴")) {
    const rawLines = hasNewline ? text.split(/\r?\n/) : [text];
    for (const line of rawLines) {
      if (!line.includes("∴")) continue;
      const fm = foldMatch(line);
      if (fm) {
        foldedNotes.push({
          label: fm[0].trim(),
          body: fm[1].trim(),
        });
      }
    }
  }

  let title = extractTitle(firstLine || "(empty)");

  let kind: CardKind = "idea";
  let isActionable = false;
  let role: string | undefined;
  let agentSpec: AgentCardSpec | undefined;
  let runOptions: ProgramRunOptions | undefined;
  let triggerSpec: ParsedCard["triggerSpec"];
  let turns: string[] | undefined;
  let body = trimmed;
  let dataDepth: "shallow" | "deep" | undefined;
  let dataFile: string | undefined;
  let unknownCommand: ParsedCard["unknownCommand"];
  let commandHarness: string | null = null;

  const computeFenceMatch = trimmed.includes("```")
    ? trimmed.match(/```compute[^\S\n]*\n([\s\S]*?)```/i)
    : null;
  // The old `\s*\r?\n` (quadratic on a run of newlines with no closing fence) let blank lines before
  // the body into the whitespace: drop them here, so the body is the same as before.
  if (computeFenceMatch) computeFenceMatch[1] = computeFenceMatch[1]!.replace(/^\s*\n/, "");

  if (firstLine.startsWith("∴")) {
    kind = "result";
    isActionable = false;
    body = trimmed.slice(1).trim();
  } else if (/^\/(?:data|records|types|table|csv|sheet)(?:\s|$|\(|\[)/i.test(firstLine)) {
    kind = "data";
    isActionable = true;
    const afterCmd = firstLine.replace(/^\/(?:data|records|types|table|csv|sheet)\s*/i, "");
    const depthMatch = afterCmd.match(/\((shallow|deep)\)/i);
    dataDepth =
      depthMatch?.[1]?.toLowerCase() === "shallow" ? "shallow" : "deep";

    const fileMatch = afterCmd.match(/\bfile:([^\s\]]+)/i);
    if (fileMatch?.[1]) {
      dataFile = fileMatch[1].trim();
    }

    const bracketMatch = firstBracket(afterCmd);
    const parts: string[] = [];
    if (bracketMatch) {
      parts.push(bracketMatch);
    }
    if (restLines) {
      parts.push(restLines);
    }
    body = parts.join("\n").trim();
  } else if (/^\/compute(?:\s|$)/i.test(firstLine) || computeFenceMatch) {
    kind = "compute";
    isActionable = true;
    const parts: string[] = [];
    if (/^\/compute(?:\s|$)/i.test(firstLine)) {
      let afterCompute = firstLine.replace(/^\/compute\s*/i, "").trim();
      const leadBracket = afterCompute.match(/^((?:\[[^\]]*\]\s*)+)(.*)$/);
      if (leadBracket && hasKnownRunOptionKey(leadBracket[1]!)) {
        runOptions = parseRunOptionsFromBracket(leadBracket[1]!);
        afterCompute = (leadBracket[2] ?? "").trim();
      }
      if (afterCompute) parts.push(afterCompute);
      if (computeFenceMatch?.[1]) {
        parts.push(computeFenceMatch[1].trim());
      } else if (restLines) {
        parts.push(restLines);
      }
    } else if (computeFenceMatch?.[1]) {
      parts.push(computeFenceMatch[1].trim());
    }
    body = parts.join("\n").trim();
  } else if (/^(?:\?|\/if)(?:\s+|$)/i.test(firstLine)) {
    kind = "condition";
    isActionable = true;
    let exprFirst = firstLine.replace(/^(?:\?|\/if)\s*/i, "").trim();
    const leadBracket = exprFirst.match(/^((?:\[[^\]]*\]\s*)+)(.*)$/);
    if (leadBracket && hasKnownRunOptionKey(leadBracket[1]!)) {
      runOptions = parseRunOptionsFromBracket(leadBracket[1]!);
      exprFirst = (leadBracket[2] ?? "").trim();
    }
    body = [exprFirst, restLines].filter(Boolean).join(" ").trim();
  } else if (/^\/(?:every|trigger|cron)(?:\s|$)/i.test(firstLine)) {
    kind = "trigger";
    isActionable = true;
    triggerSpec = parseTriggerSpec(firstLine);
    const brackets = firstLine.match(/\[[^\]]*\]/g);
    if (brackets) runOptions = parseRunOptionsFromBracket(brackets.join(" "));
    title = triggerSpec.label;
    body = restLines;
  } else if (/^\/(?:sh|term)(?:\s|$)/i.test(firstLine)) {
    kind = "shell";
    isActionable = true;
    const shMatch = headMatch(firstLine, /^\/(?:sh|term)((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/i, 1);
    if (shMatch?.[1]) {
      runOptions = parseRunOptionsFromBracket(shMatch[1]);
    }
    const cmdFirst = shMatch ? (shMatch[2] ?? "").trim() : firstLine.replace(/^\/(?:sh|term)(?:\s*\[[^\]]*\])*\s*/i, "").trim();
    body = [cmdFirst, restLines].filter(Boolean).join("\n").trim();
  } else if (/^\/ask(?:\s|$)/i.test(firstLine)) {
    kind = "ask";
    isActionable = false;
    const qFirst = firstLine.replace(/^\/ask\s*/i, "").trim();
    body = [qFirst, restLines].filter(Boolean).join("\n").trim();
  } else if (/^\/chat(?:\s|$|\[)/i.test(firstLine)) {
    const chatMatch = headMatch(firstLine, /^\/chat((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/i, 5);
    kind = "chat";
    role = "chat";
    isActionable = true;
    if (chatMatch?.[1]) {
      agentSpec = parseAgentSpecAttrs(chatMatch[1]);
      runOptions = parseRunOptionsFromAttrs(agentSpec.rawAttrs ?? {});
    }
    const topicTitle = (chatMatch?.[2] ?? "").trim();
    title = topicTitle ? extractTitle(topicTitle) : "Live Chat";
    body = restLines;
  } else {
    const roleMatch = headMatch(firstLine, COMMAND_HEAD_RE, 1);
    const cmd = matchCommand(firstLine);
    if (roleMatch && cmd?.command?.kind === "agent") {
      // Only real AI commands dispatch: /ai, /agent, /claude, /codex, /agy and aliases.
      kind = "agent";
      isActionable = true;
      if (roleMatch[2]) {
        agentSpec = parseAgentSpecAttrs(roleMatch[2]);
        runOptions = parseRunOptionsFromAttrs(agentSpec.rawAttrs ?? {});
      }
      const word = roleMatch[1]!.toLowerCase();
      commandHarness = harnessForWord(word);
      // A role is an option: `/ai [role=reviewer] ...`. Otherwise the command word is the role.
      role = agentSpec?.rawAttrs?.role?.toLowerCase() || word;
      const firstBody = (roleMatch[3] ?? "").trim();
      body = [firstBody, restLines].filter(Boolean).join("\n").trim();
      turns = splitAgentTurns(body);
    } else if (cmd && cmd.word !== "?" && !cmd.command) {
      // An unknown `/word` is a plain note. It is never queued, dispatched or marked ready.
      kind = "idea";
      isActionable = false;
      body = trimmed;
      unknownCommand = { word: cmd.word, suggestion: cmd.suggestion };
    } else {
      kind = "idea";
      isActionable = false;
      body = trimmed;
    }
  }

  const isAiCard = kind === "agent" || kind === "chat";
  let targetHarness: string | null = !isAiCard
    ? null
    : agentSpec?.harness
      ? agentSpec.harness.toLowerCase()
      : commandHarness;
  if (!targetHarness && isAiCard) {
    for (const m of mentions) {
      const norm = normalizeHarness(m);
      if (norm) {
        targetHarness = norm;
        break;
      }
    }
  }

  if (runOptions?.tags?.length) {
    for (const t of runOptions.tags) {
      if (!tags.includes(t)) tags.push(t);
    }
  }

  return {
    kind,
    title,
    role,
    targetHarness,
    ...(agentSpec ? { agentSpec } : {}),
    ...(runOptions ? { runOptions } : {}),
    ...(triggerSpec ? { triggerSpec } : {}),
    ...(turns ? { turns } : {}),
    body,
    dataDepth,
    dataFile,
    todos,
    tags,
    mentions,
    urls,
    foldedNotes,
    isActionable,
    ...(unknownCommand ? { unknownCommand } : {}),
  };
}

export function rewriteAgentCardHeader(
  text: string,
  patch: { harness?: string; model?: string | null; effort?: string | null },
): string {
  const lines = text.split(/\r?\n/);
  const firstLine = (lines[0] ?? "").trim();
  const restLines = lines.slice(1);

  const match = headMatch(firstLine, COMMAND_HEAD_RE, 1);

  // The first-line token must be a real command; a harness with no command word goes in [harness=].
  const harnessToken = (h: string): string | null =>
    harnessForWord(h.trim().toLowerCase()) ? h.trim().toLowerCase() : null;
  let token = patch.harness ? (harnessToken(patch.harness) ?? "ai") : "claude";
  let attrs: Record<string, string> = {};
  let tail = firstLine;
  if (!match && patch.harness && token === "ai") {
    attrs.harness = patch.harness.trim().toLowerCase();
  }

  if (match) {
    const existingToken = match[1]!.toLowerCase();
    if (match[2]) {
      attrs = { ...(parseAgentSpecAttrs(match[2]).rawAttrs ?? {}) };
    }
    if (existingToken === "chat") {
      token = "chat";
      if (patch.harness) {
        attrs.harness = patch.harness.trim().toLowerCase();
      }
    } else {
      if (patch.harness) {
        const ht = harnessToken(patch.harness);
        if (ht) {
          token = ht;
          delete attrs.harness;
        } else {
          token = "ai";
          attrs.harness = patch.harness.trim().toLowerCase();
        }
      } else {
        token = existingToken;
      }
    }
    tail = (match[3] ?? "").trim();
  }

  if (patch.model !== undefined) {
    if (patch.model === null || patch.model.trim() === "") {
      delete attrs.model;
    } else {
      attrs.model = patch.model.trim();
    }
  }

  if (patch.effort !== undefined) {
    if (patch.effort === null || patch.effort.trim() === "") {
      delete attrs.effort;
    } else {
      attrs.effort = patch.effort.trim().toLowerCase();
    }
  }

  const orderedKeys = [
    ...["harness", "model", "effort", "session"].filter((k) => k in attrs),
    ...Object.keys(attrs).filter(
      (k) => !["harness", "model", "effort", "session"].includes(k),
    ),
  ];

  const attrPart =
    orderedKeys.length > 0
      ? ` [${orderedKeys.map((k) => `${k}=${attrs[k]}`).join(" ")}]`
      : "";
  const newFirstLine = `/${token}${attrPart}${tail ? ` ${tail}` : ""}`;

  return [newFirstLine, ...restLines].join("\n");
}

/** `s` without any of `chars` at its end, and at its start too unless `start` is false. By hand, as
 *  /-+$/ read a long run again from each of its characters. */
export function trimEnds(s: string, chars: string, start = true): string {
  let a = 0, b = s.length;
  while (start && a < b && chars.includes(s[a]!)) a++;
  while (b > a && chars.includes(s[b - 1]!)) b--;
  return s.slice(a, b);
}

/** Where the last line of `s` starts, less one: the last line break, or -1. */
export function lastBreak(s: string): number {
  return Math.max(s.lastIndexOf("\n"), s.lastIndexOf("\r"), s.lastIndexOf("\u2028"), s.lastIndexOf("\u2029"));
}

export function appendAgentFollowUp(text: string, followUp: string): string {
  const clean = followUp.trim();
  if (!clean) return text;
  const base = text.trimEnd();
  return `${base}\n---\n> ${clean}`;
}

export function toggleTodoInText(text: string, lineIndex: number): string {
  const lines = text.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return text;
  }
  const line = lines[lineIndex]!;
  lines[lineIndex] = line.replace(
    // The second run of spaces comes only after a - or *, so a line of spaces is read once.
    /^(\s*(?:[-*]\s*)?)\[([ xX])\]/,
    (_match, prefix: string, mark: string) =>
      `${prefix}[${mark.toLowerCase() === "x" ? " " : "x"}]`,
  );
  return lines.join("\n");
}

/** `/word [options] rest` -> the command word and the text without the options block. */
function splitCommandOptions(text: string): { word: string; rest: string } | null {
  const m = text.trim().match(/^\/([a-zA-Z][a-zA-Z0-9_-]*)(?:[ \t]*\[[^\]\n]*\])*([\s\S]*)$/);
  if (!m) return null;
  return { word: m[1]!.toLowerCase(), rest: m[2]!.trim() };
}

/**
 * True when `next` differs from `prev` only in the `[...]` options of an agent or chat
 * card (sees, model, effort, harness, session, role). Such a change is never a commit:
 * it must not queue or dispatch a run.
 */
export function isOptionsOnlyChange(prev: string, next: string): boolean {
  if (prev === next) return false;
  const a = parseCard(prev);
  const b = parseCard(next);
  if (a.kind !== b.kind || (a.kind !== "agent" && a.kind !== "chat")) return false;
  const sa = splitCommandOptions(prev);
  const sb = splitCommandOptions(next);
  return !!sa && !!sb && sa.word === sb.word && sa.rest === sb.rest;
}

export interface WiredSubgraphHit<C> {
  card: C;
  hop: number;
  viaBoxId?: string;
}

export interface WiredSubgraphEdge {
  fromId: string;
  toId: string;
  kind: string;
}

/**
 * Walks the wired context subgraph feeding `targetId` (BFS):
 * - Hop 1: incoming `context` wires into `targetId` (plus `extraDirectFromIds` for unsaved Studio drafts).
 * - Hop 2+ (when `transitive !== false`): from any non-AI (`agent`/`chat`) card or box reached so far,
 *   follows all connected wires in either direction, stopping at other `agent`/`chat` cards so sibling
 *   AI prompts sharing an input never cross-contaminate. Excludes `targetId` and its own answer cards.
 */
export function collectWiredSubgraph<
  C extends { id: string; text: string; boxId?: string | null; x?: number; y?: number; author?: string; meta?: { sourceStepId?: string } },
>(
  doc: {
    cards: readonly C[];
    wires: readonly { fromId: string; toId: string; kind: string }[];
    boxes?: readonly { id: string }[];
  },
  targetId: string,
  opts?: {
    kindOf?: (c: C) => CardKind;
    extraDirectFromIds?: readonly string[];
    transitive?: boolean;
  },
): { hits: Array<WiredSubgraphHit<C>>; edges: WiredSubgraphEdge[] } {
  const transitive = opts?.transitive !== false;
  const getKind = opts?.kindOf ?? ((c: C) => parseCard(c.text).kind);
  const isAi = (c: C) => {
    const k = getKind(c);
    return k === "agent" || k === "chat";
  };
  const isOwnAnswer = (c: C) => c.meta?.sourceStepId === targetId && c.author !== "user";

  const cardById = new Map<string, C>();
  const boxIds = new Set<string>((doc.boxes ?? []).map((b) => b.id));
  const membersByBox = new Map<string, C[]>();
  for (const c of doc.cards) {
    cardById.set(c.id, c);
    if (c.boxId) {
      boxIds.add(c.boxId);
      let arr = membersByBox.get(c.boxId);
      if (!arr) membersByBox.set(c.boxId, (arr = []));
      arr.push(c);
    }
  }
  for (const arr of membersByBox.values()) {
    arr.sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));
  }

  const hits: Array<WiredSubgraphHit<C>> = [];
  const seenCards = new Set<string>([targetId]);
  const seenBoxes = new Set<string>();
  const queue: Array<{ id: string; isBox: boolean; hop: number }> = [];

  const acceptNode = (nodeId: string, hop: number): void => {
    if (!nodeId || nodeId === targetId) return;
    if (boxIds.has(nodeId)) {
      if (seenBoxes.has(nodeId)) return;
      seenBoxes.add(nodeId);
      if (transitive) queue.push({ id: nodeId, isBox: true, hop });
      for (const m of membersByBox.get(nodeId) ?? []) {
        if (seenCards.has(m.id) || isOwnAnswer(m)) continue;
        if (hop > 1 && isAi(m)) continue;
        seenCards.add(m.id);
        hits.push({ card: m, hop, viaBoxId: nodeId });
        if (transitive && !isAi(m)) queue.push({ id: m.id, isBox: false, hop });
      }
      return;
    }
    const c = cardById.get(nodeId);
    if (!c || seenCards.has(c.id) || isOwnAnswer(c)) return;
    if (hop > 1 && isAi(c)) return;
    seenCards.add(c.id);
    hits.push({ card: c, hop });
    if (transitive && !isAi(c)) queue.push({ id: c.id, isBox: false, hop });
  };

  for (const w of doc.wires) {
    if (w.toId === targetId && w.kind === "context") acceptNode(w.fromId, 1);
  }
  if (opts?.extraDirectFromIds) {
    for (const fid of opts.extraDirectFromIds) acceptNode(fid, 1);
  }

  if (transitive && queue.length > 0) {
    const adj = new Map<string, string[]>();
    const link = (a: string, b: string) => {
      let list = adj.get(a);
      if (!list) adj.set(a, (list = []));
      list.push(b);
    };
    for (const w of doc.wires) {
      if (w.fromId === w.toId) continue;
      link(w.fromId, w.toId);
      link(w.toId, w.fromId);
    }
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = queue[qi]!;
      for (const nb of adj.get(cur.id) ?? []) {
        if (nb === targetId) continue;
        acceptNode(nb, cur.hop + 1);
      }
    }
  }

  const edges: WiredSubgraphEdge[] = [];
  if (hits.some((h) => h.hop > 1)) {
    const inSubgraph = (id: string) => id === targetId || (seenCards.has(id) && id !== targetId) || seenBoxes.has(id);
    for (const w of doc.wires) {
      if (w.fromId !== w.toId && inSubgraph(w.fromId) && inSubgraph(w.toId)) {
        edges.push({ fromId: w.fromId, toId: w.toId, kind: w.kind });
      }
    }
  }
  return { hits, edges };
}
