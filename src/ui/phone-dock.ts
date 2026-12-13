// A phone's own controls, on a touch screen at phone size only (PHONE): a dock at the foot that follows
// what is selected, a small row and a wire handle on the one selected Tink, the kinds a new Tink can be
// above the keyboard, a line that says what a tap will do now, and the long press. A mouse, a wide
// screen and a shared Field never see any of it. Everything here reads the app through PhoneApp.
import { arrowNav, h } from "./kit.js";

/** A finger on a phone, held either way up (a tablet is taller than 500 px when held sideways). */
export const PHONE = "(pointer: coarse) and (max-width: 720px), (pointer: coarse) and (max-height: 500px)";

type Rect = { x: number; y: number; w: number; h: number };
export type Kind = "chat" | "file" | "voice" | "sketch" | "more";
export interface PhoneState {
  sel: ReadonlySet<string>;
  box: string | null;
  wire: string | null;
  /** The editor: "new" while a new Tink is written ("slash" while its slash menu is open), "edit" for one that exists, "" when shut. */
  studio: "" | "new" | "slash" | "edit";
  /** A drag is going on: the row and the handle stand aside. */
  busy: boolean;
  /** Something else has the screen (a terminal in focus, drawing): the dock stands aside too. */
  away: boolean;
  wiring: boolean;
  boxDraw: boolean;
  /** A voice note is being recorded. */
  rec: boolean;
}
export interface PhoneApp {
  state(): PhoneState;
  /** The node's place on the Field and the camera: the row is placed from these, never measured. */
  rect(id: string): Rect | null;
  cam(): { x: number; y: number; zoom: number };
  /** Why this Tink cannot run, or "" when it can. */
  noRun(id: string): string;
  /** What opening this Tink does, when it has something to open. */
  opener(id: string): (() => void) | null;
  wireKind(id: string): string;
  colors: readonly string[];
  color(): string;
  /** The rows of a menu: the More menu (""), a Tink's (its id), or the Field at a point. */
  rows(of: string | { x: number; y: number }, close: () => void): HTMLElement[];
  act(what: string, ids: string[]): void;
  paint(color: string, ids: string[], box: string | null): void;
  kind(k: Kind): void;
  /** A finger held still: true when the app gave the touch up to it. */
  hold(t: HTMLElement): boolean;
  toast(s: string): void;
  rerender(): void;
}
export interface Dock {
  on(): boolean;
  sync(): void;
  /** The camera moved: the row and the handle follow. */
  place(): void;
  /** The room the kinds row takes above the keyboard (0 when it is not shown). */
  below(): number;
  multi(): boolean;
  setMulti(on: boolean): void;
}

const btn = (cls: string, text: string, label?: string) => {
  const b = h("button", { type: "button", class: cls, text });
  if (label) b.setAttribute("aria-label", label);
  return b;
};

