import type {
  AgentPresence,
  AskOption,
  AttachmentItem,
  Card,
  CardKind,
  CardReceipt,
  CardStatus,
  EnrichedFieldSnapshot,
  HarnessCatalogEntry,
  ParsedCard,
  TrustState,
  UnfurledLink,
  WireKind,
} from "../types.js";

export const WIRE_BADGE_MAP: Record<WireKind, { symbol: string; colorVar: string; dashed?: boolean }> = {
  flow: { symbol: "flow →", colorVar: "var(--wire-flow)" },
  context: { symbol: "context ⋯", colorVar: "var(--wire-context)", dashed: true },
  dep: { symbol: "dep ☐", colorVar: "var(--wire-dep)", dashed: true },
  yes: { symbol: "yes ✓", colorVar: "var(--wire-yes)" },
  no: { symbol: "no ✕", colorVar: "var(--wire-no)" },
  loop: { symbol: "loop ↻", colorVar: "var(--wire-loop)" },
  watch: { symbol: "watch ⟳", colorVar: "var(--wire-watch)", dashed: true },
};

const STATUS_LABELS: Partial<Record<CardStatus, string>> = {
  ready: "READY",
  queued: "QUEUED",
  running: "RUNNING",
  ran: "RAN",
  stale: "STALE",
  canceled: "CANCELED",
  skipped: "SKIPPED",
  waiting_dep: "WAIT ☐",
  waiting_ask: "ASK ?",
  blocked_trust: "PROPOSAL",
  error: "ERROR",
};

const HARNESS_DISPLAY: Record<string, string> = {
  claude: "Claude Code",
  "claude-code": "Claude Code",
  agy: "Antigravity",
  antigravity: "Antigravity",
  cursor: "Cursor",
  codex: "Codex",
  "gemini-cli": "Gemini CLI",
  "human-web": "Web",
};

const RESERVED_SLASH_KINDS = new Set([
  "data",
  "records",
  "types",
  "compute",
  "if",
  "sh",
  "term",
  "ask",
]);

export interface ParsedAgentHeader {
  isAgent: boolean;
  role: string;
  harness: string;
  model: string;
  effort: string;
  rawAttrs: Record<string, string>;
}

export function findHarnessEntry(
  harnesses: HarnessCatalogEntry[] | undefined,
  name?: string | null,
): HarnessCatalogEntry | undefined {
  if (!harnesses || harnesses.length === 0) return undefined;
  const q = (name || "").toLowerCase().trim();
  if (q) {
    const match = harnesses.find(
      (h) => h.id.toLowerCase() === q || h.aliases.some((a) => a.toLowerCase() === q),
    );
    if (match) return match;
  }
  return harnesses.find((h) => h.available) || harnesses[0];
}

export function parseAgentHeaderLine(
  text: string,
  harnesses?: HarnessCatalogEntry[],
): ParsedAgentHeader {
  const firstLine = (text || "").trimStart().split("\n")[0] || "";
  const m = firstLine.match(/^\/([a-zA-Z][a-zA-Z0-9_-]*)(?:\s+\[([^\]]*)\])?/);
  if (!m) {
    return { isAgent: false, role: "", harness: "", model: "", effort: "", rawAttrs: {} };
  }
  const role = m[1].toLowerCase();
  if (RESERVED_SLASH_KINDS.has(role)) {
    return { isAgent: false, role, harness: "", model: "", effort: "", rawAttrs: {} };
  }
  const rawAttrs: Record<string, string> = {};
  if (m[2]) {
    const tokens = m[2].split(/[\s,]+/).filter(Boolean);
    for (const tok of tokens) {
      const sep = tok.indexOf("=") >= 0 ? "=" : tok.indexOf(":") >= 0 ? ":" : "";
      if (!sep) continue;
      const idx = tok.indexOf(sep);
      const k = tok.slice(0, idx).trim().toLowerCase();
      const v = tok.slice(idx + 1).trim();
      if (k && v) rawAttrs[k] = v;
    }
  }

  const explicitHarness = rawAttrs.harness;
  const roleHarness = findHarnessEntry(harnesses, explicitHarness || role);
  const resolvedHarness =
    explicitHarness && roleHarness
      ? roleHarness.id
      : harnesses?.some(
            (h) => h.id === role || h.aliases.some((a) => a.toLowerCase() === role),
          ) && roleHarness
        ? roleHarness.id
        : findHarnessEntry(harnesses)?.id || "claude";

  return {
    isAgent: true,
    role,
    harness: resolvedHarness,
    model: rawAttrs.model || "",
    effort: rawAttrs.effort || "",
    rawAttrs,
  };
}

export function rewriteAgentHeaderLine(
  text: string,
  patch: { harness?: string; model?: string | null; effort?: string | null },
  harnesses?: HarnessCatalogEntry[],
): string {
  const lines = text.split("\n");
  const first = lines[0] || "";
  const m = first.match(/^(\s*)\/([a-zA-Z][a-zA-Z0-9_-]*)(?:\s+\[([^\]]*)\])?(.*)$/);
  if (!m) return text;

  const indent = m[1];
  const oldRole = m[2];
  const oldAttrsStr = m[3] || "";
  const rest = m[4] || "";

  const attrs = new Map<string, string>();
  if (oldAttrsStr) {
    for (const tok of oldAttrsStr.split(/[\s,]+/).filter(Boolean)) {
      const idx = tok.indexOf("=") >= 0 ? tok.indexOf("=") : tok.indexOf(":");
      if (idx > 0) {
        attrs.set(tok.slice(0, idx).trim().toLowerCase(), tok.slice(idx + 1).trim());
      }
    }
  }

  const oldRoleLower = oldRole.toLowerCase();
  const isRoleHarness = Boolean(
    harnesses?.some(
      (h) => h.id === oldRoleLower || h.aliases.some((a) => a.toLowerCase() === oldRoleLower),
    ),
  );

  let nextToken = oldRole;
  if (patch.harness) {
    if (isRoleHarness || oldRoleLower === "agent") {
      nextToken = patch.harness;
      attrs.delete("harness");
    } else {
      attrs.set("harness", patch.harness);
    }
  }

  if (patch.model !== undefined) {
    if (patch.model) attrs.set("model", patch.model);
    else attrs.delete("model");
  }
  if (patch.effort !== undefined) {
    if (patch.effort) attrs.set("effort", patch.effort);
    else attrs.delete("effort");
  }

  const attrParts: string[] = [];
  for (const [k, v] of attrs.entries()) {
    attrParts.push(`${k}=${v}`);
  }
  const bracket = attrParts.length > 0 ? ` [${attrParts.join(" ")}]` : "";
  lines[0] = `${indent}/${nextToken}${bracket}${rest}`;
  return lines.join("\n");
}

