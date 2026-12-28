import type { Card, FieldStroke, GitHubMeta, UnfurledLink } from "../types.js";
import { trimEnds } from "../engine/parser.js";

export function escapeHtml(v: unknown): string {
  const s = typeof v === "string" ? v : v === null || v === undefined ? "" : String(v);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
const esc = escapeHtml;

// ============================================================================
// 1. Zero-Dependency Code Syntax Highlighter & GitHub Native Cards
// ============================================================================

const KEYWORDS = new Set([
  "async", "await", "break", "case", "catch", "class", "const", "continue", "def", "default",
  "delete", "do", "elif", "else", "enum", "export", "extends", "false", "finally", "fn", "for",
  "from", "func", "function", "go", "if", "impl", "import", "in", "interface", "is", "lambda",
  "let", "loop", "match", "mod", "mut", "new", "nil", "none", "null", "of", "package", "private",
  "pub", "public", "readonly", "return", "select", "self", "static", "struct", "super", "switch",
  "then", "this", "throw", "trait", "true", "try", "type", "typeof", "undefined", "use", "var",
  "void", "where", "while", "with", "yield", "SELECT", "FROM", "WHERE", "JOIN", "GROUP", "BY",
  "ORDER", "INSERT", "UPDATE", "DELETE", "CREATE", "TABLE", "AS", "AND", "OR", "NOT", "NULL",
  "True", "False", "None",
]);

// A block comment and a string are found by where they start, then closed by hand: as one pattern
// (/\/\*[\s\S]*?\*\//, /"(?:\\.|[^"\\\n])*"/) a run of "/* " or of "\"\"\" with no closer was read
// again to its end from every opener.
const TOKEN_RE = /(\/\/[^\n]*|#[^\n]*|\/\*)|(["'`])|\b(0x[0-9a-fA-F_]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b/g;
/** A string's body after its opening quote (as much as there is; the quote must come next). */
const STRING_BODY_RE: Record<string, RegExp> = { '"': /(?:\\.|[^"\\\n])*/y, "'": /(?:\\.|[^'\\\n])*/y, "`": /(?:\\.|[^`\\])*/y };

export function highlightCodeHtml(rawCode: string, _lang = ""): string {
  const src = String(rawCode || "");
  let out = "";
  let last = 0;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  // Where an opener with no closer stopped reading: any opener of the kind before it has none either.
  const open: Record<string, number> = {};
  while ((m = TOKEN_RE.exec(src)) !== null) {
    let full = m[0]!;
    if (full == "/*" || m[2]) {
      let end = -1;
      if (m.index >= (open[full] ?? -1)) {
        if (m[2]) {
          const re = STRING_BODY_RE[full]!;
          re.lastIndex = m.index + 1;
          end = re.lastIndex + re.exec(src)![0].length;
          if (src[end] != full) open[full] = end;
          else end++;
        } else if ((end = src.indexOf("*/", m.index + 2)) < 0) open[full] = src.length;
        else end += 2;
      }
      if (m.index < (open[full] ?? -1)) {
        // Not a comment or a string here: go on from the next character, as the pattern did.
        TOKEN_RE.lastIndex = m.index + 1;
        continue;
      }
      full = src.slice(m.index, end);
      TOKEN_RE.lastIndex = end;
    }
    if (m.index > last) out += esc(src.slice(last, m.index));
    if (m[1]) {
      out += `<span class="tok-com">${esc(full)}</span>`;
    } else if (m[2]) {
      out += `<span class="tok-str">${esc(full)}</span>`;
    } else if (m[3]) {
      out += `<span class="tok-num">${esc(full)}</span>`;
    } else if (m[4]) {
      if (KEYWORDS.has(full)) {
        out += `<span class="tok-kw">${esc(full)}</span>`;
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(full)) {
        out += `<span class="tok-typ">${esc(full)}</span>`;
      } else if (src[m.index + full.length] === "(") {
        out += `<span class="tok-fn">${esc(full)}</span>`;
      } else {
        out += esc(full);
      }
    } else {
      out += esc(full);
    }
    last = m.index + full.length;
  }
  if (last < src.length) out += esc(src.slice(last));
  return out;
}

export function isCodeFilename(name: string): boolean {
  return /\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|c|cpp|h|hpp|cs|rb|php|swift|kt|sql|sh|bash|zsh|css|scss|html|xml|json|ya?ml|toml)$/i.test(
    name,
  );
}

export function renderGitHubSegment(
  link: UnfurledLink,
  onOpenLink: (url: string) => void,
  onCopyText: (txt: string) => Promise<void>,
): HTMLElement {
  const gh: GitHubMeta = link.github!;
  const wrap = document.createElement("div");
  wrap.className = "fw-media is-resizable-doc fw-github-card";

  const head = document.createElement("div");
  head.className = "fw-gh-head";
  const lineRange =
    gh.lineStart !== undefined
      ? gh.lineEnd && gh.lineEnd !== gh.lineStart
        ? `L${gh.lineStart}–L${gh.lineEnd}`
        : `L${gh.lineStart}`
      : undefined;
  const kindBadge =
    gh.kind === "pr"
      ? `PR #${gh.number ?? ""}`
      : gh.kind === "issue"
        ? `Issue #${gh.number ?? ""}`
        : gh.kind === "blob"
          ? lineRange || "Code"
          : "GitHub Repo";
  const st = (gh.state || "").toLowerCase();
  const stateCls =
    st === "merged" ? "is-merged" : st === "closed" ? "is-closed" : st === "open" ? "is-open" : "";
  head.innerHTML = `
    <span class="fw-gh-head-left">
      <span class="fw-gh-badge">${esc(kindBadge)}</span>
      ${gh.state ? `<span class="fw-gh-state ${stateCls}">${esc(gh.state.toUpperCase())}</span>` : ""}
      <span class="fw-gh-repo" title="${esc(gh.repo)}">${esc(gh.repo)}</span>
    </span>
  `;
  const openBtn = document.createElement("button");
  openBtn.type = "button";
  openBtn.className = "fw-unfurl-open";
  openBtn.textContent = "↗";
  openBtn.title = "Open on GitHub";
  openBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  openBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpenLink(link.url);
  });
  head.appendChild(openBtn);
  wrap.appendChild(head);

  if (gh.kind === "blob") {
    const pathRow = document.createElement("div");
    pathRow.className = "fw-gh-filepath";
    pathRow.innerHTML = `<span>${esc(gh.filePath || gh.title || link.title)}</span>`;
    if (gh.codeSnippet) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "chat-action-btn";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      copyBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void onCopyText(gh.codeSnippet!).then(() => {
          copyBtn.textContent = "Copied!";
          window.setTimeout(() => (copyBtn.textContent = "Copy"), 1300);
        });
      });
      pathRow.appendChild(copyBtn);
    }
    wrap.appendChild(pathRow);

    if (gh.codeSnippet) {
      const startLine = gh.lineStart || 1;
      const lines = gh.codeSnippet.split("\n");
      const pre = document.createElement("pre");
      pre.className = "fw-doc-excerpt fw-code-pre";
      pre.addEventListener("pointerdown", (e) => e.stopPropagation());
      pre.innerHTML = lines
        .map(
          (ln, idx) =>
            `<span class="fw-code-ln">${startLine + idx}</span>${highlightCodeHtml(ln, gh.language)}`,
        )
        .join("\n");
      wrap.appendChild(pre);
    }
  } else {
    const titleEl = document.createElement("div");
    titleEl.className = "fw-cite-title";
    titleEl.textContent = gh.title || link.title || gh.repo;
    wrap.appendChild(titleEl);

    const descText = gh.body || link.description || "";
    if (descText) {
      const desc = document.createElement("div");
      desc.className = "fw-unfurl-desc";
      desc.textContent = descText;
      wrap.appendChild(desc);
    }

    const metaParts: string[] = [];
    if (typeof gh.stars === "number") metaParts.push(`★ ${gh.stars.toLocaleString()}`);
    if (gh.language) metaParts.push(gh.language);
    if (gh.author) metaParts.push(`@${gh.author}`);
    if (metaParts.length > 0) {
      const foot = document.createElement("div");
      foot.className = "fw-social-foot";
      foot.textContent = metaParts.join(" · ");
      wrap.appendChild(foot);
    }
  }

  return wrap;
}

