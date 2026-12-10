import type { AgentCardSpec, CardKind, ParsedCard, TodoItem } from "../types.js";
import { harnessForWord, matchCommand } from "./commands.js";

// Harnesses that have an adapter. An @mention of one of these picks it inside a real
// agent or chat card. Anything else (cursor, windsurf, ...) is just a word.
const KNOWN_HARNESSES = new Set([
  "claude",
  "claude-code",
  "agy",
  "antigravity",
  "codex",
  "openai-codex",
]);

function normalizeHarness(raw: string | undefined): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase().trim();
  if (KNOWN_HARNESSES.has(lower)) return lower;
  return null;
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
  const attrRegex =
    /([a-zA-Z_][a-zA-Z0-9_-]*)\s*[=:]\s*(?:"([^"]*)"|'([^']*)'|([^\s,\]]+))/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(rawBracket)) !== null) {
    const key = m[1]!.toLowerCase();
    const val = (m[2] ?? m[3] ?? m[4] ?? "").trim();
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
  return spec;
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

export function parseCard(text: string): ParsedCard {
  if (text.length <= MAX_PARSE_CACHE_LEN) {
    const cached = parseCache.get(text);
    if (cached !== undefined) return cached;
  }
  const result = parseCardUncached(text);
  if (text.length <= MAX_PARSE_CACHE_LEN) {
    if (parseCache.size >= MAX_PARSE_CACHE) {
      let drop = MAX_PARSE_CACHE >> 1;
      for (const k of parseCache.keys()) {
        parseCache.delete(k);
        if (--drop <= 0) break;
      }
    }
    parseCache.set(text, result);
  }
  return result;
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
      const m = line.match(/^\s*[-*]?\s*\[([ xX])\]\s*(.+)$/);
      if (m) {
        todos.push({
          checked: m[1]!.toLowerCase() === "x",
          text: m[2]!.trim(),
          lineIndex: i,
        });
      }
    }
  }

  // Extract [[tags]] (fast-path skip when no `[[`)
  const tags: string[] = [];
  if (text.includes("[[")) {
    const tagSet = new Set<string>();
    const tagRegex = /\[\[([^\]]+)\]\]/g;
    let tm: RegExpExecArray | null;
    while ((tm = tagRegex.exec(text)) !== null) {
      const tag = tm[1]!.trim();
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
  if (text.includes("://")) {
    const urlSet = new Set<string>();
    const urlRegex = /https?:\/\/[^\s)\]>]+/gi;
    let um: RegExpExecArray | null;
    while ((um = urlRegex.exec(text)) !== null) {
      const cleaned = um[0]!.replace(/[.,;:!?]+$/, "");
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
      const fm = line.match(/∴\s*([^:]+)::(.+)/);
      if (fm) {
        foldedNotes.push({
          label: fm[1]!.trim(),
          body: fm[2]!.trim(),
        });
      }
    }
  }

  let title = extractTitle(firstLine || "(empty)");

  let kind: CardKind = "idea";
  let isActionable = false;
  let role: string | undefined;
  let agentSpec: AgentCardSpec | undefined;
  let turns: string[] | undefined;
  let body = trimmed;
  let dataDepth: "shallow" | "deep" | undefined;
  let dataFile: string | undefined;
  let unknownCommand: ParsedCard["unknownCommand"];
  let commandHarness: string | null = null;

  const computeFenceMatch = trimmed.includes("```")
    ? trimmed.match(/```compute\s*\r?\n([\s\S]*?)```/i)
    : null;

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

    const bracketMatch = afterCmd.match(/(\[[^\]]+\])/);
    const parts: string[] = [];
    if (bracketMatch?.[1]) {
      parts.push(bracketMatch[1]);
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
      const inlinePipeline = firstLine.replace(/^\/compute\s*/i, "").trim();
      if (inlinePipeline) parts.push(inlinePipeline);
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
    const exprFirst = firstLine.replace(/^(?:\?|\/if)\s*/i, "").trim();
    body = [exprFirst, restLines].filter(Boolean).join(" ").trim();
  } else if (/^\/(?:sh|term)(?:\s|$)/i.test(firstLine)) {
    kind = "shell";
    isActionable = true;
    const cmdFirst = firstLine.replace(/^\/(?:sh|term)\s*/i, "").trim();
    body = [cmdFirst, restLines].filter(Boolean).join("\n").trim();
  } else if (/^\/ask(?:\s|$)/i.test(firstLine)) {
    kind = "ask";
    isActionable = false;
    const qFirst = firstLine.replace(/^\/ask\s*/i, "").trim();
    body = [qFirst, restLines].filter(Boolean).join("\n").trim();
  } else if (/^\/chat(?:\s|$|\[)/i.test(firstLine)) {
    const chatMatch = firstLine.match(
      /^\/chat(?:\s*\[([^\]]*)\])?(?:\s+(.*))?$/i,
    );
    kind = "chat";
    role = "chat";
    isActionable = true;
    if (chatMatch?.[1] !== undefined) {
      agentSpec = parseAgentSpecAttrs(chatMatch[1]);
    }
    const topicTitle = (chatMatch?.[2] ?? "").trim();
    title = topicTitle ? extractTitle(topicTitle) : "Live Chat";
    body = restLines;
  } else {
    const roleMatch = firstLine.match(
      /^\/([a-zA-Z][a-zA-Z0-9_-]*)(?:\s*\[([^\]]*)\])?(?:\s+(.*))?$/,
    );
    const cmd = matchCommand(firstLine);
    if (roleMatch && cmd?.command?.kind === "agent") {
      // Only real AI commands dispatch: /ai, /agent, /claude, /codex, /agy and aliases.
      kind = "agent";
      isActionable = true;
      if (roleMatch[2] !== undefined) {
        agentSpec = parseAgentSpecAttrs(roleMatch[2]);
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
  if (!targetHarness && kind === "chat") {
    targetHarness = "claude";
  }

  return {
    kind,
    title,
    role,
    targetHarness,
    ...(agentSpec ? { agentSpec } : {}),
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

  const match = firstLine.match(
    /^\/([a-zA-Z][a-zA-Z0-9_-]*)(?:\s*\[([^\]]*)\])?(?:\s+(.*))?$/,
  );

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
    if (match[2] !== undefined) {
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

export function appendAgentFollowUp(text: string, followUp: string): string {
  const clean = followUp.trim();
  if (!clean) return text;
  const base = text.replace(/\s+$/, "");
  return `${base}\n---\n> ${clean}`;
}

export function toggleTodoInText(text: string, lineIndex: number): string {
  const lines = text.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return text;
  }
  const line = lines[lineIndex]!;
  lines[lineIndex] = line.replace(
    /^(\s*[-*]?\s*)\[([ xX])\]/,
    (_match, prefix: string, mark: string) =>
      `${prefix}[${mark.toLowerCase() === "x" ? " " : "x"}]`,
  );
  return lines.join("\n");
}

/** `/word [options] rest` -> the command word and the text without the options block. */
function splitCommandOptions(text: string): { word: string; rest: string } | null {
  const m = text.trim().match(/^\/([a-zA-Z][a-zA-Z0-9_-]*)[ \t]*(?:\[[^\]\n]*\])?([\s\S]*)$/);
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
