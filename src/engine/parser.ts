import type { CardKind, ParsedCard, TodoItem } from "../types.js";

const KNOWN_HARNESSES = new Set([
  "antigravity",
  "claude-code",
  "cursor",
  "codex",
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

  const title = extractTitle(firstLine || "(empty)");

  let kind: CardKind = "idea";
  let isActionable = false;
  let role: string | undefined;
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
  } else {
    const roleMatch = firstLine.match(/^\/([a-zA-Z][a-zA-Z0-9_-]*)(?:\s+(.*))?$/);
    if (roleMatch) {
      kind = "agent";
      role = roleMatch[1]!.toLowerCase();
      isActionable = true;
      const firstBody = (roleMatch[2] ?? "").trim();
      body = [firstBody, restLines].filter(Boolean).join("\n").trim();
    } else {
      kind = "idea";
      isActionable = false;
      body = trimmed;
    }
  }

  let targetHarness = normalizeHarness(role);
  if (!targetHarness) {
    for (const m of mentions) {
      const norm = normalizeHarness(m);
      if (norm) {
        targetHarness = norm;
        break;
      }
    }
  }

  return {
    kind,
    title,
    role,
    targetHarness,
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
