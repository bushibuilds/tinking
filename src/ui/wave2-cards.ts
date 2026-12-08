import type { Card, CardMeta, GitHubMeta, UnfurledLink } from "../types.js";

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
// 2. Freehand Sketch Whiteboard Tink
// ============================================================================

const SKETCH_COLORS = ["#1d1d1b", "#2563eb", "#dc2626", "#16a34a", "#d97706", "#9333ea"];
const SKETCH_WIDTHS: Array<{ w: number; label: string }> = [
  { w: 2.2, label: "S" },
  { w: 4.5, label: "M" },
  { w: 8.5, label: "L" },
];

export function renderSketchSegment(
  card: Card,
  onSaveSketch: (card: Card, sketch: NonNullable<CardMeta["sketch"]>) => void,
  onAttachSketchPng?: (card: Card, pngDataUrl: string) => void,
): HTMLElement {
  const sketchData = card.meta?.sketch ?? { w: 320, h: 220, strokes: [] };
  const logicalW = sketchData.w || 320;
  const logicalH = sketchData.h || 220;
  let strokes = sketchData.strokes.map((s) => ({ c: s.c, w: s.w, pts: [...s.pts] }));

  let activeColor = SKETCH_COLORS[0]!;
  let activeWidth = SKETCH_WIDTHS[1]!.w;
  let eraser = false;

  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-sketch-card";
  wrap.addEventListener("pointerdown", (e) => e.stopPropagation());

  const toolbar = document.createElement("div");
  toolbar.className = "fw-sketch-bar";

  const colorGroup = document.createElement("div");
  colorGroup.className = "fw-sketch-colors";
  const colorBtns: HTMLButtonElement[] = [];

  const syncToolButtons = () => {
    colorBtns.forEach((b) => {
      b.classList.toggle("active", !eraser && b.dataset.ink === activeColor);
    });
    eraserBtn.classList.toggle("active", eraser);
    widthBtns.forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.w) === activeWidth);
    });
  };

  for (const hex of SKETCH_COLORS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fw-sketch-swatch";
    b.dataset.ink = hex;
    b.style.background = hex;
    b.setAttribute("aria-label", `Ink ${hex}`);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      eraser = false;
      activeColor = hex;
      syncToolButtons();
    });
    colorBtns.push(b);
    colorGroup.appendChild(b);
  }

  const widthGroup = document.createElement("div");
  widthGroup.className = "fw-sketch-tools";
  const widthBtns: HTMLButtonElement[] = [];
  for (const sw of SKETCH_WIDTHS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fw-sketch-btn";
    b.dataset.w = String(sw.w);
    b.textContent = sw.label;
    b.title = `Pen size ${sw.label}`;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      activeWidth = sw.w;
      syncToolButtons();
    });
    widthBtns.push(b);
    widthGroup.appendChild(b);
  }

  const eraserBtn = document.createElement("button");
  eraserBtn.type = "button";
  eraserBtn.className = "fw-sketch-btn";
  eraserBtn.textContent = "Erase";
  eraserBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    eraser = !eraser;
    syncToolButtons();
  });

  const undoBtn = document.createElement("button");
  undoBtn.type = "button";
  undoBtn.className = "fw-sketch-btn";
  undoBtn.textContent = "↶";
  undoBtn.title = "Undo last stroke";
  undoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (strokes.length === 0) return;
    strokes = strokes.slice(0, -1);
    redraw();
    onSaveSketch(card, { w: logicalW, h: logicalH, strokes });
  });

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "fw-sketch-btn";
  clearBtn.textContent = "Clear";
  clearBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (strokes.length === 0) return;
    strokes = [];
    redraw();
    onSaveSketch(card, { w: logicalW, h: logicalH, strokes });
  });

  widthGroup.append(eraserBtn, undoBtn, clearBtn);
  if (onAttachSketchPng) {
    const snapBtn = document.createElement("button");
    snapBtn.type = "button";
    snapBtn.className = "fw-sketch-btn";
    snapBtn.textContent = "AI PNG";
    snapBtn.title = "Attach PNG snapshot so wired AI Tinks can view this drawing";
    snapBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      onAttachSketchPng(card, canvas.toDataURL("image/png"));
    });
    widthGroup.appendChild(snapBtn);
  }

  toolbar.append(colorGroup, widthGroup);
  wrap.appendChild(toolbar);

  const canvas = document.createElement("canvas");
  canvas.className = "fw-sketch-canvas";
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(logicalW * dpr);
  canvas.height = Math.round(logicalH * dpr);
  canvas.style.aspectRatio = `${logicalW} / ${logicalH}`;
  wrap.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  const redraw = () => {
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#faf9f5";
    ctx.fillRect(0, 0, logicalW, logicalH);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of strokes) {
      if (s.pts.length < 2) continue;
      ctx.strokeStyle = s.c === "erase" ? "#faf9f5" : s.c;
      ctx.lineWidth = s.c === "erase" ? s.w * 2.6 : s.w;
      ctx.beginPath();
      ctx.moveTo(s.pts[0]!, s.pts[1]!);
      if (s.pts.length === 2) {
        ctx.lineTo(s.pts[0]! + 0.1, s.pts[1]! + 0.1);
      } else {
        for (let i = 2; i < s.pts.length; i += 2) {
          const prevX = s.pts[i - 2]!, prevY = s.pts[i - 1]!;
          const curX = s.pts[i]!, curY = s.pts[i + 1]!;
          ctx.quadraticCurveTo(prevX, prevY, (prevX + curX) / 2, (prevY + curY) / 2);
        }
        ctx.lineTo(s.pts[s.pts.length - 2]!, s.pts[s.pts.length - 1]!);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  let activeStroke: { c: string; w: number; pts: number[] } | null = null;
  const toLocal = (clientX: number, clientY: number): [number, number] => {
    const r = canvas.getBoundingClientRect();
    const x = Math.round(((clientX - r.left) / Math.max(1, r.width)) * logicalW * 2) / 2;
    const y = Math.round(((clientY - r.top) / Math.max(1, r.height)) * logicalH * 2) / 2;
    return [Math.max(0, Math.min(logicalW, x)), Math.max(0, Math.min(logicalH, y))];
  };

  canvas.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    const [x, y] = toLocal(e.clientX, e.clientY);
    activeStroke = { c: eraser ? "erase" : activeColor, w: activeWidth, pts: [x, y] };
    strokes.push(activeStroke);
    canvas.setPointerCapture(e.pointerId);
    redraw();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!activeStroke) return;
    const [x, y] = toLocal(e.clientX, e.clientY);
    const pts = activeStroke.pts;
    const lx = pts[pts.length - 2]!, ly = pts[pts.length - 1]!;
    if (Math.hypot(x - lx, y - ly) >= 1.5) {
      pts.push(x, y);
      redraw();
    }
  });
  const finishStroke = () => {
    if (!activeStroke) return;
    activeStroke = null;
    onSaveSketch(card, { w: logicalW, h: logicalH, strokes });
  };
  canvas.addEventListener("pointerup", finishStroke);
  canvas.addEventListener("pointercancel", finishStroke);

  syncToolButtons();
  redraw();
  return wrap;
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

