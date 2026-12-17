// The docs' live examples (tinking.app/docs/): each ```field example in a page, drawn by the
// canvas's own renderer (render.ts) and run by the engine (runtime.ts on the browser host: files in
// memory, no shell, no AI, no network). The docs page loads this bundle only when an example
// nears the screen, then calls mount() for each example. Nothing here is part of the app's pages.
//
// The example's element holds its block text in a <pre> (the no-script reading, which also holds
// the example's space so nothing moves when it comes alive). This file draws the example in a
// shadow root over it, with the canvas's style sheet, so the page's styles and the app's never meet.
import { handlePageRequest } from "../engine/page-requests.js";
import { FieldStore } from "../engine/runtime.js";
import { enrichWithRuntime } from "../mcp/sync.js";
import { editorHint, stampInfo } from "../ui/hints.js";
import { getMountedCardEl, renderBoxes, renderCards, renderWires, runsOnComputer, useRetainedDom, type RenderHandlers, type RenderState, type RetainedDom } from "../ui/render.js";
import { ClientSpatialIndex } from "../ui/spatial-index.js";
import { renderFieldInkLayer } from "../ui/wave2-cards.js";
import { isDarkBackdrop, type Card, type EnrichedFieldSnapshot, type FieldStroke } from "../types.js";
import { drawnWidth } from "./example.js";
import { blockToFieldFile, inkStrokes, layoutBlock, parseFieldBlock, type BlockCard, type FieldBlock } from "./field-block.js";

/** The docs' own pictures live at tinking.app/docs/art/; a copy of the site served elsewhere (a local build) shows its own. */
const ART = "https://tinking.app/docs/art/";
const here = (text: string) => (location.origin === "https://tinking.app" ? text : text.split(ART).join(`${location.origin}/docs/art/`));

/** The canvas's style sheet, made fit for a shadow root by the docs build (it replaces this). */
declare const __DOCS_CANVAS_CSS__: string;

const store = new FieldStore("/docs");
let sheet: CSSStyleSheet | null = null;
/** Extra styles for every example drawn after they are added: the docs build's preview pictures use this for
 * open-licence fonts close to what an iPhone or a Mac shows (they are never sent to readers). */
export const stillSheets: CSSStyleSheet[] = [];

function canvasSheet(): CSSStyleSheet {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(__DOCS_CANVAS_CSS__ + EXTRA);
  }
  return sheet;
}

// What the docs add around the canvas's own look: the example's ground, its editor, its focus ring.
const EXTRA = `
.tk-root{position:absolute;inset:0;overflow:hidden;cursor:default;background-color:var(--bg-canvas);background-image:radial-gradient(var(--dot-color) 1.25px, transparent 1.25px);background-size:24px 24px;font-family:var(--font-sans);font-size:13.5px;line-height:1.45;color:var(--text-primary);-webkit-font-smoothing:antialiased}
.tk-root #world{will-change:auto}
.tk-root #wire-layer,.tk-root #ink-layer{transform:none;overflow:visible}
.tk-root.has-backdrop{background-image:none}
.tk-root .field-card{cursor:text}
.tk-root .field-card:focus-visible{outline:2.5px solid var(--accent);outline-offset:3px}
.tk-root .field-card.tk-editing{box-shadow:0 0 0 3px var(--accent-soft), var(--shadow-card)}
.tk-root .tk-here{margin:6px 12px 10px;font-size:11.5px;line-height:1.35;color:var(--text-secondary);font-family:var(--font-sans)}
.tk-root #studio-popover{position:absolute;display:none}
.tk-root #studio-popover.open{display:flex}
.tk-root #studio-textarea{min-height:96px}
.tk-root .fw-port,.tk-root .resize-handle,.tk-root .resize-edge,.tk-root .card-actions-bar{display:none !important}
`;

