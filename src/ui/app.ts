import {
  CARD_COLORS,
  DEFAULT_BOX_H,
  DEFAULT_BOX_W,
  DEFAULT_CARD_H,
  DEFAULT_CARD_W,
  DEFAULT_TERM_H,
  DEFAULT_TERM_W,
  WIRE_KINDS,
} from "../constants.js";
import type {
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
  getRectForNode,
  renderBoxes,
  renderCards,
  renderWires,
  type RenderHandlers,
} from "./render.js";
import { FieldTransport } from "./transport.js";

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.2;
const FOCUS_ANIM_MS = 240;

// ---- DOM References ----
const viewport = document.getElementById("canvas-viewport") as HTMLElement;
const world = document.getElementById("world") as HTMLElement;
const boxLayer = document.getElementById("box-layer") as HTMLElement;
const boxDrawPreview = document.getElementById("box-draw-preview") as HTMLElement;
const wireLayer = document.getElementById("wire-layer") as unknown as SVGSVGElement;
const cardLayer = document.getElementById("card-layer") as HTMLElement;

const fieldSelect = document.getElementById("field-select") as HTMLSelectElement;
const btnAddCard = document.getElementById("btn-add-card") as HTMLButtonElement;
const btnAddTerm = document.getElementById("btn-add-term") as HTMLButtonElement;
const btnAddBox = document.getElementById("btn-add-box") as HTMLButtonElement;
const btnUndo = document.getElementById("btn-undo") as HTMLButtonElement;
const btnDemo = document.getElementById("btn-demo") as HTMLButtonElement;
const btnAttachCtx = document.getElementById("btn-attach-ctx") as HTMLButtonElement;
const btnAdoptAll = document.getElementById("btn-adopt-all") as HTMLButtonElement;
const btnSendAgent = document.getElementById("btn-send-agent") as HTMLButtonElement;
const btnRun = document.getElementById("btn-run") as HTMLButtonElement;
const btnZoomOut = document.getElementById("btn-zoom-out") as HTMLButtonElement;
const btnZoomIn = document.getElementById("btn-zoom-in") as HTMLButtonElement;
const btnFit = document.getElementById("btn-fit") as HTMLButtonElement;
const btnTheme = document.getElementById("btn-theme") as HTMLButtonElement;
const zoomReadout = document.getElementById("zoom-readout") as HTMLElement;

const focusBanner = document.getElementById("focus-banner") as HTMLElement;
const btnExitFocus = document.getElementById("btn-exit-focus") as HTMLButtonElement;

const studioPopover = document.getElementById("studio-popover") as HTMLElement;
const studioKindHint = document.getElementById("studio-kind-hint") as HTMLElement;
const studioSwatches = document.getElementById("studio-swatches") as HTMLElement;
const studioTextarea = document.getElementById("studio-textarea") as HTMLTextAreaElement;
const studioDelete = document.getElementById("studio-delete") as HTMLButtonElement;
const studioCancel = document.getElementById("studio-cancel") as HTMLButtonElement;
const studioSave = document.getElementById("studio-save") as HTMLButtonElement;

const wirePill = document.getElementById("wire-pill") as HTMLElement;
const wireKindRow = document.getElementById("wire-kind-row") as HTMLElement;
const wireLabelInput = document.getElementById("wire-label-input") as HTMLInputElement;
const wireDeleteBtn = document.getElementById("wire-delete-btn") as HTMLButtonElement;
const wireArmBtn = document.getElementById("wire-arm-btn") as HTMLButtonElement;
const wireSaveBtn = document.getElementById("wire-save-btn") as HTMLButtonElement;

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
};
let lastReport: RunReport | null = null;
let hasAppliedInitialFit = false;

let camera: CameraState = { x: 60, y: 80, zoom: 1 };
let cameraAnimRaf: number | null = null;

const selectedCardIds = new Set<string>();
let selectedBoxId: string | null = null;
let selectedWireId: string | null = null;
const expandedResultIds = new Set<string>();

// Studio state (strictly decoupled from card selection so redraws never reopen it!)
let studioOpen = false;
let studioCardId: string | null = null;
let studioIsNewDraft = false;
let studioDraftPos = { x: 0, y: 0, w: DEFAULT_CARD_W, h: DEFAULT_CARD_H };
let studioColor: CardColor = "paper";