export function populateAgentSelects(
  harnessSel: HTMLSelectElement,
  modelSel: HTMLSelectElement,
  effortSel: HTMLSelectElement,
  text: string,
  harnesses: HarnessCatalogEntry[],
): ParsedAgentHeader {
  const parsed = parseAgentHeaderLine(text, harnesses);
  const entry = findHarnessEntry(harnesses, parsed.harness) || harnesses[0];

  harnessSel.innerHTML = "";
  for (const h of harnesses) {
    const opt = document.createElement("option");
    opt.value = h.id;
    opt.textContent = h.available ? h.name : `${h.name} (offline)`;
    if (h.id === entry.id) opt.selected = true;
    harnessSel.appendChild(opt);
  }

  modelSel.innerHTML = "";
  const defModelOpt = document.createElement("option");
  defModelOpt.value = "";
  defModelOpt.textContent = `model: ${entry.defaultModel} (default)`;
  if (!parsed.model) defModelOpt.selected = true;
  modelSel.appendChild(defModelOpt);

  let modelMatched = !parsed.model;
  for (const m of entry.models) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.label || m.id;
    if (parsed.model && parsed.model.toLowerCase() === m.id.toLowerCase()) {
      opt.selected = true;
      modelMatched = true;
    }
    modelSel.appendChild(opt);
  }
  if (parsed.model && !modelMatched) {
    const invalidOpt = document.createElement("option");
    invalidOpt.value = parsed.model;
    invalidOpt.textContent = `(invalid: ${parsed.model})`;
    invalidOpt.selected = true;
    modelSel.appendChild(invalidOpt);
  }

  const activeModelInfo = entry.models.find(
    (m) => m.id.toLowerCase() === (parsed.model || entry.defaultModel).toLowerCase(),
  );
  const efforts = activeModelInfo?.efforts ?? entry.efforts ?? [];

  if (efforts.length === 0) {
    effortSel.classList.add("hidden");
    effortSel.innerHTML = "";
  } else {
    effortSel.classList.remove("hidden");
    effortSel.innerHTML = "";
    const defEffOpt = document.createElement("option");
    defEffOpt.value = "";
    defEffOpt.textContent = entry.defaultEffort
      ? `effort: ${entry.defaultEffort} (default)`
      : "effort: default";
    if (!parsed.effort) defEffOpt.selected = true;
    effortSel.appendChild(defEffOpt);

    let effortMatched = !parsed.effort;
    for (const eff of efforts) {
      const opt = document.createElement("option");
      opt.value = eff;
      opt.textContent = `effort: ${eff}`;
      if (parsed.effort && parsed.effort.toLowerCase() === eff.toLowerCase()) {
        opt.selected = true;
        effortMatched = true;
      }
      effortSel.appendChild(opt);
    }
    if (parsed.effort && !effortMatched) {
      const invalidOpt = document.createElement("option");
      invalidOpt.value = parsed.effort;
      invalidOpt.textContent = `(invalid: ${parsed.effort})`;
      invalidOpt.selected = true;
      effortSel.appendChild(invalidOpt);
    }
  }

  return parsed;
}

export interface RenderState {
  snapshot: EnrichedFieldSnapshot;
  zoom: number;
  selectedCardIds: Set<string>;
  selectedBoxId: string | null;
  selectedWireId: string | null;
  focusedCardId: string | null;
  dropTargetBoxId: string | null;
  wireTargetCardId: string | null;
  fileDropCardId: string | null;
  expandedResultIds: Set<string>;
  canMessage: boolean;
  draftWire: { x1: number; y1: number; x2: number; y2: number } | null;
  measuredCardHeights: Map<string, number>;
}

export interface RenderHandlers {
  resolveAssetUrl: (assetId: string) => string | null;
  onToggleTodo: (cardId: string, lineIndex: number) => void;
  onAdoptCard: (card: Card) => void;
  onAnswerAsk: (cardId: string, answer: string) => void;
  onSendAgentCard: (card: Card) => void;
  onToggleResultExpand: (cardId: string) => void;
  onFocusTermSubmit: (card: Card, command: string) => void;
  onDeleteBox: (boxId: string) => void;
  onSelectWire: (wireId: string, clientX: number, clientY: number) => void;
  onOpenLink: (url: string) => void;
  onOpenLightbox: (src: string, caption: string) => void;
  onOpenDocPreview: (att: AttachmentItem, downloadUrl: string | null) => void;
  onMediaLayoutChange?: (cardId: string) => void;
  onCancelCard: (cardId: string) => void;
  onRunCard: (cardId: string) => void;
  onResetSession: (cardId: string) => void;
  onFollowUp: (cardId: string, followUp: string) => void;
  onAgentSpecChange: (
    card: Card,
    patch: { harness?: string; model?: string | null; effort?: string | null },
  ) => void;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatHarnessName(raw: string): string {
  const clean = raw.replace(/^agent:/, "").toLowerCase();
  return HARNESS_DISPLAY[clean] || raw.replace(/^agent:/, "");
}

function extractAskOptions(card: Card): AskOption[] {
  if (card.meta?.askOptions && card.meta.askOptions.length > 0) {
    return card.meta.askOptions;
  }
  const opts: AskOption[] = [];
  const lines = card.text.split("\n");
  for (const line of lines) {
    const m = line.trim().match(/^(\d+)[.)]\s+(.+)$/);
    if (m) {
      opts.push({ index: Number(m[1]), label: m[2].trim() });
    }
  }
  return opts;
}

function kindLabel(parsed?: ParsedCard): string {
  if (!parsed) return "idea";
  switch (parsed.kind) {
    case "data":
      return parsed.dataDepth === "shallow" ? "/data (shallow)" : "/data";
    case "compute":
      return "/compute";
    case "condition":
      return "? if";
    case "shell":
      return "/sh";
    case "agent":
      return `/${parsed.role || "agent"}`;
    case "ask":
      return "/ask";
    case "result":
      return "∴ result";
    default:
      return "idea";
  }
}

