import {
  CARD_COLORS,
  DEFAULT_BOX_H,
  DEFAULT_BOX_W,
  DEFAULT_CARD_H,
  DEFAULT_CARD_W,
  DEFAULT_CHAT_H,
  DEFAULT_CHAT_W,
  DEFAULT_TERM_H,
  DEFAULT_TERM_W,
  WIRE_KINDS,
} from "../constants.js";
import type {
  AttachmentItem,
  Box,
  CameraState,
  Card,
  CardColor,
  EnrichedFieldSnapshot,
  RunReport,
  Wire,
  WireKind,
} from "../types.js";
import {
  WIRE_BADGE_MAP,
  clearRetainedDom,
  getMountedBoxEl,
  getMountedCardEl,
  getRectForNode,
  parseAgentHeaderLine,
  populateAgentSelects,
  renderBoxes,
  renderCards,
  renderPresence,
  renderWires,
  rewriteAgentHeaderLine,
  updateIncidentWireDom,
  type RenderHandlers,
} from "./render.js";
import { MacroCanvasRenderer } from "./macro-canvas.js";
import { ClientSpatialIndex, type FieldSyncDelta } from "./spatial-index.js";
import { FieldTransport, type SyncPayload } from "./transport.js";

const MIN_ZOOM = 0.012;
const MAX_ZOOM = 2.2;
const FOCUS_ANIM_MS = 240;
const MAGNETIC_DELAY_MS = 200;
const PRECISION_ESCAPE_SELECTOR =
  "a, button, input, select, textarea, video, .fw-port, .fw-tag, .fw-media, .fw-action-bar, .kind-chat .chat-transcript, .kind-chat .chat-composer, .kind-chat .chat-card-header select, .kind-chat .chat-card-header button, .kind-chat .chat-action-btn, .kind-chat .chat-code-copy";

// ---- DOM References ----
const viewport = document.getElementById("canvas-viewport") as HTMLElement;
const macroCanvasEl = document.getElementById("macro-canvas") as HTMLCanvasElement | null;
const macroRenderer = macroCanvasEl ? new MacroCanvasRenderer(macroCanvasEl) : null;
const world = document.getElementById("world") as HTMLElement;
const boxLayer = document.getElementById("box-layer") as HTMLElement;
const boxDrawPreview = document.getElementById("box-draw-preview") as HTMLElement;
const wireLayer = document.getElementById("wire-layer") as unknown as SVGSVGElement;
const cardLayer = document.getElementById("card-layer") as HTMLElement;
const bootLoader = document.getElementById("boot-loader") as HTMLElement | null;
const dropOverlay = document.getElementById("drop-overlay") as HTMLElement;

const fieldSelect = document.getElementById("field-select") as HTMLSelectElement;
const presenceChips = document.getElementById("presence-chips") as HTMLElement;
const btnAddCard = document.getElementById("btn-add-card") as HTMLButtonElement;
const btnAddChat = document.getElementById("btn-add-chat") as HTMLButtonElement | null;
const btnAddMedia = document.getElementById("btn-add-media") as HTMLButtonElement;
const btnAddTerm = document.getElementById("btn-add-term") as HTMLButtonElement;
const btnAddBox = document.getElementById("btn-add-box") as HTMLButtonElement;
const btnUndo = document.getElementById("btn-undo") as HTMLButtonElement;
const btnDemo = document.getElementById("btn-demo") as HTMLButtonElement;
const btnAttachCtx = document.getElementById("btn-attach-ctx") as HTMLButtonElement;
const btnAdoptAll = document.getElementById("btn-adopt-all") as HTMLButtonElement;
const btnSendAgent = document.getElementById("btn-send-agent") as HTMLButtonElement;
const activeRunBadge = document.getElementById("active-run-badge") as HTMLElement | null;
const btnAutoToggle = document.getElementById("btn-auto-toggle") as HTMLButtonElement | null;
const btnRun = document.getElementById("btn-run") as HTMLButtonElement;
const btnZoomOut = document.getElementById("btn-zoom-out") as HTMLButtonElement;
const btnZoomIn = document.getElementById("btn-zoom-in") as HTMLButtonElement;
const btnFit = document.getElementById("btn-fit") as HTMLButtonElement;
const btnTidy = document.getElementById("btn-tidy") as HTMLButtonElement | null;
const btnTidyMobile = document.getElementById("btn-tidy-mobile") as HTMLButtonElement | null;
const btnTheme = document.getElementById("btn-theme") as HTMLButtonElement;
const zoomReadout = document.getElementById("zoom-readout") as HTMLElement;

const focusBanner = document.getElementById("focus-banner") as HTMLElement;
const btnExitFocus = document.getElementById("btn-exit-focus") as HTMLButtonElement;

// Floating Touch Quick-Action Bar
const cardActionBar = document.getElementById("card-action-bar") as HTMLElement;
const actEdit = document.getElementById("act-edit") as HTMLButtonElement;
const actWire = document.getElementById("act-wire") as HTMLButtonElement;
const actAttach = document.getElementById("act-attach") as HTMLButtonElement;
const actColor = document.getElementById("act-color") as HTMLButtonElement;
const actAdopt = document.getElementById("act-adopt") as HTMLButtonElement;
const actRun = document.getElementById("act-run") as HTMLButtonElement;
const actDelete = document.getElementById("act-delete") as HTMLButtonElement;

// Studio
const studioPopover = document.getElementById("studio-popover") as HTMLElement;
const studioKindHint = document.getElementById("studio-kind-hint") as HTMLElement;
const studioSwatches = document.getElementById("studio-swatches") as HTMLElement;
const studioAgentBar = document.getElementById("studio-agent-bar") as HTMLElement | null;
const studioHarnessSelect = document.getElementById("studio-harness-select") as HTMLSelectElement | null;
const studioModelSelect = document.getElementById("studio-model-select") as HTMLSelectElement | null;
const studioEffortSelect = document.getElementById("studio-effort-select") as HTMLSelectElement | null;
const studioTextarea = document.getElementById("studio-textarea") as HTMLTextAreaElement;
const studioDelete = document.getElementById("studio-delete") as HTMLButtonElement;
const studioCancel = document.getElementById("studio-cancel") as HTMLButtonElement;
const studioSave = document.getElementById("studio-save") as HTMLButtonElement;

// Wire Pill
const wirePill = document.getElementById("wire-pill") as HTMLElement;
const wireRouteLabel = document.getElementById("wire-route-label") as HTMLElement;
const wireMetaInfo = document.getElementById("wire-meta-info") as HTMLElement;
const wireCloseBtn = document.getElementById("wire-close-btn") as HTMLButtonElement;
const wireKindRow = document.getElementById("wire-kind-row") as HTMLElement;
const wireKindDesc = document.getElementById("wire-kind-desc") as HTMLElement;
const wireLabelInput = document.getElementById("wire-label-input") as HTMLInputElement;
const wireDeleteBtn = document.getElementById("wire-delete-btn") as HTMLButtonElement;
const wireReverseBtn = document.getElementById("wire-reverse-btn") as HTMLButtonElement;
const wireArmBtn = document.getElementById("wire-arm-btn") as HTMLButtonElement;
const wireSaveBtn = document.getElementById("wire-save-btn") as HTMLButtonElement;

// Native <dialog> modals
const mediaDialog = document.getElementById("media-dialog") as HTMLDialogElement;
const mediaDialogTitle = document.getElementById("media-dialog-title") as HTMLElement;
const mediaDialogClose = document.getElementById("media-dialog-close") as HTMLButtonElement;
const mediaFileInput = document.getElementById("media-file-input") as HTMLInputElement;
const mediaUrlInput = document.getElementById("media-url-input") as HTMLInputElement;
const mediaUrlSubmit = document.getElementById("media-url-submit") as HTMLButtonElement;

const lightboxDialog = document.getElementById("lightbox-dialog") as HTMLDialogElement;
const lightboxCaption = document.getElementById("lightbox-caption") as HTMLElement;
const lightboxImg = document.getElementById("lightbox-img") as HTMLImageElement;
const lightboxClose = document.getElementById("lightbox-close") as HTMLButtonElement;

const docDialog = document.getElementById("doc-dialog") as HTMLDialogElement;
const docDialogTitle = document.getElementById("doc-dialog-title") as HTMLElement;
const docDownloadLink = document.getElementById("doc-download-link") as HTMLAnchorElement;
const docDialogClose = document.getElementById("doc-dialog-close") as HTMLButtonElement;
const docPreviewPre = document.getElementById("doc-preview-pre") as HTMLPreElement;

const transportBadge = document.getElementById("transport-badge") as HTMLElement;
const fieldStats = document.getElementById("field-stats") as HTMLElement;
const runSummary = document.getElementById("run-summary") as HTMLElement;
const toastEl = document.getElementById("toast") as HTMLElement;

// ---- App State ----
let currentField = "main";
let snapshot: EnrichedFieldSnapshot = {
  doc: {
    version: 1,
    name: "main",
    updatedAt: new Date().toISOString(),
    camera: { x: 60, y: 80, zoom: 1 },
    cards: [],
    boxes: [],
    wires: [],
  },
  parsed: {},
  cardTrust: {},
  wireTrust: {},
  fields: ["main"],
  presence: [],
};
let lastReport: RunReport | null = null;
let hasAppliedInitialFit = false;

let camera: CameraState = { x: 60, y: 80, zoom: 1 };
let cameraAnimRaf: number | null = null;

const selectedCardIds = new Set<string>();
let selectedBoxId: string | null = null;
let selectedWireId: string | null = null;
const expandedResultIds = new Set<string>();
const measuredCardHeights = new Map<string, number>();
const chatDrafts = new Map<string, string>();
const chatScrollTops = new Map<string, number>();
const chatLastMsgCounts = new Map<string, number>();
const chatLastStatuses = new Map<string, string>();

// Studio state (strictly decoupled from selection so redraws never reopen it!)
let studioOpen = false;
let studioCardId: string | null = null;
let studioIsNewDraft = false;
let studioPresetText = "";
let studioOrigText = "";
let studioOrigColor: CardColor = "paper";
let studioDraftPos = { x: 0, y: 0, w: DEFAULT_CARD_W, h: DEFAULT_CARD_H };
let studioColor: CardColor = "paper";

// Wire pill & tap-to-wire state
let wirePillKind: WireKind = "flow";
let tapWireFromId: string | null = null;

// Media dialog target
let mediaTargetCardId: string | null = null;

// Box draw mode
let boxDrawMode = false;

// Focus mode state
let focusedCardId: string | null = null;
let preFocusCamera: CameraState | null = null;
let lastEscTimestamp = 0;

// Pending coalesced syncs (for visibilitychange/pagehide flush)
const pendingMoveTimers = new Map<string, { timer: number; payload: SyncPayload }>();
let heightReportTimer: number | null = null;
let lastReportedHeightSig = "";

// Drag / Interaction state
type DragState =
  | { kind: "pan"; startX: number; startY: number; camX: number; camY: number }
  | {
      kind: "card";
      cardId: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      moved: boolean;
    }
  | {
      kind: "box";
      boxId: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      memberOrigs: Array<{ id: string; x: number; y: number }>;
      moved: boolean;
    }
  | {
      kind: "resize_card";
      cardId: string;
      startClientX: number;
      startClientY: number;
      origW: number;
      origH: number;
    }
  | {
      kind: "resize_box";
      boxId: string;
      startClientX: number;
      startClientY: number;
      origW: number;
      origH: number;
    }
  | {
      kind: "draw_box";
      startWorldX: number;
      startWorldY: number;
      curWorldX: number;
      curWorldY: number;
    }
  | {
      kind: "wire";
      fromId: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    };

let activeDrag: DragState | null = null;
let dropTargetBoxId: string | null = null;
let wireTargetCardId: string | null = null;
let fileDropCardId: string | null = null;
let fileDragDepth = 0;
let spacePressed = false;
let toastTimer: number | null = null;

// Magnetic fidget state (calm, hysteresis-latched paper drift on unselected cards)
let magneticCardEl: HTMLElement | null = null;
let magneticCardId: string | null = null;
let magneticArmed = false;
let magneticYielded = false;
let magneticTimer: number | null = null;
const spatialIndex = new ClientSpatialIndex();
let isMacroMode = false;
let lastVisibleCardCount = 0;
let viewportRaf: number | null = null;
let lastRenderedCanvasSig = "";

// ---- Helpers ----
function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove("show");
  }, 2400);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampZoom(z: number): number {
  return clamp(z, MIN_ZOOM, MAX_ZOOM);
}

function screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
  const rect = viewport.getBoundingClientRect();
  return {
    x: (clientX - rect.left - camera.x) / camera.zoom,
    y: (clientY - rect.top - camera.y) / camera.zoom,
  };
}

function worldToScreen(wx: number, wy: number): { x: number; y: number } {
  const rect = viewport.getBoundingClientRect();
  return {
    x: rect.left + camera.x + wx * camera.zoom,
    y: rect.top + camera.y + wy * camera.zoom,
  };
}

function saveLocalCache(snap: EnrichedFieldSnapshot): void {
  if (snap.doc.cards.length > 1200) return;
  try {
    localStorage.setItem(`tinking:field:${snap.doc.name}`, JSON.stringify(snap));
  } catch {
    // Opaque iframe origin or storage quota — safe to ignore
  }
}

