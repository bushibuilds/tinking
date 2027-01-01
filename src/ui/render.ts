import type {
  AgentPresence,
  AskOption,
  AttachmentItem,
  Box,
  Card,
  CardKind,
  CardMeta,
  CardReceipt,
  CardStatus,
  ChatMessage,
  EnrichedFieldSnapshot,
  HarnessCatalogEntry,
  ParsedCard,
  TextStyle,
  TrustState,
  UnfurledLink,
  Wire,
  WireKind,
  WireSide,
} from "../types.js";
import {
  renderAudioWaveformSegment,
  renderCitationSegment,
  renderSocialPostSegment,
  sizedImg,
} from "./rich-cards.js";
import { renderGlbModelSegment } from "./glb-load.js";
import { anchorOf } from "../engine/anchor.js";
import { faceLabel, faceOf, readableName } from "../engine/face.js";
import {
  escapeHtml,
  extractFieldPortalTargets,
  highlightCodeHtml,
  isCodeFilename,
  isPureFieldPortalText,
  renderFieldPortalSegment,
  renderGitHubSegment,
  type FieldPortalPreview,
} from "./wave2-cards.js";
import {
  buildAudioEmbedSrc,
  isOfficeAttachment,
  parseClientMapUrl,
  parseGoogleWorkspaceDocUrl,
  renderAppleNoteUnfurlSegment,
  renderEmbedAudioSegment,
  renderGoogleDocStripSegment,
  renderMapSegment,
  renderOfficeStripSegment,
  replaceDisplayMath,
  tokenizeMathExpressions,
} from "./wave3-cards.js";
import {
  ClientSpatialIndex,
  WIRE_SIDES,
  computeDraftWirePath,
  computeWireCurve,
  effectiveCardWidth,
  wordFit,
  evalCubicBezier,
  evalCubicTangent,
  type Point2D,
  type Rect2D,
  type WireCurveResult,
} from "./spatial-index.js";
import { pointAlong } from "./wire-route.js";
import { CARD_COLORS } from "../constants.js";
import { BOX_BORDER_CHOICES, cleanBoxBorder, isDarkBackdrop, parseButton, type BoxBorder, type ButtonLink } from "../types.js";
import type { PdfPreviewClientData } from "./transport.js";
import { harnessForWord, matchCommand } from "../engine/commands.js";
import { safeDrawing } from "../engine/drawing.js";
import { resolveRunDefaults, type AgentDefaultsEntry } from "../engine/agent-defaults.js";
import { findHarness, proposalSentence, receiptLine, scopeChip, uxMeta, type CardScope } from "./hints.js";
import { VIEW, viewKey } from "./view.js";
import { rarePart } from "./part.js";
import { LIVE, isMember, liveInfo, memberProposal, personOf, runStamp } from "./live.js";

export const WIRE_BADGE_MAP: Record<WireKind, { symbol: string; colorVar: string }> = {
  flow: { symbol: "flow →", colorVar: "var(--wire-flow)" },
  context: { symbol: "context ⋯", colorVar: "var(--wire-context)" },
  dep: { symbol: "dep ☐", colorVar: "var(--wire-dep)" },
  yes: { symbol: "yes ✓", colorVar: "var(--wire-yes)" },
  no: { symbol: "no ✕", colorVar: "var(--wire-no)" },
  loop: { symbol: "loop ↻", colorVar: "var(--wire-loop)" },
  watch: { symbol: "watch ⟳", colorVar: "var(--wire-watch)" },
};

const STATUS_LABELS: Partial<Record<CardStatus, string>> = {
  ready: "READY",
  queued: "QUEUED",
  running: "TINKING....",
  ran: "RAN",
  stale: "STALE",
  canceled: "CANCELED",
  skipped: "SKIPPED",
  waiting_dep: "WAIT",
  waiting_ask: "ASK",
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
  gemini: "Gemini CLI",
  "gemini-cli": "Gemini CLI",
  "human-web": "Web",
};

export interface ParsedAgentHeader {
  isAgent: boolean;
  role: string;
  harness: string;
  model: string;
  effort: string;
  mode?: string;
  cwd?: string;
  rawAttrs: Record<string, string>;
}

/** Catalog entry for a harness name or alias; the first available one when none is named. */
export const findHarnessEntry = findHarness;

export function parseAgentHeaderLine(
  text: string,
  harnesses?: HarnessCatalogEntry[],
  fieldDefaults?: Record<string, { model?: string; effort?: string }>,
): ParsedAgentHeader {
  const firstLine = (text || "").trimStart().split("\n")[0] || "";
  // Agent-ness comes from the shared command list only: an unknown /word is a note.
  const cmd = matchCommand(firstLine);
  const m = firstLine.match(/^\/([a-zA-Z][a-zA-Z0-9_-]*)((?:\s*\[[^\]]*\])*)/);
  if (!m || !cmd?.command || (cmd.command.kind !== "agent" && cmd.command.kind !== "chat")) {
    return { isAgent: false, role: cmd?.word || "", harness: "", model: "", effort: "", rawAttrs: {} };
  }
  const role = m[1].toLowerCase();
  const rawAttrs: Record<string, string> = {};
  if (m[2]) {
    const tokens = m[2].split(/[\s,\[\]]+/).filter(Boolean);
    for (const tok of tokens) {
      const sep = tok.indexOf("=") >= 0 ? "=" : tok.indexOf(":") >= 0 ? ":" : "";
      if (!sep) continue;
      const idx = tok.indexOf(sep);
      const k = tok.slice(0, idx).trim().toLowerCase();
      const v = tok.slice(idx + 1).trim();
      if (k && v) rawAttrs[k] = v;
    }
  }

  const named = rawAttrs.harness || harnessForWord(role);
  const defaultEntry =
    (fieldDefaults
      ? Object.keys(fieldDefaults).map((k) => findHarnessEntry(harnesses, k)).find((h) => h?.available)
      : undefined) ||
    harnesses?.find((h) => h.available) ||
    harnesses?.[0];
  const resolvedHarness = findHarnessEntry(harnesses, named)?.id || named || defaultEntry?.id || "claude";

  return {
    isAgent: true,
    role,
    harness: resolvedHarness,
    model: rawAttrs.model || "",
    effort: rawAttrs.effort || "",
    mode: rawAttrs.mode || "",
    cwd: rawAttrs.cwd || rawAttrs.dir || rawAttrs.repo || "",
    rawAttrs,
  };
}

export function rewriteAgentHeaderLine(
  text: string,
  patch: { harness?: string; model?: string | null; effort?: string | null; sees?: string | null; mode?: string | null; cwd?: string | null },
  harnesses?: HarnessCatalogEntry[],
): string {
  const lines = text.split("\n");
  const first = lines[0] || "";
  // The name and the options are read once each (a look-ahead, then the same text again): letting
  // them give back a character at a time read the rest of the line again from each.
  const m = first.match(/^(\s*)\/(?=([a-zA-Z][a-zA-Z0-9_-]*))\2(?=((?:\s*\[[^\]]*\])*))\3(.*)$/);
  if (!m) return text;

  const indent = m[1];
  const oldRole = m[2];
  const oldAttrsStr = m[3] || "";
  const rest = m[4] || "";

  const attrs = new Map<string, string>();
  // One word in the brackets says what it reads ([all], [box], ...): kept as written unless that is what changes.
  const words: string[] = [];
  if (oldAttrsStr) {
    for (const tok of oldAttrsStr.split(/[\s,\[\]]+/).filter(Boolean)) {
      const idx = tok.indexOf("=") >= 0 ? tok.indexOf("=") : tok.indexOf(":");
      if (idx <= 0 && patch.sees === undefined && /^(all|field|box|wired|none)$/i.test(tok)) words.push(tok);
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
    if (oldRoleLower === "chat") {
      nextToken = "chat";
      attrs.set("harness", patch.harness);
    } else if (isRoleHarness || oldRoleLower === "agent" || oldRoleLower === "ai") {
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
  if (patch.sees !== undefined) {
    if (patch.sees) attrs.set("sees", patch.sees);
    else attrs.delete("sees");
  }
  if (patch.mode !== undefined) {
    if (patch.mode) attrs.set("mode", patch.mode);
    else attrs.delete("mode");
  }
  if (patch.cwd !== undefined) {
    if (patch.cwd && patch.cwd.trim()) attrs.set("cwd", patch.cwd.trim());
    else attrs.delete("cwd");
  }

  const attrParts: string[] = [];
  for (const [k, v] of attrs.entries()) {
    attrParts.push(`${k}=${v}`);
  }
  attrParts.push(...words);
  const bracket = attrParts.length > 0 ? ` [${attrParts.join(" ")}]` : "";
  lines[0] = `${indent}/${nextToken}${bracket}${rest}`;
  return lines.join("\n");
}

/**
 * The model and effort a run really uses, for what the card names (`spec`, a model and/or an
 * effort; empty means none): the runtime's own rule (engine/agent-defaults.ts).
 */
export function effectiveAgentDefaults(
  entry: AgentDefaultsEntry,
  fieldDefaults?: Record<string, { model?: string; effort?: string }>,
  spec?: { model?: string | null; effort?: string | null },
): { model: string; effort: string | null } {
  return resolveRunDefaults(entry, fieldDefaults, { model: spec?.model || undefined, effort: spec?.effort || undefined });
}

export function populateAgentSelects(
  harnessSel: HTMLSelectElement,
  modelSel: HTMLSelectElement,
  effortSel: HTMLSelectElement,
  text: string,
  harnesses: HarnessCatalogEntry[],
  fieldDefaults?: Record<string, { model?: string; effort?: string }>,
): ParsedAgentHeader {
  const parsed = parseAgentHeaderLine(text, harnesses, fieldDefaults);
  const entry = findHarnessEntry(harnesses, parsed.harness) || harnesses[0];
  // "(default)" names what a run would really use: the model when the card names none, and
  // the effort when the card names none, for the model it does name.
  const { model: defaultModel } = effectiveAgentDefaults(entry, fieldDefaults);
  const { effort: defaultEffort } = effectiveAgentDefaults(entry, fieldDefaults, { model: parsed.model });

  const addOpt = (sel: HTMLSelectElement, val: string, label: string, selected = false) => {
    const o = document.createElement("option");
    o.value = val;
    o.textContent = label;
    o.selected = selected;
    sel.appendChild(o);
  };

  harnessSel.innerHTML = "";
  for (const h of harnesses) {
    addOpt(harnessSel, h.id, h.available ? h.name : `${h.name} (offline)`, h.id === entry.id);
  }

  modelSel.innerHTML = "";
  addOpt(modelSel, "", `${defaultModel} (default)`, !parsed.model);
  let modelMatched = !parsed.model;
  for (const m of entry.models) {
    const hit = Boolean(parsed.model && parsed.model.toLowerCase() === m.id.toLowerCase());
    if (hit) modelMatched = true;
    addOpt(modelSel, m.id, m.label || m.id, hit);
  }
  if (parsed.model && !modelMatched) addOpt(modelSel, parsed.model, `(invalid: ${parsed.model})`, true);

  const activeModelInfo = entry.models.find(
    (m) => m.id.toLowerCase() === (parsed.model || defaultModel).toLowerCase(),
  );
  const efforts = activeModelInfo?.efforts ?? entry.efforts ?? [];

  effortSel.innerHTML = "";
  effortSel.classList.toggle("hidden", efforts.length === 0);
  if (efforts.length > 0) {
    addOpt(effortSel, "", defaultEffort ? `${defaultEffort} (default)` : "Default effort", !parsed.effort);
    let effortMatched = !parsed.effort;
    for (const eff of efforts) {
      const hit = Boolean(parsed.effort && parsed.effort.toLowerCase() === eff.toLowerCase());
      if (hit) effortMatched = true;
      addOpt(effortSel, eff, eff, hit);
    }
    if (parsed.effort && !effortMatched) addOpt(effortSel, parsed.effort, `(invalid: ${parsed.effort})`, true);
  }

  return parsed;
}

export interface RenderState {
  snapshot: EnrichedFieldSnapshot;
  activeHarnesses?: HarnessCatalogEntry[];
  zoom: number;
  selectedCardIds: Set<string>;
  selectedBoxId: string | null;
  selectedWireId: string | null;
  focusedCardId: string | null;
  editingCardId?: string | null;
  dropTargetBoxId: string | null;
  wireSourceId?: string | null;
  wireSourceSide?: WireSide | null;
  wireTargetCardId: string | null;
  wireTargetSide?: WireSide | null;
  fileDropCardId: string | null;
  expandedResultIds: Set<string>;
  playingVideoCardIds?: Set<string>;
  embedRestrictedVideoIds?: Set<string>;
  pdfQuoteOpenCardIds?: Set<string>;
  canMessage: boolean;
  draftWire: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    fromSide?: WireSide;
    toSide?: WireSide;
  } | null;
  measuredCardHeights: Map<string, number>;
  chatDrafts: Map<string, string>;
  spatialIndex?: ClientSpatialIndex;
  visibleCards?: Card[];
  visibleBoxes?: Box[];
  visibleWires?: Wire[];
  /** Site build: cards that need a computer show Connect AI and a button to connect it. */
  needsInstall?: boolean;
}

/** AI, chat and shell cards, and `/data file:`, run on the person's computer, never in a page. */
export function runsOnComputer(kind: CardKind, parsed: ParsedCard | undefined): boolean {
  return kind === "agent" || kind === "chat" || kind === "shell" || (kind === "data" && Boolean(parsed?.dataFile));
}

export const NEEDS_INSTALL_LABEL = "Connect AI";

function needsInstallStamp(cardId: string): HTMLButtonElement {
  const stamp = document.createElement("button");
  stamp.type = "button";
  stamp.className = "status-stamp status-needs_install";
  stamp.dataset.stamp = "needs_install";
  stamp.dataset.stampCard = cardId;
  stamp.setAttribute("aria-label", `${NEEDS_INSTALL_LABEL}: what this means`);
  stamp.textContent = NEEDS_INSTALL_LABEL;
  return stamp;
}

function installRow(handlers: RenderHandlers): HTMLElement {
  const row = document.createElement("div");
  row.className = "card-install";
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn primary";
  b.textContent = "Connect AI to run";
  b.addEventListener("pointerdown", (e) => e.stopPropagation());
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    handlers.onInstall?.();
  });
  row.appendChild(b);
  return row;
}

/**
 * A cloud Field (site build only): a Tink that runs on a computer says what the owner's computer (its
 * runner, the app's src/cli/runner.ts) is doing with it, or its own status; and the owner's Run asks
 * that computer. `el` has the Tink's Connect AI stamp and Install row as every site page draws them.
 */
/** The service's line on a Tink it holds (the owner's page of a cloud Field). */
function heldLine(el: HTMLElement, line: string): void {
  const d = document.createElement("div");
  d.className = "card-held";
  d.setAttribute("role", "note");
  d.textContent = line;
  el.append(d);
}

function liveComputer(el: HTMLElement, card: Card, handlers: RenderHandlers): void {
  const label = runStamp(card.id, card.status);
  const stamp = el.querySelector<HTMLElement>(".status-needs_install");
  if (stamp && label) {
    stamp.textContent = label;
    stamp.setAttribute("aria-label", `${label}: what this means`);
  } else if (stamp) {
    const own = STATUS_LABELS[card.status];
    if (own) {
      stamp.textContent = own;
      stamp.className = `status-stamp status-${card.status}`;
      stamp.dataset.stamp = card.status;
    } else stamp.remove();
  }
  const row = el.querySelector(".card-install");
  const isOwnMemberCard = liveInfo.role === "member" && Boolean(liveInfo.me) && card.author === `agent:${liveInfo.me}`;
  if (!row || (isMember() && !isOwnMemberCard)) return;
  if (label === STATUS_LABELS.running || (card.status === "ran" && !label)) return void row.remove();
  const isStale = card.status === "stale" && !label;
  const b = document.createElement("button");
  b.type = "button";
  b.className = isStale ? "btn" : "btn primary";
  b.textContent = isStale ? "Re-run" : "Run";
  b.addEventListener("pointerdown", (e) => e.stopPropagation());
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    handlers.onRunCard(card.id);
  });
  row.replaceChildren(b);
}

export interface RenderHandlers {
  /** Follows a button Tink's link (a web address opens in a new tab; a Tink or Field is jumped to). */
  onFollowButton?: (cardId: string) => void;
  resolveAssetUrl: (assetId: string) => string | null;
  resolvePdfPreview?: (assetId: string, pdfSrc?: string | null, cardId?: string) => PdfPreviewClientData | "unavailable" | null;
  onLoadMorePdfPages?: (assetId: string, pdfSrc: string | null, cardId: string) => void;
  resolveFieldPreview?: (fieldName: string) => FieldPortalPreview | null;
  /** A Tinking address's face (the service's), or null while it is not known or cannot be shown. */
  resolveTinkFace?: (a: TinkingAddress) => TinkFace | null;
  onEnterField?: (fieldName: string) => void;
  /** A re-tinked Tink's Open: into the thought it came from, on that Tink; null when that may not be seen. */
  openSource?: (card: Card) => (() => void) | null;
  onOpenVideoPopout?: (url: string) => void;
  onToggleTodo: (cardId: string, lineIndex: number) => void;
  onAdoptCard: (card: Card) => void;
  /** `typed` is true for a typed answer to an /ask that lists no options. */
  onAnswerAsk: (cardId: string, answer: string, typed?: boolean) => void;
  onSendAgentCard: (card: Card) => void;
  onToggleResultExpand: (cardId: string) => void;
  onFocusTermSubmit: (card: Card, command: string) => void;
  onBrowserNavigate?: (card: Card, nextUrl: string, vp?: "desktop" | "mobile" | "tablet") => void;
  onActivateBrowserCard?: (card: Card) => void;
  onToggleBrowserFocus?: (card: Card) => void;
  /** Renames, recolours, restyles or folds/unfolds a box (set_box). */
  onSetBox: (boxId: string, patch: { title?: string; color?: string; border?: Partial<BoxBorder> | null; collapsed?: boolean; baseText?: string }) => void;
  /** Smoothly pans/zooms the camera to frame a box (expanding it if collapsed). */
  onFocusBox?: (boxId: string) => void;
  /** Saves a box and its members as a reusable Blueprint. */
  onSaveBoxBlueprint?: (boxId: string) => void;
  /** Opens Present Mode scoped to this box. */
  onPresentBox?: (boxId: string) => void;
  onSelectWire: (wireId: string, clientX: number, clientY: number) => void;
  onOpenLink: (url: string) => void;
  onOpenLightbox: (src: string, caption: string) => void;
  onOpenDocPreview: (att: AttachmentItem, downloadUrl: string | null) => void;
  onMediaLayoutChange?: (cardId: string) => void;
  /** The owner puts a file that never arrived into its Tink again (absent where nothing may be changed). */
  onAddAgain?: (cardId: string, att: AttachmentItem) => void;
  onCancelCard: (cardId: string) => void;
  onRunCard: (cardId: string) => void;
  onToggleTriggerPause?: (card: Card) => void;
  onResetSession: (cardId: string) => void;
  onFollowUp: (cardId: string, followUp: string) => void;
  onAgentSpecChange: (
    card: Card,
    patch: { harness?: string; model?: string | null; effort?: string | null; sees?: string | null; mode?: string | null; cwd?: string | null },
  ) => void;
  onChatSend: (cardId: string, message: string, opts?: { askAi?: boolean; chatAiMode?: "auto" | "mention" }) => void;
  onChatDropCard: (cardId: string, messageId: string, split?: boolean) => void;
  onChatClear: (cardId: string) => void;
  onChatFocus: (card: Card) => void;
  onChatDraftChange: (cardId: string, draft: string) => void;
  onChatEditTitle: (card: Card) => void;
  onToggleImageFrame?: (card: Card) => void;
  onTogglePlayVideo?: (cardId: string, play: boolean) => void;
  onDropAgentAnswer?: (card: Card) => void;
  onSaveAudioTranscript?: (card: Card, nextTranscript: string) => void;
  onTogglePdfQuoteMode?: (cardId: string) => void;
  onCreatePdfQuoteCard?: (
    sourceCard: Card,
    assetId: string | null,
    pdfTitle: string,
    page: number,
    quoteText: string,
  ) => void;
  onJumpToPdfQuoteSource?: (quote: NonNullable<CardMeta["pdfQuote"]>) => void;
  onAddLinkedPdf?: (pdfUrl: string, title: string) => void;
  /** Site build: opens the Install dialog. */
  onInstall?: () => void;
}

export function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return fallbackCopy(text);
}

function mkBtn(cls: string, text: string, onClick: (e: MouseEvent, btn: HTMLButtonElement) => void, title?: string, stopPd = false): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = text;
  if (title) b.title = title;
  if (stopPd) b.addEventListener("pointerdown", (e) => e.stopPropagation());
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick(e, b);
  });
  return b;
}

function flashBtnLabel(btn: HTMLElement, next: string, ms = 1400): void {
  const orig = btn.dataset.origLabel || btn.textContent || "";
  btn.dataset.origLabel = orig;
  btn.textContent = next;
  window.setTimeout(() => {
    if (btn.textContent === next) btn.textContent = orig;
  }, ms);
}

function fallbackCopy(text: string): Promise<void> {
  return new Promise((resolve) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch {
      // Ignore copy failure in restricted iframe
    }
    document.body.removeChild(ta);
    resolve();
  });
}

function formatChatEmojiAndEmphasis(s: string): string {
  let out = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  out = out.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  return out;
}

function formatChatInline(escaped: string, mathTokens?: string[]): string {
  // 1. Inline code first so markdown/math inside backticks isn't transformed
  const codeTokens: string[] = [];
  let out = escaped.replace(/`([^`\n]+)`/g, (_, inner) => {
    const idx = codeTokens.push(`<code>${inner}</code>`) - 1;
    return `\u0000IC${idx}\u0000`;
  });

  // 1b. Inline LaTeX math ($...$ and \(...\)) -> native <math> MathML
  const localMath = mathTokens ?? [];
  out = tokenizeMathExpressions(out, localMath, "\u0000MT");

  // 2. Safe Markdown links [label](https?://...) — strictly reject javascript:/data:,
  //    and tokenize anchors so `*` inside URLs can never corrupt HTML attributes!
  const linkTokens: string[] = [];
  out = out.replace(/\[([^\][]+)\]\((https?:\/\/[^\s()]+)\)/g, (_, label, url) => {
    const formattedLabel = formatChatEmojiAndEmphasis(label);
    const idx =
      linkTokens.push(
        `<a href="${url}" target="_blank" rel="noopener noreferrer" data-open-url="${url}">${formattedLabel}</a>`,
      ) - 1;
    return `\u0000LK${idx}\u0000`;
  });

  // 3. **bold** and *italic* on non-URL prose
  out = formatChatEmojiAndEmphasis(out);

  // 4. Restore links, math, and inline code
  out = out.replace(/\u0000LK(\d+)\u0000/g, (_, i) => linkTokens[Number(i)] || "");
  out = out.replace(/\u0000MT(\d+)\u0000/g, (_, i) => localMath[Number(i)] || "");
  out = out.replace(/\u0000IC(\d+)\u0000/g, (_, i) => codeTokens[Number(i)] || "");
  return out;
}

/**
 * Zero-XSS rich Markdown renderer for assistant chat responses.
 * Extracts fenced code blocks first, HTML-escapes all remaining prose before
 * block/inline formatting, and allows ONLY http(s) links.
 */
export function renderChatMarkdown(raw: string): string {
  const input = String(raw || "").replace(/\u0000/g, "").replace(/\r\n/g, "\n");
  const codeBlocks: string[] = [];

  // 1. Extract fenced code blocks (including gracefully closing an unclosed fence at EOF)
  const linesRaw = input.split("\n");
  const strippedLines: string[] = [];
  let inFence = false;
  let fenceLang = "";
  let fenceBuf: string[] = [];

  const flushFence = () => {
    const codeText = fenceBuf.join("\n");
    const safeLang = escapeHtml(fenceLang || "code");
    const safeCode = escapeHtml(codeText);
    const highlighted = highlightCodeHtml(codeText, fenceLang);
    const html = `<div class="chat-code-block"><div class="chat-code-bar"><span class="chat-code-lang">${safeLang}</span><button type="button" class="chat-code-copy" data-code="${safeCode}" aria-label="Copy code snippet">Copy code</button></div><pre><code>${highlighted}</code></pre></div>`;
    const idx = codeBlocks.push(html) - 1;
    strippedLines.push(`\u0000CB${idx}\u0000`);
    inFence = false;
    fenceLang = "";
    fenceBuf = [];
  };

  for (const line of linesRaw) {
    if (!inFence) {
      const m = line.match(/^\s*```([a-zA-Z0-9_+-]*)\s*$/);
      if (m) {
        inFence = true;
        fenceLang = m[1] || "";
        fenceBuf = [];
      } else {
        strippedLines.push(line);
      }
    } else {
      if (/^\s*```\s*$/.test(line)) {
        flushFence();
      } else {
        fenceBuf.push(line);
      }
    }
  }
  if (inFence) flushFence();

  // 1b. Extract display LaTeX math blocks ($$...$$ and \[...\]) before HTML-escaping lines
  const mathBlocks: string[] = [];
  const mathTokenizedText = replaceDisplayMath(strippedLines.join("\n"), (_m, body) => {
    const tex = body.trim();
    if (!tex) return _m;
    const html = tokenizeMathExpressions(`$$${tex}$$`, mathBlocks, "\u0000MB");
    return `\n${html}\n`;
  });
  const postMathLines = mathTokenizedText.split("\n");

  // 2. HTML-escape all non-code/math lines BEFORE applying block/inline Markdown rules
  const lines = postMathLines.map((l) =>
    /^\u0000(?:CB|MB)\d+\u0000$/.test(l.trim()) ? l.trim() : escapeHtml(l),
  );

  // 3. Block parser
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^\u0000(?:CB|MB)\d+\u0000$/.test(trimmed)) {
      blocks.push(trimmed);
      i++;
      continue;
    }

    if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
      blocks.push("<hr />");
      i++;
      continue;
    }

    // `\S[\s\S]*`, not `.+`: a heading holding "\r" or "\u2028" matched no rule below, and the
    // paragraph loop then never moved on (the tab hung).
    const headingMatch = trimmed.match(/^(#{1,3})\s+(\S[\s\S]*)$/);
    if (headingMatch) {
      const lvl = headingMatch[1].length;
      blocks.push(`<h${lvl}>${formatChatInline(headingMatch[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // Blockquote (`&gt; ` after escapeHtml)
    if (trimmed.startsWith("&gt;")) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("&gt;")) {
        qLines.push(formatChatInline(lines[i].trim().replace(/^&gt;\s?/, "")));
        i++;
      }
      blocks.push(`<blockquote>${qLines.join("<br />")}</blockquote>`);
      continue;
    }

    // GFM pipe table
    const isTableStart = (idx: number): boolean =>
      idx + 1 < lines.length &&
      lines[idx].trim().includes("|") &&
      isTableRule(lines[idx + 1]);

    if (isTableStart(i)) {
      const parseRow = (rowStr: string) =>
        rowStr
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .replace(/\\\|/g, "\u0001")
          .split("|")
          .map((c) => formatChatInline(c.replace(/\u0001/g, "|").trim()));

      const headerCells = parseRow(lines[i]);
      i += 2; // skip header + separator
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        const row = parseRow(lines[i]);
        while (row.length < headerCells.length) row.push("");
        bodyRows.push(row.slice(0, headerCells.length));
        i++;
      }
      const thead = `<thead><tr>${headerCells.map((c) => `<th>${c}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
      blocks.push(`<div class="chat-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatChatInline(lines[i].trim().replace(/^[-*]\s+/, ""))}</li>`);
        i++;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatChatInline(lines[i].trim().replace(/^\d+[.)]\s+/, ""))}</li>`);
        i++;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph (coalesce contiguous plain lines)
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^\u0000(?:CB|MB)\d+\u0000$/.test(lines[i].trim()) &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("&gt;") &&
      !/^(?:---+|\*\*\*+)$/.test(lines[i].trim()) &&
      !isTableStart(i)
    ) {
      pLines.push(formatChatInline(lines[i].trim()));
      i++;
    }
    if (pLines.length > 0) {
      blocks.push(`<p>${pLines.join("<br />")}</p>`);
    }
  }

  // 4. Restore fenced code blocks & display math blocks
  return blocks
    .join("")
    .replace(/\u0000MB(\d+)\u0000/g, (_, idxStr) => mathBlocks[Number(idxStr)] || "")
    .replace(/\u0000CB(\d+)\u0000/g, (_, idxStr) => codeBlocks[Number(idxStr)] || "");
}

/** A table's rule line ("|---|:--:|"), as /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/ read it, in linear
 *  time: that pattern read a run of spaces again from every one of them. */
export function isTableRule(line: string): boolean {
  const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|");
  return cells.length > 1 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

/** Always a number and a unit: a size from a document may be anything. */
function formatBytes(raw: unknown): string {
  const bytes = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A string from engine-shaped data, or "" (numbers and the like become their text). */
function textOf(v: unknown): string {
  return typeof v === "string" ? v : v === null || v === undefined || typeof v === "object" ? "" : String(v);
}

export function formatHarnessName(raw: string): string {
  // A cloud Field: a member's words carry their name (`@bo`), never an AI tool's.
  if (__SITE__ && LIVE) {
    const person = personOf(raw);
    if (person) return person;
  }
  const clean = raw.replace(/^agent:/, "").toLowerCase();
  return HARNESS_DISPLAY[clean] || raw.replace(/^agent:/, "");
}

export function collaboratorOf(card: Card): string | null {
  if (card.meta?.collaborator) return `@${card.meta.collaborator}`;
  const p = personOf(card.author);
  if (p && (!(__SITE__ && LIVE) || p !== `@${LIVE.h}`)) return p;
  return null;
}

/** Paths (the service's /api/paths/marks): per Tink, how many other places it lives that this reader may see. */
export const pathMarks: Record<string, number> = {};
/** The same answer's o: per re-tinked Tink, "@h/<thought>/<Tink>" it came from, only when this reader may see it. */
export const pathOpen: Record<string, string> = {};
/** The mark on a Tink that came from somewhere ("Re-tinked from @x", yours too) or went somewhere ("Re-tinked into n"); it opens its paths. Else the collaborator. */
function provChipLabel(card: Card, collab: string | null, anchor = false): string | null {
  const pv = card.meta?.provenance;
  // A thought's first Tink copied from its owner's own (Go deeper) says nothing of where it came from: it is here.
  const own = anchor && __SITE__ && LIVE && pv?.forkedFromHandle === LIVE.h && (pv.originHandle || pv.forkedFromHandle) === LIVE.h;
  const who = own ? "" : pv?.originHandle || pv?.forkedFromHandle;
  const n = pathMarks[card.id];
  return who ? `Re-tinked from @${who}${n ? ` · ${n} more` : ""}` : n ? `Re-tinked into ${n}` : collab;
}
const provTitle = (label: string) => (label.startsWith("Re-tinked") ? `${label}. Show its paths` : `Written by ${label}`);

/** The first line of an Apple Note Tink; the title is group 2. The blanks are read once (a look-ahead,
 *  then the same text again): /(?:[ \t]+(.*))?$/ read the line again from each of them. */
export const APPLE_NOTE_FIRST_RE = /^\s*\/(?:notes|applenotes|applenote|anote)(?:(?=([ \t]+))\1(.*))?$/i;

export function extractAskOptions(card: Card): AskOption[] {
  if (card.meta?.askOptions && card.meta.askOptions.length > 0) {
    return card.meta.askOptions;
  }
  const opts: AskOption[] = [];
  const lines = card.text.split("\n");
  for (const line of lines) {
    const m = line.trim().match(/^(\d+)[.)]\s+(\S.*)$/);
    if (m) {
      opts.push({ index: Number(m[1]), label: m[2].trim() });
    }
  }
  return opts;
}

/**
 * What a `?` card decided on its last run, or null when it has not run. `meta.decision` is set
 * by the engine; a boolean output (older data) is read the same way.
 */
export function conditionAnswer(card: Card): { result: boolean; detail?: string } | null {
  if (card.status !== "ran") return null;
  const d = card.meta?.decision;
  if (d && typeof d === "object" && typeof d.result === "boolean") {
    return typeof d.detail === "string" && d.detail.length <= 60 ? { result: d.result, detail: d.detail } : { result: d.result };
  }
  return typeof card.lastOutput === "boolean" ? { result: card.lastOutput } : null;
}

/** Small label for the card head. Plain notes get none: they are quiet. */
function kindLabel(parsed: ParsedCard | undefined, text: string): string {
  if (!parsed) return "";
  switch (parsed.kind) {
    case "data":
      // The word that was written: a /table is not labelled /data.
      return `/${matchCommand(text.trimStart().split("\n")[0] || "")?.word || "data"}${parsed.dataDepth === "shallow" ? " (shallow)" : ""}`;
    case "compute":
      return "/compute";
    case "condition":
      return "? if";
    case "trigger":
      return parsed.triggerSpec?.paused ? "⏸ paused" : "⏱ every";
    case "shell":
      return "/sh";
    case "chat":
      return "/chat";
    case "agent":
      return `/${matchCommand(text.trimStart().split("\n")[0] || "")?.word || parsed.role || "ai"}`;
    case "ask":
      return "/ask";
    case "result":
      return "∴ result";
    default:
      return "";
  }
}

function fmtCountdown(targetMs: number): string {
  const sec = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
  if (sec <= 0) return "⏱ due now";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return `⏱ in ${d}d ${h}h`;
  if (h > 0) return `⏱ in ${h}h ${String(m).padStart(2, "0")}m`;
  return `⏱ in ${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

let trigTickerId: number | null = null;
function ensureTrigTicker(): void {
  if (trigTickerId !== null || typeof window === "undefined") return;
  trigTickerId = window.setInterval(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-trig-at]");
    if (!els.length) {
      window.clearInterval(trigTickerId!);
      trigTickerId = null;
      return;
    }
    els.forEach((el) => {
      const t = Number(el.dataset.trigAt);
      if (Number.isFinite(t)) el.textContent = fmtCountdown(t);
    });
  }, 1000);
}

