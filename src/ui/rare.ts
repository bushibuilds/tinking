// The page's rare parts: what few people use, or use late. The Keys sheet (`?`, More › Keyboard shortcuts, "All keys" at
// the foot of a Tink's menu), a thought's menu and its Background, Add Apple Notes, the pickers (Re-tink here, Re-tink
// into, Portal to), the Style sheet's rows, drawing's toolbar, a running Tink's popovers, the voice recorder, and the
// readers of a sound's bars and of an Office file. The site's page carries them; the app's page (dist/canvas.html) does
// not: scripts/build.mjs swaps this module for a stand-in there and builds it as dist/rare.js, which the page asks its
// own server for the first time one is needed (or a hand is on its way to its control), as glb.js. Their CSS stays in
// the page. Each takes what it needs of the page as an argument (app.ts).
import { buildAppleNoteCardText, htmlToAppleNoteMarkdown, parseIcloudNoteUrl, type AppleNoteFull, type AppleNoteSummary } from "../engine/apple-notes-format.js";
import type { FieldBackdrop } from "../types.js";
import { clearable, h } from "./kit.js";

export { VoiceNoteRecorder, computeAudioWaveform } from "./rich-cards.js";
export { extractOfficePagesFromZip } from "./wave3-cards.js";
export { pickThought, retinkWall } from "./pickers.js";
export { thoughtMenu } from "./thought-menu.js";
export { receiptPop, scopePop, stampPop } from "./card-pops.js";
import { drawStyle as _drawStyle } from "./style-sheet.js";
import { sketchBar as _sketchBar } from "./sketch-bar.js";
export const drawStyle: typeof _drawStyle = (...a) => (css(), _drawStyle(...a));
export const sketchBar: typeof _sketchBar = (...a) => (css(), _sketchBar(...a));
export {
  BLUEPRINTS_STORAGE_KEY,
  STARTER_BLUEPRINTS,
  blueprintBounds,
  deleteUserBlueprint,
  downloadBlueprintJson,
  extractBlueprintFromSelection,
  findOpenBlueprintSpot,
  handleDroppedBlueprintText,
  instantiateBlueprint,
  loadSavedBlueprints,
  openBlueprintsSheet,
  openSaveBlueprintDialog,
  parseBlueprintJson,
  sanitizeBlueprintCardText,
  saveUserBlueprint,
  slugifyBlueprintFilename,
  stampBlueprint,
  type BlueprintsHost,
  type InstantiatedBlueprint,
  type TinkingBlueprintV1,
} from "./blueprints.js";
export {
  buildPresentationItems,
  cardPresentTitle,
  formatPresentationMarkdown,
  openPresentMode,
  presentKindPill,
  type PresentModeOptions,
  type PresentScope,
  type PresentViewMode,
  type PresentWireLink,
  type PresentationBuildOptions,
  type PresentationDocInput,
  type PresentationItem,
} from "./present.js";
export {
  mountVoiceControl,
  tapVoice,
  feedVoiceTurn,
  isVoiceOn,
  getVoiceLang,
  openVoiceSettings,
} from "./voice-mode.js";