// Wire pill state
let wirePillKind: WireKind = "flow";

// Box draw mode
let boxDrawMode = false;

// Focus mode state
let focusedCardId: string | null = null;
let preFocusCamera: CameraState | null = null;
let lastEscTimestamp = 0;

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
let spacePressed = false;
let toastTimer: number | null = null;

// ---- Helpers ----
function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove("show");
  }, 2400);
}

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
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

function applyCameraTransform(): void {
  world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
  const step = 24 * camera.zoom;
  viewport.style.backgroundSize = `${step}px ${step}px`;
  viewport.style.backgroundPosition = `${camera.x}px ${camera.y}px`;
  zoomReadout.textContent = `${Math.round(camera.zoom * 100)}%`;
}

function animateCameraTo(target: CameraState, durationMs = FOCUS_ANIM_MS, onDone?: () => void): void {
  if (cameraAnimRaf !== null) cancelAnimationFrame(cameraAnimRaf);
  const start = { ...camera };
  const t0 = performance.now();

  const tick = (now: number) => {
    const rawT = Math.min(1, (now - t0) / durationMs);
    // Cubic ease-out
    const t = 1 - Math.pow(1 - rawT, 3);
    camera = {
      x: start.x + (target.x - start.x) * t,
      y: start.y + (target.y - start.y) * t,
      zoom: start.zoom + (target.zoom - start.zoom) * t,
    };
    applyCameraTransform();
    if (rawT < 1) {
      cameraAnimRaf = requestAnimationFrame(tick);
    } else {
      cameraAnimRaf = null;
      renderAll();
      if (onDone) onDone();
    }
  };
  cameraAnimRaf = requestAnimationFrame(tick);
}

function fitAll(animate = false): void {
  const items = [
    ...snapshot.doc.cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })),
    ...snapshot.doc.boxes.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })),
  ];
  const rect = viewport.getBoundingClientRect();
  if (items.length === 0 || rect.width === 0 || rect.height === 0) {
    camera = { x: 60, y: 80, zoom: 1 };
    applyCameraTransform();
    return;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const it of items) {
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + it.w);
    maxY = Math.max(maxY, it.y + it.h);
  }
  const pad = 72;
  const contentW = Math.max(100, maxX - minX);
  const contentH = Math.max(100, maxY - minY);
  const availW = Math.max(200, rect.width - pad * 2);
  const availH = Math.max(200, rect.height - pad * 2 - 44);
  const zoom = clampZoom(Math.min(1.05, availW / contentW, availH / contentH));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const target: CameraState = {
    x: rect.width / 2 - cx * zoom,
    y: (rect.height + 24) / 2 - cy * zoom,
    zoom,
  };

  if (animate) {
    animateCameraTo(target, 200);
  } else {
    camera = target;
    applyCameraTransform();
  }
}