const FILE_TOKEN_RE = /\[\[file:[^\][]*\]\]/g;

/** True when a line holds nothing but attachment tokens (the face skips it). */
export function isFileTokenLine(line: string): boolean {
  return /\[\[file:/.test(line) && line.replace(FILE_TOKEN_RE, "").trim() === "";
}

const TINK_TAG_HTML_RE = /\[\[tink:([A-Za-z0-9_-]{1,80})(?:\|([^\]]*))?\]\]/g;
function replaceTinkTagsHtml(escapedHtml: string): string {
  return escapedHtml.replace(
    TINK_TAG_HTML_RE,
    (_, id, lbl) =>
      `<button type="button" class="tink-tag-chip" data-jump-card="${id}" title="Jump to Tink"><span class="tink-tag-ico" aria-hidden="true">↗</span><span class="tink-tag-lbl">${lbl || id}</span></button>`,
  );
}

export function formatInlineMarkdown(line: string): string {
  const codeSpans: string[] = [];
  let prepped = line.replace(/`([^`]+)`/g, (_, inner) => {
    const idx =
      codeSpans.push(
        `<code style="font-family:var(--font-mono);font-size:11.5px;padding:0 4px;border-radius:4px;background:var(--bg-subtle)">${escapeHtml(inner)}</code>`,
      ) - 1;
    return `\u0000CS${idx}\u0000`;
  });
  const urlTokens: string[] = [];
  prepped = prepped.replace(/https?:\/\/[^\s<>"')\]\u0000]+/g, (match) => {
    const idx = urlTokens.push(match) - 1;
    return `\u0000URL${idx}\u0000`;
  });
  const mathSpans: string[] = [];
  prepped = tokenizeMathExpressions(prepped, mathSpans, "\u0000MS");

  let out = escapeHtml(prepped);
  // Unescape literal \$ in prose when escaped by user
  out = out.replace(/\\\$/g, "$");
  // **bold**, *italic*, ~~strikethrough~~ (no regex lookbehind so Safari < 16.4 parses cleanly)
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[\s(\[])\*([^\s*\n][^*\n]*?)\*(?=[\s).,!?:;\]"']|$)/g, (m, pre, inner) =>
    /\s$/.test(inner) ? m : `${pre}<em>${inner}</em>`,
  );
  out = out.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  // [[file:…]] tokens point at an attachment, which the card shows as the picture or file
  // itself: never as text on the face. [[tink:id|label]] renders as a clickable jump chip.
  out = out.replace(FILE_TOKEN_RE, "");
  out = replaceTinkTagsHtml(out);
  out = out.replace(/\[\[([^\][]+)\]\]/g, `<span class="fw-tag">[[$1]]</span>`);
  // @mention (clickable + rich hover card on tinking.app via chrome.ts)
  out = out.replace(/(^|\s)@([a-zA-Z][a-zA-Z0-9_-]*)/g, `$1<a class="card-mention" href="/@$2" data-mention="$2">@$2</a>`);
  // Restore URLs, math, and code spans
  out = out.replace(/\u0000URL(\d+)\u0000/g, (_, idxStr) => {
    const safeUrl = escapeHtml(urlTokens[Number(idxStr)] || "");
    return `<a class="card-inline-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer" data-open-url="${safeUrl}">${safeUrl}</a>`;
  });
  out = out.replace(/\u0000MS(\d+)\u0000/g, (_, idxStr) => mathSpans[Number(idxStr)] || "");
  out = out.replace(/\u0000CS(\d+)\u0000/g, (_, idxStr) => codeSpans[Number(idxStr)] || "");
  return out;
}

export function getRectForNode(
  doc: EnrichedFieldSnapshot["doc"],
  id: string,
  measuredHeights?: Map<string, number>,
  spatialIndex?: ClientSpatialIndex,
): Rect2D | null {
  if (spatialIndex) {
    return spatialIndex.getNodeRect(id);
  }
  const card = doc.cards.find((c) => c.id === id);
  if (card) {
    const h = measuredHeights?.get(card.id) || (card.meta?.userResizedH ? card.h : 0) || card.h || 98;
    return { x: card.x, y: card.y, w: effectiveCardWidth(card), h };
  }
  const box = doc.boxes.find((b) => b.id === id);
  if (box) return { x: box.x, y: box.y, w: box.w, h: box.h };
  return null;
}

function rectOverlapArea(a: Rect2D, b: Rect2D): number {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  if (ox <= 0) return 0;
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (oy <= 0) return 0;
  return ox * oy;
}

/**
 * The scope chip's count, worked out here from maps the canvas already keeps, so it is right
 * after a delta sync too. Called only for cards being rendered: O(1), or O(wires in) for wired.
 */
export function liveScope(card: Card, idx: ClientSpatialIndex | undefined): CardScope | undefined {
  const s = uxMeta(card.meta).scope;
  if (!s || !idx) return s;
  const others = (m: Set<string> | undefined) => (m ? m.size - (m.has(card.id) ? 1 : 0) : 0);
  let count = 0;
  if (s.mode === "field") { if (card.meta?.answerOnField) return s; count = Math.max(0, idx.cardById.size - (idx.cardById.has(card.id) ? 1 : 0)); } // with an answer on the Field, the engine's count already leaves it out
  else if (s.mode === "box") {
    const b = card.boxId ?? s.boxId;
    count = b ? others(idx.membersByBoxId.get(b)) : 0;
    // Its own answer sits in the box with it and is not something it reads.
    if (b && card.meta?.answerOnField) for (const id of idx.membersByBoxId.get(b) ?? []) { const c = idx.cardById.get(id); if (c && c.meta?.sourceStepId === card.id && c.author !== "user") count--; }
  } else if (s.mode === "wired") {
    for (const w of idx.getIncidentWires(card.id)) {
      if (w.toId !== card.id) continue;
      const m = idx.membersByBoxId.get(w.fromId);
      count += m ? others(m) : 1;
    }
  }
  return count === s.count ? s : { ...s, count };
}

/** Engine UX fields that change what a card shows; part of the per-card render signature. */
function uxSig(card: Card, state: RenderState): string {
  // An answer Tink's mark: how many far lines come into it, and whether they are kept shown.
  if (card.meta?.sourceStepId) return `far${farLineCount(card, state.spatialIndex)}${card.meta.farLines ? "p" : ""}|${uxSigOf(card, state)}`;
  return uxSigOf(card, state);
}
function uxSigOf(card: Card, state: RenderState): string {
  const u = uxMeta(card.meta);
  if (!u.scope && !u.notice && !u.diagnostics && !u.unknownCommand && card.meta?.receipt?.costUsd == null) return "";
  const sc = u.scope ? liveScope(card, state.spatialIndex) : undefined;
  return `${sc ? `${sc.mode}${sc.count}p${sc.pictures ?? ""}/${sc.picturesInScope ?? ""}` : ""}|${u.notice ?? ""}|${u.diagnostics?.join("/") ?? ""}|${u.unknownCommand?.word ?? ""}|${card.meta?.receipt?.costUsd ?? ""}`;
}

// ---- Retained Incremental DOM Caches ----
// One set per drawing. The canvas has one; a page that draws several Fields at once (the docs'
// live examples) gives each its own with useRetainedDom before drawing it.
let mountedCards = new Map<string, { el: HTMLElement; sig: string }>();
/** Tinks that failed to draw and were told of once. */
const warnedTinks = new Set<string>();
let mountedBoxes = new Map<string, { el: HTMLElement; sig: string }>();
let mountedWires = new Map<string, { g: SVGGElement; sig: string; ends?: WireEnds }>();

// A line shows on the things it joins: a dot of its colour sits just inside the edge it leaves and
// the edge it reaches, so a Tink wears the colours of its connections. Lines that share a spot share the dot.
interface WireEnds { a: { x: number; y: number }; b: { x: number; y: number }; color: string }
const INSET = 8;
function endsOf(curve: WireCurveResult, color: string): WireEnds {
  return {
    a: { x: Math.round(curve.p0.x - curve.n0.x * INSET), y: Math.round(curve.p0.y - curve.n0.y * INSET) },
    b: { x: Math.round(curve.p3.x - curve.n1.x * INSET), y: Math.round(curve.p3.y - curve.n1.y * INSET) },
    color,
  };
}
let mountedEnds = new Map<string, { el: HTMLElement; paint: string }>();

export interface RetainedDom {
  cards: typeof mountedCards;
  boxes: typeof mountedBoxes;
  wires: typeof mountedWires;
  ends: typeof mountedEnds;
}
/** Draws into `set` from now on (a new set when none is given); returns it. */
export function useRetainedDom(set?: RetainedDom): RetainedDom {
  const r = set ?? { cards: new Map(), boxes: new Map(), wires: new Map(), ends: new Map() };
  mountedCards = r.cards;
  mountedBoxes = r.boxes;
  mountedWires = r.wires;
  mountedEnds = r.ends;
  return r;
}
function syncWireEnds(svg: SVGSVGElement): void {
  const world = svg.parentElement;
  if (!world) return;
  let layer = world.querySelector<HTMLElement>("#wire-ends");
  if (!layer) {
    layer = document.createElement("div");
    layer.id = "wire-ends";
    world.appendChild(layer);
  }
  const want = new Map<string, string[]>();
  const whose = new Map<string, string[]>();
  for (const [wireId, { ends }] of mountedWires) {
    if (!ends) continue;
    for (const pt of [ends.a, ends.b]) {
      const key = `${pt.x},${pt.y}`;
      const colors = want.get(key);
      if (!colors) want.set(key, [ends.color]);
      else if (!colors.includes(ends.color)) colors.push(ends.color);
      const ids = whose.get(key);
      if (!ids) whose.set(key, [wireId]);
      else ids.push(wireId);
    }
  }
  for (const [key, entry] of mountedEnds) {
    if (!want.has(key)) {
      entry.el.remove();
      mountedEnds.delete(key);
    }
  }
  for (const [key, colors] of want) {
    const paint =
      colors.length === 1
        ? colors[0]
        : `linear-gradient(90deg, ${colors.map((c, i) => `${c} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`).join(", ")})`;
    let entry = mountedEnds.get(key);
    if (!entry) {
      const el = document.createElement("div");
      el.className = "wire-end";
      const [x, y] = key.split(",");
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      layer.appendChild(el);
      entry = { el, paint: "" };
      mountedEnds.set(key, entry);
    }
    if (entry.paint !== paint) {
      entry.paint = paint;
      entry.el.style.background = paint;
    }
    // which lines this dot belongs to, so a page that hides a line can hide its dots with it
    const ids = (whose.get(key) ?? []).join(" ");
    if (entry.el.dataset.wires !== ids) entry.el.dataset.wires = ids;
  }
}
let draftWirePathEl: SVGPathElement | null = null;

export function clearRetainedDom(): void {
  for (const entry of mountedCards.values()) {
    voiceUnmount.get(entry.el)?.();
    voiceUnmount.delete(entry.el);
    entry.el.remove();
  }
  mountedCards.clear();
  for (const entry of mountedBoxes.values()) entry.el.remove();
  mountedBoxes.clear();
  for (const entry of mountedWires.values()) entry.g.remove();
  mountedWires.clear();
  for (const entry of mountedEnds.values()) entry.el.remove();
  mountedEnds.clear();
  if (draftWirePathEl) {
    draftWirePathEl.remove();
    draftWirePathEl = null;
  }
}

export function getMountedCardEl(cardId: string): HTMLElement | null {
  return mountedCards.get(cardId)?.el ?? null;
}

export function getMountedBoxEl(boxId: string): HTMLElement | null {
  return mountedBoxes.get(boxId)?.el ?? null;
}

/**
 * The arrowhead: its tip just inside the Tink's edge, touching its dot, pointing straight in (a line always arrives square to the side it
 * reaches), 17 long and 16 wide at any zoom, thickness or curve. The line stops 11 inside it (lineD), so no
 * line shows past the head or beside its tip.
 */
function arrowPath(curve: WireCurveResult): string {
  const ux = -curve.n1.x, uy = -curve.n1.y, tx = curve.p3.x + ux * 3, ty = curve.p3.y + uy * 3, bx = tx - ux * 17, by = ty - uy * 17;
  return `M${tx.toFixed(1)} ${ty.toFixed(1)}L${(bx - uy * 8).toFixed(1)} ${(by + ux * 8).toFixed(1)}L${(bx + uy * 8).toFixed(1)} ${(by - ux * 8).toFixed(1)}Z`;
}
/** The line's own path: the wire's, its last point drawn back 11 inside the arrowhead. */
function lineD(curve: WireCurveResult): string {
  return curve.d.replace(/-?[\d.]+,? -?[\d.]+\s*$/, `${(curve.p3.x + curve.n1.x * 11).toFixed(1)} ${(curve.p3.y + curve.n1.y * 11).toFixed(1)}`);
}

function svgNode<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function buildWireGroupElement(
  wire: Wire,
  curve: WireCurveResult,
  badgePos: Point2D,
  badgeW: number,
  badgeH: number,
  badgeTextStr: string,
  isUnarmed: boolean,
  isSelected: boolean,
  tintVar?: string,
): SVGGElement {
  const meta = WIRE_BADGE_MAP[wire.kind] || WIRE_BADGE_MAP.flow;
  const strokeVar = isUnarmed ? "var(--warning)" : tintVar || meta.colorVar;

  const g = svgNode("g", { class: `wire-group${isSelected ? " selected" : ""}${wire.live ? " is-live" : ""}` });
  g.dataset.wireId = wire.id;
  g.dataset.fromId = wire.fromId;
  g.dataset.toId = wire.toId;
  g.style.setProperty("--wc", strokeVar);

  // The arrowhead is a plain triangle on the end of the line (SVG markers are slow to redraw on Safari zoom).
  g.append(
    svgNode("path", { class: "wire-hit", d: curve.d }),
    svgNode("path", { class: "wire-halo", d: curve.d }),
    svgNode("path", { class: "wire-path", d: lineD(curve), stroke: strokeVar }),
    svgNode("path", { class: "wire-arrow", d: arrowPath(curve), fill: strokeVar }),
  );

  const badgeG = svgNode("g", { class: "wire-badge-group", transform: `translate(${badgePos.x}, ${badgePos.y})` });
  badgeG.appendChild(svgNode("rect", { class: "wire-badge-bg", x: String(-badgeW / 2), y: String(-badgeH / 2), width: String(badgeW), height: String(badgeH), rx: "10.5" }));
  if (isUnarmed) {
    badgeG.appendChild(svgNode("circle", { class: "wire-unarmed-dot", cx: String(-badgeW / 2 + 8), cy: "0", r: "3.2" }));
  }
  const text = svgNode("text", { class: "wire-badge-text", x: isUnarmed ? "4" : "0", y: "0.5" });
  text.textContent = badgeTextStr;
  badgeG.appendChild(text);
  g.appendChild(badgeG);
  return g;
}

/** A wire's path with no spatial index to route it: a curve between the facing sides of its ends. */
function plainCurve(wire: Wire, fromRect: Rect2D, toRect: Rect2D): WireCurveResult {
  return wire.fromId === wire.toId
    ? computeWireCurve(fromRect, toRect, wire.kind, wire.fromSide ?? "right", wire.toSide ?? wire.fromSide ?? "right")
    : computeWireCurve(fromRect, toRect, wire.kind);
}

/** The Tinks (padded) near a wire, for keeping its badge off them. */
function rectsNearWire(wire: Wire, curve: WireCurveResult, state: RenderState): Rect2D[] {
  const wireBounds = state.spatialIndex?.wireBoundsById.get(wire.id) ?? {
    x: Math.min(curve.p0.x, curve.p3.x) - 60,
    y: Math.min(curve.p0.y, curve.p3.y) - 60,
    w: Math.abs(curve.p3.x - curve.p0.x) + 120,
    h: Math.abs(curve.p3.y - curve.p0.y) + 120,
  };
  return state.spatialIndex
    ? state.spatialIndex.queryNearbyRects(wireBounds)
    : (state.visibleCards ?? state.snapshot.doc.cards).map((c) => {
        const ch = state.measuredCardHeights.get(c.id) || c.h || 98;
        return { x: c.x - 4, y: c.y - 4, w: c.w + 8, h: ch + 8 };
      });
}

function badgeSizeOf(wire: Wire, isUnarmed: boolean): { text: string; w: number } {
  const meta = WIRE_BADGE_MAP[wire.kind] || WIRE_BADGE_MAP.flow;
  const compact = wire.label === "∴" && !wire.live;
  // A label is the wire's own words, else its kind (Show all labels shows every one; CONTRACT 45).
  const base = wire.label === "∴" ? "∴" : wire.label ? `${wire.label.slice(0, 26)}${wire.label.length > 26 ? "…" : ""}` : meta.symbol;
  const text = wire.live ? `⚡ ${base}` : base;
  return { text, w: compact ? 30 : Math.max(58, text.length * 6.5 + (isUnarmed ? 20 : 14)) };
}

function resolveVisibleNodeForDoc(
  doc: EnrichedFieldSnapshot["doc"],
  nodeId: string,
  spatialIndex?: ClientSpatialIndex,
): string {
  if (spatialIndex) return spatialIndex.resolveVisibleNodeId(nodeId);
  const c = doc.cards.find((x) => x.id === nodeId);
  if (c?.boxId) {
    const b = doc.boxes.find((x) => x.id === c.boxId);
    if (b?.collapsed) return b.id;
  }
  return nodeId;
}

function isWireHiddenForDoc(
  doc: EnrichedFieldSnapshot["doc"],
  wire: Wire,
  spatialIndex?: ClientSpatialIndex,
): boolean {
  if (spatialIndex) return spatialIndex.isWireHiddenByCollapse(wire);
  const a = resolveVisibleNodeForDoc(doc, wire.fromId);
  const b = resolveVisibleNodeForDoc(doc, wire.toId);
  return a === b && Boolean(doc.boxes.find((x) => x.id === a)?.collapsed);
}

function isCardHiddenForDoc(
  doc: EnrichedFieldSnapshot["doc"],
  card: Card,
  spatialIndex?: ClientSpatialIndex,
): boolean {
  if (!card.boxId) return false;
  if (spatialIndex) return Boolean(spatialIndex.boxById.get(card.boxId)?.collapsed);
  return Boolean(doc.boxes.find((x) => x.id === card.boxId)?.collapsed);
}

export function updateIncidentWireDom(
  svg: SVGSVGElement,
  wires: Wire[],
  state: RenderState,
  handlers: RenderHandlers,
): void {
  if (wires.length === 0) return;
  const { doc, wireTrust } = state.snapshot;
  state.spatialIndex?.ensureRoutes(wires);

  for (const wire of wires) {
    const existing = mountedWires.get(wire.id);
    if (isWireHiddenForDoc(doc, wire, state.spatialIndex)) {
      if (existing) {
        existing.g.remove();
        mountedWires.delete(wire.id);
      }
      continue;
    }
    const effFromId = resolveVisibleNodeForDoc(doc, wire.fromId, state.spatialIndex);
    const effToId = resolveVisibleNodeForDoc(doc, wire.toId, state.spatialIndex);
    const fromRect = getRectForNode(doc, effFromId, state.measuredCardHeights, state.spatialIndex);
    const toRect = getRectForNode(doc, effToId, state.measuredCardHeights, state.spatialIndex);
    if (!fromRect || !toRect) continue;

    const meta = WIRE_BADGE_MAP[wire.kind] || WIRE_BADGE_MAP.flow;
    const trust = wireTrust[wire.id];
    const isUnarmed = trust === "unarmed" || trust === "disarmed_by_change";
    const curve = state.spatialIndex?.wireCurveById.get(wire.id) || plainCurve(wire, fromRect, toRect);
    const badge = badgeSizeOf(wire, isUnarmed);
    const bs = labelScale(svg, state.selectedWireId === wire.id);
    const badgePos = findNonOverlappingBadgePos(curve, badge.w * bs, 21 * bs, rectsNearWire(wire, curve, state), bs);

    if (existing) {
      if (existing.sig.startsWith(`${curve.d}|${curve.blocked ? "b" : ""}|`)) continue;
      const paths = existing.g.querySelectorAll("path:not(.wire-arrow)");
      for (let i = 0; i < paths.length; i++) paths[i].setAttribute("d", paths[i].classList.contains("wire-path") ? lineD(curve) : curve.d);
      const badgeG = existing.g.querySelector<SVGGElement>(".wire-badge-group");
      if (badgeG) badgeG.setAttribute("transform", `translate(${badgePos.x}, ${badgePos.y})`);
      const arrow = existing.g.querySelector(".wire-arrow");
      if (arrow) arrow.setAttribute("d", arrowPath(curve));
      existing.g.classList.toggle("is-blocked", Boolean(curve.blocked));
      existing.g.classList.toggle("is-live", Boolean(wire.live));
      existing.ends = endsOf(curve, isUnarmed ? "var(--warning)" : meta.colorVar);
      existing.sig = `${curve.d}|${curve.blocked ? "b" : ""}|${wire.kind}|${wire.label}|${wire.live ? 1 : 0}|${wire.fromSide ?? ""}|${wire.toSide ?? ""}|${isUnarmed}|${state.selectedWireId === wire.id}`;
    } else {
      const badgeTextStr = badge.text;
      const badgeW = badge.w;
      const g = buildWireGroupElement(
        wire,
        curve,
        badgePos,
        badgeW,
        21,
        badgeTextStr,
        isUnarmed,
        state.selectedWireId === wire.id,
      );
      if (curve.blocked) g.classList.add("is-blocked");
      const far = farState(wire, state);
      if (far === "h") g.classList.add("is-far");
      svg.appendChild(g);
      mountedWires.set(wire.id, {
        g,
        ends: far === "h" ? undefined : endsOf(curve, isUnarmed ? "var(--warning)" : meta.colorVar),
        sig: `${curve.d}|${curve.blocked ? "b" : ""}|${wire.kind}|${wire.label}|${wire.live ? 1 : 0}|${wire.fromSide ?? ""}|${wire.toSide ?? ""}|${isUnarmed}|${state.selectedWireId === wire.id}`,
      });
    }
  }
  syncWireEnds(svg);

  // Calmly spotlight connected wires only when a Tink is explicitly selected (never on stray hover or pan).
  let anyLinked = false;
  const hasCardSel = state.selectedCardIds.size > 0;
  for (const { g } of mountedWires.values()) {
    const hit = hasCardSel && (state.selectedCardIds.has(g.dataset.fromId || "") || state.selectedCardIds.has(g.dataset.toId || ""));
    g.classList.toggle("is-linked", hit);
    if (hit) anyLinked = true;
  }
  svg.classList.toggle("has-focus", anyLinked);
}

/** How much a shown label is enlarged (zoomed out, app.ts --bz); 1 for one not shown. */
function labelScale(svg: SVGSVGElement, selected: boolean): number {
  return selected || svg.classList.contains("all") ? Number(svg.style.getPropertyValue("--bz")) || 1 : 1;
}

function findNonOverlappingBadgePos(
  curve: WireCurveResult,
  badgeW: number,
  badgeH: number,
  occupiedRects: Rect2D[],
  scale = 1,
): Point2D {
  // Along the drawn path: its middle first, then further out each way, then just beside it.
  const tCandidates = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74, 0.2, 0.8];
  const nudgeCandidates = [0, -18, 18, -32, 32];
  const pts = curve.pts;
  const at = (t: number): { pt: Point2D; tan: Point2D } => {
    if (pts && pts.length > 1) {
      const a = pointAlong(pts, t);
      return { pt: a.p, tan: a.tan };
    }
    return {
      pt: evalCubicBezier(curve.p0, curve.p1, curve.p2, curve.p3, t),
      tan: evalCubicTangent(curve.p0, curve.p1, curve.p2, curve.p3, t),
    };
  };

  let bestPos = pts && pts.length > 1 ? curve.mid : evalCubicBezier(curve.p0, curve.p1, curve.p2, curve.p3, 0.5);
  let bestOverlap = Infinity;

  for (const nudge of nudgeCandidates) {
    for (const t of tCandidates) {
      const { pt, tan } = at(t);
      // Perpendicular normal (pointing roughly upward when wire goes left->right)
      const nx = -tan.y;
      const ny = tan.x;
      const bx = pt.x + nx * nudge * scale;
      const by = pt.y + ny * nudge * scale;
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

/**
 * Who is here now, under the top bar (DESIGN-17 section 4): "Claude here · AI", or "3 here" with the names in its title.
 * This browser's own entry says nothing. People and AIs together, one quiet line.
 */
export function renderPresence(container: HTMLElement, presence: AgentPresence[]): void {
  const others = (presence ?? []).filter((p) => p.harness !== "human-web" && p.sessionId !== "human-web");
  const name = (p: AgentPresence) => `${p.name || formatHarnessName(p.harness)}${p.status === "working" ? " (working)" : ""}`;
  const text = others.length === 1 ? `${name(others[0]!)} here · AI` : others.length ? `${others.length} here` : "";
  if (container.dataset.text === text) return;
  container.dataset.text = text;
  container.title = others.map(name).join(", ");
  container.replaceChildren(...(text ? [document.createElement("i"), text] : []));
}

/** True for a yes/no (or plain flow) wire out of a `?` card whose last run went the other way. O(1). */
function isBranchNotTaken(wire: Wire, state: RenderState): boolean {
  if (wire.kind !== "yes" && wire.kind !== "no" && wire.kind !== "flow") return false;
  if (state.snapshot.parsed[wire.fromId]?.kind !== "condition") return false;
  const from = state.spatialIndex?.cardById.get(wire.fromId) ?? state.snapshot.doc.cards.find((c) => c.id === wire.fromId);
  const decided = from ? conditionAnswer(from) : null;
  if (!decided) return false;
  if (wire.kind === "yes") return !decided.result;
  if (wire.kind === "no") return decided.result;
  // A plain flow wire is a branch only when the card has no yes wire (the engine's rule).
  const out = state.spatialIndex ? state.spatialIndex.getIncidentWires(wire.fromId) : state.snapshot.doc.wires;
  if (out.some((w) => w.fromId === wire.fromId && w.kind === "yes")) return false;
  return !decided.result;
}

/**
 * A far line: one an AI drew into its answer from a Tink that is neither in the question's box nor wired
 * into the question. An answer that read the whole Field may lean on a note at the other end of the board;
 * the line is kept, and rests hidden so it does not cross everything in between. It shows while either end
 * is selected or under the pointer, or for good once the answer's mark is pressed. Returns the answer Tink's
 * id, or null for every other line. O(the question's wires).
 */
export function farLineOf(wire: Pick<Wire, "fromId" | "toId" | "author">, idx: ClientSpatialIndex | undefined): string | null {
  if (!idx || wire.author === "user") return null;
  const to = idx.cardById.get(wire.toId), q = to?.meta?.sourceStepId;
  if (!to || !q) return null;
  const from = idx.cardById.get(wire.fromId), asker = idx.cardById.get(q);
  if (!from || !asker || from.id === q || from.meta?.sourceStepId === q) return null;
  if (from.boxId && from.boxId === asker.boxId) return null;
  for (const w of idx.getIncidentWires(q)) if (w.toId === q && (w.fromId === from.id || w.fromId === from.boxId)) return null;
  return to.id;
}

/** How many far lines come into this answer Tink (0 for any other Tink). */
export function farLineCount(card: Card, idx: ClientSpatialIndex | undefined): number {
  if (!idx || !card.meta?.sourceStepId) return 0;
  let n = 0;
  for (const w of idx.getIncidentWires(card.id)) if (w.toId === card.id && farLineOf(w, idx)) n++;
  return n;
}

/** The Tink under the pointer, when it is an end of a far line (set by the app). */
let farPeek = "";
const farEnds = new Set<string>();
/** True when the lines must be drawn again: the pointer came onto, or left, an end of a far line. */
export function peekFarLines(cardId: string): boolean {
  const next = farEnds.has(cardId) ? cardId : "";
  if (next === farPeek) return false;
  farPeek = next;
  return true;
}

/** "" for an ordinary line; "h" a far line at rest (hidden); "s" a far line being shown. */
function farState(wire: Wire, state: RenderState): "" | "h" | "s" {
  const answer = farLineOf(wire, state.spatialIndex);
  if (!answer) return "";
  farEnds.add(wire.fromId);
  farEnds.add(wire.toId);
  const shown =
    state.selectedWireId === wire.id || farPeek === wire.fromId || farPeek === wire.toId ||
    state.selectedCardIds.has(wire.fromId) || state.selectedCardIds.has(wire.toId) ||
    Boolean(state.spatialIndex?.cardById.get(answer)?.meta?.farLines);
  return shown ? "s" : "h";
}

export function renderWires(
  svg: SVGSVGElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc, wireTrust } = state.snapshot;
  const ns = "http://www.w3.org/2000/svg";

  const wiresToRender = state.visibleWires ?? doc.wires;
  const keepWireIds = new Set<string>();
  for (let i = 0; i < wiresToRender.length; i++) keepWireIds.add(wiresToRender[i].id);

  // Unmount off-screen or deleted wires
  for (const [id, entry] of mountedWires.entries()) {
    if (!keepWireIds.has(id)) {
      entry.g.remove();
      mountedWires.delete(id);
    }
  }

  const placedBadges: Rect2D[] = [];
  farEnds.clear();
  // Route (or take from the cache) every wire about to be drawn; everything else is drawn as it is.
  if (state.spatialIndex) {
    state.spatialIndex.ensureRoutes(wiresToRender);
    state.spatialIndex.drainChangedWires();
  }

  for (let i = 0; i < wiresToRender.length; i++) {
    const wire = wiresToRender[i];
    if (isWireHiddenForDoc(doc, wire, state.spatialIndex)) {
      const stale = mountedWires.get(wire.id);
      if (stale) {
        stale.g.remove();
        mountedWires.delete(wire.id);
      }
      continue;
    }
    const effFromId = resolveVisibleNodeForDoc(doc, wire.fromId, state.spatialIndex);
    const effToId = resolveVisibleNodeForDoc(doc, wire.toId, state.spatialIndex);
    const fromRect = getRectForNode(doc, effFromId, state.measuredCardHeights, state.spatialIndex);
    const toRect = getRectForNode(doc, effToId, state.measuredCardHeights, state.spatialIndex);
    if (!fromRect || !toRect) {
      const stale = mountedWires.get(wire.id);
      if (stale) {
        stale.g.remove();
        mountedWires.delete(wire.id);
      }
      continue;
    }

    const meta = WIRE_BADGE_MAP[wire.kind] || WIRE_BADGE_MAP.flow;
    const trust = wireTrust[wire.id];
    const isUnarmed = trust === "unarmed" || trust === "disarmed_by_change";
    const isSelected = state.selectedWireId === wire.id;
    const curve = state.spatialIndex?.wireCurveById.get(wire.id) || plainCurve(wire, fromRect, toRect);

    const notTaken = isBranchNotTaken(wire, state);
    const far = farState(wire, state);
    const bs = labelScale(svg, isSelected);
    // Context wires inherit their source Tink's (or source Box's) semantic color so diagrams read by group.
    let tintVar: string | undefined;
    if (!isUnarmed && wire.kind === "context") {
      const srcCard = state.spatialIndex?.cardById.get(wire.fromId) ?? doc.cards.find((c) => c.id === wire.fromId);
      const srcBox = srcCard?.boxId ? (state.spatialIndex?.boxById.get(srcCard.boxId) ?? doc.boxes.find((b) => b.id === srcCard.boxId)) : (state.spatialIndex?.boxById.get(wire.fromId) ?? doc.boxes.find((b) => b.id === wire.fromId));
      const c = (srcCard?.color && srcCard.color !== "paper" ? srcCard.color : srcBox?.color && srcBox.color !== "paper" ? srcBox.color : "") as string;
      if (c && (CARD_COLORS as readonly string[]).includes(c)) tintVar = `var(--wash-${c}-border)`;
    }
    const sig = `${curve.d}|${curve.blocked ? "b" : ""}|${wire.kind}|${wire.label}|${wire.live ? 1 : 0}|${wire.fromSide ?? ""}|${wire.toSide ?? ""}|${isUnarmed}|${isSelected}|${notTaken}|${bs}|${far}|${tintVar ?? ""}`;
    const existing = mountedWires.get(wire.id);
    if (existing && existing.sig === sig) {
      continue;
    }

    const { text: badgeTextStr, w: badgeW } = badgeSizeOf(wire, isUnarmed);
    const badgeH = 21;

    // O(1) spatial grid query for nearby cards instead of O(N) scan!
    const nearbyCards = rectsNearWire(wire, curve, state);

    // Each badge is checked against every one before it; capped as the page draws on the canvas above 260 Tinks or 320 wires (~13 ms at 320).
    const occupied = nearbyCards.concat(placedBadges);
    const badgePos = findNonOverlappingBadgePos(curve, badgeW * bs, badgeH * bs, occupied, bs);
    placedBadges.push({
      x: badgePos.x - (badgeW * bs) / 2 - 3,
      y: badgePos.y - (badgeH * bs) / 2 - 3,
      w: badgeW * bs + 6,
      h: badgeH * bs + 6,
    });

    const g = buildWireGroupElement(
      wire,
      curve,
      badgePos,
      badgeW,
      badgeH,
      badgeTextStr,
      isUnarmed,
      isSelected,
      tintVar,
    );
    // The branch a `?` card did not take is drawn faint; the one it took stays full strength.
    if (notTaken) g.classList.add("is-not-taken");
    if (curve.blocked) g.classList.add("is-blocked");
    if (far === "h") g.classList.add("is-far");

    if (existing) {
      existing.g.replaceWith(g);
    } else {
      svg.appendChild(g);
    }
    mountedWires.set(wire.id, { g, sig, ends: far === "h" ? undefined : endsOf(curve, isUnarmed ? "var(--warning)" : tintVar || meta.colorVar) });
  }
  syncWireEnds(svg);

  // Calmly spotlight connected wires only when a Tink is explicitly selected (never on stray hover or pan).
  let anyLinked = false;
  const hasCardSel = state.selectedCardIds.size > 0;
  for (const { g } of mountedWires.values()) {
    const hit = hasCardSel && (state.selectedCardIds.has(g.dataset.fromId || "") || state.selectedCardIds.has(g.dataset.toId || ""));
    g.classList.toggle("is-linked", hit);
    if (hit) anyLinked = true;
  }
  svg.classList.toggle("has-focus", anyLinked);

  // Live draft wire preview
  if (state.draftWire) {
    const { x1, y1, x2, y2, fromSide, toSide } = state.draftWire;
    const d = computeDraftWirePath({ x: x1, y: y1 }, { x: x2, y: y2 }, fromSide ?? "right", toSide);
    if (!draftWirePathEl) {
      draftWirePathEl = document.createElementNS(ns, "path");
      draftWirePathEl.setAttribute("fill", "none");
      draftWirePathEl.setAttribute("stroke", "var(--accent)");
      draftWirePathEl.setAttribute("stroke-width", "4.5");
      draftWirePathEl.setAttribute("stroke-linecap", "round");
      draftWirePathEl.setAttribute("opacity", "0.6");
      svg.appendChild(draftWirePathEl);
    }
    draftWirePathEl.setAttribute("d", d);
  } else if (draftWirePathEl) {
    draftWirePathEl.remove();
    draftWirePathEl = null;
  }
}

function appendFourSidePorts(
  el: HTMLElement,
  nodeId: string,
  snapSide: WireSide | null,
  sourceSide: WireSide | null = null,
  titleText = "Wire",
): void {
  for (const side of WIRE_SIDES) {
    const p = document.createElement("div");
    const extraCls =
      (snapSide === side ? " is-snap-target" : "") +
      (sourceSide === side ? " is-port-source" : "");
    p.className = `fw-port port-${side}${extraCls}`;
    p.dataset.portOut = nodeId;
    p.dataset.portSide = side;
    p.title = titleText;
    el.appendChild(p);
  }
}

function appendCardResizeHandles(el: HTMLElement, cardId: string): void {
  for (const [cls, dir, title] of [
    ["resize-edge resize-e", "e", ""],
    ["resize-edge resize-s", "s", ""],
    ["resize-handle", "se", "Resize"],
  ] as const) {
    const d = document.createElement("div");
    d.className = cls;
    d.dataset.resizeCard = cardId;
    d.dataset.resizeDir = dir;
    if (title) d.title = title;
    el.appendChild(d);
  }
}

/** The ink that reads on a colour: white on a dark one, black on a light one. */
const inkOn = (hex: string) => (isDarkBackdrop(hex) ? "#ffffff" : "#000000");

/** Where a button goes, in a few words: the address without its scheme, the Tink's first line, or the Field. */
function buttonDest(link: ButtonLink | null, state: RenderState): string {
  if (!link) return "";
  if (link.kind === "web") return link.url.replace(/^https?:\/\/|^mailto:/, "").replace(/\/$/, "");
  if (link.kind === "field") return /^f-[0-9a-f]{10}$/.test(link.to) ? "Another thought" : `Thought ${link.to}`;
  const c = state.snapshot.doc.cards.find((x) => x.id === link.id);
  return `Tink ${(c?.text.split("\n")[0] ?? link.id).slice(0, 40)}`;
}

let fitCtx: CanvasRenderingContext2D | null | undefined;
const fitLook = new Map<string, { font: string; up: boolean; ls: number; around: number }>();
/**
 * A Tink holds its words: they wrap first; a word wider than the Tink makes it grow to fit (effectiveCardWidth,
 * up to a limit), and past that the word breaks. Measured once per drawn content, before it is shown. True when it changed.
 */
function fitWords(el: HTMLElement, card: Card): boolean {
  const had = wordFit.get(card.id) ?? 0;
  if (el.querySelector("textarea")) return false; // while it is written in, it keeps the width it had
  const size = card.meta?.textStyle?.size ?? 13.5;
  // A link breaks at the default size, as it always has; one the person made bigger grows the Tink like a word.
  const skip = (w: string) => /^\[\[/.test(w) || (size < 17 && /^(?:[a-z]+:|www\.)/i.test(w));
  // Its words as written (markdown marks off), the longest few: no layout is read for them.
  const words = card.text.split(/\s+/).map((w) => w.replace(/^[#>*_~`-]+|[*_~`]+$/g, "")).filter((w) => w && !skip(w)).sort((a, b) => b.length - a.length).slice(0, 5);
  let need = 0;
  const t = (words[0]?.length ?? 0) * size * 0.75 + 30 > (card.w || 240) && el.classList.contains("kind-idea") && !el.querySelector(".fw-media") ? el.querySelector<HTMLElement>(".tk-btn") ?? el.querySelector<HTMLElement>(".card-body") : null;
  if (t && (fitCtx ??= document.createElement("canvas").getContext("2d"))) {
    // The face and what is around the words, read once for each look (the style and the kind of part).
    const key = `${t.className}|${JSON.stringify(card.meta?.textStyle ?? null)}`;
    let m = fitLook.get(key);
    if (!m) {
      if (!el.offsetWidth) return false; // not laid out yet: measured when it is
      const cs = getComputedStyle(t);
      m = {
        font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
        up: cs.textTransform === "uppercase",
        ls: parseFloat(cs.letterSpacing) || 0,
        // The Tink's own padding and borders, and a button's.
        around: el.offsetWidth - t.clientWidth + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + (card.meta?.textStyle?.bg ? size * 0.8 : 2),
      };
      fitLook.set(key, m);
    }
    fitCtx.font = m.font;
    for (const w of words) need = Math.max(need, fitCtx.measureText(m.up ? w.toUpperCase() : w).width + m.ls * w.length);
    need = Math.ceil(need + m.around);
  }
  // Its width without the fit (read on the Tink itself: a copy would read every field it has).
  wordFit.delete(card.id);
  if (need > effectiveCardWidth(card)) wordFit.set(card.id, need);
  return (wordFit.get(card.id) ?? 0) !== had;
}

function applyCardTextStyle(el: HTMLElement, ts: TextStyle | undefined): void {
  if (!ts) return;
  const css = (k: string, v: string) => el.style.setProperty(k, v);
  if (ts.preset) el.classList.add(`tsp-${ts.preset}`);
  if (ts.bg) el.classList.add(`tsb-${ts.bg}`);
  if (ts.shape) el.classList.add(`tshape-${ts.shape}`);
  // The pill behind the words: its fill, else the chosen colour, with the ink that reads on it.
  const hl = ts.fill ?? ts.color;
  if (hl) {
    css("--ts-hl", hl);
    css("--ts-on", ts.fill && ts.color ? ts.color : inkOn(hl));
  }
  if (ts.fill) css("--tkb-fill", ts.fill);
  if (ts.color || ts.fill) css("--tkb-ink", ts.color ?? inkOn(ts.fill!));
  if (ts.size) el.style.setProperty("--ts-size", `${ts.size}px`);
  if (ts.font && !ts.preset) el.style.setProperty("--ts-font", ts.font === "serif" ? "var(--font-serif)" : ts.font === "mono" ? "var(--font-mono)" : "var(--font-sans)");
  if (ts.weight) el.style.setProperty("--ts-weight", ts.weight === "bold" ? "700" : "400");
  if (ts.italic !== undefined) el.style.setProperty("--ts-style", ts.italic ? "italic" : "normal");
  if (ts.align) el.style.setProperty("--ts-align", ts.align);
  if (ts.color) el.style.setProperty("--text-primary", ts.color);
}

/** The box whose Style choices are open (only while it is selected). */
let boxStyleOpenId: string | null = null;

/** Line, Weight, Corners, Fill: each a row of words (fixed ones, capitalised by the page), the one in use pressed. */
function boxStylePanel(boxId: string, border: BoxBorder, handlers: RenderHandlers): HTMLElement {
  const panel = document.createElement("div");
  panel.className = "box-style";
  panel.innerHTML = Object.entries(BOX_BORDER_CHOICES)
    .map(([k, all]) => `<div class="fw-typo-bar"><span>${k}</span>${all
      .map((v) => `<button type="button" class="ts-btn" data-box-style="${k}:${v}" aria-pressed="${(border[k as keyof BoxBorder] ?? all[0]) === v}">${v}</button>`)
      .join("")}</div>`)
    .join("");
  panel.addEventListener("pointerdown", (e) => e.stopPropagation());
  panel.addEventListener("click", (e) => {
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-box-style]");
    const [k, v] = (b?.dataset.boxStyle ?? "").split(":");
    if (k && b!.getAttribute("aria-pressed") === "false") handlers.onSetBox(boxId, { border: { [k]: v } });
  });
  return panel;
}

const RUNNABLE_CHIP_LABELS: ReadonlyArray<[CardKind, string]> = [
  ["agent", "AI"],
  ["chat", "chat"],
  ["data", "data"],
  ["compute", "compute"],
  ["shell", "sh"],
  ["condition", "check"],
  ["ask", "ask"],
  ["trigger", "timer"],
];

export function renderBoxes(
  container: HTMLElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc, parsed: parsedMap } = state.snapshot;
  const boxesToRender = state.visibleBoxes ?? doc.boxes;
  const keepBoxIds = new Set<string>();
  for (let i = 0; i < boxesToRender.length; i++) keepBoxIds.add(boxesToRender[i].id);

  for (const [id, entry] of mountedBoxes.entries()) {
    if (!keepBoxIds.has(id)) {
      entry.el.remove();
      mountedBoxes.delete(id);
    }
  }

  for (let i = 0; i < boxesToRender.length; i++) {
    const box = boxesToRender[i];
    const isCollapsed = Boolean(box.collapsed);
    const members: Card[] = [];
    if (state.spatialIndex) {
      const mSet = state.spatialIndex.membersByBoxId.get(box.id);
      if (mSet) {
        for (const cid of mSet) {
          const c = state.spatialIndex.cardById.get(cid);
          if (c) members.push(c);
        }
      }
    } else {
      for (let k = 0; k < doc.cards.length; k++) {
        if (doc.cards[k].boxId === box.id) members.push(doc.cards[k]);
      }
    }
    const memberCount = members.length;
    let activeCount = 0;
    let errorCount = 0;
    for (let k = 0; k < members.length; k++) {
      const st = members[k].status;
      if (st === "running" || st === "queued") activeCount++;
      else if (st === "error") errorCount++;
    }
    const statusKind = activeCount > 0 ? "active" : errorCount > 0 ? "error" : "";

    let previewText = "";
    let chipsHtml = "";
    let chipsSig = "";
    if (isCollapsed) {
      if (members.length === 0) {
        previewText = "Empty box";
      } else {
        const sorted = [...members].sort((a, b) => a.y - b.y || a.x - b.x);
        const topTitles = sorted.slice(0, 3).map((m) => {
          const w = faceOf(m).words || parsedMap[m.id]?.title || "Tink";
          return w.length > 26 ? `${w.slice(0, 25).trimEnd()}…` : w;
        });
        previewText = topTitles.join(" · ") + (members.length > 3 ? "…" : "");
        const kindCounts = new Map<CardKind, number>();
        for (let k = 0; k < members.length; k++) {
          const kind = parsedMap[members[k].id]?.kind;
          if (kind && kind !== "idea" && kind !== "result") {
            kindCounts.set(kind, (kindCounts.get(kind) ?? 0) + 1);
          }
        }
        if (kindCounts.size > 0) {
          const parts: string[] = [];
          for (const [k, label] of RUNNABLE_CHIP_LABELS) {
            const n = kindCounts.get(k);
            if (n) parts.push(`${n} ${label}`);
          }
          if (parts.length > 0) {
            chipsSig = parts.join(" · ");
            chipsHtml = `<span class="box-kind-chips">${escapeHtml(chipsSig)}</span>`;
          }
        }
      }
    }

    const isSelected = state.selectedBoxId === box.id;
    const isDropTarget = state.dropTargetBoxId === box.id;
    const boxSourceSide = state.wireSourceId === box.id ? (state.wireSourceSide ?? null) : null;
    const border = cleanBoxBorder(box.border);
    if (!isSelected && boxStyleOpenId === box.id) boxStyleOpenId = null;
    const sig = `${box.title}|${box.color}|${JSON.stringify(border ?? null)}|${memberCount}|${isSelected}|${isDropTarget}|${boxSourceSide ?? ""}|${box.locked}|${isCollapsed ? 1 : 0}|${statusKind}|${previewText}|${chipsSig}`;

    const existing = mountedBoxes.get(box.id);
    // A title being typed is never thrown away by a sync that arrives meanwhile.
    const editing = existing?.el.querySelector(".box-title-input") ?? null;
    if (existing && (existing.sig === sig || editing)) {
      existing.el.style.left = `${box.x}px`;
      existing.el.style.top = `${box.y}px`;
      existing.el.style.width = `${box.w}px`;
      existing.el.style.height = `${box.h}px`;
      continue;
    }

    const el = document.createElement("div");
    el.className = "field-box";
    if (isSelected) el.classList.add("selected");
    if (isCollapsed) el.classList.add("is-collapsed");
    if (box.locked) el.classList.add("is-locked");
    if (isDropTarget) el.classList.add("drop-target");
    el.dataset.boxId = box.id;
    el.dataset.color = box.color || "paper";
    if (border) for (const [k, v] of Object.entries(border)) el.dataset[k] = v;
    if (box.color !== "paper" && (CARD_COLORS as readonly string[]).includes(box.color)) el.style.setProperty("--bx-c", `var(--wash-${box.color}-border)`);
    el.style.left = `${box.x}px`;
    el.style.top = `${box.y}px`;
    el.style.width = `${box.w}px`;
    el.style.height = `${box.h}px`;

    const statusDotHtml = statusKind
      ? `<i class="box-status-dot is-${statusKind}" title="${statusKind === "active" ? `${activeCount} Tink${activeCount === 1 ? "" : "s"} running` : `${errorCount} Tink${errorCount === 1 ? "" : "s"} with error`}"></i>`
      : "";
    const collapseLabel = isCollapsed ? "Expand box" : "Collapse box";

    el.innerHTML = `
      <div class="box-header" data-box-drag="${escapeHtml(box.id)}">
        <button type="button" class="box-ctrl-btn box-collapse-btn" data-box-collapse="${escapeHtml(box.id)}" title="${collapseLabel}" aria-label="${collapseLabel}" aria-expanded="${!isCollapsed}">${isCollapsed ? "▸" : "▾"}</button>
        <span class="box-title">${escapeHtml(box.title || "Box")}</span>
        <span class="box-meta">
          ${statusDotHtml}
          <span>${memberCount} Tink${memberCount === 1 ? "" : "s"}</span>
          <button type="button" class="box-ctrl-btn box-focus-btn" data-box-focus="${escapeHtml(box.id)}" title="Focus into box" aria-label="Focus into box">⤢</button>
        </span>
      </div>
      ${isCollapsed ? `<div class="box-collapsed-body"><span class="box-collapsed-preview">${escapeHtml(previewText)}</span>${chipsHtml}</div>` : ""}
      <div class="resize-handle" data-resize-box="${escapeHtml(box.id)}"></div>
    `;
    const collapseBtn = el.querySelector<HTMLButtonElement>("[data-box-collapse]");
    if (collapseBtn) {
      collapseBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      collapseBtn.addEventListener("dblclick", (e) => e.stopPropagation());
      collapseBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onSetBox(box.id, { collapsed: !isCollapsed });
      });
    }
    const focusBtn = el.querySelector<HTMLButtonElement>("[data-box-focus]");
    if (focusBtn) {
      focusBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      focusBtn.addEventListener("dblclick", (e) => e.stopPropagation());
      focusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onFocusBox?.(box.id);
      });
    }
    appendFourSidePorts(el, box.id, null, boxSourceSide, "Wire the box");

    if (isSelected) {
      // The six colours, shown only while the box is selected.
      const row = document.createElement("div");
      row.className = "box-colors";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", "Box colour");
      row.addEventListener("pointerdown", (e) => e.stopPropagation());
      for (const c of CARD_COLORS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `swatch${(box.color || "paper") === c ? " active" : ""}`;
        b.dataset.color = c;
        b.setAttribute("aria-label", `Colour: ${c}`);
        b.setAttribute("aria-pressed", String((box.color || "paper") === c));
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          if (c !== box.color) handlers.onSetBox(box.id, { color: c });
        });
        row.appendChild(b);
      }
      // Its edge: one quiet button opens the four choices under the colours, over the box's Tinks.
      const styleBtn = document.createElement("button");
      styleBtn.type = "button";
      styleBtn.className = "box-style-btn";
      styleBtn.textContent = "Style";
      const open = (on: boolean) => {
        boxStyleOpenId = on ? box.id : null;
        el.classList.toggle("styling", on);
        styleBtn.setAttribute("aria-expanded", String(on));
      };
      open(boxStyleOpenId === box.id);
      styleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        open(boxStyleOpenId !== box.id);
      });
      row.appendChild(styleBtn);
      if (handlers.onPresentBox) {
        const presentBtn = mkBtn("box-style-btn box-present-btn", "Present", () => handlers.onPresentBox?.(box.id), "Present this box (Shift P)");
        presentBtn.dataset.presentBox = box.id;
        row.appendChild(presentBtn);
      }
      if (handlers.onSaveBoxBlueprint && !(VIEW && __SITE__)) {
        const bpBtn = mkBtn("box-style-btn box-bp-btn", "Blueprint", () => handlers.onSaveBoxBlueprint?.(box.id), "Save this box as a reusable Blueprint");
        bpBtn.dataset.boxBlueprint = box.id;
        row.appendChild(bpBtn);
      }
      el.append(row, boxStylePanel(box.id, border ?? {}, handlers));
    }

    if (existing) {
      existing.el.replaceWith(el);
    } else {
      container.appendChild(el);
    }
    mountedBoxes.set(box.id, { el, sig });
  }
}

function computeTableBudgets(
  card: Card,
  effW: number,
  isExpanded: boolean,
): { cols: number; rows: number } {
  const cols = isExpanded
    ? Math.max(6, Math.min(20, Math.floor((effW - 16) / 76)))
    : card.meta?.userResized
      ? Math.max(3, Math.min(18, Math.floor((effW - 16) / 86)))
      : 3;
  const rows =
    card.meta?.userResizedH && card.h
      ? Math.max(3, Math.min(100, Math.floor((card.h - 78) / 30)))
      : isExpanded
        ? 14
        : 6;
  return { cols, rows };
}

function renderStructuredOutputPreview(
  card: Card,
  effW: number,
  isExpanded: boolean,
  handlers: RenderHandlers,
): HTMLElement | null {
  const val = card.lastOutput;
  if (val === null || val === undefined) return null;

  const box = document.createElement("div");
  box.className = "fw-data-preview";
  const budgets = computeTableBudgets(card, effW, isExpanded);

  // Array of plain objects -> sleek scalable mini-table!
  if (
    Array.isArray(val) &&
    val.length > 0 &&
    typeof val[0] === "object" &&
    val[0] !== null &&
    !Array.isArray(val[0])
  ) {
    // Rows are written by anyone: one that is not an object (null, a number, a string) has no
    // columns, reads as empty in each, and is shown whole as text across the row.
    const rows = val as unknown[];
    const isRow = (r: unknown): r is Record<string, unknown> => typeof r === "object" && r !== null && !Array.isArray(r);
    const cellOf = (r: unknown, c: string): unknown => (isRow(r) ? r[c] : undefined);
    const allCols = Object.keys(rows[0] as Record<string, unknown>);
    const showCols = allCols.slice(0, budgets.cols);
    const showRows = rows.slice(0, budgets.rows);
    const clipped = showRows.length < rows.length || showCols.length < allCols.length;
    const countLabel = clipped
      ? `${showRows.length}/${rows.length} rows · ${showCols.length}/${allCols.length} cols`
      : `${rows.length} row${rows.length === 1 ? "" : "s"} · ${allCols.length} col${allCols.length === 1 ? "" : "s"}`;

    const bar = document.createElement("button");
    bar.type = "button";
    bar.className = "fw-data-bar";
    bar.setAttribute("aria-expanded", String(isExpanded));
    bar.innerHTML = `<span>${countLabel}</span><span>${isExpanded ? "▴" : "▾"}</span>`;
    bar.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onToggleResultExpand(card.id);
    });
    box.appendChild(bar);

    const scrollWrap = document.createElement("div");
    scrollWrap.className = "fw-table-scroll";

    const table = document.createElement("table");
    table.className = "fw-mini-table";
    const thead = document.createElement("thead");
    // A column of numbers reads as numbers: set to the right, in figures of one width. A table's only
    // column stays at the left, under its heading: in a table as wide as the Tink, the right edge is far.
    const isNum = (v: unknown): boolean => typeof v === "number" || (typeof v === "string" && /^\s*[-+]?[$€£]?\d[\d,]*(?:\.\d+)?%?\s*$/.test(v));
    const numCol = new Set(showCols.length < 2 ? [] : showCols.filter((c) => rows.every((r) => { const v = cellOf(r, c); return v === null || v === undefined || v === "" || isNum(v); }) && rows.some((r) => isNum(cellOf(r, c)))));
    thead.innerHTML = `<tr>${showCols.map((c) => `<th${numCol.has(c) ? ' class="num"' : ""}>${escapeHtml(c)}</th>`).join("")}</tr>`;
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const r of showRows) {
      const tr = document.createElement("tr");
      if (!isRow(r)) {
        const text = typeof r === "string" ? r : JSON.stringify(r) ?? String(r);
        tr.innerHTML = `<td colspan="${showCols.length}" title="${escapeHtml(text)}">${escapeHtml(text)}</td>`;
        tbody.appendChild(tr);
        continue;
      }
      tr.innerHTML = showCols
        .map((c) => {
          const cell = r[c];
          const text =
            cell === null || cell === undefined
              ? "—"
              : typeof cell === "object"
                ? JSON.stringify(cell)
                : String(cell);
          return `<td${numCol.has(c) ? ' class="num"' : ""} title="${escapeHtml(text)}">${escapeHtml(text)}</td>`;
        })
        .join("");
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    scrollWrap.appendChild(table);
    box.appendChild(scrollWrap);
    return box;
  }

  // Scalar or plain object or string -> clean compact preview
  let summaryLabel = "output";
  let bodyText = "";
  const itemLimit = card.meta?.userResizedH ? Math.max(8, budgets.rows * 2) : isExpanded ? 20 : 5;
  if (typeof val === "string") {
    summaryLabel = `${val.length} chars`;
    bodyText = val;
  } else if (typeof val === "number" || typeof val === "boolean") {
    summaryLabel = typeof val;
    bodyText = String(val);
  } else if (Array.isArray(val)) {
    summaryLabel = `${val.length} item${val.length === 1 ? "" : "s"}`;
    bodyText = val.slice(0, itemLimit).map((v) => String(v)).join("\n");
  } else if (typeof val === "object") {
    const entries = Object.entries(val as Record<string, unknown>);
    summaryLabel = `${entries.length} field${entries.length === 1 ? "" : "s"}`;
    bodyText = entries
      .slice(0, itemLimit)
      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
      .join("\n");
  }

  if (!bodyText) return null;

  // One number (a sum, a count, an average) is the answer: it is shown as one, large, with nothing to unfold.
  if (typeof val === "number" || typeof val === "boolean") {
    box.classList.add("is-scalar");
    const big = document.createElement("div");
    big.className = "fw-scalar";
    big.textContent = typeof val === "number" ? (Number.isInteger(val) ? val.toLocaleString("en-US") : val.toLocaleString("en-US", { maximumFractionDigits: 4 })) : val ? "yes" : "no";
    box.appendChild(big);
    return box;
  }

  const bar = document.createElement("button");
  bar.type = "button";
  bar.className = "fw-data-bar";
  bar.setAttribute("aria-label", isExpanded ? "Collapse output" : "Expand output");
  bar.innerHTML = `<span>${escapeHtml(summaryLabel)}</span><span>${isExpanded ? "▴" : "▾"}</span>`;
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

const DIRECT_IMAGE_URL_RE = /^https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg|avif)(?:[?#]\S*)?$/i;
const DIRECT_VIDEO_URL_RE = /^https?:\/\/\S+\.(?:mp4|webm|mov|m4v|ogv)(?:[?#]\S*)?$/i;
const DIRECT_AUDIO_URL_RE = /^https?:\/\/\S+\.(?:mp3|wav|m4a|aac|ogg|oga|opus|flac)(?:[?#]\S*)?$/i;
const DIRECT_PDF_LINE_RE = /^https?:\/\/\S+\.pdf(?:[?#]\S*)?$/i;
// The anchored patterns above hold no whitespace, and on text without any they are linear: on a
// line with a space they could only fail, after reading the rest again from each ".png?".
const direct = (re: RegExp, t: string): boolean => !/\s/.test(t) && re.test(t);
// A markdown link, or where a bare web address starts. extractDirectPdfUrls decides ".pdf" by
// hand: the old /\[([^\]]+)\]\((https?:\/\/[^\s)]+\.pdf(?:[?#][^\s)]*)?)\)|(https?:\/\/[^\s)\]>"]+\.pdf(?:[?#][^\s)\]>"]*)?)/gi
// read the rest of the text again from every "[" and every "http://" in a run of them.
const PDF_SCAN_RE = /\[([^\][]+)\]\((https?:\/\/[^\s()]+)\)|https?:\/\//gi;
const ADDRESS_RUN_RE = /[^\s)\]>"]*/y;
const PDF_END_RE = /\.pdf(?:[?#]|$)/i;

export interface EmbedVideoInfo {
  provider: "youtube" | "vimeo" | "loom";
  videoId: string;
  sourceUrl: string;
  embedUrl: string;
  posterUrl: string | null;
  isShort: boolean;
}

/**
 * Parses YouTube, Vimeo, and Loom video URLs into playable embed + poster URLs.
 * Uses the runtime URL's own `u.protocol` so zero hardcoded third-party `https://` literals
 * appear in the static browser bundle (satisfying build-site.mjs origin guards).
 */
export function parseEmbedVideoUrl(rawUrl: string): EmbedVideoInfo | null {
  const trimmed = (rawUrl || "").trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(?:www|m|music)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);

  // 1. YouTube (youtube.com/watch?v=, youtu.be/, youtube.com/shorts/, youtube.com/embed/, /live/)
  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    let id = "";
    let isShort = false;
    if (host === "youtu.be") {
      id = parts[0] || "";
    } else if (parts[0] === "watch") {
      id = u.searchParams.get("v") || "";
    } else if (
      (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live" || parts[0] === "v") &&
      parts[1]
    ) {
      id = parts[1];
      isShort = parts[0] === "shorts";
    }
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
      const safeId = encodeURIComponent(id);
      const locOrigin =
        typeof window !== "undefined" &&
        window.location &&
        /^https?:\/\/(?!127\.0\.0\.1\b)[a-z0-9.-]+(?::\d+)?$/i.test(window.location.origin)
          ? `&origin=${encodeURIComponent(window.location.origin)}`
          : "";
      return {
        provider: "youtube",
        videoId: id,
        sourceUrl: trimmed,
        embedUrl: `${u.protocol}//www.youtube.com/embed/${safeId}?autoplay=1&playsinline=1&rel=0&enablejsapi=1${locOrigin}`,
        posterUrl: `${u.protocol}//i.ytimg.com/vi/${safeId}/hqdefault.jpg`,
        isShort,
      };
    }
  }

  // 2. Vimeo (vimeo.com/123456, player.vimeo.com/video/123456)
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = parts[0] === "video" ? parts[1] || "" : parts[parts.length - 1] || "";
    if (/^\d{5,15}$/.test(id)) {
      return {
        provider: "vimeo",
        videoId: id,
        sourceUrl: trimmed,
        embedUrl: `${u.protocol}//player.vimeo.com/video/${id}?autoplay=1`,
        posterUrl: null,
        isShort: false,
      };
    }
  }

  // 3. Loom (loom.com/share/<id>, loom.com/embed/<id>)
  if (host === "loom.com") {
    if ((parts[0] === "share" || parts[0] === "embed") && parts[1] && /^[a-f0-9]{16,64}$/i.test(parts[1])) {
      const id = parts[1];
      return {
        provider: "loom",
        videoId: id,
        sourceUrl: trimmed,
        embedUrl: `${u.protocol}//www.loom.com/embed/${id}?autoplay=1`,
        posterUrl: null,
        isShort: false,
      };
    }
  }

  return null;
}