const CSS = `dialog.fw-dialog.shortcuts{width:min(780px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 32px);margin:16px auto auto;overflow:auto;padding:18px 22px}
.keys-top{display:grid;grid-template-columns:1fr 1fr;column-gap:28px;padding:8px 14px;margin:10px 0 14px;border-radius:12px;background:var(--chrome-hover)}
.keys-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:4px 24px}
.keys-g h3{grid-column:1/-1;margin:6px 0 4px;font:500 11px var(--font-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}
.keys-r{display:flex;align-items:center;gap:10px;min-height:28px;font:500 12.5px var(--font-mono);color:var(--ink-soft)}
.keys-top .keys-r{min-height:38px;font-size:14px;color:var(--ink)}
.keys-r kbd{margin-left:auto;white-space:nowrap;font:500 11px var(--font-mono);color:var(--text-primary);background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px}
@media (max-width:560px){.keys-top{grid-template-columns:1fr}dialog.fw-dialog.shortcuts{padding:14px 16px}}
.menu-note{font:500 12px var(--font-mono);color:var(--text-muted)}
.menu-backdrop{display:flex;flex-direction:column;gap:6px;padding:6px 10px 8px}
#style-sheet{position:fixed;z-index:96;width:320px;max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px - var(--st) - var(--sb));overflow-y:auto;overscroll-behavior:contain;padding:8px 10px 10px;display:flex;flex-direction:column;gap:4px;color:var(--ink)}
#style-sheet.sheet{left:0;right:0;bottom:0;width:auto;max-width:none;max-height:min(68dvh,calc(var(--vvh,100dvh) - 48px));border-radius:20px 20px 0 0;padding:8px max(10px,var(--sr)) calc(10px + var(--sb)) max(10px,var(--sl))}
#style-sheet .ts-row{display:flex;align-items:flex-start;gap:4px}
#style-sheet .menu-seg-label{flex:0 0 52px;padding-top:8px;font-size:11px}
#style-sheet .ts-opts{display:flex;flex-wrap:wrap;gap:2px;flex:1;min-width:0}
#style-sheet .dialog-head{padding:2px 0 6px 2px}
#style-sheet .ts-btn:not(.swatch,.ts-sw){min-height:32px;padding:0 8px;border:0;border-radius:999px;background:none;color:var(--ink);font:500 12.5px var(--font-mono);cursor:pointer}
#style-sheet .ts-btn:not(.swatch,.ts-sw)[aria-pressed="true"]{background:var(--ink);color:var(--void)}
#style-sheet :is(.ts-sw,.swatch){width:44px;height:44px;padding:0;border:6px solid transparent;border-radius:50%;background-clip:padding-box;box-shadow:inset 0 0 0 1px var(--rule)}
#style-sheet .ts-sw{background-color:var(--sw)}
html:not(.phone) #style-sheet :is(.ts-sw,.swatch){width:38px;height:38px;border-width:5px}
#style-sheet :is(.ts-sw,.swatch)[aria-pressed="true"]{box-shadow:inset 0 0 0 3px var(--accent)}
#style-sheet .ts-color{width:32px;height:32px;margin:6px}
#style-sheet .ts-link{height:36px}
html.phone #style-sheet .ts-btn:not(.swatch,.ts-sw){min-height:44px;min-width:44px}
html.phone #style-sheet .ts-color{width:36px;height:36px;margin:4px}
#sketch-toolbar{position:fixed;top:calc(56px + var(--st));left:50%;transform:translateX(-50%);z-index:56;display:none;align-items:center;gap:7px;padding:6px 10px;border-radius:999px;background:var(--chrome-bg);border:1px solid var(--chrome-border);backdrop-filter:blur(12px);max-width:calc(100vw - 16px - var(--sl) - var(--sr));flex-wrap:wrap;justify-content:center}
#sketch-toolbar.open{display:flex}
.fw-sketch-colors,.fw-sketch-tools{display:flex;align-items:center;gap:4px}
.fw-sketch-swatch{width:19px;height:19px;border-radius:50%;border:2px solid rgba(0,0,0,0.2);cursor:pointer;padding:0;transition:transform 0.1s ease}
:root[data-theme="dark"] .fw-sketch-swatch{border-color:rgba(255,255,255,0.28)}
.fw-sketch-swatch[data-ink="#1e1e1c"]{background:#1e1e1c}
:root[data-theme="dark"] .fw-sketch-swatch[data-ink="#1e1e1c"]{background:#f2f1ec}
.fw-sketch-swatch.active{outline:2px solid var(--accent);outline-offset:1.5px;transform:scale(1.12)}
.fw-sketch-btn{border:1px solid var(--border-strong);background:var(--bg-surface);color:var(--text-primary);border-radius:999px;padding:3px 9px;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer}
.fw-sketch-btn.active{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-text)}
.fw-sketch-btn.done{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.fw-anote-picker-status{font-size:11.5px;color:var(--text-muted)}
/* local app only */
.fw-anote-picker-list{max-height:190px;overflow-y:auto;border:1px solid var(--border-subtle);border-radius:8px;background:var(--bg-surface);display:flex;flex-direction:column}
.fw-anote-picker-row{display:flex;align-items:center;gap:8px;padding:6px 9px;border-bottom:1px solid var(--border-subtle)}
.fw-anote-picker-row:last-child{border-bottom:0}
.fw-anote-picker-title{flex:1;min-width:0;font-size:12.5px;font-weight:600;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fw-anote-picker-date{font-family:var(--font-mono);font-size:10.5px;color:var(--text-muted);flex-shrink:0}
/* end local app only */
.fw-anote-paste-area{font-family:var(--font-mono);font-size:12px;line-height:1.45;resize:vertical}
.fw-browser-reader{position:relative;flex:1;width:100%;height:100%;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:var(--bg-surface);color:var(--text-primary);display:flex;flex-direction:column}
.fw-browser-reader-bar{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;background:var(--bg-subtle);border-bottom:1px solid var(--border-subtle);font:600 11px/1.25 var(--font-mono);color:var(--text-secondary)}
.fw-browser-reader-badge{padding:2px 7px;border-radius:999px;background:var(--accent-soft);color:var(--accent-text);flex-shrink:0}
.fw-browser-reader-note{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fw-browser-reader-open{border:1px solid var(--border-strong);background:var(--bg-surface);color:var(--text-primary);border-radius:999px;padding:3px 9px;font:600 11px/1.1 var(--font-mono);cursor:pointer;flex-shrink:0}
.fw-browser-reader-open:hover{background:var(--accent);color:var(--on-accent);border-color:transparent}
.fw-browser-reader-shot-wrap{width:100%;background:var(--bg-subtle);border-bottom:1px solid var(--border-subtle);max-height:240px;overflow:hidden;cursor:pointer}
.fw-browser-reader-shot-wrap.expanded{max-height:none}
.fw-browser-reader-shot{display:block;width:100%;height:auto;object-fit:cover;object-position:top center}
.fw-browser-reader-body{padding:14px 16px 20px;display:flex;flex-direction:column;gap:10px;font-size:13.5px;line-height:1.55}
.fw-browser-reader-title{margin:0;font-size:17px;line-height:1.25;font-weight:750;color:var(--text-primary)}
.fw-browser-reader-desc{margin:0;padding:8px 10px;border-left:3px solid var(--accent);background:var(--bg-subtle);border-radius:0 6px 6px 0;color:var(--text-secondary);font-size:13px}
.fw-browser-reader-h{margin:4px 0 0;font-size:13.5px;font-weight:700;color:var(--text-primary)}
.fw-browser-reader-p{margin:0;color:var(--text-primary);word-break:break-word}
.fw-browser-reader-links-h{margin:6px 0 2px;font:700 10.5px/1.2 var(--font-mono);text-transform:uppercase;letter-spacing:.05em;color:var(--text-muted)}
.fw-browser-reader-links{display:flex;flex-wrap:wrap;gap:6px}
.fw-browser-reader-link{border:1px solid var(--border-strong);background:var(--bg-subtle);color:var(--text-primary);border-radius:8px;padding:5px 10px;font:500 12px/1.25 var(--font-sans);cursor:pointer;text-align:left;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fw-browser-reader-link:hover{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-text)}`;
const css = () => document.getElementById("rare-css") || document.head.append(h("style", { id: "rare-css", text: CSS }));