function findContainingBox(cx: number, cy: number): Box | null {
  // Prefer smallest box containing point if nested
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

// ---- Transport Bridge ----
const transport = new FieldTransport(
  {
    onSnapshot(next, report) {
      const prevZoomBucket = camera.zoom < 0.55;
      snapshot = next;
      currentField = next.doc.name || currentField;
      if (report) lastReport = report;
      updateFieldSelector();
      if (!hasAppliedInitialFit && (next.doc.cards.length > 0 || next.doc.boxes.length > 0)) {
        hasAppliedInitialFit = true;
        fitAll(false);
      } else {
        applyCameraTransform();
      }
      renderAll();
      if (prevZoomBucket !== (camera.zoom < 0.55)) renderAll();
    },
    onModeChange(mode, caps) {
      transportBadge.textContent = mode === "mcp" ? "MCP App" : "Web · SSE";
      btnAttachCtx.classList.toggle("hidden", !caps.canUpdateContext);
      updateHudActions();
    },
    onToolInput(args) {
      if (typeof args.field === "string" && args.field) {
        currentField = args.field;
      }
    },
    onError(msg) {
      showToast(`Error: ${msg}`);
    },
  },
  () => currentField,
);

// ---- Render Pipeline ----
const renderHandlers: RenderHandlers = {
  onToggleTodo(cardId, lineIndex) {
    void transport
      .sync({ action: "toggle_todo", field: currentField, cardId, lineIndex })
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
      `Execute Fieldwork card \`${card.id}\` on field \`${currentField}\`:\n\n${card.text}\n\nWhen finished, call \`field_complete_step\` with field="${currentField}" and cardId="${card.id}".`;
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
    void transport
      .sync({ action: "delete_box", field: currentField, boxId })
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
};

function updateFieldSelector(): void {
  const fields = snapshot.fields.length > 0 ? snapshot.fields : [currentField];
  fieldSelect.innerHTML = "";
  for (const f of fields) {
    const opt = document.createElement("option");
    opt.value = f;
    opt.textContent = f;
    if (f === currentField) opt.selected = true;
    fieldSelect.appendChild(opt);
  }
}

function updateHudActions(): void {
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
    btnSendAgent.textContent = `Send ${pendingSteps.length} Ready Step${pendingSteps.length === 1 ? "" : "s"} to Agent ↗`;
  }

  const hasSelection = selectedCardIds.size > 0 || Boolean(selectedBoxId);
  btnAttachCtx.classList.toggle("hidden", !(transport.canUpdateContext && hasSelection));

  const { cards, boxes, wires } = snapshot.doc;
  fieldStats.textContent = `${cards.length} card${cards.length === 1 ? "" : "s"} · ${boxes.length} box${boxes.length === 1 ? "" : "es"} · ${wires.length} wire${wires.length === 1 ? "" : "s"}`;

  if (lastReport) {
    const parts: string[] = [`${lastReport.wavesExecuted} wave${lastReport.wavesExecuted === 1 ? "" : "s"}`];
    if (lastReport.pendingAgentSteps.length > 0) {
      parts.push(`${lastReport.pendingAgentSteps.length} agent ready`);
    }
    if (lastReport.pendingAsks.length > 0) {
      parts.push(`${lastReport.pendingAsks.length} ask`);
    }
    if (lastReport.blockedProposals.length > 0) {
      parts.push(`${lastReport.blockedProposals.length} proposal${lastReport.blockedProposals.length === 1 ? "" : "s"}`);
    }
    runSummary.textContent = `· ${parts.join(" · ")}`;
  } else {
    runSummary.textContent = "";
  }
}

function renderAll(): void {
  const draftWire =
    activeDrag && activeDrag.kind === "wire"
      ? { x1: activeDrag.x1, y1: activeDrag.y1, x2: activeDrag.x2, y2: activeDrag.y2 }
      : null;

  const state = {
    snapshot,
    zoom: camera.zoom,
    selectedCardIds,
    selectedBoxId,
    selectedWireId,
    focusedCardId,
    dropTargetBoxId,
    wireTargetCardId,
    expandedResultIds,
    canMessage: transport.canMessage,
    draftWire,
  };

  renderBoxes(boxLayer, state, renderHandlers);
  renderWires(wireLayer, state, renderHandlers);
  renderCards(cardLayer, state, renderHandlers);
  updateHudActions();

  // Keep focus input focused if in terminal focus mode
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
    btn.type = "button";
    btn.addEventListener("click", () => {
      studioColor = color;
      buildStudioSwatches();
    });
    studioSwatches.appendChild(btn);
  }
}

function positionPopover(el: HTMLElement, anchorX: number, anchorY: number): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = 340;
  const h = 230;
  const left = Math.max(12, Math.min(vw - w - 12, anchorX));
  const top = Math.max(58, Math.min(vh - h - 12, anchorY));
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

function openStudioForExistingCard(card: Card): void {
  closeWirePill();
  studioOpen = true;
  studioCardId = card.id;
  studioIsNewDraft = false;
  studioColor = card.color || "paper";
  studioTextarea.value = card.text;
  studioKindHint.textContent = detectQuickKindHint(card.text);
  studioDelete.classList.remove("hidden");
  buildStudioSwatches();

  const screenPos = worldToScreen(card.x + card.w + 14, card.y);
  positionPopover(studioPopover, screenPos.x, screenPos.y);
  studioPopover.classList.add("open");
  studioTextarea.focus();
  studioTextarea.setSelectionRange(studioTextarea.value.length, studioTextarea.value.length);
}