function extractDirectUrls(text: string, re: RegExp, deny?: RegExp): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (direct(re, t) && (!deny || !deny.test(t))) out.push(t);
  }
  return out;
}
export const extractDirectImageUrls = (text: string): string[] =>
  extractDirectUrls(text, DIRECT_IMAGE_URL_RE, /\/wiki\/(?:File|Image|Special):/i);
export const extractDirectVideoUrls = (text: string): string[] => extractDirectUrls(text, DIRECT_VIDEO_URL_RE);
export const extractDirectAudioUrls = (text: string): string[] => extractDirectUrls(text, DIRECT_AUDIO_URL_RE);

/** A stranger's Tink (copied, not adopted): the web pictures, clips and sounds in its text. Drawing
 *  them would call the stranger's server, so they stay links until the person adopts the Tink. */
function strangerMedia(card: Card): string[] {
  const t = card.text;
  return isStrangers(card) ? extractDirectImageUrls(t).concat(extractDirectVideoUrls(t), extractDirectAudioUrls(t)).filter((u) => isStrangers(card, u) && !(theirsHere() && new URL(u, location.href).host === location.host)) : [];
}
/** A collaborator's page: the thought is someone else's. Its Tinks are its owner's (no Adopt line), and its pictures on
 *  this site are drawn as its readers see them. */
const theirsHere = () => __SITE__ && !!LIVE && liveInfo.role === "collab";

// The shared view keeps its own rules (its policy refuses other sites). A picture of this site's own
// docs (/docs/…) calls no stranger's server.
const isStrangers = (card: Card, u?: string) => !VIEW && card.author === "imported" && !card.adoptedHash && !(__SITE__ && u && ownDocs(u));
function ownDocs(u: string): boolean {
  try {
    const x = new URL(u);
    return x.origin === location.origin && x.pathname.startsWith("/docs/");
  } catch {
    return false;
  }
}