function loadLocalCache(field: string): EnrichedFieldSnapshot | null {
  try {
    const raw = localStorage.getItem(`tinking:field:${field}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EnrichedFieldSnapshot;
    if (parsed && parsed.doc && Array.isArray(parsed.doc.cards)) {
      if (!Array.isArray(parsed.presence)) parsed.presence = [];
      return parsed;
    }
  } catch {
    // Safe fallback
  }
  return null;
}

function setBootLoading(loading: boolean): void {
  if (!bootLoader) return;
  bootLoader.classList.toggle("hidden", !loading);
}

function scheduleCoalescedSync(key: string, payload: SyncPayload, delayMs = 90): void {
  const existing = pendingMoveTimers.get(key);
  if (existing) window.clearTimeout(existing.timer);
  const timer = window.setTimeout(() => {
    pendingMoveTimers.delete(key);
    const withRev: SyncPayload =
      typeof snapshot.doc.revision === "number" && payload.clientRevision === undefined
        ? { ...payload, clientRevision: snapshot.doc.revision }
        : payload;
    void transport.sync(withRev).catch((e) => showToast(String(e)));
  }, delayMs);
  pendingMoveTimers.set(key, { timer, payload });
}

function flushPendingSyncs(): void {
  for (const [key, entry] of pendingMoveTimers.entries()) {
    window.clearTimeout(entry.timer);
    pendingMoveTimers.delete(key);
    transport.flushSyncBeacon(entry.payload);
  }
}

function applyCameraTransform(): void {
  world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
  const step = 24 * camera.zoom;
  viewport.style.backgroundSize = `${step}px ${step}px`;
  viewport.style.backgroundPosition = `${camera.x}px ${camera.y}px`;
  zoomReadout.textContent = `${Math.round(camera.zoom * 100)}%`;
  positionCardActionBar();
}

function animateCameraTo(target: CameraState, durationMs = FOCUS_ANIM_MS, onDone?: () => void): void {
  if (cameraAnimRaf !== null) cancelAnimationFrame(cameraAnimRaf);
  const start = { ...camera };
  const t0 = performance.now();

  const tick = (now: number) => {
    const rawT = Math.min(1, (now - t0) / durationMs);
    const t = 1 - Math.pow(1 - rawT, 3);
    camera = {
      x: start.x + (target.x - start.x) * t,
      y: start.y + (target.y - start.y) * t,
      zoom: start.zoom + (target.zoom - start.zoom) * t,
    };
    applyCameraTransform();
    if (rawT < 1) {
      if (isMacroMode) syncViewportDomOrMacro();
      cameraAnimRaf = requestAnimationFrame(tick);
    } else {
      cameraAnimRaf = null;
      renderAll();
      if (onDone) onDone();
    }
  };
  cameraAnimRaf = requestAnimationFrame(tick);
}

function scheduleViewportFrame(): void {
  if (viewportRaf !== null) return;
  viewportRaf = requestAnimationFrame(() => {
    viewportRaf = null;
    applyCameraTransform();
    syncViewportDomOrMacro();
  });
}

function fitAll(animate = false): void {
  const bounds = spatialIndex.getBounds();
  const rect = viewport.getBoundingClientRect();
  if (!bounds || rect.width === 0 || rect.height === 0) {
    camera = { x: 60, y: 80, zoom: 1 };
    applyCameraTransform();
    syncViewportDomOrMacro();
    return;
  }

  const { minX, minY, maxX, maxY } = bounds;
  const pad = 74;
  const contentW = Math.max(100, maxX - minX);
  const contentH = Math.max(100, maxY - minY);
  const availW = Math.max(180, rect.width - pad * 2);
  const availH = Math.max(180, rect.height - pad * 2 - 48);
  const zoom = clampZoom(Math.min(1.05, availW / contentW, availH / contentH));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const target: CameraState = {
    x: rect.width / 2 - cx * zoom,
    y: (rect.height + 20) / 2 - cy * zoom,
    zoom,
  };

  if (animate) {
    animateCameraTo(target, 200);
  } else {
    camera = target;
    applyCameraTransform();
    syncViewportDomOrMacro();
  }
}

function findContainingBox(cx: number, cy: number): Box | null {
  let best: Box | null = null;
  let bestArea = Infinity;
  for (const box of snapshot.doc.boxes) {
    if (cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h) {
      const area = box.w * box.h;
      if (area < bestArea) {
        bestArea = area;
        best = box;
      }
    }
  }
  return best;
}

function detectQuickKindHint(text: string): string {
  const first = text.trimStart().split("\n")[0] || "";
  if (!first) return "idea · plain text";
  if (first.startsWith("∴")) return "∴ result · output card";
  if (/^\/(data|records|types)\b/.test(first)) return "/data · structured source";
  if (first.startsWith("/compute") || text.includes("```compute")) return "/compute · deterministic pipeline";
  if (first.startsWith("? ") || first.startsWith("/if ")) return "? condition · yes/no branch";
  if (/^\/(sh|term)(\s|$)/.test(first)) return "/sh · shell terminal card";
  if (first.startsWith("/ask ")) return "/ask · human decision";
  const roleMatch = first.match(/^\/([a-zA-Z][a-zA-Z0-9_-]*)/);
  if (roleMatch) return `/${roleMatch[1].toLowerCase()} · agent dispatch card`;
  return "idea · plain text";
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)\]>]+/g);
  return matches ? Array.from(new Set(matches)) : [];
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

// ---- Calm Tactile Fidget-Ability (Hysteresis-Anchored, Zero Strobe) ----
function getUntransformedCardScreenRect(cardId: string): {
  left: number;
  top: number;
  width: number;
  height: number;
} | null {
  const card = spatialIndex.cardById.get(cardId);
  if (!card) return null;
  const h = measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H;
  const topLeft = worldToScreen(card.x, card.y);
  return {
    left: topLeft.x,
    top: topLeft.y,
    width: card.w * camera.zoom,
    height: h * camera.zoom,
  };
}

function clearMagnetic(smooth = true): void {
  if (magneticTimer !== null) {
    window.clearTimeout(magneticTimer);
    magneticTimer = null;
  }
  if (magneticCardEl) {
    if (!smooth) {
      magneticCardEl.style.transition = "none";
    }
    magneticCardEl.style.transform = "translate3d(0px, 0px, 0px)";
    if (!smooth) {
      void magneticCardEl.offsetWidth;
      magneticCardEl.style.transition = "";
    }
  }
  magneticCardEl = null;
  magneticCardId = null;
  magneticArmed = false;
  magneticYielded = false;
}

cardLayer.addEventListener("pointerover", (e) => {
  if (activeDrag || spacePressed || boxDrawMode || focusedCardId) return;
  const target = e.target as HTMLElement;
  const cardEl = target.closest<HTMLElement>(".field-card");
  if (!cardEl || cardEl === magneticCardEl) return;
  if (cardEl.classList.contains("selected")) return;
  // Disable whole-card drift on interactive workspace cards (/chat and /sh)
  if (cardEl.classList.contains("kind-chat") || cardEl.classList.contains("kind-shell")) {
    return;
  }

  const cardId = cardEl.dataset.cardId || null;
  if (!cardId) return;

  clearMagnetic(true);
  magneticCardEl = cardEl;
  magneticCardId = cardId;
  magneticArmed = false;
  magneticYielded = Boolean(target.closest(PRECISION_ESCAPE_SELECTOR));
  magneticTimer = window.setTimeout(() => {
    magneticTimer = null;
    if (magneticCardEl && !magneticYielded) {
      magneticArmed = true;
    }
  }, 160);
});