/** The sheet, opened once at a time. `mod` is ⌘ on a Mac and Ctrl elsewhere; `site` is tinking.app. */
export function openKeys(mod: string, site: boolean): void {
  if (document.querySelector("dialog.shortcuts")) return;
  const prev = document.activeElement as HTMLElement | null;
  css();
  const r = (what: string, keys: string) => h("div", { class: "keys-r" }, h("span", { text: what }), h("kbd", { text: keys }));
  const g = (title: string, rows: Array<[string, string]>, cls = "keys-g") => h("div", { class: cls }, h("h3", { text: title }), ...rows.map(([a, b]) => r(a, b)));
  const done = h("button", { type: "button", class: "btn", text: "Done" });
  const dlg = h("dialog", { class: "fw-dialog shortcuts", "aria-labelledby": "keys-t" },
    h("div", { class: "dialog-head" }, h("span", { id: "keys-t", text: "Keyboard shortcuts" }), done),
    g("A selected Tink", [
      ["Re-tink", "R"], ["Go deeper", "G"],
      ["Wire it to another", "W"], ["Style", "S"],
      ["Copy its link", `${mod} C`], ["Its menu", "Shift F10"],
      ["Edit the selected Tink", "Enter"], ["Duplicate", `${mod} D`],
    ], "keys-g keys-top"),
    h("div", { class: "keys-cols" },
      g("Make", [
        ["New Tink", "N"], ["New Tink there", "Double-click"], ["Re-tink a Tink here", "P"], ["New chat", "C"],
        ["Draw freehand", "D"], ["New box", "B"], ["Blueprints & recipes", "Shift B"], ["Commands in a Tink", "/ on the first line"],
        ["Save the Tink you are editing", `${mod} Enter`], ["Close without losing the draft", "Esc"],
      ]),
      g("Find and move", [
        ["Search this thought and your others", `${mod} K or /`], ["Add a Tink to the selection", "Shift click"], ["Select an area", "Shift drag"],
        ["Connect Tinks", "W"], ["Fit everything in view", "F"], ["Pan around", "Space + drag"],
        ["Zoom in, out, 100%", `${mod} + / ${mod} − / ${mod} 0`], ["Move a selected drawing, or a Tink being placed", "Arrows (Shift: further)"],
        ["Present", "Shift P"],
      ]),
      g("Fix", [
        ["Undo", `${mod} Z`], ["Redo", mod === "⌘" ? "⌘ Shift Z" : "Ctrl Shift Z or Ctrl Y"], ["Delete the selection", "Delete"],
        ["Lock or unlock the selected Tink", "L"], ["Tidy spacing", "Shift T"], ["Lay everything out again", "Shift Alt T"],
        ["A selected wire, pressed again: its settings", "Click"], ["Reverse the selected wire", "R"], [site ? "The menu, or leave a terminal" : "Leave a terminal", `${mod} .`], ["These shortcuts", "?"],
      ]),
    ));
  done.addEventListener("click", () => dlg.close());
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  dlg.addEventListener("close", () => { dlg.remove(); prev?.focus?.(); });
  document.body.append(dlg);
  dlg.showModal();
  done.focus();
}

/** What the Background sheet reads and does, from the app. */
export interface Backdrops {
  now(): FieldBackdrop | undefined;
  set(b: string | FieldBackdrop | null): void;
  pick(onDone?: () => void): void;
  list: ReadonlyArray<{ color: string; label: string }>;
  /** A GIF kept still for reduced motion. */
  still(id: string | undefined): boolean;
}