function plainLink(u: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.className = "card-inline-link";
  a.href = a.textContent = a.dataset.openUrl = u;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

/** A tinking.app address on its own: a Tink (/@h/<thought>/<card>, ?tink=, #view=), a thought, a person or a collection. */
export type TinkingAddress = { url: string; h: string; f?: string; c?: string; col?: string };
export type TinkFace = { kind: string; words: string; line: string; textStyle?: TextStyle; mediaUrl?: string };
export function tinkingAddress(line: string): TinkingAddress | null {
  try {
    const u = new URL(line);
    if (!/^((www|view)\.)?tinking\.app$/.test(u.hostname) && u.host !== globalThis.location?.host) return null;
    const m = /^\/@([a-z0-9][a-z0-9-]{1,30})(?:\/([\w-]{1,80})(?:\/([^/]+))?)?\/?$/.exec(u.pathname) ?? /^#view=@([a-z0-9][a-z0-9-]{1,30})\/([\w-]{1,80})/.exec(u.hash);
    if (!m) return null;
    const [, h, f, c] = m;
    const tink = c ? decodeURIComponent(c) : u.searchParams.get("tink") ?? /[&#]tink=([\w.:-]+)/.exec(u.hash)?.[1];
    if (f === "followers" || f === "following" || (tink && !/^[\w.:-]{1,80}$/.test(tink))) return null;
    if (f === "collections") return tink ? { url: line, h: h!, col: tink } : null;
    return { url: line, h: h!, ...(f ? { f } : {}), ...(tink ? { c: tink } : {}) };
  } catch {
    return null;
  }
}

/** A Tinking link drawn as what it points at: the Tink's face (its picture, or its words in its own style), then whose. */
function tinkFaceSegment(url: string, f: TinkFace, handlers: RenderHandlers): HTMLElement {
  const a = document.createElement("a");
  a.className = "tk-lf";
  a.href = url;
  a.innerHTML = `${f.mediaUrl ? `<img alt="" src="${escapeHtml(f.mediaUrl)}">` : ""}<b>${escapeHtml(f.words)}</b><small>${escapeHtml(f.line)}</small>`;
  applyCardTextStyle(a, f.textStyle);
  a.addEventListener("pointerdown", (e) => e.stopPropagation());
  a.addEventListener("click", (e) => (e.preventDefault(), e.stopPropagation(), handlers.onOpenLink(url)));
  return a;
}

function parseClientRichLinkFallback(rawLine: string): UnfurledLink | null {
  const trimmed = (rawLine || "").trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null;
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(?:www|m|mobile|old)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const mk = (
    kind: UnfurledLink["kind"],
    title: string,
    extra: Partial<UnfurledLink> = {},
    description = "",
    domain = host,
  ): UnfurledLink => ({ url: trimmed, domain, title, description, kind, fetchedAt: "", ...extra });

  if ((host === "x.com" || host === "twitter.com") && parts[1] === "status" && parts[2]) {
    return mk("social", `Post by @${parts[0]}`, { social: { platform: "x", authorName: parts[0]!, authorHandle: `@${parts[0]}`, text: "" } }, trimmed);
  }
  if (host === "bsky.app" && parts[0] === "profile" && parts[2] === "post" && parts[3]) {
    return mk("social", `Post by @${parts[1]}`, { social: { platform: "bluesky", authorName: parts[1]!, authorHandle: `@${parts[1]}`, text: "" } }, trimmed);
  }
  if ((host === "reddit.com" || host === "redd.it") && (parts.includes("comments") || host === "redd.it")) {
    const sub = parts[0] === "r" && parts[1] ? `r/${parts[1]}` : "Reddit";
    return mk("social", `${sub} discussion`, { social: { platform: "reddit", authorName: sub, text: parts[4]?.replace(/_/g, " ") || "" } }, trimmed);
  }
  if (host.endsWith("tiktok.com") && (parts.includes("video") || parts[0]?.startsWith("@"))) {
    const handle = parts[0]?.startsWith("@") ? parts[0] : "@tiktok";
    return mk("social", `TikTok by ${handle}`, { social: { platform: "tiktok", authorName: handle.replace(/^@/, ""), authorHandle: handle, text: "" } }, trimmed);
  }
  if (host === "instagram.com" && (parts[0] === "p" || parts[0] === "reel" || parts[0] === "reels") && parts[1]) {
    return mk("social", `Instagram ${parts[0] === "p" ? "p" : "Reel"}`, { social: { platform: "instagram", authorName: "Instagram", text: "" } }, trimmed);
  }
  if (host === "arxiv.org" && (parts[0] === "abs" || parts[0] === "html") && parts[1]) {
    const id = parts.slice(1).join("/").replace(/\.pdf$/i, "");
    return mk("citation", `arXiv:${id}`, {
      citation: {
        source: "arxiv", identifier: `arXiv:${id}`, title: `arXiv:${id}`, authors: [], venue: "arXiv",
        pdfUrl: `${u.protocol}//arxiv.org/pdf/${id}.pdf`,
        apa: `arXiv:${id}. ${trimmed}`,
        bibtex: `@misc{arxiv_${id.replace(/[^a-zA-Z0-9]/g, "_")},\n  eprint = {${id}},\n  archivePrefix = {arXiv},\n  url = {${trimmed}}\n}`,
      },
    });
  }
  if ((host === "doi.org" || host === "dx.doi.org") && /^10\.\d{4,9}\/\S+/i.test(decodeURIComponent(u.pathname.slice(1)))) {
    const doi = decodeURIComponent(u.pathname.slice(1));
    return mk("citation", `DOI ${doi}`, {
      citation: {
        source: "doi", identifier: doi, title: `DOI: ${doi}`, authors: [], apa: trimmed,
        bibtex: `@article{doi_${doi.replace(/[^a-zA-Z0-9]/g, "_")},\n  doi = {${doi}},\n  url = {${trimmed}}\n}`,
      },
    });
  }
  if (host === "pubmed.ncbi.nlm.nih.gov" && /^\d+$/.test(parts[0] || "")) {
    const pmid = parts[0]!;
    return mk("citation", `PubMed PMID:${pmid}`, {
      citation: {
        source: "pubmed", identifier: `PMID:${pmid}`, title: `PubMed Paper (PMID: ${pmid})`, authors: [], venue: "PubMed",
        apa: `PMID: ${pmid}. ${trimmed}`,
        bibtex: `@article{pmid_${pmid},\n  note = {PMID: ${pmid}},\n  url = {${trimmed}}\n}`,
      },
    });
  }
  if (host === "github.com" && parts.length >= 2) {
    const repoFull = `${parts[0]!}/${parts[1]!.replace(/\.git$/i, "")}`;
    if ((parts[2] === "pull" || parts[2] === "issues") && /^\d+$/.test(parts[3] || "")) {
      const num = Number(parts[3]);
      return mk("github", `${repoFull}#${num}`, { github: { kind: parts[2] === "pull" ? "pr" : "issue", repo: repoFull, title: `${repoFull} #${num}`, number: num } });
    }
    if (parts[2] === "blob" && parts.length >= 5) {
      const fp = parts.slice(4).join("/");
      const lm = u.hash.match(/^#L(\d+)(?:-L?(\d+))?$/i);
      const lineStart = lm ? Number(lm[1]) : undefined;
      return mk("github", fp, { github: { kind: "blob", repo: repoFull, title: fp, filePath: fp, lineStart, lineEnd: lm && lm[2] ? Number(lm[2]) : lineStart } }, repoFull);
    }
    if (parts.length === 2) return mk("github", repoFull, { github: { kind: "repo", repo: repoFull, title: repoFull } });
  }
  const audEmbed = buildAudioEmbedSrc(trimmed);
  if (audEmbed) return mk("embed_audio", audEmbed.provider);
  const mapInfo = parseClientMapUrl(trimmed);
  if (mapInfo) return mk("map", mapInfo.label, { map: mapInfo });
  if (host === "icloud.com" && parts[0] === "notes" && parts[1]) {
    return mk("apple_note", "Shared Apple Note", { appleNote: { title: "Shared Apple Note", folder: "iCloud Shared", sharedUrl: trimmed } }, "Shared iCloud Apple Note", "icloud.com");
  }
  const gdoc = parseGoogleWorkspaceDocUrl(trimmed);
  if (gdoc) return mk("webpage", gdoc.kind === "slides" ? "Google Slides" : gdoc.kind === "sheets" ? "Google Sheets" : "Google Doc");
  return null;
}

/** A trimmed `/portal name` or map line. Linear forms of `\s+[a-zA-Z0-9_ -]+$` and `\s*.+$`, which
 *  read the same on a trimmed line. */
export const isPortalOrMapLine = (t: string): boolean =>
  /^\/(?:portal|board|field|doorway)(?=(\s+))\1(?:@[a-zA-Z0-9][a-zA-Z0-9-]{1,30}\/)?[a-zA-Z0-9_ -]+$/i.test(t) || /^(?:📍|geo:|\/(?:map|location|place|geo)\b)\s*\S.*$/i.test(t);

export type BrowserViewportMode = "desktop" | "mobile" | "tablet";
export interface BrowserCardSpec {
  url: string;
  vp: BrowserViewportMode;
}

export function normalizeBrowserUrl(raw: string): string {
  const s = (raw || "").trim().replace(/^[<"']+|[>"']+$/g, "").trim();
  if (!s) return "";
  if (/^(?:javascript|data|vbscript|file|blob):/i.test(s)) return "";
  let candidate = s.startsWith("//") ? `https:${s}` : s;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(candidate)) {
      candidate = `http://${candidate}`;
    } else if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]|$)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return "";
    }
  }
  try {
    const u = new URL(candidate);
    if (u.protocol === "https:") return u.toString();
    if (u.protocol === "http:" && /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(u.hostname)) return u.toString();
    if (!__SITE__ && u.protocol === "http:") return u.toString();
    return "";
  } catch {
    return "";
  }
}

export function extractBrowserCardSpec(text: string): BrowserCardSpec | null {
  const first = (text || "").trimStart().split(/\r?\n/)[0]?.trim() || "";
  const m = first.match(/^\/(?:browser|preview|site|iframe)(?:\s+\[([^\]]*)\])?(?:\s+(.*))?$/i);
  if (!m) return null;
  const opts = (m[1] || "").toLowerCase();
  const vp: BrowserViewportMode = opts.includes("mobile") ? "mobile" : opts.includes("tablet") ? "tablet" : "desktop";
  const rest = (m[2] || "").trim();
  const secondLine = (text || "").trimStart().split(/\r?\n/)[1]?.trim() || "";
  const url = normalizeBrowserUrl(rest) || normalizeBrowserUrl(secondLine);
  return { url, vp };
}

interface BrowserCardController {
  getUrl: () => string;
  isBlocked: () => boolean;
  sync: (card: Card, spec: BrowserCardSpec, isFocused: boolean) => void;
}

const browserHistories = new Map<string, { stack: string[]; idx: number }>();
const panLockedBrowserCards = new Set<string>();
const browserControllers = new WeakMap<HTMLElement, BrowserCardController>();
const MAX_LIVE_BROWSER_MOBILE = 1;
const MAX_LIVE_BROWSER_DESKTOP = 4;
const liveBrowserLru = new Map<string, { park: () => void; isFocused: () => boolean }>();
let browserKeyBound = false;
let browserVisBound = false;

const isMobileBrowserEnv = (): boolean =>
  typeof window !== "undefined" &&
  (window.matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 1 && window.innerWidth <= 900));

function ensureBrowserLifecycleHooks(): void {
  if (browserVisBound || typeof document === "undefined") return;
  browserVisBound = true;
  const parkMobile = () => {
    if (!isMobileBrowserEnv()) return;
    for (const [id, entry] of Array.from(liveBrowserLru.entries())) {
      if (entry.isFocused()) continue;
      liveBrowserLru.delete(id);
      try {
        entry.park();
      } catch {
        // ignore
      }
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) parkMobile();
  });
  window.addEventListener("pagehide", parkMobile);
}

function claimLiveBrowserSlot(cardId: string, entry: { park: () => void; isFocused: () => boolean }): void {
  ensureBrowserLifecycleHooks();
  liveBrowserLru.delete(cardId);
  liveBrowserLru.set(cardId, entry);
  const cap = isMobileBrowserEnv() ? MAX_LIVE_BROWSER_MOBILE : MAX_LIVE_BROWSER_DESKTOP;
  while (liveBrowserLru.size > cap) {
    let victimId: string | null = null;
    for (const [id, item] of liveBrowserLru.entries()) {
      if (id === cardId) continue;
      if (!item.isFocused()) {
        victimId = id;
        break;
      }
    }
    if (!victimId) {
      for (const id of liveBrowserLru.keys()) {
        if (id !== cardId) {
          victimId = id;
          break;
        }
      }
    }
    if (!victimId) break;
    const victim = liveBrowserLru.get(victimId);
    liveBrowserLru.delete(victimId);
    try {
      victim?.park();
    } catch {
      // ignore
    }
  }
}

function scrubBrowserIframesIn(root: ParentNode): void {
  for (const f of root.querySelectorAll("iframe")) {
    try {
      f.src = "about:blank";
    } catch {
      // ignore
    }
    f.remove();
  }
}

function ensureBrowserKeyShortcut(): void {
  if (browserKeyBound || typeof document === "undefined") return;
  browserKeyBound = true;
  document.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "l") return;
    const focused = document.querySelector<HTMLElement>(".field-card.is-browser-card.focused-card");
    const targetCard =
      focused ||
      (() => {
        const ae = document.activeElement as HTMLElement | null;
        if (ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName) && !ae.closest(".is-browser-card")) return null;
        const sels = document.querySelectorAll<HTMLElement>(".field-card.is-browser-card.selected");
        return sels.length === 1 ? sels[0]! : null;
      })();
    const urlInp = targetCard?.querySelector<HTMLInputElement>(".fw-browser-url");
    if (!urlInp) return;
    e.preventDefault();
    urlInp.focus();
    urlInp.select();
  });
}

function browserShotUrl(cardId: string, url: string, vp: BrowserViewportMode): string | null {
  if (!url) return null;
  let h = 0x811c9dc5;
  const s = `${vp}|${url}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  const u = (h >>> 0).toString(16);
  const enc = encodeURIComponent;
  if (__SITE__) {
    if (!/^https:\/\//i.test(url)) return null;
    if (LIVE) return `/api/live/${enc(LIVE.h)}/${enc(LIVE.s)}/browser-shot/${enc(cardId)}?vp=${vp}&u=${u}`;
    if (VIEW) {
      const k = viewKey();
      return `/api/f/${enc(VIEW.h)}/${enc(VIEW.s)}/browser-shot/${enc(cardId)}?vp=${vp}&u=${u}${k ? `&k=${enc(k)}` : ""}`;
    }
    return null;
  }
  if (typeof location !== "undefined" && /^https?:$/i.test(location.protocol) && /^https?:\/\//i.test(url)) {
    return `/api/browser-shot?url=${enc(url)}&vp=${vp}&u=${u}`;
  }
  return null;
}

function renderBrowserCardSegment(
  card: Card,
  spec: BrowserCardSpec,
  handlers: RenderHandlers,
  isFocused: boolean,
  cardEl: HTMLElement,
): HTMLElement {
  ensureBrowserKeyShortcut();
  const wrap = document.createElement("div");
  wrap.className = "fw-media is-resizable-doc";
  const root = document.createElement("div");
  root.className = "fw-browser-card";

  let curCard = card;
  let hist = browserHistories.get(card.id);
  if (!hist) {
    hist = { stack: spec.url ? [spec.url] : [], idx: spec.url ? 0 : -1 };
    browserHistories.set(card.id, hist);
  } else if (spec.url && hist.stack[hist.idx] !== spec.url) {
    hist.stack = hist.stack.slice(0, hist.idx + 1);
    hist.stack.push(spec.url);
    hist.idx = hist.stack.length - 1;
  }

  let currentUrl = spec.url;
  let currentVp: BrowserViewportMode = spec.vp;
  let lastSyncedVp: BrowserViewportMode = spec.vp;
  const blockedStranger = Boolean(__SITE__ && isStrangers(card));

  const bar = document.createElement("div");
  bar.className = "fw-browser-bar";
  bar.dataset.cardDrag = card.id;

  const mkBarBtn = (label: string, title: string, extraCls = ""): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `fw-browser-btn${extraCls ? ` ${extraCls}` : ""}`;
    b.textContent = label;
    b.title = title;
    b.setAttribute("aria-label", title);
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    return b;
  };

  const backBtn = mkBarBtn("‹", "Back");
  const fwdBtn = mkBarBtn("›", "Forward");
  const reloadBtn = mkBarBtn("↻", "Reload page");

  const urlInput = document.createElement("input");
  urlInput.type = "text";
  urlInput.inputMode = "url";
  urlInput.spellcheck = false;
  urlInput.autocomplete = "off";
  urlInput.className = "fw-browser-url";
  urlInput.placeholder = "Enter a web address or localhost:3000";
  urlInput.value = currentUrl;
  urlInput.setAttribute("aria-label", "Browser address (Cmd/Ctrl+L)");
  urlInput.addEventListener("pointerdown", (e) => e.stopPropagation());
  urlInput.addEventListener("focus", () => {
    urlInput.select();
    urlInput.addEventListener("mouseup", (ev) => ev.preventDefault(), { once: true });
  });

  const lockBtn = mkBarBtn("Lock", "Lock page surface to pan Field over it", "fw-browser-lock-btn");
  const parkBtn = mkBarBtn("Unload", "Unload live page to save memory", "fw-browser-park-btn hidden");
  const vpBtn = mkBarBtn("", "Switch viewport (Desktop / Mobile 390 / Tablet)", "fw-browser-vp-btn");
  const vpLabels: Record<BrowserViewportMode, string> = { desktop: "Desktop", mobile: "Mobile 390", tablet: "Tablet" };
  const updateVpBtn = () => {
    vpBtn.textContent = vpLabels[currentVp];
    vpBtn.classList.toggle("active", currentVp !== "desktop");
    vpBtn.setAttribute("aria-label", `Viewport: ${vpLabels[currentVp]}. Click to switch`);
  };
  updateVpBtn();

  const focusBtn = mkBarBtn("", "", "fw-browser-focus-btn");
  const updateFocusBtn = (focused: boolean) => {
    focusBtn.textContent = focused ? "×" : "⤢";
    focusBtn.title = focused ? "Exit fullscreen (Esc)" : "Fullscreen browser";
    focusBtn.setAttribute("aria-label", focusBtn.title);
  };
  updateFocusBtn(isFocused);

  const openBtn = mkBarBtn("↗", "Open in new tab");
  bar.append(backBtn, fwdBtn, reloadBtn, urlInput, lockBtn, parkBtn, vpBtn, focusBtn, openBtn);
  root.appendChild(bar);

  const stage = document.createElement("div");
  stage.className = "fw-browser-stage";
  stage.dataset.vp = currentVp;

  const foot = document.createElement("div");
  foot.className = "fw-browser-foot";
  foot.dataset.cardDrag = card.id;
  const footHint = document.createElement("span");
  const footActions = document.createElement("span");
  footActions.className = "fw-browser-foot-actions";
  const copyUrlBtn = mkBtn("fw-browser-foot-btn", "Copy URL", () => {
    if (currentUrl) void copyTextToClipboard(currentUrl).then(() => flashBtnLabel(copyUrlBtn, "Copied ✓", 1300));
  }, undefined, true);
  const footOpenBtn = mkBtn("fw-browser-foot-btn", "Open ↗", () => {
    if (currentUrl) handlers.onOpenLink(currentUrl);
  }, undefined, true);
  footActions.append(copyUrlBtn, footOpenBtn);
  foot.append(footHint, footActions);

  let loadTimer: number | null = null;
  let isLoading = false;
  let isLiveMounted = false;
  let shieldPillEl: HTMLSpanElement | null = null;
  const syncFooter = () => {
    const show = Boolean(currentUrl && !blockedStranger);
    foot.classList.toggle("hidden", !show);
    if (!show) return;
    const isMixedLocal =
      typeof window !== "undefined" && window.location.protocol === "https:" && /^http:\/\//i.test(currentUrl);
    footHint.textContent = isLoading
      ? "Loading…"
      : !isLiveMounted
        ? isMobileBrowserEnv()
          ? "Snapshot · Tap page to browse live"
          : "Snapshot · Click page to browse live"
        : isMixedLocal
          ? "Safari blocks local http:// in https://"
          : panLockedBrowserCards.has(curCard.id)
            ? "Pan-locked · Click Locked to browse"
            : "Scroll stays in page · Drag bar to move";
  };
  const syncLockState = () => {
    const locked = panLockedBrowserCards.has(curCard.id);
    cardEl.classList.toggle("is-pan-locked", locked);
    lockBtn.textContent = locked ? "Locked" : "Lock";
    lockBtn.classList.toggle("active", locked);
    lockBtn.title = locked
      ? "Browser locked for Field panning — click to interact & scroll page"
      : "Lock page surface to pan Field over it";
    lockBtn.setAttribute("aria-label", lockBtn.title);
    lockBtn.setAttribute("aria-pressed", String(locked));
    if (shieldPillEl) {
      shieldPillEl.textContent = locked ? "Pan-locked · Click Locked to browse" : "Tap to browse";
    }
    syncFooter();
  };
  const setLoading = (on: boolean) => {
    isLoading = on;
    bar.classList.toggle("loading", on);
    if (loadTimer !== null) {
      window.clearTimeout(loadTimer);
      loadTimer = null;
    }
    if (on) loadTimer = window.setTimeout(() => setLoading(false), 12000);
    syncFooter();
  };

  const syncNavButtons = () => {
    backBtn.disabled = hist!.idx <= 0;
    fwdBtn.disabled = hist!.idx < 0 || hist!.idx >= hist!.stack.length - 1;
    reloadBtn.disabled = !currentUrl || blockedStranger;
    openBtn.disabled = !currentUrl;
  };

  let iframeEl: HTMLIFrameElement | null = null;
  let stageObserver: IntersectionObserver | null = null;
  const disconnectObserver = () => {
    if (stageObserver) {
      stageObserver.disconnect();
      stageObserver = null;
    }
  };
  const scrubIframe = () => {
    if (iframeEl) {
      try {
        iframeEl.src = "about:blank";
      } catch {
        // ignore
      }
      iframeEl.remove();
      iframeEl = null;
    }
    isLiveMounted = false;
    cardEl.classList.remove("is-browser-live");
    liveBrowserLru.delete(curCard.id);
    parkBtn.classList.add("hidden");
    setLoading(false);
  };
  const wakeFromUserTap = () => {
    panLockedBrowserCards.delete(curCard.id);
    handlers.onActivateBrowserCard?.(curCard);
    mountLiveIframe();
    syncLockState();
  };
  const parkStage = () => {
    disconnectObserver();
    scrubIframe();
    stage.replaceChildren();
    if (!currentUrl || blockedStranger) return;
    let hostLabel = currentUrl;
    try {
      hostLabel = new URL(currentUrl).hostname.replace(/^www\./i, "") || currentUrl;
    } catch {
      // keep raw
    }
    const facade = document.createElement("div");
    facade.className = "fw-browser-facade";
    facade.title = "Click to load live interactive page";
    const shotUrl = browserShotUrl(curCard.id, currentUrl, currentVp);
    if (shotUrl) {
      const shotImg = document.createElement("img");
      shotImg.className = "fw-browser-shot";
      shotImg.alt = "";
      shotImg.loading = "lazy";
      shotImg.decoding = "async";
      shotImg.draggable = false;
      let retries = 0;
      shotImg.addEventListener("load", () => {
        if (shotImg.naturalWidth > 1) facade.classList.add("has-shot");
      });
      shotImg.addEventListener("error", () => {
        if (retries < 2 && facade.isConnected && shotImg.getAttribute("src")) {
          const delay = retries === 0 ? 3500 : 9000;
          retries++;
          window.setTimeout(() => {
            if (!facade.isConnected) return;
            shotImg.src = `${shotUrl}&r=${retries}&t=${Date.now()}`;
          }, delay);
        }
      });
      shotImg.dataset.shotSrc = shotUrl;
      shotImg.src = shotUrl;
      facade.appendChild(shotImg);
    }
    const fallback = document.createElement("div");
    fallback.className = "fw-browser-facade-fallback";
    const h = document.createElement("div");
    h.className = "fw-browser-facade-host";
    h.textContent = hostLabel;
    const code = document.createElement("code");
    code.className = "fw-browser-facade-url";
    code.textContent = currentUrl.length > 90 ? `${currentUrl.slice(0, 87)}…` : currentUrl;
    fallback.append(h, code);
    const actions = document.createElement("div");
    actions.className = "fw-browser-facade-actions";
    const wakeBtn = document.createElement("button");
    wakeBtn.type = "button";
    wakeBtn.className = "fw-browser-wake-btn";
    wakeBtn.textContent = "▶ Live page";
    wakeBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    wakeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      wakeFromUserTap();
    });
    const fullBtn = document.createElement("button");
    fullBtn.type = "button";
    fullBtn.className = "fw-browser-full-btn";
    fullBtn.textContent = "⤢ Full";
    fullBtn.title = "Open full-screen browser";
    fullBtn.setAttribute("aria-label", "Open full-screen browser");
    fullBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    fullBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onToggleBrowserFocus?.(curCard);
    });
    const extBtn = document.createElement("button");
    extBtn.type = "button";
    extBtn.className = "fw-browser-ext-btn";
    extBtn.textContent = "↗";
    extBtn.title = "Open in new tab";
    extBtn.setAttribute("aria-label", "Open in new tab");
    extBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    extBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (currentUrl) handlers.onOpenLink(currentUrl);
    });
    actions.append(wakeBtn, fullBtn, extBtn);
    // Tap/click anywhere on the screenshot facade wakes the live iframe without blocking Field pan/pinch/long-press.
    facade.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target as HTMLElement | null)?.closest("button, a, input")) return;
      const pid = e.pointerId, sx = e.clientX, sy = e.clientY, st = performance.now();
      let bad = false;
      const cleanup = () => {
        window.removeEventListener("pointerdown", onDown, true);
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", onUp, true);
        window.removeEventListener("pointercancel", onCancel, true);
      };
      const onDown = (ev: PointerEvent) => { if (ev.pointerId !== pid) bad = true; };
      const onMove = (ev: PointerEvent) => { if (ev.pointerId === pid && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 9) bad = true; };
      const onCancel = (ev: PointerEvent) => { if (ev.pointerId === pid) cleanup(); };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pid) return;
        cleanup();
        if (!bad && Math.hypot(ev.clientX - sx, ev.clientY - sy) <= 9 && performance.now() - st <= 480 && facade.isConnected) {
          wakeFromUserTap();
        }
      };
      window.addEventListener("pointerdown", onDown, true);
      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onCancel, true);
    });
    facade.append(fallback, actions);
    stage.appendChild(facade);
    syncFooter();
  };
  const mountLiveIframe = () => {
    if (!currentUrl || blockedStranger) return;
    disconnectObserver();
    scrubIframe();
    stage.replaceChildren();
    claimLiveBrowserSlot(curCard.id, {
      park: () => parkStage(),
      isFocused: () => cardEl.classList.contains("focused-card"),
    });
    const iframe = document.createElement("iframe");
    iframe.className = "fw-browser-iframe";
    iframe.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads",
    );
    iframe.setAttribute("allow", "local-network-access; clipboard-read; clipboard-write; fullscreen");
    iframe.setAttribute("referrerpolicy", "no-referrer");
    iframe.title = currentUrl;
    const done = () => {
      if (iframeEl === iframe) setLoading(false);
    };
    iframe.addEventListener("load", done);
    iframe.addEventListener("error", done);
    isLiveMounted = true;
    cardEl.classList.add("is-browser-live");
    parkBtn.classList.remove("hidden");
    setLoading(true);
    iframe.src = currentUrl;
    const shield = document.createElement("div");
    shield.className = "fw-browser-shield";
    shield.title = "Click to select & interact";
    const pill = document.createElement("span");
    pill.className = "fw-browser-shield-pill";
    pill.textContent = panLockedBrowserCards.has(curCard.id) ? "Pan-locked · Click Locked to browse" : "Tap to browse";
    shield.appendChild(pill);
    shieldPillEl = pill;
    iframeEl = iframe;
    stage.append(iframe, shield);
    syncFooter();

    if (isMobileBrowserEnv() && typeof IntersectionObserver !== "undefined") {
      let seenOnScreen = false;
      stageObserver = new IntersectionObserver((entries) => {
        if (!stage.isConnected) {
          disconnectObserver();
          return;
        }
        const hit = Boolean(entries[entries.length - 1]?.isIntersecting);
        if (hit) {
          seenOnScreen = true;
        } else if (seenOnScreen && isLiveMounted && !cardEl.classList.contains("focused-card")) {
          parkStage();
        }
      });
      stageObserver.observe(stage);
    }

    const checkedUrl = currentUrl;
    const shotUrl = browserShotUrl(curCard.id, checkedUrl, currentVp);
    if (shotUrl) {
      const hostName = (() => {
        try {
          return new URL(checkedUrl).hostname.toLowerCase();
        } catch {
          return "";
        }
      })();
      const viewBlocked = Boolean(
        __SITE__ &&
          VIEW &&
          !/^(?:(?:www\.)?youtube(?:-nocookie)?\.com|open\.spotify\.com|w\.soundcloud\.com|embed\.podcasts\.apple\.com|www\.openstreetmap\.org|player\.vimeo\.com|www\.loom\.com)$/.test(
            hostName,
          ),
      );
      const metaUrl = `${shotUrl}&meta=1${__SITE__ ? `&target=${encodeURIComponent(checkedUrl)}` : ""}${viewBlocked ? "&reader=1" : ""}`;
      void fetch(metaUrl, { credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : null))
        .then((meta) => {
          if (!meta || !meta.ok || (meta.frameable !== false && !viewBlocked)) return;
          if (!isLiveMounted || currentUrl !== checkedUrl || !stage.isConnected) return;
          return rarePart().then((rare) => {
            if (!isLiveMounted || currentUrl !== checkedUrl || !stage.isConnected) return;
            if (iframeEl === iframe) {
              try {
                iframe.src = "about:blank";
              } catch {
                // ignore
              }
              iframe.remove();
              iframeEl = null;
            }
            setLoading(false);
            const readerEl = rare.buildBrowserReaderDom({
              meta,
              shotUrl,
              onNavigate: (nextUrl) => navigateTo(nextUrl, true),
              onOpenExt: (u) => handlers.onOpenLink(u),
            });
            stage.insertBefore(readerEl, shield);
          });
        })
        .catch(() => {});
    }
  };
  const mountStage = (forceLive = false) => {
    disconnectObserver();
    scrubIframe();
    stage.replaceChildren();
    if (blockedStranger) {
      const msg = document.createElement("div");
      msg.className = "fw-browser-empty";
      msg.innerHTML = `<span>Adopt this Tink to load external pages.</span>${currentUrl ? `<code>${escapeHtml(currentUrl)}</code>` : ""}`;
      stage.appendChild(msg);
      return;
    }
    if (!currentUrl) {
      const msg = document.createElement("div");
      msg.className = "fw-browser-empty";
      msg.innerHTML = `<span>Enter any web address above and press Enter</span><code>localhost:3000</code>`;
      stage.appendChild(msg);
      return;
    }
    if (forceLive || isFocused) {
      mountLiveIframe();
      return;
    }
    if (isMobileBrowserEnv()) {
      parkStage();
      return;
    }
    // Desktop: auto-mount up to MAX_LIVE_BROWSER_DESKTOP live frames; extra frames stay parked until clicked or scrolled into a free slot.
    if (liveBrowserLru.size < MAX_LIVE_BROWSER_DESKTOP) {
      mountLiveIframe();
      return;
    }
    parkStage();
    if (typeof IntersectionObserver !== "undefined") {
      stageObserver = new IntersectionObserver(
        (entries) => {
          if (!stage.isConnected) {
            disconnectObserver();
            return;
          }
          if (entries[entries.length - 1]?.isIntersecting && !isLiveMounted && liveBrowserLru.size < MAX_LIVE_BROWSER_DESKTOP) {
            mountLiveIframe();
          }
        },
        { rootMargin: "320px" },
      );
      stageObserver.observe(stage);
    }
  };

  const navigateTo = (raw: string, persist = true) => {
    const norm = normalizeBrowserUrl(raw);
    if (!norm) {
      urlInput.classList.add("is-invalid");
      window.setTimeout(() => urlInput.classList.remove("is-invalid"), 900);
      urlInput.value = currentUrl;
      return;
    }
    urlInput.classList.remove("is-invalid");
    currentUrl = norm;
    urlInput.value = norm;
    if (hist!.stack[hist!.idx] !== norm) {
      hist!.stack = hist!.stack.slice(0, hist!.idx + 1);
      hist!.stack.push(norm);
      hist!.idx = hist!.stack.length - 1;
    }
    mountStage(true);
    syncNavButtons();
    if (persist) handlers.onBrowserNavigate?.(curCard, norm, currentVp);
  };

  urlInput.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      navigateTo(urlInput.value, true);
      urlInput.blur();
    } else if (e.key === "Escape") {
      urlInput.value = currentUrl;
      urlInput.blur();
    }
  });
  backBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (hist!.idx > 0) {
      hist!.idx--;
      currentUrl = hist!.stack[hist!.idx]!;
      urlInput.value = currentUrl;
      mountStage(true);
      syncNavButtons();
      handlers.onBrowserNavigate?.(curCard, currentUrl, currentVp);
    }
  });
  fwdBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (hist!.idx < hist!.stack.length - 1) {
      hist!.idx++;
      currentUrl = hist!.stack[hist!.idx]!;
      urlInput.value = currentUrl;
      mountStage(true);
      syncNavButtons();
      handlers.onBrowserNavigate?.(curCard, currentUrl, currentVp);
    }
  });
  reloadBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (iframeEl && currentUrl) {
      setLoading(true);
      iframeEl.src = currentUrl;
    } else if (currentUrl && !blockedStranger) {
      mountLiveIframe();
    }
  });
  parkBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    parkStage();
  });
  lockBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (panLockedBrowserCards.has(curCard.id)) panLockedBrowserCards.delete(curCard.id);
    else panLockedBrowserCards.add(curCard.id);
    syncLockState();
  });
  vpBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    currentVp = currentVp === "desktop" ? "mobile" : currentVp === "mobile" ? "tablet" : "desktop";
    stage.dataset.vp = currentVp;
    updateVpBtn();
    handlers.onBrowserNavigate?.(curCard, currentUrl, currentVp);
  });
  focusBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    handlers.onToggleBrowserFocus?.(curCard);
  });
  openBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (currentUrl) handlers.onOpenLink(currentUrl);
  });

  mountStage();
  syncLockState();
  syncNavButtons();
  root.append(stage, foot);
  wrap.appendChild(root);

  browserControllers.set(cardEl, {
    getUrl: () => currentUrl,
    isBlocked: () => blockedStranger,
    sync(nextCard, nextSpec, nextFocused) {
      curCard = nextCard;
      if (nextSpec.vp !== lastSyncedVp) {
        lastSyncedVp = nextSpec.vp;
        currentVp = nextSpec.vp;
        stage.dataset.vp = currentVp;
        updateVpBtn();
      }
      updateFocusBtn(nextFocused);
      if (nextFocused && !isLiveMounted && currentUrl && !blockedStranger) {
        mountLiveIframe();
      }
      syncLockState();
      if (document.activeElement !== urlInput && urlInput.value !== currentUrl) {
        urlInput.value = currentUrl;
      }
      syncNavButtons();
    },
  });

  return wrap;
}

export function extractInlineMapLines(text: string): Array<{ url: string; map: NonNullable<UnfurledLink["map"]> }> {
  const out: Array<{ url: string; map: NonNullable<UnfurledLink["map"]> }> = [];
  const proto = (typeof window !== "undefined" ? window.location.protocol : "http:").replace(/^http:$/, "https:");
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(?:📍|geo:|\/(?:map|location|place|geo)\b)\s*(\S.*)$/i);
    if (!m) continue;
    const raw = m[1]!.trim();
    const cm = raw.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*\(([^)]+)\))?$/);
    if (cm) {
      const lat = Number(cm[1]), lon = Number(cm[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        out.push({
          url: `${proto}//www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=14/${lat}/${lon}`,
          map: { label: cm[3]?.trim() || `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon, zoom: 14 },
        });
        continue;
      }
    }
    if (raw.length >= 3) {
      out.push({
        url: `${proto}//www.openstreetmap.org/search?query=${encodeURIComponent(raw)}`,
        map: { label: raw, query: raw },
      });
    }
  }
  return out;
}

function extractClientRichFallbacks(text: string): UnfurledLink[] {
  const out: UnfurledLink[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const fb = parseClientRichLinkFallback(line);
    if (fb && !seen.has(fb.url)) {
      seen.add(fb.url);
      out.push(fb);
    }
  }
  return out;
}

export function extractDirectEmbedVideos(text: string): EmbedVideoInfo[] {
  const out: EmbedVideoInfo[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    const info = parseEmbedVideoUrl(trimmed);
    if (info && !seen.has(info.sourceUrl)) {
      seen.add(info.sourceUrl);
      out.push(info);
    }
  }
  return out;
}