function formatInlineMarkdown(line: string): string {
  const urlTokens: string[] = [];
  const tokenized = line.replace(/https?:\/\/[^\s<>"')\]]+/g, (match) => {
    const idx = urlTokens.push(match) - 1;
    return `\u0000URL${idx}\u0000`;
  });
  let out = escapeHtml(tokenized);
  // **bold**
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // `code`
  out = out.replace(
    /`([^`]+)`/g,
    `<code style="font-family:var(--font-mono);font-size:11.5px;padding:0 4px;border-radius:4px;background:var(--bg-subtle)">$1</code>`,
  );
  // [[tag]]
  out = out.replace(/\[\[([^\]]+)\]\]/g, `<span class="fw-tag">[[$1]]</span>`);
  // @mention
  out = out.replace(/(^|\s)@([a-zA-Z][a-zA-Z0-9_-]*)/g, `$1<span class="card-mention">@$2</span>`);
  // Restore URLs without splitting mid-domain on HTML entities
  out = out.replace(/\u0000URL(\d+)\u0000/g, (_, idxStr) => {
    const safeUrl = escapeHtml(urlTokens[Number(idxStr)] || "");
    return `<a class="card-inline-link" href="${safeUrl}" data-open-url="${safeUrl}">${safeUrl}</a>`;
  });
  return out;
}

export function getRectForNode(
  doc: EnrichedFieldSnapshot["doc"],
  id: string,
  measuredHeights?: Map<string, number>,
): { x: number; y: number; w: number; h: number } | null {
  const card = doc.cards.find((c) => c.id === id);
  if (card) {
    const h = measuredHeights?.get(card.id) || card.h || 98;
    return { x: card.x, y: card.y, w: card.w, h };
  }
  const box = doc.boxes.find((b) => b.id === id);
  if (box) return { x: box.x, y: box.y, w: box.w, h: box.h };
  return null;
}

interface Point2D {
  x: number;
  y: number;
}

interface Rect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface WireCurveResult {
  d: string;
  p0: Point2D;
  p1: Point2D;
  p2: Point2D;
  p3: Point2D;
}

function evalCubicBezier(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const mt3 = mt2 * mt;
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t3 * p3.x,
    y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t3 * p3.y,
  };
}

function evalCubicTangent(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const mt = 1 - t;
  const dx =
    3 * mt * mt * (p1.x - p0.x) +
    6 * mt * t * (p2.x - p1.x) +
    3 * t * t * (p3.x - p2.x);
  const dy =
    3 * mt * mt * (p1.y - p0.y) +
    6 * mt * t * (p2.y - p1.y) +
    3 * t * t * (p3.y - p2.y);
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function rectOverlapArea(a: Rect2D, b: Rect2D): number {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  if (ox <= 0) return 0;
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (oy <= 0) return 0;
  return ox * oy;
}

function computeWireCurve(
  from: Rect2D,
  to: Rect2D,
  kind: WireKind,
): WireCurveResult {
  const fromRight = from.x + from.w;
  const fromCx = from.x + from.w / 2;
  const fromCy = from.y + from.h / 2;
  const toLeft = to.x;
  const toCx = to.x + to.w / 2;
  const toCy = to.y + to.h / 2;

  const isBackwardHorizontal =
    to.x + to.w <= from.x + 20 && Math.abs(from.y - to.y) < 220;

  // Case A — Overhead feedback arc for `loop` wires or backward horizontal edges
  if (kind === "loop" || isBackwardHorizontal) {
    const p0: Point2D = { x: fromCx, y: from.y };
    const p3: Point2D = { x: toCx, y: to.y };
    const topY = Math.min(from.y, to.y);
    const p1: Point2D = { x: fromCx, y: topY - 72 };
    const p2: Point2D = { x: toCx, y: topY - 72 };
    return {
      d: `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`,
      p0,
      p1,
      p2,
      p3,
    };
  }

  // Case B — Same-Column Vertical Wire (Bottom-Center -> Top-Center, or Top-Center -> Bottom-Center)
  const horizontalOverlap = Math.min(fromRight, to.x + to.w) - Math.max(from.x, toLeft);
  if (horizontalOverlap > 40) {
    if (to.y >= from.y + from.h - 12) {
      const p0: Point2D = { x: fromCx, y: from.y + from.h };
      const p3: Point2D = { x: toCx, y: to.y };
      const dy = Math.max(24, (p3.y - p0.y) * 0.45);
      const p1: Point2D = { x: p0.x, y: p0.y + dy };
      const p2: Point2D = { x: p3.x, y: p3.y - dy };
      return {
        d: `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`,
        p0,
        p1,
        p2,
        p3,
      };
    }
    if (from.y >= to.y + to.h - 12) {
      const p0: Point2D = { x: fromCx, y: from.y };
      const p3: Point2D = { x: toCx, y: to.y + to.h };
      const dy = Math.max(24, (p0.y - p3.y) * 0.45);
      const p1: Point2D = { x: p0.x, y: p0.y - dy };
      const p2: Point2D = { x: p3.x, y: p3.y + dy };
      return {
        d: `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`,
        p0,
        p1,
        p2,
        p3,
      };
    }
  }

  // Case C — Standard Left -> Right Forward Wire
  if (toLeft >= fromRight - 24) {
    const p0: Point2D = { x: fromRight, y: fromCy };
    const p3: Point2D = { x: toLeft, y: toCy };
    const dx = Math.max(48, Math.abs(p3.x - p0.x) * 0.45);
    const p1: Point2D = { x: p0.x + dx, y: p0.y };
    const p2: Point2D = { x: p3.x - dx, y: p3.y };
    return {
      d: `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`,
      p0,
      p1,
      p2,
      p3,
    };
  }

  // Fallback — diagonal/wrap-around curve
  const p0: Point2D = { x: fromRight, y: fromCy };
  const p3: Point2D = { x: toLeft, y: toCy };
  const archOffset = Math.max(80, Math.min(180, Math.abs(p0.x - p3.x) * 0.35));
  const dir = p0.y <= p3.y ? -1 : 1;
  const p1: Point2D = { x: p0.x + 70, y: p0.y + dir * archOffset };
  const p2: Point2D = { x: p3.x - 70, y: p3.y + dir * archOffset };
  return {
    d: `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`,
    p0,
    p1,
    p2,
    p3,
  };
}

function findNonOverlappingBadgePos(
  curve: WireCurveResult,
  badgeW: number,
  badgeH: number,
  occupiedRects: Rect2D[],
): Point2D {
  const tCandidates = [0.5, 0.38, 0.62, 0.28, 0.72, 0.22, 0.78];
  const nudgeCandidates = [0, -18, 18, -32, 32];

  let bestPos = evalCubicBezier(curve.p0, curve.p1, curve.p2, curve.p3, 0.5);
  let bestOverlap = Infinity;

  for (const nudge of nudgeCandidates) {
    for (const t of tCandidates) {
      const pt = evalCubicBezier(curve.p0, curve.p1, curve.p2, curve.p3, t);
      const tan = evalCubicTangent(curve.p0, curve.p1, curve.p2, curve.p3, t);
      // Perpendicular normal (pointing roughly upward when wire goes left->right)
      const nx = -tan.y;
      const ny = tan.x;
      const bx = pt.x + nx * nudge;
      const by = pt.y + ny * nudge;
      const candRect: Rect2D = {
        x: bx - badgeW / 2,
        y: by - badgeH / 2,
        w: badgeW,
        h: badgeH,
      };

      let totalOverlap = 0;
      for (const occ of occupiedRects) {
        totalOverlap += rectOverlapArea(candRect, occ);
        if (totalOverlap >= bestOverlap) break;
      }

      if (totalOverlap === 0) {
        return { x: bx, y: by };
      }
      if (totalOverlap < bestOverlap) {
        bestOverlap = totalOverlap;
        bestPos = { x: bx, y: by };
      }
    }
  }

  return bestPos;
}

export function renderPresence(container: HTMLElement, presence: AgentPresence[]): void {
  container.innerHTML = "";
  if (!presence || presence.length === 0) return;

  for (const p of presence.slice(0, 5)) {
    const chip = document.createElement("span");
    chip.className = "presence-chip";
    chip.title = p.currentCardId
      ? `${p.name} (${p.status} on ${p.currentCardId})`
      : `${p.name} (${p.status})`;
    chip.innerHTML = `<span class="presence-dot" data-color="${escapeHtml(p.color || "sky")}" aria-hidden="true"></span><span>${escapeHtml(p.name || formatHarnessName(p.harness))}${p.status === "working" ? " ⚡" : ""}</span>`;
    container.appendChild(chip);
  }
}

export function renderWires(
  svg: SVGSVGElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc, wireTrust } = state.snapshot;
  const ns = "http://www.w3.org/2000/svg";
  svg.innerHTML = "";

  const defs = document.createElementNS(ns, "defs");
  (Object.keys(WIRE_BADGE_MAP) as WireKind[]).forEach((kind) => {
    const marker = document.createElementNS(ns, "marker");
    marker.setAttribute("id", `arrow-${kind}`);
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "8.5");
    marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "6.5");
    marker.setAttribute("markerHeight", "6.5");
    marker.setAttribute("orient", "auto-start-reverse");

    const poly = document.createElementNS(ns, "path");
    poly.setAttribute("d", "M 0 1.2 L 9 5 L 0 8.8 z");
    poly.setAttribute("fill", WIRE_BADGE_MAP[kind].colorVar);
    marker.appendChild(poly);
    defs.appendChild(marker);
  });
  svg.appendChild(defs);

  // Seed occupiedRects with all rendered card bounds (inflated by 4px) + Box header title bars
  const occupiedRects: Rect2D[] = [
    ...doc.cards.map((c) => {
      const ch = state.measuredCardHeights.get(c.id) || c.h || 98;
      return { x: c.x - 4, y: c.y - 4, w: c.w + 8, h: ch + 8 };
    }),
    ...doc.boxes.map((b) => ({ x: b.x, y: b.y - 4, w: b.w, h: 42 })),
  ];

  for (const wire of doc.wires) {
    const fromRect = getRectForNode(doc, wire.fromId, state.measuredCardHeights);
    const toRect = getRectForNode(doc, wire.toId, state.measuredCardHeights);
    if (!fromRect || !toRect) continue;

    const meta = WIRE_BADGE_MAP[wire.kind] || WIRE_BADGE_MAP.flow;
    const trust = wireTrust[wire.id];
    const isUnarmed = trust === "unarmed" || trust === "disarmed_by_change";
    const curve = computeWireCurve(fromRect, toRect, wire.kind);

    const g = document.createElementNS(ns, "g");
    g.setAttribute("class", `wire-group${state.selectedWireId === wire.id ? " selected" : ""}`);
    g.dataset.wireId = wire.id;

    const hit = document.createElementNS(ns, "path");
    hit.setAttribute("class", "wire-hit");
    hit.setAttribute("d", curve.d);

    const path = document.createElementNS(ns, "path");
    path.setAttribute("class", "wire-path");
    path.setAttribute("d", curve.d);
    path.setAttribute("stroke", isUnarmed ? "var(--warning)" : meta.colorVar);
    if (meta.dashed || isUnarmed) {
      path.setAttribute("stroke-dasharray", isUnarmed ? "5 4" : "6 4");
    }
    path.setAttribute("marker-end", `url(#arrow-${wire.kind})`);

    g.appendChild(hit);
    g.appendChild(path);

    const isCompactResultBadge = wire.label === "∴";
    const badgeTextStr = isCompactResultBadge
      ? "∴"
      : wire.label
        ? `${meta.symbol} ${wire.label.slice(0, 26)}${wire.label.length > 26 ? "…" : ""}`
        : meta.symbol;
    const badgeW = isCompactResultBadge
      ? 30
      : Math.max(58, badgeTextStr.length * 6.5 + (isUnarmed ? 20 : 14));
    const badgeH = 21;

    const badgePos = findNonOverlappingBadgePos(curve, badgeW, badgeH, occupiedRects);
    occupiedRects.push({
      x: badgePos.x - badgeW / 2 - 3,
      y: badgePos.y - badgeH / 2 - 3,
      w: badgeW + 6,
      h: badgeH + 6,
    });

    const badgeG = document.createElementNS(ns, "g");
    badgeG.setAttribute("class", "wire-badge-group");
    badgeG.setAttribute("transform", `translate(${badgePos.x}, ${badgePos.y})`);

    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("class", "wire-badge-bg");
    rect.setAttribute("x", String(-badgeW / 2));
    rect.setAttribute("y", String(-badgeH / 2));
    rect.setAttribute("width", String(badgeW));
    rect.setAttribute("height", String(badgeH));
    rect.setAttribute("rx", "10.5");

    const text = document.createElementNS(ns, "text");
    text.setAttribute("class", "wire-badge-text");
    text.setAttribute("x", isUnarmed ? "4" : "0");
    text.setAttribute("y", "0.5");
    text.textContent = badgeTextStr;

    badgeG.appendChild(rect);
    if (isUnarmed) {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("class", "wire-unarmed-dot");
      dot.setAttribute("cx", String(-badgeW / 2 + 8));
      dot.setAttribute("cy", "0");
      dot.setAttribute("r", "3.2");
      badgeG.appendChild(dot);
    }
    badgeG.appendChild(text);
    g.appendChild(badgeG);

    const onClick = (e: MouseEvent) => {
      e.stopPropagation();
      handlers.onSelectWire(wire.id, e.clientX, e.clientY);
    };
    hit.addEventListener("click", onClick);
    badgeG.addEventListener("click", onClick);

    svg.appendChild(g);
  }

  if (state.draftWire) {
    const { x1, y1, x2, y2 } = state.draftWire;
    const dx = Math.max(40, Math.abs(x2 - x1) * 0.4);
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "var(--accent)");
    p.setAttribute("stroke-width", "2.4");
    p.setAttribute("stroke-dasharray", "6 4");
    svg.appendChild(p);
  }
}