/** A thought's Background: its colours, any colour, and a picture shown Fill, Fit, Framed or Tiled. */
export function backdropRow(b: Backdrops, onDone?: () => void): HTMLElement {
  css();
  const bd = b.now();
  const current = bd?.color ?? "";
  const hasImg = Boolean(bd?.assetId);
  // Its sheet's ‹ Background row names it: no second heading over the colours.
  const row = h("div", { class: "menu-backdrop", role: "group", "aria-label": "Background of this thought" });
  const swatches = h("div", { class: "backdrop-swatches" });
  const press = (el: HTMLElement) => swatches.querySelectorAll(".backdrop-swatch").forEach((x) => x.setAttribute("aria-pressed", String(x === el)));
  const none = h("button", { type: "button", class: "backdrop-swatch is-default", title: "Default", "aria-label": "Default backdrop", "aria-pressed": String(!current && !hasImg) });
  none.addEventListener("click", () => { b.set(null); press(none); syncImgActions(); });
  swatches.append(none);
  for (const x of b.list) {
    const sw = h("button", { type: "button", class: "backdrop-swatch", title: x.label, "aria-label": `${x.label} backdrop`, "aria-pressed": String(!hasImg && current === x.color) });
    sw.style.background = x.color;
    sw.addEventListener("click", () => { b.set(x.color); press(sw); syncImgActions(); });
    swatches.append(sw);
  }
  const custom = h("input", { type: "color", class: "backdrop-custom", title: "Any solid colour", "aria-label": "Any solid colour", value: current || "#ebe6da" }) as HTMLInputElement;
  custom.addEventListener("input", () => { b.set(custom.value); press(custom); syncImgActions(); });
  swatches.append(custom);

  const actions = h("div", { class: "backdrop-actions" });
  const syncImgActions = () => {
    actions.replaceChildren();
    const curBd = b.now();
    const up = h("button", { type: "button", class: "seg-btn", text: curBd?.assetId ? "Change image…" : "Upload image…" });
    up.addEventListener("click", () => b.pick(onDone));
    actions.append(up);
    if (curBd?.assetId) {
      const clr = h("button", { type: "button", class: "seg-btn", text: "Clear image" });
      clr.addEventListener("click", () => {
        b.set(null);
        press(none);
        syncImgActions();
      });
      actions.append(clr);
      // How the picture is shown: Fill (cover), Fit, Framed, Tiled.
      const fits = h("div", { class: "menu-seg", role: "group", "aria-label": "Show the picture" });
      for (const [f, label] of [["cover", "Fill"], ["contain", "Fit"], ["framed", "Framed"], ["tiled", "Tiled"]] as const) {
        const x = h("button", { type: "button", class: "seg-btn", text: label, "aria-pressed": String((curBd.fit ?? "cover") === f) });
        x.addEventListener("click", () => {
          b.set({ color: curBd.color, assetId: curBd.assetId, fit: f });
          syncImgActions();
        });
        fits.append(x);
      }
      actions.append(fits);
      if (b.still(curBd.assetId)) actions.append(h("p", { class: "menu-note", text: "Animated backgrounds stay still while your device asks for less motion." }));
    }
  };
  syncImgActions();
  row.append(swatches, actions);
  return row;
}