function openStudioForNewCard(worldX: number, worldY: number, presetText = "", isTerm = false): void {
  closeWirePill();
  studioOpen = true;
  studioCardId = null;
  studioIsNewDraft = true;
  studioDraftPos = {
    x: Math.round(worldX),
    y: Math.round(worldY),
    w: isTerm ? DEFAULT_TERM_W : DEFAULT_CARD_W,
    h: isTerm ? DEFAULT_TERM_H : DEFAULT_CARD_H,
  };
  studioColor = isTerm ? "paper" : "paper";
  studioTextarea.value = presetText;
  studioKindHint.textContent = detectQuickKindHint(presetText);
  studioDelete.classList.add("hidden");
  buildStudioSwatches();

  const screenPos = worldToScreen(worldX, worldY);
  positionPopover(studioPopover, screenPos.x, screenPos.y);
  studioPopover.classList.add("open");
  studioTextarea.focus();
  studioTextarea.setSelectionRange(studioTextarea.value.length, studioTextarea.value.length);
}

function closeStudio(save: boolean): void {
  if (!studioOpen) return;
  const text = studioTextarea.value;
  const trimmed = text.trim();
  const isNew = studioIsNewDraft;
  const editId = studioCardId;
  const color = studioColor;
  const pos = { ...studioDraftPos };

  // ALWAYS close Studio immediately so redraws never reopen it!
  studioOpen = false;
  studioCardId = null;
  studioIsNewDraft = false;
  studioPopover.classList.remove("open");

  if (!save) return;

  // CRITICAL UX RULE: Esc or Cmd+Enter on a brand-new empty card discards it cleanly
  if (isNew && (!trimmed || /^\/(sh|term)$/i.test(trimmed))) {
    return;
  }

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
      .catch((e) => showToast(String(e)));
  } else if (editId) {
    if (!trimmed) {
      void transport
        .sync({ action: "delete_card", field: currentField, cardId: editId })
        .catch((e) => showToast(String(e)));
    } else {
      void transport
        .sync({
          action: "put_card",
          field: currentField,
          card: { id: editId, text, color },
        })
        .catch((e) => showToast(String(e)));
    }
  }
}

// ---- Wire Pill Editor ----
function openWirePill(wireId: string, clientX: number, clientY: number): void {
  const wire = snapshot.doc.wires.find((w) => w.id === wireId);
  if (!wire) return;

  wirePillKind = wire.kind;
  wireLabelInput.value = wire.label || "";
  renderWireKindChips();

  const trust = snapshot.wireTrust[wire.id];
  const needsArm = trust === "unarmed" || trust === "disarmed_by_change";
  wireArmBtn.classList.toggle("hidden", !needsArm);

  positionPopover(wirePill, clientX + 10, clientY - 20);
  wirePill.classList.add("open");
}

function renderWireKindChips(): void {
  wireKindRow.innerHTML = "";
  for (const kind of WIRE_KINDS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `wire-kind-chip${wirePillKind === kind ? " active" : ""}`;
    btn.textContent = WIRE_BADGE_MAP[kind].symbol;
    btn.addEventListener("click", () => {
      wirePillKind = kind;
      renderWireKindChips();
    });
    wireKindRow.appendChild(btn);
  }
}

function closeWirePill(): void {
  wirePill.classList.remove("open");
  selectedWireId = null;
}