export function renderBoxes(
  container: HTMLElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc } = state.snapshot;
  container.innerHTML = "";

  for (const box of doc.boxes) {
    const memberCount = doc.cards.filter((c) => c.boxId === box.id).length;
    const el = document.createElement("div");
    el.className = "field-box";
    if (state.selectedBoxId === box.id) el.classList.add("selected");
    if (state.dropTargetBoxId === box.id) el.classList.add("drop-target");
    el.dataset.boxId = box.id;
    el.dataset.color = box.color || "paper";
    el.style.left = `${box.x}px`;
    el.style.top = `${box.y}px`;
    el.style.width = `${box.w}px`;
    el.style.height = `${box.h}px`;

    el.innerHTML = `
      <div class="box-header" data-box-drag="${escapeHtml(box.id)}">
        <span class="box-title">${escapeHtml(box.title || "Box")}</span>
        <span class="box-meta">
          <span>${memberCount} card${memberCount === 1 ? "" : "s"}</span>
          <button class="box-delete-btn" type="button" aria-label="Delete box ${escapeHtml(box.title || "Box")}" title="Delete Box" data-box-delete="${escapeHtml(box.id)}">×</button>
        </span>
      </div>
      <div class="fw-port port-out" data-port-out="${escapeHtml(box.id)}" title="Drag to wire Box context"></div>
      <div class="resize-handle" data-resize-box="${escapeHtml(box.id)}"></div>
    `;

    const delBtn = el.querySelector<HTMLButtonElement>("[data-box-delete]");
    if (delBtn) {
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onDeleteBox(box.id);
      });
    }

    container.appendChild(el);
  }
}

