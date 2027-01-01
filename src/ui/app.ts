import {
  CARD_COLORS,
  DEFAULT_AGENT_H,
  DEFAULT_AGENT_W,
  DEFAULT_BOX_H,
  DEFAULT_BOX_W,
  DEFAULT_CARD_H,
  DEFAULT_CARD_W,
  DEFAULT_CHAT_H,
  DEFAULT_CHAT_W,
  DEFAULT_TERM_H,
  DEFAULT_TERM_W,
  VERSION,
  WIRE_KINDS,
} from "../constants.js";
import { cleanProvenance, cleanTextStyle, isDarkBackdrop, nextBoxBorder, parseButton, parseFieldBackdrop } from "../types.js";
import { appendAgentFollowUp, collectWiredSubgraph, parseCard } from "../engine/parser.js";
import type { PdfPreviewClientData } from "./transport.js";
import type {
  AttachmentItem,
  Box,
  CameraState,
  Card,
  CardColor,
  EnrichedFieldSnapshot,
  FieldBackdrop,
  FieldStroke,
  PutCardInput,
  RunReport,
  TextStyle,
  TinkProvenance,
  Wire,
  WireKind,
  WireSide,
} from "../types.js";
import { plainLine } from "../engine/headline.js";
import { chosenName, faceLabel, faceOf, faceWords, type Face } from "../engine/face.js";
const FACE_KIND: Partial<Record<Face["kind"], string>> = { picture: "Picture", sound: "Sound", video: "Video", file: "File" };
import { faceEl } from "./faces.js";
import {
  WIRE_BADGE_MAP,
  anchorIdOf,
  clearRetainedDom,
  collaboratorOf,
  getMountedBoxEl,
  getMountedCardEl,
  getRectForNode,
  has3dModelMedia,
  hasVideoMedia,
  isFramelessImageTink,
  isImageTink,
  liveScope,
  pathMarks,
  pathOpen,
  peekFarLines,
  parseAgentHeaderLine,
  populateAgentSelects,
  formatHarnessName,
  copyTextToClipboard,
  renderBoxes,
  extractBrowserCardSpec,
  renderCards,
  renderDetachedCard,
  renderPresence,
  renderWires,
  rewriteAgentHeaderLine,
  tinkingAddress,
  type TinkFace,
  type TinkingAddress,
  runsOnComputer,
  updateIncidentWireDom,
  type RenderHandlers,
  SCROLL_XY,
  SCROLL_Y,
  SCROLLERS,
} from "./render.js";
import { MacroCanvasRenderer } from "./macro-canvas.js";
import { filterCommands, matchCommand, startOf, type CommandInfo } from "../engine/commands.js";
import { parseIcloudNoteUrl } from "../engine/apple-notes-format.js";
import {
  editorHint,
  lineOptions,
  type CardScope,
  type ScopeMode,
} from "./hints.js";
import { ask, clearable, closePopover, h, openPopover, ownWords, popoverAnchor } from "./kit.js";
import {
  COLLAPSED_BOX_H,
  COLLAPSED_BOX_W,
  ClientSpatialIndex,
  WIRE_SIDES,
  computeDraftWirePath,
  effectiveCardWidth,
  getPortAnchor,
  nearestPortSide,
  type FieldSyncDelta,
} from "./spatial-index.js";
import { FieldTransport, type SyncPayload } from "./transport.js";
import { openInstallDialog } from "./install.js";
import type { PublishApi } from "./publish.js";
import {
  convertSpreadsheetPasteToDataText,
  fitPicture,
  formatDurationClock,
  screenSrc,
  setPictureZoom,
  smallSrc,
} from "./rich-cards.js";
import { loadGlbViewer, setGlbSource } from "./glb-load.js";
import {
  FIELD_INK_COLORS,
  FIELD_INK_WIDTHS,
  getFieldStrokesBounds,
  renderFieldInkLayer,
  slugifyPortalTarget,
  strokeHitsPoint,
  type FieldPortalPreview,
} from "./wave2-cards.js";
import { IMPORT, OPEN, VIEW, VIEW_TOP, arrival, lockHandlers, markFrom, parentOrigin, runImport, runOpen, showViewMissing, startView, stopTween, tween, viewTheme } from "./view.js";
import { LIVE, deleteLive, isMember, liveInfo, loadChrome, personOf } from "./live.js";
import { cornerAt, drawInkSelection, growth, groupOf, inkBounds, moved as inkMoved, type Corner, type Rect as InkRect } from "./ink-select.js";
import { noteTrail, trailBack, trailGo, trailLabel } from "./trail.js";
import { eyesWatch, eyesPainted } from "./eyes.js";
import type { ChromeApi } from "./chrome.js";
import { phoneDock, type Dock } from "./phone-dock.js";
import * as rareMod from "./rare.js";
import { rareFrom } from "./part.js";
import { startHands } from "./hands.js";
import type { AppleApi } from "./rare.js";
import type { Here, ThoughtFace } from "./pickers.js";
import type { PopHere } from "./card-pops.js";
import type { StyleHere, StyleSrc } from "./style-sheet.js";

/** A shared Field, read only, inside the link page's frame (site build): nothing is saved anywhere. Story shows a chapter the same way. */
let viewing = __SITE__ ? Boolean(VIEW) : false;

const MIN_ZOOM = 0.012;
const MAX_ZOOM = 2.2;
const FOCUS_ANIM_MS = 240;

// ---- DOM References ----
const $id = (id: string) => document.getElementById(id);
const cssEsc = (s: string) => CSS.escape(s);
const toastErr = (e: unknown) => showToast(String(e));
const viewport = $id("canvas-viewport") as HTMLElement;
const macroCanvasEl = $id("macro-canvas") as HTMLCanvasElement | null;
const macroRenderer = macroCanvasEl ? new MacroCanvasRenderer(macroCanvasEl) : null;
const world = $id("world") as HTMLElement;
const boxLayer = $id("box-layer") as HTMLElement;
const boxDrawPreview = $id("box-draw-preview") as HTMLElement;
const wireLayer = $id("wire-layer") as unknown as SVGSVGElement;
const cardLayer = $id("card-layer") as HTMLElement;
const inkLayer = $id("ink-layer") as unknown as SVGSVGElement | null;
const sketchToolbar = $id("sketch-toolbar") as HTMLElement | null;
const bootLoader = $id("boot-loader") as HTMLElement | null;
const dropOverlay = $id("drop-overlay") as HTMLElement;

const btnField = $id("btn-field") as HTMLButtonElement;
const btnUp = $id("btn-up") as HTMLButtonElement;
/** The key named in titles and the shortcuts list: ⌘ on a Mac, Ctrl elsewhere. */
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const presenceChips = $id("presence-chips") as HTMLElement;
const btnZoomOut = $id("btn-zoom-out") as HTMLButtonElement;
const btnZoomIn = $id("btn-zoom-in") as HTMLButtonElement;
const btnFit = $id("btn-fit") as HTMLButtonElement;
const zoomReadout = $id("zoom-readout") as HTMLElement;

const focusBanner = $id("focus-banner") as HTMLElement;
const btnExitFocus = $id("btn-exit-focus") as HTMLButtonElement;

// Studio
const studioPopover = $id("studio-popover") as HTMLElement;
const studioHint = $id("studio-hint") as HTMLElement;
const studioAgentBar = $id("studio-agent-bar") as HTMLElement | null;
const studioScopeBar = $id("studio-scope-bar") as HTMLElement | null;
const studioHarnessSelect = $id("studio-harness-select") as HTMLSelectElement | null;
const studioModelSelect = $id("studio-model-select") as HTMLSelectElement | null;
const studioEffortSelect = $id("studio-effort-select") as HTMLSelectElement | null;
const studioModeSelect = $id("studio-mode-select") as HTMLSelectElement | null;
const studioCwdInput = $id("studio-cwd-input") as HTMLInputElement | null;
const studioTextarea = $id("studio-textarea") as HTMLTextAreaElement;
const studioDelete = $id("studio-delete") as HTMLButtonElement;
const studioCancel = $id("studio-cancel") as HTMLButtonElement;
const studioSave = $id("studio-save") as HTMLButtonElement;

// Wire Pill
const wirePill = $id("wire-pill") as HTMLElement;
const wireRouteLabel = $id("wire-route-label") as HTMLElement;
const wireMetaInfo = $id("wire-meta-info") as HTMLElement;
const wireLiveBtn = $id("wire-live-btn") as HTMLButtonElement;
const wireCloseBtn = $id("wire-close-btn") as HTMLButtonElement;
const wireKindRow = $id("wire-kind-row") as HTMLElement;
const wireKindDesc = $id("wire-kind-desc") as HTMLElement;
const wireLabelInput = $id("wire-label-input") as HTMLInputElement;
const wireAll = $id("wire-all") as HTMLInputElement;
/** Show all labels: this person's choice for this thought, in this browser (a view's reader keeps their own). */
const labelsKey = () => `tinking:labels:${currentField}`;
const wireDeleteBtn = $id("wire-delete-btn") as HTMLButtonElement;
const wireReverseBtn = $id("wire-reverse-btn") as HTMLButtonElement;
const wireArmBtn = $id("wire-arm-btn") as HTMLButtonElement;
const wireSaveBtn = $id("wire-save-btn") as HTMLButtonElement;

// Native <dialog> modals
const mediaDialog = $id("media-dialog") as HTMLDialogElement;
const mediaDialogTitle = $id("media-dialog-title") as HTMLElement;
const mediaDialogClose = $id("media-dialog-close") as HTMLButtonElement;
const mediaVoiceBtn = $id("media-voice-btn") as HTMLButtonElement | null;
const mediaVideoBtn = $id("media-video-btn") as HTMLButtonElement | null;
const mediaAppleNotesBtn = $id("media-apple-notes-btn") as HTMLButtonElement | null;
const mediaUrlInput = $id("media-url-input") as HTMLInputElement;
const mediaUrlSubmit = $id("media-url-submit") as HTMLButtonElement;

const lightboxDialog = $id("lightbox-dialog") as HTMLDialogElement;
const lightboxCaption = $id("lightbox-caption") as HTMLElement;
const lightboxImg = $id("lightbox-img") as HTMLImageElement;
const lightboxClose = $id("lightbox-close") as HTMLButtonElement;

const docDialog = $id("doc-dialog") as HTMLDialogElement;
const docDialogTitle = $id("doc-dialog-title") as HTMLElement;
const docDownloadLink = $id("doc-download-link") as HTMLAnchorElement;
const docDialogClose = $id("doc-dialog-close") as HTMLButtonElement;
const docPreviewPre = $id("doc-preview-pre") as HTMLPreElement;

const transportBadge = $id("transport-badge") as HTMLElement;
/** What the More menu's first line says: the Field's counts, its runs, its cost. */
let statsLine = "";
/** What the More menu offers besides its fixed rows (set from each snapshot). */
let proposalsWaiting = false;
let attachable = false;
let stepsWaiting = 0;
let runningAll = false;
/** Why Run (everything) is off: nothing on the Field can run. */
let runAllWhy = "";
const toastEl = $id("toast") as HTMLElement;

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
const playingVideoCardIds = new Set<string>();
const embedRestrictedVideoIds = new Set<string>();
const pdfQuoteOpenCardIds = new Set<string>();
const fieldPreviewCache = new Map<string, FieldPortalPreview>();
/** Tinking links' faces, by address (resolveTinkFace): null while asked or when it cannot be shown. */
const tinkFaces = new Map<string, TinkFace | null>();
type ClientPdfRenderFn = (url: string, maxPages?: number, startPage?: number) => Promise<PdfPreviewClientData | null>;
const clientPdfCache = new Map<string, PdfPreviewClientData | "unavailable" | null>();
const clientPdfUrls = new Map<string, string>();
const clientPdfCards = new Map<string, string>();
const clientPdfLoadingMore = new Set<string>();
const deferredMobilePdfs = new Map<string, { url: string; cardId: string }>();
const expandedMobilePdfLru: string[] = [];
const coverMobilePdfLru: string[] = [];
let pdfRedrawRaf = 0;
function revokePdfPages(pages: Array<{ url: string }>): void {
  for (const p of pages) {
    if (p.url.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(p.url);
      } catch {
        // ignore
      }
    }
  }
}
function schedulePdfRenderAll(): void {
  if (pdfRedrawRaf) return;
  pdfRedrawRaf = window.requestAnimationFrame(() => {
    pdfRedrawRaf = 0;
    renderAll();
  });
}
function touchLru(list: string[], key: string): void {
  const i = list.indexOf(key);
  if (i >= 0) list.splice(i, 1);
  list.push(key);
}
function cardWithinMargin(cardId: string, margin: number): boolean {
  const c = cardOf(cardId);
  if (!c) return true;
  const { x, y, zoom: z } = camera, w = viewportWidth || window.innerWidth || 393, h = viewportHeight || window.innerHeight || 852;
  const l = x + c.x * z, t = y + c.y * z, r = l + c.w * z, b = t + (measuredCardHeights.get(c.id) ?? c.h) * z;
  return l < w * (1 + margin) && r > -w * margin && t < h * (1 + margin) && b > -h * margin;
}
function startClientPdfCover(key: string, url: string): void {
  deferredMobilePdfs.delete(key);
  if (clientPdfCache.has(key)) return;
  clientPdfCache.set(key, null);
  const mobile = coarse();
  void loadClientPdfRenderer()
    .then((renderFn) => (renderFn ? renderFn(url, mobile ? 1 : 24, 1) : null))
    .then((res) => {
      if (res && res.pages.length > 0) {
        clientPdfCache.set(key, res);
        if (mobile) {
          touchLru(coverMobilePdfLru, key);
          while (coverMobilePdfLru.length > 8) {
            const vIdx = coverMobilePdfLru.findIndex((vk) => {
              if (vk === key) return false;
              const vcid = clientPdfCards.get(vk);
              return !vcid || !cardWithinMargin(vcid, 0.6);
            });
            if (vIdx < 0) break;
            const victimKey = coverMobilePdfLru.splice(vIdx, 1)[0]!;
            const v = clientPdfCache.get(victimKey);
            if (v && v !== "unavailable") revokePdfPages(v.pages);
            clientPdfCache.delete(victimKey);
            const ei = expandedMobilePdfLru.indexOf(victimKey);
            if (ei >= 0) expandedMobilePdfLru.splice(ei, 1);
            const vUrl = clientPdfUrls.get(victimKey);
            const vcid = clientPdfCards.get(victimKey);
            if (vUrl && vcid) deferredMobilePdfs.set(victimKey, { url: vUrl, cardId: vcid });
          }
        }
      } else {
        clientPdfCache.set(key, "unavailable");
      }
      schedulePdfRenderAll();
    })
    .catch(() => {
      clientPdfCache.set(key, "unavailable");
      schedulePdfRenderAll();
    });
}
function trimExpandedPdfToCover(key: string): void {
  const cur = clientPdfCache.get(key);
  if (cur && cur !== "unavailable" && cur.pages.length > 1) {
    revokePdfPages(cur.pages.slice(1));
    clientPdfCache.set(key, { pageCount: cur.pageCount, pages: cur.pages.slice(0, 1) });
  }
  const idx = expandedMobilePdfLru.indexOf(key);
  if (idx >= 0) expandedMobilePdfLru.splice(idx, 1);
}
function loadMoreClientPdfPages(key: string, url: string): void {
  if (!__SITE__) return;
  if (deferredMobilePdfs.has(key)) {
    startClientPdfCover(key, url);
    return;
  }
  const existing = clientPdfCache.get(key);
  if (!existing || existing === "unavailable" || existing.pages.length >= existing.pageCount || clientPdfLoadingMore.has(key)) {
    return;
  }
  clientPdfLoadingMore.add(key);
  const mobile = coarse();
  const nextStart = existing.pages.length + 1;
  void loadClientPdfRenderer()
    .then((fn) => (fn ? fn(url, mobile ? 5 : 16, nextStart) : null))
    .then((res) => {
      clientPdfLoadingMore.delete(key);
      if (!res || res.pages.length === 0) return;
      const latest = clientPdfCache.get(key);
      if (!latest || latest === "unavailable") {
        revokePdfPages(res.pages);
        return;
      }
      const seen = new Set(latest.pages.map((p) => p.page));
      const added = res.pages.filter((p) => !seen.has(p.page));
      const dupes = res.pages.filter((p) => seen.has(p.page));
      if (dupes.length) revokePdfPages(dupes);
      if (added.length === 0) return;
      clientPdfCache.set(key, { pageCount: res.pageCount, pages: [...latest.pages, ...added] });
      if (mobile) {
        touchLru(expandedMobilePdfLru, key);
        while (expandedMobilePdfLru.length > 2) {
          const victimKey = expandedMobilePdfLru[0];
          if (!victimKey || victimKey === key) break;
          trimExpandedPdfToCover(victimKey);
        }
      }
      schedulePdfRenderAll();
    })
    .catch(() => {
      clientPdfLoadingMore.delete(key);
    });
}
function syncMobilePdfViewport(): void {
  if (!__SITE__ || !coarse()) return;
  let trimmed = false;
  if (hasAppliedInitialFit && camera.zoom >= 0.28) {
    for (const [key, info] of Array.from(deferredMobilePdfs.entries())) {
      if (cardWithinMargin(info.cardId, 0.35)) {
        startClientPdfCover(key, info.url);
      }
    }
  }
  if (camera.zoom >= 0.28 && expandedMobilePdfLru.length > 0) {
    for (const key of [...expandedMobilePdfLru]) {
      const cid = clientPdfCards.get(key) || snapshot.doc.cards.find((c) => c.meta?.attachments?.some((a) => a.assetId === key))?.id;
      if (cid && !cardWithinMargin(cid, 0.9)) {
        trimExpandedPdfToCover(key);
        trimmed = true;
      }
    }
  }
  if (trimmed) schedulePdfRenderAll();
}
let clientPdfLoader: Promise<ClientPdfRenderFn | null> | null = null;
function loadClientPdfRenderer(): Promise<ClientPdfRenderFn | null> {
  const existing = (window as unknown as { __TINKING_PDF_RENDER__?: ClientPdfRenderFn }).__TINKING_PDF_RENDER__;
  if (existing) return Promise.resolve(existing);
  if (clientPdfLoader) return clientPdfLoader;
  clientPdfLoader = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "/app/pdf.js";
    s.async = true;
    s.onload = () => {
      resolve((window as unknown as { __TINKING_PDF_RENDER__?: ClientPdfRenderFn }).__TINKING_PDF_RENDER__ ?? null);
    };
    s.onerror = () => {
      clientPdfLoader = null;
      resolve(null);
    };
    document.head.appendChild(s);
  });
  return clientPdfLoader;
}
const fieldPreviewPending = new Set<string>();
/** Made the first time a voice note is recorded (rare.ts). */
let voiceRecorder: InstanceType<typeof rareMod.VoiceNoteRecorder> | null = null;
let voiceTargetCardId: string | null = null;
let voiceDraftPos: { x: number; y: number } | null = null;
const measuredCardHeights = new Map<string, number>();
const chatDrafts = new Map<string, string>();
const chatScrollTops = new Map<string, number>();
const chatPinnedBottom = new Map<string, boolean>();
cardLayer.addEventListener(
  "scroll",
  (e) => {
    const el = e.target as HTMLElement | null;
    const cid = el?.dataset?.chatTranscript;
    if (!cid || !el) return;
    chatScrollTops.set(cid, el.scrollTop);
    if (el.scrollHeight > el.clientHeight + 2) {
      chatPinnedBottom.set(cid, el.scrollHeight - el.clientHeight - el.scrollTop <= 28);
    }
  },
  { capture: true, passive: true },
);

// Studio state (strictly decoupled from selection so redraws never reopen it!)
let studioOpen = false;
let studioCardId: string | null = null;
let studioIsNewDraft = false;
let studioPresetText = "";
let studioOrigText = "";
let studioOrigColor: CardColor = "paper";
let studioOrigTextStyle: TextStyle | undefined = undefined;
let studioDraftPos = { x: 0, y: 0, w: DEFAULT_CARD_W, h: DEFAULT_CARD_H };
let studioColor: CardColor = "paper";
let studioTextStyle: TextStyle | undefined = undefined;

// Wire pill & tap-to-wire state
let wirePillKind: WireKind = "flow";
let tapWireFromId: string | null = null;
let tapWireFromSide: WireSide | undefined = undefined;
let wireConnectMode = false;

// Media dialog target
let mediaTargetCardId: string | null = null;

// Box draw mode
let boxDrawMode = false;
let sketchDrawMode = false;
let sketchInkColor: string = FIELD_INK_COLORS[0];
let sketchInkWidth: number = FIELD_INK_WIDTHS[1]!.w;
let sketchEraser = false;

// Focus mode state
let focusedCardId: string | null = null;
let preFocusCamera: CameraState | null = null;
let lastEscTimestamp = 0;

// Pending coalesced syncs (for visibilitychange/pagehide flush)
const pendingMoveTimers = new Map<string, { timer: number; payload: SyncPayload }>();
let heightReportTimer: number | null = null;
let lastReportedHeightSig = "";

/** How long a finger holds a Tink still before it lifts to move; a quicker swipe pans the Field. */
const LIFT_MS = 380;
// Drag / Interaction state
type DragState =
  | { kind: "pan"; startX: number; startY: number; camX: number; camY: number; moved?: boolean }
  | {
      kind: "card";
      cardId: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      others?: Array<{ id: string; x: number; y: number }>;
      otherBoxes?: Array<{ id: string; x: number; y: number }>;
      deselectOthersOnClick?: boolean;
      toggleOffOnClick?: boolean;
      moved: boolean;
      clickedVideoEl?: HTMLVideoElement | null;
      /** An audio Tink's waveform it went down on: a still press seeks there. */
      waveEl?: HTMLElement | null;
      /** A finger's: the long press it waits for before the Tink lifts (0 once lifted). */
      wait?: number;
      lifted?: boolean;
    }
  | {
      kind: "box";
      boxId: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      memberOrigs: Array<{ id: string; x: number; y: number }>;
      otherBoxes?: Array<{ id: string; x: number; y: number; memberOrigs: Array<{ id: string; x: number; y: number }> }>;
      extraCards?: Array<{ id: string; x: number; y: number }>;
      moved: boolean;
    }
  | {
      kind: "resize_card";
      cardId: string;
      dir: "e" | "s" | "se";
      isFramelessImg: boolean;
      startClientX: number;
      startClientY: number;
      origW: number;
      origH: number;
      origSize: number;
      /** The card as it was, to put back when the browser takes the touch. */
      was: { w: number; h: number; meta: Card["meta"] };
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
      fromSide: WireSide;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      /** From the phone's wire handle: let go on nothing, nothing is made. */
      handle?: boolean;
    }
  | {
      kind: "draw_ink";
      stroke: FieldStroke;
    }
  | {
      kind: "erase_ink";
      erasedIds: Set<string>;
    }
  | {
      /** Selected drawings (and Tinks with them): moved, grown from a corner, or a box drawn round them. */
      kind: "ink";
      mode: "tap" | "move" | "box" | Corner;
      sx: number; sy: number; cx: number; cy: number;
      orig: FieldStroke[]; cards: Array<{ id: string; x: number; y: number }>;
      b: InkRect | null; tap?: string; shift: boolean; finger: boolean; moved: boolean; now?: InkRect;
    };

interface PendingStudioWire {
  fromId: string;
  fromSide: WireSide;
  toSide: WireSide;
  anchorX: number;
  anchorY: number;
  dropX: number;
  dropY: number;
}

let activeDrag: DragState | null = null;
let pendingStudioWire: PendingStudioWire | null = null;
let awaitingAutoWire: { beforeIds: Set<string>; wire: PendingStudioWire; expiresAt: number } | null = null;
let dropTargetBoxId: string | null = null;
let dropTargetWireId: string | null = null;
function setDropTargetWire(id: string | null): void {
  if (dropTargetWireId === id) {
    if (id) {
      const g = wireLayer.querySelector<SVGGElement>(`.wire-group[data-wire-id="${cssEsc(id)}"]`);
      if (g && !g.classList.contains("is-splice-target")) g.classList.add("is-splice-target");
    }
    return;
  }
  if (dropTargetWireId) {
    wireLayer
      .querySelector<SVGGElement>(`.wire-group[data-wire-id="${cssEsc(dropTargetWireId)}"]`)
      ?.classList.remove("is-splice-target");
  }
  dropTargetWireId = id;
  if (id) {
    wireLayer
      .querySelector<SVGGElement>(`.wire-group[data-wire-id="${cssEsc(id)}"]`)
      ?.classList.add("is-splice-target");
  }
}
let snapWireTarget: { otherId: string; side: WireSide } | null = null;
let snapWirePortEl: HTMLElement | null = null;
let snapWirePreviewEl: SVGPathElement | null = null;
const oppositeWireSide = (s: WireSide): WireSide =>
  s === "right" ? "left" : s === "left" ? "right" : s === "bottom" ? "top" : "bottom";
function getVisualCardRect(card: Card, fallbackH?: number): { x: number; y: number; w: number; h: number } {
  const ch = fallbackH || measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H;
  const outer = { x: card.x, y: card.y, w: card.w, h: ch };
  const el = getMountedCardEl(card.id);
  if (!el || !(card.meta?.textStyle?.bg || el.querySelector(".tk-btn"))) return outer;
  const items = el.querySelectorAll<HTMLElement>(".card-line > .hl, .tk-btn");
  if (!items.length) return outer;
  const er = el.getBoundingClientRect();
  if (er.width <= 0 || er.height <= 0) return outer;
  const sx = outer.w / er.width;
  const sy = outer.h / er.height;
  let minL = Infinity;
  let minT = Infinity;
  let maxR = -Infinity;
  let maxB = -Infinity;
  for (const it of items) {
    const r = it.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.left < minL) minL = r.left;
    if (r.top < minT) minT = r.top;
    if (r.right > maxR) maxR = r.right;
    if (r.bottom > maxB) maxB = r.bottom;
  }
  if (!Number.isFinite(minL) || maxR <= minL || maxB <= minT) return outer;
  const pad = 4;
  const vx = Math.max(outer.x, outer.x + (minL - er.left) * sx - pad);
  const vy = Math.max(outer.y, outer.y + (minT - er.top) * sy - pad);
  const vr = Math.min(outer.x + outer.w, outer.x + (maxR - er.left) * sx + pad);
  const vb = Math.min(outer.y + outer.h, outer.y + (maxB - er.top) * sy + pad);
  return { x: vx, y: vy, w: Math.max(24, vr - vx), h: Math.max(20, vb - vy) };
}
function setSnapWireTarget(
  next: { otherId: string; side: WireSide } | null,
  card?: Card,
  cardH?: number,
): void {
  const changed =
    snapWireTarget?.otherId !== next?.otherId || snapWireTarget?.side !== next?.side;
  if (changed) {
    if (snapWirePortEl) {
      snapWirePortEl.classList.remove("is-snap-target");
      snapWirePortEl = null;
    }
    snapWireTarget = next;
    if (next) {
      const pel = findMountedPortEl(next.otherId, next.side);
      if (pel) {
        pel.classList.add("is-snap-target");
        snapWirePortEl = pel;
      }
    }
  }
  if (next && card) {
    const other = cardOf(next.otherId);
    if (other) {
      const oh = measuredCardHeights.get(other.id) || other.h || DEFAULT_CARD_H;
      const ch = cardH || measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H;
      const oRect = getVisualCardRect(other, oh);
      const cRect = getVisualCardRect(card, ch);
      const opp = oppositeWireSide(next.side);
      const fromOther = next.side === "right" || next.side === "bottom";
      const p1 = fromOther ? getPortAnchor(oRect, next.side) : getPortAnchor(cRect, opp);
      const p2 = fromOther ? getPortAnchor(cRect, opp) : getPortAnchor(oRect, next.side);
      const fSide = fromOther ? next.side : opp;
      const tSide = fromOther ? opp : next.side;
      const d = computeDraftWirePath(p1, p2, fSide, tSide);
      if (!snapWirePreviewEl) {
        snapWirePreviewEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
        snapWirePreviewEl.setAttribute("fill", "none");
        snapWirePreviewEl.setAttribute("stroke", "var(--accent)");
        snapWirePreviewEl.setAttribute("stroke-width", "3.2");
        snapWirePreviewEl.setAttribute("stroke-dasharray", "7 5");
        snapWirePreviewEl.setAttribute("stroke-linecap", "round");
        snapWirePreviewEl.setAttribute("opacity", "0.85");
        snapWirePreviewEl.style.pointerEvents = "none";
        wireLayer.appendChild(snapWirePreviewEl);
      } else if (!snapWirePreviewEl.isConnected) {
        wireLayer.appendChild(snapWirePreviewEl);
      }
      snapWirePreviewEl.setAttribute("d", d);
      return;
    }
  }
  if (snapWirePreviewEl) {
    snapWirePreviewEl.remove();
    snapWirePreviewEl = null;
  }
}

let sketchBoxPillEl: HTMLElement | null = null;
let sketchBoxPillTimer: number | null = null;
function dismissSketchBoxPill(): void {
  if (sketchBoxPillTimer !== null) {
    window.clearTimeout(sketchBoxPillTimer);
    sketchBoxPillTimer = null;
  }
  if (sketchBoxPillEl) {
    sketchBoxPillEl.remove();
    sketchBoxPillEl = null;
  }
}
function inkHexToCardColor(hex: string): CardColor {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return "paper";
  const raw = m[1]!;
  const r = parseInt(raw.length === 3 ? raw[0]! + raw[0]! : raw.slice(0, 2), 16);
  const g = parseInt(raw.length === 3 ? raw[1]! + raw[1]! : raw.slice(2, 4), 16);
  const b = parseInt(raw.length === 3 ? raw[2]! + raw[2]! : raw.slice(4, 6), 16);
  if (Math.max(r, g, b) - Math.min(r, g, b) < 28) return "paper";
  const palette: ReadonlyArray<[CardColor, number, number, number]> = [
    ["sky", 37, 99, 235],
    ["butter", 217, 119, 6],
    ["sage", 22, 163, 74],
    ["peach", 220, 38, 38],
    ["lavender", 124, 58, 237],
  ];
  let best: CardColor = "paper";
  let bestDist = Infinity;
  for (const [col, pr, pg, pb] of palette) {
    const dist = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = col;
    }
  }
  return best;
}
function maybeOfferSketchBoxPill(stroke: FieldStroke): void {
  if (__SITE__ && viewing) return;
  const pts = stroke.pts;
  if (pts.length < 20) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let pathLen = 0;
  let area2 = 0;
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const x = pts[i]!, y = pts[i + 1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (i >= 2) {
      const px = pts[i - 2]!, py = pts[i - 1]!;
      pathLen += Math.hypot(x - px, y - py);
      area2 += px * y - x * py;
    }
  }
  area2 += pts[pts.length - 2]! * pts[1]! - pts[0]! * pts[pts.length - 1]!;
  const spanW = maxX - minX;
  const spanH = maxY - minY;
  if (spanW < 160 || spanH < 110) return;
  const closeDist = Math.hypot(pts[pts.length - 2]! - pts[0]!, pts[pts.length - 1]! - pts[1]!);
  if (closeDist > Math.max(95, pathLen * 0.22)) return;
  if (Math.abs(area2) * 0.5 < spanW * spanH * 0.16) return;

  const capturedIds: string[] = [];
  for (const c of snapshot.doc.cards) {
    if (c.boxId) continue;
    const ch = measuredCardHeights.get(c.id) || c.h || DEFAULT_CARD_H;
    const cx = c.x + c.w / 2;
    const cy = c.y + ch / 2;
    if (cx >= minX - 16 && cx <= maxX + 16 && cy >= minY - 16 && cy <= maxY + 16) {
      capturedIds.push(c.id);
    }
  }
  const n = capturedIds.length;
  dismissSketchBoxPill();

  const pill = h("div", { id: "sketch-box-pill", role: "region", "aria-label": "Sketch action" });
  const convertBtn = h("button", {
    type: "button",
    class: "btn",
    text: `⬚ Turn into Box${n > 0 ? ` (${n} Tink${n === 1 ? "" : "s"})` : ""}`,
  });
  const closeBtn = h("button", {
    type: "button",
    class: "btn sketch-box-x",
    text: "×",
    "aria-label": "Dismiss",
    title: "Dismiss",
  });
  pill.addEventListener("pointerdown", (ev) => ev.stopPropagation());
  closeBtn.addEventListener("click", () => dismissSketchBoxPill());
  convertBtn.addEventListener("click", () => {
    dismissSketchBoxPill();
    const boxId = `box_${Math.random().toString(36).slice(2, 10)}`;
    const bx = Math.round(minX - 16);
    const by = Math.round(minY - 28);
    const bw = Math.round(spanW + 32);
    const bh = Math.round(spanH + 44);
    const color = inkHexToCardColor(stroke.c);
    snapshot.doc.strokes = (snapshot.doc.strokes ?? []).filter((s) => s.id !== stroke.id);
    const newBox: Box = {
      id: boxId,
      title: "Box",
      x: bx,
      y: by,
      w: bw,
      h: bh,
      color,
      locked: false,
      author: "user",
    };
    const updatedCards: Card[] = [];
    for (const cid of capturedIds) {
      const c = cardOf(cid);
      if (c && !c.boxId) {
        c.boxId = boxId;
        updatedCards.push(c);
      }
    }
    const rev = snapshot.doc.revision ?? 0;
    spatialIndex.applyDelta(
      snapshot,
      {
        delta: true,
        field: currentField,
        baseRevision: rev,
        revision: rev,
        updatedBoxes: [newBox],
        ...(updatedCards.length ? { updatedCards } : {}),
      },
      measuredCardHeights,
    );
    saveLocalCache(snapshot);
    renderFieldInkNow();
    renderAll();
    showToast("Created Box from sketch");
    void (async () => {
      try {
        await syncRev({ action: "delete_strokes", strokeIds: [stroke.id] });
        await transport.sync(
          withClientRev({
            action: "put_box",
            field: currentField,
            box: { id: boxId, title: "Box", x: bx, y: by, w: bw, h: bh, color },
          }),
        );
        for (const c of updatedCards) {
          const cur = cardOf(c.id);
          if (cur && cur.boxId !== boxId) {
            await transport.sync(
              withClientRev({
                action: "put_card",
                field: currentField,
                card: { id: cur.id, text: cur.text, boxId, x: cur.x, y: cur.y, w: cur.w, h: cur.h, color: cur.color },
                holdRun: true,
              }),
            );
          }
        }
      } catch (err) {
        showToast(String(err));
      }
    })();
  });
  pill.append(convertBtn, closeBtn);
  document.body.appendChild(pill);
  sketchBoxPillEl = pill;
  const anchor = worldToScreen(maxX, minY);
  const pw = pill.offsetWidth || 200;
  const ph = pill.offsetHeight || 36;
  const left = Math.max(8, Math.min(window.innerWidth - pw - 8, Math.round(anchor.x - pw * 0.5)));
  const top = Math.max(60, Math.min(window.innerHeight - ph - 76, Math.round(anchor.y - ph - 10)));
  pill.style.left = `${left}px`;
  pill.style.top = `${top}px`;
  sketchBoxPillTimer = window.setTimeout(() => dismissSketchBoxPill(), 6500);
}
let wireTargetCardId: string | null = null;
let wireTargetSide: WireSide | null = null;
let focusedPortNodeId: string | null = null;
let focusedPortSide: WireSide | null = null;
let focusedPortEl: HTMLElement | null = null;
let pendingPortNodeId: string | null = null;
let pendingPortSide: WireSide | null = null;
let pendingPortTimer: number | null = null;
const PORT_FOCUS_DWELL_MS = 85;
let fileDropCardId: string | null = null;
let fileDragDepth = 0;
let spacePressed = false;
let toastTimer: number | null = null;

const spatialIndex = new ClientSpatialIndex();
const cardOf = (id: string) => spatialIndex.cardById.get(id);
const boxOf = (id: string) => spatialIndex.boxById.get(id);
const wireOf = (id: string) => spatialIndex.wireById.get(id);
let isMacroMode = false;
let lastVisibleCardCount = 0;
let viewportRaf: number | null = null;
let lastRenderedCanvasSig = "";

// ---- Helpers ----
/** A phone or a finger: where an on-screen keyboard can open. */
const touchish = window.matchMedia("(pointer: coarse), (max-width: 720px)");
const coarse = () => window.matchMedia("(pointer: coarse)").matches;
/** What an on-screen keyboard hides at the bottom (--kb) and what is still seen (--vvh), in px. */
let kbPx = 0;
/** The layout viewport's height (the Field is fixed to it), the tallest it was at this width, and whether a keyboard is up. */
let layH = window.innerHeight;
let tallest = [0, 0];
let keysUp = false;
function syncVisualViewport(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  // A zoomed page (an old browser, a setting) shrinks the visual viewport too: that is no keyboard.
  if (Math.abs(vv.scale - 1) > 0.01) return;
  // Measured, never innerHeight: a browser may make that the seen height, and then a keyboard looked like none.
  layH = viewport.clientHeight || window.innerHeight;
  if (tallest[0] !== vv.width) tallest = [vv.width, 0];
  tallest[1] = Math.max(tallest[1]!, layH);
  kbPx = Math.max(0, Math.round(layH - vv.height - vv.offsetTop));
  // A keyboard over the page (iOS, Chrome's default) or one that made the page shorter (Android's resizes-content).
  keysUp = kbPx > 40 || layH < tallest[1]! - 120;
  // The keyboard closed: a window the browser scrolled to show the caret goes back to the top.
  if (kbPx === 0 && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
  const st = document.documentElement.style;
  st.setProperty("--kb", `${kbPx}px`);
  st.setProperty("--vvt", `${Math.round(vv.offsetTop)}px`);
  st.setProperty("--vvh", `${Math.round(vv.height)}px`);
  // The keyboard rose under a wire's words: Wire settings stand on it (template.html), the box in sight.
  if (document.activeElement === wireLabelInput) wireLabelInput.scrollIntoView({ block: "nearest" });
  clampStudio();
  positionCardActionBar();
}
const kbHidden = () => (touchish.matches ? kbPx : 0);

function notifyTinkMentions(cardId: string, nextText: string, prevText = ""): void {
  if (__SITE__ && LIVE) (window.__tinkingChrome as { notifyMentions?(id: string, next: string, prev?: string): void } | undefined)?.notifyMentions?.(cardId, nextText, prevText);
}

function showToast(said: string): void {
  // An error's own sentence, as String(e) gives it, is said in the app's words (ownWords), or not at all.
  const msg = ownWords(said);
  if (!msg) return;
  toastEl.textContent = msg;
  placeToast();
  toastEl.classList.add("show");
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove("show");
  }, 2400);
}

/** The toast never sits on the open card editor (and the slash menu inside it) or Wire settings. */
function placeToast(): void {
  toastEl.style.top = "";
  toastEl.style.bottom = "";
  // The open editor or Wire settings: the toast stands above it (or under it), never on its buttons.
  const ed = [studioPopover, wirePill].find((e) => e.classList.contains("open"))?.getBoundingClientRect();
  if (!ed || ed.width === 0) return;
  const t = toastEl.getBoundingClientRect();
  if (t.left > ed.right + 8 || t.right < ed.left - 8) return;
  const hits = (top: number) => top < ed.bottom + 8 && top + t.height > ed.top - 8;
  const vb = window.innerHeight - kbHidden();
  const below = vb - (Number.parseFloat(getComputedStyle(toastEl).bottom) || 58) - t.height;
  if (!hits(below)) return;
  // Above the editor if there is room, else under it.
  const above = ed.top - t.height - 12;
  toastEl.style.bottom = "auto";
  toastEl.style.top = `${above >= 56 ? above : Math.min(vb - t.height - 8, ed.bottom + 12)}px`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function effectiveMinZoom(): number {
  const bounds = spatialIndex.getBounds();
  const rect = viewport.getBoundingClientRect();
  if (!bounds || rect.width <= 0 || rect.height <= 0) return 0.1;
  const contentW = Math.max(100, bounds.maxX - bounds.minX);
  const contentH = Math.max(100, bounds.maxY - bounds.minY);
  const fitScale = Math.min(1, (rect.width - 120) / contentW, (rect.height - 140) / contentH);
  return clamp(Math.min(0.1, fitScale * 0.55), MIN_ZOOM, 0.1);
}

function clampZoom(z: number): number {
  return clamp(z, effectiveMinZoom(), MAX_ZOOM);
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
  if ((__SITE__ && viewing)) return;
  // The site build keeps its Fields in this browser already: no second copy.
  if (__SITE__ || snap.doc.cards.length > 1200) return;
  try {
    localStorage.setItem(`tinking:field:${snap.doc.name}`, JSON.stringify(snap));
  } catch {
    // Opaque iframe origin or storage quota — safe to ignore
  }
}

function loadLocalCache(field: string): EnrichedFieldSnapshot | null {
  if (__SITE__) return null;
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
  if (__SITE__ && !loading) eyesPainted();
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
    void transport.sync(withRev).catch(toastErr);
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

let lastReadoutPct = -1;
let viewportWidth = window.innerWidth || 1280;
let viewportHeight = window.innerHeight || 800;
window.addEventListener(
  "resize",
  () => {
    const r = viewport.getBoundingClientRect();
    viewportWidth = r.width || window.innerWidth || 1280;
    viewportHeight = r.height || window.innerHeight || 800;
  },
  { passive: true },
);

function zoomLodFor(z: number): number {
  return z < 0.48 ? 0 : z < 0.55 ? 1 : 2;
}

/**
 * The lines and the ink are drawn at the size of the screen, never the size of the Field. Each layer
 * sits in the board (so Tinks still cover lines) but undoes the board's zoom and reads the Field
 * through a viewBox instead. The picture the browser keeps of them is one screen, at one scale, for
 * good: a zoom redraws a few curves, where it used to redraw the whole Field under them.
 */
function frameVectorLayers(): void {
  // the remembered size: asking the page here would make it lay itself out in the middle of every frame
  const w = viewportWidth || viewport.clientWidth || window.innerWidth || 1280;
  const h = viewportHeight || viewport.clientHeight || window.innerHeight || 800;
  const z = camera.zoom, x = -camera.x / z, y = -camera.y / z;
  const box = `${x} ${y} ${w / z} ${h / z}`;
  const css = `translate(${x}px, ${y}px) scale(${1 / z})`;
  for (const svg of [wireLayer, inkLayer]) {
    if (!svg) continue;
    svg.setAttribute("viewBox", box);
    svg.style.transform = css;
    svg.style.width = `${w}px`;
    svg.style.height = `${h}px`;
  }
  // Labels keep a readable size zoomed out (to 2.5 times the Field's), in steps, so they are placed again only now and then.
  const bz = String(Math.min(2.5, Math.max(1, Math.round(4 / z) / 4)));
  if (wireLayer.style.getPropertyValue("--bz") !== bz) wireLayer.style.setProperty("--bz", bz);
}

// While the zoom is changing, each Tink is a finished picture that is only resized; when it stops,
// they are drawn sharp again. Otherwise every Tink in view is drawn again at every step. Only while the
// Tinks on the board are few and small: each is a sheet of its own in the device's memory, and two hundred
// big ones (a wall of pictures seen whole) are more than an iPhone has. Then the board is the one sheet.
let zoomingTimer: number | null = null;
let lastLayeredZoom = NaN;
function fewToLift(): boolean {
  if (flat) return false;
  const k = Math.max(1, camera.zoom) * (window.devicePixelRatio || 1);
  let bytes = 0, n = 0;
  for (const el of cardLayer.children) {
    const c = cardOf((el as HTMLElement).dataset.cardId || "");
    if (c) bytes += c.w * (measuredCardHeights.get(c.id) ?? c.h) * k * k * 4;
    if (++n > 60 || bytes > 48 << 20) return false;
  }
  return true;
}
function noteZoomChanging(): void {
  if (camera.zoom === lastLayeredZoom) return;
  const first = Number.isNaN(lastLayeredZoom);
  lastLayeredZoom = camera.zoom;
  setPictureZoom(camera.zoom);
  if (first || (!cardLayer.classList.contains("zooming") && !fewToLift())) return;
  cardLayer.classList.add("zooming");
  if (zoomingTimer !== null) window.clearTimeout(zoomingTimer);
  zoomingTimer = window.setTimeout(() => {
    zoomingTimer = null;
    cardLayer.classList.remove("zooming");
  }, 180);
}

// Pictures follow the size they show at, once the camera has rested (never while a finger moves it): those
// on the screen at the width they show, those near it no bigger, those far off it at the smallest (fitPicture).
let picTimer = 0;
function fitPicturesSoon(): void {
  window.clearTimeout(picTimer);
  picTimer = window.setTimeout(fitPictures, 300);
}
function fitPictures(): void {
  if (pinch || touchPts.size || activeDrag) return fitPicturesSoon();
  const { x, y, zoom: z } = camera, w = viewportWidth, h = viewportHeight;
  for (const img of cardLayer.querySelectorAll<HTMLImageElement>("img[data-ps]")) {
    const c = cardOf(img.closest<HTMLElement>(".field-card")?.dataset.cardId || "");
    if (!c) continue;
    const l = x + c.x * z, t = y + c.y * z, r = l + c.w * z, b = t + (measuredCardHeights.get(c.id) ?? c.h) * z;
    const within = (m: number) => l < w * (1 + m) && r > -w * m && t < h * (1 + m) && b > -h * m;
    fitPicture(img, within(1) ? z : 0, within(0.25));
  }
  if (coarse()) {
    for (const img of cardLayer.querySelectorAll<HTMLImageElement>("img.fw-browser-shot[data-shot-src]")) {
      const cid = img.closest<HTMLElement>(".field-card")?.dataset.cardId || "";
      if (!cid) continue;
      if (z < 0.26 || cardWithinMargin(cid, 1.35)) {
        if (!img.getAttribute("src") && img.dataset.shotSrc) img.src = img.dataset.shotSrc;
      } else if (img.getAttribute("src")) {
        img.removeAttribute("src");
        img.closest(".fw-browser-facade")?.classList.remove("has-shot");
      }
    }
  }
  syncMobilePdfViewport();
}

// Safari (and so every browser on an iPhone or iPad) keeps a layer at its own size times the screen's density, not at
// the size the zoom shows it: the board seen whole is then a sheet the size of the Field, gigabytes. Keeping .flat on
// for SHEETLESS at every zoom prevents WebKit from promoting the full-Field #world/#card-layer into giant Metal tiles.
const SHEETLESS = matchMedia("(pointer: coarse)").matches || (/AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent));
let flat = false;
function applyCameraTransform(): void {
  const z = camera.zoom;
  const f = SHEETLESS;
  if (f !== flat) viewport.classList.toggle("flat", (flat = f)), f && cardLayer.classList.remove("zooming");
  cardLayer.classList.toggle("far", coarse() && z < 0.48);
  world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${z})`;
  frameVectorLayers();
  noteZoomChanging();
  fitPicturesSoon();
  // The backdrop is fixed to the screen: the camera never moves or scales it.
  const pct = Math.round(camera.zoom * 100);
  if (pct !== lastReadoutPct) {
    lastReadoutPct = pct;
    zoomReadout.textContent = `${pct}%`;
  }
  if (dock?.on()) dock.place();
  else if (selectedCardIds.size === 1) positionCardActionBar();
  noteCameraMoved();
  if (__SITE__) handsMoved?.();
}

// A page that hosts the board (a tour, a walkthrough) puts the camera exactly where it wants it:
//   window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x, y, zoom } }))
// x and y are where the Field's origin sits on the screen, in pixels. It is applied at once, whole,
// so zoom and position never disagree for a frame.
window.addEventListener("tinking:camera", (e) => {
  const d = (e as CustomEvent<Partial<CameraState>>).detail;
  if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y) || !Number.isFinite(d.zoom)) return;
  if (cameraAnimRaf !== null) {
    cancelAnimationFrame(cameraAnimRaf);
    cameraAnimRaf = null;
  }
  camera = { x: d.x as number, y: d.y as number, zoom: clampZoom(d.zoom as number) };
  applyCameraTransform();
  scheduleViewportFrame();
});

function animateCameraTo(target: CameraState, durationMs = FOCUS_ANIM_MS, onDone?: () => void): void {
  if (cameraAnimRaf !== null) {
    cancelAnimationFrame(cameraAnimRaf);
    cameraAnimRaf = null;
  }
  if (stillQuery.matches || durationMs <= 0) {
    camera = { ...target };
    applyCameraTransform();
    renderAll();
    onDone?.();
    return;
  }
  const start = { ...camera };
  const zoomRatio = target.zoom / (start.zoom || 1);
  const dz = target.zoom - start.zoom;
  const t0 = performance.now();

  const tick = (now: number) => {
    const rawT = Math.min(1, (now - t0) / durationMs);
    const t = 1 - Math.pow(1 - rawT, 3);
    const zoom = Math.abs(dz) > 1e-4 ? start.zoom * Math.pow(zoomRatio, t) : start.zoom + dz * t;
    const u = Math.abs(dz) > 1e-4 ? (zoom - start.zoom) / dz : t;
    camera = {
      x: start.x + (target.x - start.x) * u,
      y: start.y + (target.y - start.y) * u,
      zoom,
    };
    applyCameraTransform();
    if (rawT < 1) {
      if (isMacroMode) syncViewportDomOrMacro();
      cameraAnimRaf = requestAnimationFrame(tick);
    } else {
      cameraAnimRaf = null;
      renderAll();
      onDone?.();
    }
  };
  cameraAnimRaf = requestAnimationFrame(tick);
}

let lastCulledCam = { x: Number.NaN, y: Number.NaN, zoom: 1, lod: -1 };
let viewportSettleTimer: number | null = null;

// What the hand is carrying is lifted onto a sheet of its own, so moving it moves a finished picture
// and nothing is drawn again: not the thing, and not the board under it. It is set down on release.
const lifted = new Set<HTMLElement>();
const dragTranslated = new Set<HTMLElement>();
function lift(el: HTMLElement): void {
  if (flat || lifted.has(el)) return;
  lifted.add(el);
  el.style.willChange = "transform";
}
function dragTranslate(el: HTMLElement, x: number, y: number): void {
  const bx = parseFloat(el.style.left) || 0;
  const by = parseFloat(el.style.top) || 0;
  el.style.translate = `${x - bx}px ${y - by}px`;
  dragTranslated.add(el);
  lift(el);
}
function flushDragTranslates(): void {
  if (!dragTranslated.size) return;
  for (const el of dragTranslated) {
    el.style.translate = "";
    const cid = el.dataset.cardId;
    const bid = el.dataset.boxId;
    const node = cid ? cardOf(cid) : bid ? boxOf(bid) : undefined;
    if (node) {
      el.style.left = `${node.x}px`;
      el.style.top = `${node.y}px`;
    }
  }
  dragTranslated.clear();
}
function syncMoveCard(c: Card, extra?: Partial<SyncPayload>, delayMs?: number): void {
  scheduleCoalescedSync(
    `card:${c.id}`,
    { action: "move_card", field: currentField, cardId: c.id, x: c.x, y: c.y, w: c.w, h: c.h, ...extra },
    delayMs,
  );
}
function syncMoveBox(b: Box): void {
  scheduleCoalescedSync(`box:${b.id}`, { action: "move_box", field: currentField, boxId: b.id, x: b.x, y: b.y, w: b.w, h: b.h });
}
function setDown(): void {
  for (const el of lifted) el.style.willChange = "";
  lifted.clear();
}
window.addEventListener("pointerup", setDown, true);
window.addEventListener("pointercancel", setDown, true);

// In a frame from another origin (a shared thought on its link page), iOS Safari runs this page's animation
// frames at half the screen's rate until the person taps it, and a pan or a pinch does not count. A finger's
// move is drawn in its own event there, so the board keeps the screen's pace from the first touch.
const FRAMED = window.parent !== window;
function cameraByHand(): void {
  if (FRAMED) applyCameraTransform();
  scheduleViewportFrame();
}

function scheduleViewportFrame(): void {
  if (viewportRaf !== null) return;
  viewportRaf = requestAnimationFrame(() => {
    viewportRaf = null;
    applyCameraTransform();
    const lod = zoomLodFor(camera.zoom);
    const needsImmediateCull =
      isMacroMode ||
      Number.isNaN(lastCulledCam.x) ||
      lod !== lastCulledCam.lod ||
      activeDrag?.kind === "wire" ||
      Math.abs(camera.x - lastCulledCam.x) > 190 ||
      Math.abs(camera.y - lastCulledCam.y) > 190 ||
      Math.abs(Math.log(camera.zoom / Math.max(0.001, lastCulledCam.zoom))) > 0.14;
    if (needsImmediateCull) {
      if (viewportSettleTimer !== null) {
        window.clearTimeout(viewportSettleTimer);
        viewportSettleTimer = null;
      }
      syncViewportDomOrMacro();
    } else {
      if (viewportSettleTimer !== null) window.clearTimeout(viewportSettleTimer);
      viewportSettleTimer = window.setTimeout(() => {
        viewportSettleTimer = null;
        syncViewportDomOrMacro();
      }, 110);
    }
  });
}

/** The camera that shows the whole Field, or null when there is nothing (or no room) to show. */
function fitTarget(): CameraState | null {
  const cardBounds = spatialIndex.getBounds();
  const inkBounds = getFieldStrokesBounds(snapshot.doc.strokes);
  const bounds =
    cardBounds && inkBounds
      ? {
          minX: Math.min(cardBounds.minX, inkBounds.minX),
          minY: Math.min(cardBounds.minY, inkBounds.minY),
          maxX: Math.max(cardBounds.maxX, inkBounds.maxX),
          maxY: Math.max(cardBounds.maxY, inkBounds.maxY),
        }
      : cardBounds ?? inkBounds;
  const rect = viewport.getBoundingClientRect();
  if (!bounds || rect.width === 0 || rect.height === 0) return null;

  const { minX, minY, maxX, maxY } = bounds;
  const pad = 74;
  const contentW = Math.max(100, maxX - minX);
  const contentH = Math.max(100, maxY - minY);
  const availW = Math.max(180, rect.width - pad * 2);
  const availH = Math.max(180, rect.height - pad * 2 - 48);
  const zoom = clampZoom(Math.min(1.05, availW / contentW, availH / contentH));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    x: rect.width / 2 - cx * zoom,
    y: (rect.height + 20) / 2 - cy * zoom,
    zoom,
  };
}

function fitAll(animate = false): void {
  const target = fitTarget();
  if (!target) {
    camera = { x: 60, y: 80, zoom: 1 };
    applyCameraTransform();
    syncViewportDomOrMacro();
    return;
  }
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

// A far line shows while the pointer is on either of its ends.
cardLayer.addEventListener("pointerover", (e) => {
  if (activeDrag) return;
  if (peekFarLines((e.target as HTMLElement).closest<HTMLElement>(".field-card")?.dataset.cardId ?? "")) renderAll();
});
cardLayer.addEventListener("pointerleave", () => {
  if (peekFarLines("")) renderAll();
});

function computeCanvasRenderSig(snap: EnrichedFieldSnapshot): string {
  return `${snap.doc.name}|${snap.doc.revision ?? 0}|${snap.doc.updatedAt}|${snap.doc.cards.length}|${snap.doc.boxes.length}|${snap.doc.wires.length}|${snap.doc.strokes?.length ?? 0}|${snap.doc.autoDispatchPaused ? 1 : 0}|${(snap.activeDispatches ?? []).join(",")}`;
}

function withClientRev(payload: SyncPayload): SyncPayload {
  return typeof snapshot.doc.revision === "number" && payload.clientRevision === undefined
    ? { ...payload, clientRevision: snapshot.doc.revision }
    : payload;
}
const syncRev = (payload: Omit<SyncPayload, "field"> & { field?: string }): Promise<EnrichedFieldSnapshot | null> =>
  transport.sync(withClientRev({ field: currentField, ...payload }));

function optimisticRemoveCards(cardIds: string[]): void {
  if (cardIds.length === 0) return;
  const incidentWires = new Set<string>();
  for (const id of cardIds) {
    for (const w of spatialIndex.getIncidentWires(id)) {
      incidentWires.add(w.id);
    }
    chatDrafts.delete(id);
    chatScrollTops.delete(id);
    chatPinnedBottom.delete(id);
    playingVideoCardIds.delete(id);
    embedRestrictedVideoIds.delete(id);
    pdfQuoteOpenCardIds.delete(id);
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
      const c = cardOf(cid);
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

/**
 * What is under the person's hands (a Tink or box being dragged or resized, a move not
 * sent yet) stays where this page has it, whatever a change from elsewhere says. Their move lands
 * when it is sent; the other change is kept for everything else on that Tink.
 */
function keepHeld(cards: Card[] | undefined, boxes: Box[] | undefined): void {
  const held = new Map<string, { x: number; y: number; w?: number; h?: number }>();
  const d = activeDrag;
  const mine = (id: string) => cardOf(id) ?? boxOf(id);
  if (d && (d.kind === "card" || d.kind === "resize_card")) held.set(d.cardId, mine(d.cardId)!);
  if (d && (d.kind === "box" || d.kind === "resize_box")) {
    held.set(d.boxId, mine(d.boxId)!);
    if (d.kind === "box") for (const m of d.memberOrigs) held.set(m.id, mine(m.id)!);
  }
  for (const { payload: p } of pendingMoveTimers.values()) {
    const id = p.cardId ?? p.boxId;
    if (id && typeof p.x === "number" && typeof p.y === "number") held.set(id, { x: p.x, y: p.y, w: p.w, h: p.h });
  }
  if (!held.size) return;
  for (const list of [cards, boxes] as Array<Array<Card | Box> | undefined>) {
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const g = held.get(list[i]!.id);
      if (g) list[i] = { ...list[i]!, x: g.x, y: g.y, ...(g.w ? { w: g.w } : {}), ...(g.h ? { h: g.h } : {}) };
    }
  }
}

// ---- Transport Bridge ----
/** Story (chrome.ts): a chapter is drawn in place of the thought now, which waits here with what arrives for it. */
let story: { now: EnrichedFieldSnapshot; cam: CameraState; sel: string[]; hd: RenderHandlers; v: boolean; held: Array<() => void> } | null = null;
const handlers: ConstructorParameters<typeof FieldTransport>[0] = {
    onSnapshot(next, report) {
      if (story) return void story.held.push(() => handlers.onSnapshot(next, report));
      keepHeld(next.doc.cards, next.doc.boxes);
      setBootLoading(false);
      const prevField = currentField;
      const prevDocField = snapshot.doc.name;
      snapshot = next;
      applyBackdrop();
      currentField = next.doc.name || currentField;
      const fieldChanged = prevField !== currentField || prevDocField !== currentField;
      if (fieldChanged) {
        clearRetainedDom();
        measuredCardHeights.clear();
        chatScrollTops.clear();
        chatPinnedBottom.clear();
        playingVideoCardIds.clear();
        embedRestrictedVideoIds.clear();
        pdfQuoteOpenCardIds.clear();
        fieldPreviewCache.clear();
      }
      saveLocalCache(next);
      if (report) lastReport = report;
      updateFieldButton();
      if (fieldChanged) syncFieldUrl();
      if (!__SITE__ && (fieldChanged || cloudAsked !== currentField)) askCloud(currentField);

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
        arrived();
        return;
      }

      spatialIndex.rebuild(next.doc, measuredCardHeights);

      if (!hasAppliedInitialFit && (next.doc.cards.length > 0 || next.doc.boxes.length > 0)) {
        hasAppliedInitialFit = true;
        arriveAtField();
        updateHudActions();
        lastRenderedCanvasSig = nextSig;
        applyPendingCenter();
        arrived();
        return;
      }
      if (!hasAppliedInitialFit) {
        // Empty Field: restore the remembered camera; the first new card must not move the view.
        restoreSavedCamera();
        hasAppliedInitialFit = true;
      }

      applyCameraTransform();
      renderAll();
      consumeAwaitingAutoWire(next.doc.cards);
      applyPendingCenter();
      arrived();
    },
    onDelta(delta: FieldSyncDelta) {
      if (story) return void story.held.push(() => handlers.onDelta!(delta));
      keepHeld(delta.updatedCards, delta.updatedBoxes);
      if (delta.backdrop !== undefined) queueMicrotask(applyBackdrop);
      setBootLoading(false);
      if (delta.field !== currentField) return;
      spatialIndex.applyDelta(snapshot, delta, measuredCardHeights);
      const extra = delta as FieldSyncDelta & { canRedo?: boolean; fieldTitles?: Record<string, string> };
      const snapX = snapshot as UxSnapshot;
      if (extra.canRedo !== undefined) snapX.canRedo = extra.canRedo;
      if (delta.costUsd !== undefined) snapX.costUsd = delta.costUsd;
      if (extra.fieldTitles !== undefined) snapX.fieldTitles = extra.fieldTitles;
      saveLocalCache(snapshot);
      if (delta.fields || extra.fieldTitles) updateFieldButton();
      lastRenderedCanvasSig = computeCanvasRenderSig(snapshot);
      renderAll();
      consumeAwaitingAutoWire(snapshot.doc.cards);
    },
    onAside: (id) => settled([id]),
    onModeChange(_mode, caps) {
      // Only a connection problem is worth showing.
      transportBadge.classList.add("hidden");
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
    onNotice(line, keep) {
      showToast(line);
      // Words the Field had no room for stay in front of the person, to copy.
      if (__SITE__ && keep && !studioOpen) {
        const spot = freeSpotInView(DEFAULT_CARD_W, DEFAULT_CARD_H);
        openStudioForNewCard(spot.x, spot.y, keep);
      }
    },
    onConnection(ok, why) {
      transportBadge.textContent = why ?? (__SITE__ && LIVE ? "Offline. Your changes are sent when the connection is back." : "Offline. Changes may not save.");
      transportBadge.classList.toggle("hidden", ok);
      $id("pill-bottom-left")?.classList.toggle("has-problem", !ok);
    },
};
const transport = new FieldTransport(
  handlers,
  () => currentField,
  () => ({
    revision: snapshot.doc.revision,
    activeCount: snapshot.activeDispatches?.length ?? 0,
  }),
  // A live Field cut off makes changes on a copy of what the page shows.
  __SITE__ ? () => snapshot.doc : undefined,
);
// The 3D viewer comes from the app's server when a 3D Tink is first drawn (glb-load.ts).
setGlbSource(() => transport.readPageScript("glb.js"));

// ---- Render Pipeline ----
const renderHandlers: RenderHandlers = {
  onAddAgain(cardId, att) {
    // A file the Tink names that never arrived: the one picked goes into the same Tink, where the old one was.
    chooseFiles(async ([f]) => {
      const was = cardOf(cardId);
      if (!f || !was) return;
      try {
        const snap = await transport.uploadAsset({ field: currentField, filename: f.name, mimeType: f.type || att.mimeType, base64Data: await fileToBase64(f), cardId });
        const now = snap?.doc.cards.find((c) => c.id === cardId)?.meta?.attachments ?? [];
        const got = now.find((a) => !was.meta?.attachments?.some((b) => b.assetId === a.assetId));
        if (!got) return;
        const old = `[[file:assets/${att.assetId}]]`, neu = `[[file:assets/${got.assetId}]]`;
        await syncRev({ action: "put_card", card: {
          id: cardId, x: was.x, y: was.y, w: was.w, h: was.h,
          text: was.text.includes(old) ? was.text.split(old).join(neu) : `${was.text}\n${neu}`.trim(),
          meta: { attachments: (was.meta?.attachments ?? []).map((a) => (a.assetId === att.assetId ? got : a)) },
        } });
        showToast("Added.");
      } catch (e) {
        showToast(plainError(e));
      }
    }, { image: "image/*", video: "video/*", audio: "audio/*" }[att.kind as string], 1);
  },
  resolveAssetUrl(assetId) {
    return sentHere.get(assetId) ?? transport.getAssetUrl(assetId);
  },
  resolvePdfPreview(assetId, pdfSrc, cardId) {
    if (!__SITE__) {
      if (!assetId || /^(?:https?:|\/|blob:)/i.test(assetId)) return "unavailable";
      return transport.getPdfPreview(assetId);
    }
    const url = pdfSrc || (assetId ? (sentHere.get(assetId) ?? transport.getAssetUrl(assetId)) : null);
    if (!url) return "unavailable";
    const key = assetId || url;
    clientPdfUrls.set(key, url);
    if (cardId) clientPdfCards.set(key, cardId);
    if (clientPdfCache.has(key)) return clientPdfCache.get(key) ?? null;
    if (coarse() && (!hasAppliedInitialFit || camera.zoom < 0.28 || !cardId || !cardWithinMargin(cardId, 0.35))) {
      if (cardId) deferredMobilePdfs.set(key, { url, cardId });
      return null;
    }
    startClientPdfCover(key, url);
    return null;
  },
  onLoadMorePdfPages(assetId, pdfSrc, _cardId) {
    if (!__SITE__) return;
    const key = assetId || pdfSrc || "";
    const url = pdfSrc || clientPdfUrls.get(key) || (assetId ? (sentHere.get(assetId) ?? transport.getAssetUrl(assetId)) : null);
    if (!key || !url) return;
    loadMoreClientPdfPages(key, url);
  },
  resolveTinkFace(a) {
    if (!__SITE__) return null;
    // A person or a collection: a card that says so (nothing is asked); a Tink or a thought: the service's face, as Re-tink's sheet shows it.
    if (!a.f) return { kind: "text", words: a.col ? a.col.replace(/-/g, " ") : `@${a.h}`, line: a.col ? `A collection by @${a.h}` : "On Tinking" };
    const k = `${a.h}/${a.f}/${a.c ?? ""}`;
    if (__SITE__ && !VIEW && !tinkFaces.has(k)) {
      tinkFaces.set(k, null);
      void fetch(`/api/retink?handle=${a.h}&field=${a.f}${a.c ? `&cardId=${encodeURIComponent(a.c)}` : ""}`).then((r) => r.ok && r.json()).then((j: { face?: TinkFace; tinksCount?: number }) => {
        const f = j && j.face;
        if (!f) return;
        tinkFaces.set(k, { ...f, mediaUrl: /^\/(?!\/)/.test(f.mediaUrl ?? "") ? f.mediaUrl : undefined, line: `@${a.h} · ${j.tinksCount} ${j.tinksCount === 1 ? "Tink" : "Tinks"}` });
        renderAll();
      }, () => {});
    }
    return tinkFaces.get(k) ?? null;
  },
  resolveFieldPreview(targetField) {
    const hit = fieldPreviewCache.get(targetField);
    if (hit) return hit;
    const xm = /^@([a-z0-9][a-z0-9-]{1,30})\/([a-z0-9][a-z0-9-]{0,79})$/.exec(targetField);
    if (xm) {
      // The local app has no service to ask: an @handle/thought is a portal it shows as there.
      if (!__SITE__) {
        const localPv: FieldPortalPreview = { exists: true, field: targetField, title: targetField, cardCount: 0, boxCount: 0, wireCount: 0, miniNodes: [], miniWires: [] };
        fieldPreviewCache.set(targetField, localPv);
        return localPv;
      } else {
        if (!fieldPreviewPending.has(targetField)) {
          fieldPreviewPending.add(targetField);
          // The owner's own thoughts: the list of them says which are not public (and their names and counts),
          // so only a public one is asked of the published door (a private one would answer 404).
          const own = LIVE && liveInfo.role === "owner" && xm[1] === LIVE.h ? myThoughts() : Promise.resolve(null);
          void own.then((list) => {
            const mine = list?.find((t) => t.field === xm[2]);
            if (!list || mine?.visibility === "public") return false;
            fieldPreviewCache.set(targetField, mine
              ? { exists: true, field: targetField, title: mine.title || xm[2]!, cardCount: mine.tinks ?? 0, boxCount: 0, wireCount: 0, miniNodes: [], miniWires: [] }
              : { exists: false, notShared: true, field: targetField, title: targetField, cardCount: 0, boxCount: 0, wireCount: 0, miniNodes: [], miniWires: [] });
            fieldPreviewPending.delete(targetField);
            renderAll();
            return true;
          }).then((done) => done ? undefined : fetch(`/api/f/${encodeURIComponent(xm[1]!)}/${encodeURIComponent(xm[2]!)}`, { credentials: "omit" })
            .then(async (res) => {
              if (!res.ok) throw new Error(String(res.status));
              const j = (await res.json()) as { title?: string; cards?: Array<{ id: string; x: number; y: number; w: number; h: number; color?: string }>; boxes?: Array<{ id: string; x: number; y: number; w: number; h: number; color?: string }>; wires?: Array<{ fromId: string; toId: string }> };
              const cards = Array.isArray(j.cards) ? j.cards : [];
              const boxes = Array.isArray(j.boxes) ? j.boxes : [];
              const wires = Array.isArray(j.wires) ? j.wires : [];
              const byId = new Map<string, { x: number; y: number; w: number; h: number }>();
              const miniNodes: FieldPortalPreview["miniNodes"] = [];
              for (const b of boxes.slice(0, 40)) {
                byId.set(b.id, b);
                miniNodes.push({ x: b.x, y: b.y, w: b.w, h: b.h, color: b.color || "paper", isBox: true });
              }
              for (const c of cards.slice(0, 80)) {
                byId.set(c.id, c);
                miniNodes.push({ x: c.x, y: c.y, w: c.w, h: c.h, color: c.color || "paper" });
              }
              const miniWires: FieldPortalPreview["miniWires"] = [];
              for (const w of wires.slice(0, 120)) {
                const a = byId.get(w.fromId), b = byId.get(w.toId);
                if (a && b) miniWires.push({ x1: a.x + a.w / 2, y1: a.y + a.h / 2, x2: b.x + b.w / 2, y2: b.y + b.h / 2 });
              }
              fieldPreviewCache.set(targetField, {
                exists: true,
                field: targetField,
                title: `@${xm[1]}/${j.title || xm[2]}`,
                cardCount: cards.length,
                boxCount: boxes.length,
                wireCount: wires.length,
                miniNodes,
                miniWires,
              });
            })
            .catch(() => {
              // A thought only its owner reads: the count this browser saw when last in it (updateFieldButton).
              const kept = readPref(`tinking:count:${targetField}`);
              fieldPreviewCache.set(targetField, kept !== null
                ? { exists: true, field: targetField, title: targetField, cardCount: Number(kept) || 0, boxCount: 0, wireCount: 0, miniNodes: [], miniWires: [] }
                : { exists: false, notShared: !(LIVE && !isMember() && xm[1] === LIVE.h), field: targetField, title: targetField, cardCount: 0, boxCount: 0, wireCount: 0, miniNodes: [], miniWires: [] });
            })
            .finally(() => {
              fieldPreviewPending.delete(targetField);
              renderAll();
            }));
        }
        return null;
      }
    }
    // A cloud thought's portal to a name: a thought not made yet. Stepping through makes it, the owner's own
    // (stepThroughLive); the line says so to the owner, and to anyone else who can make it.
    // A thought's own id (f-…) names one of the owner's thoughts: it is that thought.
    if (__SITE__ && LIVE && CLOUD_ID.test(targetField)) return renderHandlers.resolveFieldPreview!(`@${LIVE.h}/${targetField}`);
    if (__SITE__ && LIVE) {
      const pv: FieldPortalPreview = { exists: false, field: targetField, title: targetField, cardCount: 0, boxCount: 0, wireCount: 0, miniNodes: [], miniWires: [],
        line: liveInfo.role === "owner" ? "Not made yet · step through to make it" : `Not made yet · only @${LIVE.h} can make it` };
      if (liveInfo.role) fieldPreviewCache.set(targetField, pv);
      return pv;
    }
    if (!fieldPreviewPending.has(targetField)) {
      fieldPreviewPending.add(targetField);
      void transport
        .call({ action: "peek_field", field: currentField, to: targetField })
        .then((reply) => {
          fieldPreviewPending.delete(targetField);
          if (reply && typeof reply.field === "string") {
            fieldPreviewCache.set(targetField, reply as unknown as FieldPortalPreview);
            renderAll();
          }
        })
        .catch(() => {
          fieldPreviewPending.delete(targetField);
        });
    }
    return null;
  },
  openSource: (card) => sourceOpen(card),
  onEnterField(targetField) {
    const xm = /^@([a-z0-9][a-z0-9-]{1,30})\/([a-z0-9][a-z0-9-]{0,79})$/.exec(targetField);
    if (__SITE__ && LIVE && !xm) return CLOUD_ID.test(targetField) ? window.location.assign(`/@${LIVE.h}/${targetField}`) : void stepThroughLive(targetField);
    if (xm) {
      if (__SITE__) window.location.assign(`/@${xm[1]}/${xm[2]}`);
      else renderHandlers.onOpenLink(`https://tinking.app/@${xm[1]}/${xm[2]}`);
      return;
    }
    if (targetField === currentField) {
      showToast("Already here");
      return;
    }
    try {
      // Going in leaves a step in the history: the browser's back button (or ←) comes back here.
      window.history.pushState({ tkFrom: currentField }, "", window.location.href);
    } catch {
      // An opaque frame keeps no history.
    }
    if (allFields().includes(targetField)) {
      switchField(targetField);
    } else {
      void transport
        .call({ action: "create_field", field: currentField, to: targetField })
        .then((reply) => {
          const id = replyFieldId(reply) || targetField;
          switchField(id);
        })
        .catch((e) => showToast(plainError(e)));
    }
  },
  onOpenVideoPopout(url) {
    transport.openVideoPopout(url);
  },
  onToggleTodo(cardId, lineIndex) {
    // Optimistic instant toggle (0ms)
    const card = cardOf(cardId);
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
    void syncRev({ action: "toggle_todo", cardId, lineIndex })
      .catch(toastErr);
  },
  onAdoptCard(card) {
    void transport
      .adopt({
        action: "adopt_card",
        field: currentField,
        cardId: card.id,
        expectedText: card.text,
      })
      .then(() => showToast("Adopted Tink"))
      .catch(toastErr);
  },
  onAnswerAsk(cardId, answer, typed) {
    void transport
      .adopt(typed ? { action: "answer_ask", field: currentField, cardId, text: answer } : { action: "answer_ask", field: currentField, cardId, answer })
      .then(() => showToast(`Answered: ${answer}`))
      .catch(toastErr);
  },
  // Sends to an MCP host's chat; the site build has no host (the button is never drawn there).
  onSendAgentCard: __SITE__ ? () => {} : (card) => {
    const step = lastReport?.pendingAgentSteps.find((s) => s.cardId === card.id);
    const prompt =
      step?.promptEnvelope ||
      `Execute Tinking card \`${card.id}\` on field \`${currentField}\`:\n\n${card.text}\n\nWhen finished, call \`field_complete_step\` with field="${currentField}" and cardId="${card.id}".`;
    void transport
      .sendMessage(prompt)
      .then(() => showToast("Sent Tink to Agent"))
      .catch(toastErr);
  },
  onToggleResultExpand(cardId) {
    if (expandedResultIds.has(cardId)) expandedResultIds.delete(cardId);
    else expandedResultIds.add(cardId);
    renderAll();
  },
  onBrowserNavigate(card, nextUrl, vp) {
    if (__SITE__ && viewing) return;
    const lines = card.text.split(/\r?\n/);
    const vpTag = vp && vp !== "desktop" ? ` [${vp}]` : "";
    const nextFirst = `/browser${vpTag}${nextUrl ? ` ${nextUrl}` : ""}`;
    lines[0] = nextFirst;
    const nextText = lines.join("\n");
    if (nextText === card.text) return;
    card.text = nextText;
    void syncRev({ action: "put_card", card: { id: card.id, text: nextText } })
      .catch((e) => showToast(engineError("update browser Tink", e)));
  },
  onActivateBrowserCard(card) {
    selectedCardIds.clear();
    selectedCardIds.add(card.id);
    selectedBoxId = null;
    selectedWireId = null;
    for (const el of cardLayer.querySelectorAll<HTMLElement>(".field-card")) {
      el.classList.toggle("selected", el.dataset.cardId === card.id);
    }
    updateHudActions();
    positionCardActionBar();
    dock?.place();
    if (coarse() && camera.zoom < 0.24) {
      const targetZoom = Math.min(0.42, Math.max(0.32, (viewportWidth || window.innerWidth || 393) / ((card.w || 680) * 1.18)));
      const h = measuredCardHeights.get(card.id) ?? card.h ?? 420;
      const cx = card.x + (card.w || 680) * 0.5;
      const cy = card.y + h * 0.5;
      animateCameraTo({
        x: (viewportWidth || window.innerWidth || 393) * 0.5 - cx * targetZoom,
        y: (viewportHeight || window.innerHeight || 852) * 0.5 - cy * targetZoom,
        zoom: targetZoom,
      });
    }
  },
  onToggleBrowserFocus(card) {
    if (focusedCardId === card.id) exitFocusMode();
    else enterFocusMode(card);
  },
  onFocusTermSubmit(card, command) {
    if (__SITE__ && !(LIVE && !isMember())) return openInstallDialog();
    const prevText = card.text;
    const nextText = `/sh ${command}`;
    card.text = nextText;
    renderAll();
    if (__SITE__ && LIVE) {
      void syncRev(based({ action: "put_card", card: { id: card.id, text: nextText } }, prevText))
        .then(() => transport.sync({ action: "run_card", field: currentField, cardId: card.id }))
        .catch((e) => showToast(plainError(e)));
      return;
    }
    void transport
      .sync({
        action: "put_card",
        field: currentField,
        card: { id: card.id, text: nextText },
      })
      .then(() => transport.run(currentField, card.id))
      .then(() => showToast(`Ran: ${command}`))
      .catch(toastErr);
  },

  onSetBox(boxId, patch) {
    const box = boxOf(boxId);
    if (box) {
      // Optimistic: the box shows the change at once; the engine's reply confirms it.
      if (patch.title !== undefined) box.title = patch.title;
      if (patch.color !== undefined) box.color = patch.color as Card["color"];
      if (patch.border !== undefined) box.border = nextBoxBorder(box.border, patch.border);
      if (patch.collapsed !== undefined) {
        if (patch.collapsed && !box.collapsed) {
          box.expandedW = box.w;
          box.expandedH = box.h;
          box.collapsed = true;
          box.w = COLLAPSED_BOX_W;
          box.h = COLLAPSED_BOX_H;
          const mems = spatialIndex.membersByBoxId.get(boxId);
          if (mems) {
            for (const cid of mems) {
              selectedCardIds.delete(cid);
              if (studioOpen && studioCardId === cid) closeStudio(false);
              if (focusedCardId === cid) focusedCardId = null;
            }
          }
          selectedBoxId = boxId;
        } else if (!patch.collapsed && box.collapsed) {
          box.w = box.expandedW || 420;
          box.h = box.expandedH || 300;
          delete box.collapsed;
          delete box.expandedW;
          delete box.expandedH;
          const mems = spatialIndex.membersByBoxId.get(boxId);
          if (mems && mems.size > 0 && !box.locked) {
            let maxR = box.x;
            let maxB = box.y + 50;
            for (const cid of mems) {
              const r = spatialIndex.cardRectById.get(cid);
              if (!r) continue;
              if (r.x + r.w > maxR) maxR = r.x + r.w;
              if (r.y + r.h > maxB) maxB = r.y + r.h;
            }
            box.w = Math.max(box.w, Math.ceil(maxR - box.x + 26));
            box.h = Math.max(box.h, Math.ceil(maxB - box.y + 28));
          }
        }
        const pendingMove = pendingMoveTimers.get(`box:${boxId}`);
        if (pendingMove) {
          pendingMove.payload.w = box.w;
          pendingMove.payload.h = box.h;
        }
        spatialIndex.updateBoxCollapse(box);
        if (selectedWireId) {
          const sw = wireOf(selectedWireId);
          if (sw && spatialIndex.isWireHiddenByCollapse(sw)) {
            selectedWireId = null;
            closeWirePill(false);
          }
        }
      }
      renderAll();
    }
    if (__SITE__ && viewing) return;
    void transport
      .sync({ action: "set_box", field: currentField, boxId, ...patch })
      .catch((e) => showToast(engineError("change the box", e)));
  },
  onSaveBoxBlueprint: (boxId) => openSaveBlueprint({ boxId }),
  onFocusBox(boxId) {
    const box = boxOf(boxId);
    if (!box) return;
    if (box.collapsed) {
      renderHandlers.onSetBox(boxId, { collapsed: false });
    }
    closeStudio(false);
    selectedCardIds.clear();
    selectedWireId = null;
    selectedBoxId = box.id;
    renderAll();
    const v = viewport.getBoundingClientRect();
    const padX = Math.min(88, v.width * 0.1);
    const padTop = 76;
    const padBottom = 104;
    const availW = Math.max(160, v.width - padX * 2);
    const availH = Math.max(140, v.height - padTop - padBottom);
    const zoom = clampZoom(Math.min(1.15, availW / Math.max(120, box.w), availH / Math.max(88, box.h)));
    const targetX = v.width / 2 - (box.x + box.w / 2) * zoom;
    const targetY = (padTop + v.height - padBottom) / 2 - (box.y + box.h / 2) * zoom;
    animateCameraTo({ zoom, x: targetX, y: targetY }, 320);
  },
  onSelectWire(wireId, clientX, clientY) {
    // The first press selects (a phone's dock then offers its kind, Reverse and Delete); a press on the wire
    // already selected opens Wire settings, by finger or mouse, in a shared view too (Show all labels alone).
    const again = selectedWireId === wireId;
    if (!again) closeWirePill(!(__SITE__ && viewing));
    closeStudio(false);
    selectedCardIds.clear();
    selectedBoxId = null;
    selectedWireId = wireId;
    renderAll();
    if (again) openWirePill(wireId, clientX, clientY);
  },
  onOpenLink(url) {
    void transport.openExternalLink(url);
  },
  onFollowButton: (id) => followButton(id),
  onOpenLightbox(src, caption) {
    lightboxCaption.textContent = caption || "Image";
    // The picture as the Tink showed it at once, then the whole file when it has arrived.
    const shown = cardLayer.querySelector<HTMLImageElement>(`img[data-ps="${cssEsc(src)}"]`);
    lightboxImg.src = shown?.complete && shown.naturalWidth ? shown.currentSrc : src;
    if (lightboxImg.src !== new URL(src, location.href).href) {
      const whole = new Image();
      whole.src = src;
      void whole.decode().then(() => lightboxDialog.open && lightboxImg.src === shown?.currentSrc && (lightboxImg.src = src), () => {});
    }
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
    const el = cardLayer.querySelector<HTMLElement>(`[data-card-id="${cssEsc(cardId)}"]`);
    if (el && el.offsetHeight > 0) {
      const prev = measuredCardHeights.get(cardId);
      if (prev !== el.offsetHeight) {
        measuredCardHeights.set(cardId, el.offsetHeight);
        const c = cardOf(cardId);
        if (c) spatialIndex.updateCardPosition(c, el.offsetHeight);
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
      .catch(toastErr);
  },
  onRunCard(cardId: string) {
    // A cloud Field's owner asks the owner's computer (its runner); a member can run their own Tinks on their own computer too.
    const card = cardOf(cardId);
    const memberOwnRun = Boolean(
      __SITE__ &&
        LIVE &&
        liveInfo.role === "member" &&
        liveInfo.me &&
        card &&
        (card.author === `agent:${liveInfo.me}` || snapshot.parsed[cardId]?.kind === "chat"),
    );
    if (__SITE__ && needsComputer(cardId) && !(LIVE && (!isMember() || memberOwnRun))) return openInstallDialog();
    if (card && card.status === "error") {
      card.status = "idle";
      card.lastError = null;
      renderAll();
    }
    void transport
      .sync({ action: "run_card", field: currentField, cardId })
      .catch(toastErr);
  },
  onToggleTriggerPause(card) {
    const lines = card.text.split("\n");
    const first = lines[0] || "";
    const isPaused = /\[[^\]]*\bpaused\b[^\]]*\]/i.test(first);
    const nextFirst = isPaused
      ? first.replace(/\s*\[\s*paused\s*\]/gi, "").replace(/\bpaused\b\s*/gi, "").replace(/\s{2,}/g, " ").trim()
      : `${first.trimEnd()} [paused]`;
    const nextText = [nextFirst, ...lines.slice(1)].join("\n");
    if (nextText === card.text) return;
    const base = card.text;
    card.text = nextText;
    renderAll();
    void syncRev(based({ action: "put_card", card: { id: card.id, text: nextText } }, base))
      .then(() => showToast(isPaused ? "Schedule resumed" : "Schedule paused"))
      .catch((e) => showToast(plainError(e)));
  },
  onResetSession(cardId: string) {
    void transport
      .sync({ action: "reset_session", field: currentField, cardId })
      .then(() => showToast("Session reset"))
      .catch(toastErr);
  },
  onFollowUp(cardId: string, followUp: string) {
    if (__SITE__) {
      const card = cardOf(cardId);
      const isMemberOwn = Boolean(LIVE && liveInfo.role === "member" && liveInfo.me && card?.author === `agent:${liveInfo.me}`);
      if (!LIVE || (isMember() && !isMemberOwn)) return openInstallDialog();
      const clean = followUp.trim();
      if (!card || !clean) return;
      const base = card.text;
      const nextText = appendAgentFollowUp(base, clean);
      card.text = nextText;
      renderAll();
      void syncRev(based({ action: "put_card", card: { id: cardId, text: nextText } }, base))
        .then(() => transport.sync({ action: "run_card", field: currentField, cardId }))
        .catch((e) => showToast(plainError(e)));
      return;
    }
    void transport
      .sync({ action: "follow_up", field: currentField, cardId, followUp })
      .catch(toastErr);
  },
  onAgentSpecChange(card, patch) {
    const nextText = rewriteAgentHeaderLine(card.text, patch, activeHarnesses());
    if (nextText === card.text) return;
    card.text = nextText;
    renderAll();
    void transport
      .sync({
        action: "put_card",
        field: currentField,
        card: { id: card.id, text: nextText, color: card.color },
      })
      .catch(toastErr);
  },
  onChatSend(cardId, message, opts) {
    const card = cardOf(cardId);
    const clean = message.trim();
    if (!card) return;
    if (clean) chatPinnedBottom.set(cardId, true);
    if (__SITE__ && !LIVE) {
      return openInstallDialog();
    }
    if (__SITE__ && LIVE && !liveInfo.role) return;
    const prevMsgs = card.meta?.chatMessages ?? [];
    const effAiMode: "auto" | "mention" = opts?.chatAiMode ?? card.meta?.chatAiMode ?? "auto";
    const mentionAi = /(?:^|\s)@ai\b/i.test(clean);
    const isMemberOwnChat = Boolean(__SITE__ && LIVE && liveInfo.role === "member" && liveInfo.me && card.author === `agent:${liveInfo.me}`);
    const runnerOnline = !__SITE__ || Boolean(liveInfo.role === "member" ? (liveInfo.myRunner || liveInfo.runner) : liveInfo.runner);
    const canAskAi = !__SITE__ || (Boolean(LIVE) && liveInfo.role !== "collab");
    const wantAi =
      canAskAi &&
      !opts?.chatAiMode &&
      Boolean(opts?.askAi ?? (effAiMode === "auto" ? Boolean(clean) && (runnerOnline || mentionAi) : mentionAi));
    const meAuthor = __SITE__ && LIVE ? liveInfo.me || (liveInfo.role === "owner" ? LIVE.h : undefined) : undefined;
    const nextMsgs = clean
      ? [
          ...prevMsgs,
          {
            id: `msg_${Date.now().toString(36)}`,
            role: "user" as const,
            text: clean,
            ...(meAuthor ? { author: meAuthor } : {}),
            createdAt: new Date().toISOString(),
          },
        ]
      : prevMsgs;
    if (card.status === "error") {
      card.status = "idle";
      card.lastError = null;
    }
    card.meta = {
      ...(card.meta ?? {}),
      chatMessages: nextMsgs,
      ...(opts?.chatAiMode ? { chatAiMode: opts.chatAiMode } : {}),
    };
    renderAll();
    void transport
      .sync(
        withClientRev({
          action: "chat_post",
          field: currentField,
          cardId,
          ...(clean ? { message: clean } : {}),
          ...(wantAi ? { askAi: true } : {}),
          ...(opts?.chatAiMode ? { chatAiMode: opts.chatAiMode } : {}),
        }),
      )
      .then(() => { if (clean) void notifyTinkMentions(cardId, clean); })
      .catch((e) => showToast(plainError(e)));
  },
  onChatDropCard(cardId, messageId, split) {
    void transport
      .sync({ action: "chat_drop_card", field: currentField, cardId, messageId, ...(split ? { split: true } : {}) } as never)
      .then(() => showToast(split ? "Added Tinks to Thought" : "Added as a new Tink"))
      .catch(toastErr);
  },
  onToggleImageFrame(card) {
    const parsed = snapshot.parsed[card.id];
    const currentlyFrameless = isFramelessImageTink(card, parsed);
    const nextMode: "frameless" | "card" = currentlyFrameless ? "card" : "frameless";
    const isVid = hasVideoMedia(card);
    card.meta = { ...(card.meta ?? {}), imageCardMode: nextMode };
    saveLocalCache(snapshot);
    renderAll();
    void transport
      .sync(
        withClientRev({
          action: "put_card",
          field: currentField,
          card: {
            id: card.id,
            text: card.text,
            color: card.color,
            meta: { imageCardMode: nextMode },
          },
        }),
      )
      .then(() =>
        showToast(
          nextMode === "frameless"
            ? isVid
              ? "Showing video only"
              : "Showing image only"
            : "Showing Tink card",
        ),
      )
      .catch(toastErr);
  },
  onTogglePlayVideo(cardId, play) {
    if (play) playingVideoCardIds.add(cardId);
    else playingVideoCardIds.delete(cardId);
    renderAll();
  },
  onDropAgentAnswer(card) {
    const answer = typeof card.lastOutput === "string" ? card.lastOutput.trim() : "";
    if (!answer) return;
    const prevIds = new Set(snapshot.doc.cards.map((c) => c.id));
    void transport
      .sync(
        withClientRev({
          action: "put_card",
          field: currentField,
          card: {
            text: answer,
            nearCardId: card.id,
            placement: "right",
            boxId: card.boxId ?? null,
            color: "paper",
          },
        }),
      )
      .then((nextSnap) => {
        const eff = nextSnap ?? snapshot;
        const created = eff.doc.cards.find((c) => !prevIds.has(c.id));
        if (created) {
          createOptimisticWire(card.id, created.id, "right", "left");
        }
        showToast("Added as a new Tink");
      })
      .catch(toastErr);
  },
  onSaveAudioTranscript(card, nextTranscript) {
    const nextAtts = (card.meta?.attachments ?? []).map((a) =>
      a.kind === "audio" ? { ...a, textExcerpt: nextTranscript || undefined } : a,
    );
    card.meta = {
      ...(card.meta ?? {}),
      audioTranscript: nextTranscript,
      ...(nextAtts.length > 0 ? { attachments: nextAtts } : {}),
    };
    saveLocalCache(snapshot);
    renderAll();
    void transport
      .sync(
        withClientRev({
          action: "put_card",
          field: currentField,
          card: {
            id: card.id,
            text: card.text,
            color: card.color,
            meta: { audioTranscript: nextTranscript },
          },
        }),
      )
      .then(() => showToast(nextTranscript ? "Saved transcript" : "Cleared transcript"))
      .catch(toastErr);
  },
  onTogglePdfQuoteMode(cardId) {
    if (pdfQuoteOpenCardIds.has(cardId)) {
      pdfQuoteOpenCardIds.delete(cardId);
    } else {
      pdfQuoteOpenCardIds.add(cardId);
      if (__SITE__ && coarse()) {
        const card = cardOf(cardId);
        const pdfAtt = card?.meta?.attachments?.find((a) => a.kind === "pdf" || /\.pdf$/i.test(a.name));
        if (pdfAtt) {
          const url = clientPdfUrls.get(pdfAtt.assetId) ?? sentHere.get(pdfAtt.assetId) ?? transport.getAssetUrl(pdfAtt.assetId);
          if (url) loadMoreClientPdfPages(pdfAtt.assetId, url);
        }
      }
    }
    renderAll();
  },
  onCreatePdfQuoteCard: (sourceCard, assetId, pdfTitle, page, quoteText) => {
    const cleaned = quoteText.replace(/\s+/g, " ").trim();
    if (!cleaned) return;
    const prevIds = new Set(snapshot.doc.cards.map((c) => c.id));
    const cardText = `> "${cleaned}"`;
    void transport
      .sync(
        withClientRev({
          action: "put_card",
          field: currentField,
          card: {
            text: cardText,
            nearCardId: sourceCard.id,
            placement: "right",
            boxId: sourceCard.boxId ?? null,
            color: "butter",
            meta: {
              pdfQuote: {
                sourceCardId: sourceCard.id,
                ...(assetId ? { assetId } : {}),
                pdfTitle,
                page,
              },
            },
          },
        }),
      )
      .then((nextSnap) => {
        const eff = nextSnap ?? snapshot;
        const created = eff.doc.cards.find((c) => !prevIds.has(c.id));
        if (created) {
          createOptimisticWire(sourceCard.id, created.id, "right", "left");
        }
        showToast(`Quote from p. ${page} added`);
      })
      .catch(toastErr);
  },
  onJumpToPdfQuoteSource(quote) {
    let source = quote.sourceCardId ? cardOf(quote.sourceCardId) : undefined;
    if (!source && quote.assetId) {
      source = snapshot.doc.cards.find(
        (c) =>
          c.meta?.attachments?.some((a) => a.assetId === quote.assetId) ||
          Object.values(c.meta?.unfurls ?? {}).some((u) => u.previewAssetId === quote.assetId),
      );
    }
    if (!source) {
      showToast(`Source PDF "${quote.pdfTitle}" is no longer here`);
      return;
    }
    const targetId = source.id;
    centerOn(source.x, source.y, targetId);
    window.setTimeout(() => {
      renderAll();
      const pageEl = cardLayer.querySelector<HTMLElement>(
        `[data-card-id="${cssEsc(targetId)}"] .fw-pdf-page-card[data-pdf-page="${quote.page}"]`,
      );
      if (pageEl) {
        pageEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        pageEl.classList.add("quote-flash");
        window.setTimeout(() => pageEl.classList.remove("quote-flash"), 1500);
      }
      showToast(`${quote.pdfTitle} · Page ${quote.page}`);
    }, 280);
  },
  onAddLinkedPdf(pdfUrl) {
    const spot = freeSpotInView(420, 320);
    void submitUrlToCanvas(pdfUrl, { worldX: spot.x, worldY: spot.y });
  },
  onChatClear(cardId) {
    chatDrafts.delete(cardId);
    chatScrollTops.delete(cardId);
    void transport
      .sync({ action: "chat_clear", field: currentField, cardId })
      .then(() => showToast("Started new chat session"))
      .catch(toastErr);
  },
  onChatFocus(card) {
    if (focusedCardId === card.id) exitFocusMode();
    else enterFocusMode(card);
  },
  onChatDraftChange(cardId, draft) {
    if (draft) chatDrafts.set(cardId, draft);
    else chatDrafts.delete(cardId);
  },
  onChatEditTitle(card) {
    openStudioForExistingCard(card);
  },
  onInstall: __SITE__ ? openInstallDialog : undefined,
};
if (__SITE__ && viewing) lockHandlers(renderHandlers);

/** Site build: this card would need the person's computer to run. */
function needsComputer(cardId: string): boolean {
  const card = cardOf(cardId);
  const parsed = snapshot.parsed[cardId];
  return Boolean(card && parsed && runsOnComputer(parsed.kind, parsed));
}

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
    // Heights are no change of anyone's: a press's one Undo (undoGroups) still takes it back after them.
    const top = undoGroups.at(-1), r0 = snapshot.doc.revision;
    void syncRev({ action: "report_heights", heights })
      .then(() => top && top.after === r0 && (top.after = snapshot.doc.revision ?? 0))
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
    showToast(relayout ? "Laid out again" : "Tidied spacing");
  } catch (e) {
    showToast(String(e));
  }
}

type UxSnapshot = EnrichedFieldSnapshot & {
  canRedo?: boolean;
  fieldTitles?: Record<string, string>;
  costUsd?: number;
};

function fieldTitle(id: string): string {
  return (snapshot as UxSnapshot).fieldTitles?.[id] || id;
}

/** True once the engine speaks the UX contract (field titles, redo, search...). */
function engineHasUx(): boolean {
  const s = snapshot as UxSnapshot;
  return s.fieldTitles !== undefined || s.canRedo !== undefined;
}

/** The anchor Tink of the open thought: the one chosen, or the oldest. */
function anchorCard(): Card | undefined {
  const id = anchorIdOf(snapshot.doc);
  return id ? cardOf(id) ?? snapshot.doc.cards.find((c) => c.id === id) : undefined;
}

/** The thought's heading: its anchor's face (point 23); with no Tinks yet, "Empty thought". Never a typed name. */
function thoughtFace(): Face {
  const a = anchorCard();
  return a ? faceOf(a) : { kind: "empty", words: "Empty thought" };
}
const thoughtTitle = () => thoughtFace().words;

/** Every thought on this computer (or in this browser) by its anchor's face, newest first (the engine's field_faces). */
let thoughtFaces: ThoughtFace[] | null = null;
async function loadFaces(): Promise<ThoughtFace[]> {
  try {
    const r = await transport.call({ action: "field_faces", field: currentField });
    if (Array.isArray(r.faces)) return (thoughtFaces = r.faces as ThoughtFace[]);
  } catch {
    // An older engine: the ids it lists, each as a plain Tink.
  }
  return (thoughtFaces = allFields().map((id) => ({ id, face: { kind: "text", words: id === currentField ? thoughtTitle() : `Tink ${id.slice(-6)}` }, tinks: 0, title: (snapshot as UxSnapshot).fieldTitles?.[id] })));
}
const faceSrc = (f: Pick<Face, "assetId">) => (f.assetId ? smallSrc(transport.getAssetUrl(f.assetId)) : null);
/** A thought's face by id, as last read (else a plain one). */
const faceById = (id: string): Face => thoughtFaces?.find((t) => t.id === id)?.face ?? { kind: "text", words: id === currentField ? thoughtTitle() : "Another thought" };
const matchesThought = (t: ThoughtFace, q: string) => !q || t.face.words.toLowerCase().includes(q) || (t.title ?? "").toLowerCase().includes(q) || t.id.toLowerCase().includes(q);

/** Where the open thought came from (its anchor was taken from a Tink there): ← goes back to it. */
function parentSpace(): string {
  const pv = anchorCard()?.meta?.provenance;
  if (!pv?.forkedFromField) return "";
  const ref = pv.forkedFromHandle ? `@${pv.forkedFromHandle}/${pv.forkedFromField}` : pv.forkedFromField;
  const here = __SITE__ && LIVE ? `@${LIVE.h}/${LIVE.s}` : currentField;
  return ref === here || (!pv.forkedFromHandle && __SITE__ && LIVE) ? "" : ref;
}

function updateFieldButton(): void {
  const f = thoughtFace();
  const t = f.words;
  const label = btnField.querySelector("span");
  if (label && label.textContent !== t) label.textContent = t;
  // A picture anchor shows its small copy before its words.
  const src = faceSrc(f) ?? "";
  let thumb = btnField.querySelector<HTMLImageElement>(".tk-face-p");
  if (src && f.kind === "picture") {
    if (!thumb) {
      thumb = h("img", { class: "tk-face-p", alt: "", decoding: "async" });
      thumb.onerror = () => (thumb!.hidden = true); // a file that never arrived: the words alone
      label?.before(thumb);
    }
    if (thumb.getAttribute("src") !== src) (thumb.hidden = false), (thumb.src = src);
  } else thumb?.remove();
  btnField.title = `${faceLabel(f)}: open the menu`;
  const up = (__SITE__ && viewing) ? "" : parentSpace();
  // A cloud thought always has ←: where this tab came from, else its parent (trail.ts).
  btnUp.style.display = up || (__SITE__ && LIVE && !(__SITE__ && viewing)) ? "" : "none";
  btnUp.dataset.up = up;
  if (__SITE__ && LIVE) {
    const to = trailBack();
    const label = to ? trailLabel(to) : "";
    if (btnUp.dataset.to !== label) {
      btnUp.dataset.to = label;
      btnUp.replaceChildren("←", ...(label ? [h("span", { class: "up-to", text: ` ${label}` })] : []));
    }
  }
  if (__SITE__ && LIVE && !(__SITE__ && viewing)) {
    // What the Tink that opens this thought counts (resolveFieldPreview), for a thought only its owner can read.
    const k = `tinking:count:@${LIVE.h}/${LIVE.s}`, n = String(snapshot.doc.cards.length);
    if (readPref(k) !== n) writePref(k, n);
  }
}

/** A cloud thought's id, as the service makes them (f- and letters and digits). */
const CLOUD_ID = /^f-[a-z0-9]{4,}$/;
/** The signed-in person's own thoughts, as the service lists them (GET /api/fields), asked once per page. */
let thoughtsAsked: Promise<Array<{ field: string; handle: string; title?: string; visibility?: string; tinks?: number }> | null> | null = null;
function myThoughts(): NonNullable<typeof thoughtsAsked> {
  return (thoughtsAsked ??= fetch("/api/fields", { credentials: "same-origin", cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { fields?: Array<{ field: string; handle: string; role?: string; title?: string; visibility?: string; tinks?: number }> } | null) =>
      j && Array.isArray(j.fields) ? j.fields.filter((f) => f.role === "owner" || f.role === undefined) : null)
    .catch(() => null));
}

/**
 * A cloud thought's portal to a thought not made yet (DESIGN brief of 17 Dec, M). The owner stepping through makes
 * it: their own, private, its first Tink the portal's words; the portal then points at it, and the page opens it
 * (the browser's Back comes here again). Anyone else is told, in one line, what is the case; so is a limit.
 */
async function stepThroughLive(target: string): Promise<void> {
  if (!LIVE) return;
  if (liveInfo.role !== "owner") return showToast(`This thought is not made yet. Only @${LIVE.h} can make it.`);
  const words = target.replace(/[-_]+/g, " ").trim() || "Untitled";
  const title = words.charAt(0).toUpperCase() + words.slice(1);
  let made: { url?: string; field?: string; error?: string };
  try {
    const r = await fetch(`/api/live/${encodeURIComponent(LIVE.h)}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      // A whole thought, as the service keeps one (its name is the portal's words).
      body: JSON.stringify({ title, field: { version: 1, revision: 0, name: target.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 79) || "untitled", title, cards: [{ id: "a", text: title, x: 0, y: 0, w: DEFAULT_CARD_W, h: DEFAULT_CARD_H, color: "paper", boxId: null }], boxes: [], wires: [] } }),
    });
    made = (await r.json().catch(() => ({}))) as typeof made;
    if (!r.ok || !made.field) return showToast(made.error || "Could not make that thought just now. Try again.");
  } catch {
    return showToast("Making a thought needs a connection.");
  }
  const to = `@${LIVE.h}/${made.field}`;
  const token = `[[field:${target}]]`;
  for (const c of snapshot.doc.cards) {
    if (!c.text.includes(token)) continue;
    await syncRev({ action: "put_card", card: { id: c.id, text: c.text.split(token).join(`[[field:${to}]]`) } }).catch(() => {});
  }
  window.location.assign(`/${to}`);
}

/** Goes into another thought (renderHandlers.onEnterField, as a portal does). */
function enterSpace(target: string): void {
  renderHandlers.onEnterField?.(target);
}

/**
 * A re-tinked Tink's Open (section 43): into the thought it came from, on the Tink it came from; Back comes here
 * again. On tinking.app only where the service said this reader may see it (pathOpen); here, while that thought is.
 */
function sourceOpen(card: Card | undefined): (() => void) | null {
  const pv = card?.meta?.provenance;
  if (!card || !pv || card.meta?.deep) return null;
  if (__SITE__ && (LIVE || VIEW)) {
    const to = LIVE ? pathOpen[card.id] : "";
    return to ? () => window.location.assign(`/${to.split("/").map(encodeURIComponent).join("/").replace(/^%40/, "@")}`) : null;
  }
  const f = pv.forkedFromField;
  if (pv.forkedFromHandle || !f || f === currentField || !allFields().includes(f)) return null;
  const c = f === pv.originField ? pv.originCardId : undefined;
  return () => ((pendingCenter = c ? { field: f, cardId: c, x: 0, y: 0 } : null), enterSpace(f));
}

btnUp.addEventListener("click", () => {
  const up = btnUp.dataset.up || "";
  if (__SITE__ && LIVE) {
    // Back goes where this tab came from; with nothing before, to the parent: the thought this one is
    // inside, else the Desk for its owner and the owner's profile for anyone else.
    if (trailBack()) return trailGo();
    if (up) return enterSpace(up);
    return window.location.assign(isMember() ? `/@${LIVE.h}` : "/desk");
  }
  if (!up) return;
  const st = window.history.state as { tkFrom?: string } | null;
  if (st?.tkFrom === up || (__SITE__ && LIVE && document.referrer.endsWith(`/${up}`))) return window.history.back();
  enterSpace(up);
});

window.addEventListener("popstate", () => {
  if (__SITE__ && LIVE) return;
  const f = new URL(window.location.href).searchParams.get("field");
  if (f && f !== currentField && allFields().includes(f)) switchField(f);
});

/**
 * Go deeper: a new thought whose anchor is a copy of this Tink (its words, style and files, with
 * where it came from), and this Tink becomes a deep Tink that opens it. A deep Tink just opens.
 */
async function goDeeper(card: Card): Promise<void> {
  if (card.meta?.deep) return enterSpace(card.meta.deep);
  const pv = card.meta?.provenance;
  const live = __SITE__ && LIVE ? LIVE : null;
  try {
    if (__SITE__ && live) {
      // A new private thought in the account, its anchor the copy (the service copies the files and records where it came from).
      const res = await fetch(`/api/tinks/${encodeURIComponent(live.h)}/${encodeURIComponent(live.s)}/fork`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scope: "tink", cardId: card.id }),
      });
      const j = (await res.json().catch(() => ({}))) as { field?: string; error?: string };
      if (!res.ok || !j.field) throw new Error(j.error || "Could not go deeper just now. Try again.");
      const deep = `@${live.h}/${j.field}`;
      await transport.sync({ action: "put_card", field: currentField, card: { id: card.id, text: card.text, meta: { deep } } }, { silent: true });
      window.location.assign(`/${deep}`);
      return;
    }
    const parent = currentField;
    const provenance = cleanProvenance({
      author: pv?.author,
      originHandle: pv?.originHandle,
      originField: pv?.originField || parent,
      originCardId: pv?.originCardId || card.id,
      forkedFromField: parent,
    });
    const meta = {
      ...(card.meta?.attachments ? { attachments: card.meta.attachments } : {}),
      ...(card.meta?.textStyle ? { textStyle: card.meta.textStyle } : {}),
      ...(card.meta?.imageCardMode ? { imageCardMode: card.meta.imageCardMode } : {}),
      ...(card.meta?.unfurls ? { unfurls: card.meta.unfurls } : {}),
      ...(provenance ? { provenance } : {}),
    };
    try {
      window.history.pushState({ tkFrom: parent }, "", window.location.href);
    } catch {
      // An opaque frame keeps no history.
    }
    const made = await transport.call({ action: "create_field", field: parent });
    const dest = replyFieldId(made);
    if (!dest || dest === parent) throw new Error(typeof made.refused === "string" ? made.refused : "Could not go deeper just now.");
    await transport.sync({ action: "put_card", field: dest, card: { text: card.text, color: card.color, x: 80, y: 80, w: card.w, h: card.h, meta } });
    await transport.sync({ action: "put_card", field: parent, card: { id: card.id, text: card.text, meta: { deep: dest } } }, { silent: true });
    fieldPreviewCache.delete(dest);
  } catch (e) {
    showToast(plainError(e));
  }
}

/** Makes a Tink the anchor of this thought (the owner's choice; Undo puts it back). */
function makeAnchor(card: Card): void {
  void syncRev({ action: "set_anchor", cardId: card.id })
    .then(() => showToast("This Tink is the anchor now"), (e) => showToast(plainError(e)));
}

function updateHudActions(): void {
  renderPresence(presenceChips, snapshot.presence || []);

  runAllWhy = snapshot.doc.cards.some((c) => { const k = snapshot.parsed[c.id]?.kind; return k && k !== "idea" && k !== "result"; }) ? "" : "Nothing here can run yet.";
  const activeCount = snapshot.activeDispatches?.length ?? 0;

  proposalsWaiting =
    Object.values(snapshot.cardTrust).some(
      (t) => t === "proposal" || t === "changed_since_adopted",
    ) ||
    Object.values(snapshot.wireTrust).some(
      (t) => t === "unarmed" || t === "disarmed_by_change",
    );

  // The browser app: a thought from a link or a file says so once, until it is kept.
  if (__SITE__ && !LIVE && !viewing) arrival(snapshot.doc.name, snapshot, keepArrival);
  // An MCP host only: the site build has none, and the two rows stay out of More there.
  if (!__SITE__) {
    stepsWaiting = transport.canMessage ? (lastReport?.pendingAgentSteps || []).length : 0;
    attachable = Boolean(transport.canUpdateContext && (selectedCardIds.size > 0 || selectedBoxId));
  }

  const { cards, boxes, wires } = snapshot.doc;
  const cardsText =
    cards.length > lastVisibleCardCount && lastVisibleCardCount > 0
      ? `${cards.length.toLocaleString()} Tinks (${lastVisibleCardCount.toLocaleString()} in view)`
      : `${cards.length.toLocaleString()} Tink${cards.length === 1 ? "" : "s"}`;
  const cost = (snapshot as UxSnapshot).costUsd ?? 0;
  const costText = cost > 0 ? ` · ${cost < 0.01 ? "under $0.01" : `$${cost.toFixed(2)}`}` : "";
  statsLine = `${cardsText} · ${boxes.length.toLocaleString()} box${boxes.length === 1 ? "" : "es"} · ${wires.length.toLocaleString()} wire${wires.length === 1 ? "" : "s"}${costText}${activeCount ? ` · ${activeCount} running` : ""}`;

  if (lastReport) {
    const parts: string[] = [`${lastReport.wavesExecuted} wave${lastReport.wavesExecuted === 1 ? "" : "s"}`];
    if (lastReport.pendingAgentSteps.length > 0) parts.push(`${lastReport.pendingAgentSteps.length} agent`);
    if (lastReport.pendingAsks.length > 0) parts.push(`${lastReport.pendingAsks.length} ask`);
    if (lastReport.blockedProposals.length > 0) parts.push(`${lastReport.blockedProposals.length} proposal`);
    statsLine += ` · ${parts.join(" · ")}`;
  }
  dock?.sync();
}

/** The phone's dock (phone-dock.ts): made once the app is ready; a phone has no floating action bar. */
let dock: Dock | null = null;
/** Presses that changed several Tinks each (a phone's Delete or Colour): one Undo takes a press back while
 *  nothing else changed since (the Field's revision is the one after it). */
const undoGroups: Array<{ n: number; before: number; after: number }> = [];
function grouped(writes: Promise<unknown>[]): void {
  const before = snapshot.doc.revision ?? 0;
  if (writes.length > 1) void Promise.allSettled(writes).then(() => undoGroups.push({ n: writes.length, before, after: snapshot.doc.revision ?? 0 }));
}
/** The dock is the one selection bar (desk and phone): it follows the selection. */
function positionCardActionBar(): void {
  dock?.sync();
}

function buildRenderState(
  visibleCards?: Card[],
  visibleBoxes?: Box[],
  visibleWires?: Wire[],
) {
  const draftWire =
    activeDrag && activeDrag.kind === "wire"
      ? {
          x1: activeDrag.x1,
          y1: activeDrag.y1,
          x2: activeDrag.x2,
          y2: activeDrag.y2,
          fromSide: activeDrag.fromSide,
          toSide: wireTargetSide ?? undefined,
        }
      : pendingStudioWire && studioOpen && studioIsNewDraft
        ? {
            x1: pendingStudioWire.anchorX,
            y1: pendingStudioWire.anchorY,
            x2: pendingStudioWire.dropX,
            y2: pendingStudioWire.dropY,
            fromSide: pendingStudioWire.fromSide,
            toSide: pendingStudioWire.toSide,
          }
        : null;

  return {
    snapshot,
    activeHarnesses: activeHarnesses(),
    zoom: camera.zoom,
    selectedCardIds,
    selectedBoxId,
    selectedWireId,
    focusedCardId,
    editingCardId: studioOpen ? studioCardId : null,
    dropTargetBoxId,
    wireSourceId:
      activeDrag?.kind === "wire"
        ? activeDrag.fromId
        : pendingStudioWire && studioOpen && studioIsNewDraft
          ? pendingStudioWire.fromId
          : tapWireFromId,
    wireSourceSide:
      activeDrag?.kind === "wire"
        ? activeDrag.fromSide
        : pendingStudioWire && studioOpen && studioIsNewDraft
          ? pendingStudioWire.fromSide
          : (tapWireFromSide ?? null),
    wireTargetCardId,
    wireTargetSide,
    fileDropCardId,
    expandedResultIds,
    playingVideoCardIds,
    embedRestrictedVideoIds,
    pdfQuoteOpenCardIds,
    canMessage: transport.canMessage,
    needsInstall: __SITE__ && !viewing,
    draftWire,
    measuredCardHeights,
    chatDrafts,
    spatialIndex,
    visibleCards,
    visibleBoxes,
    visibleWires,
  };
}

function getViewportWorldBounds(overscanPx = 420): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const w = viewport.clientWidth || viewportWidth || window.innerWidth || 1280;
  const h = viewport.clientHeight || viewportHeight || window.innerHeight || 800;
  viewportWidth = w;
  viewportHeight = h;
  return {
    minX: (-overscanPx - camera.x) / camera.zoom,
    minY: (-overscanPx - camera.y) / camera.zoom,
    maxX: (w + overscanPx - camera.x) / camera.zoom,
    maxY: (h + overscanPx - camera.y) / camera.zoom,
  };
}

let lastRenderedInkSig = "";
let lastInk: FieldStroke[] | undefined;

/** Fields up to this many Tinks are kept whole on the board (see syncViewportDomOrMacro). */
const WHOLE_FIELD_MAX = 120;

function syncViewportDomOrMacro(): void {
  lastCulledCam = { x: camera.x, y: camera.y, zoom: camera.zoom, lod: zoomLodFor(camera.zoom) };
  // Snapshot chat transcript scroll positions and sticky-bottom state before incremental DOM diff
  const mountedTranscripts = cardLayer.querySelectorAll<HTMLElement>("[data-chat-transcript]");
  mountedTranscripts.forEach((el) => {
    const cid = el.dataset.chatTranscript;
    if (!cid) return;
    chatScrollTops.set(cid, el.scrollTop);
    if (el.scrollHeight > el.clientHeight + 2) {
      const atBottom = el.scrollHeight - el.clientHeight - el.scrollTop <= 28;
      if (chatPinnedBottom.has(cid)) chatPinnedBottom.set(cid, atBottom);
      else chatPinnedBottom.set(cid, true);
    } else if (!chatPinnedBottom.has(cid)) {
      chatPinnedBottom.set(cid, true);
    }
  });

  const activeEl = document.activeElement as HTMLTextAreaElement | null;
  const focusedChatComposerId =
    activeEl?.matches?.("textarea[data-chat-composer]") ? activeEl.dataset.chatComposer || null : null;
  const composerSelStart = focusedChatComposerId && activeEl ? activeEl.selectionStart : null;
  const composerSelEnd = focusedChatComposerId && activeEl ? activeEl.selectionEnd : null;

  // A Field of ordinary size is simply all there: nothing is built or thrown away as you move, so
  // moving costs nothing. Only a crowd is drawn by what is in view.
  const far = 1e9;
  const vb = spatialIndex.cardById.size <= WHOLE_FIELD_MAX ? { minX: -far, minY: -far, maxX: far, maxY: far } : getViewportWorldBounds(420);
  const q = spatialIndex.queryViewport(vb.minX, vb.minY, vb.maxX, vb.maxY);
  lastVisibleCardCount = q.cards.length;

  const draftWire =
    activeDrag && activeDrag.kind === "wire"
      ? { x1: activeDrag.x1, y1: activeDrag.y1, x2: activeDrag.x2, y2: activeDrag.y2 }
      : null;

  // The small pictures are for crowds. How far out you are does not matter: a Field of thirty Tinks
  // stays real at any zoom, so looking at the whole board never swaps it for a drawing of itself.
  // Leaving takes fewer than entering, so the edge of a crowd does not flicker between the two.
  wireLayer.classList.toggle("all", readPref(labelsKey()) === "1");
  isMacroMode =
    Boolean(macroRenderer) &&
    (q.cards.length > (isMacroMode ? 200 : 260) || q.wires.length > (isMacroMode ? 260 : 320));

  if (isMacroMode && macroRenderer) {
    const promotedIds = new Set<string>(selectedCardIds);
    if (focusedCardId) promotedIds.add(focusedCardId);
    const promotedCards: Card[] = [];
    for (const id of promotedIds) {
      if (spatialIndex.collapsedBoxOfCard(id)) continue;
      const c = cardOf(id);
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
    if (inkLayer && lastRenderedInkSig !== "macro") {
      inkLayer.innerHTML = "";
      lastRenderedInkSig = "macro";
    }
  } else {
    if (macroRenderer) macroRenderer.show(false);

    const detailCardMap = new Map<string, Card>();
    for (let i = 0; i < q.cards.length; i++) detailCardMap.set(q.cards[i].id, q.cards[i]);
    for (const id of selectedCardIds) {
      if (spatialIndex.collapsedBoxOfCard(id)) continue;
      const c = cardOf(id);
      if (c) detailCardMap.set(id, c);
    }
    if (focusedCardId && !spatialIndex.collapsedBoxOfCard(focusedCardId)) {
      const c = cardOf(focusedCardId);
      if (c) detailCardMap.set(focusedCardId, c);
    }
    if (snapshot.activeDispatches && snapshot.activeDispatches.length > 0) {
      for (const id of snapshot.activeDispatches) {
        if (spatialIndex.collapsedBoxOfCard(id)) continue;
        const c = cardOf(id);
        if (c && snapshot.parsed[id]?.kind === "chat") detailCardMap.set(id, c);
      }
    }

    const visibleCards = Array.from(detailCardMap.values());
    const state = buildRenderState(visibleCards, q.boxes, q.wires);
    renderBoxes(boxLayer, state, renderHandlers);
    renderCards(cardLayer, state, renderHandlers);
    renderWires(wireLayer, state, renderHandlers);
    if (inkLayer) {
      const strokes = snapshot.doc.strokes;
      const draftStroke = activeDrag?.kind === "draw_ink" ? activeDrag.stroke : null;
      const erasingIds = activeDrag?.kind === "erase_ink" ? activeDrag.erasedIds : undefined;
      const inkSig = `${strokes?.length ?? 0}:${strokes?.[0]?.id ?? ""}:${strokes?.[strokes.length - 1]?.id ?? ""}:${draftStroke ? draftStroke.pts.length : 0}:${erasingIds ? erasingIds.size : 0}`;
      // A new list (Undo, a change from elsewhere, a move) draws again too, not only a new count.
      if (inkSig !== lastRenderedInkSig || strokes !== lastInk) {
        lastRenderedInkSig = inkSig;
        lastInk = strokes;
        renderFieldInkLayer(inkLayer, strokes, draftStroke, erasingIds);
        drawInkSel();
      }
    }
  }

  // Stick chat transcripts to bottom (most recent activity) unless the user scrolled up to read earlier messages
  for (const tr of Array.from(cardLayer.querySelectorAll<HTMLElement>("[data-chat-transcript]"))) {
    const cid = tr.dataset.chatTranscript;
    if (!cid) continue;
    const pinned = chatPinnedBottom.get(cid) ?? true;
    if (pinned) {
      tr.scrollTop = tr.scrollHeight;
      chatScrollTops.set(cid, tr.scrollTop);
      chatPinnedBottom.set(cid, true);
    } else if (chatScrollTops.has(cid)) {
      tr.scrollTop = chatScrollTops.get(cid)!;
    }
  }

  // Restore active chat composer focus & cursor across SSE re-renders
  if (focusedChatComposerId) {
    const ta = cardLayer.querySelector<HTMLTextAreaElement>(
      `textarea[data-chat-composer="${cssEsc(focusedChatComposerId)}"]`,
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
  flushDragTranslates();
  applyBackdrop();
  updateFieldButton();
  syncViewportDomOrMacro();
  syncFocusedPortDom();
  lastRenderedCanvasSig = computeCanvasRenderSig(snapshot);
  updateHudActions();
  positionCardActionBar();
  if (selectedWireId) {
    const activeWire = wireOf(selectedWireId);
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
      `[data-card-id="${cssEsc(focusedCardId)}"] .term-focus-input`,
    );
    if (input && document.activeElement !== input) {
      input.focus({ preventScroll: true });
    }
  }
}

// ---- Style: one sheet for how a Tink looks, the same from the editor, a selected Tink and its ⋯ ----
function sameTextStyle(a: TextStyle | undefined, b: TextStyle | undefined): boolean {
  return JSON.stringify(cleanTextStyle(a) ?? null) === JSON.stringify(cleanTextStyle(b) ?? null);
}

function applyCardTextStyleChange(card: Card, next: TextStyle | undefined): void {
  const nextMeta: Card["meta"] = { ...(card.meta ?? {}) };
  if (next) nextMeta.textStyle = next;
  else delete nextMeta.textStyle;
  card.meta = nextMeta;
  saveLocalCache(snapshot);
  renderAll();
  const mountedEl = getMountedCardEl(card.id);
  if (mountedEl && mountedEl.offsetHeight > 0) {
    measuredCardHeights.set(card.id, mountedEl.offsetHeight);
    spatialIndex.updateCardPosition(card, mountedEl.offsetHeight);
    renderWires(wireLayer, buildRenderState(), renderHandlers);
    positionCardActionBar();
  }
  void transport
    .sync(
      withClientRev({
        action: "put_card",
        field: currentField,
        card: {
          id: card.id,
          text: card.text,
          color: card.color,
          x: card.x,
          y: card.y,
          meta: { textStyle: next },
        },
      }),
    )
    .catch(toastErr);
}

function setStudioTs(next: TextStyle | undefined): void {
  studioTextStyle = next;
  if (studioCardId) {
    const c = cardOf(studioCardId);
    if (c) {
      const m = { ...(c.meta ?? {}) };
      if (next) m.textStyle = next;
      else delete m.textStyle;
      c.meta = m;
      renderAll();
    }
  }
  drawStyle();
}

const styleSheet = h("div", { id: "style-sheet", role: "dialog", "aria-label": "Style", hidden: "" });
document.body.append(styleSheet);
let styleSrc: StyleSrc | null = null;
let styleAt: HTMLElement | null = null;
/** The sheet's rows (style-sheet.ts, a rare part), drawn again after each change while it is open. */
const styleHere: StyleHere = {
  sheet: styleSheet,
  src: () => styleSrc,
  close: (refocus) => closeStyle(refocus),
  redraw: () => drawStyle(),
  targets: () => [
    ...allFields().filter((f) => f !== currentField).slice(0, 30).map((f): [string, string] => [`[[field:${f}]]`, `Thought ${faceById(f).words}`]),
    ...snapshot.doc.cards.filter((c) => c.id !== studioCardId).slice(0, 60).map((c): [string, string] => [`[[tink:${c.id}]]`, `Tink ${c.text.split("\n")[0]!.slice(0, 40)}`]),
  ],
};
function drawStyle(): void {
  if (styleSrc && rareNow) rareNow.drawStyle(styleHere);
}

/** Opens the sheet (a press on the same button again shuts it): a bottom sheet on a phone, a popover by its button on a desk. */
function openStyle(src: StyleSrc, at: HTMLElement | null): void {
  if (styleSrc && at && styleAt === at) return closeStyle(true);
  void rare().then(() => showStyle(src, at), () => {});
}
function showStyle(src: StyleSrc, at: HTMLElement | null): void {
  closeStyle(false);
  styleSrc = src;
  styleAt = at;
  at?.setAttribute("aria-expanded", "true");
  styleSheet.hidden = false;
  drawStyle();
  const phone = Boolean(dock?.on());
  styleSheet.classList.toggle("sheet", phone);
  styleSheet.style.cssText = "";
  if (!phone) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const r = at?.getBoundingClientRect() ?? { left: vw / 2 - 160, top: vh / 3, bottom: vh / 3 };
    const w = styleSheet.offsetWidth, hh = styleSheet.offsetHeight;
    // From the editor: beside it (right, else left) wherever there is room, else under or over it, so its text box stays in sight.
    const ed = studioOpen ? studioPopover.getBoundingClientRect() : null;
    const x = ed && (ed.right + 8 + w <= vw - 8 ? ed.right + 8 : ed.left - 8 - w >= 8 ? ed.left - 8 - w : null);
    const b = ed ?? r;
    styleSheet.style.left = `${x ?? clamp(r.left, 8, vw - w - 8)}px`;
    styleSheet.style.top = `${x != null ? clamp(b.top, 8, vh - hh - 8) : b.bottom + 6 + hh <= vh - 8 ? b.bottom + 6 : Math.max(8, b.top - 6 - hh)}px`;
  }
  // The keyboard goes down while the sheet is open; the first control has the focus.
  styleSheet.querySelector<HTMLElement>(".ts-row button")?.focus({ preventScroll: true });
}

function closeStyle(refocus: boolean): void {
  if (!styleSrc) return;
  const back = styleSrc.back ?? styleAt;
  styleSrc = null;
  styleSheet.hidden = true;
  styleAt?.setAttribute("aria-expanded", "false");
  styleAt = null;
  if (refocus) back?.focus({ preventScroll: true });
}
styleSheet.addEventListener("keydown", (e) => {
  // Keys here are the sheet's: none of them reaches the Field (Delete would take the Tink away).
  e.stopPropagation();
  if (e.key === "Escape") closeStyle(true);
});
document.addEventListener("pointerdown", (e) => {
  const t = e.target as Node;
  if (styleSrc && !styleSheet.contains(t) && !styleAt?.contains(t)) closeStyle(false);
}, true);

const editorStyle: StyleSrc = {
  ts: () => studioTextStyle,
  setTs: setStudioTs,
  color: () => studioColor,
  paint(c) {
    studioColor = c;
    const card = studioCardId ? cardOf(studioCardId) : undefined;
    if (card) {
      card.color = c;
      renderAll();
    }
  },
  button() {
    if (!parseButton(studioTextarea.value)) return null;
    const lines = studioTextarea.value.split("\n");
    return {
      link: (lines.slice(1).find((l) => l.trim()) ?? "").trim(),
      setLink(v) {
        studioTextarea.value = v ? `${lines[0]}\n${v}` : lines[0]!;
        onStudioTextChanged();
      },
    };
  },
  back: studioTextarea,
};
const studioStyleBtn = h("button", { type: "button", class: "btn", id: "studio-style", text: "Style", "aria-haspopup": "dialog", "aria-expanded": "false" });
$id("studio-cancel")?.before(studioStyleBtn);
studioStyleBtn.addEventListener("click", () => openStyle(editorStyle, studioStyleBtn));

/** A Tink on the Field: each choice is saved at once. */
function cardStyle(id: string, back: HTMLElement | null): StyleSrc {
  const card = () => cardOf(id);
  const parsed = snapshot.parsed[id];
  const c0 = card();
  return {
    ts: () => card()?.meta?.textStyle,
    setTs(next) {
      const c = card();
      if (c) applyCardTextStyleChange(c, next);
      drawStyle();
    },
    color: () => card()?.color || "paper",
    paint(k) {
      const c = card();
      if (c) paintCards([c], k);
    },
    button: () => (parseButton(card()?.text ?? "") ? { link: "" } : null),
    plain: Boolean(c0 && (isFramelessImageTink(c0, parsed) || parsed?.kind === "shell")),
    back,
  };
}

function positionPopover(el: HTMLElement, anchorX: number, anchorY: number): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = el.offsetWidth || 350;
  const h = el.offsetHeight || 235;
  const left = Math.max(12, Math.min(vw - w - 12, anchorX));
  const top = Math.max(58, Math.min(vh - h - 12, anchorY));
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

/** The AI harnesses offered by the editor: on tinking.app, only what the connected computer actually has. */
function activeHarnesses() {
  if (__SITE__ && LIVE) {
    const ai = liveInfo.role === "member" ? (liveInfo.myRunner?.ai ?? liveInfo.runner?.ai) : liveInfo.runner?.ai;
    if (!ai?.length) return [];
    return ai.map((h) => ({
      id: h.id,
      aliases: [],
      name: h.name,
      available: true,
      binaryPath: null,
      defaultModel: h.defaultModel,
      models: h.models,
      efforts: h.efforts ?? [],
      defaultEffort: h.defaultEffort ?? null,
    }));
  }
  return snapshot.harnesses ?? [];
}

function syncStudioAgentBar(): void {
  if (!studioAgentBar || !studioHarnessSelect || !studioModelSelect || !studioEffortSelect) return;
  const harnesses = activeHarnesses();
  if (!harnesses || harnesses.length === 0) {
    studioAgentBar.classList.add("hidden");
    return;
  }
  const parsed = parseAgentHeaderLine(studioTextarea.value, harnesses, snapshot.doc.defaults);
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
    snapshot.doc.defaults,
  );
  if (studioModeSelect) studioModeSelect.value = parsed.mode || "plan";
  if (studioCwdInput && document.activeElement !== studioCwdInput) studioCwdInput.value = parsed.cwd || "";
}

/** Where the editor sat before a keyboard lifted it. */
let studioRestTop: string | null = null;
let studioWatch: { destroy(): void } | null = null;
let escAt = -1e9;
addEventListener("keydown", (e) => e.key === "Escape" && (escAt = e.timeStamp), true);
/** Back closes the editor as Escape does. Escape itself is answered by whatever has it (a sheet, a menu): then
 *  the watcher, which hears it too, is made again. */
function watchStudio(): void {
  const W = (window as { CloseWatcher?: new () => { destroy(): void; onclose: (() => void) | null } }).CloseWatcher;
  if (W) (studioWatch = new W()).onclose = () => (performance.now() - escAt < 500 ? watchStudio() : closeStudio(false));
}
/** The height the slash menu needs to show its first n rows whole: sizes only, never where it is scrolled. */
function menuRowsHeight(menu: HTMLElement, n: number): number {
  const rows = [...menu.children].slice(0, n) as HTMLElement[];
  const cs = getComputedStyle(menu);
  const px = (v: string) => parseFloat(v) || 0;
  return (
    rows.reduce((sum, r) => sum + r.offsetHeight, 0) +
    px(cs.rowGap) * Math.max(0, rows.length - 1) +
    px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth)
  );
}

/** Where a row lies in the menu's content (0 is its top, whatever the menu is scrolled to). */
function rowTop(menu: HTMLElement, row: HTMLElement): number {
  return row.getBoundingClientRect().top - menu.getBoundingClientRect().top - menu.clientTop + menu.scrollTop;
}
/** Whether a row lies whole inside the menu's seen part. */
function rowSeen(menu: HTMLElement, row: HTMLElement): boolean {
  const top = rowTop(menu, row);
  return top >= menu.scrollTop - 1 && top + row.offsetHeight <= menu.scrollTop + menu.clientHeight + 1;
}
/** The menu's place as a person left it: at its end, or the first row seen (even in part), and whether
 *  its chosen row was seen. Read when it scrolls, before a keyboard's new height changes its size. */
type MenuPlace = { end: boolean; first: HTMLElement | undefined; active: HTMLElement | null; activeSeen: boolean };
let menuPlace: MenuPlace | null = null;
function readMenuPlace(menu: HTMLElement): MenuPlace {
  const active = menu.querySelector<HTMLElement>(".slash-row.active");
  return {
    end: menu.scrollTop > 0 && menu.scrollTop >= menu.scrollHeight - menu.clientHeight - 1,
    first: ([...menu.children] as HTMLElement[]).find((r) => rowTop(menu, r) + r.offsetHeight > menu.scrollTop + 1),
    active,
    activeSeen: Boolean(active && rowSeen(menu, active)),
  };
}

/** With a keyboard open, the editor fits what is seen: the text box gives way first (to one line), then
 *  the slash menu (to two rows); past that the editor scrolls, Save held at its foot. When one line,
 *  two rows and Save cannot stand one above the other and the window is 480 px wide or more, the menu
 *  goes beside the text. Sizes decide (the seen height, a line of text, menu rows, Save), never where
 *  anything is scrolled; a refit keeps the menu's place and its chosen row in view. */
/** A phone's new Tink: the editor is the whole seen part (template.html .new-tink). */
const composerFull = () => studioIsNewDraft && Boolean(dock?.on());
function fitStudio(): void {
  const pop = studioPopover;
  const ta = studioTextarea;
  const menu = slashEl;
  // The menu's place: at its end, or its first row seen comes back whole at its top.
  const place = menu ? (menuPlace ?? readMenuPlace(menu)) : null;
  pop.classList.remove("tight", "tight-wide");
  ta.style.height = "";
  const room = (window.visualViewport?.height ?? window.innerHeight) - 16 - (dock?.below() ?? 0);
  const keepMenu = () => {
    if (!menu || !place) return;
    const { active } = place;
    if (place.end) menu.scrollTop = menu.scrollHeight;
    else if (place.first?.isConnected) menu.scrollTop = rowTop(menu, place.first) - (parseFloat(getComputedStyle(menu).paddingTop) || 0);
    if (active?.isConnected && place.activeSeen && !rowSeen(menu, active)) {
      const top = rowTop(menu, active);
      menu.scrollTop = top < menu.scrollTop ? top : top + active.offsetHeight - menu.clientHeight;
    }
  };
  // A phone's new Tink fills the seen part (template.html .new-tink): the text box gives way to the menu
  // (to one line); when two rows still do not fit under it and the window is 480 px wide or more, the menu
  // goes beside the text. Sizes decide, as below.
  if (composerFull()) {
    pop.classList.toggle("keyboard", keysUp);
    if (menu && window.innerWidth >= 480 && menu.clientHeight < menuRowsHeight(menu, 2) - 1) pop.classList.add("tight-wide");
    return keepMenu();
  }
  if (kbHidden() === 0) return keepMenu();
  // Tight when the editor does not fit, or the menu is given less than its first three rows.
  const menuShort = Boolean(menu && menu.offsetHeight < menuRowsHeight(menu, 3) - 1);
  if (pop.scrollHeight <= room && !menuShort) return keepMenu();
  // Tight (template.html): the text box shrinks first, to one line, then the menu, to two rows.
  pop.classList.add("tight");
  if (menu && window.innerWidth >= 480) {
    // Stacked, the editor needs everything but the text box and the menu, one line of text and two rows.
    const line = parseFloat(getComputedStyle(ta).minHeight) || 0;
    const stacked = pop.scrollHeight + (pop.offsetHeight - pop.clientHeight) - ta.offsetHeight + line - menu.offsetHeight + menuRowsHeight(menu, 2);
    pop.classList.toggle("tight-wide", stacked > room + 1);
  }
  const over = pop.scrollHeight - room;
  if (over > 0) ta.style.height = `${ta.offsetHeight - over}px`;
  if (pop.scrollHeight > room) pop.scrollTop = ta.offsetTop - 6;
  keepMenu();
}

function clampStudio(): void {
  if (!studioOpen) return;
  // A phone's kinds row stands aside while the slash menu is open: the editor gets its room.
  dock?.sync();
  fitStudio();
  if (composerFull()) return;
  const kb = kbHidden();
  if (kb > 0) studioRestTop ??= studioPopover.style.top;
  else if (studioRestTop !== null) {
    studioPopover.style.top = studioRestTop;
    studioRestTop = null;
  }
  const r = studioPopover.getBoundingClientRect();
  const floor = layH - 8 - kb - (dock?.below() ?? 0);
  if (kb > 0 || r.bottom > floor) studioPopover.style.top = `${Math.max((window.visualViewport?.offsetTop ?? 0) + 8, floor - r.height)}px`;
}

// ---- Drafts: Esc or Cancel never loses what was typed ----
const DRAFTS_KEY = "tinking:drafts";
const drafts = new Map<string, string>(
  (() => {
    try {
      return Object.entries(JSON.parse(sessionStorage.getItem(DRAFTS_KEY) || "{}") as Record<string, string>);
    } catch {
      return [];
    }
  })(),
);
function draftKey(cardId: string | null): string {
  return `${currentField}:${cardId ?? "new"}`;
}
function storeDraft(key: string, text: string | null): void {
  if ((__SITE__ && viewing)) return;
  if (text === null) drafts.delete(key);
  else drafts.set(key, text);
  try {
    sessionStorage.setItem(DRAFTS_KEY, JSON.stringify(Object.fromEntries(drafts)));
  } catch {
    // Storage unavailable: drafts still live in memory
  }
}

let draftStrip: HTMLElement | null = null;
function showDraftStrip(on: boolean): void {
  draftStrip?.remove();
  draftStrip = null;
  if (!on) return;
  const discard = h("button", { type: "button", class: "link-btn", text: "Discard" });
  discard.addEventListener("click", () => {
    storeDraft(draftKey(studioCardId), null);
    studioTextarea.value = studioOrigText;
    showDraftStrip(false);
    onStudioTextChanged();
    studioTextarea.focus();
  });
  draftStrip = h("div", { class: "draft-strip", role: "status" }, "Draft restored · ", discard);
  studioTextarea.before(draftStrip);
}

// ---- Editor hint line: says what will happen, live ----
let pendingContextIds: string[] = [];

function draftScope(text: string): { scope: CardScope; wiredIn: number } {
  const id = studioCardId;
  let wiredIn = 0;
  let contextIn = 0;
  const extraDirectFromIds: string[] = [];
  const draftKind = matchCommand(text.trimStart().split("\n")[0] || "")?.command?.kind;
  if (id) {
    for (const w of spatialIndex.getIncidentWires(id)) {
      if (w.toId !== id) continue;
      wiredIn++;
      if (w.kind === "context") contextIn++;
    }
  } else if (studioIsNewDraft && pendingStudioWire) {
    wiredIn = 1;
    const fromBox = spatialIndex.boxById.has(pendingStudioWire.fromId);
    const fromKind = !fromBox ? snapshot.parsed[pendingStudioWire.fromId]?.kind : undefined;
    if (fromBox || ((draftKind === "agent" || draftKind === "chat") && (!fromKind || fromKind === "idea"))) {
      contextIn = 1;
      extraDirectFromIds.push(pendingStudioWire.fromId);
    }
  } else if (studioIsNewDraft && pendingContextIds.length > 0 && draftKind === "agent") {
    wiredIn = pendingContextIds.length;
    contextIn = pendingContextIds.length;
    extraDirectFromIds.push(...pendingContextIds);
  }
  const transitiveCount =
    contextIn > 0
      ? collectWiredSubgraph(snapshot.doc, id || "__draft__", {
          kindOf: (c) => snapshot.parsed[c.id]?.kind ?? parseCard(c.text).kind,
          ...(extraDirectFromIds.length ? { extraDirectFromIds } : {}),
        }).hits.length
      : wiredIn;
  if (transitiveCount > 0) wiredIn = transitiveCount;
  const card = id ? cardOf(id) : null;
  const boxId =
    card?.boxId ??
    (studioIsNewDraft
      ? findContainingBox(studioDraftPos.x + studioDraftPos.w / 2, studioDraftPos.y + studioDraftPos.h / 2)?.id
      : undefined) ??
    null;
  const sees = lineOptions(text.trimStart().split("\n")[0] || "").sees as ScopeMode | undefined;
  const mode: ScopeMode =
    sees === "none" || sees === "wired" || sees === "box" || sees === "field"
      ? sees
      : contextIn > 0
        ? "wired"
        : boxId
          ? "box"
          : "none";
  const others = (n: number) => Math.max(0, n - (id ? 1 : 0));
  const count =
    mode === "none"
      ? 0
      : mode === "wired"
        ? wiredIn
        : mode === "box"
          ? boxId
            ? others(spatialIndex.membersByBoxId.get(boxId)?.size ?? 0)
            : 0
          : others(spatialIndex.cardById.size);
  return { scope: { mode, count, boxId: boxId ?? undefined }, wiredIn };
}

function syncStudioScopeBar(scope: CardScope | undefined, wiredIn: number): void {
  if (!studioScopeBar) return;
  if (!scope) {
    studioScopeBar.classList.add("hidden");
    return;
  }
  const card = studioCardId ? cardOf(studioCardId) : undefined;
  const boxId = scope.boxId ?? null;
  const others = (n: number) => Math.max(0, n - (card ? 1 : 0));
  const fieldCount = others(spatialIndex.cardById.size);
  const boxCount = boxId ? others(spatialIndex.membersByBoxId.get(boxId)?.size ?? 0) : 0;

  const opts: Array<{ mode: ScopeMode; label: string; title: string }> = [
    { mode: "none", label: "Nothing else", title: "AI sees only this prompt" },
    ...(wiredIn > 0 || scope.mode === "wired"
      ? [{ mode: "wired" as ScopeMode, label: `Wired (${wiredIn})`, title: "AI sees Tinks wired into this one and their connected chain" }]
      : []),
    ...(boxId
      ? [{ mode: "box" as ScopeMode, label: `This box (${boxCount})`, title: "AI sees other Tinks in this box" }]
      : []),
    { mode: "field", label: `Everything (${fieldCount})`, title: "AI sees every Tink on this Thought ([all])" },
  ];

  studioScopeBar.classList.remove("hidden");
  studioScopeBar.replaceChildren(
    h("span", { class: "studio-scope-lbl", text: "Sees:" }),
    ...opts.map((o) => {
      const btn = h("button", {
        type: "button",
        class: `studio-scope-pill${o.mode === scope.mode ? " active" : ""}`,
        "aria-pressed": String(o.mode === scope.mode),
        title: o.title,
        text: o.label,
      });
      btn.addEventListener("pointerdown", (e) => e.preventDefault());
      btn.addEventListener("click", () => {
        const next = rewriteAgentHeaderLine(studioTextarea.value, { sees: o.mode }, activeHarnesses());
        if (next !== studioTextarea.value) {
          studioTextarea.value = next;
          onStudioTextChanged();
        }
        studioTextarea.focus();
      });
      return btn;
    }),
  );
}

function refreshStudioHint(): void {
  const text = studioTextarea.value;
  const { scope, wiredIn } = draftScope(text);
  syncStudioScopeBar(scope, wiredIn);
  const hint = editorHint(text, {
    harnesses: activeHarnesses(),
    defaults: snapshot.doc.defaults,
    scope,
    wiredIn,
  });
  studioHint.textContent = hint.text;
  if (hint.suggestion) {
    const word = hint.suggestion;
    const fix = h("button", { type: "button", class: "link-btn", text: `Did you mean /${word}?` });
    fix.addEventListener("pointerdown", (e) => e.preventDefault());
    fix.addEventListener("click", () => {
      studioTextarea.value = studioTextarea.value.replace(/^(\s*)\/[a-zA-Z0-9_-]+/, `$1/${word}`);
      const end = studioTextarea.value.indexOf(word) + word.length;
      studioTextarea.setSelectionRange(end, end);
      onStudioTextChanged();
    });
    studioHint.append(" ", fix);
  }
  // An empty editor says nothing, but keeps the line, so it opens at the size it always had.
  studioHint.classList.toggle("hidden", !hint.text && !!text.trim());
}

function onStudioTextChanged(): void {
  // A button's rows follow its first word.
  if (styleSrc === editorStyle) drawStyle();
  refreshStudioHint();
  refreshSlash();
  syncStudioAgentBar();
}

// ---- Slash menu: only while the caret is in a first-line /word ----
let slashEl: HTMLElement | null = null;
let slashItems: CommandInfo[] = [];
let slashIndex = 0;
let slashTyped: string | null = null;

function slashWordAtCaret(): { typed: string; end: number } | null {
  const v = studioTextarea.value;
  const caret = studioTextarea.selectionStart;
  if (studioTextarea.selectionEnd !== caret) return null;
  const m = v.match(/^\/([a-zA-Z0-9_-]*)/);
  if (!m || caret < 1 || caret > m[0].length) return null;
  return { typed: m[1], end: m[0].length };
}

function closeSlash(): void {
  if (!slashEl) return;
  slashEl.remove();
  slashEl = null;
  menuPlace = null;
  slashItems = [];
  slashTyped = null;
  clampStudio();
}

function refreshSlash(): void {
  const at = studioOpen ? slashWordAtCaret() : null;
  const items = at ? filterCommands(at.typed) : [];
  if (!at || items.length === 0) {
    closeSlash();
    return;
  }
  if (at.typed !== slashTyped) slashIndex = 0;
  slashTyped = at.typed;
  slashItems = items;
  slashIndex = Math.min(slashIndex, items.length - 1);
  if (!slashEl) {
    // It scrolls, so the keyboard can reach it too (arrows from the text box move its choice).
    slashEl = h("div", { class: "slash-menu", role: "listbox", "aria-label": "Commands", tabindex: "0" });
    slashEl.addEventListener("pointerdown", (e) => e.preventDefault());
    slashEl.addEventListener("scroll", (e) => (menuPlace = readMenuPlace(e.currentTarget as HTMLElement)), { passive: true });
    slashEl.addEventListener("click", (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
      if (row) insertCommand(slashItems[Number(row.dataset.i)]);
    });
    studioTextarea.after(slashEl);
  }
  // New rows: the place is read afresh from them.
  menuPlace = null;
  slashEl.replaceChildren(
    ...items.map((c, i) =>
      h(
        "div",
        {
          class: `slash-row${i === slashIndex ? " active" : ""}`,
          role: "option",
          "aria-selected": String(i === slashIndex),
          "data-i": String(i),
        },
        h("span", { class: "slash-name", text: c.name === "?" ? "?" : `/${c.name}` }),
        h("span", { class: "slash-sum", text: c.summary }),
        h("span", { class: "slash-ex", text: c.example }),
      ),
    ),
  );
  slashEl.querySelector<HTMLElement>(".slash-row.active")?.scrollIntoView({ block: "nearest" });
  clampStudio();
}

function insertCommand(c: CommandInfo | undefined): void {
  if (!c) return;
  const at = slashWordAtCaret();
  const v = studioTextarea.value;
  const rest = at ? v.slice(at.end) : v.replace(/^\/[a-zA-Z0-9_-]*/, "");
  let text: string;
  let caret: number;
  if (!rest.trim()) {
    ({ text, caret } = startOf(c.skeleton));
  } else {
    const name = c.name === "?" ? "?" : `/${c.name}`;
    text = name + (/^\s/.test(rest) ? "" : " ") + rest;
    caret = name.length + 1;
  }
  studioTextarea.value = text;
  studioTextarea.setSelectionRange(caret, caret);
  closeSlash();
  onStudioTextChanged();
  studioTextarea.focus();
}

function openStudioCommon(text: string, hasDraft: boolean): void {
  studioRestTop = null;
  studioTextarea.value = text;
  showDraftStrip(hasDraft);
  closeStyle(false);
  closeSlash();
  onStudioTextChanged();
  studioPopover.classList.add("open");
  studioPopover.classList.toggle("new-tink", studioIsNewDraft);
  positionCardActionBar();
  // A phone's editor opens under the top bar, where its keyboard never covers it: the browser has no reason
  // to scroll the page when the keyboard comes. Back closes it as Escape does, the words kept as a draft.
  if (dock?.on()) {
    studioPopover.style.top = `${($id("pill-top-left")?.getBoundingClientRect().bottom ?? 52) + 8}px`;
    watchStudio();
  }
  studioTextarea.focus({ preventScroll: true });
  studioTextarea.setSelectionRange(text.length, text.length);
  clampStudio();
}

function openStudioForExistingCard(card: Card): void {
  // Moderation: a Tink the service holds stays as it is (its words cannot bring it back into view).
  if (__SITE__ && liveInfo.held[card.id]) return void showToast(liveInfo.held[card.id]!);
  if (__SITE__ && LIVE && coarse() && /^\s*\/(?:data|table)\b/i.test(card.text)) return makeApi((m) => m.table(siteMake, card.id));
  closeWirePill();
  closePopover();
  studioOpen = true;
  studioCardId = card.id;
  studioIsNewDraft = false;
  studioPresetText = "";
  studioOrigText = card.text;
  studioOrigColor = card.color || "paper";
  studioColor = card.color || "paper";
  studioOrigTextStyle = card.meta?.textStyle ? { ...card.meta.textStyle } : undefined;
  studioTextStyle = card.meta?.textStyle ? { ...card.meta.textStyle } : undefined;
  pendingStudioWire = null;
  studioTextarea.placeholder = "Write a Tink…";
  studioDelete.classList.remove("hidden");
  const screenPos = worldToScreen(card.x + card.w + 14, card.y);
  positionPopover(studioPopover, screenPos.x, screenPos.y);
  const draft = drafts.get(draftKey(card.id));
  const restore = draft !== undefined && draft !== card.text;
  openStudioCommon(restore ? draft : card.text, restore);
}

/** The editor open was Create's (its Tink is brought whole into sight on a phone). */
let fromBar = false;
function openStudioForNewCard(
  worldX: number,
  worldY: number,
  presetText = "",
  isTerm = false,
  pendingWire: PendingStudioWire | null = null,
): void {
  fromBar = false;
  closeWirePill();
  closePopover();
  studioOpen = true;
  studioCardId = null;
  studioIsNewDraft = true;
  studioPresetText = presetText.trim();
  studioOrigText = presetText;
  studioOrigColor = "paper";
  studioOrigTextStyle = undefined;
  studioTextStyle = undefined;
  pendingStudioWire = pendingWire;
  pendingContextIds = pendingWire
    ? []
    : selectedCardIds.size > 0
      ? [...selectedCardIds].filter((id) => spatialIndex.cardById.has(id))
      : selectedBoxId && spatialIndex.boxById.has(selectedBoxId)
        ? [selectedBoxId]
        : [];
  studioTextarea.placeholder = pendingWire
    ? "Write connected Tink… (or /ai …)"
    : pendingContextIds.length > 0
      ? `Write a Tink… (/ai uses ${pendingContextIds.length} selected)`
      : "Write a Tink…";
  studioDraftPos = {
    x: Math.round(worldX),
    y: Math.round(worldY),
    w: isTerm ? DEFAULT_TERM_W : DEFAULT_CARD_W,
    h: isTerm ? DEFAULT_TERM_H : DEFAULT_CARD_H,
  };
  studioColor = "paper";
  studioDelete.classList.add("hidden");
  const anchorWorldX = pendingWire ? pendingWire.dropX : worldX;
  const anchorWorldY = pendingWire ? pendingWire.dropY : worldY;
  const screenPos = worldToScreen(anchorWorldX, anchorWorldY);
  positionPopover(studioPopover, screenPos.x, screenPos.y);
  const draft = presetText || pendingWire ? undefined : drafts.get(draftKey(null));
  openStudioCommon(draft ?? presetText, draft !== undefined);
  if (pendingWire) renderAll();
}

function consumeAwaitingAutoWire(cards: Card[]): void {
  if (!awaitingAutoWire) return;
  if (Date.now() > awaitingAutoWire.expiresAt) {
    awaitingAutoWire = null;
    return;
  }
  const created = cards.find((c) => !awaitingAutoWire!.beforeIds.has(c.id) && c.id !== awaitingAutoWire!.wire.fromId);
  if (!created) return;
  const w = awaitingAutoWire.wire;
  awaitingAutoWire = null;
  createOptimisticWire(w.fromId, created.id, w.fromSide, w.toSide);
}

/** A live Field: a change that comes out of an editor goes with the text the editor opened on (its base, live-engine.ts). */
function based<T extends object>(b: T, text: string): T {
  return __SITE__ && LIVE ? { ...b, baseText: text } : b;
}

function closeStudio(save: boolean, onlyIfDirty = false): void {
  if (!studioOpen) return;
  const text = studioTextarea.value;
  const trimmed = text.trim();
  const isNew = studioIsNewDraft;
  const preset = studioPresetText;
  const origText = studioOrigText;
  const origColor = studioOrigColor;
  const origTs = studioOrigTextStyle;
  const ts = studioTextStyle;
  const tsChanged = !sameTextStyle(ts, origTs);
  // A live Field cut off holds 500 changes: past that the editor stays open with the words. One that changed
  // nothing just closes, however it is saved, and sends nothing.
  if (__SITE__ && save && transport.engine?.full?.()) {
    if (isNew ? trimmed && trimmed !== preset : text !== origText || studioColor !== origColor || tsChanged) return showToast("Too many changes are waiting. Wait for the connection to come back.");
    onlyIfDirty = true;
  }
  const editId = studioCardId;
  const color = studioColor;
  const pos = { ...studioDraftPos };
  const wireToConnect = isNew ? pendingStudioWire : null;
  const contextIdsToConnect = isNew && !wireToConnect ? [...pendingContextIds] : [];
  pendingContextIds = [];
  const beforeCardIds = wireToConnect ? new Set(snapshot.doc.cards.map((c) => c.id)) : null;
  const key = draftKey(editId);

  // Saving a card emptied of text asks first; the editor stays open meanwhile.
  if (save && editId && !trimmed && origText.trim()) {
    void ask({
      title: "Delete this Tink?",
      message: "You emptied it. Saving an empty Tink deletes it.",
      ok: "Delete Tink",
      cancel: "Keep editing",
      danger: true,
    }).then((yes) => {
      if (!yes) {
        studioTextarea.focus();
        return;
      }
      storeDraft(key, null);
      shutStudio();
      selectedCardIds.delete(editId);
      optimisticRemoveCards([editId]);
      renderAll();
      void syncRev(based({ action: "delete_card", cardId: editId }, origText))
        .catch(toastErr);
    });
    return;
  }

  shutStudio();

  if (!save) {
    if (editId && (color !== origColor || tsChanged)) {
      const c = cardOf(editId);
      if (c) {
        c.color = origColor;
        const m = { ...(c.meta ?? {}) };
        if (origTs) m.textStyle = origTs;
        else delete m.textStyle;
        c.meta = m;
        renderAll();
      }
    }
    // Keep what was typed: reopening the card (or the next new card) restores it.
    const changed = isNew ? Boolean(trimmed) && trimmed !== preset : text !== origText;
    storeDraft(key, changed ? text : null);
    return;
  }
  storeDraft(key, null);

  // Discard empty or untouched preset new drafts cleanly (allow bare `/browser` so clicking Browser -> Save opens an empty browser Tink)
  if (isNew && (!trimmed || (preset && trimmed === preset && !/^\/browser$/i.test(trimmed)))) {
    return;
  }

  // Click-outside-Studio commits ONLY when dirty so unchanged cards don't re-dispatch!
  if (onlyIfDirty && !isNew && text === origText && color === origColor && !tsChanged) {
    return;
  }

  if (wireToConnect && beforeCardIds && !/^\/(?:sketch|draw|whiteboard)(?:\s.*)?$/i.test(trimmed)) {
    awaitingAutoWire = {
      beforeIds: beforeCardIds,
      wire: wireToConnect,
      expiresAt: Date.now() + 20_000,
    };
  }

  // ---- Interactive Rich Tink Slash Commands (/voice, /3d, /portal, /sketch, /pdf, /slides, /cite, /map, /math, /code, /social, /music, /web) ----
  const spotOpt = isNew ? { x: pos.x, y: pos.y } : undefined;
  const pickFileForSpot = (accept: string) =>
    chooseFiles((f) => void uploadFilesToCanvas(f, { cardId: editId, worldX: spotOpt?.x, worldY: spotOpt?.y }), accept);

  if (/^\/(?:voice|mic|record)\s*$/i.test(trimmed)) {
    recordVoice(editId, spotOpt);
    return;
  }
  if (/^\/(?:video|cam|camera)\s*$/i.test(trimmed)) {
    recordVideo(editId, spotOpt);
    return;
  }
  // A file kind saved blank: the device's own picker, for that kind of file.
  const fileCmd = /^\/(?:(audio)|(glb|stl|model)|(pdf|quote)|(slides|deck|pptx|docx))\s*$/i.exec(trimmed);
  if (fileCmd) return pickFileForSpot(["audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac", ".stl,.glb,.gltf,model/stl,model/gltf-binary,application/sla", ".pdf,application/pdf", ".pptx,.key,.docx,.pages"][fileCmd.findIndex((g, i) => i && g) - 1]!);
  if (/^\/(?:3d|tink3d)(?:\s+tink)?\s*$/i.test(trimmed)) {
    void drop3dTinkMascot(editId, spotOpt);
    return;
  }
  if (/^\/(?:portal|board|field|doorway)\s*$/i.test(trimmed)) {
    void createFieldPortalCard(spotOpt, editId);
    return;
  }
  if (/^\/(?:notes|applenotes|applenote|anote)\s*$/i.test(trimmed)) {
    openAppleNotesDialog(editId, spotOpt);
    return;
  }

  let effectiveText = text;
  let effectiveColor = color;
  let extraMeta: Card["meta"] | undefined = ts ? { textStyle: ts } : !isNew && tsChanged ? { textStyle: undefined } : undefined;
  let overrideW: number | undefined;
  let overrideH: number | undefined;

  const portalMatch = trimmed.match(/^\/(?:portal|board|field|doorway)\s+([^\r\n]+)(?:[\r\n]+([\s\S]*))?$/i);
  if (portalMatch) {
    const slug = slugifyPortalTarget(portalMatch[1].trim().replace(/^\[\[field:|\]\]$/g, ""));
    if (slug) {
      const rest = (portalMatch[2] || "").trim();
      effectiveText = rest ? `[[field:${slug}]]\n${rest}` : `[[field:${slug}]]`;
      if (isNew && effectiveColor === "paper") effectiveColor = "sage";
      overrideW = 260;
      overrideH = 340;
    }
  }

  if (/^\/(?:sketch|draw|whiteboard)(?:\s.*)?$/i.test(trimmed)) {
    setSketchDrawMode(true);
    showToast("Drawing");
    return;
  }

  const mathMatch = trimmed.match(/^\/(?:math|latex|eq)\s+([\s\S]+)$/i);
  if (mathMatch) {
    const expr = mathMatch[1].trim();
    effectiveText = expr.includes("$") ? expr : `$$\n${expr}\n$$`;
  }

  const codeCmdMatch = trimmed.match(/^\/(code|snippet|github|gh)(?:[ \t]+([^\r\n]*))?(?:[\r\n]+([\s\S]+))?$/i);
  if (codeCmdMatch) {
    const cmdWord = codeCmdMatch[1].toLowerCase();
    const arg1 = (codeCmdMatch[2] || "").trim();
    const restBody = (codeCmdMatch[3] || "").trimEnd();
    const ghSlugMatch = arg1.match(/^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:#(\d+))?$/);
    if ((cmdWord === "github" || cmdWord === "gh" || !restBody) && (ghSlugMatch || /github\.com\//i.test(arg1))) {
      const ghUrl = ghSlugMatch
        ? toHttps(
            ghSlugMatch[2]
              ? `github.com/${ghSlugMatch[1]}/issues/${ghSlugMatch[2]}`
              : `github.com/${ghSlugMatch[1]}`,
          )
        : ensureUrl(arg1);
      effectiveText = [ghUrl, restBody.trim()].filter(Boolean).join("\n");
    } else if (restBody && !restBody.trimStart().startsWith("```")) {
      const lang = arg1 || "ts";
      effectiveText = `\`\`\`${lang}\n${restBody}\n\`\`\``;
    } else if (arg1 && !restBody) {
      effectiveText = `\`\`\`ts\n${arg1}\n\`\`\``;
    }
  }

  const citeMatch = trimmed.match(/^\/(cite|paper|arxiv|doi|pubmed)\s+([^\r\n]+)(?:[\r\n]+([\s\S]*))?$/i);
  if (citeMatch) {
    const kindWord = citeMatch[1].toLowerCase();
    const rawId = citeMatch[2].trim();
    const rest = (citeMatch[3] || "").trim();
    let paperUrl = ensureUrl(rawId);
    const arxivClean = rawId.replace(/^arxiv:/i, "");
    const doiClean = rawId.replace(/^doi:/i, "");
    const pmidClean = rawId.replace(/^(?:pmid|pubmed):/i, "");
    if (/^\d{4}\.\d{4,5}(?:v\d+)?$/i.test(arxivClean) || (kindWord === "arxiv" && !/^https?:\/\//i.test(paperUrl))) {
      paperUrl = toHttps(`arxiv.org/abs/${arxivClean}`);
    } else if (/^10\.\d{4,9}\/\S+$/i.test(doiClean) || (kindWord === "doi" && !/^https?:\/\//i.test(paperUrl))) {
      paperUrl = toHttps(`doi.org/${doiClean}`);
    } else if (/^\d{5,10}$/.test(pmidClean) && (kindWord === "pubmed" || /^pmid:/i.test(rawId))) {
      paperUrl = toHttps(`pubmed.ncbi.nlm.nih.gov/${pmidClean}/`);
    }
    effectiveText = [paperUrl, rest].filter(Boolean).join("\n");
  }

  const mapMatch = trimmed.match(/^\/(?:map|location|place|geo)\s+([^\r\n]+)(?:[\r\n]+([\s\S]*))?$/i);
  const bareAddressMatch =
    !mapMatch &&
    !trimmed.startsWith("/") &&
    trimmed.match(
      /^(\d{1,6}\s+[A-Za-z0-9.\s]{2,42}\b(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court|Pl|Place|Pkwy|Parkway|Hwy|Highway|Cir|Circle|Ter|Terrace)\b[^\r\n,]*,\s*[A-Za-z0-9.,\s-]{2,60})$/i,
    );
  if (mapMatch) {
    const rawLoc = mapMatch[1].trim();
    const rest = (mapMatch[2] || "").trim();
    const maybeUrl = ensureUrl(rawLoc);
    if (/^https?:\/\//i.test(maybeUrl)) {
      effectiveText = [maybeUrl, rest].filter(Boolean).join("\n");
    } else if (/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?/.test(rawLoc)) {
      effectiveText = [`📍 ${rawLoc}`, rest].filter(Boolean).join("\n");
    } else {
      const osmSearch = toHttps(`www.openstreetmap.org/search?query=${encodeURIComponent(rawLoc)}`);
      effectiveText = [osmSearch, rest].filter(Boolean).join("\n");
    }
  } else if (bareAddressMatch) {
    const addr = bareAddressMatch[1].trim();
    effectiveText = `${addr}\n${toHttps(`www.openstreetmap.org/search?query=${encodeURIComponent(addr)}`)}`;
  }

  const urlSlashMatch = trimmed.match(
    /^\/(?:social|post|tweet|bsky|reddit|music|podcast|spotify|soundcloud|web|article|link|pdf|quote|slides|deck|pptx|docx|voice|audio)\s+([^\r\n]+)(?:[\r\n]+([\s\S]*))?$/i,
  );
  if (urlSlashMatch) {
    const firstArg = ensureUrl(urlSlashMatch[1]);
    const rest = (urlSlashMatch[2] || "").trim();
    effectiveText = [firstArg, rest].filter(Boolean).join("\n");
  }

  const appleNoteSlashMatch = trimmed.match(
    /^\/(?:notes|applenotes|applenote|anote)[ \t]+([^\r\n]+)(?:[\r\n]+([\s\S]*))?$/i,
  );
  let autoLookupAppleNoteQuery: string | null = null;
  if (appleNoteSlashMatch) {
    const firstArg = appleNoteSlashMatch[1]!.trim();
    const rest = (appleNoteSlashMatch[2] || "").trim();
    const maybeUrl = ensureUrl(firstArg);
    if (parseIcloudNoteUrl(maybeUrl)) {
      effectiveText = [maybeUrl, rest].filter(Boolean).join("\n");
    } else {
      extraMeta = { ...(extraMeta ?? {}), appleNote: { title: firstArg } };
      if (isNew && !rest) autoLookupAppleNoteQuery = firstArg;
    }
  }

  let initialChatMsg: string | null = null;
  if (isNew) {
    const chatInit = effectiveText.trimStart().match(/^(\/chat(?:\s*\[[^\]]*\])*)(?:[ \t]+([^\r\n]*))?(?:[\r\n]+([\s\S]*))?$/i);
    if (chatInit) {
      const prefix = chatInit[1]!.trim();
      const sameLine = (chatInit[2] || "").trim();
      const multiLine = (chatInit[3] || "").trim();
      if (multiLine) {
        initialChatMsg = multiLine;
        effectiveText = sameLine ? `${prefix} ${sameLine}` : prefix;
      } else if (
        sameLine &&
        (sameLine.length > 40 || /[?!.]/.test(sameLine) || /https?:\/\//i.test(sameLine) || sameLine.split(/\s+/).length >= 6)
      ) {
        initialChatMsg = sameLine;
        effectiveText = prefix;
      }
    }
  }

  const isButton = Boolean(parseButton(effectiveText));
  const urls = isButton ? [] : extractUrls(effectiveText);
  if (isButton && isNew) overrideW ??= 200;

  if (isNew) {
    const cx = pos.x + pos.w / 2;
    const cy = pos.y + pos.h / 2;
    const box = findContainingBox(cx, cy);
    const firstHeader = effectiveText.trimStart().split("\n")[0] || "";
    const cmdKind = matchCommand(firstHeader)?.command?.kind;
    if (cmdKind === "agent") {
      const brackets = (firstHeader.toLowerCase().match(/\[[^\]]*\]/g)?.join(" ") ?? "");
      if (!/\b(?:keep|pin)\b/.test(brackets)) {
        extraMeta = { ...(extraMeta ?? {}), conjure: true };
      }
    }
    const explicitSees = cmdKind === "agent" ? lineOptions(firstHeader).sees : undefined;
    const autoContextSources: Array<{ fromId: string; fromSide?: WireSide; toSide?: WireSide }> =
      cmdKind === "agent" && wireToConnect
        ? [{ fromId: wireToConnect.fromId, fromSide: wireToConnect.fromSide, toSide: wireToConnect.toSide }]
        : cmdKind === "agent" && contextIdsToConnect.length > 0 && !explicitSees
          ? contextIdsToConnect.map((fromId) => ({ fromId }))
          : [];
    const preAssignedId = autoContextSources.length > 0 ? `card_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` : undefined;
    if (preAssignedId) awaitingAutoWire = null;
    const browserSpecNew = extractBrowserCardSpec(effectiveText);
    const initW =
      overrideW ??
      (browserSpecNew
        ? Math.max(pos.w, browserSpecNew.vp === "mobile" ? 420 : browserSpecNew.vp === "tablet" ? 800 : 560)
        : cmdKind === "shell"
          ? Math.max(pos.w, DEFAULT_TERM_W)
          : cmdKind === "agent"
            ? Math.max(pos.w, DEFAULT_AGENT_W)
            : cmdKind === "chat"
              ? Math.max(pos.w, DEFAULT_CHAT_W)
              : pos.w);
    const initH =
      overrideH ??
      (browserSpecNew
        ? Math.max(pos.h, browserSpecNew.vp === "mobile" ? 600 : 460)
        : cmdKind === "shell"
          ? Math.max(pos.h, DEFAULT_TERM_H)
          : cmdKind === "agent"
            ? Math.max(pos.h, DEFAULT_AGENT_H)
            : cmdKind === "chat"
              ? Math.max(pos.h, DEFAULT_CHAT_H)
              : pos.h);
    const placeX =
      wireToConnect?.toSide === "right"
        ? Math.round(wireToConnect.dropX - initW)
        : wireToConnect?.toSide === "top" || wireToConnect?.toSide === "bottom"
          ? Math.round(wireToConnect.dropX - initW / 2)
          : pos.x;
    const placeY =
      wireToConnect?.toSide === "bottom"
        ? Math.round(wireToConnect.dropY - initH)
        : wireToConnect?.toSide === "left" || wireToConnect?.toSide === "right"
          ? Math.round(wireToConnect.dropY - initH / 2)
          : pos.y;
    void transport
      .sync({
        action: "put_card",
        field: currentField,
        ...(preAssignedId ? { holdRun: true } : {}),
        card: {
          ...(preAssignedId ? { id: preAssignedId } : {}),
          text: effectiveText,
          // A kind made from a sheet on a phone (make.js): in the room kept for it.
          ...(__SITE__ && siteMake.room ? siteMake.room : { x: placeX, y: placeY, w: initW }),
          h: initH,
          color: effectiveColor,
          boxId: box ? box.id : null,
          ...(extraMeta ? { meta: extraMeta } : {}),
        },
      })
      .then(async (nextSnap) => {
        const effSnap = nextSnap ?? snapshot;
        if (preAssignedId && autoContextSources.length > 0) {
          for (const src of autoContextSources) {
            await transport.sync(
              withClientRev({
                action: "put_wire",
                field: currentField,
                wire: {
                  fromId: src.fromId,
                  toId: preAssignedId,
                  kind: "context",
                  label: "",
                  ...(src.fromSide ? { fromSide: src.fromSide } : {}),
                  ...(src.toSide ? { toSide: src.toSide } : {}),
                },
              }),
            );
          }
          await transport.sync({ action: "run_card", field: currentField, cardId: preAssignedId }).catch(() => {});
        } else {
          consumeAwaitingAutoWire(effSnap.doc.cards);
        }
        const created = preAssignedId
          ? effSnap.doc.cards.find((c) => c.id === preAssignedId) ?? effSnap.doc.cards[effSnap.doc.cards.length - 1]
          : effSnap.doc.cards[effSnap.doc.cards.length - 1];
        if (__SITE__ && LIVE && created && !wireToConnect) settled([created.id]);
        else if (coarse() && fromBar && created && !wireToConnect) settled([created.id], true);
        if (urls.length > 0 && created) {
          void transport.unfurlUrl({ field: currentField, url: urls[0], cardId: created.id }).catch(() => {});
        }
        if (created) void notifyTinkMentions(created.id, effectiveText);
        if (initialChatMsg && created) {
          renderHandlers.onChatSend(created.id, initialChatMsg, { askAi: true });
        }
        if (!__SITE__ && autoLookupAppleNoteQuery && created && transport.mode !== "browser") {
          const q = autoLookupAppleNoteQuery;
          void rare().then((r) => r.hydrateAppleNote(appleApi(), created.id, q), () => {});
        }
      })
      .catch((e) => (showToast(String(e)), __SITE__ && siteMake.no?.(String(e))));
  } else if (editId) {
    if (!trimmed) {
      selectedCardIds.delete(editId);
      optimisticRemoveCards([editId]);
      renderAll();
      void syncRev(based({ action: "delete_card", cardId: editId }, origText))
        .catch(toastErr);
    } else {
      const existing = cardOf(editId);
      // A live Field: the edit goes with the text it was begun on, and the Field keeps both when someone
      // else changed it meanwhile (it says so); deleted meanwhile, it comes back where it stood (live-engine.ts).
      if (existing) {
        existing.text = effectiveText;
        existing.color = effectiveColor;
        if (extraMeta) {
          const m = { ...(existing.meta ?? {}), ...extraMeta };
          if ("textStyle" in extraMeta && !extraMeta.textStyle) delete m.textStyle;
          existing.meta = m;
        }
        renderAll();
      }
      void transport
        .sync(
          withClientRev({
            action: "put_card",
            field: currentField,
            ...based({}, origText),
            card: {
              id: editId,
              text: effectiveText,
              color: effectiveColor,
              ...(text === origText && existing ? { x: existing.x, y: existing.y } : {}),
              ...(overrideW ? { w: overrideW } : {}),
              ...(overrideH ? { h: overrideH } : {}),
              ...(extraMeta ? { meta: extraMeta } : {}),
            },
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
          void notifyTinkMentions(editId, effectiveText, origText);
        })
        .catch(toastErr);
    }
  }
}

/** Closes the editor without deciding anything about its text. */
function shutStudio(): void {
  const hadPendingWire = Boolean(pendingStudioWire);
  studioOpen = false;
  studioCardId = null;
  studioIsNewDraft = false;
  studioPresetText = "";
  pendingStudioWire = null;
  closeSlash();
  showDraftStrip(false);
  if (styleSrc === editorStyle) closeStyle(false);
  studioPopover.classList.remove("open", "new-tink", "keyboard");
  // Put away with it: a hidden text box can keep a phone's keyboard up.
  studioTextarea.blur();
  studioWatch?.destroy();
  positionCardActionBar();
  if (hadPendingWire) renderAll();
}

// ---- Wire Pill Settings Inspector ----
const WIRE_KIND_DESCRIPTIONS: Record<WireKind, string> = {
  flow: "Passes upstream output to target; marks AI Tinks STALE on upstream edit.",
  context: "Attaches reference text or latest chat output without triggering execution.",
  watch: "Reactive trigger — auto-runs target Tink whenever upstream output changes.",
  dep: "Checklist gate — blocks target until all upstream [ ] items are checked [x].",
  yes: "True branch — runs target only when upstream ? condition evaluates TRUE.",
  no: "False branch — runs target only when upstream ? condition evaluates FALSE.",
  loop: 'Feedback loop — repeats subgraph (e.g. max:3 until: contains("APPROVED")).',
};

function getNodeDisplayName(nodeId: string): string {
  const box = boxOf(nodeId);
  if (box) return `Box: ${box.title || box.id}`;
  const parsed = snapshot.parsed[nodeId];
  if (parsed?.title) return parsed.title;
  const card = cardOf(nodeId);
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
  void trustLabel;
  const who = wire.author === "user" ? "you" : formatHarnessName(wire.author);
  wireMetaInfo.textContent = wire.author === "imported"
    ? needsArm ? "This wire came from someone else. It carries nothing until you adopt it." : "This wire came from someone else."
    : needsArm
      ? `${who === "you" ? "You" : who} drew this wire. It carries nothing until you adopt it.`
      : `Drawn by ${who}.`;
  wireMetaInfo.title = wire.id;
  wireArmBtn.classList.toggle("hidden", !needsArm);
  const isLive = Boolean(wire.live);
  wireLiveBtn.setAttribute("aria-pressed", String(isLive));
  wireLiveBtn.disabled = wirePillKind === "loop";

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
  const wire = wireOf(wireId);
  if (!wire) return;

  wirePillKind = wire.kind;
  wireLabelInput.value = wire.label || "";
  refreshWirePillUI(wire);
  wireAll.checked = wireLayer.classList.contains("all");
  wirePill.classList.toggle("ro", __SITE__ && viewing);
  wirePill.classList.add("open");
  positionPopover(wirePill, clientX + 12, clientY - 24);
}

function renderWireKindChips(): void {
  wireKindRow.innerHTML = "";
  for (const kind of WIRE_KINDS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `wire-kind-chip${wirePillKind === kind ? " active" : ""}`;
    btn.style.setProperty("--wc", WIRE_BADGE_MAP[kind].colorVar);
    btn.textContent = WIRE_BADGE_MAP[kind].symbol;
    btn.setAttribute("aria-label", `Wire kind ${kind}`);
    btn.addEventListener("click", () => {
      wirePillKind = kind;
      const wire = selectedWireId ? wireOf(selectedWireId) : undefined;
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
          .catch(toastErr);
      } else {
        renderWireKindChips();
      }
    });
    wireKindRow.appendChild(btn);
  }
}

function reverseSelectedWire(): void {
  if (!selectedWireId) return;
  const wire = wireOf(selectedWireId);
  if (!wire) return;
  if (spatialIndex.boxById.has(wire.fromId)) {
    showToast("Box wires always flow from a Box into a Tink");
    return;
  }
  const nextFromId = wire.toId;
  const nextToId = wire.fromId;
  const nextFromSide = wire.toSide;
  const nextToSide = wire.fromSide;
  const nextLabel = wireLabelInput.value.trim();
  const updatedWire: Wire = {
    ...wire,
    fromId: nextFromId,
    toId: nextToId,
    fromSide: nextFromSide,
    toSide: nextToSide,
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
          fromSide: nextFromSide,
          toSide: nextToSide,
          kind: wire.kind,
          label: nextLabel,
          ...(wire.live !== undefined ? { live: wire.live } : {}),
        },
      }),
    )
    .catch(toastErr);
}

function closeWirePill(saveDirtyLabel = false): void {
  if (saveDirtyLabel && selectedWireId) {
    const wire = wireOf(selectedWireId);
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
        .catch(toastErr);
    }
  }
  wirePill.classList.remove("open");
  selectedWireId = null;
}

// ---- Media / Link Upload & Unfurl Helpers ----
function openMediaDialog(targetCardId: string | null): void {
  mediaTargetCardId = targetCardId;
  mediaDialogTitle.textContent = targetCardId ? "Add a file or link to this card" : "Add a file or link";
  mediaUrlInput.value = "";
  mediaDialog.showModal();
  // A finger chose a file: the keyboard goes away (the link box is there to tap).
  if (!coarse()) mediaUrlInput.focus();
}

/** The pictures this page sent, from this device: drawn at once, and never fetched again while the page lives. */
const sentHere = new Map<string, string>();
/** The device's own picker in the same tap, several at once (a phone offers its photos, camera and files). */
function chooseFiles(then: (files: File[]) => void, accept = "", one?: 1): void {
  const inp = h("input", { type: "file", accept, hidden: "" });
  inp.multiple = !one;
  inp.onchange = () => (inp.remove(), inp.files?.length && then([...inp.files]));
  document.body.append(inp);
  inp.click();
}

/** Where n Tinks land together: a tidy grid, in sight, free of others (the drop point when there is one). */
function landSpots(n: number, w: number, hh: number, at?: { x: number; y: number }): Array<{ x: number; y: number }> {
  const cols = Math.min(n, n > 4 ? 3 : 2), g = 40;
  const o = at ?? freeSpotInView(cols * (w + g) - g, Math.ceil(n / cols) * (hh + g) - g);
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(o.x + (i % cols) * (w + g)), y: Math.round(o.y + Math.floor(i / cols) * (hh + g)) }));
}

/** New Tinks are there: selected, in sight (the view eases to them), each settling in. quiet (a phone's Tink made
 * signed out, device lab report 010): only brought whole into sight when some of it is off the screen. */
function settled(ids: string[], quiet = false): void {
  if (!quiet) {
    selectedCardIds.clear();
    for (const id of ids) selectedCardIds.add(id);
    renderAll();
  }
  const r = snapshot.doc.cards.filter((c) => ids.includes(c.id));
  if (!r.length) return;
  const x0 = Math.min(...r.map((q) => q.x)), y0 = Math.min(...r.map((q) => q.y));
  const x1 = Math.max(...r.map((q) => q.x + q.w)), y1 = Math.max(...r.map((q) => q.y + q.h));
  const v = viewport.getBoundingClientRect(), t = quiet ? 0 : 76, b = dock ? (quiet ? 80 : 150) : 70, a = screenToWorld(12, t), z = screenToWorld(v.width - 12, v.height - b);
  if (x0 < a.x || y0 < a.y || x1 > z.x || y1 > z.y) {
    const zoom = clampZoom(Math.min(camera.zoom, (v.width - 24) / (x1 - x0), (v.height - t - b) / (y1 - y0)));
    animateCameraTo({ zoom, x: v.width / 2 - ((x0 + x1) / 2) * zoom, y: (v.height + t - b) / 2 - ((y0 + y1) / 2) * zoom }, 320);
  }
  if (quiet) return;
  for (const id of ids) getMountedCardEl(id)?.classList.add("tk-land");
  navigator.vibrate?.(8);
}

async function ooxmlTranscript(file: File): Promise<string | undefined> {
  if (!/\.(?:pptx|docx)$/i.test(file.name)) return undefined;
  try {
    const pages = await (await loadRare()).extractOfficePagesFromZip(await file.arrayBuffer(), file.name);
    if (pages.length > 0) {
      return pages.map((p) => `[Page ${p.index}] ${p.title}\n${p.lines.join("\n")}`.trim()).join("\n\n").slice(0, 24_000);
    }
  } catch {}
  return undefined;
}

async function uploadFilesToCanvas(
  files: FileList | File[],
  opts: { cardId?: string | null; worldX?: number; worldY?: number; words?: string },
): Promise<void> {
  const list = Array.from(files);
  if (list.length === 0) return;
  if (__SITE__ && LIVE && !opts.cardId) return void uploadApi((u) => void u.land(list, opts, siteUpload));
  const at = opts.worldX === undefined ? undefined : { x: opts.worldX, y: opts.worldY ?? 0 };
  // A picture's Tink is as tall as the picture at its width: read here, so the group lands with no overlap.
  const tall = Math.max(...(await Promise.all(list.map((f) => createImageBitmap(f).then((b) => (272 * b.height) / b.width, () => 210)))));
  const spots = landSpots(list.length, DEFAULT_CARD_W + 24, tall, at);
  const before = new Set(snapshot.doc.cards.map((c) => c.id));
  const writes = list.map(async (file, i) => {
      const isAudioFile =
        file.type.startsWith("audio/") ||
        /\.(?:mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i.test(file.name);
      let waveform: number[] | undefined;
      let durationSec: number | undefined;
      let extractedDocText: string | undefined;
      if (isAudioFile) {
        try {
          const decoded = await (await loadRare()).computeAudioWaveform(await file.arrayBuffer(), 44);
          waveform = decoded.waveform;
          if (decoded.durationSec > 0) durationSec = decoded.durationSec;
        } catch {
          // fallback handled by lazy waveform decoder
        }
      } else {
        extractedDocText = await ooxmlTranscript(file);
      }
      await transport.uploadAsset({
        field: currentField,
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        base64Data: await fileToBase64(file),
        transcript: extractedDocText,
        waveform,
        durationSec,
        text: i ? undefined : opts.words,
        cardId: opts.cardId || undefined,
        x: opts.cardId ? undefined : spots[i]!.x,
        y: opts.cardId ? undefined : spots[i]!.y,
      });
  });
  if (!opts.cardId) grouped(writes);
  const done = await Promise.allSettled(writes);
  const bad = done.find((d): d is PromiseRejectedResult => d.status === "rejected");
  if (bad) showToast(`Not added: ${plainError(bad.reason)}`);
  settled(opts.cardId ? [opts.cardId] : snapshot.doc.cards.filter((c) => !before.has(c.id)).map((c) => c.id));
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
    showToast("Added link");
  } catch (e) {
    // Fallback if remote server blocked unfurl fetch: still place the link Tink cleanly on the Field!
    try {
      const existing = opts.cardId ? cardOf(opts.cardId) : undefined;
      await transport.sync(
        withClientRev({
          action: "put_card",
          field: currentField,
          card: existing
            ? { id: existing.id, text: `${existing.text}\n${url}`.trim(), color: existing.color }
            : {
                text: url,
                x: Math.round(opts.worldX ?? 120),
                y: Math.round(opts.worldY ?? 120),
              },
        }),
      );
      showToast("Added link");
    } catch {
      showToast(ownWords(e));
    }
  }
}

// ---- Terminal & Fullscreen Focus Mode ----
function resetViewportScroll(): void {
  viewport.scrollLeft = 0;
  viewport.scrollTop = 0;
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
}
function enterFocusMode(card: Card): void {
  closeStudio(false);
  closeWirePill();
  if (!preFocusCamera) {
    preFocusCamera = { ...camera };
  }
  focusedCardId = card.id;
  selectedCardIds.clear();
  selectedCardIds.add(card.id);
  const fk = snapshot.parsed[card.id]?.kind;
  const browserSpec = extractBrowserCardSpec(card.text);
  if (fk === "chat" || fk === "shell" || browserSpec) {
    resetViewportScroll();
    cardLayer.classList.remove("zooming", "far");
    document.body.classList.add("fs");
    renderAll();
    resetViewportScroll();
    const escId = cssEsc(card.id);
    const inp = cardLayer.querySelector<HTMLElement>(
      fk === "chat"
        ? `textarea[data-chat-composer="${escId}"]`
        : fk === "shell"
          ? `[data-card-id="${escId}"] .term-focus-input`
          : !browserSpec?.url
            ? `[data-card-id="${escId}"] .fw-browser-url`
            : `[data-card-id="${escId}"] .fw-browser-focus-btn`,
    );
    if (inp && !(inp as HTMLInputElement).disabled) inp.focus({ preventScroll: true });
    return;
  }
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
        `[data-card-id="${cssEsc(card.id)}"] .term-focus-input`,
      );
      if (input) input.focus({ preventScroll: true });
    },
  );
}

function exitFocusMode(): void {
  if (!focusedCardId) return;
  const wasFs = document.body.classList.contains("fs");
  document.body.classList.remove("fs");
  resetViewportScroll();
  const restore = preFocusCamera;
  focusedCardId = null;
  preFocusCamera = null;
  focusBanner.classList.remove("show");
  if (restore) {
    if (wasFs) {
      camera = { ...restore };
      applyCameraTransform();
      renderAll();
      resetViewportScroll();
    } else {
      animateCameraTo(restore, FOCUS_ANIM_MS);
    }
  } else {
    renderAll();
  }
}

// ---- Pointer & Canvas Interactions ----
function setBoxDrawMode(on: boolean): void {
  if (on && sketchDrawMode) setSketchDrawMode(false);
  boxDrawMode = on;
  viewport.classList.toggle("mode-box", on);
  positionCardActionBar();
}

/** Drawing's toolbar: made the first time (sketch-bar.ts, a rare part), its pressed buttons marked after each choice. */
function syncSketchToolbarUI(): void {
  if (!sketchToolbar) return;
  if (!sketchToolbar.hasChildNodes()) {
    if (!rareNow) return;
    rareNow.sketchBar(sketchToolbar, {
      ink(hex) {
        sketchEraser = sketchSelect = false;
        sketchInkColor = hex;
        syncSketchToolbarUI();
      },
      width(w) {
        sketchInkWidth = w;
        syncSketchToolbarUI();
      },
      erase() {
        sketchEraser = !sketchEraser;
        sketchSelect = false;
        syncSketchToolbarUI();
      },
      select() {
        sketchSelect = !sketchSelect;
        sketchEraser = false;
        syncSketchToolbarUI();
      },
      undo: () => undo(),
      clear() {
        if (!snapshot.doc.strokes || snapshot.doc.strokes.length === 0) return;
        snapshot.doc.strokes = [];
        renderFieldInkNow();
        void syncRev({ action: "clear_strokes" })
          .then(() => showToast("Cleared the ink"))
          .catch(toastErr);
      },
      done: () => setSketchDrawMode(false),
    });
  }

  sketchToolbar.querySelectorAll<HTMLElement>(".fw-sketch-swatch").forEach((el) => {
    el.classList.toggle("active", !sketchEraser && el.dataset.ink === sketchInkColor);
  });
  sketchToolbar.querySelectorAll<HTMLElement>("[data-w]").forEach((el) => {
    el.classList.toggle("active", Number(el.dataset.w) === sketchInkWidth);
  });
  sketchToolbar.querySelector<HTMLElement>("[data-sketch-erase]")?.classList.toggle("active", sketchEraser);
  sketchToolbar.querySelector<HTMLElement>("[data-sketch-select]")?.classList.toggle("active", sketchSelect);
}

function renderFieldInkNow(): void {
  lastRenderedInkSig = "";
  if (isMacroMode) {
    scheduleViewportFrame();
    return;
  }
  if (!inkLayer) return;
  const draftStroke = activeDrag?.kind === "draw_ink" ? activeDrag.stroke : null;
  const erasingIds = activeDrag?.kind === "erase_ink" ? activeDrag.erasedIds : undefined;
  renderFieldInkLayer(inkLayer, snapshot.doc.strokes, draftStroke, erasingIds);
  drawInkSel();
}

// ---- Drawings, selected (point L; geometry in ink-select.ts) ----
const selectedInk = new Set<string>();
let inkGo = { g: "", t: 0 };
let sketchSelect = false;
const selInk = () => (snapshot.doc.strokes ?? []).filter((x) => selectedInk.has(x.id));
let inkBar: HTMLElement | null = null;
function clearInkSelection(): void {
  if (!selectedInk.size) return;
  selectedInk.clear();
  drawInkSel();
}

/** The selection's frame on the ink layer, and its bar (colours, Copy, Delete) above it. */
function drawInkSel(): void {
  if (!inkLayer) return;
  const d = activeDrag?.kind === "ink" ? activeDrag : null;
  const b = selectedInk.size ? inkBounds(selInk()) : null;
  drawInkSelection(inkLayer, b, camera.zoom, d?.mode === "box" ? d.now : null);
  if (!b || d || (__SITE__ && viewing)) return void inkBar?.remove();
  if (!inkBar) {
    // A phone has room for one calm row at finger size: its colour (tap: the six colours in its place), Copy, Delete.
    const bar = h("div", { class: "ink-bar", role: "toolbar", "aria-label": "Drawing" });
    const col = h("button", { type: "button", class: "fw-sketch-swatch ink-col", "aria-label": "Colour", "aria-expanded": "false" });
    const pick = (on: boolean) => (bar.classList.toggle("pick", on), col.setAttribute("aria-expanded", String(on)), drawInkSel());
    col.addEventListener("click", () => pick(true));
    bar.append(col, ...FIELD_INK_COLORS.map((c) => {
      const sw = h("button", { type: "button", class: "fw-sketch-swatch", "data-ink": c, "aria-label": `Colour ${c}` });
      if (c !== "#1e1e1c") sw.style.background = c;
      sw.addEventListener("click", () => (putInk(selInk().map((x) => ({ ...x, c }))), pick(false)));
      return sw;
    }));
    const copy = h("button", { type: "button", class: "fw-sketch-btn", text: "Copy", title: `Copy (${MOD} D)` });
    const del = h("button", { type: "button", class: "fw-sketch-btn", text: "Delete", title: "Delete" });
    copy.addEventListener("click", copyInk);
    del.addEventListener("click", deleteSelection);
    bar.append(copy, del);
    bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    inkBar = bar;
  }
  const c0 = selInk()[0]?.c ?? "#1e1e1c";
  const col = inkBar.querySelector<HTMLElement>(".ink-col")!;
  col.dataset.ink = c0;
  col.style.background = c0 === "#1e1e1c" ? "" : c0;
  if (!inkBar.isConnected) viewport.append(inkBar);
  // Above the frame, inside the screen; below it when there is no room above.
  const vw = viewport.clientWidth, bw = inkBar.offsetWidth, bh = inkBar.offsetHeight, top = camera.y + b.y * camera.zoom - bh - 14;
  inkBar.style.left = `${Math.max(8, Math.min(vw - bw - 8, camera.x + b.x * camera.zoom))}px`;
  inkBar.style.top = `${top < 60 ? camera.y + (b.y + b.h) * camera.zoom + 14 : top}px`;
}

/** Strokes changed at once: drawn now, sent as one change (one Undo). */
function putInk(next: FieldStroke[]): void {
  if (!next.length) return;
  const by = new Map(next.map((x) => [x.id, x]));
  snapshot.doc.strokes = [...(snapshot.doc.strokes ?? []).map((x) => by.get(x.id) ?? x), ...next.filter((x) => !snapshot.doc.strokes?.some((o) => o.id === x.id))];
  saveLocalCache(snapshot);
  renderFieldInkNow();
  void syncRev({ action: "put_strokes", strokes: next }).catch((e) => showToast(engineError("change the drawing", e)));
}

/** A copy of the selected drawings beside them, selected. */
function copyInk(): void {
  const g = `g_${Math.random().toString(36).slice(2, 10)}`;
  const copies = inkMoved(selInk(), 24, 24).map((x) => ({ ...x, id: `ink_${Math.random().toString(36).slice(2, 10)}`, g }));
  selectedInk.clear();
  for (const x of copies) selectedInk.add(x.id);
  putInk(copies);
}

/** A press on the Field that is the drawings': true when taken. */
function inkDown(e: PointerEvent, finger: boolean): boolean {
  const pt = screenToWorld(e.clientX, e.clientY), r = Math.max(6, (finger ? 22 : 12) / camera.zoom);
  const all = snapshot.doc.strokes ?? [];
  const b = selectedInk.size ? inkBounds(selInk()) : null;
  // A corner takes 44 px of touch for a finger (22 each way of its middle); the frame is what is drawn, 4 px out.
  const p = 4 / camera.zoom;
  const corner = b && cornerAt({ x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p }, pt.x, pt.y, r);
  const inside = b && pt.x >= b.x - p && pt.x <= b.x + b.w + p && pt.y >= b.y - p && pt.y <= b.y + b.h + p;
  // On a Tink, a box or a port the press is theirs (Shift adds a Tink as before), unless it is on the selection's frame.
  const onThing = !sketchSelect && !!(e.target as Element | null)?.closest?.(".field-card, .field-box, [data-port-out], button");
  const hit = onThing ? undefined : all.find((x) => strokeHitsPoint(x, pt.x, pt.y, r));
  // A press anywhere inside the selection's frame moves it, a finger's too (outside it, a finger pans).
  const mode = corner || (inside && (hit ? selectedInk.has(hit.id) : !onThing) ? "move" : hit ? "tap" : onThing ? null : (e.shiftKey && !finger) || sketchSelect ? "box" : null);
  if (!mode) return false;
  const cards = mode === "move" ? [...selectedCardIds].flatMap((id) => {
    const c = cardOf(id);
    return c && !c.locked ? [{ id, x: c.x, y: c.y }] : [];
  }) : [];
  activeDrag = { kind: "ink", mode, sx: pt.x, sy: pt.y, cx: e.clientX, cy: e.clientY, orig: selInk(), cards, b, tap: hit?.id, shift: e.shiftKey, finger: e.pointerType === "touch", moved: false };
  viewport.setPointerCapture(e.pointerId);
  return true;
}

const hitsBox = (r: InkRect, m: InkRect) =>
  r.x < m.x + m.w && r.x + r.w > m.x && r.y < m.y + m.h && r.y + r.h > m.y;

function inkMove(d: Extract<DragState, { kind: "ink" }>, e: PointerEvent): void {
  if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 6) return;
  d.moved = true;
  // A drag that began on a drawing not selected pans, as on the Field.
  if (d.mode === "tap") {
    activeDrag = { kind: "pan", startX: d.cx, startY: d.cy, camX: camera.x, camY: camera.y, moved: true };
    viewport.classList.add("panning");
    return;
  }
  const pt = screenToWorld(e.clientX, e.clientY), dx = pt.x - d.sx, dy = pt.y - d.sy;
  if (d.mode === "box") {
    const m = { x: Math.min(pt.x, d.sx), y: Math.min(pt.y, d.sy), w: Math.abs(dx), h: Math.abs(dy) };
    d.now = m;
    for (const c of spatialIndex.cardById.values()) {
      const el = getMountedCardEl(c.id);
      if (!el) continue;
      const hit = hitsBox({ x: c.x, y: c.y, w: c.w, h: measuredCardHeights.get(c.id) || c.h || DEFAULT_CARD_H }, m);
      el.classList.toggle("selected", hit || (d.shift && selectedCardIds.has(c.id)));
    }
    for (const b of spatialIndex.boxById.values()) {
      if (!b.collapsed) continue;
      const bel = getMountedBoxEl(b.id);
      if (bel) bel.classList.toggle("selected", hitsBox({ x: b.x, y: b.y, w: b.w, h: b.h }, m) || (d.shift && selectedBoxId === b.id));
    }
    return renderFieldInkNow();
  }
  const next = d.mode === "move" ? inkMoved(d.orig, dx, dy) : inkMoved(d.orig, 0, 0, d.b!, d.mode, growth(d.b!, d.mode, pt.x, pt.y));
  const by = new Map(next.map((x) => [x.id, x]));
  snapshot.doc.strokes = (snapshot.doc.strokes ?? []).map((x) => by.get(x.id) ?? x);
  for (const o of d.cards) {
    const c = cardOf(o.id), el = getMountedCardEl(o.id);
    if (!c) continue;
    c.x = Math.round(o.x + dx);
    c.y = Math.round(o.y + dy);
    spatialIndex.updateCardPosition(c, measuredCardHeights.get(c.id) || c.h);
    if (el) dragTranslate(el, c.x, c.y);
  }
  if (d.cards.length) updateIncidentWireDom(wireLayer, spatialIndex.drainChangedWires(), buildRenderState(), renderHandlers);
  renderFieldInkNow();
}

function inkUp(d: Extract<DragState, { kind: "ink" }>): void {
  flushDragTranslates();
  const all = snapshot.doc.strokes ?? [];
  if (!d.moved && d.mode !== "box") {
    const hit = all.find((x) => x.id === d.tap);
    const group = hit ? groupOf(all, hit) : [];
    // A finger's second tap (or Shift) lets a selected drawing go; a mouse's click keeps it, as on a Tink.
    const wasSelected = (d.finger || d.shift) && group.length > 0 && group.every((id) => selectedInk.has(id));
    if (!d.shift) (selectedInk.clear(), selectedCardIds.clear(), (selectedBoxId = null));
    for (const id of group) {
      if (wasSelected) selectedInk.delete(id);
      else selectedInk.add(id);
    }
  } else if (d.mode === "box") {
    const m = d.now;
    if (!d.shift) (selectedInk.clear(), selectedCardIds.clear(), (selectedBoxId = null));
    if (m && d.moved) {
      for (const x of all) if (hitsBox(inkBounds([x])!, m)) for (const id of groupOf(all, x)) selectedInk.add(id);
      for (const c of spatialIndex.cardById.values()) {
        if (!spatialIndex.collapsedBoxOfCard(c.id) && hitsBox({ x: c.x, y: c.y, w: c.w, h: measuredCardHeights.get(c.id) || c.h || DEFAULT_CARD_H }, m)) {
          selectedCardIds.add(c.id);
        }
      }
      const hitCollapsedBoxes: string[] = [];
      const hitEmptyBoxes: string[] = [];
      for (const b of spatialIndex.boxById.values()) {
        if (hitsBox({ x: b.x, y: b.y, w: b.w, h: b.h }, m)) {
          if (b.collapsed) hitCollapsedBoxes.push(b.id);
          const mems = spatialIndex.membersByBoxId.get(b.id);
          if (mems && mems.size > 0) for (const cid of mems) selectedCardIds.add(cid);
          else hitEmptyBoxes.push(b.id);
        }
      }
      if (hitCollapsedBoxes.length === 1 && selectedCardIds.size === (spatialIndex.membersByBoxId.get(hitCollapsedBoxes[0]!)?.size ?? 0)) {
        selectedCardIds.clear();
        selectedBoxId = hitCollapsedBoxes[0]!;
      } else if (selectedCardIds.size === 0 && hitEmptyBoxes.length === 1) {
        selectedBoxId = hitEmptyBoxes[0]!;
      } else if (selectedCardIds.size > 0) {
        selectedBoxId = null;
      }
    }
  } else if (d.moved) {
    putInk(selInk());
    for (const o of d.cards) {
      const c = cardOf(o.id);
      if (c) syncMoveCard(c);
    }
  }
  renderAll();
  renderFieldInkNow();
}

function setSketchDrawMode(on: boolean): void {
  if (on) {
    if (boxDrawMode) setBoxDrawMode(false);
    if (wireConnectMode || tapWireFromId) setWireConnectMode(false);
    if (studioOpen) closeStudio(false);
    closeWirePill(false);
    selectedCardIds.clear();
    selectedBoxId = null;
  }
  sketchDrawMode = on;
  if (!on) {
    sketchEraser = sketchSelect = false;
    dismissSketchBoxPill();
  }
  viewport.classList.toggle("mode-sketch", on);
  const bar = sketchToolbar;
  if (bar) {
    // The first time, the toolbar opens once its buttons are made.
    if (on && !rareNow) void rare().then(() => sketchDrawMode && (syncSketchToolbarUI(), bar.classList.add("open")), () => {});
    else {
      bar.classList.toggle("open", on);
      if (on) syncSketchToolbarUI();
    }
  }
  renderAll();
}

function findMountedPortEl(nodeId: string, side: WireSide): HTMLElement | null {
  const owner = getMountedCardEl(nodeId) ?? getMountedBoxEl(nodeId);
  if (!owner) return null;
  return owner.querySelector<HTMLElement>(`.fw-port.port-${side}`);
}

function cancelPendingPortFocus(): void {
  if (pendingPortTimer !== null) {
    window.clearTimeout(pendingPortTimer);
    pendingPortTimer = null;
  }
  pendingPortNodeId = null;
  pendingPortSide = null;
}

function setFocusedPort(nodeId: string | null, side: WireSide | null): void {
  if (focusedPortNodeId === nodeId && focusedPortSide === side) {
    if (nodeId && side && (!focusedPortEl || !focusedPortEl.isConnected)) {
      syncFocusedPortDom();
    }
    return;
  }
  if (focusedPortEl) {
    focusedPortEl.classList.remove("is-port-focused");
    focusedPortEl = null;
  }
  focusedPortNodeId = nodeId;
  focusedPortSide = side;
  if (nodeId && side) {
    const el = findMountedPortEl(nodeId, side);
    if (el) {
      el.classList.add("is-port-focused");
      focusedPortEl = el;
    }
  }
}

function clearFocusedPort(): void {
  cancelPendingPortFocus();
  setFocusedPort(null, null);
}

function syncFocusedPortDom(): void {
  if (!focusedPortNodeId || !focusedPortSide) return;
  const nextEl = findMountedPortEl(focusedPortNodeId, focusedPortSide);
  if (focusedPortEl && focusedPortEl !== nextEl) {
    focusedPortEl.classList.remove("is-port-focused");
  }
  focusedPortEl = nextEl;
  if (focusedPortEl) {
    focusedPortEl.classList.add("is-port-focused");
  }
}

/**
 * Reveals ONLY the single connection circle (`top`, `right`, `bottom`, or `left`) whose
 * midpoint hotspot the pointer is actively focusing on — with untransformed screen math,
 * hysteresis, and an 85ms anti-sweep dwell so moving across Tinks flashes zero dots.
 */
function updateFocusedPortOnHover(
  clientX: number,
  clientY: number,
  target: HTMLElement,
  altKey = false,
): void {
  if (activeDrag || spacePressed || boxDrawMode || isMacroMode) {
    clearFocusedPort();
    return;
  }

  // If pointer is directly on the currently focused port circle, hold it steady.
  const directPort = target.closest<HTMLElement>(".fw-port[data-port-out][data-port-side]");
  if (directPort && directPort.classList.contains("is-port-focused")) {
    cancelPendingPortFocus();
    const nid = directPort.dataset.portOut || null;
    const nside = (directPort.dataset.portSide as WireSide | undefined) || null;
    if (nid && nside) setFocusedPort(nid, nside);
    return;
  }

  if (
    target.closest(
      "button, input, textarea, select, a, .resize-handle, .img-floating-tools, .fw-video-grip-bar",
    )
  ) {
    clearFocusedPort();
    return;
  }

  const instantWireMode = wireConnectMode || Boolean(tapWireFromId) || altKey;
  const enterRadiusPx = instantWireMode ? 36 : 20;
  const keepRadiusPx = instantWireMode ? 46 : 28;
  const worldPad = (keepRadiusPx + 24) / Math.max(camera.zoom, 0.05);
  const pt = screenToWorld(clientX, clientY);
  const q = spatialIndex.queryViewport(
    pt.x - worldPad,
    pt.y - worldPad,
    pt.x + worldPad,
    pt.y + worldPad,
  );

  let bestNodeId: string | null = null;
  let bestSide: WireSide | null = null;
  let bestDist = Infinity;

  const inspectNodeRect = (nodeId: string, wx: number, wy: number, ww: number, wh: number) => {
    const tl = worldToScreen(wx, wy);
    const sw = ww * camera.zoom;
    const sh = wh * camera.zoom;
    // Exclude bottom-right 20x20 resize handle corner so resize & wire never collide
    if (clientX >= tl.x + sw - 20 && clientX <= tl.x + sw + 10 && clientY >= tl.y + sh - 20 && clientY <= tl.y + sh + 10) {
      return;
    }
    for (const side of WIRE_SIDES) {
      const ax =
        side === "left" ? tl.x : side === "right" ? tl.x + sw : tl.x + sw * 0.5;
      const ay =
        side === "top" ? tl.y : side === "bottom" ? tl.y + sh : tl.y + sh * 0.5;
      const dist = Math.hypot(clientX - ax, clientY - ay);
      const isCurrent = focusedPortNodeId === nodeId && focusedPortSide === side;
      const threshold = isCurrent ? keepRadiusPx : enterRadiusPx;
      if (dist <= threshold && dist < bestDist) {
        bestDist = dist;
        bestNodeId = nodeId;
        bestSide = side;
      }
    }
  };

  // Check Tinks first (higher z-index than Boxes), then Boxes
  for (let i = q.cards.length - 1; i >= 0; i--) {
    const c = q.cards[i];
    const cw = effectiveCardWidth(c, snapshot.parsed[c.id]?.kind);
    const ch =
      measuredCardHeights.get(c.id) ||
      (c.meta?.userResizedH ? c.h : 0) ||
      c.h ||
      DEFAULT_CARD_H;
    inspectNodeRect(c.id, c.x, c.y, cw, ch);
  }
  if (!bestNodeId) {
    for (let i = q.boxes.length - 1; i >= 0; i--) {
      const b = q.boxes[i];
      inspectNodeRect(b.id, b.x, b.y, b.w, b.h);
    }
  }

  if (!bestNodeId || !bestSide) {
    clearFocusedPort();
    return;
  }

  if (focusedPortNodeId === bestNodeId && focusedPortSide === bestSide) {
    cancelPendingPortFocus();
    return;
  }

  if (instantWireMode) {
    cancelPendingPortFocus();
    setFocusedPort(bestNodeId, bestSide);
    return;
  }

  // Switching away from a previously focused port clears the old dot immediately;
  // revealing a newly entered port waits PORT_FOCUS_DWELL_MS so sweeping across Tinks flashes 0 dots.
  if (focusedPortNodeId) {
    setFocusedPort(null, null);
  }
  if (pendingPortNodeId === bestNodeId && pendingPortSide === bestSide && pendingPortTimer !== null) {
    return;
  }
  cancelPendingPortFocus();
  pendingPortNodeId = bestNodeId;
  pendingPortSide = bestSide;
  const targetId = bestNodeId;
  const targetSide = bestSide;
  pendingPortTimer = window.setTimeout(() => {
    pendingPortTimer = null;
    if (!activeDrag && !spacePressed && !boxDrawMode && pendingPortNodeId === targetId && pendingPortSide === targetSide) {
      pendingPortNodeId = null;
      pendingPortSide = null;
      setFocusedPort(targetId, targetSide);
    }
  }, PORT_FOCUS_DWELL_MS);
}

function setWireConnectMode(on: boolean): void {
  wireConnectMode = on;
  if (!on) {
    tapWireFromId = null;
    tapWireFromSide = undefined;
  }
  viewport.classList.toggle("mode-wire", on || Boolean(tapWireFromId));
  positionCardActionBar();
}

function createOptimisticWire(
  fromId: string,
  toId: string,
  fromSide?: WireSide,
  toSide?: WireSide,
): void {
  const fromIsBox = spatialIndex.boxById.has(fromId);
  const fromKind = !fromIsBox ? snapshot.parsed[fromId]?.kind : undefined;
  const toKind = snapshot.parsed[toId]?.kind;
  let kind: WireKind =
    fromIsBox || ((toKind === "agent" || toKind === "chat") && (!fromKind || fromKind === "idea"))
      ? "context"
      : "flow";
  if (fromKind === "condition") {
    const outWires = spatialIndex.getIncidentWires(fromId).filter((w) => w.fromId === fromId);
    const hasYes = outWires.some((w) => w.kind === "yes");
    const hasNo = outWires.some((w) => w.kind === "no");
    kind = !hasYes ? "yes" : !hasNo ? "no" : "yes";
  }
  const wireId = `wire_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const newWire: Wire = {
    id: wireId,
    fromId,
    toId,
    kind,
    label: "",
    ...(fromSide ? { fromSide } : {}),
    ...(toSide ? { toSide } : {}),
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
        wire: {
          id: wireId,
          fromId,
          toId,
          kind,
          label: "",
          ...(fromSide ? { fromSide } : {}),
          ...(toSide ? { toSide } : {}),
        },
      }),
    )
    .catch(toastErr);
}

/** Puts a Tink at (x, y) on screen only: its element and its wires, nothing sent. */
function placeCard(card: Card, x: number, y: number): void {
  card.x = x;
  card.y = y;
  spatialIndex.updateCardPosition(card, measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H);
  const el = getMountedCardEl(card.id);
  if (el) {
    el.style.translate = "";
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }
  if (isMacroMode) scheduleViewportFrame();
  else updateIncidentWireDom(wireLayer, spatialIndex.drainChangedWires(), buildRenderState(), renderHandlers);
}

/** Where each Tink of a shared Field belongs while it is in the hand or on its way back. */
const viewHomes = new Map<string, { x: number; y: number }>();

/** A shared Field's Tink, let go: it glides back to its place (260 ms) and is set down. */
function glideHome(cardId: string): void {
  const card = cardOf(cardId);
  const home = viewHomes.get(cardId);
  const el = getMountedCardEl(cardId);
  if (!card || !home) {
    el?.classList.remove("tk-held");
    return;
  }
  const fx = card.x;
  const fy = card.y;
  if (el) lift(el);
  tween(`card:${cardId}`, 260, (e) => placeCard(card, fx + (home.x - fx) * e, fy + (home.y - fy) * e), () => {
    viewHomes.delete(cardId);
    el?.classList.remove("tk-held");
    setDown();
  });
}

// The one list of scrollers (SCROLLERS in render.ts) makes the touch-action rule here. A scroller lets
// the browser pan only the ways it overflows now (data-pan, set when its Tink is drawn, below), or one
// around it in the same Tink does; one that does not overflow is no scroller, and a finger moves its Tink.
{
  const sheet = document.styleSheets[0];
  const v = "#canvas-viewport";
  for (const [way, ta] of [
    ["y", "pan-y"],
    ["x", "pan-x"],
    ["xy", "pan-x pan-y"],
  ]) {
    const sel = `[data-pan="${way}"]`;
    sheet?.insertRule(`${v} :is(${SCROLLERS})${sel},${v} ${sel} *{touch-action:${ta};overscroll-behavior:contain}`, sheet.cssRules.length);
  }
  sheet?.insertRule(`#card-layer.far :is(${SCROLLERS}),#card-layer.far [data-pan] *{overflow:hidden!important;touch-action:none!important}`, sheet.cssRules.length);
}
/** What a mouse on a Tink leaves to the browser (selecting text, scrolling): as it was before touch. */
const MOUSE_KEEPS = ".chat-transcript, .chat-composer, .is-scrollable-text, .fw-doc-excerpt, .card-answer, .fw-table-scroll, .fw-audio-tr-text, .fw-pdf-page-text, .fw-docx-body";

function isPointerOnNativeScrollbar(t: HTMLElement, clientX: number, clientY: number): boolean {
  for (let el = t.closest<HTMLElement>(SCROLLERS); el; el = el.parentElement?.closest<HTMLElement>(SCROLLERS) ?? null) {
    const r = el.getBoundingClientRect();
    const sx = r.width / Math.max(1, el.offsetWidth);
    const sy = r.height / Math.max(1, el.offsetHeight);
    if (el.offsetWidth > el.clientWidth + 1 && clientX >= r.left + el.clientWidth * sx - 3 && clientX <= r.right + 2) return true;
    if (el.offsetHeight > el.clientHeight + 1 && clientY >= r.top + el.clientHeight * sy - 3 && clientY <= r.bottom + 2) return true;
  }
  return false;
}

// Fingers on the Field. One finger moves what it lands on; two zoom and pan.
const touchPts = new Map<number, { x: number; y: number; t?: number }>();

/** No gesture outlives its fingers. What the page holds of fingers is let go of when the browser says none are down
 *  (all touches ended, wherever they were heard), when the page is left or hidden, when a first finger lands while the
 *  page still holds others, and when the browser counts fewer fingers than the page does (the oldest go). */
function resetGestures(): void {
  touchPts.clear();
  pinch = pinchHeld = scrollTouch = fingerScroll = wireTouch = null;
  touchSpent = false;
  if (activeDrag) abandonDrag();
  setDown();
}
const allUp = (e: TouchEvent) => e.touches.length === 0 && (touchPts.size || pinch || touchSpent) && resetGestures();
for (const t of ["touchend", "touchcancel"]) window.addEventListener(t, allUp as EventListener, { capture: true, passive: true });
window.addEventListener("touchstart", (e) => {
  const extra = touchPts.size - e.touches.length;
  if (extra > 0) for (const [id] of [...touchPts].sort((a, b) => (a[1].t ?? 0) - (b[1].t ?? 0)).slice(0, extra)) touchPts.delete(id);
  if (pinch && touchPts.size < 2) pinch = null;
}, { capture: true, passive: true });
for (const t of ["blur", "pagehide"]) window.addEventListener(t, resetGestures);
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && resetGestures());
/** Two fingers down: their distance and the zoom when the pinch began, and their last midpoint. */
let pinch: { d: number; z: number; x: number; y: number } | null = null;
/** A pinch ended with a finger still down: that finger does nothing until it lifts. */
let touchSpent = false;
let pinchEndedAt = -1e9;
/** A second finger landed while one moved a Tink: that drag, the first finger, and the fingers' first midpoint.
 *  If the second lifts before the two have moved, the first goes on moving the Tink. */
let pinchHeld: { drag: Extract<DragState, { kind: "card" }>; id: number; x: number; y: number } | null = null;
let selBeforeTouch: { cards: string[]; box: string | null } = { cards: [], box: null };

/** The browser took the touch, or a second finger landed: what the drag did is put back. Nothing is saved. */
function abandonDrag(): void {
  const drag = activeDrag;
  activeDrag = null;
  viewport.classList.remove("panning", "is-dragging");
  if (!wireConnectMode && !tapWireFromId) viewport.classList.remove("mode-wire");
  dropTargetBoxId = null;
  setDropTargetWire(null);
  setSnapWireTarget(null);
  wireTargetCardId = null;
  wireTargetSide = null;
  setDown();
  flushDragTranslates();
  if (!drag) return;
  if (drag.kind === "card") {
    window.clearTimeout(drag.wait);
    getMountedCardEl(drag.cardId)?.classList.remove("tk-lift");
    const card = cardOf(drag.cardId);
    const home = viewHomes.get(drag.cardId);
    viewHomes.delete(drag.cardId);
    getMountedCardEl(drag.cardId)?.classList.remove("tk-held");
    if (card) placeCard(card, home?.x ?? drag.origX, home?.y ?? drag.origY);
    for (const o of drag.others ?? []) {
      const oc = cardOf(o.id);
      if (oc) placeCard(oc, o.x, o.y);
    }
    for (const ob of drag.otherBoxes ?? []) {
      const b = boxOf(ob.id);
      if (b) {
        b.x = ob.x;
        b.y = ob.y;
        const bel = getMountedBoxEl(b.id);
        if (bel) (bel.style.left = `${b.x}px`), (bel.style.top = `${b.y}px`);
        spatialIndex.updateBoxPosition(b, [], measuredCardHeights);
      }
    }
  } else if (drag.kind === "box") {
    const restoreBox = (id: string, x: number, y: number, mems: Array<{ id: string; x: number; y: number }>) => {
      const b = boxOf(id);
      if (!b) return;
      b.x = x;
      b.y = y;
      const el = getMountedBoxEl(b.id);
      if (el) (el.style.left = `${b.x}px`), (el.style.top = `${b.y}px`);
      for (const m of mems) {
        const c = cardOf(m.id);
        if (c) placeCard(c, m.x, m.y);
      }
      spatialIndex.updateBoxPosition(b, [], measuredCardHeights);
    };
    restoreBox(drag.boxId, drag.origX, drag.origY, drag.memberOrigs);
    for (const ob of drag.otherBoxes ?? []) restoreBox(ob.id, ob.x, ob.y, ob.memberOrigs);
    for (const ec of drag.extraCards ?? []) {
      const c = cardOf(ec.id);
      if (c) placeCard(c, ec.x, ec.y);
    }
  } else if (drag.kind === "resize_card") {
    const card = cardOf(drag.cardId);
    if (card) {
      card.w = drag.was.w;
      card.h = drag.was.h;
      card.meta = drag.was.meta;
      renderAll();
      const h = getMountedCardEl(card.id)?.offsetHeight || card.h || drag.origH;
      measuredCardHeights.set(card.id, h);
      spatialIndex.updateCardPosition(card, h);
    }
  } else if (drag.kind === "resize_box") {
    const box = boxOf(drag.boxId);
    if (box) {
      box.w = drag.origW;
      box.h = drag.origH;
      spatialIndex.updateBoxPosition(box, [], measuredCardHeights);
    }
  } else if (drag.kind === "draw_box") {
    boxDrawPreview.style.display = "none";
  } else if (drag.kind === "draw_ink" || drag.kind === "erase_ink") {
    renderFieldInkNow();
  }
  renderAll();
}

/** The ways the scrollers under the finger (up to its Tink) hold more than they show. */
function overflowsUnder(t: HTMLElement, only = false): { x: boolean; y: boolean } {
  const way = { x: false, y: false };
  for (let el = t.closest<HTMLElement>(SCROLLERS); el; el = only ? null : el.parentElement?.closest<HTMLElement>(SCROLLERS) ?? null) {
    const s = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(s.overflowX)) way.x = true;
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(s.overflowY)) way.y = true;
  }
  return way;
}

// A scroller that overflows takes keyboard focus and lets a finger pan it the ways it overflows (or a
// scroller around it in the Tink does: data-pan, read by the touch-action rule above); one that does not
// is no tab stop and no scroller. Looked at when a Tink is drawn (a resize draws it again) or a picture
// in it arrives, a moment after, never per frame.
const drawnTinks: Node[] = [];
let drawnTimer = 0;
function lookAgain(nodes: Iterable<Node>): void {
  drawnTinks.push(...nodes);
  drawnTimer ||= window.setTimeout(() => {
    drawnTimer = 0;
    for (const t of drawnTinks.splice(0)) {
      if (!(t instanceof HTMLElement) || !t.isConnected) continue;
      for (const el of [t.closest<HTMLElement>(SCROLLERS), ...t.querySelectorAll<HTMLElement>(SCROLLERS)]) {
        if (!el) continue;
        const own = overflowsUnder(el, true);
        if (own.x || own.y) el.tabIndex = 0;
        else el.removeAttribute("tabindex");
        const way = overflowsUnder(el);
        const pan = `${way.x ? "x" : ""}${way.y ? "y" : ""}`;
        if (pan) el.dataset.pan = pan;
        else delete el.dataset.pan;
      }
    }
  }, 150);
}
new MutationObserver((changes) => {
  for (const m of changes) lookAgain(m.addedNodes);
}).observe(cardLayer, { childList: true, subtree: true });
cardLayer.addEventListener("load", (e) => lookAgain([(e.target as HTMLElement).closest(".field-card") ?? (e.target as Node)]), true);
void document.fonts?.ready.then(() => lookAgain([cardLayer]));

/** A finger came down on a scroller that overflows: its first 8 px say whether it scrolls or moves the Tink. */
let scrollTouch: { e: PointerEvent; x: number; y: number } | null = null;
/** A scroller the page moves with the finger (the browser cannot: it is not the one under the finger, or
 *  the first move was not plainly along it). */
let fingerScroll: { el: HTMLElement; sideways: boolean; at: number } | null = null;

/** The nearest scroller under t, itself first, that can still scroll the way a finger moved by d
 *  (sideways or up and down; d > 0 is right or down, which shows what is before). */
function scrollerFor(t: HTMLElement, sideways: boolean, d: number): HTMLElement | null {
  for (let el = t.closest<HTMLElement>(SCROLLERS); el; el = el.parentElement?.closest<HTMLElement>(SCROLLERS) ?? null) {
    if (!/auto|scroll/.test(getComputedStyle(el)[sideways ? "overflowX" : "overflowY"])) continue;
    const at = sideways ? el.scrollLeft : el.scrollTop;
    const end = sideways ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
    if (d > 0 ? at > 0 : at < end - 1) return el;
  }
  return null;
}
/** Whether a point lies inside what is seen of a scroller: its box, cut by every scroller around it. */
function seenAt(el: HTMLElement, x: number, y: number): boolean {
  for (let s: HTMLElement | null = el; s; s = s.parentElement?.closest<HTMLElement>(SCROLLERS) ?? null) {
    const r = s.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
  }
  return true;
}
/** Whether the styles let the browser pan under t that way. */
function browserPans(t: HTMLElement, sideways: boolean): boolean {
  const ta = getComputedStyle(t).touchAction;
  return ta === "auto" || ta === "manipulation" || ta.includes(sideways ? "pan-x" : "pan-y");
}
/** What the last finger came down on (pointer capture hides it from pointerup). */
let fingerDownOn: HTMLElement | null = null;
/** The last finger came down on a checklist row or a link in a Tink: its tap is the browser's click. */
let fingerOnOwn = false;
let ownMovedAt = -1e9;
/** One finger came down in wire mode: a Tink is chosen when it comes up alone. */
let wireTouch: PointerEvent | null = null;

/** In the shared view, a finger's tap on a picture opens it large. */
function openPictureTapped(): void {
  const img = fingerDownOn?.closest("img");
  if (img) renderHandlers.onOpenLightbox(img.dataset.ps || img.getAttribute("src") || "", img.alt);
}

function selectOnly(cardId: string): void {
  clearInkSelection();
  selectedCardIds.clear();
  selectedCardIds.add(cardId);
  selectedBoxId = null;
}

/** A finger's tap on a Tink selects it; after a long press (a phone's multi-select) it adds it or takes it away. */
function fingerPick(id: string, e: PointerEvent): void {
  if (dock?.multi()) {
    if (!selectedCardIds.delete(id)) selectedCardIds.add(id);
    selectedBoxId = null;
    return renderAll();
  }
  selectOnly(id);
  renderAll();
  fingerTapped(id, e);
}

/** In wire mode, a click or a lone finger's tap: wire to the Tink under it, else leave wire mode. True when wired. */
function finishTapWire(e: PointerEvent): boolean {
  if (sketchDrawMode) return true;
  const target = e.target as HTMLElement;
  const portTarget = target.closest<HTMLElement>("[data-port-out][data-port-side]");
  const cardEl = target.closest<HTMLElement>(".field-card");
  const fromId = tapWireFromId;
  const fromSide = tapWireFromSide;
  tapWireFromId = null;
  tapWireFromSide = undefined;
  setWireConnectMode(false);
  if (fromId && cardEl?.dataset.cardId && cardEl.dataset.cardId !== fromId) {
    const toId = cardEl.dataset.cardId;
    const pt = screenToWorld(e.clientX, e.clientY);
    const toRect = getRectForNode(snapshot.doc, toId, measuredCardHeights, spatialIndex);
    const explicitSide = portTarget?.dataset.portSide as WireSide | undefined;
    const toSide = explicitSide || (toRect ? nearestPortSide(toRect, pt.x, pt.y) : undefined);
    createOptimisticWire(fromId, toId, fromSide, toSide);
    showToast("Wired Tinks");
    return true;
  }
  const box = fromId && !cardEl ? boxWireEnd(e.clientX, e.clientY, fromId) : null;
  if (box) {
    createOptimisticWire(box.id, fromId!);
    showToast("Wired");
    return true;
  }
  return false;
}

/** A wire ended on a box (a finger's): a wire cannot point into a box, so the box gives the Tink what is in it. */
function boxWireEnd(clientX: number, clientY: number, fromId: string): Box | null {
  if (!dock?.on() || spatialIndex.boxById.has(fromId)) return null;
  const pt = screenToWorld(clientX, clientY);
  return findContainingBox(pt.x, pt.y);
}

/** A second finger landed: whatever the first was doing ends, and the Field follows both. */
function startPinch(): void {
  fingerTap = NO_TAP;
  const [p0, p1] = [...touchPts.entries()] as [[number, { x: number; y: number }], [number, { x: number; y: number }]];
  pinchHeld = activeDrag?.kind === "card" ? { drag: activeDrag, id: p0[0], x: (p0[1].x + p1[1].x) / 2, y: (p0[1].y + p1[1].y) / 2 } : null;
  if (activeDrag?.kind === "pan") {
    activeDrag = null;
    viewport.classList.remove("panning");
  } else abandonDrag();
  if (!(__SITE__ && viewing)) {
    selectedCardIds.clear();
    for (const id of selBeforeTouch.cards) selectedCardIds.add(id);
    selectedBoxId = selBeforeTouch.box;
  }
  const [a, b] = [...touchPts.values()] as [{ x: number; y: number }, { x: number; y: number }];
  pinch = { d: Math.hypot(b.x - a.x, b.y - a.y) || 1, z: camera.zoom, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  for (const id of touchPts.keys()) {
    try {
      viewport.setPointerCapture(id);
    } catch {
      // the pointer is already gone
    }
  }
  renderAll();
}

function movePinch(p: NonNullable<typeof pinch>): void {
  const [a, b] = [...touchPts.values()] as [{ x: number; y: number }, { x: number; y: number }];
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  if (pinchHeld && (Math.hypot(mx - pinchHeld.x, my - pinchHeld.y) > 8 || Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - p.d) > 8)) pinchHeld = null;
  camera.x += mx - p.x;
  camera.y += my - p.y;
  p.x = mx;
  p.y = my;
  zoomAtViewportPoint(mx, my, (p.z * Math.hypot(b.x - a.x, b.y - a.y)) / p.d);
  cameraByHand();
}

/** A finger lifted or was taken. True when the page has nothing more to do with it. */
function liftTouch(e: PointerEvent): boolean {
  if (e.pointerType !== "touch" || !touchPts.delete(e.pointerId)) return false;
  if (pinch) {
    const left = [...touchPts.values()];
    if (left.length >= 2) {
      // A third finger lifted: the pinch goes on from the two still down, with no jump.
      const [a, b] = left as [{ x: number; y: number }, { x: number; y: number }];
      pinch = { d: Math.hypot(b.x - a.x, b.y - a.y) || 1, z: camera.zoom, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    } else {
      pinch = null;
      pinchEndedAt = performance.now();
      const held = pinchHeld;
      pinchHeld = null;
      if (held && touchPts.has(held.id)) {
        // A brief second finger: the first goes on moving its Tink.
        activeDrag = held.drag;
        viewport.classList.add("is-dragging");
        const card = cardOf(held.drag.cardId);
        if (__SITE__ && viewing && card) {
          viewHomes.set(card.id, { x: card.x, y: card.y });
          getMountedCardEl(card.id)?.classList.add("tk-held");
        }
        return true;
      }
      touchSpent = left.length > 0;
      // The finger left down pans the Field from where it is now.
      if (left[0]) {
        activeDrag = { kind: "pan", startX: left[0].x, startY: left[0].y, camX: camera.x, camY: camera.y };
        viewport.classList.add("panning");
      }
    }
    return true;
  }
  if (touchSpent) {
    if (touchPts.size === 0) {
      touchSpent = false;
      if (activeDrag?.kind === "pan") activeDrag = null;
      viewport.classList.remove("panning");
    }
    pinchEndedAt = performance.now();
    return true;
  }
  return false;
}

// The browser may not claim a gesture the page has started, whatever the styles say.
// On a scroller that overflows, the first 8 px decide, once: along a way it scrolls, the browser
// scrolls it (with its own momentum); across, the page cancels the browser's scroll and moves the Tink.
const holdTouch = (e: TouchEvent) => {
  const st = scrollTouch;
  const t = e.touches.length === 1 ? e.touches[0]! : null;
  if (st && t) {
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (Math.hypot(dx, dy) >= 8) {
      scrollTouch = null;
      // The larger distance is the way (a tie is up and down). The scroller under the finger scrolls
      // if it can go that way from where it is, else the nearest one around it that can, else the
      // finger moves the Tink. Decided once; a scroll that reaches its end stops there.
      const sideways = Math.abs(dx) > Math.abs(dy);
      const target = st.e.target as HTMLElement;
      const el = scrollerFor(target, sideways, sideways ? dx : dy);
      const plain = Math.abs(sideways ? dx : dy) > Math.abs(sideways ? dy : dx);
      if (!el) {
        if (e.cancelable) e.preventDefault();
        onFieldPointerDown(st.e, true);
      } else if (el !== target.closest(SCROLLERS) || !plain || !seenAt(el, st.x, st.y) || !browserPans(target, sideways)) {
        // The browser would scroll only the scroller under the finger, only plainly along it, only
        // where the finger is inside what is seen of it (not on the line a scroller around it clips),
        // and only when its touch-action lets it (a Tink drawn a moment ago is not looked at yet).
        fingerScroll = { el, sideways, at: sideways ? st.x : st.y };
      }
    }
  }
  const fs = fingerScroll;
  if (fs && t) {
    const at = fs.sideways ? t.clientX : t.clientY;
    if (fs.sideways) fs.el.scrollLeft -= at - fs.at;
    else fs.el.scrollTop -= at - fs.at;
    fs.at = at;
  }
  if ((activeDrag || pinch || touchSpent || fs) && e.cancelable) e.preventDefault();
};
viewport.addEventListener("touchmove", holdTouch, { passive: false });

// After a pinch, a lifted finger is not a tap.
for (const type of ["click", "dblclick"]) {
  viewport.addEventListener(
    type,
    (e) => {
      // A row or a link a finger moved its Tink by is not ticked or opened either.
      if (touchSpent || pinch || performance.now() - pinchEndedAt < 350 || performance.now() - ownMovedAt < 350) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
}

viewport.addEventListener("pointerdown", (e) => onFieldPointerDown(e));
/** A long press: the Tink under the finger lifts (a light buzz, a shadow) and follows it. A locked one does not. */
function liftCard(d: Extract<DragState, { kind: "card" }>): void {
  if (cardOf(d.cardId)?.locked) return;
  window.clearTimeout(d.wait);
  d.wait = 0;
  d.lifted = true;
  navigator.vibrate?.(10);
  getMountedCardEl(d.cardId)?.classList.add("tk-lift");
}

function waitToLift(d: Extract<DragState, { kind: "card" }>): void {
  d.wait = window.setTimeout(() => activeDrag === d && liftCard(d), LIFT_MS);
}

/** A pointer came down on the Field. moveTink: a finger on a scroller went across it, so it moves the Tink. */
function onFieldPointerDown(e: PointerEvent, moveTink = false): void {
  const finger = e.pointerType === "touch";
  // Shift-clicking any Tink while focused in a text input inserts a [[tink:id|label]] tag at the caret without losing focus.
  if (!finger && e.shiftKey) {
    const ae = document.activeElement;
    if (ae instanceof HTMLTextAreaElement || (ae instanceof HTMLInputElement && (!ae.type || ae.type === "text" || ae.type === "search"))) {
      const targetEl = e.target as HTMLElement | null;
      const hitEl = targetEl?.closest<HTMLElement>(".field-card");
      const hitId = hitEl?.dataset.cardId || (isMacroMode ? spatialIndex.hitTestCardAt(screenToWorld(e.clientX, e.clientY).x, screenToWorld(e.clientX, e.clientY).y)?.id : undefined);
      const hostId = ae.closest<HTMLElement>(".field-card")?.dataset.cardId || (ae === studioTextarea ? studioCardId : null);
      const tagged = hitId && hitId !== hostId ? cardOf(hitId) : undefined;
      if (tagged && !targetEl?.closest("textarea, input")) {
        e.preventDefault();
        e.stopPropagation();
        const firstLine = tagged.text
          .replace(/\[\[file:[^\]]+\]\]/g, "")
          .replace(/\[\[tink:[^|\]]+\|?([^\]]*)\]\]/g, "$1")
          .split("\n")
          .map((l) => l.replace(/^[#*>\-\s]+/, "").replace(/\*\*/g, "").trim())
          .find(Boolean) || tagged.id;
        const label = firstLine.replace(/[|\]]/g, "").slice(0, 28).trim() || tagged.id;
        const start = ae.selectionStart ?? ae.value.length;
        const end = ae.selectionEnd ?? start;
        const pre = start > 0 && !/\s$/.test(ae.value.slice(0, start)) ? " " : "";
        const tok = `${pre}[[tink:${tagged.id}|${label}]] `;
        ae.value = ae.value.slice(0, start) + tok + ae.value.slice(end);
        const pos = start + tok.length;
        ae.setSelectionRange(pos, pos);
        ae.dispatchEvent(new Event("input", { bubbles: true }));
        showToast(`Tagged: ${label}`);
        return;
      }
    }
  }
  if (focusedCardId && (e.target as HTMLElement | null)?.closest<HTMLElement>(".field-card")?.dataset.cardId !== focusedCardId) {
    exitFocusMode();
  }
  if (finger && !moveTink) {
    // Drawing the Tink again can take the touched node out of the page; its touch events then stop there.
    e.target?.addEventListener("touchmove", holdTouch as EventListener, { passive: false });
    // A first finger: no other is down, whatever the page holds (a lift it never heard, from a node
    // taken out of the page under the finger). Without this, every finger after is a pinch's second.
    if (e.isPrimary && touchPts.size > 0) resetGestures();
    touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    fingerDownOn = e.target as HTMLElement;
    // Its end, heard where it began, even when that node is taken out of the page meanwhile.
    for (const t of ["touchend", "touchcancel"]) e.target?.addEventListener(t, allUp as EventListener, { once: true, passive: true });
    scrollTouch = null;
    if (touchPts.size === 1) {
      touchSpent = false;
      fingerScroll = null;
      selBeforeTouch = { cards: [...selectedCardIds], box: selectedBoxId };
    } else {
      wireTouch = null;
      fingerScroll = null;
      if (touchPts.size === 2 && !pinch) startPinch();
      return;
    }
    if (tapWireFromId) {
      wireTouch = e;
      // On a phone the finger may pan instead: wire mode stays on until a tap, Cancel or Wire again.
      if (dock?.on()) {
        activeDrag = { kind: "pan", startX: e.clientX, startY: e.clientY, camX: camera.x, camY: camera.y };
        viewport.setPointerCapture(e.pointerId);
      }
      return;
    }
  }
  if (e.button !== 0 && e.button !== 1) return;
  dismissSketchBoxPill();
  let target = e.target as HTMLElement;
  // The browser moves a finger that lands just off a Tink onto it: off a Tink, it is on what is under it.
  const under = finger ? document.elementFromPoint(e.clientX, e.clientY) : null;
  if (under instanceof HTMLElement && viewport.contains(under) && !under.closest(".field-card") && target.closest(".field-card") && !target.closest("button, input, textarea, select, label, a, :not(pre) > code")) target = under;
  const hitVideoEl = target.closest<HTMLVideoElement>("video");
  // A finger on a checklist row or a link in a Tink: a move takes the Tink, a tap is still the row's
  // or the link's own (the browser's click, so nothing selects and nothing captures the finger).
  const control = target.closest("button, input, textarea, select, label, a, :not(pre) > code");
  fingerOnOwn = finger && !!control?.closest(".field-card label, .field-card a, .field-card :not(pre) > code");
  if (hitVideoEl) {
    const vr = hitVideoEl.getBoundingClientRect();
    // Leave the bottom 44px native playback/scrub controls interactive; upper video body drags cleanly!
    if (e.clientY >= vr.bottom - 44) {
      return;
    }
  } else if ((!target.closest("[data-card-drag]") || target.closest("[data-prov-card]")) && control && !fingerOnOwn) {
    // The Re-tinked mark sits on the bar a Tink is dragged by, but it is a door: a press on it is its own.
    return;
  }
  if (finger && !moveTink && !sketchDrawMode && !boxDrawMode && target.closest(SCROLLERS)) {
    const way = overflowsUnder(target);
    if (way.x || way.y) {
      const st = (scrollTouch = { e, x: e.clientX, y: e.clientY });
      // Held still on a scroller as long: the Tink lifts all the same.
      window.setTimeout(() => {
        if (scrollTouch !== st) return;
        scrollTouch = null;
        onFieldPointerDown(e, true);
        if (activeDrag?.kind === "card") liftCard(activeDrag);
      }, LIFT_MS);
      return;
    }
  }
  if (!finger && !tapWireFromId && !sketchDrawMode && !boxDrawMode && !spacePressed && isPointerOnNativeScrollbar(target, e.clientX, e.clientY)) {
    return;
  }
  if (!finger && !tapWireFromId && !sketchDrawMode && !boxDrawMode && !spacePressed && target.closest(MOUSE_KEEPS)) {
    const hostCard = target.closest<HTMLElement>(".field-card");
    const isChatArea = Boolean(target.closest(".chat-transcript, .chat-composer"));
    const alreadySelectedCard = Boolean(hostCard?.dataset.cardId && selectedCardIds.has(hostCard.dataset.cardId));
    // Once a Tink is selected, dragging anywhere on its body moves it (no accidental text highlighting; Alt still selects text).
    if (!alreadySelectedCard || isChatArea || e.altKey) {
      if (!(__SITE__ && viewing) && hostCard?.dataset.cardId && !selectedCardIds.has(hostCard.dataset.cardId)) {
        if (!e.shiftKey) (clearInkSelection(), selectedCardIds.clear());
        selectedCardIds.add(hostCard.dataset.cardId);
        selectedBoxId = null;
        renderAll();
      }
      return;
    }
    e.preventDefault();
  }


  // 0. Direct Wire Selection (handle on pointerdown before pan capture or DOM redraw!)
  if (!spacePressed && !boxDrawMode && !tapWireFromId) {
    const wireGroup = (e.target as Element).closest?.("[data-wire-id]");
    if (wireGroup) {
      const wireId = wireGroup.getAttribute("data-wire-id")!;
      e.stopPropagation();
      // Selecting draws the wire again: the finger's lift must still reach the Field.
      if (finger) viewport.setPointerCapture(e.pointerId);
      renderHandlers.onSelectWire(wireId, e.clientX, e.clientY);
      return;
    }
  }

  if (selectedWireId) {
    closeWirePill(!(__SITE__ && viewing));
    renderAll();
  }

  if (studioOpen) {
    closeStudio(true, true);
  }

  // Tap-to-wire completion (mobile/touch & W-mode friendly!)
  if (tapWireFromId) {
    if (sketchDrawMode) return;
    if (finishTapWire(e)) return;
  }

  // 1a. Drawings: a selected one's corners and frame, a tap on one, a box drawn round several (Select, or Shift).
  if (!(__SITE__ && viewing) && !spacePressed && (!sketchDrawMode || sketchSelect) && inkDown(e, finger)) return;

  // 1b. Direct-on-Field Freehand Whiteboard Ink Mode
  if (sketchDrawMode && !spacePressed) {
    const pt = screenToWorld(e.clientX, e.clientY);
    const rx = Math.round(pt.x * 2) / 2;
    const ry = Math.round(pt.y * 2) / 2;
    if (sketchEraser) {
      const erasedIds = new Set<string>();
      const eraseRadius = Math.max(8, 12 / camera.zoom);
      for (const s of snapshot.doc.strokes ?? []) {
        if (strokeHitsPoint(s, rx, ry, eraseRadius)) erasedIds.add(s.id);
      }
      activeDrag = { kind: "erase_ink", erasedIds };
    } else {
      activeDrag = {
        kind: "draw_ink",
        stroke: {
          id: `ink_${Math.random().toString(36).slice(2, 10)}`,
          c: sketchInkColor,
          w: sketchInkWidth,
          pts: [rx, ry],
        },
      };
    }
    viewport.setPointerCapture(e.pointerId);
    renderFieldInkNow();
    return;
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

  // 2. Output Connector Port -> Start Wire Pull (4 sides!)
  const portOut = target.closest<HTMLElement>("[data-port-out]");
  if (portOut && !spacePressed) {
    const fromId = portOut.dataset.portOut!;
    const fromSide = (portOut.dataset.portSide as WireSide | undefined) || "right";
    const rect = getRectForNode(snapshot.doc, fromId, measuredCardHeights, spatialIndex);
    if (rect) {
      const anchor = getPortAnchor(rect, fromSide);
      const pt = screenToWorld(e.clientX, e.clientY);
      clearFocusedPort();
      activeDrag = {
        kind: "wire",
        fromId,
        fromSide,
        x1: anchor.x,
        y1: anchor.y,
        x2: pt.x,
        y2: pt.y,
        handle: portOut.hasAttribute("data-port-handle"),
      };
      viewport.classList.add("mode-wire", "is-dragging");
      viewport.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }
  }

  // 3. Universal Tink Resize Handle (e / s / se). A finger resizes only a selected Tink; on any
  // other, a drag from its edge or corner moves it.
  const resizeCard = target.closest<HTMLElement>("[data-resize-card]");
  if (resizeCard && !spacePressed && (!finger || selectedCardIds.has(resizeCard.dataset.resizeCard!)) && !cardOf(resizeCard.dataset.resizeCard!)?.locked) {
    const cardId = resizeCard.dataset.resizeCard!;
    const dir = (resizeCard.dataset.resizeDir as "e" | "s" | "se" | undefined) || "se";
    const card = cardOf(cardId);
    if (card) {
      const parsed = snapshot.parsed[card.id];
      const mountedEl = getMountedCardEl(card.id);
      const origW = effectiveCardWidth(card, parsed?.kind);
      const origH =
        measuredCardHeights.get(card.id) ||
        mountedEl?.offsetHeight ||
        card.h ||
        DEFAULT_CARD_H;
      clearFocusedPort();
      activeDrag = {
        kind: "resize_card",
        cardId,
        dir,
        isFramelessImg: isFramelessImageTink(card, parsed),
        startClientX: e.clientX,
        startClientY: e.clientY,
        origW,
        origH,
        origSize: card.meta?.textStyle?.size ?? 14,
        was: { w: card.w, h: card.h, meta: card.meta ? { ...card.meta, ...(card.meta.textStyle ? { textStyle: { ...card.meta.textStyle } } : {}) } : undefined },
      };
      viewport.classList.add("is-dragging");
      viewport.setPointerCapture(e.pointerId);
      return;
    }
  }

  const resizeBox = target.closest<HTMLElement>("[data-resize-box]");
  if (resizeBox && !spacePressed) {
    const boxId = resizeBox.dataset.resizeBox!;
    const box = boxOf(boxId);
    if (box && !box.locked && !box.collapsed) {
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

  const startCardDrag = (
    card: Card,
    isFinger: boolean,
    extra?: Partial<Extract<DragState, { kind: "card" }>>,
  ): Extract<DragState, { kind: "card" }> => {
    let deselectOthersOnClick = false;
    let toggleOffOnClick = false;
    if (!(__SITE__ && viewing) && !isFinger) {
      if (e.shiftKey) {
        if (selectedCardIds.has(card.id) && selectedCardIds.size > 1) toggleOffOnClick = true;
        else selectedCardIds.add(card.id);
      } else if (selectedCardIds.has(card.id) && selectedCardIds.size > 1) {
        deselectOthersOnClick = true;
      } else {
        clearInkSelection();
        selectedCardIds.clear();
        selectedCardIds.add(card.id);
      }
      selectedBoxId = null;
    }
    const others = !(__SITE__ && viewing) && selectedCardIds.size > 1
      ? [...selectedCardIds]
          .filter((id) => id !== card.id)
          .map((id) => cardOf(id))
          .filter((c): c is Card => Boolean(c && !c.locked))
          .map((c) => ({ id: c.id, x: c.x, y: c.y }))
      : undefined;
    const otherBoxes: Array<{ id: string; x: number; y: number }> = [];
    if (!(__SITE__ && viewing) && selectedCardIds.size > 1) {
      for (const b of spatialIndex.boxById.values()) {
        if (b.locked) continue;
        const mems = spatialIndex.membersByBoxId.get(b.id);
        if (mems && mems.size > 0 && [...mems].every((cid) => selectedCardIds.has(cid))) {
          otherBoxes.push({ id: b.id, x: b.x, y: b.y });
        }
      }
    }
    return {
      kind: "card",
      cardId: card.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: card.x,
      origY: card.y,
      ...(others?.length ? { others } : {}),
      ...(otherBoxes.length ? { otherBoxes } : {}),
      ...(deselectOthersOnClick ? { deselectOthersOnClick } : {}),
      ...(toggleOffOnClick ? { toggleOffOnClick } : {}),
      moved: false,
      ...extra,
    };
  };

  // 4. Card Selection & Drag
  if (sketchDrawMode && !spacePressed) return;
  const cardEl = target.closest<HTMLElement>(".field-card");
  if (cardEl && !spacePressed) {
    const cardId = cardEl.dataset.cardId!;
    const card = cardOf(cardId);
    if (card) {
      // A finger selects on its tap (pointerup), so a drag by finger leaves the selection as it was.
      activeDrag = startCardDrag(card, finger, {
        clickedVideoEl: hitVideoEl,
        waveEl: target.closest<HTMLElement>(".fw-wave-bars"),
      });
      // A finger lifts a Tink only after a long press (a locked one never); before that, a move pans.
      // The Tink being placed moves with one drag.
      if (finger) (placing?.id === cardId ? liftCard : waitToLift)(activeDrag);
      if (hitVideoEl) e.preventDefault();
      // A finger is held by what it landed on anyway; a row or a link keeps it, so its tap still clicks.
      if (!fingerOnOwn) viewport.setPointerCapture(e.pointerId);
      // A shared Field's Tink is only picked up: nothing to select, nothing to draw again.
      if (__SITE__ && viewing) {
        stopTween(`card:${cardId}`);
        if (!viewHomes.has(cardId)) viewHomes.set(cardId, { x: card.x, y: card.y });
        cardEl.classList.add("tk-held");
      } else renderAll();
      return;
    }
  }

  const startBoxDrag = (box: Box): Extract<DragState, { kind: "box" }> => {
    const memberIds = spatialIndex.membersByBoxId.get(box.id);
    const inMulti =
      selectedCardIds.size > 1 &&
      Boolean(memberIds && [...memberIds].some((cid) => selectedCardIds.has(cid)));
    if (!inMulti) selectedCardIds.clear();
    selectedBoxId = box.id;
    const coveredCards = new Set<string>();
    const memberOrigs: Array<{ id: string; x: number; y: number }> = [];
    if (memberIds) {
      for (const cid of memberIds) {
        const c = cardOf(cid);
        if (c && !c.locked) {
          memberOrigs.push({ id: c.id, x: c.x, y: c.y });
          coveredCards.add(c.id);
        }
      }
    }
    const otherBoxes: Array<{ id: string; x: number; y: number; memberOrigs: Array<{ id: string; x: number; y: number }> }> = [];
    const extraCards: Array<{ id: string; x: number; y: number }> = [];
    if (inMulti) {
      for (const ob of spatialIndex.boxById.values()) {
        if (ob.id === box.id || ob.locked) continue;
        const om = spatialIndex.membersByBoxId.get(ob.id);
        if (om && om.size > 0 && [...om].every((cid) => selectedCardIds.has(cid))) {
          const obMems: Array<{ id: string; x: number; y: number }> = [];
          for (const cid of om) {
            const c = cardOf(cid);
            if (c && !c.locked) {
              obMems.push({ id: c.id, x: c.x, y: c.y });
              coveredCards.add(c.id);
            }
          }
          otherBoxes.push({ id: ob.id, x: ob.x, y: ob.y, memberOrigs: obMems });
        }
      }
      for (const cid of selectedCardIds) {
        if (coveredCards.has(cid)) continue;
        const c = cardOf(cid);
        if (c && !c.locked) extraCards.push({ id: c.id, x: c.x, y: c.y });
      }
    }
    return {
      kind: "box",
      boxId: box.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: box.x,
      origY: box.y,
      memberOrigs,
      ...(otherBoxes.length ? { otherBoxes } : {}),
      ...(extraCards.length ? { extraCards } : {}),
      moved: false,
    };
  };

  // 5. Box Drag (header always drags; collapsed box body always drags; when a box is selected, anywhere inside the box body drags it too)
  const boxDragEl = target.closest<HTMLElement>("[data-box-drag]");
  const collapsedBoxEl = !boxDragEl ? target.closest<HTMLElement>(".field-box.is-collapsed") : null;
  const selectedBoxBodyEl =
    !boxDragEl && !collapsedBoxEl && selectedBoxId
      ? target.closest<HTMLElement>(`.field-box[data-box-id="${cssEsc(selectedBoxId)}"]`)
      : null;
  if ((boxDragEl || collapsedBoxEl || selectedBoxBodyEl) && !spacePressed && !(__SITE__ && viewing)) {
    const boxId = boxDragEl
      ? boxDragEl.dataset.boxDrag!
      : (collapsedBoxEl ?? selectedBoxBodyEl)!.dataset.boxId!;
    const box = boxOf(boxId);
    if (box && boxDragEl && target.closest(".box-title")) {
      const now = performance.now();
      const again = lastBoxTitleTap.id === boxId && now - lastBoxTitleTap.t < 450;
      lastBoxTitleTap = { id: boxId, t: again ? 0 : now };
      if (again) {
        e.preventDefault();
        startBoxTitleEdit(boxId);
        return;
      }
    }
    if (box) {
      e.preventDefault();
      activeDrag = startBoxDrag(box);
      viewport.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }
  }

  // 5b. Macro Mode Canvas Hit-Testing (match DOM z-order: cards sit above wires, wires hit in gaps!)
  if (isMacroMode && !spacePressed) {
    const pt = screenToWorld(e.clientX, e.clientY);
    const hitCard = spatialIndex.hitTestCardAt(pt.x, pt.y);
    if (hitCard && !(__SITE__ && viewing)) {
      activeDrag = startCardDrag(hitCard, false);
      if (finger) waitToLift(activeDrag);
      viewport.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }
    if (!(__SITE__ && viewing)) {
      for (const b of spatialIndex.boxById.values()) {
        if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
          activeDrag = startBoxDrag(b);
          viewport.setPointerCapture(e.pointerId);
          renderAll();
          return;
        }
      }
    }
    const hitWire = spatialIndex.hitTestWireAt(pt.x, pt.y, Math.min(12 / camera.zoom, 36));
    if (hitWire) {
      e.stopPropagation();
      if (finger) viewport.setPointerCapture(e.pointerId);
      renderHandlers.onSelectWire(hitWire.id, e.clientX, e.clientY);
      return;
    }
  }

  // 6. Pan Canvas
  if (wireConnectMode) setWireConnectMode(false);
  // On a phone a pan keeps the selection (its dock and its row stay); a tap on the Field clears it.
  if (!(finger && dock?.on())) {
    selectedCardIds.clear();
    selectedBoxId = null;
    clearInkSelection();
  }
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
}

viewport.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse") lastPointer = { x: e.clientX, y: e.clientY };
  if (e.pointerType === "touch" && touchPts.has(e.pointerId)) {
    touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    if (pinch) return movePinch(pinch);
    // After a pinch, the finger left down pans the Field (liftTouch set that up), and nothing else.
    if (touchPts.size > 1 || (touchSpent && activeDrag?.kind !== "pan")) return;
  }
  const drag = activeDrag;
  if (!drag) {
    updateFocusedPortOnHover(e.clientX, e.clientY, e.target as HTMLElement, e.altKey);
    return;
  }

  if (drag.kind === "pan") {
    // A finger that went 8 px or more pans: its lift is not a tap.
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= 8) {
      drag.moved = true;
      if (wireTouch?.pointerId === e.pointerId) wireTouch = null;
    }
    camera.x = drag.camX + (e.clientX - drag.startX);
    camera.y = drag.camY + (e.clientY - drag.startY);
    cameraByHand();
    return;
  }

  if (drag.kind === "draw_ink") {
    const pt = screenToWorld(e.clientX, e.clientY);
    const rx = Math.round(pt.x * 2) / 2;
    const ry = Math.round(pt.y * 2) / 2;
    const pts = drag.stroke.pts;
    const lx = pts[pts.length - 2]!;
    const ly = pts[pts.length - 1]!;
    const minStep = Math.max(0.8, 1.8 / camera.zoom);
    if (Math.hypot(rx - lx, ry - ly) >= minStep) {
      pts.push(rx, ry);
      renderFieldInkNow();
    }
    return;
  }

  if (drag.kind === "ink") return inkMove(drag, e);

  if (drag.kind === "erase_ink") {
    const pt = screenToWorld(e.clientX, e.clientY);
    const eraseRadius = Math.max(8, 12 / camera.zoom);
    let added = false;
    for (const s of snapshot.doc.strokes ?? []) {
      if (!drag.erasedIds.has(s.id) && strokeHitsPoint(s, pt.x, pt.y, eraseRadius)) {
        drag.erasedIds.add(s.id);
        added = true;
      }
    }
    if (added) renderFieldInkNow();
    return;
  }

  if (drag.kind === "card") {
    if (drag.wait) {
      // Not lifted yet: a finger that moves pans the Field instead.
      if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 8) return;
      window.clearTimeout(drag.wait);
      // A shared Field's Tink it landed on was only picked up: it is set down at once, not kept in the hand.
      if (viewHomes.delete(drag.cardId)) getMountedCardEl(drag.cardId)?.classList.remove("tk-held");
      viewport.classList.remove("is-dragging");
      viewport.classList.add("panning");
      activeDrag = { kind: "pan", startX: drag.startClientX, startY: drag.startClientY, camX: camera.x, camY: camera.y, moved: true };
      camera.x += e.clientX - drag.startClientX;
      camera.y += e.clientY - drag.startClientY;
      cameraByHand();
      return;
    }
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    const card = cardOf(drag.cardId);
    if (card?.locked) return;
    if (!drag.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
      drag.moved = true;
      viewport.classList.add("is-dragging");
    }
    if (card) {
      card.x = Math.round(drag.origX + dx);
      card.y = Math.round(drag.origY + dy);
      const h = measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H;
      spatialIndex.updateCardPosition(card, h);

      // O(1) GPU translate during drag + O(deg) incident wire update — zero layout thrash per frame!
      const el = getMountedCardEl(card.id);
      if (el) dragTranslate(el, card.x, card.y);
      if (drag.others) {
        for (const o of drag.others) {
          const oc = cardOf(o.id);
          if (!oc) continue;
          oc.x = Math.round(o.x + dx);
          oc.y = Math.round(o.y + dy);
          const oh = measuredCardHeights.get(oc.id) || oc.h || DEFAULT_CARD_H;
          spatialIndex.updateCardPosition(oc, oh);
          const oel = getMountedCardEl(oc.id);
          if (oel) dragTranslate(oel, oc.x, oc.y);
        }
      }
      if (drag.otherBoxes) {
        for (const ob of drag.otherBoxes) {
          const box = boxOf(ob.id);
          if (!box) continue;
          box.x = Math.round(ob.x + dx);
          box.y = Math.round(ob.y + dy);
          const bel = getMountedBoxEl(box.id);
          if (bel) dragTranslate(bel, box.x, box.y);
          spatialIndex.updateBoxPosition(box, [], measuredCardHeights);
        }
      }
      const hitBox = drag.otherBoxes?.length ? null : findContainingBox(card.x + card.w / 2, card.y + h / 2);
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
        // Its own wires, its neighbours' wires whose ends shifted, and wires it now crosses or no longer blocks.
        updateIncidentWireDom(wireLayer, spatialIndex.drainChangedWires(), buildRenderState(), renderHandlers);
      }
      let nextSpliceWireId: string | null = null;
      if (!(__SITE__ && viewing) && drag.moved && !drag.others?.length && !drag.otherBoxes?.length) {
        const ptr = screenToWorld(e.clientX, e.clientY);
        const hitW =
          spatialIndex.hitTestWireAt(card.x + card.w / 2, card.y + h / 2, Math.max(36, 26 / camera.zoom)) ||
          spatialIndex.hitTestWireAt(ptr.x, ptr.y, Math.max(24, 18 / camera.zoom));
        if (hitW && hitW.fromId !== card.id && hitW.toId !== card.id && hitW.fromId !== hitW.toId) {
          nextSpliceWireId = hitW.id;
        }
      }
      setDropTargetWire(nextSpliceWireId);
      let nextSnapTarget: { otherId: string; side: WireSide } | null = null;
      if (
        dropTargetWireId === null &&
        !(__SITE__ && viewing) &&
        drag.moved &&
        !drag.others?.length &&
        !drag.otherBoxes?.length &&
        !isMacroMode
      ) {
        const ptr = screenToWorld(e.clientX, e.clientY);
        const halo = Math.max(28, 22 / camera.zoom);
        const cVis = getVisualCardRect(card, h);
        const qPad = halo + 40;
        const near = spatialIndex.queryViewport(
          Math.min(ptr.x, cVis.x) - qPad,
          Math.min(ptr.y, cVis.y) - qPad,
          Math.max(ptr.x, cVis.x + cVis.w) + qPad,
          Math.max(ptr.y, cVis.y + cVis.h) + qPad,
        );
        let bestDist = halo;
        for (const other of near.cards) {
          if (other.id === card.id || !getMountedCardEl(other.id)) continue;
          const oh = measuredCardHeights.get(other.id) || other.h || DEFAULT_CARD_H;
          const oRect = { x: other.x, y: other.y, w: other.w, h: oh };
          const oVis = getVisualCardRect(other, oh);
          for (const s of WIRE_SIDES) {
            const opp = oppositeWireSide(s);
            const visAnchor = getPortAnchor(oVis, s);
            const outerAnchor = getPortAnchor(oRect, s);
            const dragEdge = getPortAnchor(cVis, opp);
            const d = Math.min(
              Math.hypot(ptr.x - visAnchor.x, ptr.y - visAnchor.y),
              Math.hypot(ptr.x - outerAnchor.x, ptr.y - outerAnchor.y),
              Math.hypot(dragEdge.x - visAnchor.x, dragEdge.y - visAnchor.y),
            );
            if (d <= bestDist) {
              bestDist = d;
              nextSnapTarget = { otherId: other.id, side: s };
            }
          }
        }
      }
      setSnapWireTarget(nextSnapTarget, card, h);
    }
    return;
  }

  if (drag.kind === "box") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    const box = boxOf(drag.boxId);
    if (box?.locked) return;
    if (!drag.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
      drag.moved = true;
      viewport.classList.add("is-dragging");
    }
    if (box) {
      box.x = Math.round(drag.origX + dx);
      box.y = Math.round(drag.origY + dy);
      const boxEl = getMountedBoxEl(box.id);
      if (boxEl) dragTranslate(boxEl, box.x, box.y);
      const movedMembers: Card[] = [];
      for (const m of drag.memberOrigs) {
        const mc = cardOf(m.id);
        if (mc) {
          mc.x = Math.round(m.x + dx);
          mc.y = Math.round(m.y + dy);
          movedMembers.push(mc);
          const mcEl = getMountedCardEl(mc.id);
          if (mcEl) dragTranslate(mcEl, mc.x, mc.y);
        }
      }
      spatialIndex.updateBoxPosition(box, movedMembers, measuredCardHeights);
      if (drag.otherBoxes) {
        for (const ob of drag.otherBoxes) {
          const obox = boxOf(ob.id);
          if (!obox) continue;
          obox.x = Math.round(ob.x + dx);
          obox.y = Math.round(ob.y + dy);
          const obEl = getMountedBoxEl(obox.id);
          if (obEl) dragTranslate(obEl, obox.x, obox.y);
          const obMoved: Card[] = [];
          for (const m of ob.memberOrigs) {
            const mc = cardOf(m.id);
            if (!mc) continue;
            mc.x = Math.round(m.x + dx);
            mc.y = Math.round(m.y + dy);
            obMoved.push(mc);
            const mcEl = getMountedCardEl(mc.id);
            if (mcEl) dragTranslate(mcEl, mc.x, mc.y);
          }
          spatialIndex.updateBoxPosition(obox, obMoved, measuredCardHeights);
        }
      }
      if (drag.extraCards) {
        for (const ec of drag.extraCards) {
          const c = cardOf(ec.id);
          if (!c) continue;
          c.x = Math.round(ec.x + dx);
          c.y = Math.round(ec.y + dy);
          spatialIndex.updateCardPosition(c, measuredCardHeights.get(c.id) || c.h || DEFAULT_CARD_H);
          const cel = getMountedCardEl(c.id);
          if (cel) dragTranslate(cel, c.x, c.y);
        }
      }
      if (isMacroMode) {
        scheduleViewportFrame();
      } else {
        updateIncidentWireDom(wireLayer, spatialIndex.drainChangedWires(), buildRenderState(), renderHandlers);
      }
    }
    return;
  }

  if (drag.kind === "resize_card") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    const card = cardOf(drag.cardId);
    if (card) {
      const kind = snapshot.parsed[card.id]?.kind || "idea";
      const minW = kind === "chat" ? 280 : drag.isFramelessImg ? 88 : 150;
      const minH = kind === "chat" ? 240 : kind === "shell" ? 140 : 60;
      if (drag.dir === "e") {
        card.w = Math.max(minW, Math.round(drag.origW + dx));
        card.meta = { ...(card.meta ?? {}), userResized: true };
      } else if (drag.dir === "s") {
        card.w = drag.origW;
        card.h = Math.max(minH, Math.round(drag.origH + dy));
        card.meta = { ...(card.meta ?? {}), userResizedH: true };
      } else if (drag.isFramelessImg && !e.altKey && drag.origW > 0 && drag.origH > 0) {
        const scale = Math.max(minW / drag.origW, (drag.origW + dx) / drag.origW);
        card.w = Math.max(minW, Math.round(drag.origW * scale));
        card.h = Math.max(minH, Math.round(drag.origH * scale));
        card.meta = { ...(card.meta ?? {}), userResized: true, userResizedH: true };
      } else if (e.shiftKey && kind !== "chat" && kind !== "shell" && drag.origW > 0) {
        const scale = Math.max(minW / drag.origW, (drag.origW + dx) / drag.origW);
        card.w = Math.max(minW, Math.round(drag.origW * scale));
        const nextSize = clamp(Math.round(drag.origSize * scale), 10, 96);
        const nextTs = cleanTextStyle({ ...(card.meta?.textStyle ?? {}), size: nextSize });
        card.meta = { ...(card.meta ?? {}), userResized: true, ...(nextTs ? { textStyle: nextTs } : {}) };
      } else {
        card.w = Math.max(minW, Math.round(drag.origW + dx));
        card.h = Math.max(minH, Math.round(drag.origH + dy));
        card.meta = { ...(card.meta ?? {}), userResized: true, userResizedH: true };
      }
      renderAll();
      const mountedEl = getMountedCardEl(card.id);
      const effH = mountedEl?.offsetHeight || card.h || drag.origH;
      measuredCardHeights.set(card.id, effH);
      spatialIndex.updateCardPosition(card, effH);
      updateIncidentWireDom(wireLayer, spatialIndex.drainChangedWires(), buildRenderState(), renderHandlers);
    }
    return;
  }

  if (drag.kind === "resize_box") {
    const dx = (e.clientX - drag.startClientX) / camera.zoom;
    const dy = (e.clientY - drag.startClientY) / camera.zoom;
    const box = boxOf(drag.boxId);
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
    const hoveredEl = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const hoveredPort = hoveredEl?.closest<HTMLElement>("[data-port-out][data-port-side]");
    const hit =
      (hoveredPort &&
        hoveredPort.dataset.portOut &&
        cardOf(hoveredPort.dataset.portOut)) ||
      spatialIndex.hitTestCardAt(pt.x, pt.y);
    if (hit && hit.id !== drag.fromId) {
      wireTargetCardId = hit.id;
      const hitRect = getRectForNode(snapshot.doc, hit.id, measuredCardHeights, spatialIndex);
      const portSide =
        hoveredPort && hoveredPort.dataset.portOut === hit.id
          ? (hoveredPort.dataset.portSide as WireSide | undefined)
          : undefined;
      wireTargetSide = portSide || (hitRect ? nearestPortSide(hitRect, pt.x, pt.y) : "left");
      if (hitRect && wireTargetSide) {
        const snapPt = getPortAnchor(hitRect, wireTargetSide);
        drag.x2 = snapPt.x;
        drag.y2 = snapPt.y;
      } else {
        drag.x2 = pt.x;
        drag.y2 = pt.y;
      }
    } else {
      wireTargetCardId = null;
      wireTargetSide = null;
      drag.x2 = pt.x;
      drag.y2 = pt.y;
    }
    // A finger over a box (and no Tink): the box is marked, as for a Tink dropped in it.
    const box = !wireTargetCardId ? boxWireEnd(e.clientX, e.clientY, drag.fromId) : null;
    if ((box?.id ?? null) !== dropTargetBoxId) {
      dropTargetBoxId = box?.id ?? null;
      renderBoxes(boxLayer, buildRenderState(undefined, undefined, undefined), renderHandlers);
    }
    scheduleViewportFrame();
  }
});

viewport.addEventListener("pointerleave", () => {
  clearFocusedPort();
});

viewport.addEventListener("lostpointercapture", (e) => {
  // Only the Field's own capture, lost while held (not a node's implicit one, handed over to the Field).
  if (e.target === viewport && e.pointerType === "touch" && touchPts.has(e.pointerId)) viewport.dispatchEvent(new PointerEvent("pointercancel", e));
});

viewport.addEventListener("pointercancel", (e) => {
  if (scrollTouch?.e.pointerId === e.pointerId) scrollTouch = null;
  if (wireTouch?.pointerId === e.pointerId) wireTouch = null;
  if (e.pointerType === "touch") fingerScroll = null;
  if (!liftTouch(e)) abandonDrag();
});

viewport.addEventListener("pointerup", (e) => {
  // A lone finger that neither scrolled nor moved: a tap. It selects its Tink, or finishes a wire.
  const tapped = scrollTouch?.e.pointerId === e.pointerId ? scrollTouch.e : null;
  const wired = wireTouch?.pointerId === e.pointerId ? wireTouch : null;
  scrollTouch = null;
  wireTouch = null;
  if (e.pointerType === "touch") fingerScroll = null;
  if (liftTouch(e)) return;
  if (wired && activeDrag?.kind === "pan") activeDrag = null;
  if (wired && tapWireFromId) {
    // A tap that wired nothing has left wire mode, as a click there does: it is the first of a double tap.
    if (!finishTapWire(wired)) fingerTapped((wired.target as HTMLElement).closest<HTMLElement>(".field-card")?.dataset.cardId ?? FIELD_TAP, e);
    renderAll();
    return;
  }
  if (tapped) {
    const id = (tapped.target as HTMLElement).closest<HTMLElement>(".field-card")?.dataset.cardId;
    if ((__SITE__ && viewing)) id && onButtonFace(e) ? followButton(id) : openPictureTapped();
    else if (id && !fingerOnOwn) fingerPick(id, e);
    return;
  }
  if (!activeDrag) return;
  const drag = activeDrag;
  activeDrag = null;
  viewport.classList.remove("panning", "is-dragging");
  if (!wireConnectMode && !tapWireFromId) {
    viewport.classList.remove("mode-wire");
  }

  // A finger's tap on the empty Field (it went down to pan and did not move).
  if (drag.kind === "pan" && e.pointerType === "touch") {
    if (fingerOnOwn) ownMovedAt = performance.now();
    if (drag.moved) return void (fingerTap = NO_TAP);
    if (dock?.on() && (selectedCardIds.size || selectedBoxId || selectedInk.size)) {
      clearInkSelection();
      selectedCardIds.clear();
      selectedBoxId = null;
      dock.setMulti(false);
      renderAll();
    }
    fingerTapped(FIELD_TAP, e);
    return;
  }

  if (drag.kind === "card") {
    flushDragTranslates();
    window.clearTimeout(drag.wait);
    getMountedCardEl(drag.cardId)?.classList.remove("tk-lift");
    if (drag.lifted && !drag.moved && !(__SITE__ && viewing) && dock?.on()) {
      // Lifted and put down where it was: it is taken, and a selection starts (taps add and take away).
      if (!dock?.multi()) selectedCardIds.clear();
      selectedBoxId = null;
      selectedCardIds.add(drag.cardId);
      ownMovedAt = performance.now();
      return dock?.take(drag.cardId);
    }
    if (drag.moved && fingerOnOwn && e.pointerType === "touch") ownMovedAt = performance.now();
    if (!drag.moved && drag.waveEl) {
      // A mouse's press selects, which draws the Tink again: the waveform under the pointer now.
      const wave = drag.waveEl.isConnected ? drag.waveEl : document.elementFromPoint(e.clientX, e.clientY)?.closest(".fw-wave-bars");
      wave?.dispatchEvent(new CustomEvent("tk-seek", { detail: e.clientX }));
    }
    if (!drag.moved && drag.clickedVideoEl) {
      if (drag.clickedVideoEl.paused) {
        void drag.clickedVideoEl.play().catch(() => {});
      } else {
        drag.clickedVideoEl.pause();
      }
      return;
    }
    if (__SITE__ && viewing) {
      dropTargetBoxId = null;
      glideHome(drag.cardId);
      // Read-only: a press on a button that did not move follows it.
      if (!drag.moved && onButtonFace(e)) return followButton(drag.cardId);
      if (!drag.moved && e.pointerType === "touch") openPictureTapped();
      return;
    }
    if (!drag.moved && e.pointerType === "touch") {
      // A tap on a row or a link is theirs (the browser's click ticks or opens): nothing more here.
      if (fingerOnOwn) return renderAll();
      return fingerPick(drag.cardId, e);
    } else if (e.pointerType === "touch") {
      // A Tink a finger put down lies on top of what it was put on, as a selected one does after a
      // mouse (a finger's drop selects nothing). Raised in place: moving it in the page would lose
      // its scrollers' places and reload anything framed in it.
      for (const el of document.querySelectorAll<HTMLElement>(".field-card[style*=z-index]")) el.style.zIndex = "";
      const el = getMountedCardEl(drag.cardId);
      if (el) el.style.zIndex = "16";
    }
    const card = cardOf(drag.cardId);
    const spliceWireId = dropTargetWireId;
    const snapTarget = spliceWireId ? null : snapWireTarget;
    dropTargetBoxId = null;
    setDropTargetWire(null);
    setSnapWireTarget(null);
    if (!drag.moved) {
      if (drag.toggleOffOnClick) selectedCardIds.delete(drag.cardId);
      else if (drag.deselectOthersOnClick) {
        selectedCardIds.clear();
        selectedCardIds.add(drag.cardId);
      }
    }
    if (card && drag.moved) {
      const snapOther =
        snapTarget && !drag.others?.length && !drag.otherBoxes?.length
          ? cardOf(snapTarget.otherId)
          : undefined;
      if (snapTarget && snapOther && snapOther.id !== card.id) {
        const otherH = measuredCardHeights.get(snapOther.id) || snapOther.h || DEFAULT_CARD_H;
        const cardH = measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H;
        const oVis = getVisualCardRect(snapOther, otherH);
        const cVis = getVisualCardRect(card, cardH);
        const oPadR = Math.max(0, snapOther.x + snapOther.w - (oVis.x + oVis.w));
        const oPadL = Math.max(0, oVis.x - snapOther.x);
        const oPadB = Math.max(0, snapOther.y + otherH - (oVis.y + oVis.h));
        const oPadT = Math.max(0, oVis.y - snapOther.y);
        const cPadL = Math.max(0, cVis.x - card.x);
        const cPadR = Math.max(0, card.x + card.w - (cVis.x + cVis.w));
        const cPadT = Math.max(0, cVis.y - card.y);
        const cPadB = Math.max(0, card.y + cardH - (cVis.y + cVis.h));
        const gapR = Math.max(18, 68 - oPadR - cPadL);
        const gapL = Math.max(18, 68 - oPadL - cPadR);
        const gapB = Math.max(18, 48 - oPadB - cPadT);
        const gapT = Math.max(18, 48 - oPadT - cPadB);
        let sx =
          snapTarget.side === "right"
            ? snapOther.x + snapOther.w + gapR
            : snapTarget.side === "left"
              ? snapOther.x - card.w - gapL
              : snapOther.x + (oVis.x - snapOther.x) + (oVis.w - cVis.w) / 2 - (cVis.x - card.x);
        let sy =
          snapTarget.side === "bottom"
            ? snapOther.y + otherH + gapB
            : snapTarget.side === "top"
              ? snapOther.y - cardH - gapT
              : snapOther.y + (oVis.y - snapOther.y) + (oVis.h - cVis.h) / 2 - (cVis.y - card.y);
        const horizontal = snapTarget.side === "right" || snapTarget.side === "left";
        for (let pass = 0; pass < 12; pass++) {
          let hit: { x: number; y: number; w: number; h: number } | null = null;
          const q = spatialIndex.queryViewport(sx - 8, sy - 8, sx + card.w + 8, sy + cardH + 8);
          for (const oc of q.cards) {
            if (oc.id === card.id) continue;
            const och = measuredCardHeights.get(oc.id) || oc.h || DEFAULT_CARD_H;
            if (sx < oc.x + oc.w + 12 && sx + card.w + 12 > oc.x && sy < oc.y + och + 12 && sy + cardH + 12 > oc.y) {
              hit = { x: oc.x, y: oc.y, w: oc.w, h: och };
              break;
            }
          }
          if (!hit) break;
          if (horizontal) sy = hit.y + hit.h + 24;
          else sx = hit.x + hit.w + 24;
        }
        card.x = Math.round(sx);
        card.y = Math.round(sy);
        spatialIndex.updateCardPosition(card, cardH);
      }
      const movedCards: Card[] = [card];
      if (drag.others) {
        for (const o of drag.others) {
          const oc = cardOf(o.id);
          if (oc) movedCards.push(oc);
        }
      }
      const movedBoxIds = new Set((drag.otherBoxes ?? []).map((b) => b.id));
      for (const mc of movedCards) {
        if (mc.boxId && movedBoxIds.has(mc.boxId)) continue;
        const mh = measuredCardHeights.get(mc.id) || mc.h || DEFAULT_CARD_H;
        const hitBox = findContainingBox(mc.x + mc.w / 2, mc.y + mh / 2);
        const prevBoxId = mc.boxId;
        const nextBoxId = hitBox ? hitBox.id : null;
        mc.boxId = nextBoxId;
        if (prevBoxId !== nextBoxId) {
          if (prevBoxId) spatialIndex.membersByBoxId.get(prevBoxId)?.delete(mc.id);
          if (nextBoxId) {
            let set = spatialIndex.membersByBoxId.get(nextBoxId);
            if (!set) {
              set = new Set<string>();
              spatialIndex.membersByBoxId.set(nextBoxId, set);
            }
            set.add(mc.id);
          }
        }
      }
      saveLocalCache(snapshot);
      for (const ob of drag.otherBoxes ?? []) {
        const b = boxOf(ob.id);
        if (b) syncMoveBox(b);
      }
      for (const mc of movedCards) {
        if (mc.boxId && movedBoxIds.has(mc.boxId)) continue;
        syncMoveCard(mc);
      }
      if (spliceWireId && !drag.others?.length && !drag.otherBoxes?.length) {
        const origW = wireOf(spliceWireId) ?? snapshot.doc.wires.find((w) => w.id === spliceWireId);
        if (origW && origW.fromId !== card.id && origW.toId !== card.id && origW.fromId !== origW.toId) {
          const fromId = origW.fromId;
          const toId = origW.toId;
          const kind = origW.kind;
          const label = origW.label;
          const fromSide = origW.fromSide;
          const toSide = origW.toSide;
          const live = origW.live;
          optimisticRemoveWire(origW.id);
          void (async () => {
            try {
              await syncRev({ action: "delete_wire", wireId: origW.id });
              await transport.sync(
                withClientRev({
                  action: "put_wire",
                  field: currentField,
                  wire: {
                    fromId,
                    toId: card.id,
                    kind,
                    label,
                    ...(live ? { live: true } : {}),
                    ...(fromSide ? { fromSide } : {}),
                  },
                }),
              );
              await transport.sync(
                withClientRev({
                  action: "put_wire",
                  field: currentField,
                  wire: {
                    fromId: card.id,
                    toId,
                    kind,
                    label: "",
                    ...(live ? { live: true } : {}),
                    ...(toSide ? { toSide } : {}),
                  },
                }),
              );
              showToast("Inserted Tink into wire");
            } catch (err) {
              showToast(String(err));
            }
          })();
        }
      } else if (snapTarget && !drag.others?.length && !drag.otherBoxes?.length && snapTarget.otherId !== card.id) {
        const opp = oppositeWireSide(snapTarget.side);
        if (snapTarget.side === "right" || snapTarget.side === "bottom") {
          createOptimisticWire(snapTarget.otherId, card.id, snapTarget.side, opp);
        } else {
          createOptimisticWire(card.id, snapTarget.otherId, opp, snapTarget.side);
        }
        showToast("Snapped & wired");
      }
    }
    renderAll();
    return;
  }

  if (drag.kind === "box") {
    flushDragTranslates();
    const box = boxOf(drag.boxId);
    if (box && drag.moved) {
      saveLocalCache(snapshot);
      syncMoveBox(box);
      for (const ob of drag.otherBoxes ?? []) {
        const obox = boxOf(ob.id);
        if (obox) syncMoveBox(obox);
      }
      for (const ec of drag.extraCards ?? []) {
        const c = cardOf(ec.id);
        if (c) syncMoveCard(c);
      }
    }
    renderAll();
    return;
  }

  if (drag.kind === "resize_card") {
    const card = cardOf(drag.cardId);
    // A press on the handle that changed nothing sends nothing.
    const w = drag.was;
    const tsDiff = !sameTextStyle(card?.meta?.textStyle, w.meta?.textStyle);
    if (card && (card.w !== w.w || card.h !== w.h || card.meta?.userResized !== w.meta?.userResized || card.meta?.userResizedH !== w.meta?.userResizedH || tsDiff)) {
      saveLocalCache(snapshot);
      syncMoveCard(card, { userResized: card.meta?.userResized, userResizedH: card.meta?.userResizedH });
      if (tsDiff) {
        void transport
          .sync(
            withClientRev({
              action: "put_card",
              field: currentField,
              card: { id: card.id, text: card.text, color: card.color, x: card.x, y: card.y, w: card.w, meta: { textStyle: card.meta?.textStyle } },
            }),
          )
          .catch(toastErr);
      }
    }
    return;
  }

  if (drag.kind === "resize_box") {
    const box = boxOf(drag.boxId);
    if (box && (box.w !== drag.origW || box.h !== drag.origH)) {
      saveLocalCache(snapshot);
      syncMoveBox(box);
    }
    return;
  }

  if (drag.kind === "draw_ink") {
    const stroke = drag.stroke;
    // Strokes drawn in one go (each begun within 1.5 s of the last) belong together.
    const t = performance.now();
    inkGo = t - inkGo.t < 1500 ? { g: inkGo.g, t } : { g: `g_${Math.random().toString(36).slice(2, 10)}`, t };
    stroke.g = inkGo.g;
    if (stroke.pts.length >= 2) {
      snapshot.doc.strokes = [...(snapshot.doc.strokes ?? []), stroke];
      saveLocalCache(snapshot);
      renderFieldInkNow();
      void syncRev({ action: "put_stroke", stroke })
        .catch(toastErr);
      maybeOfferSketchBoxPill(stroke);
    }
    return;
  }

  if (drag.kind === "ink") return inkUp(drag);

  if (drag.kind === "erase_ink") {
    const ids = Array.from(drag.erasedIds);
    if (ids.length > 0 && snapshot.doc.strokes) {
      snapshot.doc.strokes = snapshot.doc.strokes.filter((s) => !drag.erasedIds.has(s.id));
      saveLocalCache(snapshot);
      renderFieldInkNow();
      void syncRev({ action: "delete_strokes", strokeIds: ids })
        .catch(toastErr);
    } else {
      renderFieldInkNow();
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

    void ask({
      title: "New box",
      input: { label: "Box title", value: `Group ${snapshot.doc.boxes.length + 1}` },
      ok: "Add box",
    }).then((title) => {
      if (title === null) return;
      void transport
        .sync({
          action: "put_box",
          field: currentField,
          box: { title: String(title) || "Box", x, y, w, h, color: "sky" },
        })
        .catch(toastErr);
    });
    return;
  }

  if (drag.kind === "wire") {
    const toId = wireTargetCardId;
    const toSide = wireTargetSide ?? undefined;
    wireTargetCardId = null;
    wireTargetSide = null;
    if (wireConnectMode) setWireConnectMode(false);
    const toBox = dropTargetBoxId;
    dropTargetBoxId = null;
    if (toId && toId !== drag.fromId) {
      createOptimisticWire(drag.fromId, toId, drag.fromSide, toSide);
    } else if (toBox) {
      createOptimisticWire(toBox, drag.fromId);
    } else if (drag.handle) {
      renderAll();
    } else if (!toId && Math.hypot(drag.x2 - drag.x1, drag.y2 - drag.y1) >= 24) {
      const vx = drag.x2 - drag.x1;
      const vy = drag.y2 - drag.y1;
      let inferredToSide: WireSide;
      let cardX: number;
      let cardY: number;
      if (Math.abs(vx) >= Math.abs(vy)) {
        if (vx >= 0) {
          inferredToSide = "left";
          cardX = drag.x2;
          cardY = drag.y2 - DEFAULT_CARD_H / 2;
        } else {
          inferredToSide = "right";
          cardX = drag.x2 - DEFAULT_CARD_W;
          cardY = drag.y2 - DEFAULT_CARD_H / 2;
        }
      } else if (vy >= 0) {
        inferredToSide = "top";
        cardX = drag.x2 - DEFAULT_CARD_W / 2;
        cardY = drag.y2;
      } else {
        inferredToSide = "bottom";
        cardX = drag.x2 - DEFAULT_CARD_W / 2;
        cardY = drag.y2 - DEFAULT_CARD_H;
      }
      openStudioForNewCard(cardX, cardY, "", false, {
        fromId: drag.fromId,
        fromSide: drag.fromSide,
        toSide: inferredToSide,
        anchorX: drag.x1,
        anchorY: drag.y1,
        dropX: drag.x2,
        dropY: drag.y2,
      });
    } else {
      renderAll();
    }
  }
});

// ---- Box title: edit in place (double-click or double-tap the title) ----
let lastBoxTitleTap = { id: "", t: 0 };

function startBoxTitleEdit(boxId: string): void {
  const el = getMountedBoxEl(boxId);
  const box = boxOf(boxId);
  const span = el?.querySelector<HTMLElement>(".box-title");
  if (!el || !box || !span) return;
  const input = h("input", { class: "box-title-input", type: "text", "aria-label": "Box name", maxlength: "200" });
  input.value = box.title || "";
  const was = input.value;
  let done = false;
  const finish = (save: boolean) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    const changed = save && v !== "" && v !== box.title;
    input.replaceWith(span);
    if (changed) {
      span.textContent = v;
      renderHandlers.onSetBox(boxId, based({ title: v }, was));
    }
  };
  input.addEventListener("pointerdown", (ev) => ev.stopPropagation());
  input.addEventListener("dblclick", (ev) => ev.stopPropagation());
  input.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Enter" && !ev.isComposing) {
      ev.preventDefault();
      finish(true);
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      finish(false);
    }
  });
  input.addEventListener("blur", () => finish(true));
  span.replaceWith(input);
  input.focus();
  input.select();
}

// Double-click canvas -> new card; double-click card -> Studio (or Focus Mode for /sh!)
viewport.addEventListener("dblclick", (e) => {
  // A finger's double tap was already handled on its second tap (pointerup).
  if (performance.now() - fingerDoubleAt < 800) return;
  // A finger's last tap was not the second of a double tap (the browser may pair taps the page does not).
  if (performance.now() - fingerTap.t < 500) return;
  // Pointer capture (taken on pointerdown) retargets the event to the viewport itself;
  // what was double-clicked is whatever sits under the pointer.
  const target = (
    e.target === viewport ? (document.elementFromPoint(e.clientX, e.clientY) ?? viewport) : e.target
  ) as HTMLElement;
  onFieldDouble(target, e.clientX, e.clientY);
});

/** Two taps of one finger on the same Tink, or both on the empty Field, within 300 ms and 24 px: a
 *  double tap, whether or not the browser sends dblclick. */
// Long ago, not at 0: the page's clock starts at 0, so a time of 0 would be "just now" for its first half second
// and a mouse's double click then would be taken for a finger's stray tap.
const NO_TAP = { id: "", t: -1e9, x: 0, y: 0 };
/** What a tap on the empty Field is recorded as (no Tink has this id). */
const FIELD_TAP = " field";
let fingerTap = NO_TAP;
let fingerDoubleAt = -1e9;
const keepTapFocus = (e: Event) => {
  if (performance.now() - fingerDoubleAt < 100 && e.cancelable) e.preventDefault();
};
function fingerTapped(cardId: string, e: PointerEvent): void {
  const now = performance.now();
  const again = fingerTap.id === cardId && now - fingerTap.t < 300 && Math.hypot(e.clientX - fingerTap.x, e.clientY - fingerTap.y) < 24;
  fingerTap = again ? NO_TAP : { id: cardId, t: now, x: e.clientX, y: e.clientY };
  if (!again) return;
  fingerDoubleAt = now;
  if ((__SITE__ && viewing)) return;
  // The tap's own mouse events would come after it and take the focus from the editor it opens.
  fingerDownOn?.addEventListener("touchend", keepTapFocus, { once: true, passive: false });
  const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
  if (target) onFieldDouble(target, e.clientX, e.clientY, true);
}

/** A finger's new Tink at x, y (the finger at px, py), moved off any Tink it would cover, to the finger's side of it. */
function clearOfTinks(x: number, y: number, px: number, py: number): { x: number; y: number } {
  const [w, h, g] = [DEFAULT_CARD_W, DEFAULT_CARD_H, 12];
  for (let i = 0; i < 6; i++) {
    const r = spatialIndex.queryNearbyRects({ x: x - g, y: y - g, w: w + 2 * g, h: h + 2 * g }).find((r) => r.x < x + w + g && r.x + r.w > x - g && r.y < y + h + g && r.y + r.h > y - g);
    if (!r) break;
    if (px > r.x + r.w) x = r.x + r.w + g;
    else if (px < r.x) x = r.x - g - w;
    else if (py < r.y) y = r.y - g - h;
    else y = r.y + r.h + g;
  }
  return { x, y };
}

function onFieldDouble(target: HTMLElement, clientX: number, clientY: number, finger = false): void {
  const resizeHandle = target.closest<HTMLElement>("[data-resize-card]");
  if (resizeHandle) {
    const card = cardOf(resizeHandle.dataset.resizeCard || "");
    const dir = (resizeHandle.dataset.resizeDir as "e" | "s" | "se" | undefined) || "se";
    if (card && (card.meta?.userResizedH || card.meta?.userResized)) {
      const resetW = (dir === "e" || dir === "se") && Boolean(card.meta?.userResized);
      const resetH = (dir === "s" || dir === "se") && Boolean(card.meta?.userResizedH);
      if (resetW || resetH) {
        if (resetW) card.w = DEFAULT_CARD_W;
        card.meta = {
          ...card.meta,
          ...(resetW ? { userResized: false } : {}),
          ...(resetH ? { userResizedH: false } : {}),
        };
        renderAll();
        const mountedEl = getMountedCardEl(card.id);
        const parsedKind = snapshot.parsed[card.id]?.kind;
        const nextW = effectiveCardWidth(card, parsedKind);
        if (mountedEl && mountedEl.offsetHeight > 0) {
          measuredCardHeights.set(card.id, mountedEl.offsetHeight);
          spatialIndex.updateCardPosition(card, mountedEl.offsetHeight);
        }
        saveLocalCache(snapshot);
        scheduleCoalescedSync(`card:${card.id}`, {
          action: "move_card",
          field: currentField,
          cardId: card.id,
          x: card.x,
          y: card.y,
          w: resetW ? nextW : card.w,
          h: card.h,
          userResized: card.meta?.userResized,
          userResizedH: card.meta?.userResizedH,
        });
        showToast(resetW && resetH ? "Reset Tink size" : resetW ? "Reset Tink width" : "Fit Tink height to content");
      }
    }
    return;
  }
  const collapsedDblEl = !target.closest("button, input, textarea, .box-title, .box-title-input, [data-port-out]")
    ? target.closest<HTMLElement>(".field-box.is-collapsed")
    : null;
  if (collapsedDblEl?.dataset.boxId) {
    renderHandlers.onSetBox(collapsedDblEl.dataset.boxId, { collapsed: false });
    return;
  }
  if (
    target.closest(
      // A wire's second press is its settings (onSelectWire), never a new Tink.
      "button, input, textarea, select, a, :not(pre) > code, video, .fw-media-img, .chat-transcript, .chat-composer, .box-header, [data-wire-id]",
    )
  ) {
    return;
  }

  if (sketchDrawMode) return;
  const cardEl = target.closest<HTMLElement>(".field-card");
  if (cardEl) {
    const portalTarget = target.closest<HTMLElement>("[data-portal-target]")?.dataset.portalTarget;
    if (portalTarget) {
      renderHandlers.onEnterField?.(portalTarget);
      return;
    }
    const cardId = cardEl.dataset.cardId!;
    const card = cardOf(cardId);
    if (!card) return;
    const parsed = snapshot.parsed[card.id];
    if (target.closest(".fw-browser-bar")) {
      if (focusedCardId === card.id) exitFocusMode();
      else enterFocusMode(card);
    } else if (parseButton(card.text)?.link) {
      followButton(card.id);
    } else if (parsed?.kind === "shell") {
      enterFocusMode(card);
    } else {
      openStudioForExistingCard(card);
    }
    return;
  }

  const pt = screenToWorld(clientX, clientY);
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
    for (const b of spatialIndex.boxById.values()) {
      if (b.collapsed && pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
        renderHandlers.onSetBox(b.id, { collapsed: false });
        return;
      }
    }
  }
  const at = finger ? clearOfTinks(pt.x - DEFAULT_CARD_W / 2, pt.y - 40, pt.x, pt.y) : { x: pt.x - DEFAULT_CARD_W / 2, y: pt.y - 40 };
  openStudioForNewCard(at.x, at.y);
}

// Crispy 120fps Mac trackpad & mouse wheel engine:
// - Two-finger trackpad scroll ALWAYS pans 1:1 (never zooms; active swipe/momentum stays locked to canvas).
// - Trackpad pinch (`ctrlKey` / WebKit `GestureEvent`) or Cmd/Ctrl + scroll zooms 1:1 around cursor with zero lockout!
let safariGestureActive = false;
let safariLastScale = 1;
let safariGestureEndedAt = 0;
let lastCanvasPanWheelAt = 0;
let lastInnerScrollWheelAt = 0;
let lastPanPointer = { x: 0, y: 0 };
let lastPointerClient = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
let wheelPanClearTimer: number | null = null;

function clearWheelPanning(): void {
  if (wheelPanClearTimer !== null) {
    window.clearTimeout(wheelPanClearTimer);
    wheelPanClearTimer = null;
  }
  viewport.classList.remove("wheel-panning");
}

const isVisualViewportZoomed = (): boolean => (window.visualViewport?.scale ?? 1) > 1.01;
const hasModalOverlayOpen = (): boolean =>
  Boolean(document.querySelector("dialog[open], #studio-popover.open, #palette-list:not([hidden]):not(.hidden)"));

function wheelZoomFactor(e: WheelEvent): number {
  // Chromium Mac trackpad pinch emits ctrlKey=true, deltaMode=0, deltaY = -magnification * 100 (true 1:1 = 0.01 gain).
  const isTrackpadPinch = e.ctrlKey && !e.metaKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 40;
  if (isTrackpadPinch) return Math.exp(-clamp(e.deltaY, -50, 50) * 0.01);
  const step = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY;
  return Math.exp(-clamp(step, -100, 100) * 0.0046);
}

viewport.addEventListener(
  "pointermove",
  (e) => {
    lastPointerClient = { x: e.clientX, y: e.clientY };
    if (
      wheelPanClearTimer !== null &&
      performance.now() - lastCanvasPanWheelAt > 110 &&
      Math.hypot(e.clientX - lastPanPointer.x, e.clientY - lastPanPointer.y) > 12
    ) {
      clearWheelPanning();
    }
  },
  { passive: true },
);

function zoomAtViewportPoint(sx: number, sy: number, nextZoomRaw: number): void {
  if (cameraAnimRaf !== null) {
    cancelAnimationFrame(cameraAnimRaf);
    cameraAnimRaf = null;
  }
  const prevZoom = camera.zoom;
  const nextZoom = clampZoom(nextZoomRaw);
  if (Math.abs(nextZoom - prevZoom) < 1e-6) return;
  const ratio = nextZoom / prevZoom;
  camera.x = sx - (sx - camera.x) * ratio;
  camera.y = sy - (sy - camera.y) * ratio;
  camera.zoom = nextZoom;
  scheduleViewportFrame();
}

// Native Safari / WebKit Mac trackpad 1:1 pinch-to-zoom GestureEvents.
// The page itself never zooms: Safari pinches the page through gesture events anywhere on the document, whatever touch-action says.
// If the browser's visual viewport was already pinch-zoomed (e.g. inside a cross-origin iframe), pinch-out is allowed through so the user can smoothly un-zoom back to 1.0.
document.addEventListener(
  "gesturestart",
  (ev) => {
    const e = ev as unknown as MouseEvent & { scale: number };
    const inVp = ev.target instanceof Node && viewport.contains(ev.target);
    if (!inVp && !isVisualViewportZoomed() && ev.cancelable) ev.preventDefault();
    if (!inVp && !touchPts.size) {
      safariGestureActive = true;
      safariLastScale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
      lastCanvasPanWheelAt = 0;
    }
  },
  { passive: false },
);
document.addEventListener(
  "gesturechange",
  (ev) => {
    if (ev.target instanceof Node && viewport.contains(ev.target)) return;
    const e = ev as unknown as MouseEvent & { scale: number };
    const scale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
    if (isVisualViewportZoomed() && scale < (safariLastScale || 1)) {
      safariLastScale = scale;
      return;
    }
    if (ev.cancelable) ev.preventDefault();
    if (touchPts.size || hasModalOverlayOpen()) return;
    safariGestureActive = true;
    const stepFactor = scale / (safariLastScale || 1);
    safariLastScale = scale;
    const sx = Number.isFinite(e.clientX) ? e.clientX : lastPointerClient.x;
    const sy = Number.isFinite(e.clientY) ? e.clientY : lastPointerClient.y;
    zoomAtViewportPoint(sx, sy, camera.zoom * stepFactor);
  },
  { passive: false },
);
document.addEventListener(
  "gestureend",
  (ev) => {
    if (ev.target instanceof Node && viewport.contains(ev.target)) return;
    if (!isVisualViewportZoomed() && ev.cancelable) ev.preventDefault();
    safariGestureActive = false;
    safariGestureEndedAt = performance.now();
  },
  { passive: false },
);

viewport.addEventListener("gesturestart", (ev) => {
  const e = ev as unknown as MouseEvent & { scale: number };
  if (!isVisualViewportZoomed() && ev.cancelable) e.preventDefault();
  // On a phone the fingers already zoom through the pointer handlers.
  if (touchPts.size) return;
  safariGestureActive = true;
  safariLastScale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
  lastCanvasPanWheelAt = 0;
});

viewport.addEventListener("gesturechange", (ev) => {
  const e = ev as unknown as MouseEvent & { scale: number };
  const scale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
  if (isVisualViewportZoomed() && scale < (safariLastScale || 1)) {
    safariLastScale = scale;
    return;
  }
  if (ev.cancelable) e.preventDefault();
  if (touchPts.size || !Number.isFinite(e.scale) || e.scale <= 0) return;
  safariGestureActive = true;
  const stepFactor = scale / (safariLastScale || 1);
  safariLastScale = scale;
  const sx = Number.isFinite(e.clientX) ? e.clientX : lastPointerClient.x;
  const sy = Number.isFinite(e.clientY) ? e.clientY : lastPointerClient.y;
  zoomAtViewportPoint(sx, sy, camera.zoom * stepFactor);
});

viewport.addEventListener("gestureend", (ev) => {
  if (!isVisualViewportZoomed() && ev.cancelable) ev.preventDefault();
  safariGestureActive = false;
  safariGestureEndedAt = performance.now();
});

// Prevent Chromium/Mac trackpad pinch-zoom over fixed HUD pills/dialogs outside #canvas-viewport from zooming the browser UI.
window.addEventListener(
  "wheel",
  (e) => {
    if (e.target instanceof Node && viewport.contains(e.target)) return;
    const isZoomGesture = e.ctrlKey || e.metaKey;
    if (isZoomGesture) {
      if (isVisualViewportZoomed() && e.ctrlKey && !e.metaKey && e.deltaY > 0) return;
      if (e.cancelable) e.preventDefault();
      if (hasModalOverlayOpen()) return;
      const now = performance.now();
      if (safariGestureActive || now - safariGestureEndedAt < 45) return;
      lastCanvasPanWheelAt = 0;
      clearWheelPanning();
      zoomAtViewportPoint(e.clientX, e.clientY, camera.zoom * wheelZoomFactor(e));
      return;
    }
    if (!hasModalOverlayOpen() && (e.target as HTMLElement | null)?.closest?.(".corner-pill")) {
      if (e.cancelable) e.preventDefault();
    }
  },
  { passive: false },
);

viewport.addEventListener(
  "wheel",
  (e) => {
    const now = performance.now();
    const isZoomGesture = e.ctrlKey || e.metaKey;

    if (!isZoomGesture) {
      const target = e.target as HTMLElement | null;
      // In Focus Mode, wheel/trackpad scroll stays locked to the focused card (never yanks the canvas away).
      if (focusedCardId) {
        const host = target?.closest<HTMLElement>(".field-card");
        if (host?.dataset.cardId === focusedCardId) {
          if (canScrollInnerTarget(target, e.deltaX, e.deltaY, true)) {
            lastInnerScrollWheelAt = now;
            e.stopPropagation();
            return;
          }
          const tr = host.querySelector<HTMLElement>(".chat-transcript, .term-face, .term-body, .fw-pdf-pages, .fw-browser-stage");
          if (tr) {
            const mult = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 120 : 1;
            tr.scrollTop += e.deltaY * mult;
          }
        }
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // Ignore zero-delta trackpad phase-begin probe events so they never latch canvasPanLocked before fingers move!
      if (e.deltaX === 0 && e.deltaY === 0) {
        e.preventDefault();
        return;
      }
      // Keep an active canvas pan/momentum stream locked to the canvas even if a scrollable card glides under the stationary cursor!
      const pointerMoved = Math.hypot(e.clientX - lastPanPointer.x, e.clientY - lastPanPointer.y);
      const canvasPanLocked = now - lastCanvasPanWheelAt < 160 && pointerMoved < 8;
      if (!canvasPanLocked) {
        // An unlocked /browser card always owns wheel events over its viewport stage so overscroll past top/bottom never yanks the Field.
        const browserStage = target?.closest<HTMLElement>(".fw-browser-stage");
        const browserCardEl = browserStage?.closest<HTMLElement>(".field-card.is-browser-card");
        if (
          browserStage &&
          browserCardEl &&
          !browserCardEl.classList.contains("is-pan-locked") &&
          (!coarse() || browserCardEl.classList.contains("selected") || browserCardEl.classList.contains("focused-card"))
        ) {
          lastInnerScrollWheelAt = now;
          if (!canScrollInnerTarget(target, e.deltaX, e.deltaY, true)) {
            e.preventDefault();
          }
          e.stopPropagation();
          return;
        }
        // Scrollable PDF / DOCX / PPTX document viewers own vertical wheel gestures deterministically at every zoom level (zero boundary yank).
        const pdfViewer = target?.closest<HTMLElement>(".fw-pdf-viewer");
        const pdfPages = pdfViewer?.querySelector<HTMLElement>(".fw-pdf-pages");
        if (pdfViewer && pdfPages && pdfPages.scrollHeight > pdfPages.clientHeight + 1) {
          const midDoc = now - lastInnerScrollWheelAt < 450;
          const pureHorizSwipe = !midDoc && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 2.4 && Math.abs(e.deltaX) > 8;
          if (!pureHorizSwipe) {
            lastInnerScrollWheelAt = now;
            e.preventDefault();
            e.stopPropagation();
            const mult = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? Math.max(120, pdfPages.clientHeight * 0.85) : 1;
            const zoomComp = Math.max(0.45, Math.min(1.2, camera.zoom));
            const stepY = (e.deltaY * mult) / zoomComp;
            const quoteBox = target?.closest<HTMLElement>(".fw-pdf-page-text");
            if (
              quoteBox &&
              quoteBox.scrollHeight > quoteBox.clientHeight + 1 &&
              ((stepY < 0 && quoteBox.scrollTop > 0.5) ||
                (stepY > 0 && quoteBox.scrollTop + quoteBox.clientHeight < quoteBox.scrollHeight - 0.5))
            ) {
              quoteBox.scrollTop += stepY;
            } else if (stepY !== 0) {
              pdfPages.scrollTop += stepY;
            }
            return;
          }
        }
        if (canScrollInnerTarget(target, e.deltaX, e.deltaY, now - lastInnerScrollWheelAt < 450)) {
          lastInnerScrollWheelAt = now;
          e.stopPropagation();
          return;
        }
      }
    } else if (isVisualViewportZoomed() && e.ctrlKey && !e.metaKey && e.deltaY > 0) {
      // Allow pinching OUT to natively reset a zoomed browser visual viewport back to 1.0 instead of trapping the UI.
      return;
    }

    e.preventDefault();
    if (safariGestureActive || (isZoomGesture && now - safariGestureEndedAt < 45)) return;

    if (isZoomGesture) {
      // Interrupt any pan lock immediately so pinch-to-zoom engages on frame 1 even mid-momentum!
      lastCanvasPanWheelAt = 0;
      clearWheelPanning();
      zoomAtViewportPoint(e.clientX, e.clientY, camera.zoom * wheelZoomFactor(e));
    } else {
      const mult = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 120 : 1;
      let dx = e.deltaX * mult;
      let dy = e.deltaY * mult;
      if (e.shiftKey && dx === 0 && dy !== 0) {
        dx = dy;
        dy = 0;
      }
      if (dx === 0 && dy === 0) return;
      lastCanvasPanWheelAt = now;
      lastPanPointer = { x: e.clientX, y: e.clientY };
      viewport.classList.add("wheel-panning");
      if (wheelPanClearTimer !== null) window.clearTimeout(wheelPanClearTimer);
      wheelPanClearTimer = window.setTimeout(clearWheelPanning, 240);
      if (cameraAnimRaf !== null) {
        cancelAnimationFrame(cameraAnimRaf);
        cameraAnimRaf = null;
      }
      camera.x -= dx;
      camera.y -= dy;
      scheduleViewportFrame();
    }
  },
  { passive: false },
);

// ---- Drag-and-Drop Files onto Canvas or Card ----
// Prevent native browser image/link drag inside cards/boxes from hijacking pointer drags or triggering file upload.
viewport.addEventListener("dragstart", (e) => {
  if ((e.target as HTMLElement | null)?.closest(".field-card, .field-box")) {
    e.preventDefault();
  }
});

window.addEventListener("dragenter", (e) => {
  if (activeDrag) return;
  if (!e.dataTransfer?.types?.includes("Files")) return;
  e.preventDefault();
  fileDragDepth++;
  dropOverlay.classList.add("show");
});

window.addEventListener("dragover", (e) => {
  if (activeDrag) return;
  if (__SITE__ && mayRetink() && e.dataTransfer?.types?.includes("text/uri-list")) e.preventDefault();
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
  if (activeDrag) return;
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
  if (activeDrag) return;
  const dropped = __SITE__ ? e.dataTransfer?.getData("text/uri-list").split(/\s+/).filter((l) => l && l[0] !== "#").join("\n") : "";
  const tinks = __SITE__ && !e.dataTransfer?.files?.length && tinkLinks(dropped);
  if (tinks) {
    e.preventDefault();
    const pt = screenToWorld(e.clientX, e.clientY);
    return void pasteTinks(tinks, { x: pt.x - DEFAULT_CARD_W / 2, y: pt.y - 40 }, dropped!);
  }
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  fileDragDepth = 0;
  dropOverlay.classList.remove("show");
  const targetCardId = fileDropCardId;
  fileDropCardId = null;
  renderAll();

  // A Field file dropped on empty Field space opens as a new Field; dropped on a card it is
  // attached to that card like any other file. A .blueprint.json stamps onto this Field at the cursor.
  const all = Array.from(e.dataTransfer.files);
  const fieldFiles = targetCardId ? [] : all.filter((f) => /\.field\.json$/i.test(f.name));
  for (const f of fieldFiles) void importFieldFile(f);
  if (fieldFiles.length === all.length) return;

  const pt = screenToWorld(e.clientX, e.clientY);
  const rest = all.filter((f) => !fieldFiles.includes(f));
  const jsonCandidates =
    targetCardId || (__SITE__ && viewing)
      ? []
      : rest.filter((f) => /\.json$/i.test(f.name) && f.size < 2_000_000);
  if (jsonCandidates.length > 0) {
    void (async () => {
      const nonBp: File[] = rest.filter((f) => !jsonCandidates.includes(f));
      for (const f of jsonCandidates) {
        const namedBp = /\.blueprint\.json$/i.test(f.name);
        const raw = await f.text().catch(() => "");
        let isBp = namedBp;
        if (!isBp && raw.includes("tinking.blueprint")) {
          try {
            isBp = (JSON.parse(raw) as { kind?: unknown })?.kind === "tinking.blueprint";
          } catch {
            isBp = false;
          }
        }
        if (isBp) {
          const r = await rare();
          await r.handleDroppedBlueprintText(blueprintHost(), raw, pt);
        } else {
          nonBp.push(f);
        }
      }
      if (nonBp.length > 0) {
        await uploadFilesToCanvas(nonBp, {
          cardId: targetCardId,
          worldX: pt.x - DEFAULT_CARD_W / 2,
          worldY: pt.y - 40,
        });
      }
    })();
    return;
  }

  void uploadFilesToCanvas(rest, {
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

  // 1. Spreadsheet / CSV paste (Excel, Google Sheets, Numbers, TSV, multi-row CSV) -> reactive /data Tink!
  // Checked before cd.files because spreadsheet apps copy both TSV cells and a PNG bitmap to the clipboard.
  const tsvText = cd.getData("text/tab-separated-values") || "";
  const plainText = cd.getData("text/plain") || "";
  const dataCardText = convertSpreadsheetPasteToDataText(tsvText, plainText);
  if (dataCardText) {
    e.preventDefault();
    const spot = freeSpotInView(340, 180);
    void transport
      .sync(
        withClientRev({
          action: "put_card",
          field: currentField,
          card: {
            text: dataCardText,
            x: spot.x,
            y: spot.y,
            w: 340,
            h: 180,
            color: "sky",
          },
        }),
      )
      .then(() => showToast("Created /data table from spreadsheet paste"))
      .catch(toastErr);
    return;
  }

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
  const tinks = __SITE__ && tinkLinks(text);
  if (tinks) {
    e.preventDefault();
    return void pasteTinks(tinks, freeSpotInView(DEFAULT_CARD_W, DEFAULT_CARD_H), text!);
  }
  if (text && /^https?:\/\/\S+$/i.test(text)) {
    e.preventDefault();
    void submitUrlToCanvas(text, {
      cardId: selectedId,
      worldX: pt.x - DEFAULT_CARD_W / 2,
      worldY: pt.y - 40,
    });
    return;
  }
  if (text) {
    e.preventDefault();
    const isLongPaste = text.length > 640 || text.split(/\r?\n/).length > 12;
    const pasteW = isLongPaste ? 360 : DEFAULT_CARD_W;
    const spot = freeSpotInView(pasteW, isLongPaste ? 300 : DEFAULT_CARD_H);
    void transport
      .sync(
        withClientRev({
          action: "put_card",
          field: currentField,
          card: {
            text,
            x: spot.x,
            y: spot.y,
            w: pasteW,
            h: isLongPaste ? 300 : DEFAULT_CARD_H,
            color: "paper",
          },
        }),
      )
      .then(() => showToast(isLongPaste ? "Added scrollable text Tink" : "Pasted Tink"))
      .catch(toastErr);
  }
});

// ---- Floating Card Quick-Action Bar Events ----
/** Lock or unlock a Tink or a box: a locked one stays where it is, at its size; agents cannot change it. */
function setLock(t: Card | Box): void {
  const locked = !t.locked;
  void syncRev("text" in t
      ? { action: "put_card", field: currentField, card: { id: t.id, text: t.text, color: t.color, x: t.x, y: t.y, locked } }
      : { action: "put_box", field: currentField, box: { id: t.id, title: t.title, locked } })
    .then(() => showToast(locked ? "Locked: it stays where it is" : "Unlocked"), (err) => showToast(String(err)));
}
function lockSelected(): void {
  const t = (selectedBoxId && boxOf(selectedBoxId)) || getSingleSelectedCard();
  if (t) setLock(t);
}

function getSingleSelectedCard(): Card | null {
  if (selectedCardIds.size !== 1) return null;
  const id = [...selectedCardIds][0];
  return cardOf(id) ?? null;
}

/** Edit the one selected Tink (a terminal opens in focus). */
function editSelected(): void {
  const card = getSingleSelectedCard();
  if (!card) return;
  if (snapshot.parsed[card.id]?.kind === "shell") enterFocusMode(card);
  else openStudioForExistingCard(card);
}

/** Wire from the one selected Tink: the next Tink tapped (or a port dragged to) is the other end. */
function wireSelected(): void {
  const card = getSingleSelectedCard();
  if (!card) return;
  if (tapWireFromId === card.id) {
    setWireConnectMode(false);
    return;
  }
  tapWireFromId = card.id;
  tapWireFromSide = undefined;
  setWireConnectMode(true);
  if (!dock) showToast("Wiring");
}

/** A video Tink plays by itself (muted, on a loop), or stops doing so. */
function toggleAutoplay(card: Card): void {
  const videoAutoplay = !card.meta?.videoAutoplay;
  card.meta = { ...(card.meta ?? {}), videoAutoplay };
  saveLocalCache(snapshot);
  renderAll();
  void syncRev({ action: "put_card", card: { id: card.id, text: card.text, color: card.color, meta: { videoAutoplay } } })
    .catch(toastErr);
}

function paintCards(cards: Card[], color: CardColor): void {
  grouped(cards.map((card) => {
    card.color = color;
    return transport
      .sync({ action: "put_card", field: currentField, card: { id: card.id, text: card.text, color } })
      .catch(toastErr);
  }));
  saveLocalCache(snapshot);
  renderAll();
}

// ---- Media / Lightbox / Doc Dialog Events ----
/** File or link: onto the one selected Tink, else a Tink of its own. */
function addMedia(): void {
  openMediaDialog(selectedCardIds.size === 1 ? [...selectedCardIds][0]! : null);
}

mediaDialogClose.addEventListener("click", () => mediaDialog.close());
lightboxClose.addEventListener("click", () => lightboxDialog.close());
// A finger closes it as it lifts, whatever it did (a pan or a pinch here would do nothing, and feel stuck).
for (const t of ["pointerup", "pointercancel"]) lightboxDialog.addEventListener(t, (e) => {
  if ((e as PointerEvent).pointerType === "touch" && !(e.target as Element).closest("button")) lightboxDialog.close();
});
docDialogClose.addEventListener("click", () => docDialog.close());

// A phone's new Tink whose kind became File: its words become the Tink the file or link goes to.
let mediaDraft = false;
mediaDialog.addEventListener("close", () => {
  if (mediaDraft) studioTextarea.focus();
  mediaDraft = false;
});
async function mediaTarget(): Promise<string | null> {
  if (!mediaDraft || !studioOpen) return mediaTargetCardId;
  mediaDraft = false;
  const text = studioTextarea.value.trim();
  const { x, y } = studioDraftPos;
  closeStudio(false);
  storeDraft(draftKey(null), null);
  const before = new Set(snapshot.doc.cards.map((c) => c.id));
  const snap = await syncRev({ action: "put_card", card: { text, x, y, w: DEFAULT_CARD_W, h: DEFAULT_CARD_H, color: "paper" } });
  return (snap ?? snapshot).doc.cards.find((c) => !before.has(c.id))?.id ?? null;
}

/** Files chosen answer Create: the editor goes (its words become the first file's), the files are Tinks. */
function filesChosen(files: File[], cardId = mediaTargetCardId): void {
  const words = studioOpen && studioIsNewDraft ? studioTextarea.value.trim() : "";
  if (studioOpen && studioIsNewDraft) closeStudio(false), storeDraft(draftKey(null), null);
  mediaDraft = false;
  mediaDialog.close();
  void uploadFilesToCanvas(files, { cardId, words });
}
$id("media-choose")!.onclick = () => chooseFiles((f) => filesChosen(f));

mediaUrlSubmit.addEventListener("click", () => {
  const url = mediaUrlInput.value.trim();
  if (!url) return;
  const rect = viewport.getBoundingClientRect();
  const pt = screenToWorld(rect.width / 2, rect.height / 2);
  const target = mediaTarget();
  mediaDialog.close();
  void target.then((cardId) => submitUrlToCanvas(url, {
    cardId,
    worldX: pt.x - DEFAULT_CARD_W / 2,
    worldY: pt.y - 40,
  }));
});

mediaUrlInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    mediaUrlSubmit.click();
  }
});

// ---- Studio Events ----
studioTextarea.addEventListener("input", () => onStudioTextChanged());
// A new, empty Tink given nothing but a Tinking link: a re-tink in its place (words being written stay words).
studioTextarea.addEventListener("paste", (e) => {
  const text = e.clipboardData?.getData("text/plain").trim();
  const tinks = __SITE__ && studioIsNewDraft && !studioTextarea.value.trim() && tinkLinks(text);
  if (!tinks) return;
  e.preventDefault();
  closeStudio(false);
  void pasteTinks(tinks, { x: studioDraftPos.x, y: studioDraftPos.y }, text!);
});
studioTextarea.addEventListener("click", () => refreshSlash());
studioTextarea.addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") refreshSlash();
});

studioHarnessSelect?.addEventListener("change", () => {
  studioTextarea.value = rewriteAgentHeaderLine(
    studioTextarea.value,
    { harness: studioHarnessSelect.value, model: null, effort: null },
    activeHarnesses(),
  );
  onStudioTextChanged();
});

studioModelSelect?.addEventListener("change", () => {
  studioTextarea.value = rewriteAgentHeaderLine(
    studioTextarea.value,
    { harness: studioHarnessSelect?.value || undefined, model: studioModelSelect.value || null },
    activeHarnesses(),
  );
  onStudioTextChanged();
});

studioEffortSelect?.addEventListener("change", () => {
  studioTextarea.value = rewriteAgentHeaderLine(
    studioTextarea.value,
    { effort: studioEffortSelect.value || null },
    activeHarnesses(),
  );
  syncStudioAgentBar();
});

studioModeSelect?.addEventListener("change", () => {
  studioTextarea.value = rewriteAgentHeaderLine(
    studioTextarea.value,
    { mode: studioModeSelect.value === "plan" ? null : studioModeSelect.value },
    activeHarnesses(),
  );
  syncStudioAgentBar();
});

const commitStudioCwd = () => {
  if (!studioCwdInput) return;
  const v = studioCwdInput.value.trim();
  studioTextarea.value = rewriteAgentHeaderLine(
    studioTextarea.value,
    { cwd: v || null },
    activeHarnesses(),
  );
  syncStudioAgentBar();
};
studioCwdInput?.addEventListener("blur", commitStudioCwd);
studioCwdInput?.addEventListener("change", commitStudioCwd);
studioCwdInput?.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.key === "Enter") { e.preventDefault(); commitStudioCwd(); studioTextarea.focus(); }
});

studioTextarea.addEventListener("keydown", (e) => {
  if (slashEl && slashItems.length > 0) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = slashItems.length;
      slashIndex = (slashIndex + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      slashTyped = slashTyped ?? "";
      refreshSlash();
      return;
    }
    if ((e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.shiftKey) || e.key === "Tab") {
      e.preventDefault();
      insertCommand(slashItems[slashIndex]);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeSlash();
      return;
    }
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    closeStudio(true);
    return;
  }
  if (
    e.key === "Enter" &&
    !e.shiftKey &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.isComposing
  ) {
    const v = studioTextarea.value;
    if (
      !v.includes("\n") &&
      studioTextarea.selectionStart === v.length &&
      studioTextarea.selectionEnd === v.length &&
      /^\s*\/(?:browser|preview|site|iframe|web|article|link|social|post|tweet|bsky|reddit|music|podcast|spotify|soundcloud|map|location|place|geo|cite|paper|arxiv|doi|pubmed|portal|board|field|doorway)(?:\s*\[[^\]]*\])*\s+\S/i.test(v)
    ) {
      e.preventDefault();
      closeStudio(true);
      return;
    }
  }
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    closeStudio(false);
  }
});

studioSave.addEventListener("click", () => closeStudio(true));
studioCancel.addEventListener("click", () => closeStudio(false));
studioDelete.addEventListener("click", () => {
  const id = studioCardId;
  const was = studioOrigText;
  closeStudio(false);
  if (id) {
    selectedCardIds.delete(id);
    optimisticRemoveCards([id]);
    renderAll();
    void syncRev(based({ action: "delete_card", cardId: id }, was))
      .then(() => showToast("Tink deleted"))
      .catch(toastErr);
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

wireLiveBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wire = wireOf(selectedWireId);
  if (!wire) return;
  const nextLive = !wire.live;
  wire.live = nextLive;
  wire.kind = wirePillKind;
  wire.label = wireLabelInput.value.trim();
  const rev = snapshot.doc.revision ?? 0;
  spatialIndex.applyDelta(
    snapshot,
    { delta: true, field: currentField, baseRevision: rev, revision: rev, updatedWires: [wire] },
    measuredCardHeights,
  );
  refreshWirePillUI(wire);
  renderAll();
  showToast(nextLive ? "Wire set to Live auto-run" : "Wire set to Static reference");
  void transport
    .sync(
      withClientRev({
        action: "put_wire",
        field: currentField,
        wire: {
          id: wire.id,
          fromId: wire.fromId,
          toId: wire.toId,
          ...(wire.fromSide ? { fromSide: wire.fromSide } : {}),
          ...(wire.toSide ? { toSide: wire.toSide } : {}),
          kind: wire.kind,
          label: wire.label,
          live: nextLive,
        },
      }),
    )
    .catch(toastErr);
});

wireAll.addEventListener("change", () => {
  try {
    if (wireAll.checked) localStorage.setItem(labelsKey(), "1");
    else localStorage.removeItem(labelsKey());
  } catch {
    // Storage unavailable
  }
  renderAll();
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
  const wire = wireOf(selectedWireId);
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
    .catch(toastErr);
});

wireArmBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wireId = selectedWireId;
  closeWirePill(false);
  void transport
    .adopt({ action: "arm_wire", field: currentField, wireId })
    .then(() => showToast("Wire adopted"))
    .catch(toastErr);
});

wireDeleteBtn.addEventListener("click", () => {
  if (!selectedWireId) return;
  const wireId = selectedWireId;
  optimisticRemoveWire(wireId);
  closeWirePill(false);
  renderAll();
  showToast("Wire deleted");
  void syncRev({ action: "delete_wire", wireId })
    .catch(toastErr);
});

// ---- HUD Button Events ----
function syncFieldUrl(): void {
  // A live Field's address is its own (/@h/field): nothing is added to it.
  if ((__SITE__ && viewing) || (__SITE__ && LIVE)) return;
  if (__SITE__) writePref("tinking:last-field", currentField);
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.get("field") === currentField) return;
    u.searchParams.set("field", currentField);
    const was = location.pathname + location.search;
    window.history.replaceState(null, "", u.toString());
    if (__SITE__) noteTrail(was);
  } catch {
    // Ignore history errors in opaque iframe
  }
}

/** Opens another Field: clears per-Field state, shows its cache at once, then asks the engine. */
function switchField(nextField: string): void {
  dismissSketchBoxPill();
  closeStudio(false);
  closeWirePill();
  closePopover();
  currentField = nextField;
  clearRetainedDom();
  spatialIndex.clear();
  measuredCardHeights.clear();
  chatScrollTops.clear();
  chatPinnedBottom.clear();
  playingVideoCardIds.clear();
  embedRestrictedVideoIds.clear();
  pdfQuoteOpenCardIds.clear();
  selectedCardIds.clear();
  selectedBoxId = null;
  selectedWireId = null;
  hasAppliedInitialFit = false;
  lastReport = null;
  camera = { x: 60, y: 80, zoom: 1 };
  applyCameraTransform();
  syncFieldUrl();
  updateFieldButton();
  const cached = loadLocalCache(currentField);
  if (cached) {
    snapshot = cached;
    spatialIndex.rebuild(cached.doc, measuredCardHeights);
    setBootLoading(false);
    if (cached.doc.cards.length > 0 || cached.doc.boxes.length > 0) {
      hasAppliedInitialFit = true;
      arriveAtField();
    }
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
}

/** A new chat: in a free spot in view, or at `at` (a phone's new Tink turned into a chat, its words the title). */
async function createChatCard(at?: { x: number; y: number }, words = ""): Promise<void> {
  closeStudio(false);
  closeWirePill();
  // A phone's: as big as the screen allows, in sight (device lab, report 010), signed in or not.
  const spot: { x: number; y: number; w?: number; h?: number } = (coarse() ? phoneSpot(DEFAULT_CHAT_W, DEFAULT_CHAT_H) : at) ?? freeSpotInView(DEFAULT_CHAT_W, DEFAULT_CHAT_H);
  const avail = activeHarnesses();
  const availHarness = avail.find((h) => h.available) || avail[0];
  let text = `/chat${words ? ` ${words}` : ""}`;
  if (avail.length > 1 && availHarness) {
    const hId = availHarness.id;
    const fieldDef = snapshot.doc.defaults?.[hId];
    const model = fieldDef?.model || availHarness.defaultModel;
    const effort = fieldDef?.effort || availHarness.defaultEffort;
    const attrs = [`harness=${hId}`, ...(model ? [`model=${model}`] : [])];
    if (effort && availHarness.efforts.length > 0) {
      attrs.push(`effort=${effort}`);
    }
    text = `/chat [${attrs.join(" ")}]${words ? ` ${words}` : ""}`;
  }
  const prevIds = new Set(snapshot.doc.cards.map((c) => c.id));

  try {
    const nextSnap = await transport.sync(
      withClientRev({
        action: "put_card",
        field: currentField,
        card: {
          text,
          x: spot.x,
          y: spot.y,
          w: spot.w || DEFAULT_CHAT_W,
          h: spot.h || DEFAULT_CHAT_H,
          color: "paper",
        },
      }),
    );
    const effSnap = nextSnap ?? snapshot;
    const created =
      effSnap.doc.cards.find((c) => !prevIds.has(c.id)) ||
      effSnap.doc.cards[effSnap.doc.cards.length - 1];
    if (created) {
      if ((__SITE__ && LIVE) || coarse()) settled([created.id]);
      selectedCardIds.clear();
      selectedCardIds.add(created.id);
      renderAll();
      const ta = cardLayer.querySelector<HTMLTextAreaElement>(
        `textarea[data-chat-composer="${cssEsc(created.id)}"]`,
      );
      if (ta && !ta.disabled) ta.focus();
    }
  } catch (e) {
    showToast(String(e));
  }
}

function newCardInView(): void {
  const spot = freeSpotInView(DEFAULT_CARD_W, DEFAULT_CARD_H);
  openStudioForNewCard(spot.x, spot.y, "", false);
  fromBar = true;
}

/** Where the mouse last was over the Field: Create's kinds make their Tink there, when it fits on screen. */
let lastPointer: { x: number; y: number } | null = null;
function pointerSpot(w: number, h: number): { x: number; y: number } | undefined {
  const p = lastPointer;
  const top = ($id("pill-top-left")?.getBoundingClientRect().bottom ?? 50) + 8;
  if (!p || p.x - (w * camera.zoom) / 2 < 8 || p.x + (w * camera.zoom) / 2 > window.innerWidth - 8 || p.y - 20 < top || p.y - 20 + h * camera.zoom > window.innerHeight - 76) return undefined;
  const pt = screenToWorld(p.x, p.y);
  return clearOfTinks(pt.x - w / 2, pt.y - 20 / camera.zoom, pt.x, pt.y);
}

/** One of Create's kinds, from a pointer's dock: made there and its editor open. */
function makeKind(k: string): void {
  const at = pointerSpot(k === "chat" ? DEFAULT_CHAT_W : DEFAULT_CARD_W, k === "chat" ? DEFAULT_CHAT_H : DEFAULT_CARD_H);
  if (k === "more" && __SITE__ && LIVE) return makeApi((m) => m.kinds(siteMake, ""));
  if (k === "tink" || k === "more") {
    const spot = at ?? freeSpotInView(DEFAULT_CARD_W, DEFAULT_CARD_H);
    openStudioForNewCard(spot.x, spot.y, k === "more" ? "/" : "", false);
    if (k === "more") onStudioTextChanged();
  } else if (k === "browser") {
    const spot = at ?? freeSpotInView(560, 460);
    openStudioForNewCard(spot.x, spot.y, "/browser ", false);
    studioTextarea.placeholder = "Type a URL or localhost:3000 — press Enter";
  } else if (k === "button") {
    const spot = at ?? freeSpotInView(DEFAULT_CARD_W, DEFAULT_CARD_H);
    openStudioForNewCard(spot.x, spot.y, "/button Button", false);
    studioTextarea.setSelectionRange(8, 14);
  } else if (k === "chat") void createChatCard(at);
  else if (k === "pull") openRetinkHere(at);
  else if (k === "file") addMedia();
  else if (k === "voice") recordVoice(null, at);
  else if (k === "video") recordVideo(null, at);
  else if (k === "sketch") setSketchDrawMode(true);
  else if (k === "box") toggleBoxDraw();
}

/** While a voice note is recorded: the dock's line says so, with its time, and offers Stop. */
let recording = "";
function syncVoiceButtonUi(on: boolean, label = ""): void {
  recording = on ? label : "";
  window.setTimeout(positionCardActionBar);
}

async function toggleVoiceRecording(
  targetCardId: string | null = null,
  draftSpot?: { x: number; y: number },
): Promise<void> {
  if (voiceRecorder?.active) {
    syncVoiceButtonUi(false, "Saving…");
    try {
      const rec = await voiceRecorder.stop();
      const base64Data = await fileToBase64(rec.file);
      const spot = voiceDraftPos ?? freeSpotInView(330, 175);
      await transport.uploadAsset({
        field: currentField,
        filename: rec.file.name,
        mimeType: rec.file.type || "audio/webm",
        base64Data,
        transcript: rec.transcript || undefined,
        waveform: rec.waveform,
        durationSec: rec.durationSec,
        cardId: voiceTargetCardId || undefined,
        x: voiceTargetCardId ? undefined : spot.x,
        y: voiceTargetCardId ? undefined : spot.y,
      });
      voiceTargetCardId = null;
      voiceDraftPos = null;
      showToast("Voice note added");
    } catch (e) {
      showToast(plainError(e));
    } finally {
      syncVoiceButtonUi(false);
    }
    return;
  }

  let r: typeof rareMod;
  try {
    r = await rare();
  } catch {
    return;
  }
  voiceRecorder ??= new r.VoiceNoteRecorder();
  voiceTargetCardId = targetCardId;
  voiceDraftPos = draftSpot ?? null;
  if (mediaDialog.open) mediaDialog.close();
  try {
    await voiceRecorder.start((elapsedSec) => {
      syncVoiceButtonUi(true, `● ${formatDurationClock(elapsedSec)} Stop`);
    });
    syncVoiceButtonUi(true, "● 0:00 Stop");
    showToast("Recording");
  } catch (e) {
    voiceTargetCardId = null;
    voiceDraftPos = null;
    syncVoiceButtonUi(false);
    showToast(/^(NotAllowed|Security)/.test((e as Error)?.name) ? "Tinking may not use the microphone." : ownWords(e));
  }
}

mediaVoiceBtn?.addEventListener("click", () => (mediaDialog.close(), recordVoice(mediaTargetCardId)));
mediaVideoBtn?.addEventListener("click", () => (mediaDialog.close(), recordVideo(mediaTargetCardId)));
$id("studio-file-btn")?.addEventListener("click", () => {
  if (!studioOpen) return;
  if (studioIsNewDraft) {
    const words = studioTextarea.value.trim();
    openMediaDialog(null);
    mediaDraft = Boolean(words);
  } else {
    const id = studioCardId;
    closeStudio(true);
    openMediaDialog(id);
  }
});
$id("studio-voice-btn")?.addEventListener("click", () => {
  if (!studioOpen) return;
  if (studioIsNewDraft) {
    const at = { x: studioDraftPos.x, y: studioDraftPos.y };
    if (studioTextarea.value.trim()) closeStudio(true);
    closeStudio(false);
    storeDraft(draftKey(null), null);
    recordVoice(null, at);
  } else {
    const id = studioCardId;
    closeStudio(true);
    recordVoice(id);
  }
});
$id("studio-video-btn")?.addEventListener("click", () => {
  if (!studioOpen) return;
  if (studioIsNewDraft) {
    const at = { x: studioDraftPos.x, y: studioDraftPos.y };
    if (studioTextarea.value.trim()) closeStudio(true);
    closeStudio(false);
    storeDraft(draftKey(null), null);
    recordVideo(null, at);
  } else {
    const id = studioCardId;
    closeStudio(true);
    recordVideo(id);
  }
});
/** A picture's alt text: one short line of the owner's words, kept on the file's entry (no new request kind). */
function describePicture(card: Card): void {
  const atts = card.meta?.attachments ?? [], at = atts.findIndex((a) => a.kind === "image");
  const v = window.prompt("What does the picture show? People who cannot see it hear this.", atts[at]?.alt ?? "");
  if (v === null) return;
  const alt = v.trim().slice(0, 300);
  void syncRev({ action: "put_card", card: { id: card.id, text: card.text, meta: { attachments: atts.map((a, i) => (i === at ? { ...a, alt: alt || undefined } : a)) } } })
    .then(() => showToast(alt ? "Described" : "Description taken away"), (e) => showToast(plainError(e)));
}
/** Voice: on tinking.app the recorder of upload.js (see it record, stop, hear it, keep or redo); here the dock's. */
function recordVoice(targetCardId: string | null = null, at?: { x: number; y: number }): void {
  if (__SITE__ && LIVE) uploadApi((u) => u.record("audio", (f) => void uploadFilesToCanvas([f], { cardId: targetCardId, worldX: at?.x, worldY: at?.y })));
  else void toggleVoiceRecording(targetCardId, at);
}

/** Video: on tinking.app the recorder of upload.js; locally the camera dialog in rare.ts. */
function recordVideo(targetCardId: string | null = null, at?: { x: number; y: number }): void {
  if (__SITE__ && LIVE) {
    uploadApi((u) => u.record("video", (f) => void uploadFilesToCanvas([f], { cardId: targetCardId, worldX: at?.x, worldY: at?.y })));
    return;
  }
  void rare().then((r) => r.recordLocalVideo()).then((f) => {
    if (f) void uploadFilesToCanvas([f], { cardId: targetCardId, worldX: at?.x, worldY: at?.y });
  }).catch(() => {});
}

async function drop3dTinkMascot(
  targetCardId: string | null = null,
  draftSpot?: { x: number; y: number },
): Promise<void> {
  if (mediaDialog.open) mediaDialog.close();
  showToast("Tinking.... crafting 3D Tink (.glb)");
  try {
    const glbBytes = (await loadGlbViewer()).buildTinkMascotGlb();
    const file = new File([glbBytes as unknown as BlobPart], "Tink.glb", { type: "model/gltf-binary" });
    const base64Data = await fileToBase64(file);
    const spot = draftSpot ?? freeSpotInView(320, 260);
    await transport.uploadAsset({
      field: currentField,
      filename: "Tink.glb",
      mimeType: "model/gltf-binary",
      base64Data,
      cardId: targetCardId || undefined,
      x: targetCardId ? undefined : spot.x,
      y: targetCardId ? undefined : spot.y,
    });
    showToast("3D Tink added");
  } catch (e) {
    showToast(ownWords(e));
  }
}

async function createFieldPortalCard(
  draftSpot?: { x: number; y: number },
  targetCardId: string | null = null,
): Promise<void> {
  const put = async (slug: string) => {
    const spot = draftSpot ?? freeSpotInView(260, 340);
    await transport.sync(
      withClientRev({
        action: "put_card",
        field: currentField,
        card: targetCardId
          ? { id: targetCardId, text: `[[field:${slug}]]`, w: 260, h: 340, color: "sage" }
          : { text: `[[field:${slug}]]`, x: spot.x, y: spot.y, w: 260, h: 340, color: "sage" },
      }),
    );
    showToast("Portal made");
  };
  // This computer's thoughts are picked by their faces; on tinking.app a thought's address is typed.
  if (!(__SITE__ && LIVE)) return pickThought("Portal to which thought?", (id) => void put(id));
  const picked = await ask({
    title: "Portal to another thought",
    message: "The address of a thought: @handle/id.",
    input: { label: "@handle/id", placeholder: "@handle/f-1a2b3c4d5e" },
    ok: "Open Portal",
  });
  const slug = typeof picked === "string" ? slugifyPortalTarget(picked) : "";
  if (slug) await put(slug);
}

// ---- Re-tink (points 9, 18, 26, 28) ----

/** A face from a search line: its first picture (local files only) and its words. */
function snippetFace(text: string, local: boolean): Face {
  const m = local ? /\[\[file:assets\/([^\]]+\.(?:png|jpe?g|gif|webp|avif))\]\]/i.exec(text) : null;
  const words = faceWords(text).replace(/\s+/g, " ").trim();
  return { kind: m ? "picture" : "text", words: words.length > 60 ? `${words.slice(0, 59).trimEnd()}…` : words || (m ? "Picture" : "Tink"), ...(m ? { assetId: m[1] } : {}) };
}

/** What the rare parts read and do here (rare.ts). */
function here(): Here {
  return { field: () => currentField, faces: () => thoughtFaces, loadFaces, src: faceSrc, matches: matchesThought, call: (b) => transport.call(b), toast: showToast, err: plainError, coarse };
}
/** One of this computer's thoughts, picked by its face (the local app's Re-tink and Portal): pickers.ts. */
function pickThought(title: string, onPick: (id: string) => void, fresh?: () => void): void {
  void rare().then((r) => r.pickThought(here(), title, onPick, fresh), () => {});
}

/** Where a copy waits to be placed, once its thought is open (a re-tink into another local thought). */
let pendingPlace: { field: string; cardId: string; back: () => void } | null = null;
function placePending(): void {
  const p = pendingPlace;
  if (!p || p.field !== currentField) return;
  pendingPlace = null;
  const card = cardOf(p.cardId);
  if (!card) return;
  // The copy waits at a free spot near the middle of the screen.
  const spot = freeSpotInView(card.w || DEFAULT_CARD_W, measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H);
  card.x = spot.x;
  card.y = spot.y;
  spatialIndex.updateCardPosition(card, measuredCardHeights.get(card.id) || card.h);
  scheduleCoalescedSync(`card:${card.id}`, { action: "move_card", field: currentField, cardId: card.id, x: card.x, y: card.y, w: card.w, h: card.h }, 0);
  startPlacing(card.id, { back: p.back });
}

/** One of the service's scripts (/assets/<name>.js), loaded the first time it is needed; null again when it failed. */
const siteScripts = new Map<string, Promise<unknown>>();
function siteScript<T>(name: string, global: string, run: (api: T) => void, failed: string): void {
  // Here already: in this same tap (a phone keeps its keyboard up only for a focus inside the tap).
  const here = (window as unknown as Record<string, T | undefined>)[global];
  if (here) return run(here);
  const p = siteScripts.get(name) ?? new Promise((done, fail) => {
    const el = h("script", { src: `/assets/${name}.js` });
    el.onload = done;
    el.onerror = fail;
    document.head.append(el);
  });
  siteScripts.set(name, p);
  void p.then(() => {
    const api = (window as unknown as Record<string, T | undefined>)[global];
    if (!api) throw 0;
    run(api);
  }).catch(() => (siteScripts.delete(name), failed && showToast(failed)));
}

/** Files on tinking.app (/assets/upload.js, shared with the Collective's New Tink): each Tink is there at once with
 *  its picture from this device; the bytes go up after, with progress on the Tink, waiting out a lost connection. */
type UploadCards = Array<{ text: string; x: number; y: number; w: number; h: number; color: string; meta: Card["meta"] }>;
type UploadApi = {
  land(files: File[], o: { words?: string; worldX?: number; worldY?: number }, ctx: typeof siteUpload): Promise<void>;
  resume(ctx: typeof siteUpload): void;
  record(kind: "audio" | "video", then: (f: File) => void): void;
};
const uploadApi = (run: (u: UploadApi) => void) => siteScript("upload", "TinkingUpload", run, "Could not add files. Try again.");
const siteUpload = {
  key: () => (LIVE ? `${LIVE.h}/${LIVE.s}` : ""),
  handle: () => LIVE?.h ?? "",
  // A collaborator's files are held to their own plan (assets/upload.js).
  role: () => liveInfo.role,
  layer: () => cardLayer,
  url: (id: string) => transport.getAssetUrl(id),
  name: (f: File) => transport.engine?.assetName?.(f.name, f.type) ?? "file",
  spots: landSpots,
  shown: (id: string, url: string) => sentHere.set(id, url),
  async make(cards: UploadCards): Promise<string[]> {
    const before = new Set(snapshot.doc.cards.map((c) => c.id));
    const writes = cards.map((card) => syncRev({ action: "put_card", card: card as never }));
    grouped(writes);
    await Promise.allSettled(writes);
    const neu = snapshot.doc.cards.filter((c) => !before.has(c.id));
    const ids = cards.map((c) => neu.splice(neu.findIndex((n) => n.text === c.text) >>> 0, 1)[0]?.id ?? "");
    settled(ids.filter(Boolean));
    return ids;
  },
  told: async (cardId: string, f: File, assetId: string) =>
    transport.uploadAsset({ field: currentField, filename: f.name, mimeType: f.type || "application/octet-stream", base64Data: "", cardId, assetId, transcript: await ooxmlTranscript(f) } as never),
  el: (cardId: string) => getMountedCardEl(cardId),
  has: (cardId: string) => spatialIndex.cardById.has(cardId),
  remove: (cardId: string) => (selectedCardIds.delete(cardId), transport.sync({ action: "delete_card", field: currentField, cardId })),
  say: showToast,
};

/** Where a new Tink of w x h lands on a phone: no wider than the screen, clear of the rest, in sight. */
function phoneSpot(w: number, h: number): { x: number; y: number; w: number; h: number } {
  w = Math.min(w, Math.floor((viewport.clientWidth - 24) / camera.zoom));
  h = Math.min(h, Math.floor((viewport.clientHeight - 236) / camera.zoom));
  const s = freeSpotInView(w, h);
  // No room in sight: under everything in its column, and the view eases there (settled).
  const all = [...snapshot.doc.cards.map((c) => ({ ...c, h: measuredCardHeights.get(c.id) || c.h })), ...snapshot.doc.boxes];
  const on = (x: number, y: number) => all.filter((r) => r.x < x + w + 24 && r.x + r.w > x - 24 && r.y < y + h + 24 && r.y + r.h > y - 24);
  if (on(s.x, s.y).length) {
    s.x = Math.round(screenToWorld(12, 0).x);
    s.y = Math.round(Math.max(screenToWorld(0, 84).y, ...all.filter((r) => r.x < s.x + w && r.x + r.w > s.x).map((r) => r.y + r.h + 40)));
  }
  return { ...s, w, h };
}

/** Create > Box on a phone: around the Tinks chosen, else a box in sight; chosen, its corners to pull. */
function phoneBox(): void {
  const before = new Set(snapshot.doc.boxes.map((b) => b.id));
  const sel = [...selectedCardIds].map((id) => cardOf(id)).filter((c) => c) as Card[];
  // Room for its name above them, 24 around.
  const fitBox = (r: Array<{ x: number; y: number; w: number; h: number }>) => {
    const x = Math.min(...r.map((c) => c.x)) - 24, y = Math.min(...r.map((c) => c.y)) - 52;
    return { x, y, w: Math.max(...r.map((c) => c.x + c.w)) + 24 - x, h: Math.max(...r.map((c) => c.y + c.h)) + 24 - y };
  };
  const s = sel.length ? fitBox(sel.map((c) => ({ ...c, h: measuredCardHeights.get(c.id) || c.h }))) : phoneSpot(DEFAULT_BOX_W, DEFAULT_BOX_H);
  void transport
    .sync({ action: "put_box", field: currentField, box: { title: `Box ${before.size + 1}`, ...s, color: "sky" } })
    .then(() => {
      const b = snapshot.doc.boxes.find((x) => !before.has(x.id));
      if (!b) return;
      selectedCardIds.clear();
      selectedBoxId = b.id;
      renderAll();
      // In sight, as new Tinks are (settled).
      const v = viewport.getBoundingClientRect(), a = screenToWorld(12, 76), z = screenToWorld(v.width - 12, v.height - 150);
      if (b.x < a.x || b.y < a.y || b.x + b.w > z.x || b.y + b.h > z.y) {
        const zoom = clampZoom(Math.min(camera.zoom, (v.width - 24) / b.w, (v.height - 226) / b.h));
        animateCameraTo({ zoom, x: v.width / 2 - (b.x + b.w / 2) * zoom, y: (v.height - 74) / 2 - (b.y + b.h / 2) * zoom }, 320);
      }
      boxLayer.querySelector(`[data-box-id="${cssEsc(b.id)}"]`)?.classList.add("tk-land");
      navigator.vibrate?.(8);
      showToast(sel.length ? `Boxed ${sel.length === 1 ? "1 Tink" : `${sel.length} Tinks`}` : "Box added");
    })
    .catch((e) => showToast(plainError(e)));
}

/** What the service's kind sheets (/assets/make.js) may do here. */
const siteMake = {
  room: null as null | { x: number; y: number; w: number; h: number },
  /** Its save was refused (the person was told why, kept here for the sheet): the wait ends at once. */
  no: null as null | ((why: string) => void),
  why: "",
  /** A Tink of these words, made as the editor makes it (the same commands), landing in sight. Its id, "" when it
   *  never came, or null when it was refused (already said). */
  make(text: string, w = DEFAULT_CARD_W, h = DEFAULT_CARD_H): Promise<string | null> {
    const before = new Set(spatialIndex.cardById.keys());
    openStudioForNewCard(0, 0);
    // The room it will need (a post or a player grows when its link is read), kept clear for it.
    Object.assign(studioDraftPos, (this.room = phoneSpot(w, h)));
    studioTextarea.value = text;
    closeStudio(true);
    this.room = null;
    return new Promise((done) => {
      let n = 0;
      this.no = (why) => ((n = -1), (this.why = why));
      const t = setInterval(() => {
        const c = snapshot.doc.cards.find((x) => !before.has(x.id));
        if (c || n < 0 || ++n > 80) clearInterval(t), (this.no = null), c && settled([c.id]), done(c?.id ?? (n < 0 ? null : ""));
        // Grown past the screen once its link was read: the view eases to it again.
        if (c) for (const ms of [900, 2600]) setTimeout(() => { const r = getMountedCardEl(c.id)?.getBoundingClientRect(); if (r && (r.right > innerWidth || r.bottom > innerHeight - 150)) settled([c.id]); }, ms);
      }, 100);
    });
  },
  /** The view eases so this Tink stands at the top, above a sheet. */
  lift(id: string): void {
    const c = cardOf(id);
    if (c) animateCameraTo({ zoom: camera.zoom, x: viewport.clientWidth / 2 - (c.x + c.w / 2) * camera.zoom, y: 84 - c.y * camera.zoom }, 260);
  },
  text: (id: string) => cardOf(id)?.text ?? null,
  edit(id: string, text: string): void {
    const c = cardOf(id);
    if (!c || c.text === text) return;
    const base = c.text;
    c.text = text;
    renderAll();
    void syncRev(based({ action: "put_card", card: { id, text } }, base)).catch((e) => showToast(plainError(e)));
  },
  chat: () => void createChatCard(),
  box: phoneBox,
  voice: recordVoice,
  sketch: () => setSketchDrawMode(true),
  /** A thought's Tink by its face (the Re-tink wall): here, its id; elsewhere, its address. */
  wall(title: string, pick: (t: RetinkPick & { here: boolean }) => void): void {
    retinkApi((r) => r.pick({ handle: LIVE!.h, field: LIVE!.s, title, opener: document.activeElement, pick: (t: RetinkPick) => pick({ ...t, here: t.handle === LIVE!.h && t.field === LIVE!.s }), parse: tinkingAddress } as never));
  },
  /** The words editor, for anyone who would rather type a command. */
  type(words: string): void {
    newCardInView();
    studioTextarea.value = `/${words ? ` ${words}` : ""}`;
    studioTextarea.setSelectionRange(1, 1);
    onStudioTextChanged();
  },
  say: showToast,
};
type MakeApi = Record<"kinds" | "button", (c: typeof siteMake, words: string) => void> & { table(c: typeof siteMake, id: string): void };
/** The service's kind sheets: every kind made by tapping, on a phone (/assets/make.js). */
const makeApi = (run: (m: MakeApi) => void, failed = "Could not open that. Try again.") => siteScript("make", "TinkingMake", run, failed);

type RetinkPick = { handle: string; field: string; cardId: string };
type RetinkApi = {
  open(o: { handle: string; field: string; cardId: string; opener: HTMLElement | null; view?: string }): void;
  pick(o: { handle: string; field: string; opener: Element | null; pick(t: RetinkPick): void; parse(s: string): TinkingAddress | null }): void;
};
/** The service's Re-tink sheet and wall (/assets/retink.js), loaded the first time either is asked for. */
const retinkApi = (run: (r: RetinkApi) => void) => siteScript("retink", "TinkingRetink", run, "Could not re-tink. Try again.");

/** The Tink's ⋯ Re-tink…: on tinking.app the service's sheet; on this computer, into another of your thoughts. */
function retinkCard(card: Card, view?: string): void {
  if (__SITE__ && LIVE) return retinkApi((r) => r.open({ handle: LIVE!.h, field: LIVE!.s, cardId: card.id, opener: getMountedCardEl(card.id), view }));
  const from = currentField;
  const into = async (dest: string) => {
    try {
      // Going there leaves a step in the history first: Back (and Undo) come here again.
      try {
        window.history.pushState({ tkFrom: from }, "", window.location.href);
      } catch {
        // An opaque frame keeps no history.
      }
      const r = await transport.call({ action: "retink_card", field: dest, to: from, cardId: card.id });
      if (typeof r.refused === "string" || typeof r.cardId !== "string") return showToast(typeof r.refused === "string" ? r.refused : "Could not re-tink. Try again.");
      pendingPlace = { field: dest, cardId: r.cardId, back: () => window.history.back() };
      switchField(dest);
    } catch (e) {
      showToast(plainError(e));
    }
  };
  pickThought("Re-tink into which thought?", (id) => void into(id), () => void transport.call({ action: "create_field", field: from }).then((r) => {
    const id = replyFieldId(r);
    if (id) void into(id);
  }, (e) => showToast(plainError(e))));
}

/**
 * Create's Re-tink (P): a wall of Tinks as they look, newest first, to place one here (the placing state).
 * On tinking.app the service's wall (yours, your collections', everyone's; a pasted link too); here, this computer's.
 */
function openRetinkHere(draftSpot?: { x: number; y: number }): void {
  // Not offered where the person only adds Tinks (the service re-tinks into a thought of one's own or a member's).
  if (__SITE__ && LIVE && liveInfo.role === "collab") return;
  const spot = () => draftSpot ?? freeSpotInView(DEFAULT_CARD_W, DEFAULT_CARD_H);
  const land = async (it: RetinkPick) => {
    const at = spot();
    try {
      if (__SITE__ && LIVE) {
        if (it.handle !== LIVE.h || it.field !== LIVE.s) {
          // From another thought: the service copies it, with its files and where it came from.
          const res = await fetch("/api/retink", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ from: { handle: it.handle, field: it.field, cardId: it.cardId }, to: { kind: "thought", handle: LIVE.h, field: LIVE.s } }),
          });
          const j = (await res.json().catch(() => ({}))) as { id?: string; placed?: { cardId?: string }; error?: string };
          if (res.ok && j.placed?.cardId) return void landWhenHere(j.placed.cardId, at, j.id);
          throw new Error(j.error || "Could not re-tink. Try again.");
        }
        const src = cardOf(it.cardId);
        if (!src) throw new Error("That Tink is not here any more.");
        const id = `card_${Math.random().toString(16).slice(2, 10).padEnd(8, "0")}`;
        await syncRev({
          action: "put_card",
          card: { id, text: src.text, x: at.x, y: at.y, w: src.w, h: src.h, color: src.color,
            meta: { ...(src.meta?.attachments ? { attachments: src.meta.attachments } : {}), ...(src.meta?.textStyle ? { textStyle: src.meta.textStyle } : {}) } },
        });
        return void landWhenHere(id, at);
      }
      const r = await transport.call({ action: "retink_card", field: currentField, to: it.field, cardId: it.cardId, x: at.x, y: at.y });
      if (typeof r.refused === "string" || typeof r.cardId !== "string") throw new Error(typeof r.refused === "string" ? r.refused : "Could not re-tink. Try again.");
      startPlacing(r.cardId, { back: () => {} });
    } catch (e) {
      showToast(plainError(e));
    }
  };
  if (__SITE__ && LIVE) return retinkApi((r) => r.pick({ handle: LIVE!.h, field: LIVE!.s, opener: document.activeElement, pick: (t) => void land(t), parse: tinkingAddress }));
  // This computer's Tinks: the thoughts changed last first, each one's newest Tinks first (pickers.ts).
  void rare().then((r) => r.retinkWall(here(), (it) => void land(it)), () => {});
}

/** The "Re-tinked" chip: on tinking.app the Tink's paths (the service's sheet; the page around a shared view opens it); here, the original. */
function openOriginal(card: Card | undefined): void {
  if (__SITE__ && card) return VIEW ? window.parent.postMessage({ type: "tinking:paths", cardId: card.id }, parentOrigin() || "*") : retinkCard(card, "paths");
  const pv = card?.meta?.provenance;
  const who = pv?.originHandle || pv?.forkedFromHandle;
  if (!pv || !who) return;
  const field = pv.originHandle ? pv.originField : pv.forkedFromField;
  const path = `/@${who}${field ? `/${field}${pv.originHandle && pv.originCardId ? `/${pv.originCardId}` : ""}` : ""}`;
  if (__SITE__) window.location.assign(path);
  else renderHandlers.onOpenLink(`https://tinking.app${path}`);
}

/** One Tink's own address: /@h/<thought>/<card> on tinking.app; here, this page with ?tink=. */
function tinkLink(id: string): string {
  if (__SITE__ && LIVE) return new URL(`/@${LIVE.h}/${LIVE.s}/${encodeURIComponent(id)}`, location.href).href;
  const u = new URL(location.href);
  u.searchParams.set("field", currentField);
  u.searchParams.set("tink", id);
  return u.href;
}
function copyTinkLink(id: string): void {
  void copyTextToClipboard(tinkLink(id)).then(() => showToast("Link to this Tink copied."), () => showToast("Could not copy the link"));
}

/** May a paste here be a re-tink: a cloud thought this person edits (its owner or a member), online. */
const mayRetink = () => Boolean(__SITE__ && LIVE && (liveInfo.role === "owner" || liveInfo.role === "member") && navigator.onLine);
/** The Tinks and thoughts a paste names when it is nothing but Tinking links to them, and a re-tink may be made here. */
function tinkLinks(text?: string): TinkingAddress[] | null {
  const all = mayRetink() && text ? text.split(/\s+/).map(tinkingAddress) : [];
  return all.length && all.length <= 10 && all.every((a) => a?.f) ? (all as TinkingAddress[]) : null;
}

/**
 * Pasting (or dropping) Tinking links: each a re-tink placed here through the service's one door (POST /api/retink), a
 * quiet placeholder where it lands until it arrives, then the placing bar with Undo and Keep as a link. A Tink of this
 * thought (or the thought itself, or one inside it) is already here: it is shown. One that cannot be re-tinked stays a link.
 */
async function pasteTinks(list: TinkingAddress[], at: { x: number; y: number }, text: string): Promise<void> {
  const ids: string[] = [];
  let last = "";
  for (const [i, a] of list.entries()) {
    const p = { x: at.x + i * 28, y: at.y + i * 28 };
    const here = a.h === LIVE!.h && a.f === LIVE!.s ? a.c ?? anchorIdOf(snapshot.doc) : snapshot.doc.cards.find((c) => [a.f, `@${a.h}/${a.f}`].includes(c.meta?.deep!))?.id;
    if (here && spatialIndex.cardById.has(here)) {
      selectOnly(here);
      renderAll();
      showToast("That Tink is already in this thought.");
      continue;
    }
    const ph = h("div", { class: "tk-ph", role: "status", text: "Re-tinking…" });
    Object.assign(ph.style, { left: `${p.x}px`, top: `${p.y}px` });
    cardLayer.append(ph);
    try {
      const res = await fetch("/api/retink", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from: { handle: a.h, field: a.f, cardId: a.c }, to: { kind: "thought", handle: LIVE!.h, field: LIVE!.s }, ...p }),
      });
      const j = (await res.json().catch(() => ({}))) as { id?: string; placed?: { cardId?: string }; error?: string };
      if (!j.placed?.cardId) throw new Error(res.status === 404 ? "" : j.error);
      ids.push(j.id!);
      last = j.placed.cardId;
      for (let n = 0; n < 40 && !spatialIndex.cardById.has(last); n++) await new Promise((r) => setTimeout(r, 125));
    } catch (e) {
      await syncRev({ action: "put_card", card: { text: a.url, ...p } }).catch(() => {});
      showToast(ownWords(e) || "It stays a link: it can't be re-tinked.");
    }
    ph.remove();
  }
  if (last) startPlacing(last, { retink: ids.join(" "), link: text, back: () => (renderAll(), showToast("Re-tink undone")) });
}

/** A copy the service (or this page) just made here: once it has arrived, it moves to `at` and is placed. */
function landWhenHere(id: string, at: { x: number; y: number }, retink?: string, tries = 0): void {
  const card = cardOf(id);
  if (!card) return void (tries < 40 ? window.setTimeout(() => landWhenHere(id, at, retink, tries + 1), 125) : showToast("The re-tinked Tink did not arrive. Look again in a moment."));
  if (card.x !== at.x || card.y !== at.y) {
    card.x = at.x;
    card.y = at.y;
    spatialIndex.updateCardPosition(card, measuredCardHeights.get(id) || card.h);
    scheduleCoalescedSync(`card:${id}`, { action: "move_card", field: currentField, cardId: id, x: at.x, y: at.y, w: card.w, h: card.h }, 0);
  }
  startPlacing(id, { ...(retink ? { retink } : {}), back: () => {} });
}

/** Apple Notes (the local app reads the Mac's own): in rare.ts, with what it needs from here. */
const appleApi = (): AppleApi => ({
  call: (o) => transport.call({ field: currentField, ...o } as Parameters<typeof transport.call>[0]),
  put: (card) => syncRev({ action: "put_card", card: card as unknown as PutCardInput }).then((n) => (card.id as string | undefined) ?? (n ?? snapshot).doc.cards.at(-1)?.id),
  unfurl: (url, cardId) => void transport.unfurlUrl({ field: currentField, url, cardId }).catch(() => {}),
  spot: freeSpotInView,
  toast: showToast,
  err: plainError,
  local: !__SITE__ && transport.mode !== "browser",
  url: ensureUrl,
  away: () => mediaDialog.open && mediaDialog.close(),
});
function openAppleNotesDialog(editCardId: string | null = null, spot?: { x: number; y: number }): void {
  void rare().then((r) => r.openAppleNotes(appleApi(), editCardId, spot), () => {});
}

const toHttps = (rest: string) => ["https", rest.replace(/^\/+/, "")].join("://");
/** A typed address with its https:// added when it was left off. */
function ensureUrl(raw: string): string {
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*$/i.test(s)) return toHttps(s);
  return s;
}

// Apple Notes needs the Mac's own notes: the local app only (DESIGN-17 section 4).
if (__SITE__) mediaAppleNotesBtn?.remove();
else mediaAppleNotesBtn?.addEventListener("click", () => openAppleNotesDialog(mediaTargetCardId));

/** Box: the next drag on the Field draws one (the dock's line says so, with Cancel). */
function toggleBoxDraw(): void {
  if (__SITE__ && LIVE && coarse()) return phoneBox();
  setBoxDrawMode(!boxDrawMode);
  if (boxDrawMode && !dock) showToast("Drawing a box");
}

function undo(): void {
  const top = undoGroups.at(-1);
  const g = top?.after === (snapshot.doc.revision ?? 0) ? undoGroups.pop()! : null;
  if (!g) undoGroups.length = 0;
  void (async () => {
    for (let i = 0; i < (g?.n ?? 1); i++) await transport.sync({ action: "undo", field: currentField });
    // The press before it is next: what it left is back, at a new revision.
    const next = undoGroups.at(-1);
    if (g && next?.after === g.before) next.after = snapshot.doc.revision ?? 0;
  })()
    .then(() => showToast("Undid last change"))
    .catch(toastErr);
}

function redo(): void {
  if (!(snapshot as UxSnapshot).canRedo) {
    showToast("Nothing to redo");
    return;
  }
  void transport
    .call({ action: "redo", field: currentField })
    .then((reply) => {
      // Say what the engine did, not what we asked for.
      if (reply.redone === false) {
        (snapshot as UxSnapshot).canRedo = false;
        dock?.sync();
        showToast("Nothing to redo");
      } else {
        showToast("Redid last change");
      }
    })
    .catch(toastErr);
}


function adoptAll(): void {
  void transport
    .adopt({ action: "adopt_all", field: currentField })
    .then(() => showToast("Adopted everything agents proposed"))
    .catch(toastErr);
}

/**
 * Keep it (the arrival line): the thought's notes and page steps become the person's, in one change; a command,
 * an AI Tink or a table read from a file keeps its own Adopt. Then, signed in and with nothing left locked, onto
 * the Desk; else where it is kept and what is left to adopt.
 */
function keepArrival(locked: number): void {
  const field = snapshot.doc.name;
  void transport
    .adopt({ action: "adopt_all", field, keep: true })
    .then(() => {
      markFrom(field, null);
      updateHudActions();
      return loadChrome().then(() => window.__tinkingChrome!.kept(field, locked));
    })
    .catch(toastErr);
}

/** Pause or resume automatic runs (not in the site build, where nothing runs by itself). */
function toggleAutoRun(): void {
  const nextPaused = !Boolean(snapshot.doc.autoDispatchPaused);
  void syncRev({ action: "set_auto_pause", paused: nextPaused })
    .then(() => showToast(nextPaused ? "Auto-run paused" : "Auto-run on"))
    .catch(toastErr);
}

function runAll(): void {
  if (runningAll) return;
  runningAll = true;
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
    .catch(toastErr)
    .finally(() => (runningAll = false));
}

// The two below talk to an MCP host; the site build has none, so More does not offer them there.
function sendSteps(): void {
  const steps = lastReport?.pendingAgentSteps || [];
  if (steps.length === 0) return;
  const prompt = steps.map((s) => s.promptEnvelope).join("\n\n---\n\n");
  void transport
    .sendMessage(prompt)
    .then(() => showToast(`Sent ${steps.length} step(s) to Agent`))
    .catch(toastErr);
}

function attachSelection(): void {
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
    .catch(toastErr);
}

function zoomAroundCenter(factor: number, animate = false): void {
  const rect = viewport.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const prevZoom = camera.zoom;
  let nextZoom = clampZoom(prevZoom * factor);
  // Snap cleanly to 100% when stepping across 1.0 so returning to 100% feels crisp and exact!
  if ((prevZoom < 0.995 && nextZoom > 1.005) || (prevZoom > 1.005 && nextZoom < 0.995)) {
    nextZoom = 1;
  }
  const ratio = nextZoom / prevZoom;
  const target: CameraState = {
    x: cx - (cx - camera.x) * ratio,
    y: cy - (cy - camera.y) * ratio,
    zoom: nextZoom,
  };
  if (animate) animateCameraTo(target, 150);
  else {
    camera = target;
    scheduleViewportFrame();
  }
}

function resetZoomTo100(animate = true): void {
  const rect = viewport.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const ratio = 1 / camera.zoom;
  const target: CameraState = {
    x: cx - (cx - camera.x) * ratio,
    y: cy - (cy - camera.y) * ratio,
    zoom: 1,
  };
  if (animate) animateCameraTo(target, 180);
  else {
    camera = target;
    scheduleViewportFrame();
  }
}

btnZoomIn.addEventListener("click", () => zoomAroundCenter(1.35, true));
btnZoomOut.addEventListener("click", () => zoomAroundCenter(1 / 1.35, true));
zoomReadout.addEventListener("click", () => resetZoomTo100(true));
btnFit.addEventListener("click", () => fitAll(true));
btnExitFocus.addEventListener("click", () => exitFocusMode());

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
  if (e.altKey && !isTypingTarget(e.target)) {
    viewport.classList.add("alt-connect");
  }

  // Cmd K, Ctrl K, or "/" (X's key) puts the cursor in the search.
  if (((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") || (e.key === "/" && !isTypingTarget(e.target))) {
    e.preventDefault();
    openPalette();
    return;
  }

  // Cmd/Ctrl + = / + / - / 0: Intentional canvas zoom in, zoom out, and 100% reset
  if ((e.metaKey || e.ctrlKey) && !e.altKey) {
    if (e.key === "=" || e.key === "+") {
      e.preventDefault();
      zoomAroundCenter(1.35, true);
      return;
    }
    if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      zoomAroundCenter(1 / 1.35, true);
      return;
    }
    if (e.key === "0") {
      e.preventDefault();
      resetZoomTo100(true);
      return;
    }
  }

  if ((e.metaKey || e.ctrlKey) && e.key === ".") {
    if (focusedCardId) {
      e.preventDefault();
      exitFocusMode();
      return;
    }
  }

  if (e.key === "Escape") {
    // The Style sheet closes on Escape wherever the focus is (opened by S, the focus may not have reached it yet).
    if (styleSrc) return closeStyle(true);
    if (voiceRecorder?.active) {
      voiceRecorder.cancel();
      voiceTargetCardId = null;
      syncVoiceButtonUi(false);
      showToast("Canceled voice recording");
      return;
    }
    if (fieldMenu) {
      closeFieldMenu();
      btnField.focus();
      return;
    }
    if (tapWireFromId || wireConnectMode) {
      setWireConnectMode(false);
      return;
    }
    if (selectedInk.size) {
      selectedInk.clear();
      return renderFieldInkNow();
    }
    if (sketchDrawMode) {
      setSketchDrawMode(false);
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
      e.preventDefault();
      if (document.body.classList.contains("fs")) {
        lastEscTimestamp = 0;
        if (document.activeElement instanceof HTMLElement && cardLayer.contains(document.activeElement)) {
          document.activeElement.blur();
        }
        exitFocusMode();
        return;
      }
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

  // Shift+B: Open Blueprints & Starter Recipes drawer
  if (
    e.shiftKey &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    e.key.toLowerCase() === "b" &&
    !studioOpen &&
    !document.querySelector("dialog[open]") &&
    !(__SITE__ && viewing)
  ) {
    e.preventDefault();
    openBlueprints();
    return;
  }

  // Shift+P: Open Present Mode (Box -> Chain -> Whole Thought)
  if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "p" && !studioOpen && !document.querySelector("dialog[open]")) {
    e.preventDefault();
    presentSelectionOrField();
    return;
  }

  const plainKey = !e.metaKey && !e.ctrlKey && !e.altKey;
  const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (selectedInk.size && (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "d") {
    e.preventDefault();
    return copyInk();
  }
  if (nudge && plainKey && selectedInk.size) {
    e.preventDefault();
    const st = e.shiftKey ? 40 : 8;
    return putInk(inkMoved(selInk(), nudge[0]! * st, nudge[1]! * st));
  }
  const nothingOpen = !studioOpen && !document.querySelector("dialog[open]");
  if (plainKey && nothingOpen && e.key === "?") {
    e.preventDefault();
    openShortcuts();
    return;
  }
  if (plainKey && !e.shiftKey && nothingOpen) {
    const k = e.key.toLowerCase();
    if (k === "n") {
      e.preventDefault();
      newCardInView();
      return;
    }
    if (k === "p") {
      e.preventDefault();
      openRetinkHere();
      return;
    }
    if (k === "b") {
      e.preventDefault();
      toggleBoxDraw();
      return;
    }
    if (k === "d") {
      e.preventDefault();
      setSketchDrawMode(!sketchDrawMode);
      return;
    }
    if (k === "f") {
      e.preventDefault();
      fitAll(true);
      return;
    }
    if (k === "l" && (selectedBoxId || selectedCardIds.size === 1)) {
      e.preventDefault();
      lockSelected();
      return;
    }
    if (k === "0") {
      e.preventDefault();
      resetZoomTo100(true);
      return;
    }
    if (e.key === "=" || e.key === "+") {
      e.preventDefault();
      zoomAroundCenter(1.35, true);
      return;
    }
    if (e.key === "-") {
      e.preventDefault();
      zoomAroundCenter(1 / 1.35, true);
      return;
    }
    if (k === "w") {
      e.preventDefault();
      const single = getSingleSelectedCard();
      if (wireConnectMode || tapWireFromId) {
        setWireConnectMode(false);
      } else if (single) {
        tapWireFromId = single.id;
        tapWireFromSide = undefined;
        setWireConnectMode(true);
        showToast("Wiring");
      } else {
        setWireConnectMode(true);
        showToast("Wiring");
      }
      return;
    }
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
    !docDialog.open &&
    !document.querySelector("#apple-notes-dialog[open]")
  ) {
    e.preventDefault();
    void createChatCard();
    return;
  }

  if (e.key === "Enter" && selectedCardIds.size === 1) {
    const id = [...selectedCardIds][0];
    const card = cardOf(id);
    if (card) {
      e.preventDefault();
      const selKind = snapshot.parsed[card.id]?.kind;
      if (selKind === "shell") {
        enterFocusMode(card);
      } else if (selKind === "chat") {
        const ta = cardLayer.querySelector<HTMLTextAreaElement>(
          `textarea[data-chat-composer="${cssEsc(card.id)}"]`,
        );
        if (ta && !ta.disabled) ta.focus();
      } else {
        openStudioForExistingCard(card);
      }
    }
    return;
  }

  if ((e.metaKey || e.ctrlKey) && ((e.shiftKey && e.key.toLowerCase() === "z") || (e.ctrlKey && e.key.toLowerCase() === "y"))) {
    e.preventDefault();
    redo();
    return;
  }

  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    undo();
    return;
  }

  if (e.key === "Backspace" || e.key === "Delete") {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    deleteSelection();
  }
});

/** Deletes what is selected: a wire, a box or the Tinks (Delete, Backspace, a phone's Delete). Undo brings it back. */
function deleteSelection(): void {
  if (selectedInk.size) {
    const ids = [...selectedInk];
    selectedInk.clear();
    snapshot.doc.strokes = (snapshot.doc.strokes ?? []).filter((x) => !ids.includes(x.id));
    renderFieldInkNow();
    void syncRev({ action: "delete_strokes", strokeIds: ids }).catch(toastErr);
    if (!selectedCardIds.size) return;
  }
  if (selectedWireId) {
    const id = selectedWireId;
    optimisticRemoveWire(id);
    closeWirePill();
    renderAll();
    void syncRev({ action: "delete_wire", wireId: id })
      .catch(toastErr);
    return;
  }
  if (selectedBoxId) {
    const id = selectedBoxId;
    selectedBoxId = null;
    optimisticRemoveBox(id);
    renderAll();
    void syncRev({ action: "delete_box", boxId: id })
      .catch(toastErr);
    return;
  }
  if (selectedCardIds.size > 0) {
    const ids = [...selectedCardIds];
    selectedCardIds.clear();
    optimisticRemoveCards(ids);
    renderAll();
    grouped(ids.map((cardId) => syncRev({ action: "delete_card", cardId })
      .catch(toastErr)));
  }
}

window.addEventListener("keyup", (e) => {
  if (e.code === "Space") {
    spacePressed = false;
    if (!activeDrag) viewport.classList.remove("panning");
  }
  if (!e.altKey) {
    viewport.classList.remove("alt-connect");
  }
});

window.addEventListener("blur", () => {
  spacePressed = false;
  if (!activeDrag) viewport.classList.remove("panning");
  viewport.classList.remove("alt-connect");
  clearFocusedPort();
  const ae = document.activeElement;
  const bCard = ae instanceof HTMLIFrameElement ? ae.closest<HTMLElement>(".field-card.is-browser-card") : null;
  const bid = bCard?.dataset.cardId;
  if (bid && !focusedCardId && !(selectedCardIds.size === 1 && selectedCardIds.has(bid) && !selectedBoxId && !selectedWireId)) {
    selectedCardIds.clear();
    selectedBoxId = null;
    selectedWireId = null;
    selectedCardIds.add(bid);
    renderAll();
  }
});

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

// ---- Arrival: remember where you were in each Field ----
const camKey = (field: string) => `tinking:cam:${field}`;
let camSaveTimer: number | null = null;
let camMovedAt = 0;
let camField = "";
let lastCamX = NaN;
let lastCamY = NaN;
let lastCamZ = NaN;

/** Called on every camera change: three compares, and one timer per pause (never one per frame). */
function noteCameraMoved(): void {
  if (camera.x === lastCamX && camera.y === lastCamY && camera.zoom === lastCamZ) return;
  lastCamX = camera.x;
  lastCamY = camera.y;
  lastCamZ = camera.zoom;
  if (popoverAnchor()) closePopover();
  if (!hasAppliedInitialFit) return;
  camMovedAt = performance.now();
  camField = currentField;
  if (camSaveTimer === null) camSaveTimer = window.setTimeout(saveCamera, 400);
}

function saveCamera(): void {
  if ((__SITE__ && viewing)) return;
  const wait = camMovedAt + 400 - performance.now();
  if (wait > 0) {
    camSaveTimer = window.setTimeout(saveCamera, wait);
    return;
  }
  camSaveTimer = null;
  if (camField !== currentField) return;
  try {
    localStorage.setItem(camKey(camField), JSON.stringify({ x: Math.round(camera.x), y: Math.round(camera.y), zoom: camera.zoom }));
  } catch {
    // Storage unavailable
  }
}

function restoreSavedCamera(): boolean {
  try {
    const raw = localStorage.getItem(camKey(currentField));
    if (!raw) return false;
    const c = JSON.parse(raw) as CameraState;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.zoom)) return false;
    camera = { x: c.x, y: c.y, zoom: clampZoom(c.zoom) };
    applyCameraTransform();
    return true;
  } catch {
    return false;
  }
}

/** First visit: fit, unless fitting would shrink cards below 45%; then start at 80% on the top-left content. */
function arriveAtField(): void {
  if (restoreSavedCamera()) {
    syncViewportDomOrMacro();
    return;
  }
  const bounds = spatialIndex.getBounds();
  const rect = viewport.getBoundingClientRect();
  if (!bounds || rect.width === 0) {
    fitAll(false);
    return;
  }
  const availW = Math.max(180, rect.width - 148);
  const availH = Math.max(180, rect.height - 196);
  const fitZoom = Math.min(1.05, availW / Math.max(100, bounds.maxX - bounds.minX), availH / Math.max(100, bounds.maxY - bounds.minY));
  if (fitZoom >= 0.45) {
    fitAll(false);
    return;
  }
  let best: { x: number; y: number } | null = null;
  for (const r of spatialIndex.cardRectById.values()) {
    if (!best || r.x + r.y < best.x + best.y) best = r;
  }
  const anchor = best ?? { x: bounds.minX, y: bounds.minY };
  const top = ($id("pill-top-left")?.getBoundingClientRect().bottom ?? 50) + 28;
  camera = { x: 28 - anchor.x * 0.8, y: top - anchor.y * 0.8, zoom: 0.8 };
  applyCameraTransform();
  syncViewportDomOrMacro();
}

/** A spot inside the visible area where a w x h card overlaps nothing. */
function freeSpotInView(w: number, h: number, except?: string): { x: number; y: number } {
  const rect = viewport.getBoundingClientRect();
  const top = ($id("pill-top-left")?.getBoundingClientRect().bottom ?? 50) + 12;
  const bottomBar = window.innerWidth <= 720 || dock ? 76 : 56;
  const a = screenToWorld(rect.left + 12, rect.top + top);
  const b = screenToWorld(rect.right - 12, rect.bottom - bottomBar);
  // Centred when it fits across the screen, else its left edge 12 px in: never off the left.
  const fitsW = b.x - a.x >= w;
  const cx = Math.round(fitsW ? (a.x + b.x) / 2 - w / 2 : a.x);
  const cy = Math.round((a.y + b.y) / 2 - h / 2);
  const roomy = fitsW && b.y - a.y >= h;
  const gap = 18;
  // Cards on screen with their measured heights (the index may still hold the default
  // height). One pass over the cards already in the DOM, only when a card is added.
  const shown: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const el of cardLayer.querySelectorAll<HTMLElement>(".field-card[data-card-id]")) {
    const c = cardOf(el.dataset.cardId || "");
    if (c && c.id !== except) shown.push({ x: c.x, y: c.y, w: c.w, h: measuredCardHeights.get(c.id) || c.h });
  }
  // The Tink being placed is not in its own way.
  const own = except ? spatialIndex.getNodeRect(except) : null;
  const hits = (r: { x: number; y: number; w: number; h: number }, x: number, y: number) =>
    r.x < x + w + gap && r.x + r.w > x - gap && r.y < y + h + gap && r.y + r.h > y - gap;
  const isFree = (x: number, y: number) => {
    if (roomy && (x < a.x || y < a.y || x + w > b.x || y + h > b.y)) return false;
    if (x < a.x - 0.5 || (fitsW && x + w > b.x)) return false;
    for (const r of shown) if (hits(r, x, y)) return false;
    for (const r of spatialIndex.queryNearbyRects({ x: x - gap, y: y - gap, w: w + gap * 2, h: h + gap * 2 })) {
      if (own && r.x === own.x - 4 && r.y === own.y - 4 && r.w === own.w + 8 && r.h === own.h + 8) continue;
      if (hits(r, x, y)) return false;
    }
    return true;
  };
  const sx = Math.round(w / 4 + 6);
  const sy = Math.round(h / 4 + 6);
  for (let ring = 0; ring <= 14; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const x = cx + dx * sx;
        const y = cy + dy * sy;
        if (isFree(x, y)) return { x, y };
      }
    }
  }
  return { x: cx, y: cy };
}

const onButtonFace = (e: PointerEvent) => Boolean(document.elementFromPoint(e.clientX, e.clientY)?.closest(".tk-btn"));

/** A button Tink's way out: a web address in a new tab, a Tink on this Field brought to the middle, a Field entered. */
function followButton(id: string): void {
  const b = parseButton(cardOf(id)?.text ?? "");
  const link = b?.link;
  if (!link) return showToast(b?.refused ?? "This button has no link yet");
  if (link.kind === "web") return renderHandlers.onOpenLink(link.url);
  if (link.kind === "field") return renderHandlers.onEnterField?.(link.to);
  const to = cardOf(link.id);
  if (!to) return showToast("That Tink is not in this thought");
  centerOn(to.x, to.y, to.id);
  renderAll();
}

let pendingCenter: { field: string; cardId?: string; x: number; y: number } | null = null;

function centerOn(x: number, y: number, cardId?: string): void {
  const card = cardId ? cardOf(cardId) : undefined;
  const cb = card ? spatialIndex.collapsedBoxOfCard(card.id) : null;
  if (cb) renderHandlers.onSetBox(cb.id, { collapsed: false });
  const cw = card?.w ?? DEFAULT_CARD_W;
  const ch = card ? measuredCardHeights.get(card.id) || card.h : DEFAULT_CARD_H;
  const rect = viewport.getBoundingClientRect();
  const zoom = camera.zoom < 0.6 ? 0.9 : camera.zoom;
  const px = card?.x ?? x;
  const py = card?.y ?? y;
  if (card) {
    selectedCardIds.clear();
    selectedCardIds.add(card.id);
  }
  // Search open (its arrows glide here): in the larger part of what is seen that it leaves, above or below it.
  const p = palette?.getBoundingClientRect();
  const seen = layH - kbPx;
  const cy = p ? (p.top > seen - p.bottom ? p.top / 2 : (p.bottom + seen) / 2) : rect.height / 2;
  animateCameraTo({ x: rect.width / 2 - (px + cw / 2) * zoom, y: cy - (py + ch / 2) * zoom, zoom }, 260);
}

function applyPendingCenter(): void {
  const p = pendingCenter;
  if (!p || p.field !== currentField) return;
  if (p.cardId && !spatialIndex.cardById.has(p.cardId) && snapshot.doc.cards.length === 0) return;
  pendingCenter = null;
  centerOn(p.x, p.y, p.cardId);
}

// ---- Arriving at one Tink: `?tink=<id>` (or the service's /@h/<thought>/<id>) flies to it and selects it;
// `?placed=<id>&retink=<id>` is a re-tinked copy just placed here: the placing state (points 9 and 28) ----
const landing: { card: string; placing: boolean; retink: string } | null = (__SITE__ && viewing) ? null : (() => {
  try {
    const u = new URL(location.href);
    const q = u.searchParams;
    const card = q.get("placed") || q.get("tink") || (__SITE__ && LIVE ? /^\/@[^/]+\/[^/]+\/([\w.:-]{1,80})\/?$/.exec(u.pathname)?.[1] : null) || "";
    if (!/^[\w.:-]{1,80}$/.test(card)) return null;
    const placing = q.has("placed");
    const retink = q.get("retink") || "";
    // Placed once: a reload or a Back to this page does not place it again.
    if (placing) {
      q.delete("placed");
      q.delete("retink");
      const was = location.pathname + location.search;
      history.replaceState(history.state, "", u.pathname + (q.toString() ? `?${q}` : "") + u.hash);
      if (__SITE__) noteTrail(was);
    }
    return { card, placing, retink: /^[\w-]{1,80}$/.test(retink) ? retink : "" };
  } catch {
    return null;
  }
})();
let landed = !landing;

/** The thought is open: a new thought's first Tink, then the Tink the address names. */
function arrived(): void {
  openNewThought();
  if (pendingPlace) requestAnimationFrame(placePending);
  if (landed) return;
  landed = true;
  const card = cardOf(landing!.card);
  if (!card) return showToast(landing!.placing ? "The re-tinked Tink is not here any more." : "That Tink is not in this thought any more.");
  if (landing!.placing) {
    // It lands on free room near the middle of the view, never on top of another Tink (the service places it blind).
    const at = freeSpotInView(card.w || DEFAULT_CARD_W, measuredCardHeights.get(card.id) || card.h || DEFAULT_CARD_H, card.id);
    if (card.x !== at.x || card.y !== at.y) {
      card.x = at.x;
      card.y = at.y;
      spatialIndex.updateCardPosition(card, measuredCardHeights.get(card.id) || card.h);
      syncMoveCard(card, undefined, 0);
    }
    return startPlacing(card.id, landing!.retink ? { retink: landing!.retink } : {});
  }
  centerOn(card.x, card.y, card.id);
  renderAll();
}

/** The Tink being placed (its bar shows), and how its Undo goes. */
let placing: { id: string; bar: HTMLElement; ring: HTMLStyleElement; undo: { retink?: string; back?: () => void; link?: string } } | null = null;

/** Is this Tink fully on screen (between the bars)? */
function onScreen(id: string): boolean {
  const r = getMountedCardEl(id)?.getBoundingClientRect();
  return Boolean(r && r.top >= 56 && r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight - 210);
}

/**
 * The placing state: the copy is selected with the soft ring, the camera eases to it only when it is off screen, and
 * a bar says what happened, with Undo and Done. One drag moves it (no long press), arrows move it 8 px (Shift: 40),
 * Enter, Escape and Done close the bar and keep it where it is. Leaving the page is Done.
 */
function startPlacing(id: string, undo: { retink?: string; back?: () => void; link?: string }): void {
  endPlacing();
  const card = cardOf(id);
  if (!card) return;
  selectOnly(id);
  renderAll();
  if (!onScreen(id)) {
    const rect = viewport.getBoundingClientRect();
    const ch = measuredCardHeights.get(id) || card.h || DEFAULT_CARD_H;
    const z = camera.zoom < 0.5 ? 0.8 : camera.zoom;
    animateCameraTo({ x: rect.width / 2 - (card.x + card.w / 2) * z, y: rect.height * 0.42 - (card.y + ch / 2) * z, zoom: z }, 360);
  }
  const sel = `.field-card[data-card-id="${cssEsc(id)}"]`;
  // A 2 px ink outline and a 10 px soft halo that fades after 2 s; with reduced motion the halo stays still.
  const ring = h("style", { text: `${sel}{outline:2px solid var(--text-primary);outline-offset:3px;animation:tk-halo 2.6s cubic-bezier(.22,1,.36,1)}@media (prefers-reduced-motion:reduce){${sel}{animation:none;box-shadow:0 0 0 10px color-mix(in srgb,var(--text-primary) 22%,transparent)}}` });
  const undoBtn = h("button", { type: "button", class: "btn", text: "Undo" });
  const done = h("button", { type: "button", class: "btn primary", text: "Done" });
  // A pasted link: who wanted the link itself has it back in one tap.
  const keep = __SITE__ && undo.link ? h("button", { type: "button", class: "btn", text: "Keep as a link" }) : null;
  keep?.addEventListener("click", () => void undoPlacing(card));
  const bar = h("div", { id: "tk-placing", role: "region", "aria-label": "Placing the re-tinked Tink" },
    h("p", { role: "status" }, h("span", { class: "tk-rt", "aria-hidden": "true", text: "⇄" }), "Re-tinked here."),
    h("div", null, undoBtn, keep, done));
  done.addEventListener("click", endPlacing);
  undoBtn.addEventListener("click", () => void undoPlacing());

  document.head.append(ring);
  document.body.append(bar);
  placing = { id, bar, ring, undo };
  done.focus({ preventScroll: true });
}

function endPlacing(): void {
  if (!placing) return;
  placing.bar.remove();
  placing.ring.remove();
  placing = null;
}

/** Undo: what the re-tink (or the re-tinks of one paste) made goes. keepAt: then the pasted link is put there instead. */
async function undoPlacing(keepAt?: { x: number; y: number }): Promise<void> {
  const p = placing;
  if (!p) return;
  try {
    if (__SITE__ && p.undo.retink) {
      for (const id of p.undo.retink.split(" ")) {
        const res = await fetch(`/api/retink/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!res.ok && res.status !== 404) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error || "Could not undo. Try again.");
      }
    } else await syncRev({ action: "delete_card", cardId: p.id });
  } catch (e) {
    return showToast(ownWords(e) || "Could not undo. Try again.");
  }
  endPlacing();
  selectedCardIds.delete(p.id);
  if (keepAt) return void syncRev({ action: "put_card", card: { text: p.undo.link!, x: keepAt.x, y: keepAt.y } }).then(() => showToast("Kept as a link"), (e) => showToast(String(e)));
  if (p.undo.back) return p.undo.back();
  // From the service: back to where the re-tink began.
  if (p.undo.retink && __SITE__ && trailBack()) return window.history.back();
  renderAll();
  showToast("Re-tink undone");
}

// While placing: the arrows move the Tink; Enter and Escape are Done (a dialog or a text field keeps its keys).
window.addEventListener("keydown", (e) => {
  const p = placing;
  if (!p || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input, textarea, select, dialog, [contenteditable]")) return;
  const onButton = (e.target as HTMLElement | null)?.closest?.<HTMLButtonElement>("button");
  if (e.key === "Enter" && onButton?.closest("#tk-placing")) {
    // The bar's own button, kept from the Field's Enter (which would edit the selected Tink).
    e.preventDefault();
    e.stopImmediatePropagation();
    return onButton.click();
  }
  if (e.key === "Escape" || (e.key === "Enter" && !onButton)) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return endPlacing();
  }
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  const card = cardOf(p.id);
  if (!d || !card || card.locked) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const step = e.shiftKey ? 40 : 8;
  card.x += d[0]! * step;
  card.y += d[1]! * step;
  spatialIndex.updateCardPosition(card, measuredCardHeights.get(card.id) || card.h);
  saveLocalCache(snapshot);
  scheduleCoalescedSync(`card:${card.id}`, { action: "move_card", field: currentField, cardId: card.id, x: card.x, y: card.y, w: card.w, h: card.h });
  renderAll();
}, true);

function replyFieldId(reply: Record<string, unknown>): string | null {
  for (const k of ["field", "id", "next", "to"]) {
    if (typeof reply[k] === "string" && reply[k]) return reply[k] as string;
  }
  const snap = (reply.snapshot ?? reply) as { doc?: { name?: string } };
  return typeof snap.doc?.name === "string" ? snap.doc.name : null;
}

function engineError(what: string, e: unknown): string {
  const msg = String(e);
  return /Unknown app_sync action/i.test(msg) ? `Could not ${what}: this needs a newer Tinking engine.` : msg;
}

// ---- Theme, kept in this browser ----
type ThemePref = "light" | "dark" | "system";

function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writePref(key: string, v: string): void {
  if ((__SITE__ && viewing)) return;
  try {
    localStorage.setItem(key, v);
  } catch {
    // Storage unavailable
  }
}
/** Nothing chosen follows the OS light/dark theme automatically. */
function themePref(): ThemePref {
  const t = (__SITE__ && viewing && viewTheme) || readPref("tinking:theme");
  return t === "light" || t === "dark" ? t : "system";
}
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
/** System is resolved here, so the stylesheet needs only one dark rule set. */
function applyTheme(t: ThemePref, save = true): void {
  document.documentElement.setAttribute("data-theme", t === "system" ? (darkQuery.matches ? "dark" : "light") : t);
  if (save) writePref("tinking:theme", t);
  if (isMacroMode) scheduleViewportFrame();
}
darkQuery.addEventListener("change", () => {
  if (themePref() === "system" && transport.mode !== "mcp") applyTheme("system", false);
});
// The slide-out's Theme (the service's /assets/menu.js) is the one control on tinking.app: the page follows it.
if (__SITE__) window.addEventListener("tinking:theme", (e) => applyTheme((e as CustomEvent<ThemePref>).detail, false));

// ---- The Field's backdrop (solid colour or uploaded image, no dots) ----
let shownBackdropSig = "";
const stillQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
/** An animated picture: it stays still (its own colour) while the device asks for less motion. */
const stillGif = (id: string | undefined) => stillQuery.matches && /\.gif$/i.test(id ?? "");
stillQuery.addEventListener("change", () => applyBackdrop());
function applyBackdrop(): void {
  const bd = snapshot.doc.backdrop;
  const color = bd?.color ?? "";
  const assetId = bd?.assetId ?? "";
  const fit = bd?.fit ?? "cover";
  const whole = assetId && !stillGif(assetId) ? (transport.getAssetUrl(assetId) ?? "") : "";
  const url = whole && fit !== "tiled" ? screenSrc(whole) : whole;
  const sig = `${color}|${url}|${fit}`;
  if (sig === shownBackdropSig) return;
  shownBackdropSig = sig;
  const root = document.documentElement;
  if (color) {
    viewport.style.backgroundColor = color;
    const dark = isDarkBackdrop(color);
    root.dataset.backdrop = dark ? "dark" : "light";
    if (url) root.dataset.bgimg = dark ? "dark" : "light";
    else delete root.dataset.bgimg;
  } else {
    viewport.style.backgroundColor = "";
    delete root.dataset.backdrop;
    delete root.dataset.bgimg;
  }
  // Fixed to the screen (template.html): Fill, Fit, Framed, or Tiled at the picture's own size.
  viewport.style.backgroundSize = "";
  if (url) {
    viewport.style.setProperty("--bdi", `url("${url.replace(/["\\\n\r]/g, "")}")`);
    viewport.dataset.fit = fit;
    if (fit === "tiled") {
      const img = new Image();
      img.onload = () => {
        const d = window.devicePixelRatio || 1;
        if (shownBackdropSig === sig) viewport.style.backgroundSize = `${img.naturalWidth / d}px ${img.naturalHeight / d}px`;
      };
      img.src = url;
    }
  } else {
    viewport.style.removeProperty("--bdi");
    delete viewport.dataset.fit;
  }
  if (isMacroMode) scheduleViewportFrame();
}

function setBackdrop(backdrop: string | FieldBackdrop | null): void {
  if (backdrop) snapshot.doc.backdrop = parseFieldBackdrop(backdrop) ?? snapshot.doc.backdrop;
  else delete snapshot.doc.backdrop;
  applyBackdrop();
  void transport.sync({ action: "set_backdrop", field: currentField, backdrop }).catch(toastErr);
}

// ---- Field menu ----
let fieldMenu: HTMLElement | null = null;

function closeFieldMenu(): void {
  fieldMenu?.remove();
  fieldMenu = null;
  btnField.setAttribute("aria-expanded", "false");
  document.removeEventListener("pointerdown", onFieldMenuOutside, true);
}
function onFieldMenuOutside(e: PointerEvent): void {
  const t = e.target as Node;
  if (fieldMenu && !fieldMenu.contains(t) && !btnField.contains(t)) closeFieldMenu();
}

function allFields(): string[] {
  const fields = snapshot.fields.length > 0 ? [...snapshot.fields] : [];
  if (!fields.includes(currentField)) fields.push(currentField);
  return fields;
}

function menuRow(label: string, run: () => void, cls = ""): HTMLButtonElement {
  const b = h("button", { type: "button", class: `menu-row ${cls}`.trim(), text: label });
  b.addEventListener("click", () => {
    closeFieldMenu();
    run();
  });
  return b;
}

function menuChoice<T extends string>(label: string, options: Array<[T, string]>, current: T, set: (v: T) => void): HTMLElement {
  const group = h("div", { class: "menu-seg", role: "group", "aria-label": label }, h("span", { class: "menu-seg-label", text: label }));
  for (const [v, text] of options) {
    const b = h("button", { type: "button", class: "seg-btn", "aria-pressed": String(v === current), text });
    b.addEventListener("click", () => {
      set(v);
      group.querySelectorAll(".seg-btn").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
    group.append(b);
  }
  return group;
}

/** The menu of the thought (thought-menu.ts, a rare part): opened under its face, or closed when open. */
function openFieldMenu(): void {
  if (fieldMenu) {
    closeFieldMenu();
    return;
  }
  closePopover();
  void rare().then((r) => fieldMenu || r.thoughtMenu({
    ...here(),
    btn: btnField,
    transport,
    doc: () => snapshot.doc,
    face: thoughtFace,
    fields: allFields,
    go: switchField,
    row: menuRow,
    shown(menu) {
      fieldMenu = menu;
      btnField.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", onFieldMenuOutside, true);
    },
    close: closeFieldMenu,
    computer: () => snapshot.doc.cards.some((c) => needsComputer(c.id)),
    setBackdrop,
    applyBackdrop,
    still: stillGif,
    choose: chooseFiles,
    base64: fileToBase64,
    newField: () => void newField(),
    duplicate: () => void duplicateField(),
    openFile: openFieldFile,
    blueprints: openBlueprints,
    publishRows,
    present: presentSelectionOrField,
    del: () => void deleteField(),
  }), () => {});
}

/** The browser app's page: its Fields move into the account once asked (chrome.ts); its rows in the Field menu. */
function setupKeep(): void {
  // Called once the engine has read this browser's stored Fields (transport.init), which the move lists.
  const e = transport.engine;
  void loadChrome().then(() => e && window.__tinkingChrome?.setupKeep({ engine: e, field: () => currentField, assetUrl: (id) => transport.getAssetUrl(id), toast: showToast, row: menuRow, ask }), () => {});
}
/**
 * Sharing, the account and Your Fields (a cloud thought only): chrome.ts, its own file, loaded when
 * the page opens on a cloud Field. Everything here is a few lines: the panels are all in that file.
 */
function withChrome(run: (c: ChromeApi) => void): void {
  if (!__SITE__ || !LIVE) return;
  void loadChrome().then(() => run(window.__tinkingChrome!), (e) => showToast(ownWords(e)));
}
/**
 * Story (the service's /assets/story.js, through chrome.ts or the link page): the thought at a chapter, drawn read
 * only with the reader's own guards, nothing running; the chapter's Tinks outlined, the ones gone now faded; the
 * camera stays, and goes to the chapter only when it is out of sight. With nothing: the thought now again, with what
 * arrived meanwhile, the camera and selection as they were.
 */
type StoryState = { field: EnrichedFieldSnapshot["doc"]; gone?: string[]; chapter?: { cards?: string[]; bbox?: number[] | null } };
let storyCss: HTMLStyleElement | null = null;
function storyShow(d?: StoryState): void {
  let s = story;
  if (d && !s) {
    s = { now: snapshot, cam: { ...camera }, sel: [...selectedCardIds], hd: { ...renderHandlers }, v: viewing, held: [] };
    viewing = true;
    lockHandlers(renderHandlers);
    selectedCardIds.clear();
    selectedBoxId = selectedWireId = null;
    document.head.append((storyCss = h("style")));
  }
  if (!s) return;
  story = null;
  lastRenderedCanvasSig = "";
  const ids = (l?: string[]) => (l ?? []).map((id) => `[data-card-id="${cssEsc(id)}"]`).join() || "x-";
  if (d) {
    handlers.onSnapshot({ ...s.now, doc: { ...d.field, name: s.now.doc.name }, activeDispatches: [] });
    story = s;
    // The page's own bars give way; Tinks and boxes drift to where they were and appear (none with reduced motion).
    storyCss!.textContent = `#pill-top-left,#pill-top-right,#pill-bottom-left,#pill-bottom-right,.corner-pill,#focus-banner,#sketch-toolbar,#studio-popover,#wire-pill,#tinking-version,.tk-v{visibility:hidden}@media (prefers-reduced-motion:no-preference){.field-card,.field-box{transition:left .24s,top .24s;animation:tk-in .16s}}@keyframes tk-in{from{opacity:0}}${ids(d.chapter?.cards)}{box-shadow:0 0 0 2px var(--bg-surface),0 0 0 4px var(--text-primary)}${ids(d.gone)}{opacity:.45}`;
    return;
  }
  if (cameraAnimRaf !== null) cancelAnimationFrame(cameraAnimRaf), (cameraAnimRaf = null);
  storyCss?.remove();
  viewing = s.v;
  Object.assign(renderHandlers, s.hd);
  handlers.onSnapshot(s.now);
  for (const f of s.held) f();
  camera = s.cam;
  for (const id of s.sel) selectedCardIds.add(id);
  applyCameraTransform();
  renderAll();
}

let handsMoved: (() => void) | null = null;
function setupChrome(): void {
  if (!__SITE__ || !LIVE) return;
  // Beside the thought's name: who can see it (a chip) and Copy link, drawn by chrome.ts.
  const status = h("span", { id: "cloud-status" });
  btnField.after(status);
  const onChange = () => {
    document.documentElement.classList.toggle("tk-member", isMember());
    window.__tinkingChrome?.changed();
    renderAll();
  };
  liveInfo.onChange = onChange;
  onChange();
  // Hands (CONTRACT 68): the others editing here, and this person's pointer for them.
  handsMoved = startHands({ viewport, cam: () => camera, editing: () => (studioOpen ? studioCardId : null), card: (id) => cardOf(id) ?? null });
  withChrome((c) =>
    c.setup({
      live: LIVE!,
      info: liveInfo,
      socialChanged: positionCardActionBar,
      title: thoughtTitle,
      toast: showToast,
      row: menuRow,
      ask,
      copy: copyTextToClipboard,
      status,
      picked: () => (selectedCardIds.size === 1 ? [...selectedCardIds][0]! : null),
      undo,
      story: storyShow,
      rid: () => transport.engine?.rid?.() ?? "",
      // Story frames the thought (chrome.ts): where the camera is, and a move to somewhere else (at once when still).
      cam: (to?: CameraState) => (to && animateCameraTo(to, 240), camera),
      doc: () => snapshot.doc,
      focusCard: (id: string) => {
        const c = cardOf(id);
        if (!c) return;
        selectOnly(id);
        const z = Math.max(camera.zoom, 0.85);
        animateCameraTo({ x: viewport.clientWidth / 2 - (c.x + c.w / 2) * z, y: viewport.clientHeight * 0.42 - (c.y + (c.h || 120) / 2) * z, zoom: z }, 240);
      },
      runCard: (id: string) => renderHandlers.onRunCard(id),
      cancelCard: (id: string) => renderHandlers.onCancelCard(id),
      addCard: (text: string) => {
        const clean = text.trim();
        if (!clean) return;
        const spot = freeSpotInView(DEFAULT_CARD_W, DEFAULT_CARD_H);
        void syncRev({ action: "put_card", card: { text: clean, x: spot.x, y: spot.y, w: DEFAULT_CARD_W, h: DEFAULT_CARD_H, color: "paper" } })
          .then(() => showToast("Added as Tink"))
          .catch((e) => showToast(plainError(e)));
      },
    } as Parameters<ChromeApi["setup"]>[0]),
  );
}

function publishRows(): HTMLElement[] {
  return __SITE__ || !window.__tinkingPublish ? [] : [window.__tinkingPublish.rows(currentField)];
}

/** The engine's own sentence, without transport wrapping, for a dialog. */
function plainError(e: unknown): string {
  const msg = ownWords(e);
  return /Unknown app_sync action/i.test(msg) ? "This needs a newer Tinking engine." : msg;
}

function moveCamera(from: string, to: string): void {
  const cam = readPref(camKey(from));
  if (cam) writePref(camKey(to), cam);
}

/** New thought: no name is asked (its id is f- and 10 hex); it opens with the cursor in its first Tink. */
async function newField(): Promise<void> {
  // The site's app page, signed in and moved: a new Field is made in the account (chrome.ts).
  if (__SITE__ && !LIVE && window.__tinkingChrome?.cloudNew()) return;
  try {
    const reply = await transport.call({ action: "create_field", field: currentField });
    const made = typeof reply.refused === "string" ? null : replyFieldId(reply);
    if (!made) return showToast(typeof reply.refused === "string" ? reply.refused : "Could not make a new thought just now.");
    markNewThought(made);
    switchField(made);
    if (__SITE__) window.__tinkingChrome?.created();
  } catch (e) {
    showToast(plainError(e));
  }
}

/** A thought just made: once it is open and still empty, a new Tink waits with the cursor in it (here or after a page load). */
function markNewThought(id: string): void {
  try {
    sessionStorage.setItem("tinking:new-thought", id);
  } catch {
    // No storage: the thought opens empty.
  }
}
function openNewThought(): void {
  let id: string | null = null;
  try {
    id = sessionStorage.getItem("tinking:new-thought");
  } catch {
    return;
  }
  const here = __SITE__ && LIVE ? LIVE.s : currentField;
  if (!id || id !== here || snapshot.doc.name !== currentField) return;
  sessionStorage.removeItem("tinking:new-thought");
  if (snapshot.doc.cards.length === 0 && !(__SITE__ && viewing)) newCardInView();
}

async function duplicateField(): Promise<void> {
  const old = currentField;
  try {
    const reply = await transport.call({ action: "duplicate_field", field: old });
    if (typeof reply.refused === "string") return showToast(reply.refused);
    const id = replyFieldId(reply);
    if (id && id !== old) {
      moveCamera(old, id);
      switchField(id);
    }
    showToast("Duplicated the thought");
  } catch (e) {
    showToast(plainError(e));
  }
}

/** Imports a .field.json as a new Field (never over one) and opens it. */
async function importFieldFile(file: File): Promise<void> {
  try {
    const text = await file.text();
    const reply = await transport.call({ action: "import_field", field: currentField, text, to: file.name.replace(/\.field\.json$|\.json$/i, "") });
    if (typeof reply.refused === "string") {
      showToast(reply.refused);
      return;
    }
    const id = replyFieldId(reply);
    if (__SITE__ && id) markFrom(id, "file");
    if (id) switchField(id);
    showToast(`Opened ${file.name} as a new thought`);
  } catch (e) {
    showToast(engineError("open the file", e));
  }
}

function openFieldFile(): void {
  chooseFiles(([f]) => void importFieldFile(f!), ".json,application/json", 1);
}

async function deleteField(): Promise<void> {
  const old = currentField;
  const t = thoughtTitle();
  if (__SITE__ && LIVE) {
    const sure = await ask({ title: `Delete “${t}”?`, message: `“${t}” is deleted from tinking.app, with its pictures and files. This cannot be undone.`, ok: "Delete thought", danger: true });
    if (!sure) return;
    try {
      await deleteLive(LIVE);
      window.location.assign(`/@${LIVE.h}`);
    } catch (e) {
      showToast(engineError("delete the thought", e));
    }
    return;
  }
  const yes = await ask({
    title: `Delete “${t}”?`,
    message: __SITE__
      ? `“${t}” is removed from this browser. Download it first if you want to keep a copy.`
      : `“${t}” moves to the trash folder inside your Tinking data folder. You can move it back from there.`,
    ok: "Delete thought",
    danger: true,
  });
  if (!yes) return;
  try {
    const reply = await transport.call({ action: "delete_field", field: old });
    const next = replyFieldId(reply);
    try {
      localStorage.removeItem(camKey(old));
      localStorage.removeItem(`tinking:field:${old}`);
    } catch {
      // Storage unavailable
    }
    switchField(next && next !== old ? next : allFields().find((f) => f !== old) ?? "main");
    showToast(__SITE__ ? `Deleted “${t}”` : `Moved “${t}” to the trash folder`);
  } catch (e) {
    showToast(engineError("delete the thought", e));
  }
}

btnField.addEventListener("click", () => openFieldMenu());
// Publishing lives in /publish.js, loaded once only when the local door says the cloud is configured.
let cloudAsked = "";
function askCloud(field: string): void {
  cloudAsked = field;
  if (transport.mode !== "http") return;
  void fetch(`/api/cloud?field=${encodeURIComponent(field)}`).then((r) => r.json()).then((s) => {
    if (s?.configured !== true) return;
    if (window.__tinkingPublish) return window.__tinkingPublish.note(field, s);
    if ($id("publish-js")) return;
    const el = h("script", { id: "publish-js", src: "/publish.js" });
    el.onload = () => {
      const api = window.__tinkingPublish as PublishApi;
      api.setup({ mode: () => transport.mode, title: fieldTitle, backdrop: () => snapshot.doc.backdrop?.color ?? null, toast: showToast, row: menuRow, ask, copy: copyTextToClipboard });
      api.note(field, s);
    };
    document.head.append(el);
  }, () => {});
}

// ---- Search: Cmd-K, Ctrl-K, or the Search button. Only search: Tinks in this thought, then other thoughts ----

/** The keys, for "?" and More's Keyboard shortcuts. */
/** The page's rare parts (rare.ts): in the site's page; the app's page asks its server for dist/rare.js the first time (as glb.js). */
let rareOf: Promise<typeof rareMod> | null = null;
/** The rare parts once here: what is drawn again at once (the Style sheet's rows) reads them from this. */
let rareNow: typeof rareMod | null = null;
function loadRare(): Promise<typeof rareMod> {
  rareOf ??= (async () => {
    if (typeof rareMod.openKeys === "function") return (rareNow = rareMod);
    const g = globalThis as unknown as { __tinkRare?: typeof rareMod };
    if (!g.__tinkRare) {
      if (__SITE__) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "/app/rare.js";
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("rare.js load failed"));
          document.head.append(s);
        });
      } else {
        const s = document.createElement("script");
        s.textContent = await transport.readPageScript("rare.js");
        document.head.append(s);
        s.remove();
      }
    }
    if (!g.__tinkRare) throw new Error("not here");
    return (rareNow = g.__tinkRare);
  })();
  return rareOf.catch((e) => ((rareOf = null), Promise.reject(e)));
}
rareFrom(loadRare);
/** A rare part a person asked for: a word when it cannot come. */
function rare(): Promise<typeof rareMod> {
  return loadRare().catch((e) => (showToast("Could not open it here"), Promise.reject(e)));
}
/** Asked for ahead (once), when a hand is on its way to a control that opens one: a hover, or the press before its click. */
let warmed = false;
function warmRare(): void {
  if (warmed) return;
  warmed = true;
  void loadRare().catch(() => {});
}
// The controls that open one: the thought's face, Style, Voice, a Tink's bar and menu, a running Tink's stamp and chips, Create's kinds.
const RARE_DOORS = "#btn-field,#studio-style,#media-voice-btn,#phone-dock,#phone-row,#phone-types,#phone-kinds,.menu,[data-stamp-card],[data-scope-card],[data-receipt-card],[data-box-blueprint],[data-present-box]";
for (const t of ["pointerover", "pointerdown"]) {
  document.addEventListener(t, function near(e) {
    if (warmed) return document.removeEventListener(t, near, true);
    if ((e.target as Element | null)?.closest?.(RARE_DOORS)) warmRare();
  }, true);
}
function openShortcuts(): void {
  void rare().then((r) => r.openKeys(MOD, __SITE__), () => {});
}
function blueprintHost(): rareMod.BlueprintsHost {
  return {
    doc: () => snapshot.doc,
    selection: () => ({ boxId: selectedBoxId, cardIds: [...selectedCardIds] }),
    viewWorldRect: () => {
      const rect = viewport.getBoundingClientRect();
      const top = ($id("pill-top-left")?.getBoundingClientRect().bottom ?? 50) + 12;
      const bot = window.innerWidth <= 720 || dock ? 76 : 56;
      const a = screenToWorld(rect.left + 12, rect.top + top);
      const b = screenToWorld(rect.right - 12, rect.bottom - bot);
      return { x: a.x, y: a.y, w: Math.max(200, b.x - a.x), h: Math.max(160, b.y - a.y) };
    },
    sync: (req) => syncRev({ ...req } as never),
    recordUndoGroup: (n, before) => undoGroups.push({ n, before, after: snapshot.doc.revision ?? 0 }),
    selectStamped: (boxIds, cardIds) => {
      closeWirePill();
      clearInkSelection();
      if (cardIds.length > 0) settled(cardIds);
      if (boxIds.length === 1) {
        selectedBoxId = boxIds[0]!;
        if (cardIds.length <= 1) selectedCardIds.clear();
      } else {
        selectedBoxId = null;
      }
      renderAll();
      for (const bid of boxIds) {
        boxLayer.querySelector<HTMLElement>(`[data-box-id="${cssEsc(bid)}"]`)?.classList.add("tk-land");
      }
    },
    chooseFile: (cb, accept) => chooseFiles(([f]) => f && cb(f), accept, 1),
    toast: showToast,
  };
}
function openBlueprints(): void {
  if (__SITE__ && viewing) return;
  void rare().then((r) => r.openBlueprintsSheet(blueprintHost()), () => {});
}
function openSaveBlueprint(target?: { boxId?: string; cardIds?: string[] }): void {
  if (__SITE__ && viewing) return;
  void rare().then((r) => r.openSaveBlueprintDialog(blueprintHost(), target), () => {});
}

function openPresent(opts: { scope: "field" | "box" | "chain"; boxId?: string | null; startCardId?: string | null; initialCardId?: string | null }): void {
  closeFieldMenu();
  closePopover();
  void rare().then((r) => r.openPresentMode({
    getDoc: () => snapshot.doc,
    getParsed: () => snapshot.parsed,
    ...opts,
    renderBody: (c) => renderDetachedCard(c, buildRenderState(), renderHandlers),
    copy: copyTextToClipboard,
    toast: showToast,
    onOpenLink: renderHandlers.onOpenLink,
    onOpenLightbox: renderHandlers.onOpenLightbox,
    onShowOnCanvas: (id) => {
      const c = cardOf(id);
      if (!c) return;
      selectOnly(c.id);
      centerOn(c.x, c.y, c.id);
      renderAll();
    },
  }), () => {});
}

function presentSelectionOrField(): void {
  if (selectedBoxId && spatialIndex.boxById.has(selectedBoxId)) return openPresent({ scope: "box", boxId: selectedBoxId });
  const single = getSingleSelectedCard();
  if (single && (spatialIndex.wiresByNodeId.get(single.id)?.size ?? 0) > 0) return openPresent({ scope: "chain", startCardId: single.id });
  openPresent({ scope: "field" });
}
renderHandlers.onPresentBox = (boxId) => openPresent({ scope: "box", boxId });

/** The search's results while they are open (centerOn places a Tink beside them). */
let palette: HTMLElement | null = null;

/** A Tink's face in the results: its picture when it has one. */
/** A search line as a face: this thought's Tinks by their own face, others' by the line (a picture shown small, a mark for a sound, clip or file). */
function hitFace(r: { field: string; cardId: string; snippet: string }): { face: Face; el: HTMLElement } {
  const own = r.field === currentField ? cardOf(r.cardId) : undefined;
  const face = own ? faceOf(own) : snippetFace(r.snippet, !__SITE__);
  const words = face.kind === "text" ? { ...face, words: faceWords(r.snippet).replace(/\s+/g, " ").trim().slice(0, 90) || face.words } : face;
  return { face: words, el: faceEl(words, faceSrc(words), "tk-face palette-label") };
}

/** A Tink of this thought as it looks, small: a copy of it as drawn when it is on the board (a picture, words in
 *  their style, a sketch, a table, a file's face, a video's frame, a voice note), else its face. */
function miniFace(box: HTMLElement, id: string): void {
  const el = getMountedCardEl(id);
  if (!el?.offsetWidth) {
    const f = faceOf(cardOf(id));
    return void box.append(faceEl(f, faceSrc(f)));
  }
  const k = el.cloneNode(true) as HTMLElement;
  // Nothing in it plays, loads a page or takes a finger.
  for (const e of k.querySelectorAll("iframe,audio,[data-port-out],.resize-handle")) e.remove();
  for (const v of k.querySelectorAll("video")) (v.autoplay = false), (v.preload = "metadata");
  // Not the Tink itself to anything that looks for it by its id (the list sits before the board in the page).
  k.classList.remove("selected");
  k.removeAttribute("data-card-id");
  k.style.cssText += `;left:0;top:0;transform:scale(${Math.min(0.4, Math.max(56 / el.offsetWidth, 42 / el.offsetHeight))});transform-origin:0 0`;
  box.append(k);
}

/** Words with what was searched for marked. */
function marked(text: string, q: string): Array<string | HTMLElement> {
  const re = new RegExp(`(${q.split(/\s+/).filter(Boolean).map((w) => w.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("|")})`, "i");
  return q ? text.split(re).map((t, i) => (i % 2 ? h("mark", { text: t }) : t)) : [text];
}

// ---- Search, as X's: the top bar's input (template.html #search), its results a listbox hung under it ----
const searchBox = $id("search")!;
const input = $id("search-input") as HTMLInputElement;
const list = $id("palette-list")!;
const say = $id("search-say")!;
searchBox.prepend(clearable(input));
let rows: Array<{ el: HTMLElement; run: () => void }> = [];
let active = 0;
let hits: Array<{ field: string; cardId: string; x: number; y: number; snippet: string }> = [];
/** The words those hits answer: none are shown for other words (still being asked). */
let hitsFor = "";
let seq = 0;
let timer = 0;

/** Cmd K, "/", or a phone's dock: the cursor in the search (a phone's top bar becomes it first). */
function openPalette(): void {
  if (__SITE__ && viewing) return;
  document.documentElement.classList.add("finding");
  input.focus();
}
function closeSearch(): void {
  if (!palette) return;
  palette = null;
  list.hidden = true;
  // The copies of Tinks in it go too: nothing that counts the board's Tinks may find them.
  list.replaceChildren();
  input.setAttribute("aria-expanded", "false");
  document.documentElement.classList.remove("finding");
  input.blur();
}

// A face is drawn when its row comes in sight: a long list stays quick.
const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (io.unobserve(e.target), miniFace(e.target as HTMLElement, (e.target as HTMLElement).dataset.id!))), { root: list });
/** The arrows (peek) glide to a Tink of this thought and select it, the list kept open. */
const setActive = (i: number, peek = false) => {
  if (!rows.length) return;
  active = (i + rows.length) % rows.length;
  rows.forEach((r, j) => r.el.classList.toggle("active", j === active));
  rows[active]!.el.scrollIntoView({ block: "nearest" });
  input.setAttribute("aria-activedescendant", rows[active]!.el.id);
  if (peek && rows[active]!.el.dataset.own) rows[active]!.run();
};
const go = (run: () => void) => (closeSearch(), run());
const addRow = (label: string, run: () => void, face: HTMLElement | null = null, sub = "", own = "") => {
  const el = h("div", { class: "palette-row", role: "option", id: `pal-${rows.length}` }, face ?? h("span", { class: "palette-label", text: label }), sub ? h("span", { class: "palette-sub", text: sub }) : null);
  const i = rows.length;
  if (own) el.dataset.own = own;
  el.addEventListener("click", () => go(run));
  el.addEventListener("pointermove", () => active !== i && setActive(i));
  rows.push({ el, run });
  list.append(el);
};
/** A Tink of this thought (or of a thought inside one of its Tinks): as it looks, its words with the match marked, its kind said quietly. */
const tinkRow = (id: string, text: string, q: string, run: () => void, inside = "") => {
  const c = cardOf(id);
  const { face, el } = hitFace({ field: c ? currentField : "", cardId: id, snippet: text });
  const mini = h("span", { class: "pal-mini", "aria-hidden": "true", "data-id": id });
  if (c) io.observe(mini);
  else mini.append(...el.querySelectorAll(".tk-face-p,.tk-face-m"));
  const cmd = c && /^\s*\/([a-z]+)/i.exec(c.text)?.[1];
  const kind = cmd ? cmd[0]!.toUpperCase() + cmd.slice(1) : FACE_KIND[face.kind] || "Tink";
  addRow(text, run, h("span", { class: "tk-face palette-label" }, mini, h("span", { class: "tk-face-w" }, ...marked(face.words.replace(/\*\*|__|`|^#+ /g, ""), q))), inside ? `${kind} · inside ${inside}` : kind, c ? id : "");
};
const section = (title: string) => list.append(h("div", { class: "palette-section", text: title }));

const render = () => {
  const q = input.value.trim().toLowerCase();
  list.replaceChildren();
  rows = [];
  io.disconnect();
  // Opened and empty: the Tinks changed last, as they look.
  if (!q) {
    const latest = [...spatialIndex.cardById.values()].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 40);
    if (latest.length) section("Latest");
    for (const c of latest) tinkRow(c.id, c.text, "", () => centerOn(c.x, c.y, c.id));
    return setActive(0);
  }
  const shown = hitsFor === q ? hits : [];
  // A thought one of this thought's Tinks goes deeper into is this thought's too.
  const deep = new Map(snapshot.doc.cards.filter((c) => c.meta?.deep).map((c) => [c.meta!.deep!, faceOf(c).words]));
  const here = shown.filter((r) => r.field === currentField || deep.has(r.field));
  if (here.length) {
    section("In this thought");
    for (const r of here) tinkRow(r.cardId, r.snippet, q, r.field === currentField ? () => centerOn(r.x, r.y, r.cardId) : () => ((pendingCenter = { field: r.field, cardId: r.cardId, x: r.x, y: r.y }), enterSpace(r.field)), deep.get(r.field));
  }
  // Other thoughts: by their faces (on a cloud thought, the account's), then where a Tink matches.
  const named = __SITE__ && LIVE
    ? (window.__tinkingChrome?.thoughts() ?? []).filter((t) => !t.here && (t.title.toLowerCase().includes(q) || (t.words ?? "").toLowerCase().includes(q))).map((t) => ({ title: t.title, run: () => location.assign(t.url), sub: "", face: null as HTMLElement | null }))
    : (thoughtFaces ?? []).filter((t) => t.id !== currentField && matchesThought(t, q)).map((t) => ({ title: t.face.words, run: () => switchField(t.id), sub: "", face: faceEl(t.face, faceSrc(t.face), "tk-face palette-label") as HTMLElement | null }));
  const elsewhere = shown.filter((r) => !here.includes(r)).map((r) => ({
    title: r.snippet,
    sub: __SITE__ && LIVE ? "" : faceById(r.field).words,
    run: () => ((pendingCenter = { field: r.field, cardId: r.cardId, x: r.x, y: r.y }), switchField(r.field)),
    face: hitFace(r).el as HTMLElement | null,
  }));
  const others = [...named.slice(0, 8), ...elsewhere];
  if (others.length) {
    section("Other thoughts");
    for (const t of others) addRow(t.title, t.run, t.face, t.sub);
  }
  // Nothing: said with the words, and a Tink of them offered.
  const done = hitsFor === q || q.length < 2;
  if (!rows.length && done) {
    const words = input.value.trim();
    list.append(h("div", { class: "menu-empty" }, h("b", { text: `Nothing matches “${words}”.` })));
    addRow(`Make a Tink of “${words}”`, () => (newCardInView(), (studioTextarea.value = words), onStudioTextChanged()));
  }
  // The counts, said to a screen reader once the answer is in.
  if (done) say.textContent = [here.length && `${here.length} in this thought`, others.length && `${others.length} in other thoughts`].filter(Boolean).join(", ") || "Nothing matches";
  setActive(0);
};

const search = () => {
  const q = input.value.trim();
  const n = ++seq;
  const ql = q.toLowerCase();
  if (q.length < 2) return void ((hits = []), (hitsFor = ql), render());
  // An older engine: this thought only.
  const ask = engineHasUx()
    ? transport.call({ action: "search", field: currentField, query: q, limit: 40 }).then((r) => (Array.isArray(r.results) ? (r.results as typeof hits) : []))
    : Promise.resolve([...spatialIndex.cardById.values()].filter((c) => c.text.toLowerCase().includes(ql)).slice(0, 20).map((c) => ({ field: currentField, cardId: c.id, x: c.x, y: c.y, snippet: c.text })));
  void ask.then((res) => {
    if (n !== seq || !palette) return;
    hits = res.map((r) => ({ ...r, snippet: r.snippet || "" }));
    hitsFor = ql;
    render();
  }, () => {});
};

// Pressed (or reached by Tab): the results open under it, asked again for the thought open now.
input.addEventListener("focus", () => {
  if (palette) return;
  closeFieldMenu();
  closePopover();
  palette = list;
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
  document.documentElement.classList.add("finding");
  hitsFor = "";
  render();
  search();
  // The other thoughts, by their faces: the account's on a cloud thought, else this computer's.
  if (__SITE__ && LIVE) void window.__tinkingChrome?.fetchThoughts().then(() => palette && render());
  else void loadFaces().then(() => palette && render());
});
input.addEventListener("input", () => {
  render();
  window.clearTimeout(timer);
  timer = window.setTimeout(search, 160);
});
input.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.key === "Escape") {
    // A search input clears itself on Esc (kit.ts clearable); empty, Esc closes, the view kept.
    e.preventDefault();
    closeSearch();
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    setActive(active + (e.key === "ArrowDown" ? 1 : -1), true);
  } else if (e.key === "Enter") {
    e.preventDefault();
    const r = rows[active];
    if (r) go(r.run);
  }
});
// A row pressed keeps the cursor (and a phone's keyboard) in the input; a press anywhere else closes, the view kept.
list.addEventListener("pointerdown", (e) => e.preventDefault());
for (const t of ["pointerdown", "focusin"]) document.addEventListener(t, (e) => searchBox.contains(e.target as Node) || closeSearch(), true);
searchBox.querySelector(".srch-cancel")!.addEventListener("click", closeSearch);

// ---- A phone's dock (phone-dock.ts): what it reads and what its buttons do ----
if (!(__SITE__ && viewing)) {
  const isMemberOwn = (id: string) =>
    Boolean(__SITE__ && LIVE && liveInfo.role === "member" && liveInfo.me && cardOf(id)?.author === `agent:${liveInfo.me}`);
  const proposal = (id: string) => !(__SITE__ && LIVE && liveInfo.role === "collab") && !isMemberOwn(id) && ["proposal", "changed_since_adopted"].includes(snapshot.cardTrust[id] ?? "");
  const runCard = (id: string) => {
    const kind = snapshot.parsed[id]?.kind;
    if (__SITE__ && (needsComputer(id) || (LIVE && kind === "trigger"))) {
      if (LIVE && (!isMember() || isMemberOwn(id) || (liveInfo.role === "member" && kind === "chat"))) return renderHandlers.onRunCard(id);
      return openInstallDialog();
    }
    void transport.run(currentField, id).catch(toastErr);
  };
  const put = (card: Partial<Card> & { text: string }, say: string) =>
    void syncRev({ action: "put_card", card }).then(() => showToast(say), (e) => showToast(String(e)));
  const noRun = (id: string) => {
    const k = snapshot.parsed[id]?.kind;
    if (!k || k === "idea" || k === "result") return "A note has nothing to run. Start it with a / command to make it do something.";
    return proposal(id) ? "An agent proposed this Tink: adopt it first (⋯ on the Tink)." : "";
  };
  const dup = (card: Card) => {
    const m = card.meta;
    const meta = m?.attachments || m?.textStyle || m?.imageCardMode || m?.provenance
      ? {
          ...(m.attachments ? { attachments: m.attachments } : {}),
          ...(m.textStyle ? { textStyle: m.textStyle } : {}),
          ...(m.imageCardMode ? { imageCardMode: m.imageCardMode } : {}),
          ...(m.provenance ? { provenance: m.provenance } : {}),
        }
      : undefined;
    put({ text: card.text, color: card.color, x: card.x + 24, y: card.y + 24, w: card.w, h: card.h, meta }, "Duplicated");
  };
  const askAiWithContext = (ids: string[], boxId?: string) => {
    if (boxId) {
      const b = boxOf(boxId);
      if (!b) return;
      selectedCardIds.clear();
      selectedBoxId = null;
      openStudioForNewCard(b.x + 28, b.y + 54, "/ai ");
      return;
    }
    const cards = ids.map((id) => cardOf(id)).filter((c): c is Card => Boolean(c));
    if (!cards.length) return;
    const maxR = Math.max(...cards.map((c) => c.x + (c.w || DEFAULT_CARD_W)));
    const minY = Math.min(...cards.map((c) => c.y));
    selectedCardIds.clear();
    for (const c of cards) selectedCardIds.add(c.id);
    openStudioForNewCard(maxR + 72, minY, "/ai ");
  };
  /** A Tink's core acts, in the one order (Run first when it can run): the bar's buttons and the menu's first row. */
  const acts = (id: string): Array<[string, string, (b: HTMLElement | null) => void, string?]> => {
    const card = cardOf(id);
    if (!card) return [];
    const deep = card.meta?.deep;
    const canConjure = !(__SITE__ && LIVE && liveInfo.role === "collab");
    return [
      ...(noRun(id) ? [] : [["Run", "", () => runCard(id)] as [string, string, () => void]]),
      ...(canConjure && !coarse() ? [["Ask AI", "", () => askAiWithContext([id]), "Ask AI about this Tink"] as [string, string, () => void, string]] : []),
      ["Re-tink", "R", () => retinkCard(card)],
      ...(deep ? [["Open", "G", () => enterSpace(deep)] as [string, string, () => void]]
        : __SITE__ && LIVE && isMember() ? [] : [["Deeper", "G", () => void goDeeper(card), "Go deeper"] as [string, string, () => void, string]]),
      ["Wire", "W", () => (selectOnly(id), wireSelected(), renderAll())],
      ["Style", "S", (b) => openStyle(cardStyle(id, b), b?.offsetParent ? b : null)],
    ];
  };
  dock = phoneDock({
    state: () => ({
      sel: selectedCardIds,
      box: selectedBoxId,
      wire: selectedWireId,
      studio: studioOpen ? (studioIsNewDraft ? (slashEl ? "slash" : "new") : "edit") : "",
      busy: Boolean(activeDrag && activeDrag.kind !== "pan"),
      away: Boolean(focusedCardId || sketchDrawMode),
      wiring: Boolean(tapWireFromId),
      boxDraw: boxDrawMode,
      rec: Boolean(recording),
      runAll: runAllWhy,
      redo: Boolean((snapshot as UxSnapshot).canRedo),
    }),
    rect: (id) => spatialIndex.getNodeRect(id),
    cam: () => camera,
    noRun,
    social(id) {
      if (!__SITE__ || !LIVE || !liveInfo.public || !liveInfo.role) return false;
      const card = cardOf(id);
      if (!card) return false;
      // A collaborator's own Tinks come to their page as their own (author "user", no mark); everyone else's "imported".
      if (liveInfo.role === "collab" && card.author !== "imported") return false;
      const author = card.meta?.collaborator ?? personOf(card.author)?.slice(1) ?? LIVE.h;
      const viewer = liveInfo.me || (liveInfo.role === "owner" ? LIVE.h : "");
      return Boolean(viewer && author !== viewer);
    },
    upvote: (id, button) => withChrome((c) => c.tinkUpvote?.(id, button)),
    opener(id) {
      const deep = cardOf(id)?.meta?.deep;
      if (deep) return () => enterSpace(deep);
      const source = sourceOpen(cardOf(id));
      if (source) return source;
      const el = getMountedCardEl(id);
      const portal = el?.querySelector<HTMLElement>("[data-portal-target]")?.dataset.portalTarget;
      if (portal) return () => renderHandlers.onEnterField?.(portal);
      if (parseButton(cardOf(id)?.text ?? "")?.link) return () => followButton(id);
      const own = el?.querySelector<HTMLElement>("img.fw-media-img, .fw-doc-btn");
      if (own) return () => (own.tagName === "IMG" ? own.dispatchEvent(new MouseEvent("dblclick")) : own.click());
      const url = snapshot.parsed[id]?.urls?.[0];
      return url ? () => renderHandlers.onOpenLink(url) : null;
    },
    wireKind: (id) => wireOf(id)?.kind ?? "",
    core: acts,
    colors: CARD_COLORS,
    color: () => (selectedBoxId ? boxOf(selectedBoxId)?.color : getSingleSelectedCard()?.color) ?? "",
    rows(of, close, core = true) {
      const row = (label: string, run: () => void, cls = "") => menuRow(label, () => (close(), run()), cls);
      const sep = () => h("div", { class: "menu-sep", role: "separator" });
      if (typeof of === "object") {
        // The Field under a held finger: a new Tink there, or what is on the clipboard.
        const pt = screenToWorld(of.x, of.y);
        const at = clearOfTinks(pt.x - DEFAULT_CARD_W / 2, pt.y - 40, pt.x, pt.y);
        return [
          row("New Tink here", () => openStudioForNewCard(at.x, at.y)),
          ...(navigator.clipboard?.readText ? [row("Paste here", () => void navigator.clipboard.readText().then((text) => {
            if (!text.trim()) return showToast("Nothing to paste");
            put({ text, x: at.x, y: at.y, w: DEFAULT_CARD_W, h: DEFAULT_CARD_H, color: "paper" }, "Pasted Tink");
          }, () => showToast("Nothing to paste")))] : []),
        ];
      }
      const card = of ? cardOf(of) : undefined;
      if (card) {
        // One order on both sizes: the four core acts, Edit · Copy link · Duplicate,
        // More › (the rare rows, in the menu's place), Delete; the owner's rows for a collaborator's Tink last.
        const parsed = snapshot.parsed[card.id];
        const media = isImageTink(card, parsed);
        const frameless = isFramelessImageTink(card, parsed);
        const video = Boolean(getMountedCardEl(card.id)?.querySelector("video[controls]"));
        const owner = !(__SITE__ && LIVE && isMember());
        // Each act's key, shown at its right (CSS) and told to assistive tech; its words stay its name.
        const keyed = (b: HTMLElement, key: string) => (key && !coarse() && ((b.dataset.key = key), b.setAttribute("aria-keyshortcuts", /^(⌫|Del)$/.test(key) ? "Delete" : key.replace(MOD, MOD === "⌘" ? "Meta" : "Control").replace(" ", "+"))), b);
        const kr = (label: string, key: string, run: () => void, cls = "") => keyed(row(label, run, cls), key);
        const one = (run: () => void) => () => (selectOnly(card.id), run());
        const more = h("button", { type: "button", class: "menu-row", text: "More ›", "aria-haspopup": "true" });
        more.addEventListener("click", () => {
          const m = more.closest<HTMLElement>(".menu");
          if (!m) return;
          const back = h("button", { type: "button", class: "menu-row", text: "‹ Back" });
          back.addEventListener("click", () => {
            m.replaceChildren(...this.rows(card.id, close, core));
            m.querySelector<HTMLElement>(".menu-row")?.focus();
          });
          m.replaceChildren(back,
            ...(owner && anchorIdOf(snapshot.doc) !== card.id ? [row("Make this the anchor", () => makeAnchor(card))] : []),
            ...(sourceOpen(card) ? [row("Open where it came from", sourceOpen(card)!)] : []),
            kr(card.locked ? "Unlock" : "Lock", "L", () => setLock(card)),
            ...(__SITE__ && LIVE && coarse() && !card.boxId ? [row("Put in a box", phoneBox)] : []),
            ...(__SITE__ && LIVE ? window.__tinkingChrome?.storyRow?.(close, card.id) ?? [] : []),
            row("Add a file or link", () => (coarse() ? chooseFiles((f) => filesChosen(f, card.id)) : openMediaDialog(card.id))),
            ...(dock?.multi() || !coarse() ? [] : [row("Select more", () => dock?.setMulti(true))]),
            ...(media ? [row(frameless ? "Show Tink" : "Picture only", () => renderHandlers.onToggleImageFrame?.(card))] : []),
            // What the picture shows, in the owner's words: read aloud to who cannot see it (tinking.app; CONTRACT 44).
            ...(__SITE__ && LIVE && card.meta?.attachments?.some((a) => a.kind === "image") ? [row("Describe the picture", () => describePicture(card))] : []),
            ...(video ? [row(card.meta?.videoAutoplay ? "Stop autoplay" : "Autoplay", () => toggleAutoplay(card))] : []));
          if (m.getAttribute("role") === "menu") for (const b of m.querySelectorAll(".menu-row")) b.setAttribute("role", "menuitem");
          back.focus();
        });
        return [
          ...(core ? [h("div", { class: "menu-core" }, ...acts(card.id).map(([label, key, run, name]) => {
            const b = keyed(h("button", { type: "button", class: `menu-row${key === "R" ? " primary" : ""}`, text: label }), key);
            if (name) b.setAttribute("aria-label", name);
            b.addEventListener("click", () => (close(), run(null)));
            return b;
          }))] : []),
          kr("Edit", "Enter", one(editSelected)),
          kr("Copy link", `${MOD} C`, () => copyTinkLink(card.id)),
          kr("Duplicate", `${MOD} D`, () => dup(card)),
          (spatialIndex.wiresByNodeId.get(card.id)?.size ?? 0) > 0
            ? kr("Present chain", "Shift P", () => openPresent({ scope: "chain", startCardId: card.id }))
            : row("Present from here", () => openPresent({ scope: "field", initialCardId: card.id })),
          ...(owner
            ? [
                row("Save as Blueprint…", () =>
                  openSaveBlueprint(
                    selectedCardIds.size > 1 && selectedCardIds.has(card.id)
                      ? { cardIds: [...selectedCardIds] }
                      : { cardIds: [card.id] },
                  ),
                ),
              ]
            : []),
          sep(),
          more,
          sep(),
          kr("Delete", MOD === "⌘" ? "⌫" : "Del", one(deleteSelection), "danger"),
          ...(__SITE__ && LIVE ? window.__tinkingChrome?.tinkRows?.(card, close) ?? [] : []),
          ...(core && !coarse() ? [sep(), kr("All keys", "?", openShortcuts, "menu-keys")] : []),
        ];
      }
      // More (DESIGN-17 section 4), one menu at both sizes: the counts, then what the bars do not show.
      const again = row("Redo", redo);
      again.disabled = !(snapshot as UxSnapshot).canRedo;
      const paused = Boolean(snapshot.doc.autoDispatchPaused);
      const phone = dock?.on();
      return [
        h("div", { class: "menu-label more-stats", text: statsLine }),
        ...(phone ? [again] : []),
        (() => {
          const b = row("Present", presentSelectionOrField);
          if (!coarse()) {
            b.dataset.key = "Shift P";
            b.setAttribute("aria-keyshortcuts", "Shift+P");
          }
          return b;
        })(),
        row("Tidy", () => void runTidy(false)),
        ...(!(__SITE__ && viewing)
          ? [
              (() => {
                const b = row("Blueprints", openBlueprints);
                if (!coarse()) b.dataset.key = "Shift B";
                return b;
              })(),
              ...(selectedBoxId || selectedCardIds.size > 0
                ? [row("Save as Blueprint…", () => openSaveBlueprint())]
                : []),
            ]
          : []),
        ...(phone ? [row("Fit everything", () => fitAll(true))] : []),
        ...(__SITE__ && LIVE && phone && selectedCardIds.size > 1 ? [row(`Put ${selectedCardIds.size} Tinks in a box`, phoneBox)] : []),
        ...(__SITE__ ? [] : [row(paused ? "Resume automatic runs" : "Pause automatic runs", toggleAutoRun)]),
        ...(proposalsWaiting && !(__SITE__ && LIVE && liveInfo.role === "collab") ? [row("Adopt all", adoptAll)] : []),
        ...(!__SITE__ && stepsWaiting ? [row(`Send ${stepsWaiting} step${stepsWaiting === 1 ? "" : "s"} to agent`, sendSteps)] : []),
        ...(!__SITE__ && attachable ? [row("Attach the selection to your next prompt", attachSelection)] : []),
        // Open collaboration: Upvote, Comments, Report, about this thought (chrome.ts).
        ...(__SITE__ && LIVE ? window.__tinkingChrome?.rows(close) ?? [] : []),
        ...(coarse() ? [] : [(() => {
          const b = row("Keyboard shortcuts", openShortcuts);
          b.dataset.key = "?";
          return b;
        })()]),
        ...(__SITE__ ? [] : [
          sep(),
          menuChoice<ThemePref>("Theme", [["light", "Light"], ["dark", "Dark"], ["system", "System"]], themePref(), applyTheme),
        ]),
      ];
    },
    act(what, ids, at) {
      const one = ids[0] ?? "";
      // Create pressed again while its Tink is written: put away as a tap outside does (words become the Tink).
      // On a phone on tinking.app the kind sheets (/assets/make.js) are fetched as Create opens, so a kind opens in the same tap.
      if (what === "create") studioIsNewDraft ? closeStudio(true) : (newCardInView(), __SITE__ && LIVE && coarse() && makeApi(() => {}, ""));
      else if (what === "runAll") runAll();
      else if (what === "undo") undo();
      else if (what === "redo") redo();
      else if (what === "tidy") void runTidy(false);
      else if (what === "media") addMedia();
      else if (what === "make") makeKind(one);
      else if (what === "retink") {
        const card = cardOf(one);
        if (card) retinkCard(card);
      }
      else if (what === "search") openPalette();
      else if (what === "edit") editSelected();
      else if (what === "wire") wireSelected();
      else if (what === "run") {
        for (const id of ids) if (!dock?.multi() || !noRun(id)) runCard(id);
        if (ids.length > 1) showToast("Running the Tinks that can run");
      } else if (what === "delete") deleteSelection();
      else if (what === "rename") startBoxTitleEdit(one);
      else if (what === "kind") openWirePill(one, window.innerWidth / 2, window.innerHeight / 3);
      else if (what === "reverse") reverseSelectedWire();
      else if (what === "clear") (selectedCardIds.clear(), renderAll());
      else if (what === "select") (selectOnly(one), renderAll());
      else if (what === "wireMenu") {
        // Selected first, then pressed again: Wire settings at the pointer.
        if (selectedWireId !== one) renderHandlers.onSelectWire?.(one, +ids[1]!, +ids[2]!);
        renderHandlers.onSelectWire?.(one, +ids[1]!, +ids[2]!);
      }
      else if (what === "copy") copyTinkLink(one);
      else if (what === "dup") {
        const c = cardOf(one);
        if (c) dup(c);
      }
      else if (what === "boxDraw") setBoxDrawMode(false);
      else if (what === "voice") recordVoice();
      else if (what === "lock") lockSelected();
      else if (what === "style") openStyle(cardStyle(one, at ?? null), at ?? null);
      else if (what === "askAi") askAiWithContext(ids);
      else if (what === "askAiBox") askAiWithContext([], one);
    },
    locked: (id) => Boolean((cardOf(id) ?? boxOf(id))?.locked),
    paint(color, ids, box) {
      if (box) renderHandlers.onSetBox(box, { color });
      else paintCards(ids.map((id) => cardOf(id)).filter((c): c is Card => Boolean(c)), color as CardColor);
    },
    kind(k) {
      if (!studioOpen || !studioIsNewDraft) return;
      const words = studioTextarea.value.trim();
      if (__SITE__ && LIVE && coarse() && (k === "more" || k === "button")) {
        closeStudio(false);
        storeDraft(draftKey(null), null);
        return makeApi((m) => m[k === "more" ? "kinds" : "button"](siteMake, words));
      }
      if (k === "more") {
        // Every other kind is a command: the slash menu, the words kept after it.
        if (!words.startsWith("/")) studioTextarea.value = `/${words ? ` ${words}` : ""}`;
        studioTextarea.setSelectionRange(1, 1);
        return onStudioTextChanged();
      }
      // A browser Tink: ready for a URL or localhost address.
      if ((k as string) === "browser") {
        studioTextarea.value = `/browser ${words}`;
        studioTextarea.setSelectionRange(studioTextarea.value.length, studioTextarea.value.length);
        studioTextarea.placeholder = "Type a URL or localhost:3000 — press Enter";
        return onStudioTextChanged();
      }
      // A button: the words its label, chosen to type over.
      if (k === "button") {
        studioTextarea.value = `/button ${words || "Button"}`;
        studioTextarea.setSelectionRange(8, studioTextarea.value.length);
        return onStudioTextChanged();
      }
      const at = { x: studioDraftPos.x, y: studioDraftPos.y };
      // File: the words stay, and the file or link goes to their Tink (a cancel brings the editor back as it was).
      if (k === "file") {
        // A finger goes straight to the device's own picker (photos, camera, files); a computer's dialog also takes a link.
        if (coarse()) return studioTextarea.blur(), chooseFiles((f) => filesChosen(f, null));
        openMediaDialog(null);
        mediaDraft = Boolean(words);
        return;
      }
      // A chat takes the words as its title; for a voice note or a sketch they are saved as a Tink first.
      // Words never wait for a later editor.
      if (words && k !== "chat") closeStudio(true);
      closeStudio(false);
      storeDraft(draftKey(null), null);
      if (k === "chat") void createChatCard(at, words);
      else if (k === "pull") openRetinkHere(at);
      else if (k === "voice") recordVoice(null, at);
      else if (k === "video") recordVideo(null, at);
      else if (k === "box") toggleBoxDraw();
      else setSketchDrawMode(true);
    },
    hold(t) {
      if (studioOpen || sketchDrawMode || boxDrawMode || tapWireFromId || pinch || touchSpent || touchPts.size !== 1) return false;
      if (activeDrag && (activeDrag.kind === "card" ? activeDrag.lifted : activeDrag.kind !== "pan")) return false;
      // The finger is the long press's now: what it started is undone, and its lift is no tap.
      abandonDrag();
      scrollTouch = null;
      fingerScroll = null;
      fingerTap = NO_TAP;
      touchSpent = true;
      const id = t.closest<HTMLElement>(".field-card")?.dataset.cardId;
      if (id) {
        // A long press starts a selection of its own; held again during one, it adds to it.
        if (!dock?.multi()) selectedCardIds.clear();
        selectedBoxId = null;
        selectedCardIds.add(id);
      }
      return true;
    },
    toast: showToast,
    rerender: renderAll,
  }, viewport, $id("pill-top-left"));
}

// ---- Card details through one shared popover (no listeners per card) ----
let popPinned = false;
let stampHoverTimer: number | null = null;

/** The popovers of a Tink that runs (card-pops.ts, a rare part): its status, what it sees, its last run. */
function pops(): PopHere {
  return {
    si: spatialIndex,
    title: (id) => snapshot.parsed[id]?.title,
    handlers: renderHandlers,
    who: formatHarnessName,
    scope: (card) => liveScope(card, spatialIndex),
    pinned: (on) => void (popPinned = on),
  };
}

function canScrollInnerTarget(
  t: HTMLElement | null,
  deltaX = 0,
  deltaY = 0,
  midInnerGesture = false,
): boolean {
  if (!t) return false;
  if (t.closest(".chat-composer-input, textarea, input")) {
    const inp = t.closest<HTMLElement>(".chat-composer-input, textarea");
    return Boolean(inp && inp.scrollHeight > inp.clientHeight + 1);
  }
  const hScroll = t.closest<HTMLElement>(
    ".chat-table-wrap, .chat-code-block pre, .fw-table-scroll, .fw-code-pre, .fw-math-block, .fw-browser-stage",
  );
  if (hScroll && Math.abs(deltaX) > Math.abs(deltaY) && hScroll.scrollWidth > hScroll.clientWidth + 1) {
    if (midInnerGesture) return true;
    if (deltaX < 0 && hScroll.scrollLeft > 0) return true;
    if (deltaX > 0 && hScroll.scrollLeft + hScroll.clientWidth < hScroll.scrollWidth - 1) return true;
  }
  // The scrollers that go up and down: the same list as a finger's (SCROLL_Y and SCROLL_XY).
  const ys = `${SCROLL_Y}, ${SCROLL_XY}, .fw-browser-stage`;
  let el = t.closest<HTMLElement>(ys);
  // If primarily horizontal swipe over a vertical-only scroller, let the canvas pan horizontally!
  if (el && Math.abs(deltaX) > Math.abs(deltaY) * 2.0 && Math.abs(deltaX) > 4 && el.scrollWidth <= el.clientWidth + 1) {
    return false;
  }
  while (el) {
    if (el.scrollHeight > el.clientHeight + 1) {
      if (midInnerGesture) return true;
      if (deltaY < 0 && el.scrollTop > 0) return true;
      if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
    }
    el = el.parentElement?.closest<HTMLElement>(ys) ?? null;
  }
  return false;
}

// Listen for YouTube IFrame API onError events (e.g. Error 101/150/152/153 when an uploader or
// music label disables third-party iframe embedding) and swap away the broken black player immediately!
window.addEventListener("message", (ev) => {
  if (
    typeof ev.origin !== "string" ||
    !/^https?:\/\/(?:[a-z0-9-]+\.)*youtube(?:-nocookie)?\.com(?::\d+)?$/i.test(ev.origin)
  ) {
    return;
  }
  if (typeof ev.data !== "string" || !ev.data.includes("onError")) return;
  let payload: { event?: string; info?: number; id?: string } | null = null;
  try {
    payload = JSON.parse(ev.data) as { event?: string; info?: number; id?: string };
  } catch {
    return;
  }
  if (payload?.event !== "onError") return;

  let matchedCardId = typeof payload.id === "string" ? payload.id : "";
  if (!matchedCardId) {
    cardLayer.querySelectorAll<HTMLIFrameElement>("iframe[data-yt-card-id]").forEach((frame) => {
      if (frame.contentWindow === ev.source && frame.dataset.ytCardId) {
        matchedCardId = frame.dataset.ytCardId;
      }
    });
  }
  if (!matchedCardId) return;

  playingVideoCardIds.delete(matchedCardId);
  embedRestrictedVideoIds.add(matchedCardId);
  renderAll();
  showToast("YouTube does not play it here: use Pop-out Player");
});

cardLayer.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const stamp = t.closest<HTMLElement>("[data-stamp-card]");
  if (stamp) {
    e.stopPropagation();
    if (popoverAnchor() === stamp && popPinned) closePopover();
    else void rare().then((r) => r.stampPop(pops(), stamp, true), () => {});
    return;
  }
  const far = t.closest<HTMLElement>("[data-far-card]");
  if (far) {
    e.stopPropagation();
    const card = cardOf(far.dataset.farCard || "");
    if (!card) return;
    // Kept on the Tink, so the choice is there next time and for whoever else opens the Field.
    const farLines = !card.meta?.farLines;
    card.meta = { ...(card.meta ?? {}), farLines };
    saveLocalCache(snapshot);
    renderAll();
    void syncRev({ action: "put_card", card: { id: card.id, text: card.text, color: card.color, meta: { farLines } } }).catch(toastErr);
    return;
  }
  const jump = t.closest<HTMLElement>("[data-jump-card]");
  if (jump) {
    e.stopPropagation();
    const jc = cardOf(jump.dataset.jumpCard || "");
    if (jc) {
      selectedCardIds.clear();
      selectedCardIds.add(jc.id);
      centerOn(jc.x, jc.y, jc.id);
      renderAll();
    }
    return;
  }
  const scope = t.closest<HTMLElement>("[data-scope-card]");
  if (scope) {
    e.stopPropagation();
    if (popoverAnchor() === scope) closePopover();
    else void rare().then((r) => r.scopePop(pops(), scope), () => {});
    return;
  }
  const receipt = t.closest<HTMLElement>("[data-receipt-card]");
  if (receipt) {
    e.stopPropagation();
    if (popoverAnchor() === receipt) closePopover();
    else void rare().then((r) => r.receiptPop(pops(), receipt), () => {});
    return;
  }
  const prov = t.closest<HTMLElement>("[data-prov-card]");
  if (prov) {
    e.stopPropagation();
    openOriginal(cardOf(prov.dataset.provCard || ""));
    return;
  }
  const edit = t.closest<HTMLElement>("[data-edit-card]");
  if (edit) {
    e.stopPropagation();
    const card = cardOf(edit.dataset.editCard || "");
    if (card) openStudioForExistingCard(card);
    return;
  }
  const more = t.closest<HTMLElement>("[data-show-all]");
  if (more) {
    e.stopPropagation();
    renderHandlers.onToggleResultExpand(more.dataset.showAll || "");
    return;
  }
  const msgBtn = t.closest<HTMLElement>("[data-msg-id]");
  if (msgBtn) {
    e.stopPropagation();
    const cid = msgBtn.dataset.cardId || "";
    const mid = msgBtn.dataset.msgId || "";
    if (msgBtn.dataset.action === "chat-drop-msg") renderHandlers.onChatDropCard(cid, mid, false);
    else if (msgBtn.dataset.action === "chat-drop-split") renderHandlers.onChatDropCard(cid, mid, true);
    else if (msgBtn.dataset.action === "chat-undo") undo();
    else {
      const msg = cardOf(cid)?.meta?.chatMessages?.find((m) => m.id === mid);
      void copyTextToClipboard(msg?.text || "").then(() => {
        msgBtn.textContent = "Copied";
        window.setTimeout(() => (msgBtn.textContent = "Copy"), 1400);
      });
    }
    return;
  }
  // Links and code-copy buttons in any card (notes, answers, chats): one listener for all.
  const link = t.closest<HTMLAnchorElement>("a[data-open-url]");
  if (link) {
    e.preventDefault();
    e.stopPropagation();
    // The second click of a double click or double tap does not open the link again.
    if (link.dataset.openUrl && e.detail < 2) renderHandlers.onOpenLink(link.dataset.openUrl);
    return;
  }
  const copy = t.closest<HTMLButtonElement>(".chat-code-copy");
  if (copy) {
    e.stopPropagation();
    void copyTextToClipboard(copy.dataset.code || "").then(() => {
      copy.textContent = "Copied";
      window.setTimeout(() => (copy.textContent = "Copy code"), 1400);
    });
  }
});

document.addEventListener("mouseover", (e) => {
  const c = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(":not(pre) > code");
  if (c && !c.title && !c.closest("a, button, pre")) c.title = "Click to copy";
});
document.addEventListener("click", (e) => {
  const code = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(":not(pre) > code");
  if (!code || code.closest("a, button, pre")) return;
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed && sel.toString().trim()) return;
  const txt = (code.textContent || "").trim();
  if (!txt) return;
  e.stopPropagation();
  void copyTextToClipboard(txt).then(() => {
    code.classList.add("is-copied");
    window.setTimeout(() => code.classList.remove("is-copied"), 1100);
    showToast("Copied");
  });
});

cardLayer.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse") return;
  const stamp = (e.target as HTMLElement).closest<HTMLElement>("[data-stamp-card]");
  if (!stamp || popoverAnchor() === stamp) return;
  warmRare();
  if (stampHoverTimer !== null) window.clearTimeout(stampHoverTimer);
  stampHoverTimer = window.setTimeout(() => {
    stampHoverTimer = null;
    if (stamp.isConnected && stamp.matches(":hover") && (!popoverAnchor() || !popPinned)) void loadRare().then((r) => r.stampPop(pops(), stamp, false), () => {});
  }, 260);
});

cardLayer.addEventListener("pointerout", (e) => {
  if (e.pointerType !== "mouse") return;
  const stamp = (e.target as HTMLElement).closest<HTMLElement>("[data-stamp-card]");
  if (!stamp) return;
  if (stampHoverTimer !== null) window.clearTimeout(stampHoverTimer);
  window.setTimeout(() => {
    if (!popPinned && popoverAnchor() === stamp && !document.querySelector(".pop:hover") && !stamp.matches(":hover")) closePopover();
  }, 220);
});

// ---- Boot ----
/** Site build: offline start (Connect AI is the slide-out's row, DESIGN-17 section 4). */
function setupSite(): void {
  if ("serviceWorker" in navigator && location.protocol !== "file:" && !LIVE) {
    void navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

/** Tells the person when this browser is not keeping their work (site build). */
function watchStorage(): void {
  const engine = transport.engine;
  if (!engine?.onStorageStatus) return;
  let alertEl: HTMLElement | null = null;
  let dismissed = false;
  const hideAlert = () => {
    alertEl?.remove();
    alertEl = null;
  };
  engine.onStorageStatus((s) => {
    if (s === "memory-only") {
      if ($id("storage-banner")) return;
      // Download is the thought menu's row (its face, top left): one place for it.
      const banner = h(
        "div",
        { id: "storage-banner", role: "alert" },
        h("span", { text: "This browser is not letting Tinking save. Your work will be lost when you close this tab. Download it from the thought's menu to keep it." }),
      );
      document.body.prepend(banner);
      document.documentElement.classList.add("has-storage-banner");
      // The top toolbars sit under the banner, however many lines it wraps to.
      const fit = () => document.documentElement.style.setProperty("--banner-h", `${banner.offsetHeight}px`);
      fit();
      window.addEventListener("resize", fit);
      return;
    }
    if (s === "ok") {
      hideAlert();
      dismissed = false;
      return;
    }
    // save-failed: stays until dismissed or until a save goes through.
    if (alertEl || dismissed) return;
    const close = h("button", { type: "button", class: "btn", "aria-label": "Dismiss", text: "Dismiss" });
    close.addEventListener("click", () => {
      dismissed = true;
      hideAlert();
    });
    alertEl = h(
      "div",
      { id: "save-alert", role: "alert" },
      h("span", { text: "Could not save in this browser. Download this thought from its menu to keep your work." }),
      close,
    );
    document.body.append(alertEl);
  });
}

/** Boot failed in a way nothing else caught: a plain message and a way out, never a blank page. */
function showBootError(e: unknown): void {
  console.error("Tinking could not start:", e);
  if ($id("boot-error")) return;
  try {
    setBootLoading(false);
  } catch {
    // the page may be too broken for this
  }
  const reload = document.createElement("button");
  reload.type = "button";
  reload.textContent = "Reload";
  reload.addEventListener("click", () => location.reload());
  const box = document.createElement("div");
  box.id = "boot-error";
  box.setAttribute("role", "alert");
  const p = document.createElement("p");
  p.textContent = "Tinking could not start in this page. Reload to try again.";
  box.append(p, reload);
  document.body.append(box);
}

/** A shared Field (site build, inside the link page's frame): its picture, then the walk. */
/** Paths: how many other places each Tink lives, as this reader may see them (the "Re-tinked" chips). */
function loadMarks(t: { h: string; s: string }): void {
  void fetch(`/api/paths/marks?handle=${t.h}&field=${t.s}`).then((r) => r.json()).then((j: { n?: Record<string, number>; o?: Record<string, string> }) => (Object.assign(pathMarks, j.n), Object.assign(pathOpen, j.o), renderAll()), () => {});
}

async function bootView(): Promise<void> {
  if (VIEW_TOP || !VIEW) return;
  loadMarks(VIEW);
  await transport.init();
  const engine = transport.engine;
  currentField = engine ? engine.defaultField(null) : VIEW.s;
  const got = engine ? await transport.sync({ action: "get", field: currentField }).catch(() => null) : null;
  setBootLoading(false);
  if (!got) {
    showViewMissing();
    return;
  }
  // Heights measured, every Tink in place: then the opening view.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  startView(VIEW, {
    camera: () => ({ ...camera }),
    setCamera(c) {
      camera = { x: c.x, y: c.y, zoom: clampZoom(c.zoom) };
      applyCameraTransform();
      scheduleViewportFrame();
    },
    settle: () => syncViewportDomOrMacro(),
    fit: fitTarget,
    rect: (id) => getRectForNode(snapshot.doc, id, measuredCardHeights, spatialIndex),
    cardEl: (id) => getMountedCardEl(id),
    toast: showToast,
    picked: () => (selectedCardIds.size === 1 ? [...selectedCardIds][0]! : null),
    story: storyShow,
  });
}

async function boot(): Promise<void> {
  if (__SITE__) eyesWatch();
  applyTheme(themePref(), false);
  // The version, small at the bottom right, in the free strip under every bar (template.html).
  document.body.append(h("div", { id: "tinking-version", "aria-hidden": "true", text: `v${VERSION}` }));
  if (__SITE__ && viewing) return bootView();
  if (__SITE__) {
    noteTrail();
    window.addEventListener("pageshow", (e) => e.persisted && (noteTrail(null), updateFieldButton()));
  }
  updateFieldButton();
  if (__SITE__) setupSite();
  if (__SITE__ && LIVE) setupChrome(), loadMarks(LIVE);
  else if (!__SITE__) liveInfo.onChange = () => renderAll();

  let qField: string | undefined;
  try {
    const params = new URLSearchParams(window.location.search);
    qField = params.get("field")?.trim();
    if (qField) currentField = qField;
  } catch {
    // Ignore
  }
  // The site's app page: a Field that moved into the account opens there (or asks to sign in first).
  if (__SITE__ && !LIVE && qField && localStorage.getItem("tinking-moved")?.includes(`"${qField}"`)) {
    setBootLoading(true);
    void loadChrome().then(() => window.__tinkingChrome?.openMoved(qField!));
    return;
  }

  // Instant 0ms local cache hydration before network roundtrip
  const cached = loadLocalCache(currentField);
  if (cached) {
    snapshot = cached;
    spatialIndex.rebuild(cached.doc, measuredCardHeights);
    setBootLoading(false);
    updateFieldButton();
    renderAll();
  } else {
    setBootLoading(true);
  }
  applyCameraTransform();
  await transport.init();
  if (__SITE__) watchStorage();
  if (__SITE__ && !LIVE) setupKeep();
  if (transport.engine && !qField) {
    currentField = transport.engine.defaultField(readPref("tinking:last-field"));
    updateFieldButton();
  }
  if (__SITE__ && IMPORT && transport.engine) {
    // Make it yours: the shared Field arrives as a new Field of this browser and opens.
    const id = await runImport(IMPORT, (payload) => transport.call(payload), showToast);
    if (id) currentField = id;
    updateFieldButton();
  }
  if (__SITE__ && OPEN && transport.engine) {
    const id = await runOpen(OPEN, (payload) => transport.call(payload), showToast);
    if (id) currentField = id;
    updateFieldButton();
  }
  if (transport.mode === "http" || transport.mode === "browser") {
    await transport
      .sync({ action: "get", field: currentField })
      .catch(() => {})
      .finally(() => setBootLoading(false));
    // Files chosen before a reload that had not gone up yet go on (kept on this device: upload.js).
    if (__SITE__ && LIVE && localStorage.getItem("tinking:up")?.includes(siteUpload.key())) uploadApi((u) => u.resume(siteUpload));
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

window.visualViewport?.addEventListener("resize", syncVisualViewport);
// A page left with the editor open (Back, a swipe, the app put away) keeps its words as a draft.
window.addEventListener("pagehide", () => closeStudio(false));
window.visualViewport?.addEventListener("scroll", syncVisualViewport);
syncVisualViewport();

void boot().catch(showBootError);
