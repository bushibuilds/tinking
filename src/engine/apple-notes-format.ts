import type { AppleNoteMeta } from "../types.js";
import { trimEnds } from "./parser.js";

export interface AppleNoteSummary {
  id: string;
  title: string;
  modifiedAt: string;
}

export interface AppleNotesListResult {
  supported: boolean;
  notes: AppleNoteSummary[];
  error?: string;
}

export interface AppleNoteFull {
  id: string;
  title: string;
  folder?: string;
  modifiedAt?: string;
  markdown: string;
}

/** A code point an entity names, or nothing when it names none (`&#x110000;` threw "Invalid code point": fuzz 19). */
const codePoint = (cp: number): string => (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "");

/**
 * The opening tags of these kinds that no closing tag follows, marked so the paired patterns below pass them by (the
 * last pattern takes them out as any tag). Each such pattern looked from every unclosed tag to the end of the text:
 * a paste of 16,000 characters of `<b>` took 0.4 s, and a big one minutes (fuzz 19).
 */
function unpaired(s: string, names: string): string {
  let last = -1;
  for (const m of s.matchAll(new RegExp(`</(?:${names})>`, "gi"))) last = m.index;
  return s.slice(0, last + 1) + s.slice(last + 1).replace(new RegExp(`<(?=(?:${names})\\b)`, "gi"), "<\uE000");
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => codePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => codePoint(parseInt(dec, 10)));
}

/**
 * Zero-dependency HTML -> Markdown converter tailored for Apple Notes HTML bodies
 * (pure TypeScript with zero Node/DOM imports so both engine and browser UI share it).
 */
