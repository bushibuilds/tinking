import type { AgentCardSpec, CardKind, ParsedCard, TodoItem } from "../types.js";

const KNOWN_HARNESSES = new Set([
  "claude",
  "claude-code",
  "agy",
  "antigravity",
  "codex",
  "openai-codex",
  "cursor",
  "gemini-cli",
  "windsurf",
  "claude-desktop",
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

export function parseCard(text: string): ParsedCard {
  const rawLines = text.split(/\r?\n/);
  const trimmed = text.trim();
  const lines = trimmed ? trimmed.split(/\r?\n/) : [""];
  const firstLine = (lines[0] ?? "").trim();
  const restLines = lines.slice(1).join("\n").trim();

  // Extract todos with original line indices
  const todos: TodoItem[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const m = rawLines[i]!.match(/^\s*[-*]?\s*\[([ xX])\]\s*(.+)$/);
    if (m) {
      todos.push({
        checked: m[1]!.toLowerCase() === "x",
        text: m[2]!.trim(),
        lineIndex: i,
      });
    }
  }

  // Extract [[tags]]
  const tags: string[] = [];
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

  // Extract @mentions
  const mentions: string[] = [];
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

  // Extract http/https URLs
  const urls: string[] = [];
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

  // Extract folded notes: `∴ label::body`
  const foldedNotes: Array<{ label: string; body: string }> = [];
  for (const line of rawLines) {
    const fm = line.match(/∴\s*([^:]+)::(.+)/);
    if (fm) {
      foldedNotes.push({
        label: fm[1]!.trim(),
        body: fm[2]!.trim(),
      });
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

  const computeFenceMatch = trimmed.match(/```compute\s*\r?\n([\s\S]*?)```/i);

  if (firstLine.startsWith("∴")) {
    kind = "result";
    isActionable = false;
    body = trimmed.slice(1).trim();
  } else if (/^\/(?:data|records|types)(?:\s|$|\(|\[)/i.test(firstLine)) {
    kind = "data";
    isActionable = true;
    const afterCmd = firstLine.replace(/^\/(?:data|records|types)\s*/i, "");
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
    if (roleMatch) {
      kind = "agent";
      role = roleMatch[1]!.toLowerCase();
      isActionable = true;
      if (roleMatch[2] !== undefined) {
        agentSpec = parseAgentSpecAttrs(roleMatch[2]);
      }
      const firstBody = (roleMatch[3] ?? "").trim();
      body = [firstBody, restLines].filter(Boolean).join("\n").trim();
      turns = splitAgentTurns(body);
    } else {
      kind = "idea";
      isActionable = false;
      body = trimmed;
    }
  }

  let targetHarness: string | null = agentSpec?.harness
    ? agentSpec.harness.toLowerCase()
    : normalizeHarness(role);
  if (!targetHarness) {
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

  let token = patch.harness ? patch.harness.trim().toLowerCase() : "claude";
  let attrs: Record<string, string> = {};
  let tail = firstLine;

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
      token = patch.harness
        ? patch.harness.trim().toLowerCase()
        : existingToken;
      if (patch.harness) {
        delete attrs.harness;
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