export function extractDirectPdfUrls(text: string): Array<{ url: string; label: string; domain: string }> {
  const out: Array<{ url: string; label: string; domain: string }> = [];
  const seen = new Set<string>();
  // The address run the last bare address was in: where it ends and where its last ".pdf" is.
  let runEnd = -1, runPdf = -1, m: RegExpExecArray | null;
  PDF_SCAN_RE.lastIndex = 0;
  while ((m = PDF_SCAN_RE.exec(text)) !== null) {
    let url = m[2], mdLabel: string | undefined;
    if (url) {
      // [label](address): the address ends in ".pdf", or has ".pdf?" or ".pdf#", after its host starts.
      if (!PDF_END_RE.test(url.slice(url.indexOf("/") + 3))) {
        PDF_SCAN_RE.lastIndex = m.index + 1;
        continue;
      }
      mdLabel = m[1]!.trim();
    } else {
      const k = PDF_SCAN_RE.lastIndex;
      if (m.index >= runEnd) {
        ADDRESS_RUN_RE.lastIndex = k;
        runEnd = k + ADDRESS_RUN_RE.exec(text)![0].length;
        runPdf = -1;
        for (const p of text.slice(k, runEnd).matchAll(/\.pdf/gi)) runPdf = k + p.index!;
      }
      // The last ".pdf" of the run, with one character of address before it; and the rest of the
      // run when "?" or "#" follows it.
      if (runPdf <= k) continue;
      const end = /[?#]/.test(text[runPdf + 4] || "") ? runEnd : runPdf + 4;
      url = text.slice(m.index, end);
      PDF_SCAN_RE.lastIndex = end;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    let domain = "PDF";
    let fallbackName = "Document.pdf";
    try {
      const u = new URL(url);
      domain = u.hostname;
      const base = u.pathname.split("/").filter(Boolean).pop();
      if (base) fallbackName = decodeURIComponent(base);
    } catch {
      // ignore
    }
    out.push({ url, label: mdLabel || fallbackName, domain });
  }
  return out;
}

function isPdfAttachment(att: AttachmentItem): boolean {
  return !att.missing && (att.mimeType === "application/pdf" || /\.pdf$/i.test(att.name));
}

function isPdfUnfurl(u: UnfurledLink): boolean {
  return u.kind === "pdf" || u.mimeType === "application/pdf" || /\.pdf(?:[?#]|$)/i.test(u.url);
}

function isMarkdownAttachment(att: AttachmentItem): boolean {
  return att.mimeType === "text/markdown" || /\.(?:md|markdown)$/i.test(att.name);
}

export function hasPdfMedia(card: Card): boolean {
  if (card.meta?.attachments?.some(isPdfAttachment)) return true;
  if (Object.values(card.meta?.unfurls ?? {}).some(isPdfUnfurl)) return true;
  return extractDirectPdfUrls(card.text).length > 0;
}

export function hasVideoMedia(card: Card): boolean {
  if (card.meta?.attachments?.some((a) => a.kind === "video" && !a.missing)) return true;
  for (const u of Object.values(card.meta?.unfurls ?? {})) {
    if (u.kind === "video" || parseEmbedVideoUrl(u.url) !== null) return true;
  }
  return extractDirectVideoUrls(card.text).length > 0 || extractDirectEmbedVideos(card.text).length > 0;
}

function is3dAttachment(att: AttachmentItem): boolean {
  return (
    !att.missing &&
    (att.kind === "model3d" ||
      /^model\/(?:gltf|stl)/i.test(att.mimeType) ||
      /\.(?:glb|gltf|stl)$/i.test(att.originalName || att.name) ||
      /\.(?:glb|gltf|stl)$/i.test(att.name))
  );
}

export function has3dModelMedia(card: Card): boolean {
  return Boolean(card.meta?.attachments?.some(is3dAttachment));
}

/**
 * True for plain visual media Tinks (images, GIFs, 3D .glb models, uploaded/linked videos, and
 * playable YouTube / Vimeo / Loom video links) whose Tink card frame is hidden on the board by default.
 */
export function isMediaTink(card: Card, parsed?: ParsedCard): boolean {
  const kind = parsed?.kind ?? "idea";
  if (kind !== "idea") return false;
  if (
    card.meta?.attachments?.some(
      (a) => ((a.kind === "image" || a.kind === "video") && !a.missing) || is3dAttachment(a),
    )
  ) {
    return true;
  }
  for (const u of Object.values(card.meta?.unfurls ?? {})) {
    if (u.kind === "image" || u.kind === "video" || parseEmbedVideoUrl(u.url) !== null) {
      return true;
    }
  }
  return (
    extractDirectImageUrls(card.text).length > 0 ||
    extractDirectVideoUrls(card.text).length > 0 ||
    extractDirectEmbedVideos(card.text).length > 0
  );
}

export function isImageTink(card: Card, parsed?: ParsedCard): boolean {
  return isMediaTink(card, parsed);
}

export function isFramelessMediaTink(card: Card, parsed?: ParsedCard): boolean {
  if (!isMediaTink(card, parsed)) return false;
  if (card.meta?.imageCardMode === "card") return false;
  if (card.meta?.imageCardMode === "frameless") return true;
  if (has3dModelMedia(card)) return true;
  return !hasExtraMediaCaptionLines(card);
}

export function isFramelessImageTink(card: Card, parsed?: ParsedCard): boolean {
  return isFramelessMediaTink(card, parsed);
}

function stripBoldOrItalicWrapper(line: string): string {
  const t = line.trim();
  if ((t.startsWith("**") && t.endsWith("**") && t.length > 4)) return t.slice(2, -2).trim();
  if ((t.startsWith("__") && t.endsWith("__") && t.length > 4)) return t.slice(2, -2).trim();
  if ((t.startsWith("*") && t.endsWith("*") && t.length > 2)) return t.slice(1, -1).trim();
  if ((t.startsWith("_") && t.endsWith("_") && t.length > 2)) return t.slice(1, -1).trim();
  return t;
}

function isAutoGeneratedAttachmentOrUnfurlTitle(rawLine: string, card: Card): boolean {
  const clean = stripBoldOrItalicWrapper(rawLine);
  if (!clean) return false;
  for (const att of card.meta?.attachments ?? []) {
    if (
      !att.missing &&
      (att.name === clean ||
        att.originalName === clean ||
        `**${att.name}**` === rawLine.trim() ||
        (att.originalName ? `**${att.originalName}**` === rawLine.trim() : false))
    ) {
      return true;
    }
  }
  for (const u of Object.values(card.meta?.unfurls ?? {})) {
    const isFramelessUnfurl =
      u.kind === "image" || u.kind === "video" || parseEmbedVideoUrl(u.url) !== null;
    if (isFramelessUnfurl && u.title && u.title.trim() === clean) {
      return true;
    }
  }
  return false;
}

function hasExtraMediaCaptionLines(card: Card): boolean {
  const unfurls = card.meta?.unfurls ?? {};
  for (const rawLine of card.text.split(/\r?\n/)) {
    const t = rawLine.trim();
    if (!t) continue;
    if (isFileTokenLine(rawLine)) continue;
    if (direct(DIRECT_IMAGE_URL_RE, t) || direct(DIRECT_VIDEO_URL_RE, t)) continue;
    if (parseEmbedVideoUrl(t) !== null) continue;
    const u = unfurls[t];
    if (u && (u.kind === "image" || u.kind === "video" || parseEmbedVideoUrl(u.url) !== null)) {
      continue;
    }
    if (isAutoGeneratedAttachmentOrUnfurlTitle(rawLine, card)) continue;
    return true;
  }
  return false;
}

function findPrimaryImagePreview(
  card: Card,
  handlers: RenderHandlers,
): { src: string; alt: string } | null {
  for (const att of card.meta?.attachments ?? []) {
    if (att.kind === "image" && !att.missing) {
      const url = handlers.resolveAssetUrl(att.assetId);
      if (url) return { src: url, alt: att.alt || att.about || readableName(att.originalName || att.name) || "Picture" };
    }
  }
  for (const u of Object.values(card.meta?.unfurls ?? {})) {
    if (u.kind === "image") {
      const assetUrl = u.previewAssetId ? handlers.resolveAssetUrl(u.previewAssetId) : null;
      const remote = textOf(u.remoteMediaUrl || u.url);
      const src = assetUrl || (/^https?:\/\//i.test(remote) ? remote : "");
      if (src) return { src, alt: u.title || u.domain || "Image" };
    }
  }
  const direct = extractDirectImageUrls(card.text)[0];
  if (direct) return { src: direct, alt: "Image" };
  return null;
}

function makeShowAllBtn(cardId: string, isExpanded: boolean, lineCount?: number): HTMLButtonElement {
  const more = document.createElement("button");
  more.type = "button";
  more.className = "show-all";
  more.dataset.showAll = cardId;
  more.textContent = isExpanded
    ? "▴ Compact view"
    : lineCount
      ? `↕ Scrollable (${lineCount} lines) · Expand`
      : "Expand height";
  return more;
}

function buildMediaFloatingTools(
  card: Card,
  handlers: RenderHandlers,
  opts: { isPlayingVideo?: boolean; provLabel?: string | null; useVideoPopout?: boolean },
): HTMLElement {
  const tools = document.createElement("div");
  tools.className = "img-floating-tools";
  const isVid = hasVideoMedia(card);
  if (opts.isPlayingVideo && handlers.onTogglePlayVideo) {
    tools.appendChild(mkBtn("img-tool-btn", "■ Stop", () => handlers.onTogglePlayVideo?.(card.id, false), "Stop embedded player"));
  }
  const preview = findPrimaryImagePreview(card, handlers);
  const vidSource = findPrimaryVideoSourceUrl(card);
  if (preview && !isVid) {
    const zoomBtn = mkBtn("img-tool-btn", "⤢", () => handlers.onOpenLightbox(preview.src, preview.alt), "View full image");
    zoomBtn.setAttribute("aria-label", "View full image");
    tools.appendChild(zoomBtn);
  } else if (vidSource) {
    const openVidBtn = mkBtn("img-tool-btn", "↗", () => {
      if (opts.useVideoPopout && handlers.onOpenVideoPopout) handlers.onOpenVideoPopout(vidSource);
      else handlers.onOpenLink(vidSource);
    }, "Open video link");
    openVidBtn.setAttribute("aria-label", "Open video link");
    tools.appendChild(openVidBtn);
  }
  if (opts.provLabel) {
    const pvBtn = document.createElement("button");
    pvBtn.type = "button";
    pvBtn.className = "img-tool-btn";
    pvBtn.dataset.provCard = card.id;
    pvBtn.textContent = opts.provLabel;
    pvBtn.title = provTitle(opts.provLabel);
    tools.appendChild(pvBtn);
  }
  return tools;
}

function findPrimaryVideoSourceUrl(card: Card): string | null {
  for (const u of Object.values(card.meta?.unfurls ?? {})) {
    if (u.kind === "video" || parseEmbedVideoUrl(u.url) !== null) return u.url;
  }
  const embed = extractDirectEmbedVideos(card.text)[0];
  if (embed) return embed.sourceUrl;
  return extractDirectVideoUrls(card.text)[0] ?? null;
}

const fullDocTextCache = new Map<string, string>();
const fullDocTextPending = new Set<string>();

/** A redrawn Tink keeps its video as it was: playing, at the same moment, with the same sound. */
/** Every scroller in a Tink: each element the stylesheet gives overflow auto or scroll, by the way it
 *  can scroll. The one list: app.ts makes the touch-action rule from it, and the touch code, the wheel
 *  and a redraw (replaceTink) read it. */
export const SCROLL_Y =
  ".chat-transcript, .chat-composer-input, .card-text-scroll, .fw-pdf-pages, .fw-pdf-page-text, .fw-browser-reader, .fw-audio-tr-text, .fw-social-text, .fw-doc-excerpt, .fw-unfurl-desc, .agent-prompt-block, .user-resized-h > .card-body, .user-resized-h .fw-social-card";
export const SCROLL_X = ".fw-code-pre, .fw-math-block";
export const SCROLL_XY = ".chat-table-wrap, .chat-code-block pre, .fw-table-scroll, .fw-text-preview, .card-answer, .term-face";
export const SCROLLERS = `${SCROLL_Y}, ${SCROLL_X}, ${SCROLL_XY}`;

/** A Tink drawn again: its playing videos carry over, and every scroller whose content is the same
 *  keeps the place it was read to (a tap that selects it, a picture arriving, never moves the text). */
function replaceTink(old: HTMLElement, el: HTMLElement): void {
  keepVideos(old, el);
  const read = [...old.querySelectorAll<HTMLElement>(SCROLLERS)].map((s) => ({ s, top: s.scrollTop, left: s.scrollLeft }));
  old.replaceWith(el);
  // A Tink a finger put down stays on top (app.ts) when it is redrawn.
  el.style.zIndex = old.style.zIndex;
  if (!read.some((r) => r.top || r.left)) return;
  const now = el.querySelectorAll<HTMLElement>(SCROLLERS);
  read.forEach(({ s, top, left }, i) => {
    const n = now[i];
    if (!n || !(top || left) || n.className !== s.className || n.textContent !== s.textContent) return;
    n.scrollTop = top;
    n.scrollLeft = left;
  });
}

function keepVideos(old: HTMLElement, el: HTMLElement): void {
  const live = old.querySelectorAll("video");
  for (const v of el.querySelectorAll("video")) {
    for (const o of live) {
      if (o.src === v.src && o.loop === v.loop && old.contains(o)) {
        v.replaceWith(o);
        break;
      }
    }
  }
}

/**
 * A picture, sound, clip or file the Tink names that never arrived. Its owner reads so, with Add it again (a file
 * picked goes into the same Tink, in the same place and size); anyone else sees a quiet empty face.
 */
function notArrived(card: Card, att: AttachmentItem, handlers: RenderHandlers): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-gone";
  if (!handlers.onAddAgain || (__SITE__ && LIVE && isMember())) return wrap;
  const what = att.kind === "image" ? "picture" : att.kind === "video" ? "clip" : att.kind === "audio" ? "sound" : "file";
  const again = document.createElement("button");
  again.type = "button";
  again.className = "mini-btn";
  again.textContent = "Add it again";
  again.addEventListener("click", (e) => (e.stopPropagation(), handlers.onAddAgain!(card.id, att)));
  const say = document.createElement("p");
  say.className = "fw-missing";
  say.textContent = `This ${what} didn't arrive.`;
  wrap.append(say, again);
  return wrap;
}

function mediaImg(cls: string, src: string, alt: string, card: Card, handlers: RenderHandlers): HTMLImageElement {
  const img = document.createElement("img");
  img.className = cls;
  sizedImg(img, src, card.w || 320);
  img.alt = alt;
  img.loading = "lazy";
  img.decoding = "async";
  img.draggable = false;
  img.addEventListener("load", () => handlers.onMediaLayoutChange?.(card.id));
  img.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    handlers.onOpenLightbox(src, alt);
  });
  return img;
}

export function mediaVideo(src: string, card: Card, handlers: RenderHandlers): HTMLVideoElement {
  const video = document.createElement("video");
  video.className = "fw-media-video";
  const auto = Boolean(card.meta?.videoAutoplay);
  video.muted = video.loop = video.autoplay = auto;
  // Written as attributes, not only properties: an iPhone plays in place only with playsinline in the
  // markup (webkit-playsinline for older ones), and lets a video start by itself only when it is muted there.
  video.setAttribute("controls", "");
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
  video.setAttribute("preload", "auto");
  if (auto) {
    video.setAttribute("muted", "");
    video.setAttribute("autoplay", "");
    video.setAttribute("loop", "");
  }
  // Append #t=0.001 media fragment on HTTP(S) URLs so Safari/WebKit & Chromium decode frame 1 instead of painting black.
  const hasFrag = src.includes("#");
  const isBlobOrData = src.startsWith("blob:") || src.startsWith("data:");
  video.src = !auto && !hasFrag && !isBlobOrData ? `${src}#t=0.001` : src;
  video.controls = true;
  video.playsInline = true;
  // A file this browser cannot play (a WebM on an iPhone) says so, instead of a black box that does nothing.
  video.addEventListener("error", () => {
    if (video.error?.code !== 4 || video.nextElementSibling?.classList.contains("fw-video-cannot")) return;
    const note = document.createElement("div");
    note.className = "fw-missing fw-video-cannot";
    note.textContent = card.meta?.attachments?.some((a) => a.kind === "video" && (a.mimeType === "video/webm" || /\.webm$/i.test(a.name)))
      ? "This video is WebM, which this browser cannot play. Open the thought in Chrome on a computer."
      : "This browser cannot play this video.";
    video.after(note);
    handlers.onMediaLayoutChange?.(card.id);
  });

  let primedFirstFrame = auto;
  video.addEventListener("loadedmetadata", () => {
    handlers.onMediaLayoutChange?.(card.id);
    if (!primedFirstFrame && video.paused && video.currentTime === 0) {
      primedFirstFrame = true;
      const t = Number.isFinite(video.duration) && video.duration > 0.25 ? 0.08 : 0.001;
      try {
        video.currentTime = t;
      } catch {
        // ignore seek restriction before data arrives
      }
    }
  });
  return video;
}

function buildVideoGripBar(
  card: Card,
  title: string,
  isFrameless: boolean,
  isPlayingEmbed: boolean,
  vidSource: string | null,
  handlers: RenderHandlers,
): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "fw-video-grip-bar";
  bar.dataset.cardDrag = card.id;
  bar.title = "Move";

  const left = document.createElement("div");
  left.className = "fw-video-grip-left";
  left.innerHTML = `<span class="fw-video-grip-dots" aria-hidden="true">⠿</span><span class="fw-video-grip-title">${escapeHtml(title || "Drag video")}</span>`;
  bar.appendChild(left);

  const actions = document.createElement("div");
  actions.className = "fw-video-grip-actions";
  actions.addEventListener("pointerdown", (e) => e.stopPropagation());

  if (isPlayingEmbed && handlers.onTogglePlayVideo) {
    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.className = "fw-video-grip-btn";
    stopBtn.textContent = "■ Stop";
    stopBtn.title = "Stop embedded player";
    stopBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onTogglePlayVideo?.(card.id, false);
    });
    actions.appendChild(stopBtn);
  }


  if (vidSource) {
    const popBtn = document.createElement("button");
    popBtn.type = "button";
    popBtn.className = "fw-video-grip-btn";
    popBtn.textContent = "↗";
    popBtn.title = "Pop out video player";
    popBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (handlers.onOpenVideoPopout) handlers.onOpenVideoPopout(vidSource);
      else handlers.onOpenLink(vidSource);
    });
    actions.appendChild(popBtn);
  }

  bar.appendChild(actions);
  return bar;
}

function renderNativeVideoSegment(
  src: string,
  title: string,
  card: Card,
  isFrameless: boolean,
  vidSource: string | null,
  handlers: RenderHandlers,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media";
  if (isFrameless) {
    wrap.appendChild(buildVideoGripBar(card, title, true, false, vidSource, handlers));
  }
  wrap.appendChild(mediaVideo(src, card, handlers));
  return wrap;
}

function renderEmbedVideoSegment(
  card: Card,
  embed: EmbedVideoInfo,
  unfurl: UnfurledLink | undefined,
  isPlaying: boolean,
  isEmbedRestricted: boolean,
  isFrameless: boolean,
  handlers: RenderHandlers,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media";
  const title = unfurl?.title || `${embed.provider.toUpperCase()} video`;

  if (isPlaying && !isEmbedRestricted) {
    wrap.appendChild(buildVideoGripBar(card, title, isFrameless, true, embed.sourceUrl, handlers));
    const playerWrap = document.createElement("div");
    playerWrap.className = `fw-video-embed-wrap${embed.isShort ? " is-short" : ""}`;
    const iframe = document.createElement("iframe");
    iframe.className = "fw-media-iframe";
    iframe.dataset.ytCardId = card.id;
    iframe.dataset.ytSourceUrl = embed.sourceUrl;
    iframe.src = embed.embedUrl;
    iframe.title = title;
    iframe.allow =
      "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    if (embed.provider === "youtube") {
      const subscribeYtEvents = () => {
        try {
          const msg = JSON.stringify({ event: "listening", id: card.id, channel: "widget" });
          iframe.contentWindow?.postMessage(msg, "*");
        } catch {
          // ignore cross-origin postMessage errors
        }
      };
      iframe.addEventListener("load", () => {
        subscribeYtEvents();
        window.setTimeout(subscribeYtEvents, 350);
        window.setTimeout(subscribeYtEvents, 950);
      });
    }
    playerWrap.appendChild(iframe);
    wrap.appendChild(playerWrap);
    return wrap;
  }

  const facade = document.createElement("div");
  facade.className = `fw-video-facade${embed.isShort ? " is-short" : ""}`;
  const cachedPoster = unfurl?.previewAssetId ? handlers.resolveAssetUrl(unfurl.previewAssetId) : null;
  const remotePoster =
    unfurl?.remoteMediaUrl && /^https?:\/\//i.test(unfurl.remoteMediaUrl) ? unfurl.remoteMediaUrl : null;
  const posterSrc = cachedPoster || remotePoster || embed.posterUrl;
  if (posterSrc) {
    const poster = document.createElement("img");
    poster.className = "fw-video-poster";
    poster.src = posterSrc;
    poster.alt = title;
    poster.loading = "lazy";
    poster.decoding = "async";
    poster.draggable = false;
    poster.addEventListener("load", () => handlers.onMediaLayoutChange?.(card.id));
    poster.addEventListener("error", () => {
      if (poster.src.includes("/hqdefault.jpg")) {
        poster.src = poster.src.replace("/hqdefault.jpg", "/mqdefault.jpg");
      }
    });
    facade.appendChild(poster);
  }
  const shade = document.createElement("div");
  shade.className = "fw-video-shade";
  facade.appendChild(shade);

  if (isEmbedRestricted) {
    const note = document.createElement("div");
    note.className = "fw-video-note-pill";
    note.textContent = "Embed restricted by YouTube · Plays in mini-window";
    facade.appendChild(note);
  }

  const playBtn = document.createElement("button");
  playBtn.type = "button";
  playBtn.className = isEmbedRestricted ? "fw-video-play-btn" : "fw-video-play-btn is-icon-only";
  playBtn.dataset.playVideo = card.id;
  playBtn.title = isEmbedRestricted ? `Open ${title} in mini-player` : `Play ${title}`;
  playBtn.setAttribute("aria-label", playBtn.title);
  playBtn.textContent = isEmbedRestricted ? "▶ Pop-out Player ↗" : "▶";
  playBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  playBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (isEmbedRestricted) {
      if (handlers.onOpenVideoPopout) handlers.onOpenVideoPopout(embed.sourceUrl);
      else handlers.onOpenLink(embed.sourceUrl);
      return;
    }
    if (handlers.onTogglePlayVideo) {
      handlers.onTogglePlayVideo(card.id, true);
    } else {
      handlers.onOpenLink(embed.sourceUrl);
    }
  });
  facade.appendChild(playBtn);

  const cap = document.createElement("div");
  cap.className = "fw-video-caption";
  const providerLabel =
    embed.provider === "youtube"
      ? embed.isShort
        ? "Shorts"
        : "YouTube"
      : embed.provider === "vimeo"
        ? "Vimeo"
        : "Loom";
  cap.innerHTML = `<span class="fw-video-title">${escapeHtml(unfurl?.title || "")}</span><span class="fw-video-provider">${escapeHtml(providerLabel)}</span>`;
  facade.appendChild(cap);

  wrap.appendChild(facade);
  return wrap;
}

const pdfScrollTops = new Map<string, number>();

function renderPdfViewerSegment(
  card: Card,
  assetId: string | null,
  pdfSrc: string | null,
  title: string,
  metaText: string,
  quotesOpen: boolean,
  handlers: RenderHandlers,
  onOpen: () => void,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media is-resizable-doc";

  const viewer = document.createElement("div");
  viewer.className = "fw-pdf-viewer";

  // On local desktop, pages are rasterized by the local server; on tinking.app (`__SITE__`),
  // pages are rasterized lazily in-browser via /app/pdf.js (PDF.js) into crisp scrollable page images.
  const pdfKey = assetId || pdfSrc || "";
  const preview = pdfKey && handlers.resolvePdfPreview ? handlers.resolvePdfPreview(pdfKey, pdfSrc, card.id) : "unavailable";
  const hasExtractableText =
    preview !== null &&
    preview !== "unavailable" &&
    preview.pages.some((p) => Boolean(p.text && p.text.trim().length > 0));
  const pageLabel =
    preview && preview !== "unavailable"
      ? `${preview.pageCount} page${preview.pageCount === 1 ? "" : "s"}${metaText ? ` · ${metaText}` : ""}`
      : metaText;

  const bar = document.createElement("div");
  bar.className = "fw-pdf-bar";
  bar.dataset.cardDrag = card.id;
  bar.innerHTML = `
    <span class="fw-pdf-title-wrap">
      <span class="fw-pdf-badge">PDF</span>
      <span class="fw-pdf-name" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
      ${pageLabel ? `<span class="fw-pdf-meta">${escapeHtml(pageLabel)}</span>` : ""}
    </span>
  `;

  const barActions = document.createElement("div");
  barActions.className = "fw-pdf-bar-actions";
  barActions.addEventListener("pointerdown", (e) => e.stopPropagation());

  if (hasExtractableText && handlers.onTogglePdfQuoteMode) {
    const quoteToggle = document.createElement("button");
    quoteToggle.type = "button";
    quoteToggle.className = `fw-pdf-quote-toggle${quotesOpen ? " active" : ""}`;
    quoteToggle.dataset.pdfQuoteToggle = card.id;
    quoteToggle.title = "Select any passage from a PDF page and pull it out as a linked Quote Tink";
    quoteToggle.setAttribute("aria-label", quotesOpen ? "Hide PDF text" : "Highlight and quote from PDF");
    quoteToggle.setAttribute("aria-pressed", String(quotesOpen));
    quoteToggle.textContent = quotesOpen ? "❝ Done" : "❝ Quote";
    quoteToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onTogglePdfQuoteMode?.(card.id);
    });
    barActions.appendChild(quoteToggle);
  }

  const openBtn = document.createElement("button");
  openBtn.type = "button";
  openBtn.className = "fw-unfurl-open";
  openBtn.title = `Open ${title}`;
  openBtn.setAttribute("aria-label", `Open ${title}`);
  openBtn.textContent = "Open ↗";
  openBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpen();
  });
  barActions.appendChild(openBtn);
  bar.appendChild(barActions);
  viewer.appendChild(bar);

  const pagesBox = document.createElement("div");
  pagesBox.className = "fw-pdf-pages";

  if (preview === null) {
    const fb = document.createElement("div");
    fb.className = "fw-pdf-fallback";
    fb.innerHTML = `<span>Tinking.... rendering ${escapeHtml(title)}</span>`;
    if (handlers.onLoadMorePdfPages) {
      fb.style.cursor = "pointer";
      fb.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onLoadMorePdfPages?.(pdfKey, pdfSrc, card.id);
      });
    }
    pagesBox.appendChild(fb);
  } else if (preview !== "unavailable" && preview.pages.length > 0) {
    for (const p of preview.pages) {
      const pageCard = document.createElement("div");
      pageCard.className = "fw-pdf-page-card";
      pageCard.dataset.pdfPage = String(p.page);

      const imgWrap = document.createElement("div");
      imgWrap.style.position = "relative";
      const img = document.createElement("img");
      img.className = "fw-pdf-page-img";
      img.src = p.url;
      if (p.width && p.height) {
        img.width = p.width;
        img.height = p.height;
        img.style.aspectRatio = `${p.width} / ${p.height}`;
      }
      img.alt = `${title} — page ${p.page}`;
      if (!p.url.startsWith("blob:") && !p.url.startsWith("data:")) {
        img.loading = "lazy";
      }
      img.decoding = "async";
      img.draggable = false;
      if (p.page === 1) {
        img.addEventListener("load", () => handlers.onMediaLayoutChange?.(card.id));
      }
      imgWrap.appendChild(img);

      const badge = document.createElement("span");
      badge.className = "fw-pdf-page-num";
      badge.textContent = `${p.page} / ${preview.pageCount}`;
      imgWrap.appendChild(badge);
      pageCard.appendChild(imgWrap);

      const pageText = (p.text || "").trim();
      if (quotesOpen && pageText && handlers.onCreatePdfQuoteCard) {
        const textBox = document.createElement("div");
        textBox.className = "fw-pdf-page-text-box";
        textBox.addEventListener("pointerdown", (e) => e.stopPropagation());

        const textEl = document.createElement("div");
        textEl.className = "fw-pdf-page-text";
        textEl.textContent = pageText;

        const qBar = document.createElement("div");
        qBar.className = "fw-pdf-page-quote-bar";
        const hint = document.createElement("span");
        hint.className = "fw-pdf-quote-hint";
        hint.textContent = "Highlight a passage above";

        const pullBtn = document.createElement("button");
        pullBtn.type = "button";
        pullBtn.className = "chat-action-btn chat-action-drop";
        pullBtn.dataset.pullPdfQuote = card.id;
        pullBtn.dataset.pdfPage = String(p.page);
        pullBtn.textContent = `+ Quote p. ${p.page}`;

        let rememberedSelection = "";
        const syncSelection = () => {
          const sel = window.getSelection();
          if (!sel || sel.rangeCount === 0) return;
          const range = sel.getRangeAt(0);
          if (textEl.contains(range.commonAncestorContainer)) {
            const picked = sel.toString().replace(/\s+/g, " ").trim();
            if (picked) {
              rememberedSelection = picked;
              hint.textContent = `${picked.length} chars selected`;
              pullBtn.textContent = `+ Selection (p. ${p.page})`;
            }
          }
        };
        textEl.addEventListener("mouseup", syncSelection);
        textEl.addEventListener("pointerup", syncSelection);
        textEl.addEventListener("keyup", syncSelection);
        pullBtn.addEventListener("pointerdown", (e) => {
          e.stopPropagation();
          syncSelection();
        });

        pullBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          syncSelection();
          const fallbackExcerpt =
            pageText
              .split(/\n{2,}|\n/)
              .map((s) => s.replace(/\s+/g, " ").trim())
              .find((s) => s.length >= 16) || pageText.replace(/\s+/g, " ").trim();
          const chosen = (rememberedSelection || fallbackExcerpt).slice(0, 700).trim();
          if (chosen) {
            handlers.onCreatePdfQuoteCard?.(card, assetId, title, p.page, chosen);
            rememberedSelection = "";
            hint.textContent = "Added as Tink ✓";
            pullBtn.textContent = `+ Quote p. ${p.page}`;
          }
        });

        qBar.append(hint, pullBtn);
        textBox.append(textEl, qBar);
        pageCard.appendChild(textBox);
      }

      pagesBox.appendChild(pageCard);
    }
    if (preview.pages.length < preview.pageCount && handlers.onLoadMorePdfPages) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "fw-pdf-more-btn";
      moreBtn.textContent = `Showing ${preview.pages.length} of ${preview.pageCount} pages · Tap or scroll for more`;
      moreBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        moreBtn.textContent = "Loading pages…";
        handlers.onLoadMorePdfPages?.(pdfKey, pdfSrc, card.id);
      });
      pagesBox.appendChild(moreBtn);
      pagesBox.addEventListener(
        "scroll",
        () => {
          pdfScrollTops.set(card.id, pagesBox.scrollTop);
          if (pagesBox.scrollTop + pagesBox.clientHeight >= pagesBox.scrollHeight - 180) {
            moreBtn.textContent = "Loading pages…";
            handlers.onLoadMorePdfPages?.(pdfKey, pdfSrc, card.id);
          }
        },
        { passive: true },
      );
    } else {
      pagesBox.addEventListener(
        "scroll",
        () => {
          pdfScrollTops.set(card.id, pagesBox.scrollTop);
        },
        { passive: true },
      );
    }
    const savedTop = pdfScrollTops.get(card.id);
    if (savedTop && savedTop > 0) {
      queueMicrotask(() => {
        pagesBox.scrollTop = savedTop;
      });
    }
  } else {
    // Fallback when running in standalone browser-only site mode (never mount <iframe src="*.pdf"> inside CSS-scaled #world!)
    const fb = document.createElement("div");
    fb.className = "fw-pdf-fallback";
    fb.innerHTML = `<span>${escapeHtml(title)}</span>`;
    if (pdfSrc) {
      const openFull = document.createElement("button");
      openFull.type = "button";
      openFull.className = "btn primary";
      openFull.textContent = "Open PDF ↗";
      openFull.addEventListener("pointerdown", (e) => e.stopPropagation());
      openFull.addEventListener("click", (e) => {
        e.stopPropagation();
        onOpen();
      });
      fb.appendChild(openFull);
    }
    pagesBox.appendChild(fb);
  }

  viewer.appendChild(pagesBox);
  wrap.appendChild(viewer);
  return wrap;
}