export function htmlToAppleNoteMarkdown(
  rawHtml: string,
  fallbackTitle = "Apple Note",
): { title: string; markdown: string } {
  if (!rawHtml || !rawHtml.trim()) {
    return { title: fallbackTitle, markdown: "" };
  }

  let s = rawHtml.replace(/\r\n/g, "\n");
  // After the last ">" no tag can close: its "<"s are words (as before), written so no pattern looks from each to the end.
  const end = s.lastIndexOf(">");
  s = s.slice(0, end + 1) + s.slice(end + 1).replace(/</g, "&lt;");
  const P = (names: string) => (s = unpaired(s, names));
  P("head|style|script|noscript");
  P("object");
  s = s
    .replace(/<(?:head|style|script|noscript)\b[^<>]*>[\s\S]*?<\/(?:head|style|script|noscript)>/gi, "")
    .replace(/<img\b[^<>]*alt=["']([^"'<>]+)["'][^>]*>/gi, (_m, alt) => `[Image: ${alt}]`)
    .replace(/<img\b[^<>]*>/gi, "")
    .replace(/<object\b[^<>]*>[\s\S]*?<\/object>/gi, "");

  for (const k of ["b|strong", "i|em", "s|strike|del", "code", "a"]) P(k);
  s = s
    .replace(/<(?:b|strong)\b[^<>]*>([\s\S]*?)<\/(?:b|strong)>/gi, (_m, t) => {
      const inner = t.trim();
      return inner ? `**${inner}**` : "";
    })
    .replace(/<(?:i|em)\b[^<>]*>([\s\S]*?)<\/(?:i|em)>/gi, (_m, t) => {
      const inner = t.trim();
      return inner ? `*${inner}*` : "";
    })
    .replace(/<(?:s|strike|del)\b[^<>]*>([\s\S]*?)<\/(?:s|strike|del)>/gi, (_m, t) => {
      const inner = t.trim();
      return inner ? `~~${inner}~~` : "";
    })
    .replace(/<code\b[^<>]*>([\s\S]*?)<\/code>/gi, (_m, t) => `\`${t.trim()}\``)
    .replace(/<a\b[^<>]*href=["']([^"'<>]+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, label) => {
      const cleanLabel = decodeHtmlEntities(label.replace(/<[^>]+>/g, "")).trim();
      const cleanHref = decodeHtmlEntities(href).trim();
      if (!cleanHref || cleanHref.startsWith("javascript:")) return cleanLabel;
      return cleanLabel && cleanLabel !== cleanHref ? `[${cleanLabel}](${cleanHref})` : cleanHref;
    });

  for (const k of ["h1", "h2", "h3", "h4|h5|h6", "pre", "table", "li"]) P(k);
  s = s
    .replace(/<h1\b[^<>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
    .replace(/<h2\b[^<>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
    .replace(/<h3\b[^<>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n")
    .replace(/<h[4-6]\b[^<>]*>([\s\S]*?)<\/h[4-6]>/gi, "\n#### $1\n");

  s = s.replace(/<pre\b[^<>]*>([\s\S]*?)<\/pre>/gi, (_m, code) => {
    const clean = decodeHtmlEntities(code.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trimEnd();
    return `\n\`\`\`\n${clean}\n\`\`\`\n`;
  });

  s = s.replace(/<table\b[^<>]*>([\s\S]*?)<\/table>/gi, (_m, tbl) => {
    const rows: string[][] = [];
    for (const tr of unpaired(tbl, "tr").matchAll(/<tr\b[^<>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...unpaired(tr[1]!, "th|td").matchAll(/<t[hd]\b[^<>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) =>
        decodeHtmlEntities(c[1]!.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim(),
      );
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length === 0) return "";
    const cols = Math.max(...rows.map((r) => r.length));
    const pad = (r: string[]) => Array.from({ length: cols }, (_, i) => (r[i] || "").replace(/\|/g, "\\|"));
    const header = `| ${pad(rows[0]!).join(" | ")} |`;
    const sep = `| ${Array.from({ length: cols }, () => "---").join(" | ")} |`;
    const body = rows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`);
    return `\n${[header, sep, ...body].join("\n")}\n`;
  });

  s = s.replace(/<li\b([^<>]*)>([\s\S]*?)<\/li>/gi, (_m, attrs, inner) => {
    const hasCheckedInput = /<input\b[^<>]*type=["']checkbox["'][^>]*checked/i.test(inner) || /checked/i.test(attrs);
    const hasUncheckedInput = /<input\b[^<>]*type=["']checkbox["']/i.test(inner);
    const stripped = inner.replace(/<input\b[^<>]*>/gi, "").trim();
    if (hasCheckedInput || /^[☑✓✔]/.test(stripped)) {
      return `\n- [x] ${stripped.replace(/^[☑✓✔]\s*/, "")}\n`;
    }
    if (hasUncheckedInput || /^[☐□○]/.test(stripped)) {
      return `\n- [ ] ${stripped.replace(/^[☐□○]\s*/, "")}\n`;
    }
    return `\n- ${stripped.replace(/^[•◦▪-]\s+/, "")}\n`;
  });

  s = s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|ul|ol|blockquote|section|article|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "");

  s = decodeHtmlEntities(s);

  const rawLines = s.split("\n").map((line) =>
    trimEnds(line.replace(/\u00a0/g, " "), " \t", false)
      .replace(/^\s*[☑✓✔]\s+/, "- [x] ")
      .replace(/^\s*[☐□]\s+/, "- [ ] ")
      .replace(/^\s*[•◦▪]\s+/, "- "),
  );

  const cleanedLines: string[] = [];
  let blankRun = 0;
  for (const ln of rawLines) {
    if (!ln.trim()) {
      blankRun++;
      if (blankRun <= 1 && cleanedLines.length > 0) cleanedLines.push("");
    } else {
      blankRun = 0;
      cleanedLines.push(ln);
    }
  }
  while (cleanedLines.length > 0 && !cleanedLines[cleanedLines.length - 1]!.trim()) {
    cleanedLines.pop();
  }

  let title = (fallbackTitle || "").trim();
  if (cleanedLines.length > 0) {
    const firstPlain = cleanedLines[0]!.replace(/^#+\s*/, "").replace(/^\*\*|\*\*$/g, "").trim();
    if (!title || title === "Apple Note") {
      title = firstPlain.slice(0, 90) || "Apple Note";
    }
    if (firstPlain && firstPlain.toLowerCase() === title.toLowerCase()) {
      cleanedLines.shift();
      while (cleanedLines.length > 0 && !cleanedLines[0]!.trim()) cleanedLines.shift();
    }
  }

  return {
    title: title || "Apple Note",
    markdown: cleanedLines.join("\n").trim(),
  };
}

export function buildAppleNoteCardText(meta: AppleNoteMeta, markdownBody: string): string {
  const cleanTitle = (meta.title || "Apple Note").replace(/\r?\n/g, " ").trim();
  const cleanBody = (markdownBody || "").trim();
  return cleanBody ? `/notes ${cleanTitle}\n${cleanBody}` : `/notes ${cleanTitle}`;
}

export function parseIcloudNoteUrl(rawUrl: string): { url: string; token: string } | null {
  const trimmed = (rawUrl || "").trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const parts = u.pathname.split("/").filter(Boolean);
    if (host === "icloud.com" && parts[0] === "notes" && parts[1]) {
      return { url: trimmed, token: parts[1] };
    }
  } catch {
    // ignore
  }
  return null;
}