export function extractFieldPortalTargets(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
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

export function renderFieldPortalSegment(
  targetField: string,
  preview: FieldPortalPreview | null,
  onEnterField: (fieldName: string) => void,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-portal-card";
  wrap.addEventListener("pointerdown", (e) => e.stopPropagation());

  const title = preview?.title || targetField;
  const stats = preview
    ? preview.exists
      ? `${preview.cardCount} Tink${preview.cardCount === 1 ? "" : "s"} · ${preview.boxCount} box${preview.boxCount === 1 ? "" : "es"} · ${preview.wireCount} wire${preview.wireCount === 1 ? "" : "s"}`
      : "New Field (created when entered)"
    : "Loading Field preview…";

  const mapBox = document.createElement("div");
  mapBox.className = "fw-portal-map";
  if (preview && preview.miniNodes.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of preview.miniNodes) {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.w > maxX) maxX = n.x + n.w;
      if (n.y + n.h > maxY) maxY = n.y + n.h;
    }
    const pad = 60;
    const vx = Math.round(minX - pad);
    const vy = Math.round(minY - pad);
    const vw = Math.max(200, Math.round(maxX - minX + pad * 2));
    const vh = Math.max(120, Math.round(maxY - minY + pad * 2));
    const rectsSvg = preview.miniNodes
      .map((n) => {
        const fill = MINI_WASH[n.color] || "#ffffff";
        return n.isBox
          ? `<rect x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" rx="14" fill="${fill}" fill-opacity="0.38" stroke="#94a3b8" stroke-width="4" stroke-dasharray="10 8"/>`
          : `<rect x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" rx="10" fill="${fill}" stroke="#334155" stroke-width="3.5"/>`;
      })
      .join("");
    const wiresSvg = preview.miniWires
      .map(
        (w) =>
          `<line x1="${Math.round(w.x1)}" y1="${Math.round(w.y1)}" x2="${Math.round(w.x2)}" y2="${Math.round(w.y2)}" stroke="#2563eb" stroke-width="4" stroke-opacity="0.65"/>`,
      )
      .join("");
    mapBox.innerHTML = `<svg viewBox="${vx} ${vy} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${wiresSvg}${rectsSvg}</svg>`;
  } else {
    mapBox.innerHTML = `<div class="fw-portal-empty">✦ ${esc(title)}</div>`;
  }
  mapBox.addEventListener("click", (e) => {
    e.stopPropagation();
    onEnterField(targetField);
  });
  wrap.appendChild(mapBox);

  const foot = document.createElement("div");
  foot.className = "fw-portal-foot";
  foot.innerHTML = `
    <div class="fw-portal-meta">
      <span class="fw-portal-badge">FIELD PORTAL</span>
      <span class="fw-portal-title">${esc(title)}</span>
      <span class="fw-portal-stats">${esc(stats)}</span>
    </div>
  `;
  const enterBtn = document.createElement("button");
  enterBtn.type = "button";
  enterBtn.className = "btn primary fw-portal-btn";
  enterBtn.textContent = "Enter →";
  enterBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onEnterField(targetField);
  });
  foot.appendChild(enterBtn);
  wrap.appendChild(foot);

  return wrap;
}