function renderMediaSegments(
  card: Card,
  cardKind: CardKind,
  handlers: RenderHandlers,
  framelessMediaOnly = false,
  isPlayingVideo = false,
  isEmbedRestricted = false,
  isPdfQuotesOpen = false,
  isExpanded = false,
): HTMLElement | null {
  const attachments = card.meta?.attachments || [];
  const unfurls = card.meta?.unfurls ? Object.values(card.meta.unfurls) : [];
  const directImageUrls = extractDirectImageUrls(card.text);
  const directVideoUrls = extractDirectVideoUrls(card.text);
  const directAudioUrls = framelessMediaOnly ? [] : extractDirectAudioUrls(card.text);
  let directEmbeds = extractDirectEmbedVideos(card.text);
  let directPdfs = framelessMediaOnly ? [] : extractDirectPdfUrls(card.text);
  let richFallbacks = framelessMediaOnly ? [] : extractClientRichFallbacks(card.text);
  let inlineMaps = framelessMediaOnly ? [] : extractInlineMapLines(card.text);
  // On tinking.app a stranger's Tink loads nothing from another site (player, map, PDF, preview) until adopted: its
  // address stays words. (The app on a computer keeps the older rule: pictures, clips and sounds only.)
  if (__SITE__ && isStrangers(card)) (directEmbeds = []), (directPdfs = []), (richFallbacks = []), (inlineMaps = []);
  const portals = framelessMediaOnly ? [] : extractFieldPortalTargets(card.text);
  const tAddr = !__SITE__ || framelessMediaOnly ? null : tinkingAddress(card.text.trim());
  const tFace = tAddr && handlers.resolveTinkFace ? handlers.resolveTinkFace(tAddr) : null;
  if (
    !tFace &&
    attachments.length === 0 &&
    unfurls.length === 0 &&
    directImageUrls.length === 0 &&
    directVideoUrls.length === 0 &&
    directAudioUrls.length === 0 &&
    directEmbeds.length === 0 &&
    directPdfs.length === 0 &&
    richFallbacks.length === 0 &&
    inlineMaps.length === 0 &&
    portals.length === 0
  ) {
    return null;
  }

  const stack = document.createElement("div");
  stack.className = "fw-media-stack";
  const loading = (name: string) =>
    `<div class="fw-doc-chip"><span class="fw-loading">Tinking.... loading ${escapeHtml(name)}</span></div>`;
  const renderedUrls = new Set<string>();

  if (portals.length > 0 && handlers.onEnterField) {
    for (const targetField of portals) {
      const pv = handlers.resolveFieldPreview ? handlers.resolveFieldPreview(targetField) : null;
      stack.appendChild(renderFieldPortalSegment(card, targetField, pv, handlers.onEnterField));
    }
  }

  if (tFace) stack.appendChild(tinkFaceSegment(tAddr!.url, tFace, handlers));

  // 1. Attached local/uploaded assets
  for (const att of attachments) {
    const is3dAtt = is3dAttachment(att);
    if (framelessMediaOnly && att.kind !== "image" && att.kind !== "video" && !is3dAtt) continue;
    const before = stack.childElementCount;
    queueMicrotask(() => {
      const seg = stack.children[before] as HTMLElement | undefined;
      const m = seg?.querySelector<HTMLImageElement | HTMLMediaElement>("img.fw-media-img, video, audio");
      m?.addEventListener("error", () => {
        const u = m.currentSrc || m.src;
        if (/^https?:|^\//.test(u)) void fetch(u, { method: "HEAD" }).then((r) => r.status === 404 && seg!.isConnected && seg!.replaceWith(notArrived(card, att, handlers)), () => {});
      }, { once: true });
    });
    const url = handlers.resolveAssetUrl(att.assetId);

    if (att.missing) {
      stack.appendChild(notArrived(card, att, handlers));
    } else if (att.kind === "image" || att.kind === "video") {
      if (!url) {
        const wrap = document.createElement("div");
        wrap.className = "fw-media";
        wrap.innerHTML = loading(att.name);
        stack.appendChild(wrap);
      } else if (att.kind === "image") {
        const wrap = document.createElement("div");
        wrap.className = "fw-media";
        wrap.appendChild(mediaImg("fw-media-img", url, att.about || readableName(att.originalName || att.name) || "Picture", card, handlers));
        stack.appendChild(wrap);
      } else {
        stack.appendChild(renderNativeVideoSegment(url, att.name, card, framelessMediaOnly, url, handlers));
      }
    } else if (att.kind === "audio") {
      stack.appendChild(renderAudioWaveformSegment(card, att, url, handlers.onSaveAudioTranscript));
    } else if (is3dAtt) {
      stack.appendChild(renderGlbModelSegment(att, url, card.id));
    } else if (isPdfAttachment(att)) {
      stack.appendChild(
        renderPdfViewerSegment(card, att.assetId, url, att.originalName || att.name, formatBytes(att.sizeBytes), isPdfQuotesOpen, handlers, () => {
          if (url) handlers.onOpenLink(url);
          else handlers.onOpenDocPreview(att, url);
        }),
      );
    } else if (isOfficeAttachment(att)) {
      stack.appendChild(
        renderOfficeStripSegment(
          att,
          url,
          () => {
            if (url) handlers.onOpenLink(url);
            else handlers.onOpenDocPreview(att, url);
          },
          () => handlers.onMediaLayoutChange?.(card.id),
        ),
      );
    } else {
      const wrap = document.createElement("div");
      wrap.className = "fw-media is-resizable-doc";
      const chip = document.createElement("div");
      chip.className = "fw-doc-chip";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fw-doc-btn";
      const label = att.originalName || att.name;
      btn.setAttribute("aria-label", `Preview ${label}`);
      btn.innerHTML = `<span>${escapeHtml(label)}</span><span class="fw-size">${escapeHtml(formatBytes(att.sizeBytes))}</span>`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onOpenDocPreview(att, url);
      });
      chip.appendChild(btn);

      const suppressTabularRaw =
        cardKind === "data" &&
        card.lastOutput !== null &&
        card.lastOutput !== undefined &&
        /\.(?:csv|tsv)$/i.test(att.name);
      const fullCached = fullDocTextCache.get(att.assetId);
      const displayText = suppressTabularRaw ? undefined : (fullCached ?? att.textExcerpt);
      if (displayText) {
        const isMd = isMarkdownAttachment(att);
        const isCode = !isMd && isCodeFilename(att.name);
        const ex = document.createElement(isCode ? "pre" : "div");
        const expCls = isExpanded ? " expanded" : "";
        ex.className = isMd
          ? `fw-doc-excerpt is-markdown chat-md${expCls}`
          : isCode
            ? `fw-doc-excerpt fw-code-pre${expCls}`
            : `fw-doc-excerpt${expCls}`;
        if (isMd) {
          ex.innerHTML = renderChatMarkdown(displayText);
        } else if (isCode) {
          ex.innerHTML = highlightCodeHtml(displayText, att.name.split(".").pop() || "");
        } else {
          ex.textContent = displayText;
        }
        chip.appendChild(ex);
        const docLineCount = displayText.split("\n").length;
        if (!card.meta?.userResizedH && (docLineCount > 12 || displayText.length > 640)) {
          chip.appendChild(makeShowAllBtn(card.id, isExpanded, docLineCount));
        }

        // If the stored excerpt was truncated on an older Field and the asset is available, hydrate full text!
        if (
          !fullCached &&
          url &&
          att.sizeBytes > displayText.length &&
          att.sizeBytes <= 262_144 &&
          !fullDocTextPending.has(att.assetId)
        ) {
          fullDocTextPending.add(att.assetId);
          void fetch(url)
            .then((r) => (r.ok ? r.text() : ""))
            .then((txt) => {
              fullDocTextPending.delete(att.assetId);
              if (txt && txt.length > displayText.length) {
                fullDocTextCache.set(att.assetId, txt);
                if (ex.isConnected) {
                  if (isMd) ex.innerHTML = renderChatMarkdown(txt);
                  else if (isCode) ex.innerHTML = highlightCodeHtml(txt, att.name.split(".").pop() || "");
                  else ex.textContent = txt;
                  handlers.onMediaLayoutChange?.(card.id);
                }
              }
            })
            .catch(() => {
              fullDocTextPending.delete(att.assetId);
            });
        }
      }
      wrap.appendChild(chip);
      stack.appendChild(wrap);
    }
  }

  // 2. Unfurled web / image / video / YouTube / PDF links
  for (const link of unfurls) {
    renderedUrls.add(link.url);
    const assetUrl = link.previewAssetId ? handlers.resolveAssetUrl(link.previewAssetId) : null;
    const remoteMedia = textOf(link.remoteMediaUrl || link.url);
    const name = link.title || link.domain;
    const embed = parseEmbedVideoUrl(link.url);

    if (__SITE__ && (embed || !assetUrl) && isStrangers(card, remoteMedia)) {
      stack.appendChild(plainLink(link.url));
    } else if (!embed && !assetUrl && isStrangers(card, remoteMedia) && /^(image|video|audio)$/.test(link.kind)) {
      stack.appendChild(plainLink(link.url));
    } else if (embed) {
      stack.appendChild(
        renderEmbedVideoSegment(card, embed, link, isPlayingVideo, isEmbedRestricted, framelessMediaOnly, handlers),
      );
    } else if (link.kind === "image" && (assetUrl || /^https?:\/\//i.test(remoteMedia))) {
      const wrap = document.createElement("div");
      wrap.className = "fw-media";
      wrap.appendChild(mediaImg("fw-media-img", assetUrl || remoteMedia, name, card, handlers));
      stack.appendChild(wrap);
    } else if (link.kind === "video" && (assetUrl || /^https?:\/\//i.test(textOf(link.remoteMediaUrl || link.url)))) {
      const vSrc = assetUrl || textOf(link.remoteMediaUrl || link.url);
      stack.appendChild(renderNativeVideoSegment(vSrc, name, card, framelessMediaOnly, link.url, handlers));
    } else if (!framelessMediaOnly && link.kind === "audio") {
      const audioSrc = assetUrl || (/^https?:\/\//i.test(remoteMedia) ? remoteMedia : null);
      stack.appendChild(
        renderAudioWaveformSegment(
          card,
          {
            assetId: link.previewAssetId || link.url,
            name: name || "Audio",
            mimeType: link.mimeType || "audio/mpeg",
            sizeBytes: 0,
            kind: "audio",
            createdAt: "",
          },
          audioSrc,
          handlers.onSaveAudioTranscript,
        ),
      );
    } else if (!framelessMediaOnly && link.kind === "social" && link.social) {
      stack.appendChild(
        renderSocialPostSegment(
          link,
          assetUrl,
          handlers.onOpenLink,
          handlers.onOpenLightbox,
          link.social.videoAssetId ? handlers.resolveAssetUrl(link.social.videoAssetId) || null : null,
          Boolean(card.meta?.videoAutoplay),
          () => handlers.onMediaLayoutChange?.(card.id),
        ),
      );
    } else if (!framelessMediaOnly && link.kind === "citation" && link.citation) {
      stack.appendChild(
        renderCitationSegment(link, handlers.onOpenLink, copyTextToClipboard, handlers.onAddLinkedPdf),
      );
    } else if (!framelessMediaOnly && link.kind === "github" && link.github) {
      stack.appendChild(renderGitHubSegment(link, handlers.onOpenLink, copyTextToClipboard));
    } else if (!framelessMediaOnly && link.kind === "embed_audio") {
      const el = renderEmbedAudioSegment(card.id, link.url, name, assetUrl, handlers.onOpenLink);
      if (el) stack.appendChild(el);
    } else if (!framelessMediaOnly && link.kind === "map" && link.map) {
      stack.appendChild(renderMapSegment(card.id, link.url, link.map, handlers.onOpenLink, copyTextToClipboard));
    } else if (!framelessMediaOnly && link.kind === "apple_note") {
      stack.appendChild(renderAppleNoteUnfurlSegment(card.id, link, handlers.onOpenLink));
    } else if (!framelessMediaOnly && parseGoogleWorkspaceDocUrl(link.url)) {
      stack.appendChild(
        renderGoogleDocStripSegment(link, parseGoogleWorkspaceDocUrl(link.url)!, assetUrl, handlers.onOpenLink),
      );
    } else if (!framelessMediaOnly && isPdfUnfurl(link)) {
      const pdfSrc = assetUrl || (/^https?:\/\//i.test(remoteMedia) ? remoteMedia : null);
      stack.appendChild(
        renderPdfViewerSegment(
          card,
          link.previewAssetId ?? null,
          pdfSrc,
          name,
          link.siteName || link.domain,
          isPdfQuotesOpen,
          handlers,
          () => handlers.onOpenLink(assetUrl || link.url),
        ),
      );
    } else if (!framelessMediaOnly) {
      const wrap = document.createElement("div");
      wrap.className = "fw-media";
      const cardEl = document.createElement("div");
      cardEl.className = "fw-unfurl-card";
      if (assetUrl) cardEl.appendChild(mediaImg("fw-unfurl-thumb", assetUrl, name, card, handlers));

      const head = document.createElement("div");
      head.className = "fw-unfurl-head";
      head.innerHTML = `<span class="fw-unfurl-domain">${escapeHtml(link.siteName || link.domain)}</span>`;
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "fw-unfurl-open";
      openBtn.setAttribute("aria-label", `Open ${link.title || link.url}`);
      openBtn.title = "Open the link";
      openBtn.textContent = "↗";
      openBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onOpenLink(link.url);
      });
      head.appendChild(openBtn);
      cardEl.appendChild(head);

      const title = document.createElement("div");
      title.className = "fw-unfurl-title";
      title.textContent = name;
      cardEl.appendChild(title);
      if (link.description) {
        const desc = document.createElement("div");
        desc.className = "fw-unfurl-desc";
        desc.textContent = link.description;
        cardEl.appendChild(desc);
      }
      if (link.readableText && link.readableText.length > 60) {
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "fw-readable-toggle";
        const wordCount = link.readableText.trim().split(/\s+/).length;
        toggle.textContent = `📖 Article text saved for AI (${wordCount.toLocaleString()} words) · Read ▾`;
        const drawer = document.createElement("div");
        drawer.className = "fw-doc-excerpt fw-readable-drawer hidden";
        drawer.textContent = link.readableText;
        toggle.addEventListener("pointerdown", (e) => e.stopPropagation());
        toggle.addEventListener("click", (e) => {
          e.stopPropagation();
          const open = drawer.classList.toggle("hidden") === false;
          toggle.textContent = open
            ? `📖 Hide article text (${wordCount.toLocaleString()} words) ▴`
            : `📖 Article text saved for AI (${wordCount.toLocaleString()} words) · Read ▾`;
          handlers.onMediaLayoutChange?.(card.id);
        });
        cardEl.append(toggle, drawer);
      }
      wrap.appendChild(cardEl);
      stack.appendChild(wrap);
    }
  }

  // 3. Direct YouTube / Vimeo / Loom URLs not yet unfurled (or in browser-only site mode)
  for (const embed of directEmbeds) {
    if (renderedUrls.has(embed.sourceUrl)) continue;
    renderedUrls.add(embed.sourceUrl);
    stack.appendChild(
      renderEmbedVideoSegment(card, embed, undefined, isPlayingVideo, isEmbedRestricted, framelessMediaOnly, handlers),
    );
  }

  for (const u of strangerMedia(card)) {
    if (renderedUrls.has(u)) continue;
    renderedUrls.add(u);
    stack.appendChild(plainLink(u));
  }

  // 4. Direct image / GIF URLs not yet unfurled
  for (const imgUrl of directImageUrls) {
    if (renderedUrls.has(imgUrl)) continue;
    renderedUrls.add(imgUrl);
    const wrap = document.createElement("div");
    wrap.className = "fw-media";
    wrap.appendChild(mediaImg("fw-media-img", imgUrl, "Image", card, handlers));
    stack.appendChild(wrap);
  }

  // 5. Direct video URLs (.mp4, .webm, .mov) not yet unfurled
  for (const vidUrl of directVideoUrls) {
    if (renderedUrls.has(vidUrl)) continue;
    renderedUrls.add(vidUrl);
    stack.appendChild(renderNativeVideoSegment(vidUrl, "Video", card, framelessMediaOnly, vidUrl, handlers));
  }

  // 6. Direct PDF hyperlinks (bare URLs or [label](https://...pdf)) not yet unfurled
  for (const pdf of directPdfs) {
    if (renderedUrls.has(pdf.url)) continue;
    renderedUrls.add(pdf.url);
    stack.appendChild(
      renderPdfViewerSegment(card, null, pdf.url, pdf.label, pdf.domain, isPdfQuotesOpen, handlers, () =>
        handlers.onOpenLink(pdf.url),
      ),
    );
  }

  // 7. Direct audio URLs (.mp3, .wav, .m4a, .ogg) not yet unfurled
  for (const audUrl of directAudioUrls) {
    if (renderedUrls.has(audUrl)) continue;
    renderedUrls.add(audUrl);
    const fname = audUrl.split("/").pop()?.split(/[?#]/)[0] || "Audio";
    stack.appendChild(
      renderAudioWaveformSegment(
        card,
        { assetId: audUrl, name: fname, mimeType: "audio/mpeg", sizeBytes: 0, kind: "audio", createdAt: "" },
        audUrl,
        handlers.onSaveAudioTranscript,
      ),
    );
  }

  // 8. Client-side social & academic citation fallbacks when URL has not been server-unfurled
  for (const fb of richFallbacks) {
    if (renderedUrls.has(fb.url)) continue;
    renderedUrls.add(fb.url);
    if (fb.kind === "social" && fb.social) {
      stack.appendChild(renderSocialPostSegment(fb, null, handlers.onOpenLink, handlers.onOpenLightbox));
    } else if (fb.kind === "citation" && fb.citation) {
      stack.appendChild(
        renderCitationSegment(fb, handlers.onOpenLink, copyTextToClipboard, handlers.onAddLinkedPdf),
      );
    } else if (fb.kind === "github" && fb.github) {
      stack.appendChild(renderGitHubSegment(fb, handlers.onOpenLink, copyTextToClipboard));
    } else if (fb.kind === "embed_audio") {
      const el = renderEmbedAudioSegment(card.id, fb.url, fb.title, null, handlers.onOpenLink);
      if (el) stack.appendChild(el);
    } else if (fb.kind === "map" && fb.map) {
      stack.appendChild(renderMapSegment(card.id, fb.url, fb.map, handlers.onOpenLink, copyTextToClipboard));
    } else if (parseGoogleWorkspaceDocUrl(fb.url)) {
      stack.appendChild(
        renderGoogleDocStripSegment(fb, parseGoogleWorkspaceDocUrl(fb.url)!, null, handlers.onOpenLink),
      );
    }
  }

  // 9. Inline coordinate / address map lines (`📍 38.7223, -9.1393` or `geo:...`)
  for (const im of inlineMaps) {
    stack.appendChild(renderMapSegment(card.id, im.url, im.map, handlers.onOpenLink, copyTextToClipboard));
  }

  return stack.childElementCount > 0 ? stack : null;
}

function renderShellCardContent(
  card: Card,
  parsed: ParsedCard | undefined,
  zoom: number,
  isFocused: boolean,
  handlers: RenderHandlers,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.style.cssText = "display:flex;flex-direction:column;flex:1;min-height:0";

  const liveMirror = __SITE__ && LIVE ? liveInfo.streams[card.id] || "" : "";
  const cmd = card.meta?.shell?.command || parsed?.body || card.text.replace(/^\/(sh|term)(?:\s*\[[^\]]*\])*\s*/, "");
  const stdout = liveMirror || textOf(card.meta?.shell?.stdout ?? (typeof card.lastOutput === "string" ? card.lastOutput : ""));
  const stderr = textOf(card.meta?.shell?.stderr);
  // A number or nothing: the exit code goes into markup.
  const rawExit = card.meta?.shell?.exitCode;
  const exitCode = typeof rawExit === "number" && Number.isFinite(rawExit) ? Math.trunc(rawExit) : null;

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
    exitCode !== null
      ? `<span style="float:right;font-size:10px;padding:0 5px;border-radius:4px;background:${
          exitCode === 0 ? "rgba(74,222,128,0.2)" : "rgba(248,113,113,0.2)"
        };color:${exitCode === 0 ? "var(--term-ok)" : "var(--term-err)"}">exit ${exitCode}</span>`
      : "";

  face.innerHTML = `
    <div class="term-cmd">${exitBadge}$ ${escapeHtml(cmd || "(empty command)")}</div>
    ${stdout ? `<div class="term-stdout">${escapeHtml(stdout)}</div>` : ""}
    ${stderr ? `<div class="term-stderr">${escapeHtml(stderr)}</div>` : ""}
    ${!stdout && !stderr ? `<div style="color:var(--term-muted);font-style:italic">No output yet.</div>` : ""}
  `;
  wrap.appendChild(face);

  const bar = document.createElement("div");
  bar.className = "term-focus-bar";
  bar.innerHTML = `
    <span class="term-focus-prompt" aria-hidden="true">$</span>
    <input class="term-focus-input" type="text" aria-label="Shell command" value="${escapeHtml(cmd.replace(/\n/g, " "))}" placeholder="Shell command…" />
    <span class="term-focus-hint">↵ run · Esc exit</span>
  `;
  const input = bar.querySelector<HTMLInputElement>(".term-focus-input")!;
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

const openChatSettings = new Set<string>();
const openPromptCards = new Set<string>();
const voiceUnmount = new WeakMap<HTMLElement, () => void>();

const VOICE_MIC_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="21"/><line x1="8" y1="21" x2="16" y2="21"/></svg>`;

function renderChatCard(
  el: HTMLElement,
  card: Card,
  parsed: ParsedCard | undefined,
  trust: TrustState | undefined,
  isProposal: boolean,
  isFocused: boolean,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  voiceUnmount.get(el)?.();
  voiceUnmount.delete(el);
  const { doc } = state.snapshot;
  const harnesses = state.activeHarnesses ?? state.snapshot.harnesses;
  const messages: ChatMessage[] = Array.isArray(card.meta?.chatMessages)
    ? card.meta.chatMessages.filter((m): m is ChatMessage => typeof m === "object" && m !== null)
    : [];
  const headerSpec = parseAgentHeaderLine(card.text, harnesses, doc.defaults);
  const harnessEntry = findHarnessEntry(harnesses, headerSpec.harness);
  const eff = harnessEntry ? effectiveAgentDefaults(harnessEntry, doc.defaults, headerSpec) : null;
  const resolvedModel = eff?.model || headerSpec.model || "";
  const shortModel = resolvedModel ? resolvedModel.replace(/:latest$/, "") : "AI";

  // Zoomed-out LOD (< 0.48) when not focused
  if (state.zoom < 0.48 && !isFocused) {
    const lod = document.createElement("div");
    lod.className = "chat-lod-summary";
    const lastMsg = messages[messages.length - 1];
    const preview = lastMsg
      ? textOf(lastMsg.text).replace(/\s+/g, " ").slice(0, 140)
      : "Open or zoom in to chat…";
    lod.innerHTML = `
      <div class="chat-lod-head">
        <div class="chat-lod-title">${escapeHtml(parsed?.title && !parsed.title.startsWith("/chat") ? parsed.title : "Chat")}</div>
        <button type="button" class="chat-lod-focus" data-action="chat-focus" aria-label="Focus chat">Open ⤢</button>
      </div>
      <div class="chat-lod-meta">${messages.length} message${messages.length === 1 ? "" : "s"}${resolvedModel ? ` · ${escapeHtml(shortModel)}` : ""}</div>
      <div class="chat-lod-preview">${escapeHtml(preview)}</div>
    `;
    const lodFocus = lod.querySelector<HTMLButtonElement>(".chat-lod-focus");
    lodFocus?.addEventListener("pointerdown", (e) => e.stopPropagation());
    lodFocus?.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onChatFocus(card);
    });
    el.appendChild(lod);
    return;
  }

  // Incoming wire count — O(deg) via spatialIndex!
  let incomingWireCount = 0;
  if (state.spatialIndex) {
    const incident = state.spatialIndex.getIncidentWires(card.id);
    for (let i = 0; i < incident.length; i++) {
      if (incident[i].toId === card.id) incomingWireCount++;
    }
  } else {
    for (let i = 0; i < doc.wires.length; i++) {
      if (doc.wires[i].toId === card.id) incomingWireCount++;
    }
  }

  const chatScope = liveScope(card, state.spatialIndex);
  const otherPeopleInChat = messages.some((m) => m.role === "user" && m.author && (!LIVE || m.author !== LIVE.h));
  const effAiMode: "auto" | "mention" = card.meta?.chatAiMode ?? "auto";
  const isOwnerHere = !(__SITE__ && LIVE && isMember());
  const isMemberOwnChat = Boolean(__SITE__ && LIVE && liveInfo.role === "member" && liveInfo.me && card.author === `agent:${liveInfo.me}`);
  const canSummonAi = !__SITE__ || (Boolean(LIVE) && liveInfo.role !== "collab" && liveInfo.role !== "");
  const canConfigChat = isOwnerHere || isMemberOwnChat;

  // 1. Clean Single-Row Room Header (draggable handle)
  const head = document.createElement("div");
  head.className = "chat-card-header";
  head.dataset.cardDrag = card.id;

  const headLeft = document.createElement("div");
  headLeft.className = "chat-header-left";

  const rawTitle = parsed?.title || "";
  const displayTitle =
    rawTitle && !rawTitle.trim().toLowerCase().startsWith("/chat")
      ? rawTitle
      : "Chat";

  const titleBtn = document.createElement("button");
  titleBtn.type = "button";
  titleBtn.className = "chat-title-btn";
  titleBtn.textContent = displayTitle;
  titleBtn.title = "Rename chat room";
  titleBtn.setAttribute("aria-label", "Rename chat room");
  titleBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    handlers.onChatEditTitle(card);
  });
  headLeft.appendChild(titleBtn);

  const chatProv = provChipLabel(card, collaboratorOf(card));
  if (chatProv) {
    const pChip = document.createElement("button");
    pChip.type = "button";
    pChip.className = "fw-prov-chip";
    pChip.dataset.provCard = card.id;
    pChip.title = provTitle(chatProv);
    pChip.textContent = chatProv;
    headLeft.appendChild(pChip);
  }
  head.appendChild(headLeft);

  const controls = document.createElement("div");
  controls.className = "chat-header-controls";
  controls.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("button, select")) e.stopPropagation();
  });
  controls.addEventListener("click", (e) => e.stopPropagation());

  // Collapsible Room & AI Settings Drawer (keeps the room clean by default)
  const drawer = document.createElement("div");
  drawer.className = `chat-settings-drawer${openChatSettings.has(card.id) ? " open" : ""}`;
  drawer.addEventListener("pointerdown", (e) => e.stopPropagation());
  drawer.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("[data-scope-card]")) e.stopPropagation();
  });

  const drawerTop = document.createElement("div");
  drawerTop.className = "chat-drawer-row";

  if (canConfigChat && !isProposal) {
    const modeChip = document.createElement("button");
    modeChip.type = "button";
    modeChip.className = "scope-chip";
    modeChip.textContent = effAiMode === "auto" ? "✦ Auto AI" : "💬 @ai only";
    modeChip.title =
      effAiMode === "auto"
        ? "AI replies automatically · Click for human room mode (@ai asks AI)"
        : "Room mode: mention @ai or tap ✦ to ask AI · Click for Auto AI";
    modeChip.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onChatSend(card.id, "", { chatAiMode: effAiMode === "auto" ? "mention" : "auto" });
    });
    drawerTop.appendChild(modeChip);
  }

  if (chatScope) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "scope-chip";
    chip.dataset.scopeCard = card.id;
    chip.title = "What AI sees in this room";
    chip.textContent = scopeChip(chatScope);
    drawerTop.appendChild(chip);
  } else if (incomingWireCount > 0) {
    const wirePill = document.createElement("span");
    wirePill.className = `chat-wired-pill${card.status === "stale" ? " stale" : ""}`;
    wirePill.textContent = card.status === "stale" ? "Context updated" : `${incomingWireCount} wired`;
    drawerTop.appendChild(wirePill);
  }

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "chat-drawer-btn";
  clearBtn.dataset.action = "chat-clear";
  clearBtn.setAttribute("aria-label", "Clear chat transcript");
  clearBtn.title = "Clear messages";
  clearBtn.textContent = "↺ Clear";
  clearBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    handlers.onChatClear(card.id);
  });
  drawerTop.appendChild(clearBtn);
  drawer.appendChild(drawerTop);

  if (canConfigChat && harnesses && harnesses.length > 0) {
    const pickRow = document.createElement("div");
    pickRow.className = "chat-drawer-row";
    const hSel = document.createElement("select");
    hSel.className = "agent-picker-select";
    hSel.setAttribute("aria-label", "Chat harness");
    const mSel = document.createElement("select");
    mSel.className = "agent-picker-select";
    mSel.setAttribute("aria-label", "Chat model");
    const eSel = document.createElement("select");
    eSel.className = "agent-picker-select";
    eSel.setAttribute("aria-label", "Chat effort");

    populateAgentSelects(hSel, mSel, eSel, card.text, harnesses, doc.defaults);

    hSel.addEventListener("change", () => {
      handlers.onAgentSpecChange(card, { harness: hSel.value, model: null, effort: null });
    });
    mSel.addEventListener("change", () => {
      handlers.onAgentSpecChange(card, { harness: hSel.value || undefined, model: mSel.value || null });
    });
    eSel.addEventListener("change", () => {
      handlers.onAgentSpecChange(card, { effort: eSel.value || null });
    });

    pickRow.appendChild(hSel);
    pickRow.appendChild(mSel);
    pickRow.appendChild(eSel);
    drawer.appendChild(pickRow);
  }
  if (isOwnerHere || isMemberOwnChat || (canSummonAi && !isProposal)) {
    const permRow = document.createElement("div");
    permRow.className = "chat-drawer-row";
    const pSel = document.createElement("select");
    pSel.className = "agent-picker-select";
    pSel.setAttribute("aria-label", "Permissions");
    pSel.innerHTML = `<option value="plan">Plan (read)</option><option value="accept-edits">Edit files</option><option value="auto">Full auto</option>`;
    pSel.value = headerSpec.mode || "plan";
    pSel.addEventListener("change", () => {
      handlers.onAgentSpecChange(card, { mode: pSel.value === "plan" ? null : pSel.value });
    });
    const cwdInp = document.createElement("input");
    cwdInp.type = "text";
    cwdInp.className = "agent-picker-select";
    cwdInp.style.cssText = "flex:1;min-width:110px;font-family:var(--font-mono);font-size:11px";
    cwdInp.placeholder = "Folder…";
    cwdInp.value = headerSpec.cwd || "";
    const commitCwd = () => {
      const v = cwdInp.value.trim();
      if (v !== (headerSpec.cwd || "")) handlers.onAgentSpecChange(card, { cwd: v || null });
    };
    cwdInp.addEventListener("blur", commitCwd);
    cwdInp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); commitCwd(); cwdInp.blur(); }
    });
    permRow.append(pSel, cwdInp);
    drawer.appendChild(permRow);
  }

  // Quiet AI/Room Pill in header (1 click opens room & AI settings)
  const roomPill = document.createElement("button");
  roomPill.type = "button";
  roomPill.className = `chat-room-pill${openChatSettings.has(card.id) ? " active" : ""}`;
  roomPill.textContent = effAiMode === "auto" ? `✦ ${shortModel}` : "@ai";
  roomPill.title = "Room & AI settings";
  roomPill.setAttribute("aria-expanded", String(openChatSettings.has(card.id)));
  roomPill.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = drawer.classList.toggle("open");
    roomPill.classList.toggle("active", isOpen);
    roomPill.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) openChatSettings.add(card.id);
    else openChatSettings.delete(card.id);
  });
  controls.appendChild(roomPill);

  const focusBtn = document.createElement("button");
  focusBtn.type = "button";
  focusBtn.className = "chat-icon-btn";
  focusBtn.dataset.action = "chat-focus";
  focusBtn.setAttribute("aria-label", isFocused ? "Exit" : "Expand");
  focusBtn.title = isFocused ? "Exit (Esc)" : "Fullscreen";
  focusBtn.textContent = isFocused ? "✕" : "⤢";
  focusBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    handlers.onChatFocus(card);
  });
  controls.appendChild(focusBtn);

  const needsComputer = __SITE__ && Boolean(state.needsInstall) && !isProposal && !(liveInfo.role === "member" && liveInfo.myRunner);
  if (needsComputer) head.appendChild(needsInstallStamp(card.id));
  head.appendChild(controls);
  el.appendChild(head);
  el.appendChild(drawer);

  // Proposal gate banner
  if (isProposal && !theirsHere()) {
    const pBanner = document.createElement("div");
    pBanner.className = "chat-proposal-banner";
    const who = card.author && card.author !== "user" ? formatHarnessName(card.author) : "An agent";
    const pText = document.createElement("span");
    pText.textContent = __SITE__ && LIVE && isMember() ? memberProposal(who, trust === "changed_since_adopted", "this chat") : proposalSentence(card.author, who, trust === "changed_since_adopted", "this chat");
    pBanner.appendChild(pText);
    const adoptBtn = document.createElement("button");
    adoptBtn.type = "button";
    adoptBtn.className = "proposal-btn";
    adoptBtn.textContent = "Adopt";
    adoptBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onAdoptCard(card);
    });
    pBanner.appendChild(adoptBtn);
    el.appendChild(pBanner);
  }

  // Error banner (hidden while actively running/queued)
  const liveRun = __SITE__ && LIVE ? liveInfo.runs[card.id] : undefined;
  const isBusy = card.status === "running" || card.status === "queued" || Boolean(liveRun);
  if (card.status === "error" && card.lastError && !isBusy) {
    const errDiv = document.createElement("div");
    errDiv.className = "card-error-banner";
    errDiv.style.margin = "8px 12px 0";
    errDiv.textContent = card.lastError;
    el.appendChild(errDiv);
  }

  // 2. Clean Human + AI Conversation Thread
  const transcript = document.createElement("div");
  transcript.className = "chat-transcript";
  transcript.dataset.chatTranscript = card.id;
  transcript.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>(
      '[data-action="chat-drop-msg"], [data-action="chat-drop-split"]',
    );
    if (btn) flashBtnLabel(btn, "Added ✓");
  });

  if (messages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "chat-empty";
    const hint =
      effAiMode === "auto"
        ? "Write a message below. Anyone here can join."
        : "Chat freely with people here. Mention @ai to bring in AI.";
    empty.innerHTML = `<div class="chat-empty-title">Start a conversation</div><div class="chat-empty-meta">${escapeHtml(hint)}</div>`;
    transcript.appendChild(empty);
  } else {
    for (const msg of messages) {
      if (msg.role === "user") {
        const isMine = !msg.author || (__SITE__ && LIVE ? msg.author === LIVE.h : true);
        const wrap = document.createElement("div");
        wrap.className = `chat-msg-row ${isMine ? "is-mine" : "is-other"}`;
        if (msg.author && (!isMine || otherPeopleInChat)) {
          const who = document.createElement("div");
          who.className = "chat-sender-label";
          who.textContent = `@${msg.author}`;
          wrap.appendChild(who);
        }
        const uEl = document.createElement("div");
        uEl.className = `chat-turn-user ${isMine ? "is-mine" : "is-other"}`;
        if (/\[\[tink:/.test(msg.text)) {
          uEl.innerHTML = replaceTinkTagsHtml(escapeHtml(msg.text));
        } else {
          uEl.textContent = msg.text;
        }
        wrap.appendChild(uEl);
        const uAct = document.createElement("div");
        uAct.className = "chat-turn-actions";
        uAct.innerHTML = `<button type="button" class="chat-action-btn chat-action-drop" data-action="chat-drop-msg" data-card-id="${escapeHtml(card.id)}" data-msg-id="${escapeHtml(msg.id)}">Make a Tink</button>`;
        wrap.appendChild(uAct);
        transcript.appendChild(wrap);
      } else {
        const aEl = document.createElement("div");
        aEl.className = "chat-turn-assistant";

        const aiLabel = document.createElement("div");
        aiLabel.className = "chat-sender-label is-ai";
        aiLabel.textContent = `✦ ${(msg.model || resolvedModel || "AI").replace(/:latest$/, "")}`;
        aEl.appendChild(aiLabel);

        const mdEl = document.createElement("div");
        mdEl.className = "chat-md";
        const cleanMsgText = msg.text.trim().replace(/^```(?:text|txt)\n([\s\S]*?)\n```$/i, "$1");
        mdEl.innerHTML = replaceTinkTagsHtml(renderChatMarkdown(cleanMsgText));
        aEl.appendChild(mdEl);

        // Quiet hover-reveal actions
        const footer = document.createElement("div");
        footer.className = "chat-turn-actions";

        const metaSpan = document.createElement("span");
        metaSpan.className = "chat-turn-meta";
        if (typeof msg.durationMs === "number" && msg.durationMs > 0) {
          metaSpan.textContent =
            msg.durationMs >= 1000
              ? `${(msg.durationMs / 1000).toFixed(1)}s`
              : `${msg.durationMs}ms`;
        }
        footer.appendChild(metaSpan);

        const btns = document.createElement("div");
        btns.className = "chat-turn-btns";
        const ids = `data-card-id="${escapeHtml(card.id)}" data-msg-id="${escapeHtml(msg.id)}"`;
        const listCount = cleanMsgText
          .split("\n")
          .filter((l) => /^\s*(?:[-*•]|\d+[.)])\s+\S/.test(l)).length;
        const splitBtn =
          listCount >= 2 && listCount <= 16
            ? `<button type="button" class="chat-action-btn chat-action-drop" data-action="chat-drop-split" ${ids}>+ Add ${listCount} Tinks</button>`
            : "";
        const undoBtn = msg === messages[messages.length - 1] && !isMember()
          ? `<button type="button" class="chat-action-btn" data-action="chat-undo" ${ids}>Undo</button>`
          : "";
        btns.innerHTML = `<button type="button" class="chat-action-btn" data-action="chat-copy-msg" ${ids}>Copy</button><button type="button" class="chat-action-btn chat-action-drop" data-action="chat-drop-msg" ${ids}>+ Add Tink</button>${splitBtn}${undoBtn}`;

        footer.appendChild(btns);
        aEl.appendChild(footer);
        transcript.appendChild(aEl);
      }
    }
  }

  // Live Thinking / Streaming Indicator
  const streamText =
    liveRun?.s === "running" || (!__SITE__ && card.status === "running")
      ? liveInfo.streams[card.id] || ""
      : "";
  const voiceConv = __SITE__ && LIVE
    ? `chat:${LIVE.h}/${LIVE.s}:${card.id}`
    : `chat:${state.snapshot.doc.name}:${card.id}`;
  let lastUserMsgId = "";
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === "user") {
      lastUserMsgId = messages[i]!.id || String(i);
      break;
    }
  }
  const voiceTurnId = `turn_${lastUserMsgId || "0"}`;
  const lastChatMsg = messages[messages.length - 1];
  const wVoice = window as unknown as {
    __tinkVoiceMount?: (c: HTMLElement, opts: { conv: string; target: { send: (t: string) => void; stop: () => void; isBusy: () => boolean }; disabled?: boolean; statusEl?: HTMLElement | null }) => () => void;
    __tinkVoiceFeed?: (conv: string, feed: { turnId: string; text: string; done: boolean; busy: boolean }) => void;
  };
  if (wVoice.__tinkVoiceFeed) {
    if (streamText) {
      wVoice.__tinkVoiceFeed(voiceConv, { turnId: voiceTurnId, text: streamText, done: false, busy: true });
    } else if (lastChatMsg && lastChatMsg.role === "assistant" && !isBusy) {
      wVoice.__tinkVoiceFeed(voiceConv, { turnId: voiceTurnId, text: textOf(lastChatMsg.text), done: true, busy: false });
    } else if (isBusy) {
      wVoice.__tinkVoiceFeed(voiceConv, { turnId: voiceTurnId, text: "", done: false, busy: true });
    }
  }
  if (streamText) {
    const aEl = document.createElement("div");
    aEl.className = "chat-turn-assistant";
    const aiLabel = document.createElement("div");
    aiLabel.className = "chat-sender-label is-ai";
    aiLabel.textContent = `✦ ${shortModel}`;
    aEl.appendChild(aiLabel);
    const mdEl = document.createElement("div");
    mdEl.className = "chat-md";
    mdEl.innerHTML = renderChatMarkdown(streamText);
    aEl.appendChild(mdEl);
    transcript.appendChild(aEl);
  } else if (isBusy) {
    const think = document.createElement("div");
    think.className = "chat-thinking";
    const effRunner = liveInfo.role === "member" ? (liveInfo.myRunner || liveInfo.runner) : liveInfo.runner;
    const ownerOffline = __SITE__ && LIVE && liveRun?.s === "asked" && !effRunner;
    const streamLine =
      __SITE__ && LIVE && liveRun?.s === "running"
        ? (liveInfo.streams[card.id] || "")
            .replace(/\x1b\[[0-9;]*m/g, "")
            .trim()
            .split("\n")
            .filter(Boolean)
            .slice(-2)
            .join(" · ")
            .slice(0, 180)
        : "";
    const labelText =
      liveRun?.s === "waiting"
        ? `Waiting for approval on ${liveRun.name || "your computer"}…`
        : ownerOffline
          ? liveInfo.role === "owner" || isMemberOwnChat
            ? "Your computer is offline…"
            : `@${LIVE?.h || "owner"}'s computer is offline…`
          : card.status === "queued" || liveRun?.s === "asked"
            ? "Queued…"
            : streamLine || "Thinking…";
    think.innerHTML = `<span>${escapeHtml(labelText)}</span>${!ownerOffline && shortModel && shortModel !== "AI" ? `<span class="chat-thinking-sub">${escapeHtml(shortModel)}</span>` : ""}`;
    transcript.appendChild(think);
  }

  el.appendChild(transcript);

  // What the per-run picture limits left out of the last turn (meta.notice).
  const chatNotice = uxMeta(card.meta).notice;
  if (chatNotice) {
    const n = document.createElement("div");
    n.className = "card-notice";
    n.textContent = chatNotice;
    el.appendChild(n);
  }

  if (__SITE__ && LIVE && needsComputer) liveComputer(el, card, handlers);

  // In the local-only static site preview (/app/?local=1) or for signed-out readers, a chat cannot be posted to.
  const canPostChat = !__SITE__ || (Boolean(LIVE) && Boolean(liveInfo.role));
  if (needsComputer && !canPostChat) {
    if (!LIVE) el.appendChild(installRow(handlers));
    return;
  }

  // 3. Agnostic Room Composer
  const composer = document.createElement("div");
  composer.className = "chat-composer";

  const textarea = document.createElement("textarea");
  textarea.className = "chat-composer-input";
  textarea.dataset.chatComposer = card.id;
  textarea.rows = 1;
  textarea.disabled = isProposal;
  textarea.setAttribute("aria-label", "Chat message input");
  textarea.placeholder =
    effAiMode === "auto" && isOwnerHere
      ? "Message…"
      : "Message… (@ai for AI)";
  textarea.title = "Enter to send · Shift+Enter for newline";
  textarea.value = state.chatDrafts.get(card.id) || "";

  const autoGrow = () => {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(110, Math.max(36, textarea.scrollHeight))}px`;
  };
  textarea.addEventListener("input", () => {
    autoGrow();
    handlers.onChatDraftChange(card.id, textarea.value);
  });

  const triggerSend = (forceAi = false) => {
    if (isProposal) return;
    const text = textarea.value.trim();
    const wantsAi = forceAi || effAiMode === "auto" || /(?:^|\s)@ai\b/i.test(text);
    if (wantsAi && isBusy) return;
    if (!text && !(forceAi && messages.length > 0)) return;
    el.querySelector(".card-error-banner")?.remove();
    textarea.value = "";
    autoGrow();
    handlers.onChatDraftChange(card.id, "");
    handlers.onChatSend(card.id, text, forceAi ? { askAi: true } : undefined);
  };

  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      triggerSend();
    }
  });
  composer.appendChild(textarea);

  const voiceSlot = document.createElement("span");
  voiceSlot.className = "tk-voice-slot";
  const voiceLine = document.createElement("div");
  voiceLine.className = "tk-voice-line";
  voiceLine.hidden = true;
  if (canSummonAi) {
    const voiceTarget = {
      send: (spoken: string) => {
        el.querySelector(".card-error-banner")?.remove();
        handlers.onChatSend(card.id, spoken, { askAi: true });
      },
      stop: () => handlers.onCancelCard(card.id),
      isBusy: () => isBusy,
    };
    if (wVoice.__tinkVoiceMount) {
      voiceUnmount.set(el, wVoice.__tinkVoiceMount(voiceSlot, { conv: voiceConv, target: voiceTarget, disabled: isProposal, statusEl: voiceLine }));
    } else {
      const micBtn = document.createElement("button");
      micBtn.type = "button";
      micBtn.className = "chat-mic-btn";
      micBtn.disabled = isProposal;
      micBtn.title = "Start live voice conversation";
      micBtn.setAttribute("aria-label", "Start live voice conversation");
      micBtn.innerHTML = VOICE_MIC_SVG;
      micBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      micBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void rarePart().then((r) => {
          if (voiceSlot.isConnected) {
            voiceUnmount.get(el)?.();
            voiceUnmount.set(el, r.mountVoiceControl(voiceSlot, { conv: voiceConv, target: voiceTarget, disabled: isProposal, statusEl: voiceLine }));
          }
          if (lastChatMsg && lastChatMsg.role === "assistant" && !isBusy) {
            r.feedVoiceTurn(voiceConv, { turnId: voiceTurnId, text: "", done: true, busy: false });
          }
          return r.tapVoice(voiceConv, voiceTarget);
        }).catch(() => {});
      });
      voiceSlot.appendChild(micBtn);
      void rarePart().then((r) => {
        if (voiceSlot.isConnected && !voiceUnmount.has(el)) {
          voiceUnmount.set(el, r.mountVoiceControl(voiceSlot, { conv: voiceConv, target: voiceTarget, disabled: isProposal, statusEl: voiceLine }));
          if (lastChatMsg && lastChatMsg.role === "assistant" && !isBusy) {
            r.feedVoiceTurn(voiceConv, { turnId: voiceTurnId, text: "", done: true, busy: false });
          }
        }
      }).catch(() => {});
    }
    composer.appendChild(voiceSlot);
  }

  if (effAiMode === "mention" && canSummonAi && !isBusy) {
    const aiBtn = document.createElement("button");
    aiBtn.type = "button";
    aiBtn.className = "chat-ai-btn";
    aiBtn.disabled = isProposal;
    aiBtn.title = "Ask AI to reply";
    aiBtn.setAttribute("aria-label", "Ask AI");
    aiBtn.textContent = "✦";
    aiBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      triggerSend(true);
    });
    composer.appendChild(aiBtn);
  }

  const actionBtn = document.createElement("button");
  actionBtn.type = "button";
  if (isBusy && effAiMode === "auto" && isOwnerHere) {
    actionBtn.className = "chat-send-btn stop";
    actionBtn.dataset.action = "cancel-card";
    actionBtn.setAttribute("aria-label", "Stop chat generation");
    actionBtn.textContent = "■";
    actionBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      handlers.onCancelCard(card.id);
    });
  } else {
    actionBtn.className = "chat-send-btn";
    actionBtn.dataset.action = "chat-send";
    actionBtn.disabled = isProposal || (effAiMode === "auto" && isBusy);
    actionBtn.setAttribute("aria-label", "Send chat message");
    actionBtn.textContent = "↑";
    actionBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      triggerSend();
    });
  }
  composer.appendChild(actionBtn);
  el.appendChild(composer);
  if (canSummonAi) el.appendChild(voiceLine);
}

let anchorMemo: { cards: unknown; n: number; chosen: string | undefined; id: string | undefined } | null = null;
/** The anchor's id, worked out once per version of the Tinks (a draw that only moves the camera reuses it). */
export function anchorIdOf(doc: EnrichedFieldSnapshot["doc"]): string | undefined {
  if (!anchorMemo || anchorMemo.cards !== doc.cards || anchorMemo.n !== doc.cards.length || anchorMemo.chosen !== doc.anchorTinkId) {
    anchorMemo = { cards: doc.cards, n: doc.cards.length, chosen: doc.anchorTinkId, id: anchorOf(doc)?.id };
  }
  return anchorMemo.id;
}

export function renderCards(
  container: HTMLElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc, parsed: parsedMap, cardTrust } = state.snapshot;
  const rawCards = state.visibleCards ?? doc.cards;
  const cardsToRender: Card[] = [];
  for (let i = 0; i < rawCards.length; i++) {
    if (!isCardHiddenForDoc(doc, rawCards[i], state.spatialIndex)) cardsToRender.push(rawCards[i]);
  }
  const anchorId = anchorIdOf(doc);
  const keepCardIds = new Set<string>();
  for (let i = 0; i < cardsToRender.length; i++) keepCardIds.add(cardsToRender[i].id);

  // Unmount off-screen or deleted cards
  for (const [id, entry] of mountedCards.entries()) {
    if (!keepCardIds.has(id)) {
      voiceUnmount.get(entry.el)?.();
      voiceUnmount.delete(entry.el);
      liveBrowserLru.delete(id);
      scrubBrowserIframesIn(entry.el);
      entry.el.remove();
      mountedCards.delete(id);
    }
  }

  // Only chat and shell Tinks draw less when small. Every other Tink is the same at any zoom, so
  // crossing these lines must not rebuild it (it used to rebuild every Tink in view, pictures and all).
  const zoomLodBucket =
    state.zoom < 0.48 ? 0 : state.zoom < 0.55 ? 1 : 2;
  const newlyMounted: Array<{ id: string; el: HTMLElement }> = [];

  for (let i = 0; i < cardsToRender.length; i++) {
    const card = cardsToRender[i];
    let contentSig = "";
    try {
      const parsed = parsedMap[card.id];
      const kind: CardKind = parsed?.kind || "idea";
      const trust: TrustState | undefined = cardTrust[card.id];
      const isMemberOwnTink = Boolean(__SITE__ && LIVE && liveInfo.role === "member" && liveInfo.me && card.author === `agent:${liveInfo.me}`);
      const isProposal = !isMemberOwnTink && (trust === "proposal" || trust === "changed_since_adopted");
      const isSelected = state.selectedCardIds.has(card.id);
      const isFocused = state.focusedCardId === card.id;
      const isWireTarget = state.wireTargetCardId === card.id;
      const isFileDrop = state.fileDropCardId === card.id;
      const isExpanded = state.expandedResultIds.has(card.id);

      const msgCount = card.meta?.chatMessages?.length ?? 0;
      const attCount = card.meta?.attachments?.length ?? 0;
      const unfurlCount = card.meta?.unfurls ? Object.keys(card.meta.unfurls).length : 0;
      const incCount = state.spatialIndex
        ? (state.spatialIndex.wiresByNodeId.get(card.id)?.size ?? 0)
        : 0;
      const effW = effectiveCardWidth(card, kind);
      const hasVisualMedia = isMediaTink(card, parsed);
      // A stranger's web picture shows as a link on its card, with the Adopt that draws it.
      const strangers = strangerMedia(card).length > 0;
      // Moderation (the owner's page): the service hides this Tink from everyone else, and says why.
      const held = __SITE__ && LIVE ? liveInfo.held[card.id] : undefined;
      const framelessImg = !strangers && !held && isFramelessMediaTink(card, parsed);
      const isPlayingVideo = Boolean(state.playingVideoCardIds?.has(card.id));
      const isEmbedRestricted = Boolean(state.embedRestrictedVideoIds?.has(card.id));
      const isPdfQuotesOpen = Boolean(state.pdfQuoteOpenCardIds?.has(card.id));
      let pdfSig = "";
      if (handlers.resolvePdfPreview) {
        for (const att of card.meta?.attachments ?? []) {
          if (isPdfAttachment(att)) {
            const pv = handlers.resolvePdfPreview(att.assetId, handlers.resolveAssetUrl?.(att.assetId) ?? null, card.id);
            pdfSig += pv === null ? "0" : pv === "unavailable" ? "u" : String(pv.pages.length);
          }
        }
        for (const u of Object.values(card.meta?.unfurls ?? {})) {
          if (isPdfUnfurl(u) && u.previewAssetId) {
            const pv = handlers.resolvePdfPreview(u.previewAssetId, handlers.resolveAssetUrl?.(u.previewAssetId) ?? null, card.id);
            pdfSig += pv === null ? "0" : pv === "unavailable" ? "u" : String(pv.pages.length);
          }
        }
        if (__SITE__) {
          for (const pdf of extractDirectPdfUrls(card.text)) {
            const pv = handlers.resolvePdfPreview(pdf.url, pdf.url, card.id);
            pdfSig += pv === null ? "0" : pv === "unavailable" ? "u" : String(pv.pages.length);
          }
        }
      }
      const deep = card.meta?.deep;
      let portalSig = `${pathMarks[card.id] ?? ""}${deep ? `deep:${handlers.resolveFieldPreview?.(deep)?.cardCount ?? "?"}` : ""}`;
      const tAddr = __SITE__ && tinkingAddress(card.text.trim());
      if (tAddr) portalSig += handlers.resolveTinkFace?.(tAddr) ? "f" : "-";
      if (
        handlers.resolveFieldPreview &&
        (card.text.includes("[[field:") || /^\s*\/(?:portal|board|field|doorway)\s/i.test(card.text))
      ) {
        for (const tf of extractFieldPortalTargets(card.text)) {
          const fp = handlers.resolveFieldPreview(tf);
          portalSig += fp ? `${fp.title}:${fp.cardCount}:${fp.boxCount}:${fp.wireCount}` : "0";
        }
      }
      let tableSig = "";
      if (
        card.lastOutput !== null &&
        card.lastOutput !== undefined &&
        typeof card.lastOutput === "object" &&
        (kind === "data" || kind === "compute" || kind === "result" || kind === "agent")
      ) {
        const tb = computeTableBudgets(card, effW, isExpanded);
        tableSig = `${tb.cols}x${tb.rows}`;
      }
      const appleNoteSig = card.meta?.appleNote
        ? `${card.meta.appleNote.title}|${card.meta.appleNote.folder ?? ""}|${card.meta.appleNote.sharedUrl ?? ""}`
        : "";
      const sketchSig = card.meta?.sketch ? `sk:${card.meta.sketch.strokes.length}` : "";
      const ts = card.meta?.textStyle;
      const tsSig = ts ? JSON.stringify(ts) : "";
      const pv = card.meta?.provenance;
      const provSig = `${card.meta?.collaborator ?? ""}:${pv ? `${pv.author ?? ""}/${pv.originHandle ?? ""}/${pv.originField ?? ""}/${pv.forkedFromHandle ?? ""}/${pathOpen[card.id] ?? ""}/${card.id === anchorId ? 1 : 0}` : ""}`;
      const isEditing = state.editingCardId === card.id;
      const snapSide = isWireTarget ? (state.wireTargetSide ?? null) : null;
      const sourceSide = state.wireSourceId === card.id ? (state.wireSourceSide ?? null) : null;
      const liveRunSig = __SITE__ && LIVE
        ? `${liveInfo.role}:${liveInfo.visibility}:${liveInfo.runs[card.id]?.s ?? ""}:${liveInfo.runs[card.id]?.name ?? ""}:${liveInfo.streams[card.id] ?? ""}:${liveInfo.runner?.name ?? ""}:${liveInfo.myRunner?.name ?? ""}:${state.activeHarnesses?.map((h) => h.id).join(",") ?? ""}`
        : !__SITE__ && card.status === "running"
          ? `local:${liveInfo.streams[card.id] ?? ""}`
          : "";
      const browserSpec = kind === "idea" ? extractBrowserCardSpec(card.text) : null;
      const cardEffW = browserSpec && !card.meta?.userResized ? Math.max(card.w || 520, 520) : effW;
      const selFocusSig = kind === "chat" || kind === "shell" ? `|${isFocused ? 1 : 0}` : "";
      contentSig = `${held ?? ""}|${liveRunSig}|${card.meta?.chatAiMode ?? ""}|${card.meta?.conjure ? 1 : 0}|${kind}|${tableSig}|${appleNoteSig}|${card.meta?.imageCardMode ?? ""}|${tsSig}|${provSig}|${isEditing ? 1 : 0}|${card.meta?.videoAutoplay ? 1 : 0}|${isPlayingVideo ? 1 : 0}|${isEmbedRestricted ? 1 : 0}|${isPdfQuotesOpen ? 1 : 0}|${card.meta?.audioTranscript ?? ""}|${card.meta?.pdfQuote?.page ?? ""}|${portalSig}|${sketchSig}|${pdfSig}|${card.updatedAt}|${card.text}|${card.status}|${card.color}|${card.lastRunAt ?? ""}|${card.lastError ?? ""}|${card.lastOutput !== null && card.lastOutput !== undefined ? 1 : 0}${selFocusSig}|${isExpanded ? 1 : 0}|${trust ?? ""}|${kind === "chat" || kind === "shell" ? zoomLodBucket : 2}|${msgCount}|${card.meta?.chatMessages?.at(-1)?.id ?? ""}|${attCount}|${unfurlCount}|${incCount}|${card.meta?.claimedBy ?? ""}|${card.meta?.selectedOption ?? ""}|${card.meta?.receipt?.finishedAt ?? ""}|${state.canMessage ? 1 : 0}|${uxSig(card, state)}`;

      const existing = mountedCards.get(card.id);
      const browserCtrl = browserSpec && existing?.el.classList.contains("is-browser-card") ? browserControllers.get(existing.el) : undefined;
      const blockedBrowser = Boolean(browserSpec && __SITE__ && isStrangers(card));
      if (browserCtrl && existing && browserCtrl.isBlocked() === blockedBrowser && browserCtrl.getUrl() === browserSpec!.url) {
        // In-place /browser update: viewport toggles, server put_card echoes, selection, focus, resize & wiring NEVER reload the live iframe!
        const el = existing.el;
        el.style.left = `${card.x}px`;
        el.style.top = `${card.y}px`;
        el.style.width = `${cardEffW}px`;
        el.style.height = `${Math.max(card.h || 460, 320)}px`;
        el.dataset.color = card.color || "paper";
        for (const [cls, on] of [
          ["selected", isSelected],
          ["focused-card", isFocused],
          ["is-editing", isEditing],
          ["user-resized", Boolean(card.meta?.userResized)],
          ["is-locked", Boolean(card.locked)],
          ["is-anchor", card.id === anchorId],
          ["is-proposal", isProposal],
          ["wire-target", isWireTarget],
          ["file-drop-target", isFileDrop],
        ] as const) {
          el.classList.toggle(cls, on);
        }
        for (const p of el.querySelectorAll<HTMLElement>(".fw-port")) {
          const side = p.dataset.portSide as WireSide | undefined;
          p.classList.toggle("is-snap-target", Boolean(side && snapSide === side));
          p.classList.toggle("is-port-source", Boolean(side && sourceSide === side));
        }
        browserCtrl.sync(card, browserSpec!, isFocused);
        existing.sig = contentSig;
        continue;
      }
      if (existing && existing.sig === contentSig) {
        // O(1) in-place position, selection, port & resize update — preserves WebGL2 3D contexts, playing videos/audio, maps, browser iframes & scroll!
        const el = existing.el;
        el.style.left = `${card.x}px`;
        el.style.top = `${card.y}px`;
        el.style.width = `${cardEffW}px`;
        for (const [cls, on] of [
          ["selected", isSelected],
          ["focused-card", isFocused],
          ["is-editing", isEditing],
          ["user-resized", Boolean(card.meta?.userResized)],
          ["is-locked", Boolean(card.locked)],
          ["is-anchor", card.id === anchorId],
          ["is-proposal", isProposal],
          ["wire-target", isWireTarget],
          ["file-drop-target", isFileDrop],
        ] as const) {
          el.classList.toggle(cls, on);
        }
        for (const p of el.querySelectorAll<HTMLElement>(".fw-port")) {
          const side = p.dataset.portSide as WireSide | undefined;
          p.classList.toggle("is-snap-target", Boolean(side && snapSide === side));
          p.classList.toggle("is-port-source", Boolean(side && sourceSide === side));
        }
        if (kind === "shell") {
          el.style.height = `${Math.max(card.h || 240, 140)}px`;
        } else if (kind === "chat") {
          el.style.height = `${Math.max(card.h || 500, 240)}px`;
        } else if (card.meta?.userResizedH && card.h) {
          el.classList.add("user-resized-h");
          el.style.height = `${Math.max(60, card.h)}px`;
        } else {
          el.classList.remove("user-resized-h");
          el.style.height = "auto";
        }
        continue;
      }

      const el = document.createElement("article");
      el.className = `field-card kind-${kind}`;
      if (card.meta?.userResized) el.classList.add("user-resized");
      if (card.locked) el.classList.add("is-locked");
      if (card.id === anchorId) el.classList.add("is-anchor");
      el.setAttribute("aria-label", faceLabel(faceOf(card)));
      if (isSelected) el.classList.add("selected");
      if (isEditing) el.classList.add("is-editing");
      applyCardTextStyle(el, ts);
      const collab = collaboratorOf(card);
      const pLabel = provChipLabel(card, collab, card.id === anchorId);
      if (collab) el.classList.add("is-collaborator");
      if (isProposal) el.classList.add("is-proposal");
      if (isWireTarget) el.classList.add("wire-target");
      if (isFileDrop) el.classList.add("file-drop-target");
      if (isFocused) el.classList.add("focused-card");
      const isLiveRunning = Boolean(__SITE__ && LIVE && liveInfo.runs[card.id]);
      if (card.status === "error" && !isLiveRunning) el.classList.add("has-error");
      const isPurePortal = kind === "idea" && isPureFieldPortalText(card.text);
      const hasAppleNoteUnfurl = Object.values(card.meta?.unfurls ?? {}).some((u) => u.kind === "apple_note");
      const isAppleNoteTink =
        kind === "idea" &&
        !isPurePortal &&
        !hasAppleNoteUnfurl &&
        !/^\s*(?:\/(?:notes|applenotes|applenote|anote)\s+)?https?:\/\/(?:www\.)?icloud\.com\/notes\//i.test(card.text) &&
        (Boolean(card.meta?.appleNote) || /^\s*\/(?:notes|applenotes|applenote|anote)(?:\s|$)/i.test(card.text));
      const is3dModel = has3dModelMedia(card);
      if (framelessImg && !browserSpec) {
        el.classList.add("is-frameless-image");
        if (is3dModel) el.classList.add("is-frameless-3d");
      }
      if (isPurePortal) el.classList.add("is-portal-card", "no-head");
      if (isAppleNoteTink) el.classList.add("is-apple-note-card");
      if (kind === "data" && card.lastOutput !== null && card.lastOutput !== undefined) {
        el.classList.add("has-table-output");
      }
      const rawNonTokenLines = card.text.split("\n").filter((l) => !isFileTokenLine(l));
      const rawVisibleChars = rawNonTokenLines.join("\n").trim().length;
      const isLongRawText =
        kind !== "shell" &&
        kind !== "chat" &&
        !browserSpec &&
        !framelessImg &&
        !isPurePortal &&
        (rawNonTokenLines.length > 12 || rawVisibleChars > 640);

      el.dataset.cardId = card.id;
      el.dataset.color = card.color || "paper";
      if (card.meta?.role === "hero") el.classList.add("is-hero");
      el.style.left = `${card.x}px`;
      el.style.top = `${card.y}px`;
      el.style.width = `${effW}px`;
      const finishMount = () => {
        appendFourSidePorts(el, card.id, snapSide, sourceSide);
        appendCardResizeHandles(el, card.id);
        if (existing) replaceTink(existing.el, el);
        else container.appendChild(el);
        mountedCards.set(card.id, { el, sig: contentSig });
        newlyMounted.push({ id: card.id, el });
      };

      if (kind === "shell") {
        el.style.height = `${Math.max(card.h || 240, 140)}px`;
      } else if (kind === "chat") {
        el.style.height = `${Math.max(card.h || 500, 240)}px`;
        renderChatCard(el, card, parsed, trust, isProposal, isFocused, state, handlers);
        if (__SITE__ && held) heldLine(el, held);
        finishMount();
        continue;
      } else if (card.meta?.userResizedH && card.h) {
        el.classList.add("user-resized-h");
        el.style.height = `${Math.max(60, card.h)}px`;
      } else {
        // Non-terminal Tinks hug their content naturally unless height-resized!
        el.style.height = "auto";
      }

      if (browserSpec) {
        el.classList.add("is-browser-card", "no-head");
        el.style.width = `${cardEffW}px`;
        el.style.height = `${Math.max(card.h || 460, 320)}px`;
        const body = document.createElement("div");
        body.className = "card-body";
        const stack = document.createElement("div");
        stack.className = "fw-media-stack";
        stack.appendChild(renderBrowserCardSegment(card, browserSpec, handlers, isFocused, el));
        body.appendChild(stack);
        el.appendChild(body);
        finishMount();
        continue;
      } else if (framelessImg) {
        el.classList.add("no-head");
        const body = document.createElement("div");
        body.className = "card-body";
        const mediaEl = renderMediaSegments(card, kind, handlers, true, isPlayingVideo, isEmbedRestricted, isPdfQuotesOpen);
        if (mediaEl) body.appendChild(mediaEl);
        el.appendChild(body);

        if (!el.querySelector(".fw-video-grip-bar")) {
          el.appendChild(buildMediaFloatingTools(card, handlers, { provLabel: pLabel, useVideoPopout: true }));
        }

        finishMount();
        continue;
      }

      // A button Tink: its label as a real button; the way out shown on hover or when selected.
      const button = kind === "idea" ? parseButton(card.text) : null;
      if (button) {
        el.classList.add("is-button-card", "no-head");
        const face = document.createElement("div");
        face.className = "tk-btn";
        face.textContent = button.label || "Button";
        const to = buttonDest(button.link, state);
        face.title = to ? `Opens ${to}` : button.refused ?? "No link yet";
        const go = document.createElement("button");
        go.type = "button";
        go.className = "tk-btn-go";
        go.textContent = to ? `↗ ${to}` : button.refused ? "Link not allowed" : "No link yet";
        go.setAttribute("aria-label", to ? `Follow the button: ${to}` : go.textContent);
        go.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onFollowButton?.(card.id);
        });
        el.append(face, go);
        if (__SITE__ && held) heldLine(el, held);
        finishMount();
        continue;
      }

      // Header
      const head = document.createElement("div");
      head.className = "card-head";
      head.dataset.cardDrag = card.id;

      const headLeft = document.createElement("div");
      headLeft.className = "card-head-left";

      const label = kindLabel(parsed, card.text);
      if (label) {
        const isTrig = kind === "trigger";
        const isPaused = Boolean(parsed?.triggerSpec?.paused);
        const pill = document.createElement(isTrig && handlers.onToggleTriggerPause ? "button" : "span");
        pill.className = `kind-pill kind-${kind}`;
        if (pill instanceof HTMLButtonElement) {
          pill.type = "button";
          pill.setAttribute("aria-pressed", String(isPaused));
          pill.title = isPaused ? "Paused · Click to resume schedule" : "Click to pause schedule";
          pill.addEventListener("pointerdown", (e) => e.stopPropagation());
          pill.addEventListener("click", (e) => {
            e.stopPropagation();
            handlers.onToggleTriggerPause?.(card);
          });
        }
        if (isTrig && !isPaused) {
          const nextIso = card.meta?.trigger?.nextFireAt;
          let targetMs = nextIso ? Date.parse(nextIso) : NaN;
          if (!Number.isFinite(targetMs)) {
            const iv = (card.text.split("\n")[0] || "").match(/(\d+)\s*(s|m|h|d)/i);
            const base = Date.parse(card.meta?.trigger?.lastFiredAt || card.createdAt || "") || Date.now();
            if (iv) {
              const u = iv[2]!.toLowerCase();
              const mult = u === "s" ? 1000 : u === "m" ? 60_000 : u === "h" ? 3_600_000 : 86_400_000;
              const step = Math.max(30_000, Number(iv[1]) * mult);
              targetMs = base + step;
              if (targetMs <= Date.now()) targetMs = base + Math.ceil((Date.now() - base + 1) / step) * step;
            }
          }
          if (Number.isFinite(targetMs)) {
            pill.dataset.trigAt = String(targetMs);
            pill.textContent = fmtCountdown(targetMs);
            const atTime = new Date(targetMs).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
            const runs = card.meta?.trigger?.count;
            pill.title = `Next run at ${atTime}${runs ? ` · Ran ${runs}×` : ""}${pill instanceof HTMLButtonElement ? " · Click to pause" : ""}`;
            ensureTrigTicker();
          } else {
            pill.textContent = label;
          }
        } else {
          pill.textContent = label;
        }
        headLeft.appendChild(pill);
      }

      if (pLabel) {
        const provChip = document.createElement("button");
        provChip.type = "button";
        provChip.className = "fw-prov-chip";
        provChip.dataset.provCard = card.id;
        provChip.title = provTitle(pLabel);
        provChip.textContent = pLabel;
        headLeft.appendChild(provChip);
      }

      // Someone else's Tink carries no chip: a proposal's own line says whose it is, and a thought from a
      // link or a file says it once (the site's arrival line).
      let promptReveal: HTMLElement | null = null;
      if (card.author && card.author !== "user" && card.author !== "imported" && (!collab || formatHarnessName(card.author) !== collab)) {
        const label = card.meta?.sourceModel || formatHarnessName(card.author);
        const promptText = card.meta?.sourcePrompt;
        if (promptText) {
          const isOpen = openPromptCards.has(card.id);
          const authorBtn = document.createElement("button");
          authorBtn.type = "button";
          authorBtn.className = `fw-author-chip has-prompt${isOpen ? " open" : ""}`;
          authorBtn.textContent = label;
          authorBtn.title = "Show prompt";
          authorBtn.setAttribute("aria-expanded", String(isOpen));
          const rev = document.createElement("div");
          rev.className = `fw-prompt-reveal${isOpen ? " open" : ""}`;
          rev.textContent = promptText;
          rev.addEventListener("pointerdown", (e) => e.stopPropagation());
          authorBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
          authorBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const now = rev.classList.toggle("open");
            authorBtn.classList.toggle("open", now);
            authorBtn.setAttribute("aria-expanded", String(now));
            if (now) openPromptCards.add(card.id);
            else openPromptCards.delete(card.id);
          });
          headLeft.appendChild(authorBtn);
          promptReveal = rev;
        } else {
          const authorChip = document.createElement("span");
          authorChip.className = "fw-author-chip";
          authorChip.textContent = label;
          headLeft.appendChild(authorChip);
        }
      }

      const hasClaimChip = Boolean(card.meta?.claimedBy && card.status === "running");
      if (hasClaimChip) {
        const claimChip = document.createElement("span");
        claimChip.className = "fw-claim-chip";
        claimChip.textContent = `${formatHarnessName(card.meta!.claimedBy!)} working…`;
        headLeft.appendChild(claimChip);
      }

      head.appendChild(headLeft);

      const headRight = document.createElement("div");
      headRight.className = "card-head-right";

      if (card.status === "running") {
        const stopBtn = mkBtn("card-inline-action stop", "Stop ■", () => handlers.onCancelCard(card.id));
        stopBtn.setAttribute("aria-label", `Stop running card ${card.id}`);
        headRight.appendChild(stopBtn);
      }

      const ux = uxMeta(card.meta);
      const unknownWord =
        kind === "idea"
          ? ux.unknownCommand?.word ?? (matchCommand(card.text.trimStart().split("\n")[0] || "")?.command === null ? "x" : null)
          : null;
      if (unknownWord) {
        // Quiet marker; tapping it opens the editor (delegated in app.ts).
        const mark = document.createElement("button");
        mark.type = "button";
        mark.className = "note-marker";
        mark.dataset.editCard = card.id;
        mark.title = "The first word is not a command, so this is a note.";
        mark.textContent = "not a command";
        headRight.appendChild(mark);
      }

      // Stamps explain themselves through one shared popover (delegated in app.ts).
      const statusKey: CardStatus = isProposal && card.status === "idle" ? "blocked_trust" : card.status;
      const needsComputer = __SITE__ && Boolean(state.needsInstall) && !isProposal && runsOnComputer(kind, parsed);
      // Notes are quiet, except a note on the branch a `?` card did not take: it says SKIPPED.
      // When fw-claim-chip already says "X working…", skip the duplicate TINKING.... stamp.
      const stampLabel =
        needsComputer ||
        (hasClaimChip && statusKey === "running") ||
        (kind === "idea" && !isProposal && statusKey !== "skipped")
          ? undefined
          : STATUS_LABELS[statusKey];
      if (needsComputer) headRight.appendChild(needsInstallStamp(card.id));
      if (stampLabel) {
        const stamp = document.createElement("button");
        stamp.type = "button";
        stamp.className = `status-stamp status-${statusKey}`;
        stamp.dataset.stamp = statusKey;
        stamp.dataset.stampCard = card.id;
        stamp.setAttribute("aria-label", `${stampLabel}: what this means`);
        stamp.textContent = stampLabel;
        headRight.appendChild(stamp);
      }
      if (isLongRawText && (kind === "idea" || kind === "data")) {
        headRight.appendChild(mkBtn("card-inline-action", "Copy", (_, b) => {
          void copyTextToClipboard(rawNonTokenLines.join("\n").trim()).then(() => flashBtnLabel(b, "✓", 1300));
        }, undefined, true));
      }
      if (kind === "shell") {
        const shFs = mkBtn("chat-icon-btn", isFocused ? "✕" : "⤢", () => handlers.onChatFocus(card), isFocused ? "Exit (Esc)" : "Fullscreen", true);
        shFs.setAttribute("aria-label", isFocused ? "Exit" : "Expand");
        headRight.appendChild(shFs);
      }
      if (headRight.childElementCount > 0) head.appendChild(headRight);
      if (isAppleNoteTink) {
        const anBar = document.createElement("div");
        anBar.className = "fw-anote-head is-card-banner";
        anBar.dataset.cardDrag = card.id;
        const folder = card.meta?.appleNote?.folder || "Notes";
        const modRaw = card.meta?.appleNote?.modifiedAt;
        const modLabel = modRaw ? new Date(modRaw).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
        const subText = [folder, modLabel].filter(Boolean).join(" · ");
        anBar.innerHTML = `<span class="fw-anote-head-left"><span class="fw-anote-badge">Apple Note</span><span class="fw-anote-folder">${escapeHtml(subText)}</span></span>`;
        const rightSlot = document.createElement("span");
        rightSlot.className = "fw-anote-right";
        if (card.meta?.appleNote?.sharedUrl) {
          rightSlot.appendChild(mkBtn("fw-unfurl-open", "Open ↗", () => handlers.onOpenLink(card.meta!.appleNote!.sharedUrl!), undefined, true));
        }
        while (headRight.firstChild) rightSlot.appendChild(headRight.firstChild);
        if (rightSlot.childElementCount > 0) anBar.appendChild(rightSlot);
        el.appendChild(anBar);
      } else if (!isPurePortal && (headLeft.childElementCount > 0 || headRight.childElementCount > 0)) {
        el.appendChild(head);
      } else {
        el.classList.add("no-head");
      }
      if (promptReveal) el.appendChild(promptReveal);

      // Body
      if (kind === "shell") {
        el.appendChild(renderShellCardContent(card, parsed, state.zoom, isFocused, handlers));
        if (needsComputer) el.appendChild(installRow(handlers));
        if (__SITE__ && LIVE && needsComputer) liveComputer(el, card, handlers);
      } else {
        const body = document.createElement("div");
        body.className = "card-body";

        const faceText = (() => {
          if (kind === "compute" || kind === "condition" || kind === "ask") {
            // The label already says what the Tink is: its words start after the command.
            const [first = "", ...rest] = card.text.split("\n");
            const bare = first.replace(/^\s*(?:\?|\/[a-zA-Z][a-zA-Z0-9_-]*)\s*/, "");
            // An /ask shows its choices as buttons, so the numbered lines are not said twice.
            const more = kind === "ask" && rest.some((l) => /^\s*\d+[.)]\s+\S/.test(l)) ? rest.filter((l) => !/^\s*\d+[.)]\s+\S/.test(l)) : rest;
            const joined = (bare.trim() ? [bare, ...more] : more).join("\n").trim();
            return joined || card.text;
          }
          if (kind !== "idea") return card.text;
          const trimmedAll = card.text.trim();
          // A Tinking link drawn as its face says it once.
          if (__SITE__ && handlers.resolveTinkFace && tinkingAddress(trimmedAll) && handlers.resolveTinkFace(tinkingAddress(trimmedAll)!)) return "";
          const mathMatch = trimmedAll.match(/^\/(?:math|latex|eq)(?:\s+([\s\S]+))?$/i);
          if (mathMatch && mathMatch[1]) {
            const expr = mathMatch[1].trim();
            return expr.includes("$") ? expr : `$$\n${expr}\n$$`;
          }
          const codeMatch = trimmedAll.match(/^\/(?:code|snippet)(?:[ \t]+([a-zA-Z0-9_+-]+))?\r?\n([\s\S]+)$/i);
          if (codeMatch && codeMatch[2] && !codeMatch[2].trimStart().startsWith("```")) {
            const lang = (codeMatch[1] || "ts").trim();
            return `\`\`\`${lang}\n${codeMatch[2].trimEnd()}\n\`\`\``;
          }
          const sketchMatch = trimmedAll.match(/^\/(?:sketch|draw|whiteboard)(?:[ \t]+([^\r\n]+))?([\s\S]*)$/i);
          if (sketchMatch) {
            const titlePart = (sketchMatch[1] || "").trim();
            const restPart = (sketchMatch[2] || "").trim();
            return [titlePart ? `**${titlePart}**` : "", restPart].filter(Boolean).join("\n");
          }
          const appleNoteLines = card.text.split("\n");
          const anFirstMatch = (appleNoteLines[0] || "").match(APPLE_NOTE_FIRST_RE);
          if (anFirstMatch) {
            const titleLine = (anFirstMatch[2] || card.meta?.appleNote?.title || "").trim();
            if (/^https?:\/\//i.test(titleLine)) {
              return [titleLine, ...appleNoteLines.slice(1)].join("\n");
            }
            const styledFirst = titleLine ? `**${titleLine.replace(/^\*\*|\*\*$/g, "")}**` : "";
            return [styledFirst, ...appleNoteLines.slice(1)].join("\n");
          }
          const linkCmdMatch = trimmedAll.match(
            /^\/(?:cite|paper|arxiv|doi|pubmed|social|post|tweet|bsky|reddit|music|podcast|spotify|soundcloud|web|article|link|pdf|quote|slides|deck|pptx|docx|github|gh|voice|audio)[ \t]+([\s\S]+)$/i,
          );
          if (linkCmdMatch && linkCmdMatch[1]) {
            return linkCmdMatch[1].trim();
          }
          return card.text;
        })();

        const lines = faceText.split("\n");
        const rawLineCount = card.text.split("\n").length;
        const todoByLine = new Map<number, { checked: boolean; text: string }>();
        if (parsed?.todos && (faceText === card.text || lines.length === rawLineCount)) {
          for (const t of parsed.todos) {
            todoByLine.set(t.lineIndex, { checked: t.checked, text: t.text });
          }
        }

        const isRedundantDocLine = (rawLine: string): boolean => {
          if (kind !== "idea") return false;
          const trimmed = rawLine.trim();
          if (!trimmed) return false;
          if (/^\[\[field:(?:@[a-zA-Z0-9][a-zA-Z0-9-]{1,30}\/)?[a-zA-Z0-9_-]+\]\]$/.test(trimmed)) return true;
          if (isPortalOrMapLine(trimmed)) return true;
          if (direct(DIRECT_PDF_LINE_RE, trimmed) || direct(DIRECT_AUDIO_URL_RE, trimmed)) return true;
          if (parseClientRichLinkFallback(trimmed) !== null) return true;
          const clean = stripBoldOrItalicWrapper(trimmed);
          if (card.meta?.sketch && clean.toLowerCase() === "sketch") return true;
          for (const att of card.meta?.attachments ?? []) {
            if (
              !att.missing &&
              (att.kind === "document" ||
                att.kind === "audio" ||
                is3dAttachment(att) ||
                isPdfAttachment(att) ||
                isOfficeAttachment(att)) &&
              (att.name === clean || att.originalName === clean)
            ) {
              return true;
            }
          }
          for (const u of Object.values(card.meta?.unfurls ?? {})) {
            const isNativeRich =
              isPdfUnfurl(u) ||
              u.kind === "social" ||
              u.kind === "citation" ||
              u.kind === "github" ||
              u.kind === "audio" ||
              u.kind === "embed_audio" ||
              u.kind === "map" ||
              u.kind === "apple_note" ||
              parseGoogleWorkspaceDocUrl(u.url) !== null;
            if (isNativeRich && (u.url === trimmed || (u.title && u.title.trim() === clean))) {
              return true;
            }
          }
          return false;
        };

        // A pill behind each line, as video overlays put one: each line's words in their own span.
        const hlLines = ts?.bg === "solid" || ts?.bg === "soft";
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
              cb.addEventListener("click", (e) => e.stopPropagation());
              cb.addEventListener("change", () => handlers.onToggleTodo(card.id, absIdx));
              const span = document.createElement("span");
              span.innerHTML = formatInlineMarkdown(todo.text);
              row.appendChild(cb);
              row.appendChild(span);
              target.appendChild(row);
            } else if (!isFileTokenLine(rawLine) && !isRedundantDocLine(rawLine)) {
              const div = document.createElement("div");
              // A note is plain text, with two marks a person already writes: "> " is a quote, "# " a heading.
              const quote = kind === "idea" ? rawLine.match(/^\s*>\s?(.*)$/) : null;
              const heading = kind === "idea" && !quote ? rawLine.match(/^\s*(#{1,3})\s+(\S.*)$/) : null;
              div.className = quote ? "card-line is-quote" : heading ? `card-line is-heading h${heading[1]!.length}` : "card-line";
              const shown = quote ? quote[1]! : heading ? heading[2]! : rawLine;
              div.innerHTML = shown.trim() ? (hlLines ? `<span class="hl">${formatInlineMarkdown(shown)}</span>` : formatInlineMarkdown(shown)) : "&nbsp;";
              target.appendChild(div);
            }
          });
        };

        // Multi-turn thread display on agent Tinks split by `\n---\n`
        const stripLeadingAgentCmd = (firstLine: string): string => {
          const cleaned = firstLine.replace(/^\s*\/[a-zA-Z][a-zA-Z0-9_-]*(?:\s*\[[^\]]*\])*\s*/, "");
          return cleaned || firstLine;
        };
        const hasAgentResultOrRun =
          kind === "agent" &&
          ((typeof card.lastOutput === "string" && card.lastOutput.trim().length > 0) ||
            card.status === "running" ||
            card.status === "queued");

        if (kind === "agent" && card.text.includes("\n---\n")) {
          const promptWrap = document.createElement("div");
          promptWrap.className = "agent-prompt-block";
          promptWrap.tabIndex = 0;
          const segments = card.text.split(/\n---\n/);
          let offset = 0;
          segments.forEach((seg, segIdx) => {
            const segLines = seg.split("\n");
            if (segIdx === 0) {
              const displaySegLines = hasAgentResultOrRun
                ? [stripLeadingAgentCmd(segLines[0] || ""), ...segLines.slice(1)]
                : segLines;
              renderTextLines(displaySegLines, offset, promptWrap);
            } else {
              const turnWrap = document.createElement("div");
              turnWrap.className = "card-followup-turn";
              const lbl = document.createElement("div");
              lbl.className = "card-turn-label";
              lbl.textContent = `Turn ${segIdx + 1} · Follow-up`;
              turnWrap.appendChild(lbl);
              const cleaned = segLines.map((l) => l.replace(/^>\s?/, ""));
              renderTextLines(cleaned, offset, turnWrap);
              promptWrap.appendChild(turnWrap);
            }
            offset += segLines.length + 1;
          });
          body.appendChild(promptWrap);
        } else if (hasAgentResultOrRun) {
          const promptWrap = document.createElement("div");
          promptWrap.className = "agent-prompt-block";
          promptWrap.tabIndex = 0;
          const displayLines = [stripLeadingAgentCmd(lines[0] || ""), ...lines.slice(1)];
          renderTextLines(displayLines, 0, promptWrap);
          body.appendChild(promptWrap);
        } else if (kind === "idea" && /<svg\b[\s\S]*?<\/svg>/i.test(faceText)) {
          const svgs: string[] = [];
          const caption = faceText.replace(/(?:```[\w-]*\s*\n)?[ \t]*(<svg\b[\s\S]*?<\/svg>)[ \t]*(?:\n[ \t]*```)?/gi, (_m, rawSvg: string) => {
            const clean = safeDrawing(rawSvg.trim());
            if (clean && svgs.length < 4) {
              svgs.push(clean);
              return "";
            }
            return _m;
          }).trim();
          for (const s of svgs) {
            const img = document.createElement("img");
            img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
            img.alt = caption || "Drawing";
            img.style.cssText = "width:100%;height:auto;display:block;border-radius:8px;margin-bottom:6px";
            body.appendChild(img);
          }
          if (caption) {
            const capScroll = document.createElement("div");
            capScroll.className = "card-text-scroll";
            renderTextLines(caption.split("\n"), 0, capScroll);
            body.appendChild(capScroll);
          }
        } else if (
          kind === "idea" &&
          (/```[a-zA-Z0-9_+-]*\n[\s\S]*```/.test(faceText) ||
            replaceDisplayMath(faceText, () => "") != faceText ||
            (faceText.includes("|") && lines.some((l, idx) => idx > 0 && isTableRule(l) && lines[idx - 1]!.includes("|"))))
        ) {
          const mdWrap = document.createElement("div");
          mdWrap.className = `chat-md${isLongRawText ? ` card-text-scroll is-scrollable-text${isExpanded ? " expanded" : ""}` : ""}`;
          mdWrap.innerHTML = renderChatMarkdown(faceText);
          body.appendChild(mdWrap);
          if (isLongRawText && !card.meta?.userResizedH) {
            body.appendChild(makeShowAllBtn(card.id, isExpanded, rawNonTokenLines.length));
          }
        } else {
          const textScroll = document.createElement("div");
          textScroll.className = `card-text-scroll${isLongRawText ? " is-scrollable-text" : ""}${isExpanded ? " expanded" : ""}`;
          renderTextLines(lines, 0, textScroll);
          if (textScroll.childElementCount > 0) {
            body.appendChild(textScroll);
            if (isLongRawText && !card.meta?.userResizedH && !(kind === "data" && card.lastOutput !== null && card.lastOutput !== undefined)) {
              body.appendChild(makeShowAllBtn(card.id, isExpanded, rawNonTokenLines.length));
            }
          }
        }

        // Rich media & unfurled links
        const mediaEl = renderMediaSegments(card, kind, handlers, false, isPlayingVideo, isEmbedRestricted, isPdfQuotesOpen, isExpanded);
        if (mediaEl) body.appendChild(mediaEl);

        // PDF highlight quote back-link chip (jumps & scrolls straight to Page N of source PDF)
        if (card.meta?.pdfQuote) {
          const q = card.meta.pdfQuote;
          const backBtn = document.createElement("button");
          backBtn.type = "button";
          backBtn.className = "fw-pdf-quote-backlink";
          backBtn.dataset.pdfQuoteJump = q.sourceCardId;
          backBtn.dataset.pdfQuotePage = String(q.page);
          backBtn.title = `Jump back to ${q.pdfTitle} (page ${q.page})`;
          backBtn.textContent = `📄 ${q.pdfTitle} · p. ${q.page} ↩`;
          backBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
          backBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            handlers.onJumpToPdfQuoteSource?.(q);
          });
          body.appendChild(backBtn);
        }

        // Ask options
        if (kind === "ask") {
          const options = extractAskOptions(card);
          if (options.length > 0) {
            const optsWrap = document.createElement("div");
            optsWrap.className = "ask-options";
            for (const opt of options) {
              const chosen = card.meta?.selectedOption === opt.label;
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = `ask-option-btn${chosen ? " chosen" : ""}`;
              btn.setAttribute("aria-pressed", String(chosen));
              btn.textContent = `${opt.index}. ${opt.label}`;
              btn.addEventListener("pointerdown", (e) => e.stopPropagation());
              btn.addEventListener("click", (e) => {
                e.stopPropagation();
                handlers.onAnswerAsk(card.id, opt.label);
              });
              optsWrap.appendChild(btn);
            }
            body.appendChild(optsWrap);
          } else {
            // No options listed: the person types the answer.
            const chosen = card.meta?.selectedOption;
            if (chosen) {
              const done = document.createElement("div");
              done.className = "ask-options";
              const a = document.createElement("span");
              a.className = "ask-option-btn chosen";
              a.textContent = chosen;
              done.appendChild(a);
              body.appendChild(done);
            }
            const bar = document.createElement("div");
            bar.className = "card-followup-bar ask-answer-bar";
            bar.addEventListener("pointerdown", (e) => e.stopPropagation());
            bar.addEventListener("click", (e) => e.stopPropagation());
            const inp = document.createElement("input");
            inp.type = "text";
            inp.className = "card-followup-input";
            inp.setAttribute("aria-label", "Your answer");
            inp.placeholder = chosen ? "Change your answer…" : "Type your answer…";
            const send = document.createElement("button");
            send.type = "button";
            send.className = "card-followup-send";
            send.setAttribute("aria-label", "Send answer");
            send.textContent = "↵";
            const submit = () => {
              const v = inp.value.trim();
              if (!v) return;
              inp.value = "";
              handlers.onAnswerAsk(card.id, v, true);
            };
            inp.addEventListener("keydown", (e) => {
              e.stopPropagation();
              if (e.key === "Enter" && !e.isComposing) {
                e.preventDefault();
                submit();
              } else if (e.key === "Escape") {
                inp.blur();
              }
            });
            send.addEventListener("click", (e) => {
              e.stopPropagation();
              submit();
            });
            bar.append(inp, send);
            body.appendChild(bar);
          }
        }

        // Live "Tinking...." banner on running/queued agent cards
        if (kind === "agent" && (card.status === "running" || card.status === "queued")) {
          const activeH = state.activeHarnesses ?? state.snapshot.harnesses;
          const hdr = parseAgentHeaderLine(card.text, activeH, doc.defaults);
          const hEntry = findHarnessEntry(activeH, hdr.harness);
          const hLabel = hEntry?.name || formatHarnessName(hdr.harness || "claude");
          const mLabel = hdr.model || (hEntry ? effectiveAgentDefaults(hEntry, doc.defaults, hdr).model : "") || "";
          const banner = document.createElement("div");
          banner.className = "card-tinking-banner";
          banner.innerHTML = `<span>${card.status === "running" ? "Tinking...." : "Queued to tink...."}</span><span style="opacity:0.8;font-weight:500">${escapeHtml(mLabel ? `${hLabel} · ${mLabel}` : hLabel)}</span>`;
          body.appendChild(banner);
        }

        const hasOutput = card.lastOutput !== null && card.lastOutput !== undefined;
        if (ux.notice) {
          const n = document.createElement("div");
          n.className = "card-notice";
          n.textContent = ux.notice;
          body.appendChild(n);
        }
        if (kind === "agent") {
          // An answer laid on the Field as Tinks is not repeated here; one from before that is still shown.
          const answer = typeof card.lastOutput === "string" && !card.meta?.answerOnField ? card.lastOutput.trim() : "";
          if (ux.scope || answer) {
            const metaRow = document.createElement("div");
            metaRow.className = "agent-meta-row";
            if (ux.scope) {
              const chip = document.createElement("button");
              chip.type = "button";
              chip.className = "scope-chip";
              chip.dataset.scopeCard = card.id;
              chip.title = "What this Tink reads when it runs";
              chip.textContent = scopeChip(liveScope(card, state.spatialIndex) ?? ux.scope);
              metaRow.appendChild(chip);
            } else {
              metaRow.appendChild(document.createElement("span"));
            }
            if (answer) {
              const btns = document.createElement("div");
              btns.className = "chat-turn-btns";
              btns.appendChild(mkBtn("chat-action-btn", "Copy", (_, b) => {
                void copyTextToClipboard(answer).then(() => flashBtnLabel(b, "Copied ✓"));
              }));
              if (handlers.onDropAgentAnswer) {
                btns.appendChild(mkBtn("chat-action-btn chat-action-drop", "Make a Tink", (_, b) => {
                  flashBtnLabel(b, "Added ✓");
                  handlers.onDropAgentAnswer?.(card);
                }));
              }
              metaRow.appendChild(btns);
            }
            body.appendChild(metaRow);
          }
          const streamPreview = !answer && __SITE__ && LIVE && liveInfo.runs[card.id]?.s === "running" ? liveInfo.streams[card.id] || "" : "";
          const shownAnswer = answer || streamPreview;
          if (shownAnswer) {
            // The answer is the Tink's main content: reading font, markdown, bounded height then scrolls.
            const md = document.createElement("div");
            md.className = `card-answer chat-md${isExpanded ? " expanded" : ""}`;
            md.innerHTML = renderChatMarkdown(shownAnswer);
            body.appendChild(md);
            if (answer && !card.meta?.userResizedH && (answer.length > 700 || answer.split("\n").length > 14)) {
              body.appendChild(makeShowAllBtn(card.id, isExpanded));
            }
          } else if (hasOutput && !card.meta?.answerOnField) {
            const outEl = renderStructuredOutputPreview(card, effW, isExpanded, handlers);
            if (outEl) body.appendChild(outEl);
          }
          const receipt: CardReceipt | undefined = card.meta?.receipt;
          if (receipt) {
            const r = document.createElement("button");
            r.type = "button";
            r.className = "card-receipt";
            r.dataset.receiptCard = card.id;
            r.textContent = receiptLine(receipt, state.snapshot.harnesses);
            r.setAttribute("aria-label", `Run details: ${r.textContent}`);
            body.appendChild(r);
          }
        } else if (kind === "condition") {
          // A `?` card says what it decided, in words; its input table is the card before it.
          const decided = conditionAnswer(card);
          if (decided) {
            const d = document.createElement("div");
            d.className = `cond-decision ${decided.result ? "is-yes" : "is-no"}`;
            const word = document.createElement("strong");
            word.textContent = decided.result ? "✓ Yes" : "✕ No";
            d.appendChild(word);
            if (decided.detail) d.appendChild(document.createTextNode(` · ${decided.detail}`));
            body.appendChild(d);
          }
        } else if (
          hasOutput &&
          (kind === "compute" || kind === "data" || kind === "result")
        ) {
          const outEl = renderStructuredOutputPreview(card, effW, isExpanded, handlers);
          if (outEl) body.appendChild(outEl);
        }

        const diags = ux.diagnostics?.filter(Boolean) ?? [];
        if (diags.length > 0) {
          const d = document.createElement("div");
          d.className = "card-error-banner plain";
          d.textContent = diags.join("\n");
          body.appendChild(d);
        }
        const isRunningNow = card.status === "running" || card.status === "queued" || isLiveRunning;
        if (card.lastError && !isRunningNow && !diags.includes(card.lastError)) {
          const errBox = document.createElement("div");
          errBox.className = "card-error-banner";
          errBox.textContent = card.lastError;
          body.appendChild(errBox);
        }

        el.appendChild(body);
        if (needsComputer) el.appendChild(installRow(handlers));
        if (__SITE__ && LIVE && needsComputer) liveComputer(el, card, handlers);
      }
      if (__SITE__ && held) heldLine(el, held);

      // Inline Follow-Up Input on persistent owner/adopted agent cards when ran or stale (conjure /ai prompts dissolve into Tinks instead)
      if (
        kind === "agent" &&
        !card.meta?.conjure &&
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
        fuInput.placeholder = "Ask follow-up…";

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
      if (((isProposal || strangers) && !theirsHere()) || showAgentSend) {
        const bar = document.createElement("div");
        bar.className = "card-actions-bar";

        if ((isProposal || strangers) && !theirsHere()) {
          const who = card.author && card.author !== "user" ? formatHarnessName(card.author) : "An agent";
          const note = document.createElement("span");
          note.className = "proposal-note";
          note.textContent = __SITE__ && LIVE && isMember() ? memberProposal(who, trust === "changed_since_adopted") : proposalSentence(card.author, who, trust === "changed_since_adopted");
          bar.appendChild(note);
          bar.appendChild(mkBtn("proposal-btn", "Adopt", () => handlers.onAdoptCard(card)));
        }

        // Only an MCP host takes a message, and the site build never has one.
        if (!__SITE__ && showAgentSend) {
          bar.appendChild(mkBtn("mini-btn", "Send to agent", () => handlers.onSendAgentCard(card)));
        }

        el.appendChild(bar);
      }

      if (hasVisualMedia && !framelessImg) {
        el.appendChild(buildMediaFloatingTools(card, handlers, { isPlayingVideo }));
      }

      // An answer that leans on Tinks elsewhere says so with a small mark; its far lines rest hidden.
      const farN = farLineCount(card, state.spatialIndex);
      if (farN > 0) {
        const mark = document.createElement("button");
        mark.type = "button";
        mark.className = "far-mark";
        mark.dataset.farCard = card.id;
        mark.setAttribute("aria-pressed", String(Boolean(card.meta?.farLines)));
        mark.textContent = `← ${farN}`;
        mark.title = `Leans on ${farN} ${farN === 1 ? "Tink" : "Tinks"} elsewhere here.`;
        el.appendChild(mark);
      }

      // A deep Tink: a quiet stack behind it, and the count of the Tinks behind it, which opens it.
      if (deep && handlers.onEnterField) {
        el.classList.add("is-deep");
        const n = handlers.resolveFieldPreview?.(deep)?.cardCount;
        const title = n === undefined ? "Open" : `Open: ${n} ${n === 1 ? "Tink" : "Tinks"} behind it`;
        const open = mkBtn("deep-open", n === undefined ? "…" : String(n), () => handlers.onEnterField?.(deep), title, true);
        open.dataset.deepOpen = deep;
        open.setAttribute("aria-label", title);
        el.appendChild(open);
      }
      // A re-tinked Tink: Open, where a deep Tink has its count, goes into the thought it came from (section 43).
      const toSource = !deep && pv ? handlers.openSource?.(card) : null;
      if (toSource) {
        el.classList.add("has-src");
        const open = mkBtn("deep-open", "Open ↗", toSource, "Open where it came from", true);
        open.dataset.sourceOpen = "1";
        open.setAttribute("aria-label", open.title);
        el.appendChild(open);
      }

      // 4-Side Pop-On-Connect Ports & Universal Resize Handles
      finishMount();
    } catch (err) {
      // One Tink that cannot be drawn must not stop the rest of the Field. It shows its text as plain
      // text, kept under the mark a good Tink would have, so it is not built again (and thrown
      // again) on every draw, only once the Tink changes. A Tink that throws before its mark is made
      // is marked by its own text.
      if (!warnedTinks.has(card.id)) console.warn(`Tink ${card.id} could not be drawn.`, err);
      warnedTinks.add(card.id);
      const sig = contentSig || `!${card.updatedAt}|${card.text}`;
      const kept = mountedCards.get(card.id);
      if (kept && kept.sig === sig) {
        kept.el.style.left = `${card.x}px`;
        kept.el.style.top = `${card.y}px`;
        continue;
      }
      const el = document.createElement("article");
      el.className = "field-card kind-idea card-body";
      el.dataset.cardId = card.id;
      el.style.cssText = `left:${card.x}px;top:${card.y}px;width:${card.w}px;white-space:pre-wrap`;
      el.textContent = card.text;
      if (kept) kept.el.replaceWith(el);
      else container.appendChild(el);
      mountedCards.set(card.id, { el, sig });
      newlyMounted.push({ id: card.id, el });
    }
  }

  // Measure actual rendered heights ONLY on newly mounted / content-updated cards!
  for (let i = 0; i < newlyMounted.length; i++) {
    const { id, el } = newlyMounted[i];
    const c0 = state.spatialIndex?.cardById.get(id);
    if (c0 && fitWords(el, c0)) el.style.width = `${effectiveCardWidth(c0)}px`;
    if (el.offsetHeight > 0) {
      state.measuredCardHeights.set(id, el.offsetHeight);
      const c = state.spatialIndex?.cardById.get(id);
      if (c) state.spatialIndex?.updateCardPosition(c, el.offsetHeight);
    }
  }
}