/** What Apple Notes needs from the app: its server, where a new Tink goes, and its words. */
export interface AppleApi {
  /** An action on this thought (the field is the app's). */
  call(o: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Puts a Tink; resolves to its id (the new one's, when it had none). */
  put(card: Record<string, unknown>): Promise<string | undefined>;
  unfurl(url: string, cardId: string): void;
  spot(w: number, h: number): { x: number; y: number };
  toast(s: string): void;
  err(e: unknown): string;
  /** The local app, which can read the Mac's notes. */
  local: boolean;
  url(raw: string): string;
  /** The dialog it was opened from goes. */
  away(): void;
}


/** A Tink written as /notes <title>: filled from the Mac's note of that name, when there is one. */
export async function hydrateAppleNote(a: AppleApi, cardId: string, query: string): Promise<void> {
  try {
    const reply = await a.call({ action: "get_apple_note", query });
    const note = (reply?.note as AppleNoteFull | null | undefined) ?? null;
    if (!note) return;
    const meta = {
      title: note.title,
      folder: note.folder,
      modifiedAt: note.modifiedAt,
      noteId: note.id,
    };
    const nextText = buildAppleNoteCardText(meta, note.markdown);
    await a.put({ id: cardId, text: nextText, meta: { appleNote: meta } });
    a.toast(`Imported Apple Note "${note.title}"`);
  } catch {
    // keep typed note title as-is if macOS Notes is unavailable
  }
}

async function placeImportedAppleNote(
  a: AppleApi,
  note: { title: string; markdown: string; folder?: string; modifiedAt?: string; id?: string },
  editCardId?: string | null,
  spot?: { x: number; y: number },
): Promise<void> {
  const meta = {
    title: note.title || "Apple Note",
    ...(note.folder ? { folder: note.folder } : {}),
    ...(note.modifiedAt ? { modifiedAt: note.modifiedAt } : {}),
    ...(note.id ? { noteId: note.id } : {}),
  };
  const cardText = buildAppleNoteCardText(meta, note.markdown);
  const pos = spot ?? a.spot(340, 220);
  await a.put(editCardId
    ? { id: editCardId, text: cardText, meta: { appleNote: meta } }
    : { text: cardText, x: pos.x, y: pos.y, w: 340, h: 200, color: "paper", meta: { appleNote: meta } });
}


/** Add Apple Notes: the Mac's notes to pick from (the local app), or pasted notes and iCloud links. */
export function openAppleNotes(a: AppleApi, editCardId: string | null = null, spotOpt?: { x: number; y: number }): void {
  const prev = document.activeElement as HTMLElement | null;
  a.away();
  css();
  document.getElementById("apple-notes-dialog")?.remove();

  const dlg = document.createElement("dialog");
  dlg.id = "apple-notes-dialog";
  dlg.className = "fw-dialog";
  dlg.setAttribute("aria-labelledby", "apple-notes-t");

  const selectedIds = new Set<string>();
  let searchTimer: number | null = null;

  const closeBtn = h("button", { type: "button", class: "btn", "aria-label": "Close Apple Notes dialog", text: "✕" });
  closeBtn.addEventListener("click", () => dlg.close());
  const head = h("div", { class: "dialog-head" }, h("span", { id: "apple-notes-t", text: "Add Apple Notes" }), closeBtn);

  const searchInput = h("input", {
    type: "search",
    class: "dialog-input",
    placeholder: "Search your macOS Apple Notes by title…",
    "aria-label": "Search Apple Notes",
  }) as HTMLInputElement;

  const statusLine = h("div", {
    class: "fw-anote-picker-status",
    text: "Loading your Apple Notes…",
  });
  const listWrap = h("div", { class: "fw-anote-picker-list" });
  const importSelBtn = h("button", {
    type: "button",
    class: "btn primary hidden",
    text: "Import selected",
  }) as HTMLButtonElement;

  const updateSelBtn = () => {
    if (selectedIds.size > 0) {
      importSelBtn.classList.remove("hidden");
      importSelBtn.textContent = `Import ${selectedIds.size} selected note${selectedIds.size === 1 ? "" : "s"}`;
    } else {
      importSelBtn.classList.add("hidden");
    }
  };

  const importOneById = async (noteId: string, targetEditId?: string | null, offsetIdx = 0) => {
    const reply = await a.call({ action: "get_apple_note", query: noteId });
    const full = (reply?.note as AppleNoteFull | null | undefined) ?? null;
    if (!full) {
      a.toast("Could not read that Apple Note");
      return false;
    }
    const baseSpot = spotOpt ?? a.spot(340, 220);
    const spot = offsetIdx === 0 ? baseSpot : { x: baseSpot.x + (offsetIdx % 3) * 364, y: baseSpot.y + Math.floor(offsetIdx / 3) * 250 };
    await placeImportedAppleNote(a, full, offsetIdx === 0 ? targetEditId : null, spot);
    return true;
  };

  importSelBtn.addEventListener("click", () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    importSelBtn.disabled = true;
    importSelBtn.textContent = "Importing…";
    void (async () => {
      let okCount = 0;
      for (let i = 0; i < ids.length; i++) {
        if (await importOneById(ids[i]!, i === 0 ? editCardId : null, i)) okCount++;
      }
      dlg.close();
      if (okCount > 0) a.toast(`Added ${okCount} Apple Note${okCount === 1 ? "" : "s"} here`);
    })();
  });

  const loadList = async (q: string) => {
    // Only the local app can read the Mac's notes; the site build (always "browser") leaves the list out.
    if (!a.local) {
      localSection.hidden = true;
      return;
    }
    statusLine.textContent = q ? `Searching Apple Notes for "${q}"…` : "Reading Apple Notes…";
    try {
      const reply = await a.call({ action: "list_apple_notes", query: q, limit: 40 });
      const supported = Boolean(reply?.supported);
      const notes = Array.isArray(reply?.notes) ? (reply.notes as AppleNoteSummary[]) : [];
      const errMsg = typeof reply?.error === "string" ? reply.error : "";
      listWrap.replaceChildren();
      if (!supported) {
        statusLine.textContent = errMsg || "Paste copied Apple Notes text or an iCloud Note link below.";
        listWrap.classList.add("hidden");
        searchInput.classList.add("hidden");
        return;
      }
      if (errMsg) {
        statusLine.textContent = errMsg;
        listWrap.classList.add("hidden");
        return;
      }
      listWrap.classList.remove("hidden");
      statusLine.textContent =
        notes.length === 0
          ? q
            ? `No Apple Notes matched "${q}".`
            : "No notes found in Apple Notes."
          : `${notes.length} recent Apple Note${notes.length === 1 ? "" : "s"} — click + Add or select several`;
      for (const n of notes) {
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.setAttribute("aria-label", `Select ${n.title}`);
        cb.checked = selectedIds.has(n.id);
        cb.addEventListener("change", () => {
          if (cb.checked) selectedIds.add(n.id);
          else selectedIds.delete(n.id);
          updateSelBtn();
        });
        const dateLabel = n.modifiedAt
          ? new Date(n.modifiedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
          : "";
        const addBtn = h("button", {
          type: "button",
          class: "mini-btn",
          text: "+ Add",
        }) as HTMLButtonElement;
        addBtn.addEventListener("click", () => {
          addBtn.disabled = true;
          addBtn.textContent = "Adding…";
          void importOneById(n.id, editCardId, 0).then((ok) => {
            if (ok) {
              dlg.close();
              a.toast(`Added "${n.title}" from Apple Notes`);
            } else {
              addBtn.disabled = false;
              addBtn.textContent = "+ Add";
            }
          });
        });
        const row = h(
          "div",
          { class: "fw-anote-picker-row" },
          cb,
          h("span", { class: "fw-anote-picker-title", title: n.title, text: n.title }),
          h("span", { class: "fw-anote-picker-date", text: dateLabel }),
          addBtn,
        );
        listWrap.appendChild(row);
      }
    } catch (err) {
      statusLine.textContent = `Could not query Apple Notes (${a.err(err)}). Paste below instead.`;
      listWrap.classList.add("hidden");
    }
  };

  searchInput.addEventListener("input", () => {
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void loadList(searchInput.value.trim()), 160);
  });

  const pasteTitle = h("input", {
    type: "text",
    class: "dialog-input",
    placeholder: "Note title (optional)",
    "aria-label": "Apple Note title",
  }) as HTMLInputElement;

  const pasteArea = h("textarea", {
    class: "dialog-input fw-anote-paste-area",
    rows: "5",
    placeholder: "Apple Note text or icloud.com/notes link",
    "aria-label": "Paste Apple Note content or iCloud Note link",
  }) as HTMLTextAreaElement;

  pasteArea.addEventListener("paste", (ev) => {
    const html = ev.clipboardData?.getData("text/html") || "";
    const plain = (ev.clipboardData?.getData("text/plain") || "").trim();
    if (!html || parseIcloudNoteUrl(plain)) return;
    if (/<(?:h[1-6]|ul|ol|li|table|b|strong|i|em|input)\b/i.test(html) || /[☑☐✓]/.test(plain)) {
      ev.preventDefault();
      const converted = htmlToAppleNoteMarkdown(html, pasteTitle.value.trim() || "");
      if (!pasteTitle.value.trim() && converted.title && converted.title !== "Apple Note") {
        pasteTitle.value = converted.title;
      }
      pasteArea.value = converted.markdown || plain;
    }
  });

  const submitPasteBtn = h("button", {
    type: "button",
    class: "btn primary",
    text: "Add Apple Note Tink",
  }) as HTMLButtonElement;

  submitPasteBtn.addEventListener("click", () => {
    const rawBody = pasteArea.value.trim();
    const rawTitle = pasteTitle.value.trim();
    if (!rawBody && !rawTitle) {
      pasteArea.focus();
      return;
    }
    const maybeUrl = a.url(rawBody.split(/\s+/)[0] || "");
    const icloud = rawBody.split(/\r?\n/).length === 1 ? parseIcloudNoteUrl(maybeUrl) : null;
    if (icloud) {
      const pos = spotOpt ?? a.spot(340, 200);
      void a.put(editCardId ? { id: editCardId, text: icloud.url } : { text: icloud.url, x: pos.x, y: pos.y, w: 340, h: 180, color: "paper" })
        .then((id) => id && a.unfurl(icloud.url, id));
      dlg.close();
      a.toast("Added shared iCloud Apple Note");
      return;
    }
    let title = rawTitle;
    let body = rawBody;
    if (!title) {
      const lines = rawBody.split(/\r?\n/);
      title = (lines[0] || "Apple Note").replace(/^#+\s*/, "").replace(/^\*\*|\*\*$/g, "").trim().slice(0, 90) || "Apple Note";
      body = lines.slice(1).join("\n").trim();
    }
    void placeImportedAppleNote(a, { title, markdown: body, folder: "Notes" }, editCardId, spotOpt).then(() => {
      dlg.close();
      a.toast(`Added Apple Note "${title}"`);
    });
  });

  pasteArea.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      submitPasteBtn.click();
    }
  });

  const localSection = h(
    "div",
    { class: "dialog-section" },
    h("div", {
      style: "display:flex;align-items:center;justify-content:space-between;gap:8px",
    }, h("span", { class: "dialog-label", text: "From macOS Apple Notes" }), importSelBtn),
    clearable(searchInput as HTMLInputElement),
    statusLine,
    listWrap,
  );
  const body = h(
    "div",
    { class: "dialog-body" },
    localSection,
    h(
      "div",
      { class: "dialog-section" },
      h("span", { class: "dialog-label", text: a.local ? "Or paste from Apple Notes / iCloud Note link" : "Paste an Apple Note or shared iCloud Note link" }),
      pasteTitle,
      pasteArea,
      ...(!a.local ? [h("p", { class: "fw-anote-picker-status", text: "Tip: copy formatted text from Apple Notes or paste a shared icloud.com/notes link." })] : []),
      h("div", { style: "display:flex;justify-content:flex-end;gap:8px" }, submitPasteBtn),
    ),
  );

  dlg.append(head, body);
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  dlg.addEventListener("close", () => { dlg.remove(); prev?.focus?.(); });
  document.body.appendChild(dlg);
  dlg.showModal();
  void loadList("");
  if (!a.local) pasteArea.focus();
}