interface Live {
  fig: HTMLElement;
  frame: HTMLElement;
  host: HTMLElement;
  root: ShadowRoot;
  view: HTMLElement;
  world: HTMLElement;
  boxLayer: HTMLElement;
  wireLayer: SVGSVGElement;
  inkLayer: SVGSVGElement;
  cardLayer: HTMLElement;
  pop: HTMLElement;
  ta: HTMLTextAreaElement;
  hint: HTMLElement;
  say: HTMLElement;
  dom: RetainedDom;
  index: ClientSpatialIndex;
  heights: Map<string, number>;
  block: FieldBlock;
  src: string;
  field: string;
  snap: EnrichedFieldSnapshot;
  narrow: boolean;
  widthOf: (c: BlockCard) => number;
  editing: string | null;
  before: string;
  timer: number | null;
  handlers: RenderHandlers;
  fitted: boolean | null;
  /** How far the example may grow past its size to fill the frame (1: never; a preview picture: more). */
  grow: number;
  /** Where each Tink was drawn last, for the drawings and for Make it yours. */
  placed: Map<string, { x: number; y: number; w: number; h: number }>;
  strokes: FieldStroke[];
}

const all: Live[] = [];
/** Under this frame width an example takes its portrait (phone) arrangement. */
const NARROW = 560;
/** The room between an example's frame and its Tinks. */
const PAD = 18;
let exampleNo = 0;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}

/** The site's theme: the visitor's choice on the page (html[data-theme]), else the system's. */
function theme(): "light" | "dark" {
  const t = document.documentElement.getAttribute("data-theme");
  if (t === "light" || t === "dark") return t;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

async function request(tool: string, body: Record<string, unknown>): Promise<unknown> {
  return handlePageRequest(store, tool, body, { dataDir: "/docs" });
}

/** Brings an example to life. `fig` holds `.tk-ex-frame` with the block text in `.tk-ex-src`. */
export async function mount(fig: HTMLElement): Promise<void> {
  if (fig.dataset.live) return;
  fig.dataset.live = "1";
  const frame = fig.querySelector<HTMLElement>(".tk-ex-frame");
  const pre = fig.querySelector<HTMLElement>(".tk-ex-src");
  if (!frame || !pre) return;
  const src = here(pre.textContent ?? "");
  let block: FieldBlock;
  try {
    block = parseFieldBlock(src);
  } catch {
    return; // the build checks every block; one that does not parse stays as text
  }
  // A phone (a frame under 560 px) gets the example's portrait arrangement, at full size: every Tink
  // as wide as it asks or as the frame allows, so its words are drawn as the app draws them.
  const narrow = frame.clientWidth < NARROW && fig.dataset.layout !== "wide";
  const room = frame.clientWidth - 2 * PAD;
  const widthOf = narrow ? (c: BlockCard) => drawnWidth({ ...c, w: Math.min(c.phone?.w ?? c.w ?? 248, room) }) : drawnWidth;
  const title = fig.dataset.title || `Example ${++exampleNo}`;
  const { file } = blockToFieldFile(block, { title, widthOf, narrow });
  const { id, doc } = store.seedTrustedField(JSON.stringify(file), `docs-${++exampleNo}`);
  await store.reactToChange(id, { changedCardIds: doc.cards.map((c) => c.id), origin: "edit", cwd: "/" });

  const host = h("div", { class: "tk-ex-live" });
  const root = host.attachShadow({ mode: "open" });
  root.adoptedStyleSheets = [canvasSheet(), ...stillSheets];
  const view = h("div", { class: "tk-root" });
  const world = h("div", { id: "world" });
  const boxLayer = h("div", { id: "box-layer" });
  const wireLayer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wireLayer.id = "wire-layer";
  wireLayer.setAttribute("aria-hidden", "true");
  const inkLayer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  inkLayer.id = "ink-layer";
  inkLayer.setAttribute("aria-hidden", "true");
  const cardLayer = h("div", { id: "card-layer" });
  world.append(boxLayer, wireLayer, cardLayer, inkLayer);
  const pop = h("div", { id: "studio-popover", role: "dialog", "aria-label": "Change this Tink" });
  const ta = h("textarea", { id: "studio-textarea", "aria-label": "Tink text", "aria-describedby": "studio-hint", spellcheck: "false" }) as HTMLTextAreaElement;
  const hint = h("div", { id: "studio-hint", class: "studio-hint", "aria-live": "polite" });
  const foot = h("div", { class: "studio-footer" });
  const kbd = h("span", { class: "studio-kbd" }, "Changes run as you type · Esc closes");
  const acts = h("div", { class: "studio-actions" });
  const undoBtn = h("button", { type: "button", class: "btn" }, "Undo");
  const done = h("button", { type: "button", class: "btn primary" }, "Done");
  acts.append(undoBtn, done);
  foot.append(kbd, acts);
  pop.append(ta, hint, foot);
  view.append(world, pop);
  root.append(view);
  // The thought's background, as the app draws one: its colour, no dots, words that read on it.
  if (block.backdrop) {
    view.classList.add("has-backdrop");
    view.style.backgroundColor = block.backdrop;
    host.setAttribute("data-backdrop", isDarkBackdrop(block.backdrop) ? "dark" : "light");
  }
  const say = fig.querySelector<HTMLElement>(".tk-ex-say") ?? h("p");

  const live: Live = {
    fig, frame, host, root, view, world, boxLayer, wireLayer, inkLayer, cardLayer, pop, ta, hint, say,
    dom: useRetainedDom(), index: new ClientSpatialIndex(), heights: new Map(), block, src, field: id,
    snap: enrichWithRuntime(store, id), narrow, widthOf, editing: null, before: "", timer: null,
    handlers: null as unknown as RenderHandlers, fitted: null,
    grow: Math.max(1, Number(fig.dataset.grow) || 1), placed: new Map(), strokes: [],
  };
  live.handlers = handlersFor(live);
  all.push(live);

  // An example with a ground of its own is drawn in the theme that suits that ground, so the app's own
  // badges and labels read on it whatever the page's theme; one on the app's ground follows the page.
  const setTheme = () => host.setAttribute("data-theme", block.backdrop ? (isDarkBackdrop(block.backdrop) ? "dark" : "light") : theme());
  setTheme();
  frame.append(host);
  draw(live);
  pre.setAttribute("aria-hidden", "true");
  fig.classList.add("is-live");
  // A font or a picture can change a Tink's height after the first drawing.
  requestAnimationFrame(() => draw(live));

  ta.addEventListener("input", () => {
    if (live.timer !== null) clearTimeout(live.timer);
    live.timer = window.setTimeout(() => void commit(live), 140);
    hint.textContent = editorHint(ta.value, { harnesses: live.snap.harnesses, scope: scopeOf(live, live.editing), wiredIn: wiredInto(live, live.editing) }).text;
  });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || ((e.metaKey || e.ctrlKey) && e.key === "Enter")) {
      e.preventDefault();
      void close(live);
    }
  });
  done.addEventListener("click", () => void close(live));
  undoBtn.addEventListener("click", () => {
    ta.value = live.before;
    void commit(live);
  });
  cardLayer.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("button, a, input, textarea, select, label, summary, [data-stamp-card]")) return;
    const card = t.closest<HTMLElement>("[data-card-id]");
    if (card) open(live, card.dataset.cardId!);
  });
  cardLayer.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if ((e.key === "Enter" || e.key === " ") && t.matches("[data-card-id]")) {
      e.preventDefault();
      open(live, t.dataset.cardId!);
    }
  });
  root.addEventListener("click", (e) => {
    const stamp = (e.target as HTMLElement).closest<HTMLElement>("[data-stamp-card]");
    if (!stamp) return;
    e.stopPropagation();
    explainStamp(live, stamp.dataset.stampCard!);
  });
}