cardLayer.addEventListener("pointermove", (e) => {
  if (!magneticCardEl || !magneticCardId || activeDrag || spacePressed) return;
  const target = e.target as HTMLElement;

  const baseRect = getUntransformedCardScreenRect(magneticCardId);
  if (!baseRect) {
    clearMagnetic(true);
    return;
  }

  // Outer hysteresis bound (6px beyond untransformed rect): prevents edge-border strobe
  const outerPad = 6;
  if (
    e.clientX < baseRect.left - outerPad ||
    e.clientX > baseRect.left + baseRect.width + outerPad ||
    e.clientY < baseRect.top - outerPad ||
    e.clientY > baseRect.top + baseRect.height + outerPad
  ) {
    clearMagnetic(true);
    return;
  }

  // Latch quiet once pointer touches any interactive control inside the card (prevents button-edge oscillation!)
  if (target.closest(PRECISION_ESCAPE_SELECTOR)) {
    magneticYielded = true;
    magneticCardEl.style.transform = "translate3d(0px, 0px, 0px)";
    return;
  }

  if (magneticYielded || !magneticArmed) return;

  // Inner engagement deadzone near borders so entering an edge never jumps
  const innerInset = 6;
  if (
    e.clientX < baseRect.left + innerInset ||
    e.clientX > baseRect.left + baseRect.width - innerInset ||
    e.clientY < baseRect.top + innerInset ||
    e.clientY > baseRect.top + baseRect.height - innerInset
  ) {
    return;
  }

  const cx = baseRect.left + baseRect.width / 2;
  const cy = baseRect.top + baseRect.height / 2;
  const dx = clamp((e.clientX - cx) * 0.032, -2.8, 2.8);
  const dy = clamp((e.clientY - cy) * 0.032, -2.8, 2.8);
  magneticCardEl.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0px)`;
});

cardLayer.addEventListener("pointerout", (e) => {
  if (!magneticCardEl) return;
  const rel = e.relatedTarget as HTMLElement | null;
  if (rel && magneticCardEl.contains(rel)) return;
  clearMagnetic(true);
});

function computeCanvasRenderSig(snap: EnrichedFieldSnapshot): string {
  return `${snap.doc.name}|${snap.doc.revision ?? 0}|${snap.doc.updatedAt}|${snap.doc.cards.length}|${snap.doc.boxes.length}|${snap.doc.wires.length}|${snap.doc.autoDispatchPaused ? 1 : 0}|${(snap.activeDispatches ?? []).join(",")}`;
}

function withClientRev(payload: SyncPayload): SyncPayload {
  return typeof snapshot.doc.revision === "number" && payload.clientRevision === undefined
    ? { ...payload, clientRevision: snapshot.doc.revision }
    : payload;
}

function optimisticRemoveCards(cardIds: string[]): void {
  if (cardIds.length === 0) return;
  const incidentWires = new Set<string>();
  for (const id of cardIds) {
    for (const w of spatialIndex.getIncidentWires(id)) {
      incidentWires.add(w.id);
    }
    chatDrafts.delete(id);
    chatScrollTops.delete(id);
    chatLastMsgCounts.delete(id);
    chatLastStatuses.delete(id);
  }
  const rev = snapshot.doc.revision ?? 0;
  spatialIndex.applyDelta(
    snapshot,
    {
      delta: true,
      field: currentField,
      baseRevision: rev,
      revision: rev,
      deletedCardIds: cardIds,
      ...(incidentWires.size > 0 ? { deletedWireIds: [...incidentWires] } : {}),
    },
    measuredCardHeights,
  );
}

function optimisticRemoveBox(boxId: string): void {
  const members = spatialIndex.membersByBoxId.get(boxId);
  if (members) {
    for (const cid of members) {
      const c = spatialIndex.cardById.get(cid);
      if (c) c.boxId = null;
    }
  }
  const incidentWires = spatialIndex.getIncidentWires(boxId).map((w) => w.id);
  const rev = snapshot.doc.revision ?? 0;
  spatialIndex.applyDelta(
    snapshot,
    {
      delta: true,
      field: currentField,
      baseRevision: rev,
      revision: rev,
      deletedBoxIds: [boxId],
      ...(incidentWires.length > 0 ? { deletedWireIds: incidentWires } : {}),
    },
    measuredCardHeights,
  );
}

function optimisticRemoveWire(wireId: string): void {
  const rev = snapshot.doc.revision ?? 0;
  spatialIndex.applyDelta(
    snapshot,
    {
      delta: true,
      field: currentField,
      baseRevision: rev,
      revision: rev,
      deletedWireIds: [wireId],
    },
    measuredCardHeights,
  );
}

// ---- Transport Bridge ----
const transport = new FieldTransport(
  {
    onSnapshot(next, report) {
      setBootLoading(false);
      const prevField = currentField;
      const prevDocField = snapshot.doc.name;
      snapshot = next;
      currentField = next.doc.name || currentField;
      const fieldChanged = prevField !== currentField || prevDocField !== currentField;
      if (fieldChanged) {
        clearRetainedDom();
        measuredCardHeights.clear();
        chatScrollTops.clear();
        chatLastMsgCounts.clear();
        chatLastStatuses.clear();
      }
      saveLocalCache(next);
      if (report) lastReport = report;
      updateFieldSelector();

      const nextSig = computeCanvasRenderSig(next);
      // Skip tearing down hovered card/wire DOM when only presence heartbeats or field list refreshed!
      if (
        !report &&
        !fieldChanged &&
        nextSig === lastRenderedCanvasSig &&
        spatialIndex.cardById.size === next.doc.cards.length
      ) {
        renderPresence(presenceChips, next.presence);
        updateHudActions();
        return;
      }

      spatialIndex.rebuild(next.doc, measuredCardHeights);

      if (!hasAppliedInitialFit && (next.doc.cards.length > 0 || next.doc.boxes.length > 0)) {
        hasAppliedInitialFit = true;
        fitAll(false);
        updateHudActions();
        lastRenderedCanvasSig = nextSig;
        return;
      }

      applyCameraTransform();
      renderAll();
    },
    onDelta(delta: FieldSyncDelta) {
      setBootLoading(false);
      if (delta.field !== currentField) return;
      spatialIndex.applyDelta(snapshot, delta, measuredCardHeights);
      saveLocalCache(snapshot);
      if (delta.fields) updateFieldSelector();
      lastRenderedCanvasSig = computeCanvasRenderSig(snapshot);
      renderAll();
    },
    onModeChange(mode, caps) {
      transportBadge.textContent = mode === "mcp" ? "MCP App" : "Web · SSE";
      btnAttachCtx.classList.toggle("hidden", !caps.canUpdateContext);
      updateHudActions();
    },
    onAssetResolved() {
      // Re-render once CSP-safe blob: URL finishes decoding from app_get_asset
      renderAll();
    },
    onToolInput(args) {
      if (typeof args.field === "string" && args.field) {
        currentField = args.field;
      }
    },
    onThemeChange() {
      if (isMacroMode) scheduleViewportFrame();
    },
    onError(msg) {
      showToast(`Error: ${msg}`);
    },
  },
  () => currentField,
  () => ({
    revision: snapshot.doc.revision,
    activeCount: snapshot.activeDispatches?.length ?? 0,
  }),
);

// ---- Render Pipeline ----
const renderHandlers: RenderHandlers = {
  resolveAssetUrl(assetId) {
    return transport.getAssetUrl(assetId);
  },
  onToggleTodo(cardId, lineIndex) {
    // Optimistic instant toggle (0ms)
    const card = spatialIndex.cardById.get(cardId);
    if (card) {
      const lines = card.text.split("\n");
      if (lines[lineIndex] !== undefined) {
        lines[lineIndex] = lines[lineIndex].replace(
          /\[([ xX])\]/,
          (_, ch) => (ch === " " ? "[x]" : "[ ]"),
        );
        card.text = lines.join("\n");
        const parsed = snapshot.parsed[cardId];
        if (parsed?.todos) {
          const t = parsed.todos.find((x) => x.lineIndex === lineIndex);
          if (t) t.checked = !t.checked;
        }
        renderAll();
      }
    }
    void transport
      .sync(withClientRev({ action: "toggle_todo", field: currentField, cardId, lineIndex }))
      .catch((e) => showToast(String(e)));
  },
  onAdoptCard(card) {
    void transport
      .adopt({
        action: "adopt_card",
        field: currentField,
        cardId: card.id,
        expectedText: card.text,
      })
      .then(() => showToast("Adopted card"))
      .catch((e) => showToast(String(e)));
  },
  onAnswerAsk(cardId, answer) {
    void transport
      .adopt({ action: "answer_ask", field: currentField, cardId, answer })
      .then(() => showToast(`Answered: ${answer}`))
      .catch((e) => showToast(String(e)));
  },
  onSendAgentCard(card) {
    const step = lastReport?.pendingAgentSteps.find((s) => s.cardId === card.id);
    const prompt =
      step?.promptEnvelope ||
      `Execute Tinking card \`${card.id}\` on field \`${currentField}\`:\n\n${card.text}\n\nWhen finished, call \`field_complete_step\` with field="${currentField}" and cardId="${card.id}".`;
    void transport
      .sendMessage(prompt)
      .then(() => showToast("Sent card to Agent"))
      .catch((e) => showToast(String(e)));
  },
  onToggleResultExpand(cardId) {
    if (expandedResultIds.has(cardId)) expandedResultIds.delete(cardId);
    else expandedResultIds.add(cardId);
    renderAll();
  },
  onFocusTermSubmit(card, command) {
    const nextText = `/sh ${command}`;
    card.text = nextText;
    renderAll();
    void transport
      .sync({
        action: "put_card",
        field: currentField,
        card: { id: card.id, text: nextText },
      })
      .then(() => transport.run(currentField, card.id))
      .then(() => showToast(`Ran: ${command}`))
      .catch((e) => showToast(String(e)));
  },
  onDeleteBox(boxId) {
    if (selectedBoxId === boxId) selectedBoxId = null;
    optimisticRemoveBox(boxId);
    renderAll();
    void transport
      .sync(withClientRev({ action: "delete_box", field: currentField, boxId }))
      .then(() => showToast("Box deleted"))
      .catch((e) => showToast(String(e)));
  },
  onSelectWire(wireId, clientX, clientY) {
    closeStudio(false);
    selectedCardIds.clear();
    selectedBoxId = null;
    selectedWireId = wireId;
    renderAll();
    openWirePill(wireId, clientX, clientY);
  },
  onOpenLink(url) {
    void transport.openExternalLink(url);
  },
  onOpenLightbox(src, caption) {
    lightboxCaption.textContent = caption || "Image";
    lightboxImg.src = src;
    lightboxImg.alt = caption || "Full resolution preview";
    lightboxDialog.showModal();
  },
  onOpenDocPreview(att: AttachmentItem, downloadUrl: string | null) {
    docDialogTitle.textContent = att.name;
    docPreviewPre.textContent =
      att.textExcerpt || `Binary file (${att.mimeType}, ${att.sizeBytes} bytes)`;
    if (downloadUrl) {
      docDownloadLink.href = downloadUrl;
      docDownloadLink.download = att.name;
      docDownloadLink.classList.remove("hidden");
    } else {
      docDownloadLink.classList.add("hidden");
    }
    docDialog.showModal();
  },
  onMediaLayoutChange(cardId: string) {
    const el = cardLayer.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(cardId)}"]`);
    if (el && el.offsetHeight > 0) {
      const prev = measuredCardHeights.get(cardId);
      if (prev !== el.offsetHeight) {
        measuredCardHeights.set(cardId, el.offsetHeight);
        renderWires(wireLayer, buildRenderState(), renderHandlers);
        positionCardActionBar();
        scheduleHeightReport();
      }
    }
  },
  onCancelCard(cardId: string) {
    void transport
      .sync({ action: "cancel_card", field: currentField, cardId })
      .then(() => showToast("Canceled run"))
      .catch((e) => showToast(String(e)));
  },
  onRunCard(cardId: string) {
    void transport
      .sync({ action: "run_card", field: currentField, cardId })
      .catch((e) => showToast(String(e)));
  },
  onResetSession(cardId: string) {
    void transport
      .sync({ action: "reset_session", field: currentField, cardId })
      .then(() => showToast("Session reset"))
      .catch((e) => showToast(String(e)));
  },
  onFollowUp(cardId: string, followUp: string) {
    void transport
      .sync({ action: "follow_up", field: currentField, cardId, followUp })
      .catch((e) => showToast(String(e)));
  },
  onAgentSpecChange(card, patch) {
    const nextText = rewriteAgentHeaderLine(card.text, patch, snapshot.harnesses);
    if (nextText === card.text) return;
    card.text = nextText;
    renderAll();
    void transport
      .sync({
        action: "put_card",
        field: currentField,
        card: { id: card.id, text: nextText, color: card.color },
      })
      .catch((e) => showToast(String(e)));
  },
  onChatSend(cardId, message) {
    void transport
      .sync({ action: "chat_send", field: currentField, cardId, message })
      .catch((e) => showToast(String(e)));
  },
  onChatDropCard(cardId, messageId) {
    void transport
      .sync({ action: "chat_drop_card", field: currentField, cardId, messageId })
      .then(() => showToast("Dropped response as new card"))
      .catch((e) => showToast(String(e)));
  },
  onChatClear(cardId) {
    chatDrafts.delete(cardId);
    chatScrollTops.delete(cardId);
    void transport
      .sync({ action: "chat_clear", field: currentField, cardId })
      .then(() => showToast("Started new chat session"))
      .catch((e) => showToast(String(e)));
  },
  onChatFocus(card) {
    enterFocusMode(card);
  },
  onChatDraftChange(cardId, draft) {
    if (draft) chatDrafts.set(cardId, draft);
    else chatDrafts.delete(cardId);
  },
  onChatEditTitle(card) {
    openStudioForExistingCard(card);
  },
};

function measureDomCardHeights(): Record<string, number> {
  const heights: Record<string, number> = {};
  for (const child of Array.from(cardLayer.children)) {
    const el = child as HTMLElement;
    const id = el.dataset.cardId;
    if (id && el.offsetHeight > 0) {
      const h = Math.round(el.offsetHeight);
      measuredCardHeights.set(id, h);
      heights[id] = h;
    }
  }
  return heights;
}

function scheduleHeightReport(): void {
  if (heightReportTimer !== null) window.clearTimeout(heightReportTimer);
  heightReportTimer = window.setTimeout(() => {
    heightReportTimer = null;
    if (snapshot.doc.cards.length === 0) return;
    const heights = measureDomCardHeights();
    const entries = Object.entries(heights).sort(([a], [b]) => a.localeCompare(b));
    if (entries.length === 0) return;
    const sig = `${currentField}:${entries.map(([k, v]) => `${k}=${v}`).join(",")}`;
    if (sig === lastReportedHeightSig) return;
    lastReportedHeightSig = sig;
    void transport
      .sync(withClientRev({ action: "report_heights", field: currentField, heights }))
      .catch(() => {});
  }, 450);
}

async function runTidy(relayout: boolean): Promise<void> {
  const heights = measureDomCardHeights();
  if (Object.keys(heights).length > 0) {
    lastReportedHeightSig = `${currentField}:${Object.entries(heights)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(",")}`;
    await transport
      .sync({ action: "report_heights", field: currentField, heights }, { silent: true })
      .catch(() => {});
  }
  const mode = relayout ? "relayout" : "deoverlap";
  try {
    await transport.sync({ action: "tidy", field: currentField, mode });
    fitAll(true);
    showToast(relayout ? "Auto-laid out field" : "Tidied spacing");
  } catch (e) {
    showToast(String(e));
  }
}

let lastFieldSelectSig = "";
function updateFieldSelector(): void {
  const fields = snapshot.fields.length > 0 ? [...snapshot.fields] : [currentField];
  if (!fields.includes(currentField)) fields.push(currentField);
  const sig = `${currentField}::${fields.join("|")}`;
  if (sig === lastFieldSelectSig && fieldSelect.options.length > 0) {
    fieldSelect.value = currentField;
    return;
  }
  lastFieldSelectSig = sig;
  fieldSelect.innerHTML = "";
  for (const f of fields) {
    const opt = document.createElement("option");
    opt.value = f;
    opt.textContent = f;
    if (f === currentField) opt.selected = true;
    fieldSelect.appendChild(opt);
  }
  const newOpt = document.createElement("option");
  newOpt.value = "__new__";
  newOpt.textContent = "+ New Field…";
  fieldSelect.appendChild(newOpt);
}

function updateHudActions(): void {
  renderPresence(presenceChips, snapshot.presence || []);

  if (btnAutoToggle) {
    const paused = Boolean(snapshot.doc.autoDispatchPaused);
    btnAutoToggle.classList.toggle("paused", paused);
    const labelSpan = btnAutoToggle.querySelector("span:last-child");
    if (labelSpan) labelSpan.textContent = paused ? "Auto: PAUSED" : "Auto: LIVE";
  }

  if (activeRunBadge) {
    const activeCount = snapshot.activeDispatches?.length ?? 0;
    activeRunBadge.classList.toggle("hidden", activeCount === 0);
    if (activeCount > 0) {
      activeRunBadge.textContent = `${activeCount} tinking....`;
    }
  }

  const hasProposals =
    Object.values(snapshot.cardTrust).some(
      (t) => t === "proposal" || t === "changed_since_adopted",
    ) ||
    Object.values(snapshot.wireTrust).some(
      (t) => t === "unarmed" || t === "disarmed_by_change",
    );
  btnAdoptAll.classList.toggle("hidden", !hasProposals);

  const pendingSteps = lastReport?.pendingAgentSteps || [];
  btnSendAgent.classList.toggle("hidden", !(transport.canMessage && pendingSteps.length > 0));
  if (pendingSteps.length > 0) {
    btnSendAgent.textContent = `Send ${pendingSteps.length} Step${pendingSteps.length === 1 ? "" : "s"} ↗`;
  }

  const hasSelection = selectedCardIds.size > 0 || Boolean(selectedBoxId);
  btnAttachCtx.classList.toggle("hidden", !(transport.canUpdateContext && hasSelection));

  const { cards, boxes, wires } = snapshot.doc;
  const cardsText =
    cards.length > lastVisibleCardCount && lastVisibleCardCount > 0
      ? `${cards.length.toLocaleString()} cards (${lastVisibleCardCount.toLocaleString()} in view)`
      : `${cards.length.toLocaleString()} card${cards.length === 1 ? "" : "s"}`;
  fieldStats.textContent = `${cardsText} · ${boxes.length.toLocaleString()} box${boxes.length === 1 ? "" : "es"} · ${wires.length.toLocaleString()} wire${wires.length === 1 ? "" : "s"}`;

  if (lastReport) {
    const parts: string[] = [`${lastReport.wavesExecuted} wave${lastReport.wavesExecuted === 1 ? "" : "s"}`];
    if (lastReport.pendingAgentSteps.length > 0) parts.push(`${lastReport.pendingAgentSteps.length} agent`);
    if (lastReport.pendingAsks.length > 0) parts.push(`${lastReport.pendingAsks.length} ask`);
    if (lastReport.blockedProposals.length > 0) parts.push(`${lastReport.blockedProposals.length} proposal`);
    runSummary.textContent = `· ${parts.join(" · ")}`;
  } else {
    runSummary.textContent = "";
  }
}