/** Local video recorder (camera + mic, live preview, playback with Redo / Keep). */
export function recordLocalVideo(): Promise<File | null> {
  return new Promise((resolve) => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      resolve(null);
      return;
    }
    const prev = document.activeElement as HTMLElement | null;
    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      stopTracks();
      if (timer !== null) window.clearInterval(timer);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (dlg.open) dlg.close();
      dlg.remove();
      prev?.focus?.();
      resolve(file);
    };

    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let chunks: BlobPart[] = [];
    let recordedFile: File | null = null;
    let previewUrl = "";
    let startedAt = 0;
    let timer: number | null = null;

    const stopTracks = () => {
      if (!stream) return;
      for (const t of stream.getTracks()) t.stop();
      stream = null;
    };

    const dlg = h("dialog", { class: "fw-dialog", "aria-label": "Record a video" }) as HTMLDialogElement;
    const closeBtn = h("button", { class: "btn", type: "button", "aria-label": "Close video recorder", text: "✕" }) as HTMLButtonElement;
    const head = h("div", { class: "dialog-head" }, h("span", { text: "Record a video" }), closeBtn);

    const video = h("video", {
      playsinline: "",
      autoplay: "",
      muted: "",
      style: "width:100%;max-height:320px;border-radius:10px;background:#111;object-fit:cover;display:block",
    }) as HTMLVideoElement;
    const status = h("span", { style: "font-size:12px;color:var(--text-muted);font-variant-numeric:tabular-nums", text: "Starting camera…" });
    const recBtn = h("button", { class: "btn primary", type: "button", text: "Record" }) as HTMLButtonElement;
    const redoBtn = h("button", { class: "btn hidden", type: "button", text: "Redo" }) as HTMLButtonElement;
    const keepBtn = h("button", { class: "btn primary hidden", type: "button", text: "Keep" }) as HTMLButtonElement;
    recBtn.disabled = true;

    const controls = h("div", { class: "dialog-row", style: "justify-content:space-between;align-items:center" },
      status,
      h("div", { style: "display:flex;gap:6px" }, redoBtn, recBtn, keepBtn),
    );
    const body = h("div", { class: "dialog-body" }, video, controls);
    dlg.append(head, body);

    const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

    const startCamera = async () => {
      recordedFile = null;
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = "";
      }
      video.controls = false;
      video.muted = true;
      video.src = "";
      redoBtn.classList.add("hidden");
      keepBtn.classList.add("hidden");
      recBtn.classList.remove("hidden");
      recBtn.textContent = "Record";
      recBtn.disabled = true;
      status.style.color = "var(--text-muted)";
      status.textContent = "Starting camera…";
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
        video.srcObject = stream;
        void video.play().catch(() => {});
        recBtn.disabled = false;
        redoBtn.textContent = "Redo";
        status.textContent = "Ready";
      } catch (e) {
        const blocked = /^(NotAllowed|Security)/.test((e as Error)?.name || "");
        status.style.color = "var(--danger)";
        status.textContent = blocked ? "Camera access was blocked. Allow it in your browser, then try again." : "Could not open the camera.";
        recBtn.classList.add("hidden");
        redoBtn.textContent = "Try again";
        redoBtn.classList.remove("hidden");
      }
    };

    const startRecording = () => {
      if (!stream) return;
      const mimes = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
      const chosen = mimes.find((m) => MediaRecorder.isTypeSupported(m)) || "";
      chunks = [];
      recorder = chosen ? new MediaRecorder(stream, { mimeType: chosen }) : new MediaRecorder(stream);
      recorder.addEventListener("dataavailable", (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      });
      recorder.addEventListener("stop", () => {
        if (timer !== null) {
          window.clearInterval(timer);
          timer = null;
        }
        const rawMime = recorder?.mimeType || chosen || "video/webm";
        const cleanMime = rawMime.split(";")[0]!.trim();
        const ext = cleanMime.includes("mp4") ? "mp4" : "webm";
        const blob = new Blob(chunks, { type: cleanMime });
        const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, "-");
        recordedFile = new File([blob], `video-${stamp}.${ext}`, { type: cleanMime });
        stopTracks();
        video.srcObject = null;
        previewUrl = URL.createObjectURL(blob);
        video.src = previewUrl;
        video.muted = false;
        video.controls = true;
        recBtn.classList.add("hidden");
        redoBtn.classList.remove("hidden");
        keepBtn.classList.remove("hidden");
        status.style.color = "var(--text-muted)";
        status.textContent = `Recorded (${fmt((performance.now() - startedAt) / 1000)})`;
        keepBtn.focus();
      }, { once: true });
      recorder.start(250);
      startedAt = performance.now();
      recBtn.textContent = "Stop";
      status.style.color = "var(--danger)";
      status.textContent = "● 0:00";
      timer = window.setInterval(() => {
        status.textContent = `● ${fmt((performance.now() - startedAt) / 1000)}`;
      }, 250);
    };

    recBtn.addEventListener("click", () => {
      if (recorder && recorder.state === "recording") {
        recBtn.disabled = true;
        recorder.stop();
      } else {
        startRecording();
      }
    });
    redoBtn.addEventListener("click", () => void startCamera());
    keepBtn.addEventListener("click", () => finish(recordedFile));
    closeBtn.addEventListener("click", () => finish(null));
    dlg.addEventListener("keydown", (e) => e.stopPropagation());
    dlg.addEventListener("click", (e) => e.target === dlg && finish(null));
    dlg.addEventListener("close", () => finish(null));

    document.body.appendChild(dlg);
    dlg.showModal();
    void startCamera();
  });
}