/** What the engine worked out the Tink sees (its meta), as the app's editor shows it. */
function scopeOf(l: Live, id: string | null) {
  const m = l.snap.doc.cards.find((c) => c.id === id)?.meta;
  return m?.scope ?? { mode: "none" as const, count: 0 };
}

function wiredInto(l: Live, id: string | null): number {
  return id ? l.snap.doc.wires.filter((w) => w.toId === id).length : 0;
}

function cardOf(l: Live, id: string): Card | undefined {
  return l.snap.doc.cards.find((c) => c.id === id);
}

function tell(l: Live, line: string): void {
  l.say.textContent = "";
  // A new node each time, so a screen reader reads the same sentence twice in a row.
  requestAnimationFrame(() => { l.say.textContent = line; });
}

/** Runs on your computer: what the app does there, in one line, never a made-up output. */
function computerLine(l: Live, id: string): string {
  const c = cardOf(l, id);
  const trust = l.snap.cardTrust[id];
  const who = c?.author?.startsWith("agent:") ? c.author.slice(6) : "An agent";
  if (trust === "proposal") return `This one runs on your computer, and only after a person adopts it: ${who} wrote it, so it does not run until someone presses Adopt.`;
  if (trust === "changed_since_adopted") return `This one runs on your computer. It changed after it was adopted, so it waits for Adopt again before it can run.`;
  return "This one runs on your computer, in Tinking there (your AI tool, or tinking web). Nothing runs it in this page.";
}