// ---- Terminal Focus Mode ----
function enterFocusMode(card: Card): void {
  closeStudio(false);
  closeWirePill();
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

  animateCameraTo(
    {
      x: rect.width / 2 - cx * zoom,
      y: (rect.height + 24) / 2 - cy * zoom,
      zoom,
    },
    FOCUS_ANIM_MS,
    () => {
      const input = cardLayer.querySelector<HTMLInputElement>(
        `[data-card-id="${CSS.escape(card.id)}"] .term-focus-input`,
      );
      if (input) input.focus();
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

viewport.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 && e.button !== 1) return;
  const target = e.target as HTMLElement;

  // Ignore clicks inside interactive controls
  if (target.closest("button, input, textarea, select, label")) return;

  // Close wire pill when clicking outside
  if (selectedWireId) {
    closeWirePill();
    renderAll();
  }

  // Close Studio on outside canvas click (save if non-empty, discard if empty new)
  if (studioOpen) {
    closeStudio(true);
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
    const rect = getRectForNode(snapshot.doc, fromId);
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

  // 3. Resize Handle (Card or Box)
  const resizeCard = target.closest<HTMLElement>("[data-resize-card]");
  if (resizeCard && !spacePressed) {
    const cardId = resizeCard.dataset.resizeCard!;
    const card = snapshot.doc.cards.find((c) => c.id === cardId);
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
    const box = snapshot.doc.boxes.find((b) => b.id === boxId);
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
    const card = snapshot.doc.cards.find((c) => c.id === cardId);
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

  // 5. Box Header Drag (moves Box + its member cards together!)
  const boxDragEl = target.closest<HTMLElement>("[data-box-drag]");
  if (boxDragEl && !spacePressed) {
    const boxId = boxDragEl.dataset.boxDrag!;
    const box = snapshot.doc.boxes.find((b) => b.id === boxId);
    if (box) {
      selectedCardIds.clear();
      selectedBoxId = boxId;
      const memberOrigs = snapshot.doc.cards
        .filter((c) => c.boxId === boxId)
        .map((c) => ({ id: c.id, x: c.x, y: c.y }));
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
    applyCameraTransform();
    return;
  }

  if (drag.kind === "card") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    const card = snapshot.doc.cards.find((c) => c.id === drag.cardId);
    if (card) {
      card.x = Math.round(drag.origX + dx);
      card.y = Math.round(drag.origY + dy);
      const hitBox = findContainingBox(card.x + card.w / 2, card.y + card.h / 2);
      dropTargetBoxId = hitBox ? hitBox.id : null;
      renderAll();
    }
    return;
  }

  if (drag.kind === "box") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    const box = snapshot.doc.boxes.find((b) => b.id === drag.boxId);
    if (box) {
      box.x = Math.round(drag.origX + dx);
      box.y = Math.round(drag.origY + dy);
      for (const m of drag.memberOrigs) {
        const mc = snapshot.doc.cards.find((c) => c.id === m.id);
        if (mc) {
          mc.x = Math.round(m.x + dx);
          mc.y = Math.round(m.y + dy);
        }
      }
      renderAll();
    }
    return;
  }

  if (drag.kind === "resize_card") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    const card = snapshot.doc.cards.find((c) => c.id === drag.cardId);
    if (card) {
      card.w = Math.max(200, Math.round(drag.origW + dx));
      card.h = Math.max(120, Math.round(drag.origH + dy));
      renderAll();
    }
    return;
  }

  if (drag.kind === "resize_box") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    const box = snapshot.doc.boxes.find((b) => b.id === drag.boxId);
    if (box) {
      box.w = Math.max(200, Math.round(drag.origW + dx));
      box.h = Math.max(140, Math.round(drag.origH + dy));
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
    const hovered = snapshot.doc.cards.find(
      (c) =>
        c.id !== drag.fromId &&
        pt.x >= c.x - 10 &&
        pt.x <= c.x + c.w + 10 &&
        pt.y >= c.y - 10 &&
        pt.y <= c.y + c.h + 10,
    );
    wireTargetCardId = hovered ? hovered.id : null;
    renderAll();
  }
});