// ============================================================================
// 2. Direct-on-Field Freehand Whiteboard Ink (World-Coordinate SVG Layer)
// ============================================================================

export const FIELD_INK_COLORS = ["#1e1e1c", "#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed"] as const;
export const FIELD_INK_WIDTHS: ReadonlyArray<{ w: number; label: string }> = [
  { w: 2.5, label: "S" },
  { w: 4.5, label: "M" },
  { w: 8.5, label: "L" },
];

export function fieldStrokeToSvgPath(pts: number[]): string {
  if (pts.length < 2) return "";
  const x0 = pts[0]!;
  const y0 = pts[1]!;
  if (pts.length === 2) {
    return `M${x0} ${y0}L${(x0 + 0.1).toFixed(1)} ${(y0 + 0.1).toFixed(1)}`;
  }
  let d = `M${x0} ${y0}`;
  for (let i = 2; i + 1 < pts.length; i += 2) {
    const px = pts[i - 2]!;
    const py = pts[i - 1]!;
    const cx = pts[i]!;
    const cy = pts[i + 1]!;
    const mx = ((px + cx) / 2).toFixed(1);
    const my = ((py + cy) / 2).toFixed(1);
    d += `Q${px} ${py} ${mx} ${my}`;
  }
  d += `L${pts[pts.length - 2]!} ${pts[pts.length - 1]!}`;
  return d;
}

function pointToSegDistSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const qx = x1 + t * dx;
  const qy = y1 + t * dy;
  return (px - qx) * (px - qx) + (py - qy) * (py - qy);
}

export function strokeHitsPoint(stroke: FieldStroke, wx: number, wy: number, radius: number): boolean {
  const pts = stroke.pts;
  if (pts.length < 2) return false;
  const r = radius + (stroke.w || 4) * 0.5;
  const rSq = r * r;
  if (pts.length === 2) {
    const dx = wx - pts[0]!;
    const dy = wy - pts[1]!;
    return dx * dx + dy * dy <= rSq;
  }
  for (let i = 2; i + 1 < pts.length; i += 2) {
    if (pointToSegDistSq(wx, wy, pts[i - 2]!, pts[i - 1]!, pts[i]!, pts[i + 1]!) <= rSq) {
      return true;
    }
  }
  return false;
}

export function getFieldStrokesBounds(
  strokes: FieldStroke[] | undefined,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (!strokes || strokes.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let any = false;
  for (const s of strokes) {
    const pad = (s.w || 4) * 0.5;
    for (let i = 0; i + 1 < s.pts.length; i += 2) {
      const x = s.pts[i]!, y = s.pts[i + 1]!;
      if (x - pad < minX) minX = x - pad;
      if (y - pad < minY) minY = y - pad;
      if (x + pad > maxX) maxX = x + pad;
      if (y + pad > maxY) maxY = y + pad;
      any = true;
    }
  }
  return any ? { minX, minY, maxX, maxY } : null;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function renderFieldInkLayer(
  svgEl: SVGSVGElement,
  strokes: FieldStroke[] | undefined,
  draftStroke?: FieldStroke | null,
  erasingIds?: Set<string>,
): void {
  svgEl.innerHTML = "";
  const list = strokes ?? [];
  const appendStroke = (s: FieldStroke, isDraft = false) => {
    const d = fieldStrokeToSvgPath(s.pts);
    if (!d) return;
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    p.setAttribute("stroke-width", String(s.w || 4.5));
    const isDefaultInk = s.c === "#1e1e1c" || s.c === "#1d1d1b";
    p.setAttribute("class", `fw-field-stroke${isDefaultInk ? " is-default-ink" : ""}${erasingIds?.has(s.id) ? " is-erasing" : ""}${isDraft ? " is-draft" : ""}`);
    if (!isDefaultInk) {
      p.setAttribute("stroke", s.c);
    }
    p.dataset.strokeId = s.id;
    svgEl.appendChild(p);
  };
  for (const s of list) appendStroke(s, false);
  if (draftStroke) appendStroke(draftStroke, true);
}

// ============================================================================
// 3. Another Board as a Card — Field Doorway Portals (`[[field:<name>]]`)
// ============================================================================

export interface FieldPortalPreview {
  exists: boolean;
  field: string;
  title: string;
  cardCount: number;
  boxCount: number;
  wireCount: number;
  miniNodes: Array<{ x: number; y: number; w: number; h: number; color: string; isBox?: boolean }>;
  miniWires: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  /** A shared Field's portal to a Field that is not shared: no way through. */
  notShared?: boolean;
  /** The Tink's own line, when what is the case depends on who is looking (a cloud thought's portal not made yet). */
  line?: string;
}

const PORTAL_TOKEN_RE = /\[\[field:((?:@[a-zA-Z0-9][a-zA-Z0-9-]{1,30}\/)?[a-zA-Z0-9_-]+)\]\]/g;
/** A whole Tink that is one portal, read on the trimmed text. The lookahead takes the spaces after the
 *  word all at once, so a long run of spaces is read once and not again from each one. */
export const PURE_PORTAL_RE = /^(?:\[\[field:((?:@[a-zA-Z0-9][a-zA-Z0-9-]{1,30}\/)?[a-zA-Z0-9_-]+)\]\]|\/(?:portal|board|field|doorway)(?=(\s+))\2((?:@[a-zA-Z0-9][a-zA-Z0-9-]{1,30}\/)?[a-zA-Z0-9_ -]+))$/i;

export function slugifyPortalTarget(raw: string): string {
  const cross = raw.trim().match(/^@([a-zA-Z0-9][a-zA-Z0-9-]{1,30})\/(.+)$/);
  if (cross) {
    const slug = trimEnds(cross[2]!.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-"), "-");
    return slug ? `@${cross[1]!.toLowerCase()}/${slug}` : "";
  }
  return trimEnds(raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-"), "-");
}

export function isPureFieldPortalText(text: string): boolean {
  const m = (text || "").trim().match(PURE_PORTAL_RE);
  if (!m) return false;
  return Boolean(slugifyPortalTarget(m[1] || m[3] || ""));
}

export function extractFieldPortalTargets(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const slashMatch = (text || "").trim().match(/^\/(?:portal|board|field|doorway)\s+([^\r\n]+)/i);
  if (slashMatch?.[1]) {
    const slug = slugifyPortalTarget(slashMatch[1].replace(/^\[\[field:|\]\]$/g, ""));
    if (slug) {
      seen.add(slug);
      out.push(slug);
    }
  }
  PORTAL_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PORTAL_TOKEN_RE.exec(text)) !== null) {
    const raw = m[1]?.trim();
    const id = raw?.startsWith("@") ? slugifyPortalTarget(raw) : raw;
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

const MINI_WASH: Record<string, string> = {
  paper: "#ffffff",
  sky: "#dbeafe",
  butter: "#fef3c7",
  sage: "#dcfce7",
  peach: "#ffedd5",
  lavender: "#ede9fe",
};

export function renderFieldPortalSegment(
  card: Card,
  targetField: string,
  preview: FieldPortalPreview | null,
  onEnterField: (fieldName: string) => void,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-portal-card";
  wrap.dataset.portalTarget = targetField;
  wrap.title = `Open "${preview?.title || targetField}"`;

  const title = preview?.title || targetField;
  const stats = preview?.line ? preview.line : preview?.notShared
    ? "Not here"
    : preview
    ? preview.exists
      ? `${preview.cardCount} Tink${preview.cardCount === 1 ? "" : "s"}${preview.boxCount ? ` · ${preview.boxCount} box${preview.boxCount === 1 ? "" : "es"}` : ""}${preview.wireCount ? ` · ${preview.wireCount} wire${preview.wireCount === 1 ? "" : "s"}` : ""}`
      : "Not made yet · step through to make it"
    : "Loading preview…";

  // A small still picture of the Field it opens: its boxes, Tinks and lines.
  const frame = document.createElement("div");
  frame.className = "fw-portal-frame";

  if (preview && preview.miniNodes.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of preview.miniNodes) {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.w > maxX) maxX = n.x + n.w;
      if (n.y + n.h > maxY) maxY = n.y + n.h;
    }
    const pad = 90;
    const vx = Math.round(minX - pad);
    const vy = Math.round(minY - pad);
    const vw = Math.max(240, Math.round(maxX - minX + pad * 2));
    const vh = Math.max(240, Math.round(maxY - minY + pad * 2));
    const strokeColor = "var(--text-primary,#1d1d1b)";
    const rectsSvg = preview.miniNodes
      .map((n) => {
        const fill = MINI_WASH[n.color] || "#ffffff";
        return n.isBox
          ? `<rect x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" rx="16" fill="${fill}" fill-opacity="0.58" stroke="${strokeColor}" stroke-width="5" stroke-dasharray="12 9"/>`
          : `<rect x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" rx="12" fill="${fill}" stroke="${strokeColor}" stroke-width="4.5"/>`;
      })
      .join("");
    const wiresSvg = preview.miniWires
      .map(
        (w) =>
          `<line x1="${Math.round(w.x1)}" y1="${Math.round(w.y1)}" x2="${Math.round(w.x2)}" y2="${Math.round(w.y2)}" stroke="${strokeColor}" stroke-width="6" stroke-opacity="0.88"/>`,
      )
      .join("");
    frame.innerHTML = `<svg viewBox="${vx} ${vy} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${wiresSvg}${rectsSvg}</svg>`;
  } else {
    frame.innerHTML = `<strong>${esc(title)}</strong>`;
  }
  wrap.appendChild(frame);

  // Where it goes, and the way in
  const hud = document.createElement("div");
  hud.className = "fw-portal-hud";
  const meta = document.createElement("div");
  meta.className = "fw-portal-meta";
  meta.innerHTML = `
    <span class="fw-portal-title">${esc(title)}</span>
    <span class="fw-portal-stats">${esc(stats)}</span>
  `;
  const enterBtn = document.createElement("button");
  enterBtn.type = "button";
  enterBtn.className = "fw-portal-enter";
  enterBtn.dataset.portalEnter = targetField;
  enterBtn.setAttribute("aria-label", `Open ${title}`);
  enterBtn.textContent = "Step through →";
  enterBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  enterBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onEnterField(targetField);
  });
  if (preview?.notShared) {
    wrap.dataset.notShared = "";
    wrap.title = title;
    hud.append(meta);
  } else hud.append(meta, enterBtn);
  wrap.appendChild(hud);

  return wrap;
}
