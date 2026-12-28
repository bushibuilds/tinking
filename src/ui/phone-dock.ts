// An editor's controls, one design at two sizes: a dock at the foot that follows what is selected, the
// kinds a new Tink can be above it, a line that says what a press does now, and More. A phone (PHONE,
// a finger) has them at finger size, plus a small row and a wire handle on the one selected Tink and the
// long press; a pointer has them at pointer size, and Create opens the kinds. A shared Field's reader
// never sees any of it. Everything here reads the app through PhoneApp.
import { arrowNav, h } from "./kit.js";

/** A finger on a phone, held either way up (a tablet is taller than 500 px when held sideways). */
export const PHONE = "(pointer: coarse) and (max-width: 720px), (pointer: coarse) and (max-height: 500px)";

type Rect = { x: number; y: number; w: number; h: number };
export type Kind = "chat" | "pull" | "file" | "voice" | "video" | "browser" | "sketch" | "box" | "button" | "more";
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
  /** Why nothing on the Field can run ("" when something can), and whether there is a change to redo. */
  runAll?: string;
  redo?: boolean;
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
  /** Public cloud Tinks by someone else can be upvoted or used in another thought. */
  social?(id: string): boolean;
  upvote?(id: string, button: HTMLButtonElement): void;
  wireKind(id: string): string;
  colors: readonly string[];
  color(): string;
  /** The rows of a menu: the More menu (""), a Tink's (its id; `core` heads it with the core acts), or the Field at a point. */
  rows(of: string | { x: number; y: number }, close: () => void, core?: boolean): HTMLElement[];
  /** A Tink's core acts, in the one order: label, key, what it does (from a button, or null), a longer name. */
  core(id: string): Array<[string, string, (b: HTMLElement | null) => void, string?]>;
  act(what: string, ids: string[], at?: HTMLElement): void;
  paint(color: string, ids: string[], box: string | null): void;
  kind(k: Kind): void;
  /** A Tink or a box that stays where it is. */
  locked(id: string): boolean;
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
  /** The room the desktop kinds row takes beneath a floating editor. */
  below(): number;
  multi(): boolean;
  setMulti(on: boolean): void;
  /** A Tink a finger lifted and put down unmoved: it is taken and a selection starts. */
  take(id: string): void;
}

/** Below this seen height (a phone held sideways with its keyboard up) the kinds row folds into the editor. */
const FOLD = 250;

const btn = (cls: string, text: string, label?: string) => {
  const b = h("button", { type: "button", class: cls, text });
  if (label) b.setAttribute("aria-label", label);
  return b;
};

/** The key named in titles: ⌘ on a Mac, Ctrl elsewhere. */
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";