viewport.addEventListener("pointerup", () => {
  if (!activeDrag) return;
  const drag = activeDrag;
  activeDrag = null;
  viewport.classList.remove("panning", "mode-wire");

  if (drag.kind === "card") {
    const card = snapshot.doc.cards.find((c) => c.id === drag.cardId);
    const hitBox = card ? findContainingBox(card.x + card.w / 2, card.y + card.h / 2) : null;
    dropTargetBoxId = null;
    if (card && drag.moved) {
      card.boxId = hitBox ? hitBox.id : null;
      void transport
        .sync({
          action: "move_card",
          field: currentField,
          cardId: card.id,
          x: card.x,
          y: card.y,
          w: card.w,
          h: card.h,
        })
        .catch((e) => showToast(String(e)));
    }
    renderAll();
    return;
  }

  if (drag.kind === "box") {
    const box = snapshot.doc.boxes.find((b) => b.id === drag.boxId);
    if (box && drag.moved) {
      void transport
        .sync({
          action: "move_box",
          field: currentField,
          boxId: box.id,
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
        })
        .catch((e) => showToast(String(e)));
    }
    renderAll();
    return;
  }

  if (drag.kind === "resize_card") {
    const card = snapshot.doc.cards.find((c) => c.id === drag.cardId);
    if (card) {
      void transport
        .sync({
          action: "move_card",
          field: currentField,
          cardId: card.id,
          x: card.x,
          y: card.y,
          w: card.w,
          h: card.h,
        })
        .catch((e) => showToast(String(e)));
    }
    return;
  }

  if (drag.kind === "resize_box") {
    const box = snapshot.doc.boxes.find((b) => b.id === drag.boxId);
    if (box) {
      void transport
        .sync({
          action: "move_box",
          field: currentField,
          boxId: box.id,
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
        })
        .catch((e) => showToast(String(e)));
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
      const fromIsBox = snapshot.doc.boxes.some((b) => b.id === drag.fromId);
      void transport
        .sync({
          action: "put_wire",
          field: currentField,
          wire: {
            fromId: drag.fromId,
            toId,
            kind: fromIsBox ? "context" : "flow",
            label: "",
          },
        })
        .catch((e) => showToast(String(e)));
    }
    renderAll();
  }
});

// Double-click canvas -> new card; double-click card -> Studio (or Focus Mode for /sh!)
viewport.addEventListener("dblclick", (e) => {
  const target = e.target as HTMLElement;
  if (target.closest("button, input, textarea, select")) return;

  const cardEl = target.closest<HTMLElement>(".field-card");
  if (cardEl) {
    const cardId = cardEl.dataset.cardId!;
    const card = snapshot.doc.cards.find((c) => c.id === cardId);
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
  openStudioForNewCard(pt.x - DEFAULT_CARD_W / 2, pt.y - 40);
});

// Wheel pan & zoom
viewport.addEventListener(
  "wheel",
  (e) => {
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
      const crossedStillThreshold = (prevZoom < 0.55) !== (nextZoom < 0.55);
      applyCameraTransform();
      if (crossedStillThreshold) renderAll();
    } else {
      camera.x -= e.deltaX;
      camera.y -= e.deltaY;
      applyCameraTransform();
    }
  },
  { passive: false },
);

// ---- Studio Events ----
studioTextarea.addEventListener("input", () => {
  studioKindHint.textContent = detectQuickKindHint(studioTextarea.value);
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
    void transport
      .sync({ action: "delete_card", field: currentField, cardId: id })
      .then(() => showToast("Card deleted"))
      .catch((e) => showToast(String(e)));
  }
});

// ---- Wire Pill Events ----
wireSaveBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wire = snapshot.doc.wires.find((w) => w.id === selectedWireId);
  if (!wire) return;
  const id = wire.id;
  const fromId = wire.fromId;
  const toId = wire.toId;
  const kind = wirePillKind;
  const label = wireLabelInput.value.trim();
  closeWirePill();
  void transport
    .sync({
      action: "put_wire",
      field: currentField,
      wire: { id, fromId, toId, kind, label },
    })
    .catch((e) => showToast(String(e)));
});

wireArmBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wireId = selectedWireId;
  closeWirePill();
  void transport
    .adopt({ action: "arm_wire", field: currentField, wireId })
    .then(() => showToast("Wire armed"))
    .catch((e) => showToast(String(e)));
});

wireDeleteBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wireId = selectedWireId;
  closeWirePill();
  void transport
    .sync({ action: "delete_wire", field: currentField, wireId })
    .then(() => showToast("Wire deleted"))
    .catch((e) => showToast(String(e)));
});