function explainStamp(l: Live, id: string): void {
  const c = cardOf(l, id);
  const p = l.snap.parsed[id];
  if (!c) return;
  if (p && runsOnComputer(p.kind, p)) return tell(l, computerLine(l, id));
  tell(l, stampInfo(c.status, c.author, c.lastError).sentence);
}

function handlersFor(l: Live): RenderHandlers {
  const after = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      tell(l, e instanceof Error ? e.message : String(e));
    }
    refresh(l);
  };
  const noop = () => {};
  return {
    resolveAssetUrl: () => null,
    onToggleTodo: (cardId, lineIndex) => void after(request("app_sync", { action: "toggle_todo", field: l.field, cardId, lineIndex })),
    onAdoptCard: (card) => {
      void after(request("app_adopt_and_arm", { action: "adopt_card", field: l.field, cardId: card.id, expectedText: card.text }));
      tell(l, "Adopted. In the app, this is the press that lets it run.");
    },
    onAnswerAsk: (cardId, answer, typed) =>
      void after(request("app_adopt_and_arm", typed ? { action: "answer_ask", field: l.field, cardId, text: answer } : { action: "answer_ask", field: l.field, cardId, answer })),
    onSendAgentCard: (card) => tell(l, computerLine(l, card.id)),
    onToggleResultExpand: noop,
    onFocusTermSubmit: (card) => tell(l, computerLine(l, card.id)),
    onSetBox: noop,
    onSelectWire: (wireId) => {
      const w = l.snap.doc.wires.find((x) => x.id === wireId);
      const t = l.snap.wireTrust[wireId];
      if (w && (t === "unarmed" || t === "disarmed_by_change")) {
        void after(request("app_adopt_and_arm", { action: "arm_wire", field: l.field, wireId }));
        tell(l, "Wire adopted: it carries results now.");
      } else if (w) tell(l, `A ${w.kind} wire${w.label ? ` (${w.label})` : ""}.`);
    },
    onOpenLink: (url) => window.open(url, "_blank", "noopener"),
    onOpenLightbox: noop,
    onOpenDocPreview: noop,
    onMediaLayoutChange: () => draw(l),
    onCancelCard: noop,
    onRunCard: (cardId) => {
      const p = l.snap.parsed[cardId];
      if (p && runsOnComputer(p.kind, p)) return tell(l, computerLine(l, cardId));
      void after(request("app_run_ui", { field: l.field, targetId: cardId }));
    },
    onResetSession: noop,
    onFollowUp: (cardId) => tell(l, computerLine(l, cardId)),
    onAgentSpecChange: noop,
    onChatSend: (cardId) => tell(l, computerLine(l, cardId)),
    onChatDropCard: noop,
    onChatClear: noop,
    onChatFocus: noop,
    onChatDraftChange: noop,
    onChatEditTitle: noop,
  };
}

function refresh(l: Live): void {
  l.snap = enrichWithRuntime(store, l.field);
  draw(l);
}