function renderStructuredOutputPreview(
  card: Card,
  isExpanded: boolean,
  handlers: RenderHandlers,
): HTMLElement | null {
  const val = card.lastOutput;
  if (val === null || val === undefined) return null;

  const box = document.createElement("div");
  box.className = "fw-data-preview";

  // Array of plain objects -> sleek compact mini-table!
  if (
    Array.isArray(val) &&
    val.length > 0 &&
    typeof val[0] === "object" &&
    val[0] !== null &&
    !Array.isArray(val[0])
  ) {
    const rows = val as Array<Record<string, unknown>>;
    const allCols = Object.keys(rows[0]);
    const showCols = isExpanded ? allCols.slice(0, 6) : allCols.slice(0, 3);
    const showRows = isExpanded ? rows.slice(0, 12) : rows.slice(0, 3);

    const bar = document.createElement("button");
    bar.type = "button";
    bar.className = "fw-data-bar";
    bar.setAttribute("aria-label", isExpanded ? "Collapse data table" : "Expand data table");
    bar.innerHTML = `<span>${rows.length} row${rows.length === 1 ? "" : "s"} · ${allCols.length} col${allCols.length === 1 ? "" : "s"}</span><span>${isExpanded ? "▴" : "▾"}</span>`;
    bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    bar.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onToggleResultExpand(card.id);
    });
    box.appendChild(bar);

    const table = document.createElement("table");
    table.className = "fw-mini-table";
    const thead = document.createElement("thead");
    thead.innerHTML = `<tr>${showCols.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr>`;
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const r of showRows) {
      const tr = document.createElement("tr");
      tr.innerHTML = showCols
        .map((c) => {
          const cell = r[c];
          const text =
            cell === null || cell === undefined
              ? "—"
              : typeof cell === "object"
                ? JSON.stringify(cell)
                : String(cell);
          return `<td title="${escapeHtml(text)}">${escapeHtml(text)}</td>`;
        })
        .join("");
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    box.appendChild(table);
    return box;
  }

  // Scalar or plain object or string -> clean compact preview
  let summaryLabel = "output";
  let bodyText = "";
  if (typeof val === "string") {
    summaryLabel = `${val.length} chars`;
    bodyText = val;
  } else if (typeof val === "number" || typeof val === "boolean") {
    summaryLabel = typeof val;
    bodyText = String(val);
  } else if (Array.isArray(val)) {
    summaryLabel = `${val.length} item${val.length === 1 ? "" : "s"}`;
    bodyText = val.slice(0, isExpanded ? 20 : 5).map((v) => String(v)).join("\n");
  } else if (typeof val === "object") {
    const entries = Object.entries(val as Record<string, unknown>);
    summaryLabel = `${entries.length} field${entries.length === 1 ? "" : "s"}`;
    bodyText = entries
      .slice(0, isExpanded ? 16 : 4)
      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
      .join("\n");
  }

  if (!bodyText) return null;

  const bar = document.createElement("button");
  bar.type = "button";
  bar.className = "fw-data-bar";
  bar.setAttribute("aria-label", isExpanded ? "Collapse output" : "Expand output");
  bar.innerHTML = `<span>${escapeHtml(summaryLabel)}</span><span>${isExpanded ? "▴" : "▾"}</span>`;
  bar.addEventListener("pointerdown", (e) => e.stopPropagation());
  bar.addEventListener("click", (e) => {
    e.stopPropagation();
    handlers.onToggleResultExpand(card.id);
  });
  box.appendChild(bar);

  const pre = document.createElement("div");
  pre.className = `fw-text-preview${isExpanded ? " expanded" : ""}`;
  pre.textContent = bodyText;
  box.appendChild(pre);
  return box;
}