function positionCardActionBar(): void {
  if (
    selectedCardIds.size !== 1 ||
    studioOpen ||
    focusedCardId ||
    activeDrag ||
    selectedWireId
  ) {
    cardActionBar.classList.remove("open");
    return;
  }

  const id = [...selectedCardIds][0];
  const card = spatialIndex.cardById.get(id);
  if (!card) {
    cardActionBar.classList.remove("open");
    return;
  }

  const trust = snapshot.cardTrust[card.id];
  const isProposal = trust === "proposal" || trust === "changed_since_adopted";
  actAdopt.classList.toggle("hidden", !isProposal);

  const cardH = measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H;
  const topLeft = worldToScreen(card.x, card.y);
  const bottomLeft = worldToScreen(card.x, card.y + cardH);

  cardActionBar.classList.add("open");
  const barW = cardActionBar.offsetWidth || 320;
  const barH = cardActionBar.offsetHeight || 46;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const topPillBottom = document.getElementById("pill-top-left")?.getBoundingClientRect().bottom ?? 52;
  const minTop = Math.max(58, Math.round(topPillBottom + 8));
  const left = clamp(topLeft.x, 10, Math.max(10, vw - barW - 10));
  const preferTop = topLeft.y - barH - 10;
  const top =
    preferTop >= minTop
      ? preferTop
      : clamp(bottomLeft.y + 10, minTop, Math.max(minTop, vh - barH - 64));

  cardActionBar.style.left = `${left}px`;
  cardActionBar.style.top = `${top}px`;
}

function buildRenderState(
  visibleCards?: Card[],
  visibleBoxes?: Box[],
  visibleWires?: Wire[],
) {
  const draftWire =
    activeDrag && activeDrag.kind === "wire"
      ? { x1: activeDrag.x1, y1: activeDrag.y1, x2: activeDrag.x2, y2: activeDrag.y2 }
      : null;

  return {
    snapshot,
    zoom: camera.zoom,
    selectedCardIds,
    selectedBoxId,
    selectedWireId,
    focusedCardId,
    dropTargetBoxId,
    wireTargetCardId,
    fileDropCardId,
    expandedResultIds,
    canMessage: transport.canMessage,
    draftWire,
    measuredCardHeights,
    chatDrafts,
    spatialIndex,
    visibleCards,
    visibleBoxes,
    visibleWires,
  };
}

function getViewportWorldBounds(overscanPx = 260): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const rect = viewport.getBoundingClientRect();
  const w = rect.width || window.innerWidth || 1280;
  const h = rect.height || window.innerHeight || 800;
  return {
    minX: (-overscanPx - camera.x) / camera.zoom,
    minY: (-overscanPx - camera.y) / camera.zoom,
    maxX: (w + overscanPx - camera.x) / camera.zoom,
    maxY: (h + overscanPx - camera.y) / camera.zoom,
  };
}

function syncViewportDomOrMacro(): void {
  // Snapshot chat transcript scroll positions and focused composer before incremental DOM diff
  cardLayer.querySelectorAll<HTMLElement>("[data-chat-transcript]").forEach((el) => {
    const cid = el.dataset.chatTranscript;
    if (cid) chatScrollTops.set(cid, el.scrollTop);
  });

  const activeEl = document.activeElement as HTMLTextAreaElement | null;
  const focusedChatComposerId =
    activeEl?.matches?.("textarea[data-chat-composer]") ? activeEl.dataset.chatComposer || null : null;
  const composerSelStart = focusedChatComposerId && activeEl ? activeEl.selectionStart : null;
  const composerSelEnd = focusedChatComposerId && activeEl ? activeEl.selectionEnd : null;

  const vb = getViewportWorldBounds(260);
  const q = spatialIndex.queryViewport(vb.minX, vb.minY, vb.maxX, vb.maxY);
  lastVisibleCardCount = q.cards.length;

  const draftWire =
    activeDrag && activeDrag.kind === "wire"
      ? { x1: activeDrag.x1, y1: activeDrag.y1, x2: activeDrag.x2, y2: activeDrag.y2 }
      : null;

  isMacroMode =
    Boolean(macroRenderer) &&
    (camera.zoom < 0.24 || q.cards.length > 260 || q.wires.length > 320);

  if (isMacroMode && macroRenderer) {
    const promotedIds = new Set<string>(selectedCardIds);
    if (focusedCardId) promotedIds.add(focusedCardId);
    const promotedCards: Card[] = [];
    for (const id of promotedIds) {
      const c = spatialIndex.cardById.get(id);
      if (c) promotedCards.push(c);
    }

    macroRenderer.show(true);
    macroRenderer.draw({
      snapshot,
      spatialIndex,
      camera,
      visibleBoxes: q.boxes,
      visibleCards: q.cards,
      visibleWires: q.wires,
      promotedCardIds: promotedIds,
      selectedWireId,
      draftWire,
    });

    const macroState = buildRenderState(promotedCards, [], []);
    renderBoxes(boxLayer, macroState, renderHandlers);
    renderCards(cardLayer, macroState, renderHandlers);
    renderWires(wireLayer, macroState, renderHandlers);
  } else {
    if (macroRenderer) macroRenderer.show(false);

    const detailCardMap = new Map<string, Card>();
    for (let i = 0; i < q.cards.length; i++) detailCardMap.set(q.cards[i].id, q.cards[i]);
    for (const id of selectedCardIds) {
      const c = spatialIndex.cardById.get(id);
      if (c) detailCardMap.set(id, c);
    }
    if (focusedCardId) {
      const c = spatialIndex.cardById.get(focusedCardId);
      if (c) detailCardMap.set(focusedCardId, c);
    }
    if (snapshot.activeDispatches && snapshot.activeDispatches.length > 0) {
      for (const id of snapshot.activeDispatches) {
        const c = spatialIndex.cardById.get(id);
        if (c && snapshot.parsed[id]?.kind === "chat") detailCardMap.set(id, c);
      }
    }

    const visibleCards = Array.from(detailCardMap.values());
    const state = buildRenderState(visibleCards, q.boxes, q.wires);
    renderBoxes(boxLayer, state, renderHandlers);
    renderCards(cardLayer, state, renderHandlers);
    renderWires(wireLayer, state, renderHandlers);
  }

  // Restore chat scroll positions or auto-scroll ONLY on new message / active thinking transition
  for (const tr of Array.from(cardLayer.querySelectorAll<HTMLElement>("[data-chat-transcript]"))) {
    const cid = tr.dataset.chatTranscript;
    if (!cid) continue;
    const card = spatialIndex.cardById.get(cid);
    if (!card) continue;
    const msgCount = card.meta?.chatMessages?.length ?? 0;
    const prevCount = chatLastMsgCounts.get(cid) ?? 0;
    const prevStatus = chatLastStatuses.get(cid) ?? "";
    const enteredBusy =
      (card.status === "queued" || card.status === "running") &&
      prevStatus !== "queued" &&
      prevStatus !== "running";

    if (msgCount > prevCount || enteredBusy) {
      tr.scrollTop = tr.scrollHeight;
      chatScrollTops.set(cid, tr.scrollTop);
    } else if (chatScrollTops.has(cid)) {
      tr.scrollTop = chatScrollTops.get(cid)!;
    }
    chatLastMsgCounts.set(cid, msgCount);
    chatLastStatuses.set(cid, card.status);
  }

  // Restore active chat composer focus & cursor across SSE re-renders
  if (focusedChatComposerId) {
    const ta = cardLayer.querySelector<HTMLTextAreaElement>(
      `textarea[data-chat-composer="${CSS.escape(focusedChatComposerId)}"]`,
    );
    if (ta && !ta.disabled) {
      ta.focus();
      if (composerSelStart !== null && composerSelEnd !== null) {
        ta.setSelectionRange(composerSelStart, composerSelEnd);
      }
    }
  }
}

function renderAll(): void {
  syncViewportDomOrMacro();
  lastRenderedCanvasSig = computeCanvasRenderSig(snapshot);
  magneticCardEl = null;
  magneticCardId = null;
  magneticArmed = false;
  magneticYielded = false;
  updateHudActions();
  positionCardActionBar();
  if (selectedWireId) {
    const activeWire = spatialIndex.wireById.get(selectedWireId);
    if (!activeWire) {
      closeWirePill(false);
    } else if (document.activeElement !== wireLabelInput) {
      wirePillKind = activeWire.kind;
      wireLabelInput.value = activeWire.label || "";
      refreshWirePillUI(activeWire);
    }
  }
  if (!activeDrag) scheduleHeightReport();

  if (focusedCardId) {
    const input = cardLayer.querySelector<HTMLInputElement>(
      `[data-card-id="${CSS.escape(focusedCardId)}"] .term-focus-input`,
    );
    if (input && document.activeElement !== input) {
      input.focus();
    }
  }
}

// ---- Studio Floating Editor ----
function buildStudioSwatches(): void {
  studioSwatches.innerHTML = "";
  for (const color of CARD_COLORS) {
    const btn = document.createElement("button");
    btn.className = `swatch${studioColor === color ? " active" : ""}`;
    btn.dataset.color = color;
    btn.title = color;
    btn.setAttribute("aria-label", `Color ${color}`);
    btn.type = "button";
    btn.addEventListener("click", () => {
      studioColor = color;
      buildStudioSwatches();
      if (studioCardId) {
        const c = snapshot.doc.cards.find((x) => x.id === studioCardId);
        if (c) {
          c.color = color;
          renderAll();
        }
      }
    });
    studioSwatches.appendChild(btn);
  }
}

function positionPopover(el: HTMLElement, anchorX: number, anchorY: number): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = 350;
  const h = 235;
  const left = Math.max(12, Math.min(vw - w - 12, anchorX));
  const top = Math.max(58, Math.min(vh - h - 12, anchorY));
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

function syncStudioAgentBar(): void {
  if (!studioAgentBar || !studioHarnessSelect || !studioModelSelect || !studioEffortSelect) return;
  const harnesses = snapshot.harnesses;
  if (!harnesses || harnesses.length === 0) {
    studioAgentBar.classList.add("hidden");
    return;
  }
  const parsed = parseAgentHeaderLine(studioTextarea.value, harnesses);
  if (!parsed.isAgent) {
    studioAgentBar.classList.add("hidden");
    return;
  }
  studioAgentBar.classList.remove("hidden");
  populateAgentSelects(
    studioHarnessSelect,
    studioModelSelect,
    studioEffortSelect,
    studioTextarea.value,
    harnesses,
  );
}

function openStudioForExistingCard(card: Card): void {
  closeWirePill();
  clearMagnetic(false);
  studioOpen = true;
  studioCardId = card.id;
  studioIsNewDraft = false;
  studioPresetText = "";
  studioOrigText = card.text;
  studioOrigColor = card.color || "paper";
  studioColor = card.color || "paper";
  studioTextarea.value = card.text;
  studioKindHint.textContent = detectQuickKindHint(card.text);
  studioDelete.classList.remove("hidden");
  buildStudioSwatches();
  syncStudioAgentBar();

  const screenPos = worldToScreen(card.x + card.w + 14, card.y);
  positionPopover(studioPopover, screenPos.x, screenPos.y);
  studioPopover.classList.add("open");
  positionCardActionBar();
  studioTextarea.focus();
  studioTextarea.setSelectionRange(studioTextarea.value.length, studioTextarea.value.length);
}

function openStudioForNewCard(worldX: number, worldY: number, presetText = "", isTerm = false): void {
  closeWirePill();
  clearMagnetic(false);
  studioOpen = true;
  studioCardId = null;
  studioIsNewDraft = true;
  studioPresetText = presetText.trim();
  studioOrigText = presetText;
  studioOrigColor = "paper";
  studioDraftPos = {
    x: Math.round(worldX),
    y: Math.round(worldY),
    w: isTerm ? DEFAULT_TERM_W : DEFAULT_CARD_W,
    h: isTerm ? DEFAULT_TERM_H : DEFAULT_CARD_H,
  };
  studioColor = "paper";
  studioTextarea.value = presetText;
  studioKindHint.textContent = detectQuickKindHint(presetText);
  studioDelete.classList.add("hidden");
  buildStudioSwatches();
  syncStudioAgentBar();

  const screenPos = worldToScreen(worldX, worldY);
  positionPopover(studioPopover, screenPos.x, screenPos.y);
  studioPopover.classList.add("open");
  positionCardActionBar();
  studioTextarea.focus();
  studioTextarea.setSelectionRange(studioTextarea.value.length, studioTextarea.value.length);
}

function closeStudio(save: boolean, onlyIfDirty = false): void {
  if (!studioOpen) return;
  const text = studioTextarea.value;
  const trimmed = text.trim();
  const isNew = studioIsNewDraft;
  const preset = studioPresetText;
  const origText = studioOrigText;
  const origColor = studioOrigColor;
  const editId = studioCardId;
  const color = studioColor;
  const pos = { ...studioDraftPos };

  // ALWAYS close Studio immediately so redraws never reopen it!
  studioOpen = false;
  studioCardId = null;
  studioIsNewDraft = false;
  studioPresetText = "";
  studioPopover.classList.remove("open");
  positionCardActionBar();

  if (!save) return;

  // Discard empty or untouched preset new drafts cleanly
  if (isNew && (!trimmed || (preset && trimmed === preset))) {
    return;
  }

  // Click-outside-Studio commits ONLY when dirty so unchanged cards don't re-dispatch!
  if (onlyIfDirty && !isNew && text === origText && color === origColor) {
    return;
  }

  const urls = extractUrls(text);

  if (isNew) {
    const cx = pos.x + pos.w / 2;
    const cy = pos.y + pos.h / 2;
    const box = findContainingBox(cx, cy);
    const isShell = /^\/(sh|term)(\s|$)/.test(trimmed);
    void transport
      .sync({
        action: "put_card",
        field: currentField,
        card: {
          text,
          x: pos.x,
          y: pos.y,
          w: isShell ? Math.max(pos.w, DEFAULT_TERM_W) : pos.w,
          h: isShell ? Math.max(pos.h, DEFAULT_TERM_H) : pos.h,
          color,
          boxId: box ? box.id : null,
        },
      })
      .then((nextSnap) => {
        const effSnap = nextSnap ?? snapshot;
        if (urls.length > 0 && effSnap.doc.cards.length > 0) {
          const created = effSnap.doc.cards[effSnap.doc.cards.length - 1];
          if (created) {
            void transport.unfurlUrl({ field: currentField, url: urls[0], cardId: created.id }).catch(() => {});
          }
        }
      })
      .catch((e) => showToast(String(e)));
  } else if (editId) {
    if (!trimmed) {
      selectedCardIds.delete(editId);
      optimisticRemoveCards([editId]);
      renderAll();
      void transport
        .sync(withClientRev({ action: "delete_card", field: currentField, cardId: editId }))
        .catch((e) => showToast(String(e)));
    } else {
      const existing = spatialIndex.cardById.get(editId);
      if (existing) {
        existing.text = text;
        existing.color = color;
        renderAll();
      }
      void transport
        .sync(
          withClientRev({
            action: "put_card",
            field: currentField,
            card: { id: editId, text, color },
          }),
        )
        .then(() => {
          const unfurled = existing?.meta?.unfurls || {};
          for (const u of urls) {
            if (!unfurled[u]) {
              void transport.unfurlUrl({ field: currentField, url: u, cardId: editId }).catch(() => {});
              break;
            }
          }
        })
        .catch((e) => showToast(String(e)));
    }
  }
}