// ---- HUD Button Events ----
fieldSelect.addEventListener("change", () => {
  currentField = fieldSelect.value;
  hasAppliedInitialFit = false;
  lastReport = null;
  void transport
    .sync({ action: "get", field: currentField })
    .catch((e) => showToast(String(e)));
});

btnAddCard.addEventListener("click", () => {
  const rect = viewport.getBoundingClientRect();
  const pt = screenToWorld(rect.width / 2, rect.height / 2);
  openStudioForNewCard(pt.x - DEFAULT_CARD_W / 2, pt.y - 50, "", false);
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

btnRun.addEventListener("click", () => {
  btnRun.disabled = true;
  btnRun.textContent = "Running…";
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
  const prompt = steps
    .map((s) => s.promptEnvelope)
    .join("\n\n---\n\n");
  void transport
    .sendMessage(prompt)
    .then(() => showToast(`Sent ${steps.length} step(s) to Agent`))
    .catch((e) => showToast(String(e)));
});

btnAttachCtx.addEventListener("click", () => {
  const lines: string[] = [`Fieldwork selection on field "${currentField}":`];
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
  applyCameraTransform();
  if ((prevZoom < 0.55) !== (nextZoom < 0.55)) renderAll();
}

btnZoomIn.addEventListener("click", () => zoomAroundCenter(1.2));
btnZoomOut.addEventListener("click", () => zoomAroundCenter(1 / 1.2));
btnFit.addEventListener("click", () => fitAll(true));
btnExitFocus.addEventListener("click", () => exitFocusMode());

btnTheme.addEventListener("click", () => {
  const root = document.documentElement;
  const current = root.getAttribute("data-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = current === "dark" || (!current && prefersDark);
  root.setAttribute("data-theme", isDark ? "light" : "dark");
});

// ---- Global Keyboard Shortcuts ----
window.addEventListener("keydown", (e) => {
  if (e.code === "Space" && !isTypingTarget(e.target)) {
    spacePressed = true;
    viewport.classList.add("panning");
  }

  // Cmd+. exits Focus Mode immediately
  if ((e.metaKey || e.ctrlKey) && e.key === ".") {
    if (focusedCardId) {
      e.preventDefault();
      exitFocusMode();
      return;
    }
  }

  // Esc handling
  if (e.key === "Escape") {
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

  // Enter on selected /sh card enters Focus Mode; on other card opens Studio
  if (e.key === "Enter" && selectedCardIds.size === 1) {
    const id = [...selectedCardIds][0];
    const card = snapshot.doc.cards.find((c) => c.id === id);
    if (card) {
      e.preventDefault();
      if (snapshot.parsed[card.id]?.kind === "shell") {
        enterFocusMode(card);
      } else {
        openStudioForExistingCard(card);
      }
    }
    return;
  }

  // Cmd+Z undo
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    void transport
      .sync({ action: "undo", field: currentField })
      .then(() => showToast("Undid last change"))
      .catch((err) => showToast(String(err)));
    return;
  }

  // Backspace / Delete removes selected card/box/wire
  if (e.key === "Backspace" || e.key === "Delete") {
    if (selectedWireId) {
      const id = selectedWireId;
      closeWirePill();
      void transport.sync({ action: "delete_wire", field: currentField, wireId: id });
      return;
    }
    if (selectedBoxId) {
      const id = selectedBoxId;
      selectedBoxId = null;
      void transport.sync({ action: "delete_box", field: currentField, boxId: id });
      return;
    }
    if (selectedCardIds.size > 0) {
      const ids = [...selectedCardIds];
      selectedCardIds.clear();
      for (const cardId of ids) {
        void transport.sync({ action: "delete_card", field: currentField, cardId });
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
  applyCameraTransform();
  await transport.init();
  // In HTTP mode, fetch initial field right away; in MCP mode, host delivers ontoolresult,
  // and if nothing arrived after a brief moment, fetch via app_sync.
  if (transport.mode === "http") {
    await transport.sync({ action: "get", field: currentField }).catch(() => {});
  } else {
    window.setTimeout(() => {
      if (snapshot.doc.cards.length === 0 && snapshot.doc.boxes.length === 0) {
        void transport.sync({ action: "get", field: currentField }).catch(() => {});
      }
    }, 350);
  }
}

void boot();
