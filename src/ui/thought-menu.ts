// The menu of a thought (its face at the top of the page; DESIGN-17 section 4, mockup 6b), and its Background's
// picture: a rare part (rare.ts), drawn the first time it is opened. app.ts keeps whether it is open.
import type { Face } from "../engine/face.js";
import { faceLabel } from "../engine/face.js";
import type { EnrichedFieldSnapshot, FieldBackdrop } from "../types.js";
import { FIELD_BACKDROPS } from "../types.js";
import { faceEl } from "./faces.js";
import { arrowNav, clearable, h, ownWords } from "./kit.js";
import { LIVE, isMember, liveInfo } from "./live.js";
import type { Here } from "./pickers.js";
import { backdropRow } from "./rare.js";
import type { FieldTransport } from "./transport.js";

/** What the menu reads and does in the page (app.ts). */
export interface MenuHere extends Here {
  btn: HTMLElement;
  transport: FieldTransport;
  doc(): EnrichedFieldSnapshot["doc"];
  face(): Face;
  fields(): string[];
  go(id: string): void;
  row(label: string, run: () => void, cls?: string): HTMLButtonElement;
  /** The menu is shown (or, with null, gone): the page keeps it, to close it. */
  shown(menu: HTMLElement | null): void;
  close(): void;
  computer(): boolean;
  setBackdrop(b: string | FieldBackdrop | null): void;
  applyBackdrop(): void;
  still(id: string | undefined): boolean;
  choose(then: (files: File[]) => void, accept: string, one: 1): void;
  base64(file: File): Promise<string>;
  newField(): void;
  duplicate(): void;
  openFile(): void;
  blueprints?: () => void;
  publishRows(): HTMLElement[];
  present?: () => void;
  del(): void;
}

async function sampleImageHex(file: File, fallback: string): Promise<string> {
  try {
    if (typeof createImageBitmap !== "function") return fallback;
    const bmp = await createImageBitmap(file);
    const cv = document.createElement("canvas");
    cv.width = 8;
    cv.height = 8;
    const ctx = cv.getContext("2d");
    if (!ctx) {
      bmp.close();
      return fallback;
    }
    ctx.drawImage(bmp, 0, 0, 8, 8);
    bmp.close();
    const d = ctx.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]! < 32) continue;
      r += d[i]!;
      g += d[i + 1]!;
      b += d[i + 2]!;
      n++;
    }
    if (!n) return fallback;
    const hx = (v: number) => Math.round(v / n).toString(16).padStart(2, "0");
    return `#${hx(r)}${hx(g)}${hx(b)}`;
  } catch {
    return fallback;
  }
}

function pickBackdropImage(a: MenuHere, onDone?: () => void): void {
  a.choose(([file]) => {
    onDone?.();
    void (async () => {
      const doc = a.doc();
      try {
        a.toast("Uploading background…");
        const baseColor = await sampleImageHex(file!, doc.backdrop?.color ?? "#111111");
        doc.backdrop = { color: baseColor, ...(doc.backdrop?.assetId ? { assetId: doc.backdrop.assetId } : {}) };
        await a.transport.sync({ action: "set_backdrop", field: a.field(), backdrop: baseColor }, { silent: true }).catch(() => {});
        const base64Data = await a.base64(file!);
        await a.transport.uploadAsset({
          field: a.field(),
          filename: file!.name || "background.png",
          mimeType: file!.type || "image/png",
          base64Data,
          backdrop: true,
        });
        a.applyBackdrop();
        a.toast("Background updated");
      } catch (e) {
        a.toast(ownWords(e));
      }
    })();
  }, "image/png,image/jpeg,image/webp,image/gif,image/avif", 1);
}