// ---- Wire Pill Settings Inspector ----
const WIRE_KIND_DESCRIPTIONS: Record<WireKind, string> = {
  flow: "Passes upstream output to target; marks AI cards STALE on upstream edit.",
  context: "Attaches reference text or latest chat output without triggering execution.",
  watch: "Reactive trigger — auto-runs target card whenever upstream output changes.",
  dep: "Checklist gate — blocks target until all upstream [ ] items are checked [x].",
  yes: "True branch — runs target only when upstream ? condition evaluates TRUE.",
  no: "False branch — runs target only when upstream ? condition evaluates FALSE.",
  loop: 'Feedback loop — repeats subgraph (e.g. max:3 until: contains("APPROVED")).',
};

function getNodeDisplayName(nodeId: string): string {
  const box = spatialIndex.boxById.get(nodeId);
  if (box) return `Box: ${box.title || box.id}`;
  const parsed = snapshot.parsed[nodeId];
  if (parsed?.title) return parsed.title;
  const card = spatialIndex.cardById.get(nodeId);
  if (card) return card.text.split(/\r?\n/)[0]?.slice(0, 28) || card.id;
  return nodeId;
}

function refreshWirePillUI(wire: Wire): void {
  const fromName = getNodeDisplayName(wire.fromId);
  const toName = getNodeDisplayName(wire.toId);
  wireRouteLabel.textContent = `${fromName} → ${toName}`;
  wireRouteLabel.title = `${fromName} (${wire.fromId}) → ${toName} (${wire.toId})`;

  const trust = snapshot.wireTrust[wire.id];
  const needsArm = trust === "unarmed" || trust === "disarmed_by_change";
  const trustLabel =
    trust === "armed"
      ? "Armed"
      : trust === "disarmed_by_change"
        ? "Disarmed by edit"
        : trust === "unarmed"
          ? "Unarmed proposal"
          : "Trusted";
  const authorLabel = wire.author === "user" ? "Owner" : wire.author;
  wireMetaInfo.textContent = `${authorLabel} · ${trustLabel} · ${wire.id}`;
  wireArmBtn.classList.toggle("hidden", !needsArm);

  const fromIsBox = spatialIndex.boxById.has(wire.fromId);
  wireReverseBtn.disabled = fromIsBox;
  wireReverseBtn.title = fromIsBox
    ? "Box context wires always flow from a Box into a Card"
    : "Reverse wire direction (R)";

  wireKindDesc.textContent = WIRE_KIND_DESCRIPTIONS[wirePillKind] || "";
  wireLabelInput.placeholder =
    wirePillKind === "loop"
      ? 'max:3 until: contains("APPROVED")'
      : "Optional edge label…";
  renderWireKindChips();
}

function openWirePill(wireId: string, clientX: number, clientY: number): void {
  const wire = spatialIndex.wireById.get(wireId);
  if (!wire) return;

  wirePillKind = wire.kind;
  wireLabelInput.value = wire.label || "";
  refreshWirePillUI(wire);

  wirePill.classList.add("open");
  positionPopover(wirePill, clientX + 12, clientY - 24);
}

function renderWireKindChips(): void {
  wireKindRow.innerHTML = "";
  for (const kind of WIRE_KINDS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `wire-kind-chip${wirePillKind === kind ? " active" : ""}`;
    btn.textContent = WIRE_BADGE_MAP[kind].symbol;
    btn.setAttribute("aria-label", `Wire kind ${kind}`);
    btn.addEventListener("click", () => {
      wirePillKind = kind;
      const wire = selectedWireId ? spatialIndex.wireById.get(selectedWireId) : undefined;
      if (wire) {
        if (wire.fromId === wire.toId && kind !== "loop") {
          showToast("Self-wires require loop kind");
          wirePillKind = wire.kind;
          refreshWirePillUI(wire);
          return;
        }
        wire.kind = kind;
        wire.label = wireLabelInput.value.trim();
        const rev = snapshot.doc.revision ?? 0;
        spatialIndex.applyDelta(
          snapshot,
          { delta: true, field: currentField, baseRevision: rev, revision: rev, updatedWires: [wire] },
          measuredCardHeights,
        );
        refreshWirePillUI(wire);
        renderAll();
        void transport
          .sync(
            withClientRev({
              action: "put_wire",
              field: currentField,
              wire: {
                id: wire.id,
                fromId: wire.fromId,
                toId: wire.toId,
                kind: wire.kind,
                label: wire.label,
              },
            }),
          )
          .catch((e) => showToast(String(e)));
      } else {
        renderWireKindChips();
      }
    });
    wireKindRow.appendChild(btn);
  }
}

function reverseSelectedWire(): void {
  if (!selectedWireId) return;
  const wire = spatialIndex.wireById.get(selectedWireId);
  if (!wire) return;
  if (spatialIndex.boxById.has(wire.fromId)) {
    showToast("Box wires always flow from a Box into a Card");
    return;
  }
  const nextFromId = wire.toId;
  const nextToId = wire.fromId;
  const nextLabel = wireLabelInput.value.trim();
  const updatedWire: Wire = {
    ...wire,
    fromId: nextFromId,
    toId: nextToId,
    kind: wirePillKind,
    label: nextLabel,
  };
  const rev = snapshot.doc.revision ?? 0;
  spatialIndex.applyDelta(
    snapshot,
    { delta: true, field: currentField, baseRevision: rev, revision: rev, updatedWires: [updatedWire] },
    measuredCardHeights,
  );
  refreshWirePillUI(wire);
  renderAll();
  showToast("Reversed wire direction");
  void transport
    .sync(
      withClientRev({
        action: "put_wire",
        field: currentField,
        wire: {
          id: wire.id,
          fromId: nextFromId,
          toId: nextToId,
          kind: wire.kind,
          label: nextLabel,
        },
      }),
    )
    .catch((e) => showToast(String(e)));
}

function closeWirePill(saveDirtyLabel = false): void {
  if (saveDirtyLabel && selectedWireId) {
    const wire = spatialIndex.wireById.get(selectedWireId);
    const nextLabel = wireLabelInput.value.trim();
    if (wire && (wire.label !== nextLabel || wire.kind !== wirePillKind)) {
      wire.kind = wirePillKind;
      wire.label = nextLabel;
      const rev = snapshot.doc.revision ?? 0;
      spatialIndex.applyDelta(
        snapshot,
        { delta: true, field: currentField, baseRevision: rev, revision: rev, updatedWires: [wire] },
        measuredCardHeights,
      );
      void transport
        .sync(
          withClientRev({
            action: "put_wire",
            field: currentField,
            wire: {
              id: wire.id,
              fromId: wire.fromId,
              toId: wire.toId,
              kind: wire.kind,
              label: nextLabel,
            },
          }),
        )
        .catch((e) => showToast(String(e)));
    }
  }
  wirePill.classList.remove("open");
  selectedWireId = null;
}

// ---- Media / Link Upload & Unfurl Helpers ----
function openMediaDialog(targetCardId: string | null): void {
  mediaTargetCardId = targetCardId;
  mediaDialogTitle.textContent = targetCardId
    ? `Attach Media or Link to Card`
    : `Add Media or Link to Canvas`;
  mediaFileInput.value = "";
  mediaUrlInput.value = "";
  mediaDialog.showModal();
  mediaUrlInput.focus();
}

async function uploadFilesToCanvas(
  files: FileList | File[],
  opts: { cardId?: string | null; worldX?: number; worldY?: number },
): Promise<void> {
  const list = Array.from(files);
  if (list.length === 0) return;

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    showToast(`Tinking.... uploading ${file.name}`);
    try {
      const base64Data = await fileToBase64(file);
      await transport.uploadAsset({
        field: currentField,
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        base64Data,
        cardId: opts.cardId || undefined,
        x:
          opts.cardId || opts.worldX === undefined
            ? undefined
            : Math.round(opts.worldX + i * (DEFAULT_CARD_W + 24)),
        y:
          opts.cardId || opts.worldY === undefined
            ? undefined
            : Math.round(opts.worldY),
      });
      showToast(`Added ${file.name}`);
    } catch (e) {
      showToast(`Upload failed: ${String(e)}`);
    }
  }
}

async function submitUrlToCanvas(
  rawUrl: string,
  opts: { cardId?: string | null; worldX?: number; worldY?: number },
): Promise<void> {
  const url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) {
    showToast("Enter a valid http:// or https:// URL");
    return;
  }
  showToast("Tinking.... unfurling link");
  try {
    await transport.unfurlUrl({
      field: currentField,
      url,
      cardId: opts.cardId || undefined,
      x: opts.cardId ? undefined : Math.round(opts.worldX ?? 120),
      y: opts.cardId ? undefined : Math.round(opts.worldY ?? 120),
    });
    showToast("Added link preview");
  } catch (e) {
    showToast(`Link fetch failed: ${String(e)}`);
  }
}

// ---- Terminal Focus Mode ----
function enterFocusMode(card: Card): void {
  closeStudio(false);
  closeWirePill();
  clearMagnetic(false);
  if (!preFocusCamera) {
    preFocusCamera = { ...camera };
  }
  focusedCardId = card.id;
  selectedCardIds.clear();
  selectedCardIds.add(card.id);
  focusBanner.classList.add("show");

  const rect = viewport.getBoundingClientRect();
  const targetW = rect.width * 0.82;
  const targetH = (rect.height - 64) * 0.82;
  const zoom = clampZoom(Math.min(targetW / Math.max(card.w, 260), targetH / Math.max(card.h, 180)));
  const cx = card.x + card.w / 2;
  const cy = card.y + card.h / 2;
  const isChat = snapshot.parsed[card.id]?.kind === "chat";
  const bannerLabel = focusBanner.querySelector("span:first-child");
  if (bannerLabel) bannerLabel.textContent = isChat ? "Chat Focus Mode" : "Terminal Focus Mode";

  animateCameraTo(
    {
      x: rect.width / 2 - cx * zoom,
      y: (rect.height + 24) / 2 - cy * zoom,
      zoom,
    },
    FOCUS_ANIM_MS,
    () => {
      if (isChat) {
        const ta = cardLayer.querySelector<HTMLTextAreaElement>(
          `textarea[data-chat-composer="${CSS.escape(card.id)}"]`,
        );
        if (ta && !ta.disabled) ta.focus();
      } else {
        const input = cardLayer.querySelector<HTMLInputElement>(
          `[data-card-id="${CSS.escape(card.id)}"] .term-focus-input`,
        );
        if (input) input.focus();
      }
    },
  );
}

function exitFocusMode(): void {
  if (!focusedCardId) return;
  const restore = preFocusCamera;
  focusedCardId = null;
  preFocusCamera = null;
  focusBanner.classList.remove("show");
  if (restore) {
    animateCameraTo(restore, FOCUS_ANIM_MS);
  } else {
    renderAll();
  }
}

// ---- Pointer & Canvas Interactions ----
function setBoxDrawMode(on: boolean): void {
  boxDrawMode = on;
  btnAddBox.classList.toggle("active", on);
  viewport.classList.toggle("mode-box", on);
}

