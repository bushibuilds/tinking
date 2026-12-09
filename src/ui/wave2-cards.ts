import type { Card, FieldStroke, GitHubMeta, UnfurledLink } from "../types.js";

function esc(v: unknown): string {
  const s = typeof v === "string" ? v : v === null || v === undefined ? "" : String(v);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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

const TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\b(0x[0-9a-fA-F_]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b/g;

export function highlightCodeHtml(rawCode: string, _lang = ""): string {
  const src = String(rawCode || "");
  let out = "";
  let last = 0;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(src)) !== null) {
    if (m.index > last) out += esc(src.slice(last, m.index));
    const full = m[0]!;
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
      desc.style.webkitLineClamp = "3";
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
}

const PORTAL_TOKEN_RE = /\[\[field:([a-zA-Z0-9_-]+)\]\]/g;
const PURE_PORTAL_RE = /^\s*(?:\[\[field:([a-zA-Z0-9_-]+)\]\]|\/(?:portal|board|field|doorway)\s+([a-zA-Z0-9_ -]+?))\s*$/i;

function slugifyPortalTarget(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isPureFieldPortalText(text: string): boolean {
  const m = (text || "").match(PURE_PORTAL_RE);
  if (!m) return false;
  return Boolean(slugifyPortalTarget(m[1] || m[2] || ""));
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
    const id = m[1]?.trim();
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

function portalPolarityForColor(color: Card["color"] | undefined): "acid" | "gold" | "cyan" | "violet" {
  if (color === "butter" || color === "peach") return "gold";
  if (color === "sky") return "cyan";
  if (color === "lavender") return "violet";
  return "acid";
}

export function renderFieldPortalSegment(
  card: Card,
  targetField: string,
  preview: FieldPortalPreview | null,
  onEnterField: (fieldName: string) => void,
): HTMLElement {
  const polarity = portalPolarityForColor(card.color);
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-portal-card";
  wrap.dataset.polarity = polarity;
  wrap.dataset.portalTarget = targetField;
  wrap.title = `Drag to move · Double-click or press Step through to jump into "${preview?.title || targetField}"`;

  const title = preview?.title || targetField;
  const stats = preview
    ? preview.exists
      ? `${preview.cardCount} Tink${preview.cardCount === 1 ? "" : "s"}${preview.boxCount ? ` · ${preview.boxCount} box${preview.boxCount === 1 ? "" : "es"}` : ""}${preview.wireCount ? ` · ${preview.wireCount} wire${preview.wireCount === 1 ? "" : "s"}` : ""}`
      : "New dimension · opens on entry"
    : "Opening rift…";

  const shell = document.createElement("div");
  shell.className = "fw-portal-shell";

  const corona = document.createElement("div");
  corona.className = "fw-portal-corona";
  shell.appendChild(corona);

  // Inner marbled interdimensional green-and-yellow spiral vortex + live board rift
  const aperture = document.createElement("div");
  aperture.className = "fw-portal-aperture";

  // Full-bleed rotating marbled spiral vortex arms (curling chartreuse, lime, emerald & pale yellow)
  const vortex = document.createElement("div");
  vortex.className = "fw-portal-vortex";
  vortex.innerHTML = `<svg class="fw-portal-swirl" viewBox="-120 -120 240 240" aria-hidden="true">
    <circle cx="0" cy="0" r="118" class="pv-bg"/>
    <path class="pv-band pv-b1" d="M0,0 C18,-6 34,12 28,32 C20,58 -18,68 -46,52 C-82,32 -92,-20 -66,-60 C-34,-108 38,-116 86,-78 C116,-54 122,-8 108,36"/>
    <path class="pv-band pv-b2" d="M0,0 C-16,8 -32,-10 -26,-30 C-18,-56 20,-66 48,-50 C84,-30 94,22 68,62 C36,110 -36,118 -84,80 C-114,56 -120,10 -106,-34"/>
    <path class="pv-band pv-b3" d="M6,-4 C24,14 14,42 -12,46 C-44,50 -68,18 -62,-18 C-54,-64 -4,-92 46,-78 C96,-64 118,-4 96,52"/>
    <path class="pv-band pv-b4" d="M-6,4 C-24,-14 -14,-42 12,-46 C44,-50 68,-18 62,18 C54,64 4,92 -46,78 C-96,64 -118,4 -96,-52"/>
    <circle cx="-54" cy="-38" r="11" class="pv-eddy"/>
    <circle cx="62" cy="34" r="13" class="pv-eddy pv-eddy-alt"/>
    <circle cx="-26" cy="68" r="9" class="pv-eddy pv-eddy-core"/>
    <circle cx="34" cy="-64" r="8" class="pv-eddy pv-eddy-core"/>
  </svg>`;
  aperture.appendChild(vortex);

  const worldLayer = document.createElement("div");
  worldLayer.className = "fw-portal-world";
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
    const rectsSvg = preview.miniNodes
      .map((n) => {
        const fill = MINI_WASH[n.color] || "#ffffff";
        return n.isBox
          ? `<rect x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" rx="16" fill="${fill}" fill-opacity="0.58" stroke="#14532d" stroke-width="5" stroke-dasharray="12 9"/>`
          : `<rect x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" rx="12" fill="${fill}" stroke="#14532d" stroke-width="4.5"/>`;
      })
      .join("");
    const wireColor = polarity === "gold" ? "#ca8a04" : polarity === "cyan" ? "#0284c7" : polarity === "violet" ? "#9333ea" : "#15803d";
    const wiresSvg = preview.miniWires
      .map(
        (w) =>
          `<line x1="${Math.round(w.x1)}" y1="${Math.round(w.y1)}" x2="${Math.round(w.x2)}" y2="${Math.round(w.y2)}" stroke="${wireColor}" stroke-width="6" stroke-opacity="0.88"/>`,
      )
      .join("");
    worldLayer.innerHTML = `<div class="fw-portal-rift-well"><svg viewBox="${vx} ${vy} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${wiresSvg}${rectsSvg}</svg></div>`;
  } else {
    worldLayer.innerHTML = `<div class="fw-portal-rift-well fw-portal-empty"><span>✦</span><strong>${esc(title)}</strong></div>`;
  }
  aperture.appendChild(worldLayer);

  const vignette = document.createElement("div");
  vignette.className = "fw-portal-vignette";
  aperture.appendChild(vignette);
  shell.appendChild(aperture);

  const plasma = document.createElement("div");
  plasma.className = "fw-portal-plasma";
  shell.appendChild(plasma);

  // Bubbly organic outer rim wisps + floating portal-fluid droplets!
  const wisps = document.createElement("div");
  wisps.className = "fw-portal-wisps-wrap";
  wisps.innerHTML = `<svg class="fw-portal-wisps" viewBox="0 0 240 300" preserveAspectRatio="none" aria-hidden="true">
    <ellipse class="pw-arc pw-a1" cx="120" cy="150" rx="108" ry="138" pathLength="280"/>
    <ellipse class="pw-arc pw-a2" cx="120" cy="150" rx="103" ry="133" pathLength="280"/>
    <ellipse class="pw-arc pw-a3" cx="120" cy="150" rx="112" ry="142" pathLength="280"/>
    <circle class="pw-drop pw-d1" cx="22" cy="76" r="6.5"/>
    <circle class="pw-drop pw-d2" cx="13" cy="96" r="3.6"/>
    <circle class="pw-drop pw-d3" cx="221" cy="108" r="7.2"/>
    <circle class="pw-drop pw-d4" cx="230" cy="128" r="3.8"/>
    <circle class="pw-drop pw-d5" cx="30" cy="228" r="5.5"/>
    <circle class="pw-drop pw-d6" cx="212" cy="216" r="6"/>
    <circle class="pw-drop pw-d7" cx="122" cy="7" r="4.8"/>
  </svg>`;
  shell.appendChild(wisps);

  // Subtle 3D window parallax as pointer moves across the rift
  shell.addEventListener("pointermove", (e) => {
    const r = shell.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const nx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const ny = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const dx = Math.max(-9, Math.min(9, -nx * 7.5));
    const dy = Math.max(-9, Math.min(9, -ny * 7.5));
    worldLayer.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.05)`;
  });
  shell.addEventListener("pointerleave", () => {
    worldLayer.style.transform = "";
  });

  wrap.appendChild(shell);

  // Floating base destination HUD + Step through pill
  const hud = document.createElement("div");
  hud.className = "fw-portal-hud";
  const meta = document.createElement("div");
  meta.className = "fw-portal-meta";
  meta.innerHTML = `
    <span class="fw-portal-title"><i class="fw-portal-orb" aria-hidden="true"></i>${esc(title)}</span>
    <span class="fw-portal-stats">${esc(stats)}</span>
  `;
  const enterBtn = document.createElement("button");
  enterBtn.type = "button";
  enterBtn.className = "fw-portal-enter";
  enterBtn.dataset.portalEnter = targetField;
  enterBtn.textContent = "Step through →";
  enterBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  enterBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onEnterField(targetField);
  });
  hud.append(meta, enterBtn);
  wrap.appendChild(hud);

  return wrap;
}