/** Lays the Tinks out by their drawn sizes (as the build did by guesses) and draws the example to fit its frame. */
function draw(l: Live): void {
  useRetainedDom(l.dom);
  const snap = l.snap;
  // First pass where nothing is measured yet: draw, then measure, then place.
  const state = (): RenderState => ({
    snapshot: snap, zoom: 1, selectedCardIds: new Set(), selectedBoxId: null, selectedWireId: null,
    focusedCardId: l.editing, dropTargetBoxId: null, wireTargetCardId: null, fileDropCardId: null,
    expandedResultIds: new Set(), canMessage: false, draftWire: null, measuredCardHeights: l.heights,
    chatDrafts: new Map(), spatialIndex: l.index,
  });
  l.index.rebuild(snap.doc, l.heights);
  renderCards(l.cardLayer, state(), l.handlers);
  for (const c of snap.doc.cards) {
    const el = getMountedCardEl(c.id);
    if (!el) continue;
    if (el.offsetHeight > 0) l.heights.set(c.id, el.offsetHeight);
    el.tabIndex = 0;
    el.classList.toggle("tk-editing", l.editing === c.id);
    const p = snap.parsed[c.id];
    if (p && runsOnComputer(p.kind, p) && !el.querySelector(".tk-here")) {
      el.append(h("p", { class: "tk-here" }, "This one runs on your computer."));
      if (el.offsetHeight > 0) l.heights.set(c.id, el.offsetHeight);
    }
  }
  const lay = layoutBlock(l.block, (b) => {
    const card = snap.doc.cards.find((c) => c.id === b.name);
    const el = getMountedCardEl(b.name);
    return { w: el?.offsetWidth || (card ? l.widthOf(b) : 248), h: l.heights.get(b.name) || 98 };
  }, l.narrow);
  for (const c of snap.doc.cards) {
    const p = lay.cards.get(c.id);
    if (!p) continue;
    c.x = p.x;
    c.y = p.y;
    const el = getMountedCardEl(c.id);
    if (el) {
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
    }
  }
  for (const b of snap.doc.boxes) {
    const r = lay.boxes.get(b.id);
    if (r) Object.assign(b, r);
  }
  l.placed = new Map([...lay.cards].map(([k, v]) => [k, { x: v.x, y: v.y, w: v.w, h: v.h }]));
  l.strokes = inkStrokes(l.block, (n) => l.placed.get(n));
  l.index.rebuild(snap.doc, l.heights);
  renderBoxes(l.boxLayer, state(), l.handlers);
  renderWires(l.wireLayer, state(), l.handlers);
  renderFieldInkLayer(l.inkLayer, l.strokes);
  // Fit: the world in world units, scaled down to the frame (up only as far as `grow` allows), centred.
  // Drawings reach past the Tinks they are drawn round: the world is what holds them both.
  const inkX = l.strokes.flatMap((s) => s.pts.filter((_, i) => i % 2 === 0));
  const inkY = l.strokes.flatMap((s) => s.pts.filter((_, i) => i % 2 === 1));
  const pad = l.grow > 1 ? 40 : PAD;
  const minX = Math.min(lay.minX, ...inkX.map((x) => x - 6)), minY = Math.min(lay.minY, ...inkY.map((y) => y - 6));
  const w = Math.max(lay.minX + lay.width, ...inkX.map((x) => x + 6)) - minX, hgt = Math.max(lay.minY + lay.height, ...inkY.map((y) => y + 6)) - minY;
  const fw = l.frame.clientWidth;
  // It fits the frame's width (a phone's portrait arrangement already does, at full size).
  const fitW = (fw - 2 * pad) / Math.max(1, w);
  const fit = Math.min(1, fitW);
  const need = Math.max(150, Math.ceil(hgt * fit + 2 * pad));
  // The frame takes the height the example needs, now its Tinks are measured (the build's still had
  // the same; a font or a picture can change it). While the reader edits, the editor decides. When the
  // frame is above the window, the page is kept still under the reader.
  if (l.grow === 1 && !l.editing && Math.abs(need - l.frame.clientHeight) > 2) {
    const fr = l.frame.getBoundingClientRect();
    const was = l.frame.clientHeight;
    l.frame.style.height = `${need}px`;
    if (fr.bottom < 0) window.scrollBy(0, need - was);
  }
  l.fitted = true;
  const fh = l.frame.clientHeight;
  const s = Math.min(l.grow, fitW, (fh - 2 * pad) / Math.max(1, hgt));
  const ox = (fw - w * s) / 2 - minX * s, oy = l.grow > 1 ? (fh - hgt * s) / 2 - minY * s : pad - minY * s;
  l.world.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
  const vx = minX - 40, vy = minY - 40, vw = w + 80, vh = hgt + 80;
  for (const svg of [l.wireLayer, l.inkLayer]) {
    svg.setAttribute("viewBox", `${vx} ${vy} ${vw} ${vh}`);
    Object.assign(svg.style, { left: `${vx}px`, top: `${vy}px`, width: `${vw}px`, height: `${vh}px` });
  }
  l.world.dataset.scale = String(s);
  if (l.editing) place(l);
}