function createOptimisticWire(fromId: string, toId: string): void {
  const fromIsBox = spatialIndex.boxById.has(fromId);
  const kind: WireKind = fromIsBox ? "context" : "flow";
  const wireId = `wire_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const newWire: Wire = {
    id: wireId,
    fromId,
    toId,
    kind,
    label: "",
    author: "user",
    armedHash: null,
  };
  const rev = snapshot.doc.revision ?? 0;
  spatialIndex.applyDelta(
    snapshot,
    {
      delta: true,
      field: currentField,
      baseRevision: rev,
      revision: rev,
      updatedWires: [newWire],
      wireTrustDelta: { [wireId]: "armed" },
    },
    measuredCardHeights,
  );
  renderAll();
  void transport
    .sync(
      withClientRev({
        action: "put_wire",
        field: currentField,
        wire: { id: wireId, fromId, toId, kind, label: "" },
      }),
    )
    .catch((e) => showToast(String(e)));
}

viewport.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 && e.button !== 1) return;
  const target = e.target as HTMLElement;
  if (target.closest("button, input, textarea, select, label, a, video")) {
    return;
  }
  if (!tapWireFromId && target.closest(".chat-transcript, .chat-composer")) {
    return;
  }

  clearMagnetic(false);

  // 0. Direct Wire Selection (handle on pointerdown before pan capture or DOM redraw!)
  if (!spacePressed && !boxDrawMode && !tapWireFromId) {
    const wireGroup = (e.target as Element).closest?.("[data-wire-id]");
    if (wireGroup) {
      const wireId = wireGroup.getAttribute("data-wire-id")!;
      e.stopPropagation();
      renderHandlers.onSelectWire(wireId, e.clientX, e.clientY);
      return;
    }
  }

  if (selectedWireId) {
    closeWirePill(true);
    renderAll();
  }

  if (studioOpen) {
    closeStudio(true, true);
  }

  // Tap-to-wire completion (mobile/touch friendly!)
  if (tapWireFromId) {
    const cardEl = target.closest<HTMLElement>(".field-card");
    const fromId = tapWireFromId;
    tapWireFromId = null;
    viewport.classList.remove("mode-wire");
    if (cardEl && cardEl.dataset.cardId && cardEl.dataset.cardId !== fromId) {
      createOptimisticWire(fromId, cardEl.dataset.cardId);
      showToast("Wired cards");
      return;
    }
  }

  // 1. Crosshair Box Draw Mode
  if (boxDrawMode && !spacePressed) {
    const pt = screenToWorld(e.clientX, e.clientY);
    activeDrag = {
      kind: "draw_box",
      startWorldX: pt.x,
      startWorldY: pt.y,
      curWorldX: pt.x,
      curWorldY: pt.y,
    };
    boxDrawPreview.style.display = "block";
    boxDrawPreview.style.left = `${pt.x}px`;
    boxDrawPreview.style.top = `${pt.y}px`;
    boxDrawPreview.style.width = "0px";
    boxDrawPreview.style.height = "0px";
    viewport.setPointerCapture(e.pointerId);
    return;
  }

  // 2. Output Connector Port -> Start Wire Pull
  const portOut = target.closest<HTMLElement>("[data-port-out]");
  if (portOut && !spacePressed) {
    const fromId = portOut.dataset.portOut!;
    const rect = getRectForNode(snapshot.doc, fromId, measuredCardHeights, spatialIndex);
    if (rect) {
      const pt = screenToWorld(e.clientX, e.clientY);
      activeDrag = {
        kind: "wire",
        fromId,
        x1: rect.x + rect.w,
        y1: rect.y + rect.h / 2,
        x2: pt.x,
        y2: pt.y,
      };
      viewport.classList.add("mode-wire");
      viewport.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }
  }

  // 3. Resize Handle
  const resizeCard = target.closest<HTMLElement>("[data-resize-card]");
  if (resizeCard && !spacePressed) {
    const cardId = resizeCard.dataset.resizeCard!;
    const card = spatialIndex.cardById.get(cardId);
    if (card) {
      activeDrag = {
        kind: "resize_card",
        cardId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origW: card.w,
        origH: card.h,
      };
      viewport.setPointerCapture(e.pointerId);
      return;
    }
  }

  const resizeBox = target.closest<HTMLElement>("[data-resize-box]");
  if (resizeBox && !spacePressed) {
    const boxId = resizeBox.dataset.resizeBox!;
    const box = spatialIndex.boxById.get(boxId);
    if (box) {
      activeDrag = {
        kind: "resize_box",
        boxId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origW: box.w,
        origH: box.h,
      };
      viewport.setPointerCapture(e.pointerId);
      return;
    }
  }

  // 4. Card Selection & Drag
  const cardEl = target.closest<HTMLElement>(".field-card");
  if (cardEl && !spacePressed) {
    const cardId = cardEl.dataset.cardId!;
    const card = spatialIndex.cardById.get(cardId);
    if (card) {
      if (!e.shiftKey) selectedCardIds.clear();
      selectedCardIds.add(cardId);
      selectedBoxId = null;
      activeDrag = {
        kind: "card",
        cardId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: card.x,
        origY: card.y,
        moved: false,
      };
      viewport.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }
  }

  // 5. Box Header Drag
  const boxDragEl = target.closest<HTMLElement>("[data-box-drag]");
  if (boxDragEl && !spacePressed) {
    const boxId = boxDragEl.dataset.boxDrag!;
    const box = spatialIndex.boxById.get(boxId);
    if (box) {
      selectedCardIds.clear();
      selectedBoxId = boxId;
      const memberOrigs: Array<{ id: string; x: number; y: number }> = [];
      const memberIds = spatialIndex.membersByBoxId.get(boxId);
      if (memberIds) {
        for (const cid of memberIds) {
          const c = spatialIndex.cardById.get(cid);
          if (c) memberOrigs.push({ id: c.id, x: c.x, y: c.y });
        }
      }
      activeDrag = {
        kind: "box",
        boxId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: box.x,
        origY: box.y,
        memberOrigs,
        moved: false,
      };
      viewport.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }
  }

  // 5b. Macro Mode Canvas Hit-Testing (match DOM z-order: cards sit above wires, wires hit in gaps!)
  if (isMacroMode && !spacePressed) {
    const pt = screenToWorld(e.clientX, e.clientY);
    const hitCard = spatialIndex.hitTestCardAt(pt.x, pt.y);
    if (hitCard) {
      if (!e.shiftKey) selectedCardIds.clear();
      selectedCardIds.add(hitCard.id);
      selectedBoxId = null;
      activeDrag = {
        kind: "card",
        cardId: hitCard.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: hitCard.x,
        origY: hitCard.y,
        moved: false,
      };
      viewport.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }
    const hitWire = spatialIndex.hitTestWireAt(pt.x, pt.y, Math.min(12 / camera.zoom, 36));
    if (hitWire) {
      e.stopPropagation();
      renderHandlers.onSelectWire(hitWire.id, e.clientX, e.clientY);
      return;
    }
  }

  // 6. Pan Canvas
  selectedCardIds.clear();
  selectedBoxId = null;
  activeDrag = {
    kind: "pan",
    startX: e.clientX,
    startY: e.clientY,
    camX: camera.x,
    camY: camera.y,
  };
  viewport.classList.add("panning");
  viewport.setPointerCapture(e.pointerId);
  renderAll();
});

viewport.addEventListener("pointermove", (e) => {
  const drag = activeDrag;
  if (!drag) return;

  if (drag.kind === "pan") {
    camera.x = drag.camX + (e.clientX - drag.startX);
    camera.y = drag.camY + (e.clientY - drag.startY);
    scheduleViewportFrame();
    return;
  }

  if (drag.kind === "card") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    const card = spatialIndex.cardById.get(drag.cardId);
    if (card) {
      card.x = Math.round(drag.origX + dx);
      card.y = Math.round(drag.origY + dy);
      const h = measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H;
      spatialIndex.updateCardPosition(card, h);

      // O(1) direct DOM position update + O(deg) incident wire update — zero full renderAll() scan!
      const el = getMountedCardEl(card.id);
      if (el) {
        el.style.left = `${card.x}px`;
        el.style.top = `${card.y}px`;
      }
      const hitBox = findContainingBox(card.x + card.w / 2, card.y + h / 2);
      const nextDropId = hitBox ? hitBox.id : null;
      if (nextDropId !== dropTargetBoxId) {
        dropTargetBoxId = nextDropId;
        if (!isMacroMode) {
          renderBoxes(boxLayer, buildRenderState(undefined, undefined, undefined), renderHandlers);
        }
      }
      if (isMacroMode) {
        scheduleViewportFrame();
      } else {
        const incident = spatialIndex.getIncidentWires(card.id);
        updateIncidentWireDom(wireLayer, incident, buildRenderState(), renderHandlers);
      }
    }
    return;
  }

  if (drag.kind === "box") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    const box = spatialIndex.boxById.get(drag.boxId);
    if (box) {
      box.x = Math.round(drag.origX + dx);
      box.y = Math.round(drag.origY + dy);
      const boxEl = getMountedBoxEl(box.id);
      if (boxEl) {
        boxEl.style.left = `${box.x}px`;
        boxEl.style.top = `${box.y}px`;
      }
      const movedMembers: Card[] = [];
      for (const m of drag.memberOrigs) {
        const mc = spatialIndex.cardById.get(m.id);
        if (mc) {
          mc.x = Math.round(m.x + dx);
          mc.y = Math.round(m.y + dy);
          movedMembers.push(mc);
          const mcEl = getMountedCardEl(mc.id);
          if (mcEl) {
            mcEl.style.left = `${mc.x}px`;
            mcEl.style.top = `${mc.y}px`;
          }
        }
      }
      spatialIndex.updateBoxPosition(box, movedMembers, measuredCardHeights);
      if (isMacroMode) {
        scheduleViewportFrame();
      } else {
        const touchedWires = new Map<string, Wire>();
        for (const w of spatialIndex.getIncidentWires(box.id)) touchedWires.set(w.id, w);
        for (const mc of movedMembers) {
          for (const w of spatialIndex.getIncidentWires(mc.id)) touchedWires.set(w.id, w);
        }
        updateIncidentWireDom(
          wireLayer,
          Array.from(touchedWires.values()),
          buildRenderState(),
          renderHandlers,
        );
      }
    }
    return;
  }

  if (drag.kind === "resize_card") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    const card = spatialIndex.cardById.get(drag.cardId);
    if (card) {
      const isChat = snapshot.parsed[card.id]?.kind === "chat";
      card.w = Math.max(isChat ? 360 : 200, Math.round(drag.origW + dx));
      card.h = Math.max(isChat ? 340 : 120, Math.round(drag.origH + dy));
      spatialIndex.updateCardPosition(card, card.h);
      renderAll();
    }
    return;
  }

  if (drag.kind === "resize_box") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    const box = spatialIndex.boxById.get(drag.boxId);
    if (box) {
      box.w = Math.max(200, Math.round(drag.origW + dx));
      box.h = Math.max(140, Math.round(drag.origH + dy));
      spatialIndex.updateBoxPosition(box, [], measuredCardHeights);
      renderAll();
    }
    return;
  }

  if (drag.kind === "draw_box") {
    const pt = screenToWorld(e.clientX, e.clientY);
    drag.curWorldX = pt.x;
    drag.curWorldY = pt.y;
    const x = Math.min(drag.startWorldX, pt.x);
    const y = Math.min(drag.startWorldY, pt.y);
    const w = Math.abs(pt.x - drag.startWorldX);
    const h = Math.abs(pt.y - drag.startWorldY);
    boxDrawPreview.style.left = `${x}px`;
    boxDrawPreview.style.top = `${y}px`;
    boxDrawPreview.style.width = `${w}px`;
    boxDrawPreview.style.height = `${h}px`;
    return;
  }

  if (drag.kind === "wire") {
    const pt = screenToWorld(e.clientX, e.clientY);
    drag.x2 = pt.x;
    drag.y2 = pt.y;
    const hit = spatialIndex.hitTestCardAt(pt.x, pt.y);
    wireTargetCardId = hit && hit.id !== drag.fromId ? hit.id : null;
    scheduleViewportFrame();
  }
});

viewport.addEventListener("pointerup", () => {
  if (!activeDrag) return;
  const drag = activeDrag;
  activeDrag = null;
  viewport.classList.remove("panning", "mode-wire");

  if (drag.kind === "card") {
    const card = spatialIndex.cardById.get(drag.cardId);
    const h = card ? measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H : DEFAULT_CARD_H;
    const hitBox = card ? findContainingBox(card.x + card.w / 2, card.y + h / 2) : null;
    dropTargetBoxId = null;
    if (card && drag.moved) {
      const prevBoxId = card.boxId;
      const nextBoxId = hitBox ? hitBox.id : null;
      card.boxId = nextBoxId;
      if (prevBoxId !== nextBoxId) {
        if (prevBoxId) spatialIndex.membersByBoxId.get(prevBoxId)?.delete(card.id);
        if (nextBoxId) {
          let set = spatialIndex.membersByBoxId.get(nextBoxId);
          if (!set) {
            set = new Set<string>();
            spatialIndex.membersByBoxId.set(nextBoxId, set);
          }
          set.add(card.id);
        }
      }
      saveLocalCache(snapshot);
      scheduleCoalescedSync(`card:${card.id}`, {
        action: "move_card",
        field: currentField,
        cardId: card.id,
        x: card.x,
        y: card.y,
        w: card.w,
        h: card.h,
      });
    }
    renderAll();
    return;
  }

  if (drag.kind === "box") {
    const box = spatialIndex.boxById.get(drag.boxId);
    if (box && drag.moved) {
      saveLocalCache(snapshot);
      scheduleCoalescedSync(`box:${box.id}`, {
        action: "move_box",
        field: currentField,
        boxId: box.id,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
      });
    }
    renderAll();
    return;
  }

  if (drag.kind === "resize_card") {
    const card = spatialIndex.cardById.get(drag.cardId);
    if (card) {
      saveLocalCache(snapshot);
      scheduleCoalescedSync(`card:${card.id}`, {
        action: "move_card",
        field: currentField,
        cardId: card.id,
        x: card.x,
        y: card.y,
        w: card.w,
        h: card.h,
      });
    }
    return;
  }

  if (drag.kind === "resize_box") {
    const box = spatialIndex.boxById.get(drag.boxId);
    if (box) {
      saveLocalCache(snapshot);
      scheduleCoalescedSync(`box:${box.id}`, {
        action: "move_box",
        field: currentField,
        boxId: box.id,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
      });
    }
    return;
  }

  if (drag.kind === "draw_box") {
    boxDrawPreview.style.display = "none";
    setBoxDrawMode(false);
    const rawW = Math.abs(drag.curWorldX - drag.startWorldX);
    const rawH = Math.abs(drag.curWorldY - drag.startWorldY);
    const x = Math.round(rawW < 18 ? drag.startWorldX : Math.min(drag.startWorldX, drag.curWorldX));
    const y = Math.round(rawH < 18 ? drag.startWorldY : Math.min(drag.startWorldY, drag.curWorldY));
    const w = Math.round(rawW < 18 ? DEFAULT_BOX_W : Math.max(180, rawW));
    const h = Math.round(rawH < 18 ? DEFAULT_BOX_H : Math.max(120, rawH));

    const title = window.prompt("Box title:", `Group ${snapshot.doc.boxes.length + 1}`);
    if (title !== null) {
      void transport
        .sync({
          action: "put_box",
          field: currentField,
          box: { title: title.trim() || "Box", x, y, w, h, color: "sky" },
        })
        .catch((e) => showToast(String(e)));
    }
    return;
  }

  if (drag.kind === "wire") {
    const toId = wireTargetCardId;
    wireTargetCardId = null;
    if (toId && toId !== drag.fromId) {
      createOptimisticWire(drag.fromId, toId);
    } else {
      renderAll();
    }
  }
});

// Double-click canvas -> new card; double-click card -> Studio (or Focus Mode for /sh!)
viewport.addEventListener("dblclick", (e) => {
  const target = e.target as HTMLElement;
  if (
    target.closest(
      "button, input, textarea, select, a, video, .chat-transcript, .chat-composer",
    )
  ) {
    return;
  }

  const cardEl = target.closest<HTMLElement>(".field-card");
  if (cardEl) {
    const cardId = cardEl.dataset.cardId!;
    const card = spatialIndex.cardById.get(cardId);
    if (!card) return;
    const parsed = snapshot.parsed[card.id];
    if (parsed?.kind === "shell") {
      enterFocusMode(card);
    } else {
      openStudioForExistingCard(card);
    }
    return;
  }

  const pt = screenToWorld(e.clientX, e.clientY);
  if (isMacroMode) {
    const hitCard = spatialIndex.hitTestCardAt(pt.x, pt.y);
    if (hitCard) {
      selectedCardIds.clear();
      selectedCardIds.add(hitCard.id);
      renderAll();
      if (snapshot.parsed[hitCard.id]?.kind === "shell") {
        enterFocusMode(hitCard);
      } else {
        openStudioForExistingCard(hitCard);
      }
      return;
    }
  }
  openStudioForNewCard(pt.x - DEFAULT_CARD_W / 2, pt.y - 40);
});

// Wheel pan & zoom (isolated over chat transcripts & composers so trackpad scrolls chat!)
viewport.addEventListener(
  "wheel",
  (e) => {
    const target = e.target as HTMLElement | null;
    if (
      !e.ctrlKey &&
      !e.metaKey &&
      target?.closest(".chat-transcript, .chat-composer-input")
    ) {
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    const isPinchOrMouseZoom =
      e.ctrlKey || e.metaKey || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50);

    if (isPinchOrMouseZoom) {
      const rect = viewport.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const prevZoom = camera.zoom;
      const factor = Math.exp(-e.deltaY * 0.0022);
      const nextZoom = clampZoom(prevZoom * factor);
      const ratio = nextZoom / prevZoom;
      camera.x = sx - (sx - camera.x) * ratio;
      camera.y = sy - (sy - camera.y) * ratio;
      camera.zoom = nextZoom;
      scheduleViewportFrame();
    } else {
      camera.x -= e.deltaX;
      camera.y -= e.deltaY;
      scheduleViewportFrame();
    }
  },
  { passive: false },
);

// ---- Drag-and-Drop Files onto Canvas or Card ----
window.addEventListener("dragenter", (e) => {
  if (!e.dataTransfer?.types?.includes("Files")) return;
  e.preventDefault();
  fileDragDepth++;
  dropOverlay.classList.add("show");
});

window.addEventListener("dragover", (e) => {
  if (!e.dataTransfer?.types?.includes("Files")) return;
  e.preventDefault();
  const pt = screenToWorld(e.clientX, e.clientY);
  const hit = spatialIndex.hitTestCardAt(pt.x, pt.y);
  const nextId = hit ? hit.id : null;
  if (nextId !== fileDropCardId) {
    fileDropCardId = nextId;
    renderAll();
  }
});

window.addEventListener("dragleave", (e) => {
  if (!e.dataTransfer?.types?.includes("Files")) return;
  fileDragDepth = Math.max(0, fileDragDepth - 1);
  if (fileDragDepth === 0) {
    dropOverlay.classList.remove("show");
    if (fileDropCardId) {
      fileDropCardId = null;
      renderAll();
    }
  }
});

window.addEventListener("drop", (e) => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  fileDragDepth = 0;
  dropOverlay.classList.remove("show");
  const targetCardId = fileDropCardId;
  fileDropCardId = null;
  renderAll();

  const pt = screenToWorld(e.clientX, e.clientY);
  void uploadFilesToCanvas(e.dataTransfer.files, {
    cardId: targetCardId,
    worldX: pt.x - DEFAULT_CARD_W / 2,
    worldY: pt.y - 40,
  });
});

// ---- Clipboard Paste (Cmd+V for images/files or https:// URLs) ----
window.addEventListener("paste", (e) => {
  if (isTypingTarget(e.target)) return;
  const cd = e.clipboardData;
  if (!cd) return;

  const rect = viewport.getBoundingClientRect();
  const pt = screenToWorld(rect.width / 2, rect.height / 2);
  const selectedId = selectedCardIds.size === 1 ? [...selectedCardIds][0] : null;

  if (cd.files && cd.files.length > 0) {
    e.preventDefault();
    void uploadFilesToCanvas(cd.files, {
      cardId: selectedId,
      worldX: pt.x - DEFAULT_CARD_W / 2,
      worldY: pt.y - 40,
    });
    return;
  }

  const text = cd.getData("text/plain")?.trim();
  if (text && /^https?:\/\/\S+$/i.test(text)) {
    e.preventDefault();
    void submitUrlToCanvas(text, {
      cardId: selectedId,
      worldX: pt.x - DEFAULT_CARD_W / 2,
      worldY: pt.y - 40,
    });
  }
});

// ---- Floating Card Quick-Action Bar Events ----
function getSingleSelectedCard(): Card | null {
  if (selectedCardIds.size !== 1) return null;
  const id = [...selectedCardIds][0];
  return spatialIndex.cardById.get(id) ?? null;
}

actEdit.addEventListener("click", () => {
  const card = getSingleSelectedCard();
  if (!card) return;
  if (snapshot.parsed[card.id]?.kind === "shell") enterFocusMode(card);
  else openStudioForExistingCard(card);
});

actWire.addEventListener("click", () => {
  const card = getSingleSelectedCard();
  if (!card) return;
  tapWireFromId = card.id;
  viewport.classList.add("mode-wire");
  showToast("Tap or click another card to wire →");
});

actAttach.addEventListener("click", () => {
  const card = getSingleSelectedCard();
  if (card) openMediaDialog(card.id);
});

actColor.addEventListener("click", () => {
  const card = getSingleSelectedCard();
  if (!card) return;
  const idx = CARD_COLORS.indexOf(card.color || "paper");
  const nextColor = CARD_COLORS[(idx + 1) % CARD_COLORS.length];
  card.color = nextColor;
  saveLocalCache(snapshot);
  renderAll();
  void transport
    .sync({
      action: "put_card",
      field: currentField,
      card: { id: card.id, text: card.text, color: nextColor },
    })
    .catch((e) => showToast(String(e)));
});

actAdopt.addEventListener("click", () => {
  const card = getSingleSelectedCard();
  if (card) renderHandlers.onAdoptCard(card);
});

actRun.addEventListener("click", () => {
  const card = getSingleSelectedCard();
  if (!card) return;
  void transport
    .run(currentField, card.id)
    .then(() => showToast(`Ran ${card.id}`))
    .catch((e) => showToast(String(e)));
});

actDelete.addEventListener("click", () => {
  const card = getSingleSelectedCard();
  if (!card) return;
  selectedCardIds.delete(card.id);
  optimisticRemoveCards([card.id]);
  renderAll();
  void transport
    .sync(withClientRev({ action: "delete_card", field: currentField, cardId: card.id }))
    .then(() => showToast("Card deleted"))
    .catch((e) => showToast(String(e)));
});

// ---- Media / Lightbox / Doc Dialog Events ----
btnAddMedia.addEventListener("click", () => {
  const selectedId = selectedCardIds.size === 1 ? [...selectedCardIds][0] : null;
  openMediaDialog(selectedId);
});

mediaDialogClose.addEventListener("click", () => mediaDialog.close());
lightboxClose.addEventListener("click", () => lightboxDialog.close());
docDialogClose.addEventListener("click", () => docDialog.close());

mediaFileInput.addEventListener("change", () => {
  if (!mediaFileInput.files?.length) return;
  const files = Array.from(mediaFileInput.files);
  const targetId = mediaTargetCardId;
  mediaDialog.close();
  void uploadFilesToCanvas(files, {
    cardId: targetId,
  });
});

mediaUrlSubmit.addEventListener("click", () => {
  const url = mediaUrlInput.value.trim();
  if (!url) return;
  const rect = viewport.getBoundingClientRect();
  const pt = screenToWorld(rect.width / 2, rect.height / 2);
  const targetId = mediaTargetCardId;
  mediaDialog.close();
  void submitUrlToCanvas(url, {
    cardId: targetId,
    worldX: pt.x - DEFAULT_CARD_W / 2,
    worldY: pt.y - 40,
  });
});

mediaUrlInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    mediaUrlSubmit.click();
  }
});

// ---- Studio Events ----
studioTextarea.addEventListener("input", () => {
  studioKindHint.textContent = detectQuickKindHint(studioTextarea.value);
  syncStudioAgentBar();
});

studioHarnessSelect?.addEventListener("change", () => {
  studioTextarea.value = rewriteAgentHeaderLine(
    studioTextarea.value,
    { harness: studioHarnessSelect.value, model: null, effort: null },
    snapshot.harnesses,
  );
  studioKindHint.textContent = detectQuickKindHint(studioTextarea.value);
  syncStudioAgentBar();
});

studioModelSelect?.addEventListener("change", () => {
  studioTextarea.value = rewriteAgentHeaderLine(
    studioTextarea.value,
    { model: studioModelSelect.value || null },
    snapshot.harnesses,
  );
  syncStudioAgentBar();
});

studioEffortSelect?.addEventListener("change", () => {
  studioTextarea.value = rewriteAgentHeaderLine(
    studioTextarea.value,
    { effort: studioEffortSelect.value || null },
    snapshot.harnesses,
  );
  syncStudioAgentBar();
});

studioTextarea.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    closeStudio(true);
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    closeStudio(false);
  }
});

studioSave.addEventListener("click", () => closeStudio(true));
studioCancel.addEventListener("click", () => closeStudio(false));
studioDelete.addEventListener("click", () => {
  const id = studioCardId;
  closeStudio(false);
  if (id) {
    selectedCardIds.delete(id);
    optimisticRemoveCards([id]);
    renderAll();
    void transport
      .sync(withClientRev({ action: "delete_card", field: currentField, cardId: id }))
      .then(() => showToast("Card deleted"))
      .catch((e) => showToast(String(e)));
  }
});

// ---- Wire Pill Events ----
wireCloseBtn.addEventListener("click", () => {
  closeWirePill(true);
  renderAll();
});

wireReverseBtn.addEventListener("click", () => {
  reverseSelectedWire();
});

wireLabelInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    wireSaveBtn.click();
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    closeWirePill(false);
    renderAll();
  }
});

wireSaveBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wire = spatialIndex.wireById.get(selectedWireId);
  if (!wire) return;
  const id = wire.id;
  const fromId = wire.fromId;
  const toId = wire.toId;
  const kind = wirePillKind;
  const label = wireLabelInput.value.trim();
  wire.kind = kind;
  wire.label = label;
  const rev = snapshot.doc.revision ?? 0;
  spatialIndex.applyDelta(
    snapshot,
    { delta: true, field: currentField, baseRevision: rev, revision: rev, updatedWires: [wire] },
    measuredCardHeights,
  );
  closeWirePill(false);
  renderAll();
  showToast("Updated wire");
  void transport
    .sync(
      withClientRev({
        action: "put_wire",
        field: currentField,
        wire: { id, fromId, toId, kind, label },
      }),
    )
    .catch((e) => showToast(String(e)));
});

wireArmBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wireId = selectedWireId;
  closeWirePill(false);
  void transport
    .adopt({ action: "arm_wire", field: currentField, wireId })
    .then(() => showToast("Wire armed"))
    .catch((e) => showToast(String(e)));
});

wireDeleteBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wireId = selectedWireId;
  optimisticRemoveWire(wireId);
  closeWirePill(false);
  renderAll();
  showToast("Wire deleted");
  void transport
    .sync(withClientRev({ action: "delete_wire", field: currentField, wireId }))
    .catch((e) => showToast(String(e)));
});

// ---- HUD Button Events ----
fieldSelect.addEventListener("change", () => {
  let nextField = fieldSelect.value;
  if (nextField === "__new__") {
    const raw = window.prompt("New field name:", "");
    const clean = raw?.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!clean) {
      updateFieldSelector();
      return;
    }
    nextField = clean;
  }
  currentField = nextField;
  clearRetainedDom();
  spatialIndex.clear();
  measuredCardHeights.clear();
  chatScrollTops.clear();
  chatLastMsgCounts.clear();
  chatLastStatuses.clear();
  selectedCardIds.clear();
  selectedBoxId = null;
  selectedWireId = null;
  hasAppliedInitialFit = false;
  lastReport = null;
  try {
    const u = new URL(window.location.href);
    u.searchParams.set("field", currentField);
    window.history.replaceState(null, "", u.toString());
  } catch {
    // Ignore history errors in opaque iframe
  }
  const cached = loadLocalCache(currentField);
  if (cached) {
    snapshot = cached;
    spatialIndex.rebuild(cached.doc, measuredCardHeights);
    setBootLoading(false);
    updateFieldSelector();
    renderAll();
  } else {
    setBootLoading(true);
  }
  void transport
    .sync({ action: "get", field: currentField })
    .catch((e) => {
      setBootLoading(false);
      showToast(String(e));
    });
});

async function createChatCard(): Promise<void> {
  closeStudio(false);
  closeWirePill();
  const rect = viewport.getBoundingClientRect();
  const pt = screenToWorld(rect.width / 2, rect.height / 2);
  const availHarness =
    snapshot.harnesses?.find((h) => h.id === "claude" && h.available) ||
    snapshot.harnesses?.find((h) => h.available) ||
    snapshot.harnesses?.[0];
  const hId = availHarness?.id || "claude";
  const fieldDef = snapshot.doc.defaults?.[hId];
  const model = fieldDef?.model || availHarness?.defaultModel || "sonnet";
  const effort = fieldDef?.effort || availHarness?.defaultEffort || "medium";
  const attrs = [`harness=${hId}`, `model=${model}`];
  if (effort && (!availHarness || availHarness.efforts.length > 0)) {
    attrs.push(`effort=${effort}`);
  }
  const text = `/chat [${attrs.join(" ")}]`;
  const prevIds = new Set(snapshot.doc.cards.map((c) => c.id));

  try {
    const nextSnap = await transport.sync(
      withClientRev({
        action: "put_card",
        field: currentField,
        card: {
          text,
          x: Math.round(pt.x - DEFAULT_CHAT_W / 2),
          y: Math.round(pt.y - DEFAULT_CHAT_H / 2),
          w: DEFAULT_CHAT_W,
          h: DEFAULT_CHAT_H,
          color: "paper",
        },
      }),
    );
    const effSnap = nextSnap ?? snapshot;
    const created =
      effSnap.doc.cards.find((c) => !prevIds.has(c.id)) ||
      effSnap.doc.cards[effSnap.doc.cards.length - 1];
    if (created) {
      selectedCardIds.clear();
      selectedCardIds.add(created.id);
      renderAll();
      const ta = cardLayer.querySelector<HTMLTextAreaElement>(
        `textarea[data-chat-composer="${CSS.escape(created.id)}"]`,
      );
      if (ta && !ta.disabled) ta.focus();
    }
  } catch (e) {
    showToast(String(e));
  }
}

btnAddCard.addEventListener("click", () => {
  const rect = viewport.getBoundingClientRect();
  const pt = screenToWorld(rect.width / 2, rect.height / 2);
  openStudioForNewCard(pt.x - DEFAULT_CARD_W / 2, pt.y - 50, "", false);
});

btnAddChat?.addEventListener("click", () => {
  void createChatCard();
});

btnAddTerm.addEventListener("click", () => {
  const rect = viewport.getBoundingClientRect();
  const pt = screenToWorld(rect.width / 2, rect.height / 2);
  openStudioForNewCard(pt.x - DEFAULT_TERM_W / 2, pt.y - 100, "/sh ", true);
});

btnAddBox.addEventListener("click", () => {
  setBoxDrawMode(!boxDrawMode);
  if (boxDrawMode) showToast("Drag on canvas to draw a Box (Esc to cancel)");
});

btnUndo.addEventListener("click", () => {
  void transport
    .sync({ action: "undo", field: currentField })
    .then(() => showToast("Undid last change"))
    .catch((e) => showToast(String(e)));
});

btnDemo.addEventListener("click", () => {
  hasAppliedInitialFit = false;
  void transport
    .sync({ action: "seed_demo", field: currentField })
    .then(() => showToast("Loaded demo field"))
    .catch((e) => showToast(String(e)));
});

btnAdoptAll.addEventListener("click", () => {
  void transport
    .adopt({ action: "adopt_all", field: currentField })
    .then(() => showToast("Adopted & armed all proposals"))
    .catch((e) => showToast(String(e)));
});

btnAutoToggle?.addEventListener("click", () => {
  const nextPaused = !Boolean(snapshot.doc.autoDispatchPaused);
  void transport
    .sync(withClientRev({ action: "set_auto_pause", field: currentField, paused: nextPaused }))
    .then(() => showToast(nextPaused ? "Auto-dispatch PAUSED" : "Auto-dispatch LIVE"))
    .catch((e) => showToast(String(e)));
});

btnRun.addEventListener("click", () => {
  btnRun.disabled = true;
  btnRun.textContent = "Tinking....";
  void transport
    .run(currentField)
    .then((res) => {
      const rep = res?.report;
      if (rep) {
        showToast(
          `Ran ${rep.wavesExecuted} wave${rep.wavesExecuted === 1 ? "" : "s"} · ${rep.events.length} step${rep.events.length === 1 ? "" : "s"}`,
        );
      }
    })
    .catch((e) => showToast(String(e)))
    .finally(() => {
      btnRun.disabled = false;
      btnRun.textContent = "Run ▸";
    });
});

btnSendAgent.addEventListener("click", () => {
  const steps = lastReport?.pendingAgentSteps || [];
  if (steps.length === 0) return;
  const prompt = steps.map((s) => s.promptEnvelope).join("\n\n---\n\n");
  void transport
    .sendMessage(prompt)
    .then(() => showToast(`Sent ${steps.length} step(s) to Agent`))
    .catch((e) => showToast(String(e)));
});

btnAttachCtx.addEventListener("click", () => {
  const lines: string[] = [`Tinking selection on field "${currentField}":`];
  for (const id of selectedCardIds) {
    const c = snapshot.doc.cards.find((x) => x.id === id);
    if (c) lines.push(`- Card ${c.id}: ${c.text.replace(/\n/g, " / ")}`);
  }
  if (selectedBoxId) {
    const b = snapshot.doc.boxes.find((x) => x.id === selectedBoxId);
    if (b) {
      const members = snapshot.doc.cards.filter((c) => c.boxId === b.id);
      lines.push(`- Box "${b.title}" (${members.length} cards)`);
      for (const m of members) {
        lines.push(`  - ${m.id}: ${m.text.replace(/\n/g, " / ")}`);
      }
    }
  }
  void transport
    .updateModelContext(lines.join("\n"))
    .then(() => showToast("Attached selection to next prompt"))
    .catch((e) => showToast(String(e)));
});

function zoomAroundCenter(factor: number): void {
  const rect = viewport.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const prevZoom = camera.zoom;
  const nextZoom = clampZoom(prevZoom * factor);
  const ratio = nextZoom / prevZoom;
  camera.x = cx - (cx - camera.x) * ratio;
  camera.y = cy - (cy - camera.y) * ratio;
  camera.zoom = nextZoom;
  scheduleViewportFrame();
}

btnZoomIn.addEventListener("click", () => zoomAroundCenter(1.2));
btnZoomOut.addEventListener("click", () => zoomAroundCenter(1 / 1.2));
btnFit.addEventListener("click", () => fitAll(true));
btnTidy?.addEventListener("click", (e) => void runTidy(e.shiftKey || e.altKey));
btnTidyMobile?.addEventListener("click", (e) => void runTidy(e.shiftKey || e.altKey));
btnExitFocus.addEventListener("click", () => exitFocusMode());

btnTheme.addEventListener("click", () => {
  const root = document.documentElement;
  const current = root.getAttribute("data-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = current === "dark" || (!current && prefersDark);
  const next = isDark ? "light" : "dark";
  root.setAttribute("data-theme", next);
  if (isMacroMode) scheduleViewportFrame();
  try {
    localStorage.setItem("tinking:theme", next);
  } catch {
    // Ignore in opaque iframe
  }
});

// ---- Lifecycle Flushes (Speed First) ----
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushPendingSyncs();
});
window.addEventListener("pagehide", () => flushPendingSyncs());
window.addEventListener("resize", () => {
  positionCardActionBar();
  if (isMacroMode) scheduleViewportFrame();
});

// ---- Global Keyboard Shortcuts ----
window.addEventListener("keydown", (e) => {
  if (e.code === "Space" && !isTypingTarget(e.target)) {
    spacePressed = true;
    viewport.classList.add("panning");
  }

  if ((e.metaKey || e.ctrlKey) && e.key === ".") {
    if (focusedCardId) {
      e.preventDefault();
      exitFocusMode();
      return;
    }
  }

  if (e.key === "Escape") {
    if (tapWireFromId) {
      tapWireFromId = null;
      viewport.classList.remove("mode-wire");
      return;
    }
    if (boxDrawMode) {
      setBoxDrawMode(false);
      return;
    }
    if (studioOpen) {
      closeStudio(false);
      return;
    }
    if (selectedWireId) {
      closeWirePill();
      renderAll();
      return;
    }
    if (focusedCardId) {
      const now = Date.now();
      if (now - lastEscTimestamp < 650) {
        lastEscTimestamp = 0;
        exitFocusMode();
      } else {
        lastEscTimestamp = now;
        showToast("Press Esc again (or ⌘.) to exit Focus Mode");
      }
      return;
    }
  }

  if (isTypingTarget(e.target)) return;

  // R: Reverse selected wire direction (when a wire is selected and not typing)
  if (
    selectedWireId &&
    !e.shiftKey &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    e.key.toLowerCase() === "r"
  ) {
    e.preventDefault();
    reverseSelectedWire();
    return;
  }

  // Shift+T: Tidy canvas spacing (Shift+Alt+T for full auto-layout)
  if (e.shiftKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "t") {
    e.preventDefault();
    void runTidy(e.altKey);
    return;
  }

  // C: Drop a live AI Chat card (when no modal/dialog is open)
  if (
    !e.shiftKey &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    e.key.toLowerCase() === "c" &&
    !studioOpen &&
    !mediaDialog.open &&
    !lightboxDialog.open &&
    !docDialog.open
  ) {
    e.preventDefault();
    void createChatCard();
    return;
  }

  if (e.key === "Enter" && selectedCardIds.size === 1) {
    const id = [...selectedCardIds][0];
    const card = spatialIndex.cardById.get(id);
    if (card) {
      e.preventDefault();
      const selKind = snapshot.parsed[card.id]?.kind;
      if (selKind === "shell") {
        enterFocusMode(card);
      } else if (selKind === "chat") {
        const ta = cardLayer.querySelector<HTMLTextAreaElement>(
          `textarea[data-chat-composer="${CSS.escape(card.id)}"]`,
        );
        if (ta && !ta.disabled) ta.focus();
      } else {
        openStudioForExistingCard(card);
      }
    }
    return;
  }

  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    void transport
      .sync({ action: "undo", field: currentField })
      .then(() => showToast("Undid last change"))
      .catch((err) => showToast(String(err)));
    return;
  }

  if (e.key === "Backspace" || e.key === "Delete") {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    if (selectedWireId) {
      const id = selectedWireId;
      optimisticRemoveWire(id);
      closeWirePill();
      renderAll();
      void transport
        .sync(withClientRev({ action: "delete_wire", field: currentField, wireId: id }))
        .catch((e) => showToast(String(e)));
      return;
    }
    if (selectedBoxId) {
      const id = selectedBoxId;
      selectedBoxId = null;
      optimisticRemoveBox(id);
      renderAll();
      void transport
        .sync(withClientRev({ action: "delete_box", field: currentField, boxId: id }))
        .catch((e) => showToast(String(e)));
      return;
    }
    if (selectedCardIds.size > 0) {
      const ids = [...selectedCardIds];
      selectedCardIds.clear();
      optimisticRemoveCards(ids);
      renderAll();
      for (const cardId of ids) {
        void transport
          .sync(withClientRev({ action: "delete_card", field: currentField, cardId }))
          .catch((e) => showToast(String(e)));
      }
    }
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code === "Space") {
    spacePressed = false;
    if (!activeDrag) viewport.classList.remove("panning");
  }
});

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

// ---- Boot ----
async function boot(): Promise<void> {
  try {
    const savedTheme = localStorage.getItem("tinking:theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      document.documentElement.setAttribute("data-theme", savedTheme);
    }
  } catch {
    // Ignore in opaque iframe
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const qField = params.get("field")?.trim();
    if (qField) currentField = qField;
  } catch {
    // Ignore
  }

  // Instant 0ms local cache hydration before network roundtrip
  const cached = loadLocalCache(currentField);
  if (cached) {
    snapshot = cached;
    spatialIndex.rebuild(cached.doc, measuredCardHeights);
    setBootLoading(false);
    updateFieldSelector();
    renderAll();
  } else {
    setBootLoading(true);
  }
  applyCameraTransform();
  await transport.init();
  if (transport.mode === "http") {
    await transport
      .sync({ action: "get", field: currentField })
      .catch(() => {})
      .finally(() => setBootLoading(false));
  } else {
    window.setTimeout(() => {
      if (snapshot.doc.cards.length === 0 && snapshot.doc.boxes.length === 0) {
        void transport
          .sync({ action: "get", field: currentField })
          .catch(() => {})
          .finally(() => setBootLoading(false));
      } else {
        setBootLoading(false);
      }
    }, 350);
  }
}

void boot();