export function phoneDock(app: PhoneApp, viewport: HTMLElement, topBar: HTMLElement | null): Dock {
  const q = window.matchMedia(PHONE);
  const root = document.documentElement;
  const dock = h("div", { id: "phone-dock", class: "corner-pill", role: "toolbar", "aria-label": "Actions" });
  const slots = Array.from({ length: 6 }, () => dock.appendChild(btn("btn", "")));
  const hint = h("div", { id: "phone-hint", class: "corner-pill", role: "status" });
  const hintText = hint.appendChild(h("span"));
  const hintBtn = hint.appendChild(btn("btn", ""));
  const colors = h("div", { id: "phone-colors", class: "corner-pill", role: "group", "aria-label": "Colour" });
  const types = h("div", { id: "phone-types", class: "corner-pill", role: "toolbar", "aria-label": "Kind of Tink" });
  const row = h("div", { id: "phone-row", class: "corner-pill", role: "toolbar", "aria-label": "This Tink" });
  const rowRun = row.appendChild(btn("btn", "Run"));
  const rowOpen = row.appendChild(btn("btn", "Open"));
  const rowMore = row.appendChild(btn("btn", "⋯", "More for this Tink"));
  // A drag from the handle is a drag from a port (app.ts starts the wire); the dock's Wire is its button.
  const handle = h("div", { id: "phone-handle", "data-port-handle": "", "aria-hidden": "true" }, h("i"));
  const more = btn("btn", "⋯", "More");
  more.id = "phone-more";
  more.setAttribute("aria-haspopup", "true");
  more.setAttribute("aria-expanded", "false");
  for (const [k, label] of [["", "Tink"], ["chat", "Chat"], ["file", "File"], ["voice", "Voice"], ["sketch", "Sketch"], ["more", "⋯"]] as const) {
    const b = types.appendChild(btn("btn", label, k === "more" ? "More kinds" : undefined));
    b.setAttribute("aria-pressed", String(!k));
    // The text box keeps the focus, so the keyboard stays up while a kind is chosen.
    b.addEventListener("pointerdown", (e) => e.preventDefault());
    if (k) b.addEventListener("click", () => app.kind(k));
  }
  for (const c of app.colors) {
    const s = colors.appendChild(btn("swatch", "", `Colour ${c}`));
    s.dataset.color = c;
    s.addEventListener("click", () => {
      const st = app.state();
      app.paint(c, [...st.sel], st.box);
      showColors = false;
      sync();
    });
  }
  document.body.append(dock, hint, colors, types, row);
  viewport.append(handle);
  topBar?.append(more);

  let multi = false;
  let showColors = false;
  let sig = "";
  let one = "";
  let opener: (() => void) | null = null;
  let rowW = 0;
  let typesH = 0;
  let menu: HTMLElement | null = null;
  let menuOf: HTMLElement | null = null;
  let acts: Array<() => void> = [];

  // ---- Menus: the app's own menu, at a button or a finger ----
  function closeMenu(): void {
    if (!menu) return;
    menu.remove();
    menu = null;
    menuOf?.setAttribute("aria-expanded", "false");
    menuOf?.focus();
    menuOf = null;
    document.removeEventListener("pointerdown", outside, true);
  }
  // A tap outside an open menu only closes it, as a menu does: on the Field it neither selects nor clears (so a
  // selection begun by a long press survives). A tap on a bar's button still does its thing.
  const outside = (e: PointerEvent) => {
    const t = e.target as Element;
    if (!menu || menu.contains(t) || menuOf?.contains(t)) return;
    closeMenu();
    if (t.closest?.("#phone-dock, #pill-top-left, #phone-row, #phone-hint, #phone-colors")) return;
    e.stopPropagation();
    const eat = (c: Event) => (c.stopPropagation(), c.preventDefault());
    document.addEventListener("click", eat, { capture: true, once: true });
    window.setTimeout(() => document.removeEventListener("click", eat, true), 700);
  };
  function openMenu(of: string | { x: number; y: number }, at: HTMLElement | { x: number; y: number }, label: string): void {
    const again = menuOf && menuOf === at;
    closeMenu();
    if (again) return;
    const m = h("div", { class: "menu", role: "group", "aria-label": label });
    m.append(...app.rows(of, closeMenu));
    if (!m.childElementCount) return;
    m.addEventListener("keydown", (e) => {
      if (arrowNav(m, ".menu-row, .seg-btn", e)) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        closeMenu();
      }
    });
    document.body.append(m);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const r = at instanceof HTMLElement ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
    const below = vh - r.bottom > r.top;
    m.style.maxHeight = `${(below ? vh - r.bottom : r.top) - 16}px`;
    m.style.left = `${Math.max(8, Math.min(vw - m.offsetWidth - 8, r.right - m.offsetWidth))}px`;
    m.style.top = `${below ? r.bottom + 6 : r.top - 6 - m.offsetHeight}px`;
    menu = m;
    if (at instanceof HTMLElement) {
      menuOf = at;
      at.setAttribute("aria-expanded", "true");
    }
    document.addEventListener("pointerdown", outside, true);
    m.querySelector<HTMLElement>(".menu-row, .seg-btn")?.focus({ preventScroll: true });
  }
  more.addEventListener("click", () => openMenu("", more, "More"));
  rowMore.setAttribute("aria-haspopup", "true");
  rowMore.addEventListener("click", () => openMenu(one, rowMore, "This Tink"));
  rowRun.addEventListener("click", () => app.act("run", [one]));
  rowOpen.addEventListener("click", () => opener?.());
  slots.forEach((b, i) => b.addEventListener("click", () => acts[i]?.()));
  hintBtn.addEventListener("click", () => {
    const st = app.state();
    if (st.rec) app.act("voice", []);
    else if (st.boxDraw) app.act("boxDraw", []);
    else if (st.wiring) app.act("wire", [one]);
    else {
      multi = false;
      app.act("clear", []);
    }
  });

  // ---- The dock: the same six places, filled by what is selected ----
  type Slot = [string, () => void, string?];
  function fill(list: Slot[]): void {
    acts = list.map((s) => s[1]);
    slots.forEach((b, i) => {
      const s = list[i];
      b.hidden = !s;
      if (!s) return;
      const [label, , flags = ""] = s;
      b.textContent = label;
      b.className = `btn${flags.includes("p") ? " primary" : ""}${flags.includes("d") ? " danger" : ""}`;
      // Off, a button still answers a press (it says why); assistive tech hears it is off.
      if (flags.includes("o")) b.setAttribute("aria-disabled", "true");
      else b.removeAttribute("aria-disabled");
      if (/[ux]/.test(flags)) b.setAttribute("aria-pressed", String(flags.includes("x")));
      else b.removeAttribute("aria-pressed");
      if (flags.includes("m")) {
        b.setAttribute("aria-haspopup", "true");
        b.setAttribute("aria-expanded", String(menuOf === b));
      } else b.removeAttribute("aria-haspopup");
    });
  }
  const say = (s: string) => () => app.toast(s);

  function sync(): void {
    const on = q.matches;
    root.classList.toggle("phone", on);
    if (!on) {
      sig = "";
      return;
    }
    const st = app.state();
    const ids = [...st.sel];
    if (multi && !ids.length) multi = false;
    one = ids.length === 1 && !st.box && !st.wire ? ids[0]! : "";
    const noRun = one ? app.noRun(one) : "";
    opener = one ? app.opener(one) : null;
    const mode = st.studio || st.away ? "" : st.wire ? "w" : st.box ? "b" : ids.length > 1 ? "m" : one ? "t" : "n";
    if (!mode || (mode !== "t" && mode !== "m" && mode !== "b")) showColors = false;
    const next = [mode, st.rec, st.wiring, st.boxDraw, multi, showColors, ids.join(), st.box, st.wire, noRun, !!opener, st.studio, st.wire ? app.wireKind(st.wire) : "", st.box || one ? app.color() : ""].join("|");
    if (next !== sig) {
      sig = next;
      root.dataset.dock = mode;
      if (mode === "n") fill([["Create", () => app.act("create", []), "p"], ["Run", () => app.act("runAll", [])], ["Undo", () => app.act("undo", [])], ["Search", () => app.act("search", [])], ["More", () => openMenu("", slots[4]!, "More"), "m"]]);
      else if (mode === "t" || mode === "m") {
        const many = mode === "m";
        const pick = say("Select one Tink for this.");
        fill([
          ["Edit", many ? pick : () => app.act("edit", ids), many ? "po" : "p"],
          ["Wire", many ? pick : () => app.act("wire", ids), many ? "o" : st.wiring ? "x" : "u"],
          ["Run", noRun ? say(noRun) : () => app.act("run", ids), noRun ? "o" : ""],
          ["Attach", many ? pick : () => app.act("attach", ids), many ? "o" : ""],
          ["Color", () => ((showColors = !showColors), sync()), showColors ? "x" : "u"],
          ["Delete", () => app.act("delete", ids), "d"],
        ]);
      } else if (mode === "b") fill([["Rename", () => app.act("rename", [st.box!]), "p"], ["Color", () => ((showColors = !showColors), sync()), showColors ? "x" : "u"], ["Delete", () => app.act("delete", [st.box!]), "d"]]);
      else if (mode === "w") fill([[`Kind: ${app.wireKind(st.wire!)}`, () => app.act("kind", [st.wire!]), "p"], ["Reverse", () => app.act("reverse", [st.wire!])], ["Delete", () => app.act("delete", [st.wire!]), "d"]]);
      // The line over the dock: what the next tap does.
      const line = st.rec ? "Recording a voice note" : st.boxDraw ? "Drag on the Field to draw a box" : st.wiring ? "Tap what to wire it to" : multi || mode === "m" ? `${ids.length} Tink${ids.length === 1 ? "" : "s"} selected` : "";
      hint.hidden = !line || !!st.studio;
      hintText.textContent = line;
      hintBtn.textContent = st.rec ? "Stop" : st.boxDraw || st.wiring ? "Cancel" : "Done";
      colors.hidden = !showColors;
      root.toggleAttribute("data-over", !hint.hidden || showColors);
      const cur = app.color();
      for (const s of colors.children) s.setAttribute("aria-pressed", String((s as HTMLElement).dataset.color === cur && (!!one || !!st.box)));
      types.hidden = st.studio !== "new";
      typesH = types.hidden ? 0 : types.offsetHeight + 6;
      rowRun.hidden = !one || !!noRun;
      rowOpen.hidden = !opener;
      rowW = 0;
      measure();
    }
    place();
  }

  // ---- The row and the handle on the selected Tink: from its place and the camera, no layout read ----
  let topY = 58;
  let footY = 0;
  function measure(): void {
    topY = (topBar?.getBoundingClientRect().bottom ?? 52) + 6;
    const d = dock.getBoundingClientRect();
    footY = (d.height ? d.top : window.innerHeight - 64) - 6;
  }
  function place(): void {
    const st = app.state();
    const r = one && !st.busy && !st.studio && !st.wiring ? app.rect(one) : null;
    const c = app.cam();
    const vw = window.innerWidth;
    const top = topY;
    const foot = footY;
    const x0 = c.x + (r?.x ?? 0) * c.zoom;
    const y0 = c.y + (r?.y ?? 0) * c.zoom;
    const x1 = x0 + (r?.w ?? 0) * c.zoom;
    const y1 = y0 + (r?.h ?? 0) * c.zoom;
    const seen = r && x1 > 0 && x0 < vw && y1 > top && y0 < foot;
    row.hidden = !seen;
    handle.hidden = !seen;
    if (!seen) return;
    if (!rowW) rowW = row.offsetWidth;
    const rh = 50;
    // Above the Tink's top right corner; below it when there is no room above; on screen always.
    let y = y0 - rh - 6;
    if (y < top) y = y1 + 6 + rh <= foot ? y1 + 6 : Math.max(top, Math.min(y, foot - rh));
    row.style.transform = `translate3d(${Math.round(Math.max(8, Math.min(vw - rowW - 8, x1 - rowW)))}px,${Math.round(y)}px,0)`;
    // The handle: on the left edge, half way down what is seen of the Tink; the right edge when the left is off screen.
    const left = x0 >= 24;
    const hx = left ? x0 - 34 : Math.min(x1 - 10, vw - 46);
    const hy = (Math.max(y0, top) + Math.min(y1, foot)) / 2 - 22;
    handle.dataset.portOut = one;
    handle.dataset.portSide = left ? "left" : "right";
    handle.style.transform = `translate3d(${Math.round(hx)}px,${Math.round(hy)}px,0)`;
  }

  // ---- A long press: a finger held still ----
  let timer = 0;
  let start: { x: number; y: number; id: number } | null = null;
  const stop = () => {
    window.clearTimeout(timer);
    start = null;
  };
  viewport.addEventListener("pointerdown", (e) => {
    stop();
    if (e.pointerType !== "touch" || !e.isPrimary || !q.matches) return;
    const t = e.target as HTMLElement;
    if (t.closest("#phone-handle, button, input, textarea, select, a, video, .fw-port, .resize-handle")) return;
    const at = { x: e.clientX, y: e.clientY, id: e.pointerId };
    start = at;
    timer = window.setTimeout(() => {
      start = null;
      if (!app.hold(t)) return;
      navigator.vibrate?.(8);
      const card = t.closest<HTMLElement>(".field-card")?.dataset.cardId;
      if (card) {
        multi = true;
        app.rerender();
        openMenu(card, at, "This Tink");
      } else openMenu({ x: at.x, y: at.y }, at, "Here");
    }, 500);
  });
  viewport.addEventListener("pointermove", (e) => {
    if (start && (e.pointerId !== start.id || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8)) stop();
  });
  for (const t of ["pointerup", "pointercancel"]) viewport.addEventListener(t, stop);
  // A held finger is the page's own: no browser menu over the Field.
  viewport.addEventListener("contextmenu", (e) => {
    if (q.matches) e.preventDefault();
  });

  q.addEventListener("change", () => {
    closeMenu();
    sync();
    app.rerender();
  });
  window.addEventListener("resize", () => {
    rowW = 0;
    if (!q.matches) return;
    measure();
    place();
  });
  sync();
  return {
    on: () => q.matches,
    sync,
    place: () => one && place(),
    below: () => (q.matches ? typesH : 0),
    multi: () => multi,
    setMulti(v) {
      multi = v;
      sync();
    },
  };
}