function open(l: Live, id: string): void {
  const c = cardOf(l, id);
  if (!c) return;
  if (l.editing && l.editing !== id) void close(l, false);
  l.editing = id;
  l.before = c.text;
  l.ta.value = c.text;
  l.hint.textContent = editorHint(c.text, { harnesses: l.snap.harnesses, scope: scopeOf(l, id), wiredIn: wiredInto(l, id) }).text;
  l.pop.classList.add("open");
  draw(l);
  l.ta.focus();
  l.ta.setSelectionRange(c.text.length, c.text.length);
}

/** The editor sits under the Tink it changes, inside the frame. */
function place(l: Live): void {
  const el = l.editing ? getMountedCardEl(l.editing) : null;
  if (!el) return;
  const vr = l.view.getBoundingClientRect(), cr = el.getBoundingClientRect();
  const pw = Math.min(350, vr.width - 16);
  l.pop.style.width = `${pw}px`;
  const left = Math.max(8, Math.min(cr.left - vr.left, vr.width - pw - 8));
  const below = cr.bottom - vr.top + 8;
  const ph = l.pop.offsetHeight || 200;
  // Under the Tink; the frame grows to hold the editor (the reader asked for it, so nothing moves unasked).
  if (below + ph + 8 > l.frame.clientHeight) l.frame.style.height = `${Math.ceil(below + ph + 8)}px`;
  l.pop.style.left = `${left}px`;
  l.pop.style.top = `${below}px`;
}

async function commit(l: Live): Promise<void> {
  const id = l.editing;
  if (!id) return;
  if (l.timer !== null) {
    clearTimeout(l.timer);
    l.timer = null;
  }
  const c = cardOf(l, id);
  if (!c || c.text === l.ta.value) return;
  try {
    await request("app_sync", { action: "put_card", field: l.field, card: { id, text: l.ta.value } });
  } catch (e) {
    tell(l, e instanceof Error ? e.message : String(e));
  }
  refresh(l);
}

async function close(l: Live, focusCard = true): Promise<void> {
  const id = l.editing;
  await commit(l);
  l.editing = null;
  l.pop.classList.remove("open");
  l.fitted = false;
  draw(l);
  if (focusCard && id) getMountedCardEl(id)?.focus();
}

/** Puts every example back as the page wrote it. */
export async function reset(fig: HTMLElement): Promise<void> {
  const l = all.find((x) => x.fig === fig);
  if (!l) return;
  l.editing = null;
  l.pop.classList.remove("open");
  const { file } = blockToFieldFile(l.block, { title: "reset", widthOf: l.widthOf, narrow: l.narrow });
  const { id, doc } = store.seedTrustedField(JSON.stringify(file), `docs-${++exampleNo}`);
  await store.reactToChange(id, { changedCardIds: doc.cards.map((c) => c.id), origin: "edit", cwd: "/" });
  l.field = id;
  l.cardLayer.replaceChildren();
  l.boxLayer.replaceChildren();
  l.wireLayer.replaceChildren();
  l.dom = useRetainedDom();
  refresh(l);
  tell(l, "Back as the page wrote it.");
}

/** The example as it stands now, as a Field file (for Make it yours): changes and all, placed as it was drawn. */
export function currentFile(fig: HTMLElement): string | null {
  const l = all.find((x) => x.fig === fig);
  if (!l) return null;
  const doc = store.loadReadOnly(l.field);
  const at = (id: string) => l.placed.get(id);
  return JSON.stringify({
    ...doc,
    title: l.block.title ?? doc.title,
    cards: doc.cards.map((c) => ({ ...c, ...(at(c.id) ? { x: at(c.id)!.x, y: at(c.id)!.y, h: at(c.id)!.h } : {}), status: "idle", lastOutput: null, lastRunAt: null, lastError: null })),
    boxes: l.snap.doc.boxes.map((b) => ({ ...b })),
    ...(l.block.backdrop ? { backdrop: { color: l.block.backdrop } } : {}),
    ...(l.strokes.length ? { strokes: l.strokes } : {}),
  });
}

// The theme follows the site's toggle and the system.
new MutationObserver(() => { for (const l of all) if (!l.block.backdrop) l.host.setAttribute("data-theme", theme()); })
  .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { for (const l of all) if (!l.block.backdrop) l.host.setAttribute("data-theme", theme()); });
addEventListener("resize", () => { for (const l of all) draw(l); });