function renderMediaSegments(card: Card, handlers: RenderHandlers): HTMLElement | null {
  const attachments = card.meta?.attachments || [];
  const unfurls = card.meta?.unfurls ? Object.values(card.meta.unfurls) : [];
  if (attachments.length === 0 && unfurls.length === 0) return null;

  const stack = document.createElement("div");
  stack.className = "fw-media-stack";

  // 1. Attached local/uploaded assets
  for (const att of attachments) {
    const url = handlers.resolveAssetUrl(att.assetId);
    const wrap = document.createElement("div");
    wrap.className = "fw-media";

    if (att.kind === "image") {
      if (url) {
        const img = document.createElement("img");
        img.className = "fw-media-img";
        img.src = url;
        img.alt = att.name;
        img.loading = "lazy";
        img.addEventListener("load", () => handlers.onMediaLayoutChange?.(card.id));
        img.addEventListener("pointerdown", (e) => e.stopPropagation());
        img.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onOpenLightbox(url, att.name);
        });
        wrap.appendChild(img);
      } else {
        wrap.innerHTML = `<div class="fw-doc-chip"><span style="font-size:11.5px;color:var(--text-muted)">Loading ${escapeHtml(att.name)}…</span></div>`;
      }
    } else if (att.kind === "video") {
      if (url) {
        const video = document.createElement("video");
        video.className = "fw-media-video";
        video.src = url;
        video.controls = true;
        video.playsInline = true;
        video.preload = "metadata";
        video.addEventListener("loadedmetadata", () => handlers.onMediaLayoutChange?.(card.id));
        video.addEventListener("pointerdown", (e) => e.stopPropagation());
        wrap.appendChild(video);
      } else {
        wrap.innerHTML = `<div class="fw-doc-chip"><span style="font-size:11.5px;color:var(--text-muted)">Loading video ${escapeHtml(att.name)}…</span></div>`;
      }
    } else {
      // Document or generic file
      const chip = document.createElement("div");
      chip.className = "fw-doc-chip";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fw-doc-btn";
      btn.setAttribute("aria-label", `Preview ${att.name}`);
      btn.innerHTML = `<span>📄 ${escapeHtml(att.name)}</span><span style="font-family:var(--font-mono);font-size:10.5px;color:var(--text-muted)">${formatBytes(att.sizeBytes)}</span>`;
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onOpenDocPreview(att, url);
      });
      chip.appendChild(btn);

      if (att.textExcerpt) {
        const ex = document.createElement("div");
        ex.className = "fw-doc-excerpt";
        ex.textContent = att.textExcerpt.slice(0, 320);
        chip.appendChild(ex);
      }
      wrap.appendChild(chip);
    }

    stack.appendChild(wrap);
  }

  // 2. Unfurled web / image / video links
  for (const link of unfurls) {
    const wrap = document.createElement("div");
    wrap.className = "fw-media";
    const assetUrl = link.previewAssetId ? handlers.resolveAssetUrl(link.previewAssetId) : null;

    if (link.kind === "image" && assetUrl) {
      const img = document.createElement("img");
      img.className = "fw-media-img";
      img.src = assetUrl;
      img.alt = link.title || link.domain;
      img.loading = "lazy";
      img.addEventListener("load", () => handlers.onMediaLayoutChange?.(card.id));
      img.addEventListener("pointerdown", (e) => e.stopPropagation());
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onOpenLightbox(assetUrl, link.title || link.domain);
      });
      wrap.appendChild(img);
    } else if (link.kind === "video" && (assetUrl || link.remoteMediaUrl)) {
      const video = document.createElement("video");
      video.className = "fw-media-video";
      video.src = assetUrl || link.remoteMediaUrl || "";
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.addEventListener("pointerdown", (e) => e.stopPropagation());
      wrap.appendChild(video);
    } else {
      const cardEl = document.createElement("div");
      cardEl.className = "fw-unfurl-card";

      if (assetUrl) {
        const thumb = document.createElement("img");
        thumb.className = "fw-unfurl-thumb";
        thumb.src = assetUrl;
        thumb.alt = link.title || link.domain;
        thumb.loading = "lazy";
        thumb.addEventListener("load", () => handlers.onMediaLayoutChange?.(card.id));
        thumb.addEventListener("pointerdown", (e) => e.stopPropagation());
        thumb.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onOpenLightbox(assetUrl, link.title || link.domain);
        });
        cardEl.appendChild(thumb);
      }

      const head = document.createElement("div");
      head.className = "fw-unfurl-head";
      head.innerHTML = `<span class="fw-unfurl-domain">${escapeHtml(link.siteName || link.domain)}</span>`;

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "fw-unfurl-open";
      openBtn.setAttribute("aria-label", `Open ${link.title || link.url}`);
      openBtn.textContent = "↗";
      openBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      openBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onOpenLink(link.url);
      });
      head.appendChild(openBtn);
      cardEl.appendChild(head);

      const title = document.createElement("div");
      title.className = "fw-unfurl-title";
      title.textContent = link.title || link.domain;
      cardEl.appendChild(title);

      if (link.description) {
        const desc = document.createElement("div");
        desc.className = "fw-unfurl-desc";
        desc.textContent = link.description;
        cardEl.appendChild(desc);
      }

      wrap.appendChild(cardEl);
    }

    stack.appendChild(wrap);
  }

  return stack;
}

function renderShellCardContent(
  card: Card,
  parsed: ParsedCard | undefined,
  zoom: number,
  isFocused: boolean,
  handlers: RenderHandlers,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.style.display = "flex";
  wrap.style.flexDirection = "column";
  wrap.style.flex = "1";
  wrap.style.minHeight = "0";

  const cmd = card.meta?.shell?.command || parsed?.body || card.text.replace(/^\/(sh|term)\s*/, "");
  const stdout = card.meta?.shell?.stdout ?? (typeof card.lastOutput === "string" ? card.lastOutput : "");
  const stderr = card.meta?.shell?.stderr ?? "";
  const exitCode = card.meta?.shell?.exitCode;

  if (zoom < 0.55 && !isFocused) {
    const tile = document.createElement("div");
    tile.className = "term-still-tile";
    const lastLines = (stdout || stderr || "(not run yet)")
      .trim()
      .split("\n")
      .slice(-3)
      .join("\n");
    tile.innerHTML = `
      <div class="term-still-title">$ ${escapeHtml(cmd.split("\n")[0] || "shell")}</div>
      <div class="term-still-lines">${escapeHtml(lastLines)}</div>
    `;
    wrap.appendChild(tile);
    return wrap;
  }

  const face = document.createElement("div");
  face.className = "term-face";

  const exitBadge =
    exitCode !== undefined && exitCode !== null
      ? `<span style="float:right;font-size:10px;padding:0 5px;border-radius:4px;background:${
          exitCode === 0 ? "rgba(74,222,128,0.2)" : "rgba(248,113,113,0.2)"
        };color:${exitCode === 0 ? "var(--term-ok)" : "var(--term-err)"}">exit ${exitCode}</span>`
      : "";

  face.innerHTML = `
    <div class="term-cmd">${exitBadge}$ ${escapeHtml(cmd || "(empty command)")}</div>
    ${stdout ? `<div class="term-stdout">${escapeHtml(stdout)}</div>` : ""}
    ${stderr ? `<div class="term-stderr">${escapeHtml(stderr)}</div>` : ""}
    ${!stdout && !stderr ? `<div style="color:var(--term-muted);font-style:italic">Double-click to focus &amp; run</div>` : ""}
  `;
  wrap.appendChild(face);

  const bar = document.createElement("div");
  bar.className = "term-focus-bar";
  bar.innerHTML = `
    <span class="term-focus-prompt" aria-hidden="true">$</span>
    <input class="term-focus-input" type="text" aria-label="Shell command" value="${escapeHtml(cmd.replace(/\n/g, " "))}" placeholder="Type shell command and press Enter…" />
    <span class="term-focus-hint">↵ run · Esc×2 exit</span>
  `;
  const input = bar.querySelector<HTMLInputElement>(".term-focus-input")!;
  input.addEventListener("pointerdown", (e) => e.stopPropagation());
  input.addEventListener("dblclick", (e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      const val = input.value.trim();
      if (val) handlers.onFocusTermSubmit(card, val);
    }
  });
  wrap.appendChild(bar);

  return wrap;
}