function downloadField(a: MenuHere): void {
  const blob = new Blob([JSON.stringify(a.doc(), null, 2)], { type: "application/json" });
  const link = h("a", { href: URL.createObjectURL(blob), download: `${a.field()}.field.json` });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

/** Opens the menu under the thought's face. */
export function thoughtMenu(a: MenuHere): void {
  const fields = a.fields();
  const menu = h("div", { class: "menu field-menu", role: "group", "aria-label": "Menu of this thought" });
  const list = h("div", { class: "menu-list" });
  // Each thought by its anchor's face (the faces come a moment later; the list is drawn again then).
  const renderList = (q: string) => {
    const faces = a.faces();
    const shown = (faces ?? []).filter((t) => a.matches(t, q));
    list.replaceChildren(
      ...shown.map((t) => {
        const here = t.id === a.field();
        const row = a.row("", () => {
          if (!here) a.go(t.id);
        }, `tk-face-row${here ? " current" : ""}`);
        row.append(faceEl(t.face, a.src(t.face)));
        row.setAttribute("aria-label", faceLabel(t.face, { tinks: t.tinks }));
        if (here) row.setAttribute("aria-current", "true");
        return row;
      }),
    );
    if (faces && shown.length === 0) list.append(h("div", { class: "menu-empty", text: "No thought with those words" }));
  };
  let filter: HTMLInputElement | null = null;
  let findBox: HTMLElement | null = null;
  if (fields.length > 8) {
    filter = h("input", { class: "menu-filter", type: "search", placeholder: "Find a thought", "aria-label": "Find a thought" });
    filter.addEventListener("input", () => renderList(filter!.value.trim().toLowerCase()));
    findBox = clearable(filter);
  }
  renderList("");
  if (!(__SITE__ && LIVE)) void a.loadFaces().then(() => menu.isConnected && renderList(filter?.value.trim().toLowerCase() ?? ""));
  const sep = () => h("div", { class: "menu-sep", role: "separator" });
  const chrome = __SITE__ && LIVE ? window.__tinkingChrome : undefined;
  // A member's page: only what a member may do (the backdrop and Delete are the owner's).
  const owns = !(__SITE__ && LIVE && isMember());
  // The header (DESIGN-17 section 4, mockup 6b): the face, its words, who can see it · how many Tinks · the computer.
  const face = a.face();
  const n = a.doc().cards.length;
  const where = __SITE__ && LIVE
    ? (isMember() ? `@${LIVE.h}'s thought` : liveInfo.visibility === "public" ? "Public" : liveInfo.visibility === "invite" ? "Link only" : "Private")
    : __SITE__ ? "In this browser" : "On this computer";
  const runs = chrome?.runner(a.close, a.computer());
  const meta = h("p", { class: "menu-head-m" }, `${where} · ${n} ${n === 1 ? "Tink" : "Tinks"}`, ...(runs ? [" · ", runs] : []));
  // Background ›: its colours and picture on a sheet of their own, ‹ back to the menu.
  const rows: HTMLElement[] = [];
  const bg = h("button", { type: "button", class: "menu-row menu-sub", text: "Background" });
  bg.addEventListener("click", () => {
    const back = h("button", { type: "button", class: "menu-row menu-back", text: "Background", "aria-label": "Back to thought menu" });
    const goBack = () => {
      menu.replaceChildren(...rows);
      bg.focus();
    };
    back.addEventListener("click", goBack);
    back.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowLeft" || ev.key === "Backspace") {
        ev.preventDefault();
        goBack();
      }
    });
    menu.replaceChildren(back, backdropRow({ now: () => a.doc().backdrop, set: a.setBackdrop, pick: (done) => pickBackdropImage(a, done), list: FIELD_BACKDROPS, still: a.still }, a.close));
    back.focus();
  });
  rows.push(
    h("div", { class: "menu-head" }, faceEl(face, a.src(face), "tk-face menu-head-f"), meta),
    ...(chrome?.storyRow?.(a.close) ?? []),
    ...(owns ? [bg] : []),
    ...(a.present ? [(() => {
      const b = a.row("Present", a.present!);
      b.dataset.key = "Shift P";
      b.setAttribute("aria-keyshortcuts", "Shift+P");
      return b;
    })()] : []),
    ...(owns && a.blueprints ? [a.row("Blueprints", a.blueprints)] : []),
    a.row("Download", () => downloadField(a)),
    // Hands (CONTRACT 68): one switch; off, this person's hand is not sent and no hand is seen.
    ...(__SITE__ && LIVE && liveInfo.hands ? [a.row(liveInfo.hands.on ? "Hide my hand" : "Show my hand", () => (liveInfo.hands!.set(!liveInfo.hands!.on), a.close()))] : []),
    ...(__SITE__ && LIVE ? [] : [
      sep(),
      ...(__SITE__ && window.__tinkingChrome ? window.__tinkingChrome.accountRows(a.close) : []),
      ...(findBox ? [findBox] : []),
      list,
      a.row("New thought", a.newField),
      a.row("Duplicate", a.duplicate),
      a.row("Open a file…", a.openFile),
      ...a.publishRows(),
      ...(__SITE__ && window.__tinkingChrome ? window.__tinkingChrome.keepRows(a.close) : []),
    ]),
    ...(owns ? [sep(), a.row("Delete this thought…", a.del, "danger")] : []),
    h("p", {
      class: "menu-foot",
      text: __SITE__ && LIVE ? `Saved at ${location.host} as you work.` : __SITE__ ? "Saved in this browser only. Download to keep a copy." : "Saved on this computer in ~/.tinking.",
    }),
  );
  menu.replaceChildren(...rows);
  menu.addEventListener("keydown", (e) => {
    if (arrowNav(menu, ".menu-row, .seg-btn, .menu-filter, .backdrop-swatch, .backdrop-custom", e)) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      a.close();
      a.btn.focus();
    }
  });
  document.body.append(menu);
  const r = a.btn.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, r.left))}px`;
  menu.style.top = `${r.bottom + 6}px`;
  menu.style.maxHeight = `${window.innerHeight - r.bottom - 18}px`;
  a.shown(menu);
  (filter ?? menu.querySelector<HTMLElement>(".menu-row.current") ?? menu.querySelector<HTMLElement>(".menu-row"))?.focus();
}