export interface BrowserReaderMeta {
  ok: boolean;
  url: string;
  finalUrl?: string;
  frameable: boolean;
  reason?: string;
  title?: string;
  description?: string;
  headings?: string[];
  paragraphs?: string[];
  links?: Array<{ label: string; url: string }>;
}

export function buildBrowserReaderDom(opts: {
  meta: BrowserReaderMeta;
  shotUrl: string | null;
  onNavigate: (nextUrl: string) => void;
  onOpenExt: (url: string) => void;
}): HTMLElement {
  css();
  const { meta, shotUrl, onNavigate, onOpenExt } = opts;
  const targetUrl = meta.finalUrl || meta.url;
  let host = targetUrl;
  try {
    host = new URL(targetUrl).hostname.replace(/^www\./i, "") || targetUrl;
  } catch {
    // keep raw
  }

  const root = h("div", { class: "fw-browser-reader", tabindex: "0" });
  const bar = h("div", { class: "fw-browser-reader-bar" });
  bar.append(
    h("span", { class: "fw-browser-reader-badge", text: "Reader" }),
    h("span", {
      class: "fw-browser-reader-note",
      text: meta.frameable === false ? `${host} blocks embedded frames` : `${host} · Interactive Reader`,
    }),
  );
  const openBtn = h("button", { type: "button", class: "fw-browser-reader-open", text: "Open Tab ↗" });
  openBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  openBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpenExt(targetUrl);
  });
  bar.appendChild(openBtn);
  root.appendChild(bar);

  if (shotUrl) {
    const shotWrap = h("div", { class: "fw-browser-reader-shot-wrap", title: "Tap to expand snapshot" });
    const img = h("img", { class: "fw-browser-reader-shot", alt: meta.title || host }) as HTMLImageElement;
    img.decoding = "async";
    img.draggable = false;
    img.addEventListener("error", () => shotWrap.remove());
    img.src = shotUrl;
    shotWrap.addEventListener("pointerdown", (e) => e.stopPropagation());
    shotWrap.addEventListener("click", (e) => {
      e.stopPropagation();
      shotWrap.classList.toggle("expanded");
    });
    shotWrap.appendChild(img);
    root.appendChild(shotWrap);
  }

  const body = h("div", { class: "fw-browser-reader-body" });
  if (meta.title) body.appendChild(h("h3", { class: "fw-browser-reader-title", text: meta.title }));
  if (meta.description) body.appendChild(h("p", { class: "fw-browser-reader-desc", text: meta.description }));

  const headings = Array.isArray(meta.headings) ? meta.headings : [];
  const paragraphs = Array.isArray(meta.paragraphs) ? meta.paragraphs : [];
  for (const hd of headings.slice(0, 8)) {
    if (hd && hd !== meta.title) body.appendChild(h("h4", { class: "fw-browser-reader-h", text: hd }));
  }
  for (const p of paragraphs.slice(0, 12)) {
    if (p && p !== meta.description) body.appendChild(h("p", { class: "fw-browser-reader-p", text: p }));
  }
  if (!meta.title && !meta.description && headings.length === 0 && paragraphs.length === 0) {
    body.appendChild(
      h("p", {
        class: "fw-browser-reader-p",
        text: `${host} prevented iframe embedding and exposed limited static text. Use Open Tab ↗ for the full interactive page.`,
      }),
    );
  }

  const links = Array.isArray(meta.links) ? meta.links.filter((l) => l && /^https?:\/\//i.test(l.url) && l.label) : [];
  if (links.length > 0) {
    body.appendChild(h("div", { class: "fw-browser-reader-links-h", text: "Links on this page" }));
    const list = h("div", { class: "fw-browser-reader-links" });
    for (const lk of links.slice(0, 16)) {
      const btn = h("button", { type: "button", class: "fw-browser-reader-link", text: lk.label, title: lk.url });
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        onNavigate(lk.url);
      });
      list.appendChild(btn);
    }
    body.appendChild(list);
  }

  root.appendChild(body);
  return root;
}