/** Renders one Tink detached from #card-layer at full reading width for Present Mode, without mutating mountedCards. */
export function renderDetachedCard(
  card: Card,
  state: RenderState,
  handlers: RenderHandlers,
): HTMLElement | null {
  const saved = mountedCards;
  mountedCards = new Map();
  const wrap = document.createElement("div");
  try {
    const wideCard: Card = {
      ...card,
      w: Math.max(card.w || 320, 740),
      meta: card.meta ? { ...card.meta, userResized: true, userResizedH: false } : { userResized: true },
    };
    renderCards(
      wrap,
      {
        ...state,
        zoom: 1,
        visibleCards: [wideCard],
        selectedCardIds: new Set(),
        focusedCardId: null,
        editingCardId: null,
        wireTargetCardId: null,
        fileDropCardId: null,
        expandedResultIds: new Set([card.id]),
        measuredCardHeights: new Map(),
        spatialIndex: undefined,
      },
      handlers,
    );
  } finally {
    mountedCards = saved;
  }
  const el = wrap.firstElementChild as HTMLElement | null;
  if (!el) return null;
  el.removeAttribute("data-card-id");
  el.style.position = "static";
  el.style.left = "";
  el.style.top = "";
  el.style.width = "100%";
  el.style.height = "auto";
  for (const ch of el.querySelectorAll(
    "[data-port-out],.port-handle,.resize-handle,.show-all,.card-followup-bar,.card-actions-bar,.card-install,.img-floating-tools,.deep-open,.far-mark,.chat-composer,.chat-head,.card-head,.fw-anote-head,.chat-action-drop",
  )) {
    ch.remove();
  }
  return el;
}