export function renderCards(
  container: HTMLElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc, parsed: parsedMap, cardTrust } = state.snapshot;
  container.innerHTML = "";

  for (const card of doc.cards) {
    const parsed = parsedMap[card.id];
    const kind: CardKind = parsed?.kind || "idea";
    const trust: TrustState | undefined = cardTrust[card.id];
    const isProposal = trust === "proposal" || trust === "changed_since_adopted";
    const isFocused = state.focusedCardId === card.id;

    const el = document.createElement("article");
    el.className = `field-card kind-${kind}`;
    el.setAttribute("aria-label", parsed?.title || `Card ${card.id}`);
    if (state.selectedCardIds.has(card.id)) el.classList.add("selected");
    if (isProposal) el.classList.add("is-proposal");
    if (state.wireTargetCardId === card.id) el.classList.add("wire-target");
    if (state.fileDropCardId === card.id) el.classList.add("file-drop-target");
    if (isFocused) el.classList.add("focused-card");
    if (card.status === "error") el.classList.add("has-error");

    el.dataset.cardId = card.id;
    el.dataset.color = card.color || "paper";
    el.style.left = `${card.x}px`;
    el.style.top = `${card.y}px`;
    el.style.width = `${card.w}px`;
    if (kind === "shell") {
      el.style.height = `${Math.max(card.h || 240, 140)}px`;
    } else {
      // Non-terminal cards hug their content naturally!
      el.style.height = "auto";
    }

    // Header
    const head = document.createElement("div");
    head.className = "card-head";
    head.dataset.cardDrag = card.id;

    const headLeft = document.createElement("div");
    headLeft.className = "card-head-left";

    const pill = document.createElement("span");
    pill.className = `kind-pill kind-${kind}`;
    pill.textContent = kindLabel(parsed);
    headLeft.appendChild(pill);

    if (card.author && card.author !== "user") {
      const authorChip = document.createElement("span");
      authorChip.className = "fw-author-chip";
      authorChip.textContent = formatHarnessName(card.author);
      headLeft.appendChild(authorChip);
    }

    if (card.meta?.claimedBy && card.status === "running") {
      const claimChip = document.createElement("span");
      claimChip.className = "fw-claim-chip";
      claimChip.textContent = `⚡ ${formatHarnessName(card.meta.claimedBy)} working…`;
      headLeft.appendChild(claimChip);
    }

    head.appendChild(headLeft);

    const headRight = document.createElement("div");
    headRight.className = "card-head-right";

    if (card.status === "running") {
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "card-inline-action stop";
      stopBtn.setAttribute("aria-label", `Stop running card ${card.id}`);
      stopBtn.textContent = "Stop ■";
      stopBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      stopBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onCancelCard(card.id);
      });
      headRight.appendChild(stopBtn);
    } else if (card.status === "queued") {
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "card-inline-action";
      cancelBtn.setAttribute("aria-label", `Cancel queued card ${card.id}`);
      cancelBtn.textContent = "Cancel ✕";
      cancelBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      cancelBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onCancelCard(card.id);
      });
      headRight.appendChild(cancelBtn);
    } else if (card.status === "stale" || card.status === "canceled") {
      const rerunBtn = document.createElement("button");
      rerunBtn.type = "button";
      rerunBtn.className = "card-inline-action rerun";
      rerunBtn.setAttribute("aria-label", `Re-run card ${card.id}`);
      rerunBtn.textContent = "Re-run ▸";
      rerunBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      rerunBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onRunCard(card.id);
      });
      headRight.appendChild(rerunBtn);
    }

    const statusKey: CardStatus = isProposal && card.status === "idle" ? "blocked_trust" : card.status;
    const stampLabel = STATUS_LABELS[statusKey];
    if (stampLabel) {
      const stamp = document.createElement("span");
      stamp.className = `status-stamp status-${statusKey}`;
      stamp.textContent = stampLabel;
      headRight.appendChild(stamp);
    }
    if (headRight.childElementCount > 0) head.appendChild(headRight);
    el.appendChild(head);

    // Inline Harness · Model · Effort pickers on selected agent card
    const harnesses = state.snapshot.harnesses;
    if (
      kind === "agent" &&
      state.selectedCardIds.has(card.id) &&
      harnesses &&
      harnesses.length > 0
    ) {
      const pickerBar = document.createElement("div");
      pickerBar.className = "card-agent-pickers";
      pickerBar.addEventListener("pointerdown", (e) => e.stopPropagation());
      pickerBar.addEventListener("click", (e) => e.stopPropagation());

      const hSel = document.createElement("select");
      hSel.className = "agent-picker-select";
      hSel.setAttribute("aria-label", "Card agent harness");
      const mSel = document.createElement("select");
      mSel.className = "agent-picker-select";
      mSel.setAttribute("aria-label", "Card agent model");
      const eSel = document.createElement("select");
      eSel.className = "agent-picker-select";
      eSel.setAttribute("aria-label", "Card agent effort");

      populateAgentSelects(hSel, mSel, eSel, card.text, harnesses);

      hSel.addEventListener("change", () => {
        handlers.onAgentSpecChange(card, { harness: hSel.value, model: null, effort: null });
      });
      mSel.addEventListener("change", () => {
        handlers.onAgentSpecChange(card, { model: mSel.value || null });
      });
      eSel.addEventListener("change", () => {
        handlers.onAgentSpecChange(card, { effort: eSel.value || null });
      });

      pickerBar.appendChild(hSel);
      pickerBar.appendChild(mSel);
      pickerBar.appendChild(eSel);
      el.appendChild(pickerBar);
    }

    // Body
    if (kind === "shell") {
      el.appendChild(renderShellCardContent(card, parsed, state.zoom, isFocused, handlers));
    } else {
      const body = document.createElement("div");
      body.className = "card-body";

      const lines = card.text.split("\n");
      const todoByLine = new Map<number, { checked: boolean; text: string }>();
      if (parsed?.todos) {
        for (const t of parsed.todos) {
          todoByLine.set(t.lineIndex, { checked: t.checked, text: t.text });
        }
      }

      const renderTextLines = (rawLines: string[], lineOffset: number, target: HTMLElement) => {
        rawLines.forEach((rawLine, idx) => {
          const absIdx = lineOffset + idx;
          const todo = todoByLine.get(absIdx);
          if (todo) {
            const row = document.createElement("label");
            row.className = `card-todo${todo.checked ? " checked" : ""}`;
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.checked = todo.checked;
            cb.setAttribute("aria-label", todo.text);
            cb.addEventListener("pointerdown", (e) => e.stopPropagation());
            cb.addEventListener("click", (e) => e.stopPropagation());
            cb.addEventListener("change", () => handlers.onToggleTodo(card.id, absIdx));
            const span = document.createElement("span");
            span.innerHTML = formatInlineMarkdown(todo.text);
            row.appendChild(cb);
            row.appendChild(span);
            target.appendChild(row);
          } else {
            const div = document.createElement("div");
            div.className = "card-line";
            div.innerHTML = rawLine.trim() ? formatInlineMarkdown(rawLine) : "&nbsp;";
            target.appendChild(div);
          }
        });
      };

      // Multi-turn thread display on agent cards split by `\n---\n`
      if (kind === "agent" && card.text.includes("\n---\n")) {
        const segments = card.text.split(/\n---\n/);
        let offset = 0;
        segments.forEach((seg, segIdx) => {
          const segLines = seg.split("\n");
          if (segIdx === 0) {
            renderTextLines(segLines, offset, body);
          } else {
            const turnWrap = document.createElement("div");
            turnWrap.className = "card-followup-turn";
            const lbl = document.createElement("div");
            lbl.className = "card-turn-label";
            lbl.textContent = `Turn ${segIdx + 1} · Follow-up`;
            turnWrap.appendChild(lbl);
            const cleaned = segLines.map((l) => l.replace(/^>\s?/, ""));
            renderTextLines(cleaned, offset, turnWrap);
            body.appendChild(turnWrap);
          }
          offset += segLines.length + 1;
        });
      } else {
        renderTextLines(lines, 0, body);
      }

      // Bind inline link clicks via transport.openExternalLink
      body.querySelectorAll<HTMLAnchorElement>("a[data-open-url]").forEach((a) => {
        a.addEventListener("pointerdown", (e) => e.stopPropagation());
        a.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const url = a.dataset.openUrl;
          if (url) handlers.onOpenLink(url);
        });
      });

      // Rich media & unfurled links
      const mediaEl = renderMediaSegments(card, handlers);
      if (mediaEl) body.appendChild(mediaEl);

      // Ask options
      if (kind === "ask") {
        const options = extractAskOptions(card);
        if (options.length > 0) {
          const optsWrap = document.createElement("div");
          optsWrap.className = "ask-options";
          for (const opt of options) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `ask-option-btn${card.meta?.selectedOption === opt.label ? " chosen" : ""}`;
            btn.textContent = `${opt.index}. ${opt.label}`;
            btn.addEventListener("pointerdown", (e) => e.stopPropagation());
            btn.addEventListener("click", (e) => {
              e.stopPropagation();
              handlers.onAnswerAsk(card.id, opt.label);
            });
            optsWrap.appendChild(btn);
          }
          body.appendChild(optsWrap);
        }
      }

      // Receipt bar above output on agent cards
      const receipt: CardReceipt | undefined = card.meta?.receipt;
      if (kind === "agent" && receipt) {
        const rBar = document.createElement("div");
        rBar.className = "card-receipt-bar";

        const parts: string[] = [];
        const hName = receipt.harness || receipt.actor.replace(/^agent:/, "");
        parts.push(`∴ ${hName}`);
        if (receipt.model) parts.push(receipt.model);
        if (receipt.effort) parts.push(`effort:${receipt.effort}`);
        if (receipt.turn) parts.push(`turn ${receipt.turn}`);
        if (receipt.sessionId) parts.push(`sess ${receipt.sessionId.slice(0, 6)}`);
        if (typeof receipt.durationMs === "number" && receipt.durationMs > 0) {
          parts.push(
            receipt.durationMs >= 1000
              ? `${(receipt.durationMs / 1000).toFixed(1)}s`
              : `${receipt.durationMs}ms`,
          );
        }

        const leftSpan = document.createElement("span");
        leftSpan.textContent = parts.join(" · ");
        if (receipt.resumed) {
          const resBadge = document.createElement("span");
          resBadge.className = "receipt-resumed";
          resBadge.style.marginLeft = "5px";
          resBadge.textContent = "(resumed)";
          leftSpan.appendChild(resBadge);
        }
        rBar.appendChild(leftSpan);

        if (card.meta?.sessionId || receipt.sessionId) {
          const resetBtn = document.createElement("button");
          resetBtn.type = "button";
          resetBtn.className = "receipt-reset-btn";
          resetBtn.title = "Reset session (start fresh next turn)";
          resetBtn.setAttribute("aria-label", "Reset card session");
          resetBtn.textContent = "↺";
          resetBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
          resetBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            handlers.onResetSession(card.id);
          });
          rBar.appendChild(resetBtn);
        }

        body.appendChild(rBar);
      }

      // Structured output preview (mini-table / pills instead of raw JSON dumps!)
      const hasOutput = card.lastOutput !== null && card.lastOutput !== undefined;
      if (
        hasOutput &&
        (kind === "compute" ||
          kind === "data" ||
          kind === "result" ||
          kind === "condition" ||
          kind === "agent")
      ) {
        const outEl = renderStructuredOutputPreview(
          card,
          state.expandedResultIds.has(card.id),
          handlers,
        );
        if (outEl) body.appendChild(outEl);
      }

      if (card.lastError) {
        const errBox = document.createElement("div");
        errBox.className = "card-error-banner";
        errBox.textContent = card.lastError;
        body.appendChild(errBox);
      }

      el.appendChild(body);
    }

    // Inline Follow-Up Input on owner/adopted agent cards when ran or stale
    if (
      kind === "agent" &&
      !isProposal &&
      (card.status === "ran" || card.status === "stale")
    ) {
      const fuBar = document.createElement("div");
      fuBar.className = "card-followup-bar";
      fuBar.addEventListener("pointerdown", (e) => e.stopPropagation());
      fuBar.addEventListener("click", (e) => e.stopPropagation());

      const fuInput = document.createElement("input");
      fuInput.type = "text";
      fuInput.className = "card-followup-input";
      fuInput.setAttribute("aria-label", "Ask follow-up");
      fuInput.placeholder = "Ask follow-up (resumes session)…";

      const fuBtn = document.createElement("button");
      fuBtn.type = "button";
      fuBtn.className = "card-followup-send";
      fuBtn.setAttribute("aria-label", "Send follow-up");
      fuBtn.textContent = "↵";

      const submitFollowUp = () => {
        const val = fuInput.value.trim();
        if (!val) return;
        fuInput.value = "";
        handlers.onFollowUp(card.id, val);
      };

      fuInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          submitFollowUp();
        }
      });
      fuBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        submitFollowUp();
      });

      fuBar.appendChild(fuInput);
      fuBar.appendChild(fuBtn);
      el.appendChild(fuBar);
    }

    // Card Footer Bar (Proposals, /agent Send button)
    const showAgentSend = kind === "agent" && state.canMessage && !isProposal;
    if (isProposal || showAgentSend) {
      const bar = document.createElement("div");
      bar.className = "card-actions-bar";

      if (isProposal) {
        const adoptBtn = document.createElement("button");
        adoptBtn.type = "button";
        adoptBtn.className = "proposal-btn";
        adoptBtn.textContent =
          trust === "changed_since_adopted" ? "changed · Adopt" : "proposes · Adopt";
        adoptBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
        adoptBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onAdoptCard(card);
        });
        bar.appendChild(adoptBtn);
      }

      if (showAgentSend) {
        const sendBtn = document.createElement("button");
        sendBtn.type = "button";
        sendBtn.className = "mini-btn";
        sendBtn.textContent = "Send to Agent ↗";
        sendBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
        sendBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onSendAgentCard(card);
        });
        bar.appendChild(sendBtn);
      }

      el.appendChild(bar);
    }

    // Ports & Resize Handle
    const portIn = document.createElement("div");
    portIn.className = "fw-port port-in";
    el.appendChild(portIn);

    const portOut = document.createElement("div");
    portOut.className = "fw-port port-out";
    portOut.dataset.portOut = card.id;
    portOut.title = "Drag to wire";
    el.appendChild(portOut);

    if (kind === "shell") {
      const rh = document.createElement("div");
      rh.className = "resize-handle";
      rh.dataset.resizeCard = card.id;
      el.appendChild(rh);
    }

    container.appendChild(el);
  }

  // Measure actual rendered heights so wires align to content-hugging cards
  for (const child of Array.from(container.children)) {
    const htmlEl = child as HTMLElement;
    const id = htmlEl.dataset.cardId;
    if (id && htmlEl.offsetHeight > 0) {
      state.measuredCardHeights.set(id, htmlEl.offsetHeight);
    }
  }
}