export function phoneDock(app: PhoneApp, viewport: HTMLElement, topBar: HTMLElement | null): Dock {
  const q = window.matchMedia(PHONE);
  const root = document.documentElement;
  const studio = document.getElementById("studio-popover")!;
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
  // Only on a locked Tink (Lock itself is in its ⋯).
  const rowLock = row.appendChild(btn("btn", "Unlock"));
  const rowSocial = row.appendChild(h("span", { class: "row-acts" }));
  // A pointer's bar on the selected Tink: the core acts, then ⋯.
  const rowActs = row.appendChild(h("span", { class: "row-acts" }));
  const rowMore = row.appendChild(btn("btn", "⋯", "More for this Tink"));
  let socialId = "";
  // A drag from the handle is a drag from a port (app.ts starts the wire); the dock's Wire is its button.
  const handle = h("div", { id: "phone-handle", "data-port-handle": "", "aria-hidden": "true" }, h("i"));
  // The text box keeps the focus, so the keyboard stays up while a kind is chosen.
  const keepKeys = (b: HTMLElement) => (b.addEventListener("pointerdown", (e) => e.preventDefault()), b);
  // A phone's while a new Tink is written (Tink marked: the kind it is now); a pointer's when Create is pressed.
  // Box is here on a phone too: More makes nothing (DESIGN-17 section 4), and a phone has no B key.
  const MAKE = [["tink", "Tink", "N"], ["chat", "Chat", "C"], ["pull", "Re-tink", "P"], ["file", "File"], ["voice", "Voice"], ["video", "Video"], ["browser", "Browser"], ["sketch", "Sketch", "D"], ["box", "Box", "B"], ["button", "Button"], ["more", "⋯"]] as const;
  const KINDS = MAKE.slice(1);
  const kindAria = (k: string) => (k === "more" ? "More kinds" : k === "pull" ? "Re-tink a Tink here" : k === "browser" ? "Live browser preview" : undefined);
  function kinds(phone: boolean): void {
    types.replaceChildren();
    if (phone) {
      keepKeys(types.appendChild(btn("btn", "Tink"))).setAttribute("aria-pressed", "true");
      for (const [k, label] of KINDS) keepKeys(types.appendChild(btn("btn", label, kindAria(k)))).addEventListener("click", () => app.kind(k as Kind));
    } else for (const [k, label, key] of MAKE) {
      const b = types.appendChild(btn("btn", label, k === "more" ? "More kinds: a slash command" : undefined));
      b.title = k === "more" ? "Every other kind: a Tink that starts with a slash" : k === "pull" ? `Re-tink one of your Tinks here (${key})` : k === "browser" ? "New live browser preview (/browser)" : `New ${label === "Tink" ? "Tink" : label.toLowerCase()}${key ? ` (${key})` : ""}`;
      b.addEventListener("click", () => {
        creating = false;
        sync();
        app.act("make", [k]);
      });
    }
  }
  // Where there is no room for the row above the keyboard (held sideways), it folds into the editor's own row.
  const fold = keepKeys(btn("btn", "Tink ▾", "Kind of Tink: Tink"));
  fold.id = "phone-kind";
  fold.setAttribute("aria-haspopup", "true");
  fold.setAttribute("aria-expanded", "false");
  fold.addEventListener("click", () => {
    if (menuOf === fold) return closeMenu();
    closeMenu();
    // The kinds side by side above it: there is little height over a keyboard held sideways.
    const m = h("div", { id: "phone-kinds", class: "corner-pill", role: "group" });
    for (const [k, label] of KINDS) keepKeys(m.appendChild(btn("btn", label, kindAria(k)))).addEventListener("click", () => (closeMenu(), app.kind(k as Kind)));
    show(m, fold, "Kind of Tink", false);
  });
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
  // After the Field in the page: Tab goes top bar, Field, dock.
  viewport.after(dock, hint, colors, types, row);
  viewport.append(handle);

  let multi = false;
  /** A pointer pressed Create: the kinds stand over the dock until one is chosen (or Escape). */
  let creating = false;
  let wasPhone: boolean | null = null;
  let showColors = false;
  let sig = "";
  let one = "";
  let opener: (() => void) | null = null;
  let rowW = 0;
  let rowH = 30;
  let typesH = 0;
  let menu: HTMLElement | null = null;
  let menuOf: HTMLElement | null = null;
  let acts: Array<(b: HTMLElement) => void> = [];
  /** A Tink's menu is open at the pointer: its bar stands aside. */
  let ctx = false;
  /** Where a pointer's bar sits for this selection: "up", "down", or "" (to be chosen). */
  let side = "";

  // ---- Menus: the app's own menu, at a button or a finger ----
  function closeMenu(): void {
    if (!menu) return;
    menu.remove();
    menu = null;
    menuOf?.setAttribute("aria-expanded", "false");
    // A menu at the pointer gives the focus back to the Field (the Tink is still selected); its bar comes back.
    (menuOf ?? (ctx ? viewport : null))?.focus({ preventScroll: true });
    menuOf = null;
    if (ctx) (ctx = false), place();
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", esc, true);
  }
  const esc = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    closeMenu();
  };
  // Escape takes Create's row away, the focus back on Create.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !creating || menu) return;
    e.stopPropagation();
    creating = false;
    sync();
    slots[0]!.focus();
  }, true);
  // The arrows go along the dock and the kinds; Tab leaves.
  for (const bar of [dock, types, row]) bar.addEventListener("keydown", (e) => {
    if (bar === row && e.key === "Escape") return viewport.focus();
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const bs = [...bar.querySelectorAll<HTMLElement>("button:not([hidden])")];
    const i = bs.indexOf(document.activeElement as HTMLElement);
    bs[(i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length]?.focus();
    e.preventDefault();
  });
  // A tap outside an open menu only closes it, as a menu does: on the Field it neither selects nor clears (so a
  // selection begun by a long press survives). A tap on a bar's button still does its thing.
  const outside = (e: PointerEvent) => {
    const t = e.target as Element;
    if (!menu || menu.contains(t) || menuOf?.contains(t)) return;
    closeMenu();
    if (t.closest?.("#phone-dock, #pill-top-left, #phone-row, #phone-hint, #phone-colors, #phone-types") || (ctx && e.button === 2)) return;
    e.stopPropagation();
    const eat = (c: Event) => (c.stopPropagation(), c.preventDefault());
    document.addEventListener("click", eat, { capture: true, once: true });
    window.setTimeout(() => document.removeEventListener("click", eat, true), 700);
  };
  function openMenu(of: string | { x: number; y: number }, at: HTMLElement | { x: number; y: number }, label: string): void {
    const again = menuOf && menuOf === at;
    closeMenu();
    if (again) return;
    const tink = typeof of === "string" && !!of;
    const m = h("div", { class: "menu", role: tink ? "menu" : "group", "aria-label": label });
    // A Tink too small on screen for its row: its actions head the More menu.
    if (of === "" && one && row.hidden) m.append(h("div", { class: "menu-label", text: "This Tink" }), ...app.rows(one, closeMenu), h("div", { class: "menu-sep", role: "separator" }));
    // From the pointer's bar the core acts are already in sight: the menu holds the rest.
    m.append(...app.rows(of, closeMenu, at !== rowMore || q.matches));
    if (tink) for (const b of m.querySelectorAll(".menu-row")) b.setAttribute("role", "menuitem");
    ctx = tink && !(at instanceof HTMLElement) && !q.matches;
    if (m.childElementCount) show(m, at, label, true);
    place();
  }
  function show(m: HTMLElement, at: HTMLElement | { x: number; y: number }, label: string, focus: boolean): void {
    m.addEventListener("keydown", (e) => arrowNav(m, ".menu-row, .seg-btn", e));
    (m.id === "phone-kinds" ? studio : document.body).append(m);
    const vw = window.innerWidth;
    // Above a keyboard too: the seen part of the page.
    const vh = window.visualViewport ? window.visualViewport.height + window.visualViewport.offsetTop : window.innerHeight;
    const mw = m.offsetWidth;
    let mh = m.offsetHeight;
    if (at instanceof HTMLElement) {
      const r = at.getBoundingClientRect();
      const below = vh - r.bottom > r.top;
      m.style.maxHeight = `${Math.max(120, (below ? vh - r.bottom : Math.min(r.top, Math.round(vh * 0.72))) - 16)}px`;
      mh = m.offsetHeight;
      const y = below ? r.bottom + 6 : r.top - 6 - mh;
      // No room either way (a row of kinds over a short editor): beside the button, in its line.
      const side = y < 4 && m.id === "phone-kinds";
      m.style.left = `${Math.max(8, Math.min(vw - mw - 8, side ? r.right + 6 : r.right - mw))}px`;
      m.style.top = `${Math.max(4, Math.min(vh - mh - 8, side ? r.top + (r.height - mh) / 2 : y))}px`;
      menuOf = at;
      at.setAttribute("aria-expanded", "true");
    } else if (!q.matches) {
      // At the pointer, as a computer's menu: its corner there, turned to where the room is.
      m.style.left = `${at.x + mw + 8 > vw ? Math.max(8, at.x - mw) : at.x}px`;
      m.style.top = `${at.y + mh + 8 > vh ? Math.max(8, at.y - mh) : at.y}px`;
    } else {
      // At a finger: never under it, and over as little of the Tinks as the room allows.
      measure();
      const cards = [...document.querySelectorAll(".field-card")].map((c) => c.getBoundingClientRect()).filter((r) => r.bottom > topY && r.top < footY && r.right > 0 && r.left < vw);
      const over = (x: number, y: number) => cards.reduce((a, r) => a + Math.max(0, Math.min(r.right, x + mw) - Math.max(r.left, x)) * Math.max(0, Math.min(r.bottom, y + mh) - Math.max(r.top, y)), 0);
      // Beside the finger first, then anywhere between the bars; the nearest of the least covered wins.
      let best = { x: 8, y: topY, cost: Infinity };
      const xs = [at.x + 28, at.x - 28 - mw, 8, vw - mw - 8];
      for (let y = topY; y <= footY - mh + 20; y += 20) for (const x0 of xs) {
        const x = Math.max(8, Math.min(vw - mw - 8, x0));
        const yy = Math.min(y, footY - mh);
        const under = at.x > x - 24 && at.x < x + mw + 24 && at.y > yy - 24 && at.y < yy + mh + 24;
        const o = over(x, yy);
        const cost = (o ? 1e6 + o : 0) + Math.hypot(x + mw / 2 - at.x, yy + mh / 2 - at.y) + (under ? 1e9 : 0);
        if (cost < best.cost) best = { x, y: yy, cost };
      }
      m.style.left = `${best.x}px`;
      m.style.top = `${best.y}px`;
    }
    menu = m;
    m.setAttribute("aria-label", label);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", esc, true);
    if (focus) m.querySelector<HTMLElement>(".menu-row, .seg-btn")?.focus({ preventScroll: true });
  }
  rowMore.setAttribute("aria-haspopup", "true");
  rowMore.addEventListener("click", () => openMenu(one, rowMore, "This Tink"));
  rowRun.addEventListener("click", () => app.act("run", [one]));
  rowOpen.addEventListener("click", () => opener?.());
  rowLock.addEventListener("click", () => app.act("lock", []));
  slots.forEach((b, i) => b.addEventListener("click", () => acts[i]?.(b)));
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
  type Slot = [string, (b: HTMLElement) => void, string?, string?];
  function fill(list: Slot[]): void {
    acts = list.map((s) => s[1]);
    slots.forEach((b, i) => {
      const s = list[i];
      b.hidden = !s;
      if (!s) return;
      const [label, , flags = "", title = ""] = s;
      b.textContent = label;
      if (title) b.title = title;
      else b.removeAttribute("title");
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
  const lockSlot = (id: string): Slot => [app.locked(id) ? "Unlock" : "Lock", () => app.act("lock", []), "", "A locked box stays where it is (L)"];

  // A pointer's dock: the same places at pointer size, each with its key in its title.
  function desk(st: PhoneState, mode: string, ids: string[], noRun: string): void {
    const paint = () => ((showColors = !showColors), sync());
    const moreAt = (b: HTMLElement) => openMenu("", b, "More");
    // The Field's own acts stay put while one Tink is selected (its acts are on its bar); Run only when something can run.
    if (mode === "n" || mode === "t") fill([
      ["Create", () => ((creating = !creating), sync(), creating && types.querySelector("button")?.focus()), creating ? "px" : "pu", "New Tink, chat, file, voice, video, browser, sketch or box (N for a Tink)"],
      ["Add file", () => app.act("media", []), "", "Add files, photos, video, voice note, or link"],
      ...(st.runAll ? [] : [["Run", () => app.act("runAll", []), "", "Run every Tink that is ready or out of date"] as Slot]),
      ["Undo", () => app.act("undo", []), "", `Undo (${MOD} Z)`],
      ["Redo", st.redo ? () => app.act("redo", []) : say("Nothing to redo"), st.redo ? "" : "o", `Redo (${MOD} Shift Z)`],
      ["More", moreAt, "m"],
    ]);
    else if (mode === "m") fill([
      ["Ask AI", () => app.act("askAi", ids), "p", "Conjure Tinks with AI using selected Tinks as context"],
      ...(noRun ? [] : [["Run", () => app.act("run", ids), "", "Run the ones that can"] as Slot]),
      ["Colour", paint, showColors ? "x" : "u"],
      ["Delete", () => app.act("delete", ids), "d", "Delete (Delete or Backspace)"],
      ["More", moreAt, "m"],
    ]);
    else if (mode === "b") fill([["Ask AI", () => app.act("askAiBox", [st.box!]), "p", "Conjure Tinks inside this box with AI"], ["Rename", () => app.act("rename", [st.box!]), ""], ["Colour", paint, showColors ? "x" : "u"], lockSlot(st.box!), ["Delete", () => app.act("delete", [st.box!]), "d"], ["More", moreAt, "m"]]);
    else if (mode === "w") fill([[`Kind: ${app.wireKind(st.wire!)}`, () => app.act("kind", [st.wire!]), "p"], ["Reverse", () => app.act("reverse", [st.wire!])], ["Delete", () => app.act("delete", [st.wire!]), "d"], ["More", moreAt, "m"]]);
  }

  function sync(): void {
    const on = q.matches;
    root.classList.toggle("phone", on);
    if (on !== wasPhone) {
      wasPhone = on;
      creating = false;
      sig = "";
      kinds(on);
    }
    const st = app.state();
    const ids = [...st.sel];
    if (multi && !ids.length) multi = false;
    one = ids.length === 1 && !st.box && !st.wire ? ids[0]! : "";
    // Run is off, with its reason, when nothing selected can run (one Tink or several).
    const why = ids.length && !st.box && !st.wire ? [...new Set(ids.map((id) => app.noRun(id)))] : [];
    const noRun = why.length && why.every(Boolean) ? (why.length === 1 ? why[0]! : "None of these Tinks can run.") : "";
    opener = one ? app.opener(one) : null;
    const social = on && Boolean(one && app.social?.(one));
    const composing = on && (st.studio === "new" || st.studio === "slash");
    const mode = st.studio || st.away ? "" : st.wire ? "w" : st.box ? "b" : ids.length > 1 ? "m" : one ? "t" : "n";
    if (!mode || (mode !== "t" && mode !== "m" && mode !== "b")) showColors = false;
    const tight = on && st.studio === "new" && (window.visualViewport?.height ?? window.innerHeight) < FOLD;
    if (mode !== "n") creating = false;
    const next = [on, mode, st.rec, st.wiring, st.boxDraw, multi, showColors, ids.join(), st.box, st.wire, noRun, !!opener, st.studio, st.wire ? app.wireKind(st.wire) : "", st.box || one ? app.color() : "", app.locked(st.box || one), tight, creating, st.runAll, st.redo, composing, social].join("|");
    if (next !== sig) {
      sig = next;
      root.dataset.dock = mode;
      if (!on) desk(st, mode, ids, noRun);
      else if (mode === "n") fill([["Create", () => app.act("create", []), "p"], ["Run", () => app.act("runAll", [])], ["Undo", () => app.act("undo", [])], ["Search", () => app.act("search", [])], ["More", () => openMenu("", slots[4]!, "More"), "m"]]);
      else if (mode === "t" || mode === "m") {
        const many = mode === "m";
        const pick = say("Select one Tink for this.");
        fill([
          ["Edit", many ? pick : () => app.act("edit", ids), many ? "po" : "p"],
          ["Wire", many ? pick : () => app.act("wire", ids), many ? "o" : st.wiring ? "x" : "u"],
          ["Run", noRun ? say(noRun) : () => app.act("run", ids), noRun ? "o" : ""],
          many ? ["Colour", () => ((showColors = !showColors), sync()), showColors ? "x" : "u"] : ["Style", (b) => app.act("style", ids, b)],
          ["Delete", () => app.act("delete", ids), "d"],
          // The one More (DESIGN-17 section 4: no ⋯ in the top bar): this Tink's rows head it, Add a file among them.
          ["More", () => openMenu(many ? "" : one, slots[5]!, many ? "More" : "This Tink"), "m"],
        ]);
      } else if (mode === "b") fill([["Rename", () => app.act("rename", [st.box!]), "p"], ["Colour", () => ((showColors = !showColors), sync()), showColors ? "x" : "u"], lockSlot(st.box!), ["Delete", () => app.act("delete", [st.box!]), "d"]]);
      else if (mode === "w") fill([[`Kind: ${app.wireKind(st.wire!)}`, () => app.act("kind", [st.wire!]), "p"], ["Reverse", () => app.act("reverse", [st.wire!])], ["Delete", () => app.act("delete", [st.wire!]), "d"]]);
      // The line over the dock: the mode it is in, or what is selected.
      const sel = multi || mode === "m";
      const line = st.rec ? "Recording a voice note" : st.boxDraw ? "Drawing a box" : st.wiring ? "Wiring" : sel ? `${ids.length} Tink${ids.length === 1 ? "" : "s"} selected` : "";
      hint.hidden = !line || !!st.studio || (!on && sel && !st.rec && !st.boxDraw && !st.wiring);
      hintText.textContent = line;
      hintBtn.textContent = st.rec ? "Stop" : st.boxDraw || st.wiring ? "Cancel" : "Done";
      colors.hidden = !showColors;
      root.toggleAttribute("data-over", !hint.hidden || showColors);
      const cur = app.color();
      for (const s of colors.children) s.setAttribute("aria-pressed", String((s as HTMLElement).dataset.color === cur && (!!one || !!st.box)));
      types.hidden = on ? st.studio !== "new" || tight : !creating;
      if (composing) {
        if (types.parentElement !== studio) studio.append(types);
      } else {
        if (types.parentElement === studio) colors.after(types);
        if (menuOf === fold) closeMenu();
      }
      if (tight) studio.querySelector(".studio-footer")?.prepend(fold);
      else {
        if (menuOf === fold) closeMenu();
        fold.remove();
      }
      // The room the row and what is under it take from the seen part's foot.
      const vv = window.visualViewport;
      typesH = on || types.hidden ? 0 : (vv ? vv.height + vv.offsetTop : window.innerHeight) - types.getBoundingClientRect().top;
      const nextSocial = social ? one : "";
      row.classList.toggle("social", social);
      rowRun.hidden = !on || !one || !!noRun || social;
      rowOpen.hidden = !on || !opener || social;
      rowLock.hidden = !on || !one || !app.locked(one) || social;
      if (socialId !== nextSocial) {
        socialId = nextSocial;
        rowSocial.replaceChildren();
        if (socialId) {
          const id = socialId;
          const up = btn("btn", "△", "Upvote this Tink");
          const retink = btn("btn", "⇄", "Re-tink this Tink");
          retink.addEventListener("click", () => app.act("retink", [id]));
          rowSocial.append(up, retink);
          app.upvote?.(id, up);
        }
      }
      rowActs.replaceChildren(...(on || !one ? [] : app.core(one).map(([label, key, run, name]) => {
        const b = btn(`btn${key === "R" ? " primary" : ""}`, label, name);
        b.title = `${name ?? label}${key ? ` (${key})` : ""}`;
        if (key) (b.dataset.k = key.toLowerCase()), b.setAttribute("aria-keyshortcuts", key);
        b.addEventListener("click", () => run(b));
        return b;
      })));
      rowW = 0;
      side = "";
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
    const on = q.matches;
    const st = app.state();
    const r = one && !st.busy && !st.studio && !st.wiring && !ctx ? app.rect(one) : null;
    const c = app.cam();
    const vw = window.innerWidth;
    const top = topY;
    const foot = footY;
    const x0 = c.x + (r?.x ?? 0) * c.zoom;
    const y0 = c.y + (r?.y ?? 0) * c.zoom;
    const x1 = x0 + (r?.w ?? 0) * c.zoom;
    const y1 = y0 + (r?.h ?? 0) * c.zoom;
    const seen = r && x1 > 0 && x0 < vw && y1 > top && y0 < foot;
    // A phone's row: a chip on the Tink's top right corner, outside it; none when the Tink looks smaller than it.
    // A pointer's bar: over the Tink's top left corner, else under it, never on its words, always on the screen.
    const chip = seen && (!on || socialId || y1 - y0 >= 44);
    row.hidden = !chip;
    if (chip) {
      if (!rowW) (rowW = row.offsetWidth), (rowH = row.offsetHeight);
      const g = on ? 0 : 12;
      const x = Math.round(Math.max(8, Math.min(vw - rowW - 8, on ? x1 - rowW : x0)));
      const up = y0 - rowH - g, down = y1 + g;
      // A pointer's bar goes over the Tink, or under it when that covers fewer of the others' words (read once a selection).
      if (side === "") {
        const covers = (y: number) => [...document.querySelectorAll(".field-card:not(.selected)")].reduce((n, c) => {
          const r = c.getBoundingClientRect();
          return n + Math.max(0, Math.min(r.right, x + rowW) - Math.max(r.left, x)) * Math.max(0, Math.min(r.bottom, y + rowH) - Math.max(r.top, y));
        }, 0);
        side = on || covers(up) <= covers(down) ? "up" : "down";
      }
      const fitUp = up >= top, fitDown = down + rowH <= foot;
      const y = fitUp && (side === "up" || !fitDown) ? up : fitDown ? down : Math.max(top, y0);
      row.style.transform = `translate3d(${x}px,${Math.round(y)}px,0)`;
    }
    if (!on) return;
    // The handle: wholly outside the Tink's left edge, or its right one, half way down what is seen of it.
    const left = x0 >= 46;
    const hx = left ? x0 - 46 : x1 + 2;
    handle.hidden = !seen || (!left && hx > vw - 44);
    if (handle.hidden) return;
    const hy = (Math.max(y0, top) + Math.min(y1, foot)) / 2 - 22;
    handle.dataset.portOut = one;
    handle.dataset.portSide = left ? "left" : "right";
    handle.style.transform = `translate3d(${Math.round(hx)}px,${Math.round(hy)}px,0)`;
  }

  // ---- A long press: a finger held still ----
  function take(card: string): void {
    multi = true;
    app.rerender();
    const el = document.querySelector(`.field-card[data-card-id="${CSS.escape(card)}"]`);
    el?.classList.add("phone-took");
    window.setTimeout(() => el?.classList.remove("phone-took"), 450);
  }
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
      if (!card) return openMenu({ x: at.x, y: at.y }, at, "Here");
      // A Tink: it is taken (a ring answers the finger) and a selection starts; taps add and take away.
      take(card);
    }, 500);
  });
  viewport.addEventListener("pointermove", (e) => {
    if (start && (e.pointerId !== start.id || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8)) stop();
  });
  for (const t of ["pointerup", "pointercancel"]) viewport.addEventListener(t, stop);
  // A held finger is the page's own: no browser menu over the Field. A pointer's right click is a long press:
  // on a Tink its menu (the same rows in the same order), on the Field the menu of that spot. Words, links and
  // what is being written keep the browser's own menu.
  viewport.addEventListener("contextmenu", (e) => {
    if (q.matches) return e.preventDefault();
    const t = e.target as HTMLElement;
    if (app.state().studio || t.closest("textarea, input, a, [contenteditable], .field-box") || !getSelection()?.isCollapsed) return;
    // A wire's menu is its settings (what a second press on it opens).
    const wire = t.closest("[data-wire-id]")?.getAttribute("data-wire-id");
    if (wire) return e.preventDefault(), app.act("wireMenu", [wire, String(e.clientX), String(e.clientY)]);
    const card = t.closest<HTMLElement>(".field-card")?.dataset.cardId;
    e.preventDefault();
    if (card) app.act("select", [card]);
    const at = { x: e.clientX, y: e.clientY };
    openMenu(card || at, at, card ? "This Tink" : "Here");
  });
  // A pointer's keys for the selected Tink: R, G, S (W is the app's), its menu, its link and a copy.
  document.addEventListener("keydown", (e) => {
    const t = e.target as Element;
    if (q.matches || !one || menu || e.altKey || document.querySelector("dialog[open]") || app.state().studio || t.closest?.("input, textarea, select, [contenteditable]")) return;
    const k = e.key.toLowerCase();
    let go: (() => void) | null = null;
    if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
      const r = app.rect(one), c = app.cam();
      if (r) go = () => openMenu(one, { x: c.x + r.x * c.zoom, y: c.y + (r.y + r.h) * c.zoom + 6 }, "This Tink");
    } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && getSelection()?.isCollapsed !== false) go = k === "c" ? () => app.act("copy", [one]) : k === "d" ? () => app.act("dup", [one]) : null;
    else if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
      const b = rowActs.querySelector<HTMLElement>(`[data-k="${k}"]`);
      if (b && k !== "w") go = () => b.click();
    }
    if (!go) return;
    e.preventDefault();
    e.stopPropagation();
    go();
  });
  // Tab from the Field goes to the selected Tink's bar first.
  viewport.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || e.shiftKey || q.matches || row.hidden || !one) return;
    e.preventDefault();
    row.querySelector<HTMLElement>("button:not([hidden])")?.focus();
  });

  q.addEventListener("change", () => {
    closeMenu();
    sync();
    app.rerender();
  });
  window.addEventListener("resize", () => {
    rowW = 0;
    measure();
    place();
  });
  window.visualViewport?.addEventListener("resize", () => {
    if (q.matches) sync();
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
    take,
  };
}
