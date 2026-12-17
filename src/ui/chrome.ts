// Sharing, the account, Your Fields and Popular, in the app's own bars and menus, on the page of a Field
// that lives in the cloud (site build only). Built on its own into /app/chrome.js (scripts/build-site.mjs)
// and loaded only on such a page (live.ts loadChrome), so neither the local app's page nor the browser
// app's page carries any of it. It registers one object, window.__tinkingChrome, and brings its own CSS;
// everything it draws is the app's own menu, dialog and button styles.
//
// The doors (the service's CONTRACT, sections 13 and 16): GET /api/fields, GET /api/popular,
// GET /api/live/:h/:f/share, POST …/visibility, POST …/links, DELETE …/links/:role, DELETE …/members/:name,
// POST /api/live/:h (a new Field), and the account's forms (sign out, sign out everywhere, delete).
// On the browser app's page (/app/) it moves this browser's Fields into the account once the person says so
// (POST /api/live/:h with the Field file, then its files to PUT /api/live/:h/:f/files/:id), leaving a pointer
// in this browser (localStorage) so /app/?field=<id> opens the cloud Field. CONTRACT section 18.
// A view or edit link's secret exists only in the answer that made it: it is kept in this page's memory for
// as long as the page is open (to be copied again), never stored, and never shown once the page is gone.
import type { AskOptions } from "./kit.js";
import { arrowNav, clearable, h } from "./kit.js";
import type { Visibility } from "./live.js";
import type { FieldDocument } from "../types.js";
import type { LocalEngine } from "./transport.js";

/** What the app lends this file (no import of app.ts). */
export interface ChromeHost {
  live: { h: string; s: string };
  info: { visibility: Visibility; role: string; me: string; public: boolean };
  title: () => string;
  toast: (m: string) => void;
  row: (label: string, run: () => void, cls?: string) => HTMLButtonElement;
  ask: (o: AskOptions) => Promise<string | true | null>;
  copy: (text: string) => Promise<void>;
  /** Where the status chip and Copy link go: beside the thought's name. */
  status: HTMLElement;
  /** The one Tink selected, if one is: Copy link copies its own address then. */
  picked?: () => string | null;
  /** The thought's Undo (the owner's): Remove all's toast takes it back with it. */
  undo?: () => void;
}
/** A Tink as the ⋯ menu has it (open collaboration's rows read its mark). */
interface TinkRef { id: string; author?: string; meta?: { collaborator?: string } }
/** What the browser app's page (/app/, Fields kept in this browser) lends this file, to move them into the account. */
export interface KeepHost {
  field: () => string;
  /** The engine in the page: this browser's Fields, one of them as the app's own Field file, and its requests (to drop one that moved). */
  engine: LocalEngine;
  assetUrl: (id: string) => string | null;
  toast: (m: string) => void;
  row: (label: string, run: () => void, cls?: string) => HTMLButtonElement;
  ask: (o: AskOptions) => Promise<string | true | null>;
}
export interface ChromeApi {
  setup(host: ChromeHost): void;
  /** The browser app's page: its Fields move into the account (asked once). */
  setupKeep(host: KeepHost): void;
  /** The Field menu's rows for this browser's Field: sign in, move it, or where it is. */
  keepRows(close: () => void): HTMLElement[];
  /** The account's Fields, for the top of the Field switcher on the browser app's page (none signed out). */
  accountRows(close: () => void): HTMLElement[];
  /** New Field on the browser app's page: true when it is made in the account (moved), so the page does nothing. */
  cloudNew(): boolean;
  /** A browser Field was made: signed out, the line about where it is saved, once. */
  created(): void;
  /** /app/?field=<id> for a Field that moved: open it in the account, or sign in first. */
  openMoved(field: string): void;
  /** The account's rows, for the top of a menu (a phone's ⋯ and More). */
  rows(close: () => void): HTMLElement[];
  openShare(): void;
  /** Copies the right link for this thought, and says which. */
  copyLink(): void;
  /** The account's thoughts, as last asked (for Search), and asking again. */
  thoughts(): Array<{ title: string; words?: string; url: string; here: boolean }>;
  fetchThoughts(): Promise<void>;
  openFields(): void;
  newField(): void;
  /** The page's role or the Field's visibility changed. */
  changed(): void;
  /** Open collaboration: the owner's rows for a Tink someone else added (Remove, Remove all by @x here, Block @x). */
  tinkRows?(card: TinkRef, close: () => void): HTMLElement[];
}
declare global {
  interface Window {
    __tinkingChrome?: ChromeApi;
  }
}

interface Account { name: string | null; email: string | null; plan: boolean; tinks: number; limit: number | null; used: { fields: number; bytes: number }; limits: { tinks?: number | null; bytes: number } | null }
interface MyField { handle: string; field: string; title: string; visibility: Visibility; role: "owner" | "member"; tinks: number; updatedAt: string; url: string }
interface Share {
  visibility: Visibility; public: boolean; popular: boolean; hidden: boolean;
  collaborationMode?: "approve_all" | "must_approve";
  collaboration_mode?: "approve_all" | "must_approve";
  links: { view: { createdAt: string } | null; edit: { createdAt: string } | null };
  members: Array<{ name: string; since: string }>; maxMembers: number; plan: boolean; url: string;
}
type Role = "view" | "edit";

let host: ChromeHost | null = null;
/** Who is signed in: null until asked, false when nobody is. */
let me: { name: string | null; account: Account; fields: MyField[] } | false | null = null;
/** The links made on this page, by role: shown (and copied) again while the page is open. */
const fresh: Partial<Record<Role, string>> = {};
let shareOpen: (() => void) | null = null;

const enc = encodeURIComponent;
const fieldPath = () => `/api/live/${enc(host!.live.h)}/${enc(host!.live.s)}`;

/** A door's JSON, or its own plain sentence as the error. */
async function door<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { cache: "no-store", ...init, ...(init?.body ? { headers: { "content-type": "application/json", ...init.headers } } : {}) });
  } catch {
    throw new Error("tinking.app did not answer. Check the connection and try again.");
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw Object.assign(new Error(body?.error || `That did not work (${res.status}).`), { status: res.status, body });
  return body as T;
}
const post = <T>(path: string, body: unknown) => door<T>(path, { method: "POST", body: JSON.stringify(body) });

/** A thought's face from the service (GET /api/me/thoughts, point 23), by "handle/field". */
interface ThoughtFace { kind: string; words: string; mediaUrl?: string; textStyle?: { preset?: string } }
const faces = new Map<string, ThoughtFace>();
/** The faces of the account's thoughts; an older service has none (the title stands in then). */
async function fetchFaces(): Promise<void> {
  try {
    const j = await door<unknown>("/api/me/thoughts");
    const rows = (Array.isArray(j) ? j : (j as { thoughts?: unknown[]; items?: unknown[] }).thoughts ?? (j as { items?: unknown[] }).items ?? []) as Array<{ handle?: string; field?: string; face?: ThoughtFace }>;
    for (const r of rows) if (r?.face && typeof r.face.words === "string") faces.set(`${r.handle}/${r.field}`, r.face);
  } catch {
    // No faces: the titles stand in.
  }
}
const wordsOf = (f: MyField) => faces.get(`${f.handle}/${f.field}`)?.words || f.title || "A thought";

/** Who is signed in, asked again (the menu and the panels call this when they open). */
async function whoAmI(): Promise<void> {
  try {
    const j = await door<{ name: string | null; account: Account; fields: MyField[] }>("/api/fields");
    me = j;
    if (host && j.name) host.info.me = j.name;
  } catch (e) {
    if ((e as { status?: number }).status === 401) me = false;
  }
}

// ---- small pieces ----

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function bytesText(n: number): string {
  if (n < 1_000_000) return `${Math.max(0, Math.round(n / 1000))} KB`;
  const mb = n / 1_000_000;
  return `${mb < 10 ? mb.toFixed(1).replace(/\.0$/, "") : Math.round(mb)} MB`;
}
function ago(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 30) return plural(Math.round(s / 86400), "day") + " ago";
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
const day = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
};
const VIS_WORD: Record<Visibility, string> = { private: "Private", invite: "Invite", public: "Public" };
const btn = (text: string, cls = "btn", attrs: Record<string, string> = {}) => h("button", { type: "button", class: cls, text, ...attrs });

/** One of the app's dialogs (dialog.fw-dialog), closed by Done, Esc or a press outside it. */
function dialog(cls: string, title: string): { dlg: HTMLDialogElement; body: HTMLElement; close: () => void } {
  const prev = document.activeElement as HTMLElement | null;
  const done = btn("Done", "btn chrome-x");
  const head = h("div", { class: "dialog-head" }, h("span", { id: `${cls}-t`, text: title }), done);
  const body = h("div", { class: "dialog-body" });
  const dlg = h("dialog", { class: `fw-dialog chrome-dialog ${cls}`, "aria-labelledby": `${cls}-t` }, head, body);
  const close = () => dlg.open && dlg.close();
  done.addEventListener("click", close);
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) close();
  });
  dlg.addEventListener("close", () => {
    dlg.remove();
    prev?.focus?.();
  });
  document.body.append(dlg);
  dlg.showModal();
  return { dlg, body, close };
}
const errLine = () => {
  const p = h("p", { class: "dialog-error", role: "alert" });
  p.hidden = true;
  return p;
};
const say = (p: HTMLElement, e: unknown) => {
  p.textContent = e instanceof Error ? e.message : String(e);
  p.hidden = false;
};
function copyField(url: string, label: string): HTMLElement {
  const input = h("input", { class: "dialog-input chrome-link", type: "text", readonly: "", "aria-label": label, autocomplete: "off", spellcheck: "false" });
  input.value = url;
  input.addEventListener("focus", () => input.select());
  const copy = btn("Copy", "btn primary");
  copy.addEventListener("click", () =>
    void host!.copy(url).then(
      () => {
        copy.textContent = "Copied";
        host!.toast("Link copied");
        window.setTimeout(() => (copy.textContent = "Copy"), 1400);
      },
      () => host!.toast("Could not copy the link"),
    ));
  return h("div", { class: "chrome-row" }, input, copy);
}

/** A form that goes to one of the service's own doors (its answer is a page: sign out, delete). */
function postForm(action: string, fields: Record<string, string> = {}): void {
  const f = h("form", { method: "post", action });
  for (const [k, v] of Object.entries(fields)) {
    const i = h("input", { type: "hidden", name: k });
    i.value = v;
    f.append(i);
  }
  document.body.append(f);
  f.submit();
}

// ---- the account's menu ----


function rows(close: () => void): HTMLElement[] {
  const hx = host!;
  const row = (label: string, run: () => void, cls = "") => hx.row(label, () => (close(), run()), cls);
  if (me === false) {
    return [
      h("div", { class: "menu-label", text: "Not signed in on this device" }),
      row("Collective", () => location.assign("/")),
      row("Popular", openPopular),
      row("Docs", () => location.assign("/docs/")),
      row("Sign in", () => location.assign("/signin")),
      row("Sign up", () => location.assign("/signup")),
    ];
  }
  const name = me && me.name ? `@${me.name}` : "";
  return [
    h("div", { class: "menu-label", text: name ? `Signed in as ${name}` : "Your account" }),
    row("Collective", () => location.assign("/")),
    row("Desk", () => location.assign("/desk")),
    row(news ? `Notifications · ${news > 9 ? "9+" : news}` : "Notifications", () => location.assign("/notifications"), news ? "chrome-news" : ""),
    row("Your thoughts", openFields),
    row("Popular", openPopular),
    row("Docs", () => location.assign("/docs/")),
    row("Account", openAccount),
    ...trustRows(row),
    ...visitRows(row),
    row("Sign out", () => postForm("/api/signout")),
  ];
}

// ---- Your Fields ----

function openFields(): void {
  const { body, close } = dialog("chrome-fields", "Your thoughts");
  const find = h("input", { class: "dialog-input", type: "search", placeholder: "Find a thought", "aria-label": "Find a thought", autocomplete: "off" });
  const make = btn("New thought", "btn primary");
  make.addEventListener("click", () => (close(), newField()));
  const list = h("div", { class: "chrome-list", role: "list", "aria-label": "Your thoughts" });
  const err = errLine();
  body.append(h("div", { class: "chrome-row" }, clearable(find as HTMLInputElement), make), list, err);
  list.append(h("div", { class: "menu-empty", text: "Loading…" }));
  const here = `${host!.live.h}/${host!.live.s}`;
  const draw = () => {
    if (!me) return;
    const q = find.value.trim().toLowerCase();
    const shown = me.fields.filter((f) => !q || wordsOf(f).toLowerCase().includes(q) || f.title.toLowerCase().includes(q) || f.field.includes(q) || f.handle.includes(q));
    list.replaceChildren(...shown.map((f) => {
      const current = `${f.handle}/${f.field}` === here;
      const meta = [f.role === "member" ? `@${f.handle}'s` : "", VIS_WORD[f.visibility] ?? "", plural(f.tinks, "Tink"), `changed ${ago(f.updatedAt)}`].filter(Boolean).join(" · ");
      // Each thought by its anchor's face: its picture, then its words in its own typeface.
      const face = faces.get(`${f.handle}/${f.field}`);
      const pic = face?.kind === "picture" && face.mediaUrl?.startsWith("/") ? h("img", { class: "chrome-face", src: face.mediaUrl, alt: "", loading: "lazy" }) : null;
      const b = h("button", { type: "button", class: `menu-row chrome-field${current ? " current" : ""}${pic ? " has-face" : ""}`, role: "listitem", "aria-label": `${face?.kind === "picture" ? "Picture: " : ""}${wordsOf(f)}, ${meta}` },
        pic, h("span", { class: `chrome-field-t${face?.textStyle?.preset ? ` tsp-${face.textStyle.preset}` : ""}`, text: wordsOf(f) }), h("span", { class: "chrome-field-m", text: meta }));
      if (current) b.setAttribute("aria-current", "page");
      b.addEventListener("click", () => (current ? close() : location.assign(f.url)));
      return b;
    }));
    if (!shown.length) list.append(h("div", { class: "menu-empty", text: me.fields.length ? "No thought with those words" : "No thoughts yet" }));
  };
  find.addEventListener("input", draw);
  find.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") (e.preventDefault(), list.querySelector<HTMLElement>(".menu-row")?.focus());
  });
  list.addEventListener("keydown", (e) => arrowNav(list, ".menu-row", e));
  find.focus();
  void Promise.all([whoAmI(), fetchFaces()]).then(() => {
    if (me === false) return say(err, new Error("You are signed out on this device. Sign in again to see your thoughts."));
    draw();
  });
}

/** New thought: made at once, nothing asked; it opens with the cursor in its first Tink (app.ts openNewThought). */
function newField(): void {
  const hx = host!;
  void whoAmI().then(async () => {
    if (!me || !me.name) return hx.toast("Sign in first, at /signin.");
    try {
      const j = await post<{ url: string; field: string }>(`/api/live/${enc(me.name)}`, {});
      newThought(j.field);
      location.assign(new URL(j.url, location.href).pathname);
    } catch (e) {
      hx.toast(e instanceof Error ? e.message : String(e));
    }
  });
}
const newThought = (field: string) => {
  try {
    sessionStorage.setItem("tinking:new-thought", field);
  } catch {
    // It opens empty.
  }
};

// ---- Popular ----

function openPopular(): void {
  const { body } = dialog("chrome-popular", "Popular");
  const grid = h("div", { class: "chrome-tiles", role: "list", "aria-label": "Public thoughts read most this week" });
  const err = errLine();
  body.append(h("p", { class: "dialog-message", text: "Public thoughts people are reading this week. Open one to read it." }), grid, err,
    h("a", { class: "chrome-small", href: "/popular", text: "The Popular page" }));
  grid.append(h("div", { class: "menu-empty", text: "Loading…" }));
  void door<{ fields: Array<{ handle: string; field: string; title: string; line: string; readers: number; url: string }> }>("/api/popular").then((j) => {
    grid.replaceChildren(...j.fields.map((f) => {
      const a = h("a", { class: "chrome-tile", role: "listitem", href: new URL(f.url, location.href).pathname },
        h("span", { class: "chrome-tile-w", text: f.line || f.title }),
        h("span", { class: "chrome-tile-t", text: f.title }),
        h("span", { class: "chrome-tile-m", text: `by @${f.handle} · ${plural(f.readers, "reader")} this week` }));
      return a;
    }));
    if (!j.fields.length) grid.append(h("div", { class: "menu-empty", text: "Nothing here yet. A public thought shows here once a few people have read it this week." }));
  }, (e) => (grid.replaceChildren(), say(err, e)));
}

// ---- Account ----

function openAccount(): void {
  const { body } = dialog("chrome-account", "Account");
  body.append(h("div", { class: "menu-empty", text: "Loading…" }));
  void whoAmI().then(() => {
    if (!me) {
      body.replaceChildren(h("p", { class: "dialog-message", text: "You are signed out on this device." }), h("a", { class: "btn primary chrome-a", href: "/signin", text: "Sign in" }));
      return;
    }
    const a = me.account;
    const name = a.name ?? "";
    const line = (k: string, ...v: Array<Node | string>) => h("div", { class: "chrome-kv" }, h("span", { class: "dialog-label", text: k }), h("span", null, ...v));
    const lim = a.limits;
    const filesText = lim?.bytes ? `${bytesText(a.used.bytes)} of ${bytesText(lim.bytes)} of files` : `${bytesText(a.used.bytes)} of files`;
    const usage = `${plural(a.tinks, "Tink")} · ${plural(a.used.fields, "thought")} · ${filesText}`;
    const plans = h("a", { href: "/plans", text: a.plan ? "Change or cancel it" : "The plans" });
    const out = btn("Sign out");
    out.addEventListener("click", () => postForm("/api/signout"));
    const all = btn("Sign out everywhere");
    all.addEventListener("click", () => void host!.ask({
      title: "Sign out everywhere?",
      message: "Every device and page signed in as you is signed out at once, this one too.",
      ok: "Sign out everywhere",
    }).then((yes) => yes && postForm("/api/account/signout-everywhere")));
    const del = btn("Delete the account…", "btn danger");
    del.addEventListener("click", () => void host!.ask({
      title: "Delete the account?",
      message: `Every thought, file and published link of @${name} goes, now and for good. Download everything first if you want a copy. Type your name to say so.`,
      input: { label: "Your name", placeholder: name },
      ok: "Delete the account",
      danger: true,
      submit: async (v) => (v.replace(/^@/, "").trim() === name ? (postForm("/api/account/delete", { name }), null) : `Type ${name} to delete the account.`),
    }));
    body.replaceChildren(
      line("Name", name ? `@${name}` : "Not picked yet"),
      ...(a.email ? [line("Address", a.email)] : []),
      line("Plan", a.plan ? "Tinking Plus" : "Free: unlimited Tinks", " · ", plans),
      line("Used", usage),
      h("div", { class: "chrome-kv" }, h("span", { class: "dialog-label", text: "Sign-in and AI" }),
        h("span", null, h("a", { href: `/@${name}#password`, text: "Change password" }), " · ", h("a", { href: `/@${name}#ai`, text: "AI connections" }))),
      h("div", { class: "chrome-acts" }, h("a", { class: "btn chrome-a", href: "/api/account/download", download: "", text: "Download everything" }), out, all),
      h("div", { class: "chrome-acts" }, del),
    );
  });
}

// ---- Who can see it: the status chip, Copy link, and the panel ----

const svg = (paths: string) => {
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  return t.content.firstChild as SVGElement;
};
const ICON: Record<Visibility | "link", string> = {
  private: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  invite: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6"/>',
  public: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
};
/** What the last answer about sharing said (for Copy link's words). */
let lastShare: Share | null = null;

/** Beside the thought's name: its status (a chip that opens the choices) and Copy link. */
function drawStatus(): void {
  const hx = host;
  if (!hx) return;
  const at = hx.status;
  if (!hx.info.role) return void at.replaceChildren();
  // Open collaboration: a collaborator's page says whose thought it is, and what they can do here.
  if (hx.info.role === "collab") {
    if (!at.querySelector(".cs-note")) {
      const link = btn("", "btn cs-link", { "aria-label": "Copy link", title: "Copy link" });
      link.append(svg(ICON.link));
      link.addEventListener("click", copyLink);
      at.replaceChildren(h("span", { class: "cs-note", role: "note", text: `@${hx.live.h}'s thought · you can add Tinks` }), link);
    }
    return;
  }
  at.querySelector(".cs-note")?.parentElement?.replaceChildren();
  const v = hx.info.visibility;
  const owner = hx.info.role === "owner";
  let chip = at.querySelector<HTMLButtonElement>(".cs-chip");
  let link = at.querySelector<HTMLButtonElement>(".cs-link");
  if (!chip || !link) {
    chip = btn("", "btn cs-chip", { "aria-haspopup": "dialog" });
    chip.addEventListener("click", openShare);
    link = btn("", "btn cs-link", { "aria-label": "Copy link", title: "Copy link" });
    link.append(svg(ICON.link));
    link.addEventListener("click", copyLink);
    at.replaceChildren(chip, link);
  }
  if (chip.dataset.vis !== v) {
    chip.dataset.vis = v;
    chip.replaceChildren(svg(ICON[v]), h("span", { text: VIS_WORD[v] }));
  }
  const words = owner ? "change who can see it" : `only @${hx.live.h} can change it`;
  chip.setAttribute("aria-label", `${VIS_WORD[v]}: ${words}`);
  chip.title = `${VIS_WORD[v]}. ${owner ? "Who can see this" : `Only @${hx.live.h} can change who sees it`}`;
}

/** One tap: the thought's address (or, while it is Invite, the view link made on this page), and what it lets others do. */
function copyLink(): void {
  const hx = host!;
  const v = hx.info.visibility;
  const view = v === "invite" ? fresh.view : undefined;
  // A Tink selected: its own address (/@h/<thought>/<card>), which opens the thought there with it selected.
  const card = view ? null : hx.picked?.() ?? null;
  const url = view ?? new URL(`/@${hx.live.h}/${hx.live.s}${card ? `/${enc(card)}` : ""}`, location.href).href;
  const others = lastShare?.members.length || hx.info.role === "member";
  const line = v === "public" ? (card ? "Link to this Tink copied." : "Link copied.")
    : view ? "View link copied. Whoever has it can read this thought."
    : v === "invite" ? "Link copied. Others need a view link: make one under Invite."
    : others ? "Link copied. Only you and the people who can edit can open it." : "Link copied. Only you can open it.";
  void hx.copy(url).then(() => hx.toast(line), () => hx.toast("Could not copy the link"));
}

/** Becoming Public or Private is said plainly first, and asked. */
const ASK: Record<"public" | "private", (from: Visibility) => AskOptions> = {
  public: () => ({
    title: "Make it public?",
    message: "Anyone with its address can read it, and it can show on the Collective. Only you and the people who can edit can change it.",
    ok: "Make it public",
  }),
  private: (from) => ({
    title: "Make it private?",
    message: from === "public"
      ? "Only you and the people who can edit can open it. Anyone else who has its address can no longer read it, and it leaves the Collective."
      : "Only you and the people who can edit can open it. Its view and edit links stop working.",
    ok: "Make it private",
  }),
};
const DONE: Record<Visibility, string> = {
  public: "Public. Anyone with its address can read it.",
  invite: "Invite. Make a link to give someone.",
  private: "Private. Only you and the people who can edit can open it.",
};

/** Open collaboration: whether this thought takes Tinks from others (the last answer of /people). */
let collabOn = false;
function nowLine(s: Share): string {
  const n = s.members.length;
  const editors = n ? `you and ${plural(n, "person", "people")} who can edit` : "only you";
  if (s.visibility === "public") return collabOn ? "Anyone with its address can read it; anyone signed in can add Tinks and change their own." : `Anyone with its address can read it; ${n ? `you and ${plural(n, "person", "people")} who can edit` : "only you"} can change it.`;
  if (s.visibility === "invite") return `${editors[0]!.toUpperCase()}${editors.slice(1)}${s.links.view ? ", and anyone holding the view link," : ""} can open it${s.links.edit ? "; whoever opens the edit link and signs in can edit it" : ""}.`;
  return n ? `Only you and ${plural(n, "person", "people")} who can edit can open it.` : "Only you can open it.";
}

function openShare(): void {
  const hx = host!;
  if (hx.info.role !== "owner") return hx.toast(`Only @${hx.live.h}, who owns this thought, can change who sees it.`);
  if (document.querySelector("dialog.chrome-share")) return;
  const { body, dlg } = dialog("chrome-share", "Who can see this");
  let s: Share | null = null;
  let role: Role = "view";
  let busy = false;
  const err = errLine();
  let people: People | null = null;
  // Open collaboration's part comes on its own, after: the choices never wait for it.
  const loadPeople = () => Promise.all([
    door<People>(`${fieldPath()}/people`).catch(() => null),
    door<{ contributions?: Waiting[] }>(`/api/collective/field/${enc(hx.live.h)}/${enc(hx.live.s)}`).catch(() => null),
  ]).then(([p, c]) => {
    people = p ? { ...p, list: (c?.contributions ?? []).filter((x) => x.status === "pending" || !x.status) } : null;
    collabOn = !!p?.on;
    if (s) draw();
  });
  const load = () => {
    void loadPeople();
    return door<Share>(`${fieldPath()}/share`).then((j) => ((s = lastShare = j), draw()), (e) => say(err, e));
  };
  shareOpen = () => void load();
  dlg.addEventListener("close", () => (shareOpen = null));

  const act = async (run: () => Promise<unknown>, then?: () => void) => {
    if (busy) return;
    busy = true;
    err.hidden = true;
    try {
      await run();
      await load();
      then?.();
    } catch (e) {
      say(err, e);
    } finally {
      busy = false;
    }
  };

  const OPTS: Array<[Visibility, string, string]> = [
    ["private", "Private", "Only you, and people you let edit."],
    ["invite", "Invite", "Only people you give a link to."],
    ["public", "Public", "Anyone. It can show on the Collective."],
  ];

  function draw(): void {
    if (!s) return;
    const sv = s;
    const focusWas = (document.activeElement as HTMLElement | null)?.dataset?.k;
    const group = h("div", { class: "chrome-vis", role: "radiogroup", "aria-label": "Who can see it" });
    for (const [v, name, what] of OPTS) {
      const b = h("button", { type: "button", class: "seg-btn chrome-opt", role: "radio", "aria-checked": String(sv.visibility === v), "data-k": `vis-${v}` },
        h("span", { class: "chrome-opt-n", text: name }), h("span", { class: "chrome-opt-w", text: what }));
      b.tabIndex = sv.visibility === v ? 0 : -1;
      b.addEventListener("click", () => {
        if (sv.visibility === v) return;
        const go = () => void act(() => post(`${fieldPath()}/visibility`, { visibility: v }), () => hx.toast(DONE[v]));
        if (v === "invite") return go();
        void hx.ask(ASK[v](sv.visibility)).then((yes) => yes === true && go());
      });
      group.append(b);
    }
    // Arrows move between the three, as in any radio group.
    group.addEventListener("keydown", (e) => {
      const opts = Array.from(group.querySelectorAll<HTMLElement>(".chrome-opt"));
      const i = opts.indexOf(document.activeElement as HTMLElement);
      const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
      if (!d || i < 0) return;
      e.preventDefault();
      opts[(i + d + opts.length) % opts.length]!.focus();
    });
    const parts: HTMLElement[] = [group, h("p", { class: "chrome-now", role: "status", text: nowLine(sv) })];

    if (sv.visibility === "invite") {
      const seg = h("div", { class: "menu-seg chrome-seg", role: "group", "aria-label": "What the link lets them do" });
      for (const [r, label] of [["view", "Can view"], ["edit", "Can edit"]] as const) {
        const b = h("button", { type: "button", class: "seg-btn", "aria-pressed": String(role === r), text: label, "data-k": `role-${r}` });
        b.addEventListener("click", () => ((role = r), draw()));
        seg.append(b);
      }
      const link = sv.links[role];
      const url = fresh[role];
      const sec = h("div", { class: "dialog-section" }, h("span", { class: "dialog-label", text: "The link" }), seg);
      const renew = btn(link ? "New link" : "Make a link", link ? "btn" : "btn primary", { "data-k": `new-${role}` });
      renew.addEventListener("click", () => void act(async () => {
        const j = await post<{ url: string }>(`${fieldPath()}/links`, { role });
        fresh[role] = j.url;
        // Offered to copy at once: the service cannot show this link again.
      }, () => dlg.querySelector<HTMLElement>(".chrome-link + .btn")?.focus()));
      const stop = btn("Stop it", "btn", { "data-k": `stop-${role}` });
      stop.addEventListener("click", () => void act(async () => {
        await door(`${fieldPath()}/links/${role}`, { method: "DELETE" });
        delete fresh[role];
      }));
      if (link && url) {
        sec.append(copyField(url, role === "edit" ? "The can-edit link" : "The can-view link"),
          h("p", { class: "chrome-small", text: role === "edit" ? "Whoever opens it signs in, then edits with you; their Tinks that run wait for your Adopt. New link: this one stops working at once." : "Whoever holds it can read it as it changes, not change it. New link: this one stops working at once." }),
          h("div", { class: "chrome-acts" }, renew, stop));
      } else if (link) {
        sec.append(h("p", { class: "chrome-small", text: `A ${role === "edit" ? "can-edit" : "can-view"} link was made ${day(link.createdAt)}. It is shown only when it is made: make a new one to copy it (the old one stops working).` }),
          h("div", { class: "chrome-acts" }, renew, stop));
      } else sec.append(h("p", { class: "chrome-small", text: role === "edit" ? "No can-edit link yet." : "No can-view link yet." }), h("div", { class: "chrome-acts" }, renew));
      parts.push(sec);
    }
    if (sv.visibility === "invite" || sv.members.length) {
      const list = h("div", { class: "chrome-members", role: "list", "aria-label": "People who can edit" });
      for (const m of sv.members) {
        const rm = btn("Remove", "btn", { "aria-label": `Remove @${m.name}`, "data-k": `rm-${m.name}` });
        rm.addEventListener("click", () => void act(() => door(`${fieldPath()}/members/${enc(m.name)}`, { method: "DELETE" }).then(() => hx.toast(`@${m.name} can no longer edit this thought.`))));
        list.append(h("div", { class: "chrome-member", role: "listitem" }, h("span", { class: "chrome-member-n", text: `@${m.name}` }), h("span", { class: "chrome-small", text: `since ${day(m.since)}` }), rm));
      }
      if (!sv.members.length) list.append(h("p", { class: "chrome-small", text: "Nobody yet. Whoever opens the can-edit link and signs in is listed here." }));
      parts.push(h("div", { class: "dialog-section" }, h("span", { class: "dialog-label", text: `People who can edit (${sv.members.length} of ${sv.maxMembers})` }), list));
    }
    if (sv.visibility === "public") {
      const tick = h("input", { type: "checkbox", "data-k": "popular" });
      tick.checked = sv.popular;
      tick.addEventListener("change", () => void act(() => post(`${fieldPath()}/visibility`, { popular: tick.checked })));
      parts.push(h("div", { class: "dialog-section" }, h("span", { class: "dialog-label", text: "The address" }), copyField(sv.url, "The address of this thought")),
        h("label", { class: "chrome-check" }, tick, h("span", { text: "Show in Popular" })),
        ...(sv.hidden ? [h("p", { class: "chrome-small", text: "Tinking has taken it off Popular. It stays public at its address." })] : []));
    }
    // Open collaboration: under Public, "Others can add Tinks", the people who did, and the old queue while it has something.
    if (sv.visibility === "public" || (people && people.waiting)) parts.push(collabSection(people, act, () => void load()));
    parts.push(err);
    body.replaceChildren(...parts);
    (focusWas ? body.querySelector<HTMLElement>(`[data-k="${focusWas}"]`) : null)?.focus();
    if (!body.contains(document.activeElement)) group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }
  body.append(h("div", { class: "menu-empty", text: "Loading…" }), err);
  void load();
}

// ---- Open collaboration: the owner's switch, the people who added Tinks, Remove all, Block ----

interface People { on: boolean; public: boolean; paused: boolean; why: string; people: Array<{ name: string; tinks: number; blocked: boolean }>; waiting: number; list?: Waiting[] }
interface Waiting { id: string; contributorHandle: string; payload?: { text?: string }; status?: string }

/** Remove all by @x here: one change, so the thought's Undo brings it back; the toast offers it for 30 seconds. */
async function removeAll(name: string, card = ""): Promise<number> {
  const j = await door<{ removed: number }>(`${fieldPath()}/people/${enc(name)}/tinks${card ? `?card=${enc(card)}` : ""}`, { method: "DELETE" });
  undoToast(card ? "Removed." : `Removed ${plural(j.removed, "Tink")} by @${name}.`);
  return j.removed;
}
function undoToast(text: string): void {
  document.querySelector(".chrome-undo")?.remove();
  const undo = btn("Undo", "btn");
  const el = h("div", { class: "chrome-undo", role: "status" }, h("span", { text }), undo);
  const t = window.setTimeout(() => el.remove(), 30_000);
  undo.addEventListener("click", () => (window.clearTimeout(t), el.remove(), host?.undo?.()));
  document.body.append(el);
}
/** Block asks first, plainly. Account-wide; their Tinks here go. */
async function block(name: string): Promise<boolean> {
  const yes = await host!.ask({ title: `Block @${name}?`, message: `Block @${name}? They can't add Tinks to any of your thoughts, and their Tinks here are removed.`, ok: "Block" });
  if (yes !== true) return false;
  const j = await post<{ removed: number }>("/api/blocks", { handle: name, field: host!.live.s });
  host!.toast(`@${name} is blocked.${j.removed ? ` ${plural(j.removed, "Tink")} removed.` : ""}`);
  return true;
}

function collabSection(p: People | null, act: (run: () => Promise<unknown>) => Promise<void>, again: () => void): HTMLElement {
  const sec = h("div", { class: "dialog-section chrome-collab" });
  if (!p) return sec;
  if (p.public) {
    const tick = h("input", { type: "checkbox", "data-k": "collab", "aria-describedby": "chrome-collab-w" });
    tick.checked = p.on;
    tick.addEventListener("change", () => void act(() => post(`${fieldPath()}/collab`, { on: tick.checked })));
    sec.append(h("label", { class: "chrome-check" }, tick, h("span", { text: "Others can add Tinks" })),
      h("p", { class: "chrome-small", id: "chrome-collab-w", text: p.paused || p.why ? p.why : "Only for public thoughts. You can undo anything they add." }));
  }
  if (p.people.length) {
    const list = h("div", { class: "chrome-members", role: "list", "aria-label": "People who added Tinks" });
    for (const x of p.people) {
      const rm = btn("Remove all", "btn", { "aria-label": `Remove all by @${x.name}`, "data-k": `rma-${x.name}` });
      rm.addEventListener("click", () => void act(() => removeAll(x.name)));
      const bl = btn(x.blocked ? "Blocked" : "Block", "btn", { "aria-label": `Block @${x.name}`, "data-k": `blk-${x.name}` });
      bl.disabled = x.blocked;
      bl.addEventListener("click", () => void block(x.name).then((done) => done && again(), (e) => host!.toast(e instanceof Error ? e.message : String(e))));
      list.append(h("div", { class: "chrome-member", role: "listitem" }, h("span", { class: "chrome-member-n", text: `@${x.name}` }), h("span", { class: "chrome-small", text: plural(x.tinks, "Tink") }), rm, bl));
    }
    sec.append(h("span", { class: "dialog-label", text: `People who added Tinks (${p.people.length})` }), list);
  }
  const waiting = p.list ?? [];
  if (waiting.length) {
    const list = h("div", { class: "chrome-members", role: "list", "aria-label": "Waiting from before" });
    const base = `/api/collective/contributions/${enc(host!.live.h)}/${enc(host!.live.s)}`;
    for (const c of waiting) {
      const yes = btn("Approve", "btn primary");
      yes.addEventListener("click", () => void act(() => post(`${base}/${enc(c.id)}/adopt`, {})));
      const no = btn("Dismiss", "btn");
      no.addEventListener("click", () => void act(() => post(`${base}/${enc(c.id)}/dismiss`, {})));
      list.append(h("div", { class: "chrome-member chrome-wait", role: "listitem" },
        h("span", { class: "chrome-member-n", text: `@${c.contributorHandle}` }), h("span", { class: "chrome-small chrome-wait-t", text: String(c.payload?.text ?? "").slice(0, 120) }), yes, no));
    }
    sec.append(h("span", { class: "dialog-label", text: `Waiting from before (${waiting.length})` }), list);
  }
  return sec;
}

/** On someone else's thought (a collaborator's page): Upvote, Comments and Report, as the one bar has them. */
interface Social { upvotesCount?: number; likesCount?: number; commentsCount?: number; viewer?: { upvoted?: boolean; liked?: boolean }; comments?: Array<{ id: string; authorHandle: string; body: string; canDelete?: boolean }> }
let social: Social | null = null;
const socialBase = () => `/api/collective/${"%s"}/${enc(host!.live.h)}/${enc(host!.live.s)}`;
const socialDoor = (what: string) => socialBase().replace("%s", what);
function fetchSocial(): Promise<void> {
  return door<Social>(socialDoor("field")).then((s) => void (social = s), () => void (social = null));
}
function visitRows(row: (label: string, run: () => void) => HTMLButtonElement): HTMLElement[] {
  const hx = host;
  if (!hx || hx.info.role !== "collab") return [];
  const s = social ?? {};
  const up = !!(s.viewer?.upvoted ?? s.viewer?.liked);
  const n = s.upvotesCount ?? s.likesCount ?? 0;
  return [
    h("div", { class: "menu-sep", role: "separator" }),
    h("div", { class: "menu-label", text: `@${hx.live.h}'s thought` }),
    row(`${up ? "Upvoted" : "Upvote"} · ${n}`, () => void door(socialDoor("upvote"), { method: up ? "DELETE" : "POST", body: "{}" }).then(fetchSocial, (e) => hx.toast(e instanceof Error ? e.message : String(e)))),
    row(`Comments · ${s.commentsCount ?? 0}`, openComments),
    row("Report", openReport),
  ];
}
function openComments(): void {
  const { body } = dialog("chrome-talk", "Comments");
  const list = h("div", { class: "chrome-list", role: "list", "aria-live": "polite" });
  const input = h("input", { class: "dialog-input", maxlength: "1000", placeholder: "Say something", "aria-label": "Your comment" });
  const go = btn("Post", "btn primary");
  const err = errLine();
  const draw = () => {
    const c = social?.comments ?? [];
    list.replaceChildren(...(c.length ? c.map((x) => {
      const r = h("div", { class: "chrome-member", role: "listitem" }, h("span", { class: "chrome-member-n", text: `@${x.authorHandle}` }), h("span", { class: "chrome-talk-b", text: x.body }));
      if (x.canDelete) {
        const del = btn("Remove", "btn");
        del.addEventListener("click", () => void door(`${socialDoor("comments")}/${enc(x.id)}`, { method: "DELETE" }).then(fetchSocial).then(draw, (e) => say(err, e)));
        r.append(del);
      }
      return r;
    }) : [h("p", { class: "chrome-small", text: "No comments yet." })]));
  };
  const send = () => {
    const t = input.value.trim();
    if (!t) return;
    void post(socialDoor("comments"), { body: t }).then(() => ((input.value = ""), fetchSocial())).then(draw, (e) => say(err, e));
  };
  go.addEventListener("click", send);
  input.addEventListener("keydown", (e) => e.key === "Enter" && send());
  body.append(list, err, h("div", { class: "chrome-row" }, input, go));
  draw();
  void fetchSocial().then(draw);
}
function openReport(): void {
  const { body, close } = dialog("chrome-report", "Report");
  const text = h("textarea", { class: "dialog-input", maxlength: "500", "aria-label": "What is wrong with it? (optional)", placeholder: "What is wrong with it? (optional)" });
  const go = btn("Send report", "btn primary");
  const err = errLine();
  const picked = host!.picked?.() ?? "";
  go.addEventListener("click", () => void post("/api/report", { handle: host!.live.h, slug: host!.live.s, reason: text.value.trim().slice(0, 500), ...(picked ? { cardId: picked } : {}) })
    .then(() => (close(), host!.toast("Thank you. The report was sent.")), (e) => say(err, e)));
  body.append(h("p", { class: "chrome-small", text: picked ? "This reports the Tink you selected." : "This reports the whole thought." }), text, err, go);
}

/** The owner's rows in a collaborator's Tink's ⋯. */
function tinkRows(card: TinkRef, close: () => void): HTMLElement[] {
  const hx = host;
  const name = card.meta?.collaborator;
  if (!hx || hx.info.role !== "owner" || !name || card.author !== `agent:${name}`) return [];
  const row = (label: string, run: () => Promise<unknown>, cls = "") => hx.row(label, () => {
    close();
    run().catch((e) => hx.toast(e instanceof Error ? e.message : String(e)));
  }, cls);
  return [
    h("div", { class: "menu-sep", role: "separator" }),
    h("div", { class: "menu-label", text: `Added by @${name}` }),
    row("Remove", () => removeAll(name, card.id)),
    row(`Remove all by @${name} here`, () => removeAll(name)),
    row(`Block @${name}`, () => block(name), "danger"),
  ];
}

// ---- Its own CSS, added once ----
const CSS = `.chrome-has-news{position:relative}
.chrome-has-news::after{content:"";position:absolute;top:3px;right:3px;width:9px;height:9px;border-radius:50%;background:var(--text-primary,currentColor);box-shadow:0 0 0 2px var(--ground,#000);pointer-events:none}
#cloud-status{display:inline-flex;align-items:center;gap:2px;flex-shrink:0}
#cloud-status:empty{display:none}
#cloud-status .btn{display:inline-flex;align-items:center;gap:6px;height:34px;min-height:34px;border:0}
#cloud-status svg{width:15px;height:15px;flex-shrink:0}
.cs-chip{padding:0 12px 0 10px;border-radius:999px;font:600 12px var(--font-mono);background:var(--cs-bg)!important;color:var(--cs-ink)!important}
.cs-chip[data-vis=private]{--cs-bg:rgba(22,101,52,.12);--cs-ink:#166534}
.cs-chip[data-vis=public]{--cs-bg:rgba(225,29,72,.12);--cs-ink:#be123c}
.cs-chip[data-vis=invite]{--cs-bg:var(--chrome-hover);--cs-ink:var(--ink)}
:root[data-theme=dark] .cs-chip[data-vis=private]{--cs-bg:rgba(34,197,94,.16);--cs-ink:#86efac}
:root[data-theme=dark] .cs-chip[data-vis=public]{--cs-bg:rgba(255,46,76,.18);--cs-ink:#fda4af}
.cs-chip:hover{filter:brightness(1.08)}
.cs-link{width:34px;padding:0;justify-content:center}
html.phone #cloud-status .btn{height:44px;min-height:44px}
html.phone .cs-link{width:44px}
html.phone #pill-top-left:has(#cloud-status:not(:empty)) #btn-search{display:none}
@media (max-width:360px){html.phone .cs-chip{width:44px;padding:0;justify-content:center}html.phone .cs-chip span{display:none}}
dialog.chrome-dialog{max-width:min(480px,calc(100vw - 24px));max-height:calc(100dvh - 24px)}
.menu>.menu-list{flex-shrink:0;max-height:min(300px,35vh)}
.chrome-dialog .btn{min-height:36px;padding:6px 12px}
.chrome-dialog .chrome-x{min-height:30px;padding:3px 10px;font-weight:600}
.chrome-row{display:flex;gap:8px;align-items:center}
.chrome-row .dialog-input{flex:1;min-width:0}
.chrome-acts{display:flex;flex-wrap:wrap;gap:8px}
.chrome-a{display:inline-flex;align-items:center;text-decoration:none;color:var(--text-primary)}
.chrome-a.primary{color:var(--void)}
.chrome-vis{display:flex;flex-direction:column;gap:6px}
.chrome-opt{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;padding:10px 14px;border-radius:14px;border-color:var(--chrome-border);line-height:1.3}
.chrome-opt[aria-checked="true"]{border-color:var(--ink);background:var(--chrome-hover);color:var(--ink)}
.chrome-opt-n{font-weight:700}
.chrome-opt-w,.chrome-small,.chrome-field-m,.chrome-tile-m{font:400 12px/1.4 var(--font-sans);color:var(--ink-soft);white-space:normal}
.chrome-opt[aria-checked="true"] .chrome-opt-w{color:inherit}
.chrome-now{margin:0;font-size:13px;line-height:1.45}
.chrome-note{margin:0;padding:9px 11px;border-radius:9px;background:var(--wash-peach);border:1px solid var(--wash-peach-border);font-size:13px;line-height:1.45}
.chrome-note[hidden]{display:none}
.chrome-small{margin:0}
.cs-note{display:inline-flex;align-items:center;min-height:34px;padding:4px 12px;border-radius:999px;background:var(--chrome-hover);font:600 12px/1.25 var(--font-mono);color:var(--ink);max-width:min(56vw,340px)}
@media (max-width:719px){.cs-note{min-height:40px;padding:3px 8px;letter-spacing:-.2px;border-radius:14px;font-size:11px;white-space:normal;max-width:calc(100vw - 132px);min-width:0}#cloud-status:has(.cs-note){flex-shrink:1;min-width:0}#cloud-status .cs-note + .cs-link{display:none}html:has(#cloud-status .cs-note) #btn-field{display:none}}
.chrome-collab{display:flex;flex-direction:column;gap:8px}
.chrome-talk-b{flex:1;min-width:0;overflow-wrap:anywhere}
.chrome-report textarea{min-height:96px;resize:vertical}
.chrome-wait-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chrome-undo{position:fixed;z-index:60;left:50%;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 76px);transform:translateX(-50%);display:flex;align-items:center;gap:12px;max-width:calc(100vw - 24px);padding:8px 8px 8px 16px;border-radius:14px;background:var(--ink);color:var(--void,#fff);font:600 13px/1.3 var(--font-mono)}
.chrome-undo .btn{min-height:44px;color:inherit;border-color:currentColor;background:transparent}
.chrome-seg{padding:0}
.chrome-members{display:flex;flex-direction:column;gap:4px}
.chrome-member{display:flex;align-items:center;gap:10px;padding:2px 0}
.chrome-member-n{font-weight:650;font-size:13px}
.chrome-member .btn{margin-left:auto}
.chrome-member .btn + .btn{margin-left:0}
.chrome-check{display:flex;align-items:center;gap:9px;font-size:13px;cursor:pointer}
.chrome-check input{width:16px;height:16px;margin:0;accent-color:var(--ink)}
.chrome-list{display:flex;flex-direction:column;gap:1px;max-height:min(420px,60dvh);overflow:auto}
.chrome-field{display:flex;flex-direction:column;gap:1px;white-space:normal}
.chrome-field.has-face{display:grid;grid-template-columns:40px 1fr;column-gap:10px;align-items:center}.chrome-field.has-face .chrome-field-m{grid-column:2}
.chrome-face{grid-row:span 2;width:40px;height:40px;border-radius:8px;object-fit:cover;background:var(--chrome-hover)}
.chrome-field-t{font-family:var(--ts-font,inherit)}
.chrome-field-m{font-weight:400}
.chrome-field-t{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chrome-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;max-height:min(480px,60dvh);overflow:auto;padding:2px}
.chrome-tile{display:flex;flex-direction:column;gap:4px;padding:10px 11px;border-radius:14px;border:1px solid var(--chrome-border);background:transparent;color:var(--ink);text-decoration:none;min-height:44px}
.chrome-tile:hover,.chrome-tile:focus-visible{border-color:var(--ink);outline:none}
.chrome-tile-w{font-size:13px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.chrome-tile-t{font-weight:650;font-size:13px}
.chrome-kv{display:flex;flex-direction:column;gap:2px;font-size:13px}
.chrome-dialog a:not(.btn):not(.chrome-tile){color:var(--accent-text)}
.menu>:is(.menu-label,.menu-sep){flex-shrink:0}
html.tk-member :is(.proposal-btn,#btn-adopt-all,#act-adopt,#wire-arm-btn,.chat-action-drop,[data-action=chat-clear]){display:none!important}
html.phone .chrome-dialog :is(.btn,.seg-btn,.chrome-check,.dialog-input),html.phone .chrome-dialog .chrome-x{min-height:44px}
html.phone .chrome-dialog a:not(.btn):not(.chrome-tile){display:inline-flex;align-items:center;min-height:44px}
.chrome-runner{display:inline-flex;align-items:center;gap:6px;margin-left:8px;font-size:12px;color:var(--text-muted);white-space:nowrap}
.chrome-runner i{width:7px;height:7px;border-radius:50%;background:var(--text-muted)}
.chrome-runner.on i{background:#2e9d5b}
@media (pointer:coarse){.chrome-dialog :is(.btn,.seg-btn,.chrome-check,.dialog-input),.chrome-dialog .chrome-x{min-height:44px}.chrome-dialog a:not(.btn):not(.chrome-tile){display:inline-flex;align-items:center;min-height:44px}}`;

/**
 * Beside the Field's name, for its owner: which computer runs its Tinks that need one (the owner's runner,
 * the app's src/cli/runner.ts), or that none is connected. The page never talks to that computer itself.
 */
function runnerLine(): void {
  if (!host) return;
  const info = host.info as ChromeHost["info"] & { runner?: { name: string } | null };
  let line = document.getElementById("chrome-runner");
  if (info.role !== "owner") return void line?.remove();
  if (!line) {
    line = h("span", { id: "chrome-runner", class: "chrome-runner desktop-only", role: "status" });
    // After the status chip (right after the thought's name), so the name and its status stay together.
    (host.status ?? document.getElementById("btn-field"))?.after(line);
  }
  const on = Boolean(info.runner);
  line.classList.toggle("on", on);
  const [text, title] = runnerWords(info.runner as RunnerShown | null);
  line.replaceChildren(h("i"), text);
  line.title = title;
}

type RunnerShown = { name: string; trust?: string; until?: number | null };
/**
 * What the owner's computer says it does here, as it told the service (display only: the computer decides).
 * "AI Tinks run without asking on …" or "Runs without asking on …" when it trusts this Field.
 */
function runnerWords(r: RunnerShown | null): [string, string] {
  if (!r) return ["Needs your computer", "Turn on Run my cloud Tinks in Tinking on your computer (or tinking runner on) to run the /ai and /sh Tinks here."];
  const until = typeof r.until === "number" ? ` until ${new Date(r.until).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "";
  if (r.trust === "field-all" || r.trust === "all-all") return [`Runs without asking on ${r.name}`, `Your computer runs the /ai and /sh Tinks here without asking${until}. Take it back there: tinking runner trust --off`];
  if (r.trust === "field-ai" || r.trust === "all-ai") return [`AI Tinks run without asking on ${r.name}`, `Your computer runs the AI Tinks here without asking${until}; each /sh asks you there. Take it back there: tinking runner trust --off`];
  return [`Runs on ${r.name}`, "Your computer runs the /ai and /sh Tinks here, each after your yes there."];
}

/**
 * The owner's menu row on a cloud Field: ask the owner's computer to trust this Field. Only a request: the
 * computer shows it, and only there is it answered (what may run, and how long, chosen there).
 */
function trustRows(row: (label: string, run: () => void) => HTMLButtonElement): HTMLElement[] {
  const hx = host;
  if (!hx || hx.info.role !== "owner" || !hx.live?.s) return [];
  return [row("Ask my computer to trust this thought", () => void hx.ask({
    title: "Ask your computer to trust this thought?",
    message: "Your computer shows the request; there you choose whether its Tinks run without asking, which ones and for how long. Nothing changes until you answer there.",
    ok: "Ask my computer",
  }).then((yes) => {
    if (yes) void post(`${fieldPath()}/trust-ask`, {}).then(() => hx.toast("Asked. Answer it on your computer: tinking runner pending."), (e: Error) => hx.toast(e.message));
  }))];
}

/** Runs when /app/chrome.js loads. */
// ---------- This browser's Fields move into the account (the browser app's page) ----------

let keepHost: KeepHost | null = null;
/** Kept by the earlier Keep in my account (the browser copy stays): { field: { h, f } }. */
const KEPT = "tinking-kept";
/** Moved: the browser copy is gone, this pointer opens the cloud Field: { field: { h, f } }. */
const MOVED = "tinking-moved";
const ANSWER = (name: string) => `tinking-move:${name}`;
const SIGNED_OUT_LINE = "Saved in this browser only. Sign in to keep it everywhere.";
const read = <T>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) || "null") as T) ?? d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
  } catch {
    // Storage unavailable: asked again next time.
  }
};
type Where = Record<string, { h: string; f: string }>;
let moving = false;
const signInBack = (field: string) => `/signin?back=${enc(`/app/?field=${field}`)}`;
const signedIn = () => (me && me.name ? me.name : null);

function keepRows(close: () => void): HTMLElement[] {
  const k = keepHost;
  if (!k || me === null) return [];
  const row = (label: string, run: () => void) => k.row(label, () => (close(), run()));
  const field = k.field();
  const name = signedIn();
  if (!name) return [row(SIGNED_OUT_LINE, () => location.assign(signInBack(field)))];
  const was = read<Where>(KEPT, {})[field];
  if (was && was.h === name) return [row("In your account: open it", () => location.assign(`/@${enc(was.h)}/${enc(was.f)}`))];
  return [row("Move to my account", () => void moveNow(name, field))];
}

function accountRows(close: () => void): HTMLElement[] {
  const k = keepHost;
  if (!k || !me || !me.name || !me.fields.length) return [];
  return [
    h("div", { class: "menu-label", text: "In your account" }),
    ...me.fields.map((f) => k.row(f.role === "owner" ? f.title : `${f.title} (@${f.handle})`, () => (close(), location.assign(f.url)))),
    h("div", { class: "menu-label", text: "In this browser" }),
  ];
}

const docOf = (field: string) => keepHost?.engine.docOf?.(field) ?? null;

/** Every file the Field points at (attachments and link previews), as publishing counts them. */
function filesOf(doc: FieldDocument): string[] {
  const ids = new Set<string>();
  if (doc.backdrop?.assetId) ids.add(doc.backdrop.assetId);
  for (const c of doc.cards) {
    for (const a of c.meta?.attachments ?? []) if (a.assetId) ids.add(a.assetId);
    for (const u of Object.values(c.meta?.unfurls ?? {})) if (u.previewAssetId) ids.add(u.previewAssetId);
  }
  return [...ids];
}

/**
 * One browser Field into the account: a private cloud Field with the same Tinks, boxes and wires (the keep
 * door), then its files. Only when all of it is stored is the browser copy dropped and a pointer left.
 * "moved", "kept" (a file did not go up, or the Field changed meanwhile: the browser copy stays), "full", or a line.
 */
async function moveOne(name: string, field: string): Promise<string> {
  const k = keepHost!;
  const doc = docOf(field);
  if (!doc) return "That thought is not in this browser.";
  let made: { url: string; field: string };
  try {
    made = await post(`/api/live/${enc(name)}`, { title: doc.title || field, field: doc });
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  let missed = 0;
  for (const id of filesOf(doc)) {
    try {
      const url = k.assetUrl(id);
      if (!url) throw new Error("not here");
      const blob = await (await fetch(url)).blob();
      const buf = await blob.arrayBuffer();
      const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
      const r = await fetch(`/api/live/${enc(name)}/${enc(made.field)}/files/${enc(id)}`, { method: "PUT", body: buf, headers: { "content-type": blob.type || "application/octet-stream", "x-sha256": sha } });
      if (!r.ok) throw new Error(String(r.status));
    } catch {
      missed++;
    }
  }
  const now = docOf(field);
  if (missed || !now || now.revision !== doc.revision) {
    // Not a move: the browser copy stays (nothing is lost), and its menu opens the copy in the account.
    write(KEPT, { ...read<Where>(KEPT, {}), [field]: { h: name, f: made.field } });
    return missed ? `kept:${missed}` : "kept:0";
  }
  write(MOVED, { ...read<Where>(MOVED, {}), [field]: { h: name, f: made.field } });
  await k.engine.request("app_sync", { action: "delete_field", field });
  return "moved";
}

/** The ones that can move now: this browser's own Fields with something in them, not moved or kept already. */
function movable(): Array<{ field: string; tinks: number }> {
  const k = keepHost!;
  const moved = read<Where>(MOVED, {}), kept = read<Where>(KEPT, {});
  const out: Array<{ field: string; tinks: number }> = [];
  for (const field of k.engine.fields?.() ?? []) {
    if (field === "hello" || moved[field] || kept[field]) continue;
    const d = docOf(field);
    if (d && (d.cards.length || d.boxes.length || d.strokes?.length)) out.push({ field, tinks: d.cards.length });
  }
  return out;
}

/** Moves them all (asked once per account in this browser; then on every visit). */
async function moveAll(): Promise<void> {
  const k = keepHost;
  const name = signedIn();
  if (!k || !name || moving) return;
  const answer = localStorage.getItem(ANSWER(name));
  if (answer === "no") return;
  const todo = movable();
  if (!todo.length) return;
  const asked = answer !== "yes";
  if (asked) {
    const n = todo.length;
    const yes = await k.ask({ title: `Move the ${n === 1 ? "thought" : `${n} thoughts`} in this browser into your account?`, message: "They stay private.", ok: "Move them", cancel: "Not these" });
    write(ANSWER(name), yes === true ? "yes" : "no");
    if (yes !== true) return;
  }
  moving = true;
  const current = k.field();
  let movedN = 0, keptN = 0;
  try {
    for (const { field } of todo) {
      const r = await moveOne(name, field);
      if (r === "moved") movedN++;
      else if (r.startsWith("kept:")) keptN++;
    }
  } finally {
    moving = false;
  }
  const parts = [
    movedN ? `Moved ${plural(movedN, "thought")} into your account.` : "",
    keptN ? `${plural(keptN, "thought")} copied, but not every file came along: the browser copy stays.` : "",
  ].filter(Boolean);
  if (parts.length) k.toast(parts.join(" "));
  const there = read<Where>(MOVED, {})[current];
  // The open Field moved: it opens in the account. Else the page reads its Fields again (the list changed).
  window.setTimeout(() => (there ? location.replace(`/@${enc(there.h)}/${enc(there.f)}`) : movedN && location.reload()), parts.length ? 2500 : 0);
}

/** Move to my account, for one Field still in this browser. */
async function moveNow(name: string, field: string): Promise<void> {
  const k = keepHost!;
  k.toast("Moving it into your account…");
  const r = await moveOne(name, field);
  if (r === "moved") {
    const to = read<Where>(MOVED, {})[field]!;
    return location.assign(`/@${enc(to.h)}/${enc(to.f)}`);
  }
  if (r.startsWith("kept:")) return k.toast(r === "kept:0" ? "It changed while it moved: the browser copy stays, and a copy is in your account." : `Copied, but ${plural(Number(r.slice(5)), "file")} did not come along: the browser copy stays.`);
  k.toast(r);
}

function cloudNew(): boolean {
  const k = keepHost;
  const name = signedIn();
  if (!k || !name || localStorage.getItem(ANSWER(name)) !== "yes") return false;
  void post<{ url: string; field: string }>(`/api/live/${enc(name)}`, {}).then((made) => {
    newThought(made.field);
    location.assign(`/@${enc(name)}/${enc(made.field)}`);
  }, (e) => k.toast(e instanceof Error ? e.message : String(e)));
  return true;
}

function created(): void {
  if (me !== false || localStorage.getItem("tinking-saved-line")) return;
  write("tinking-saved-line", "1");
  keepHost?.toast(SIGNED_OUT_LINE);
}

function openMoved(field: string): void {
  const to = read<Where>(MOVED, {})[field];
  void whoAmI().then(() => {
    if (!to) return location.replace("/app/");
    location.replace(signedIn() ? `/@${enc(to.h)}/${enc(to.f)}` : signInBack(field));
  });
}

// ---- the Desk's touches and the avatar's dot (the service's CONTRACT section 33) ----

/** The bell's number (GET /api/bell: the person's own choice of what counts), as last asked. */
let news = 0;
let newsAt = 0;
/**
 * The avatar's dot: on the top left's menu entry (an element marked data-tinking-avatar, else the thought's menu
 * button), with its label saying how many. Never a number in a thought: only the dot.
 */
function drawNews(): void {
  const el = document.querySelector<HTMLElement>("[data-tinking-avatar]") ?? document.getElementById("btn-field");
  if (!el) return;
  el.classList.toggle("chrome-has-news", news > 0);
  if (el.hasAttribute("data-tinking-avatar")) el.setAttribute("aria-label", news ? `Menu, ${news} new ${news === 1 ? "notification" : "notifications"}` : "Menu");
  else if (news) el.setAttribute("aria-description", `${news} new ${news === 1 ? "notification" : "notifications"}`);
  else el.removeAttribute("aria-description");
}
async function askNews(): Promise<void> {
  if (me === false) return;
  newsAt = Date.now();
  try {
    const r = await fetch("/api/bell", { credentials: "same-origin", cache: "no-store" });
    if (!r.ok) return;
    const j = (await r.json()) as { n?: number };
    news = Math.max(0, Math.floor(Number(j.n) || 0));
    drawNews();
  } catch {
    // Asked again when the page comes back.
  }
}
/** This thought was touched (opened, left, a Tink in it): the Desk's order and the hold, at the Tink selected. */
function touchDesk(beacon: boolean): void {
  const hx = host;
  if (!hx || !hx.info.role || hx.info.role === "viewer" || me === false) return;
  const cardId = hx.picked?.() ?? null;
  const body = JSON.stringify({ handle: hx.live.h, field: hx.live.s, ...(cardId ? { cardId } : {}) });
  try {
    if (beacon && navigator.sendBeacon) navigator.sendBeacon("/api/desk/touch", new Blob([body], { type: "application/json" }));
    else void fetch("/api/desk/touch", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body }).catch(() => {});
  } catch {
    // The Desk keeps its last touch.
  }
}
function watchDesk(): void {
  touchDesk(false);
  void askNews();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") touchDesk(true);
    else if (Date.now() - newsAt > 60_000) void askNews();
  });
  window.addEventListener("pagehide", () => touchDesk(true));
  window.setInterval(() => {
    if (document.visibilityState === "visible") void askNews();
  }, 300_000);
}

export function registerChrome(): void {
  if (window.__tinkingChrome) return;
  const style = document.createElement("style");
  style.textContent = CSS.replace(/\n/g, "");
  document.head.append(style);
  window.__tinkingChrome = {
    setup(x) {
      host = x;
      void whoAmI();
      watchDesk();
      if (x.info.role === "collab") void fetchSocial();
      drawStatus();
      runnerLine();
    },
    setupKeep(x) {
      keepHost = x;
      void whoAmI().then(moveAll);
    },
    keepRows,
    accountRows,
    cloudNew,
    created,
    openMoved,
    rows,
    openShare,
    copyLink,
    thoughts: () => (me ? me.fields.map((f) => ({ title: wordsOf(f), words: f.title, url: f.url, here: f.handle === host?.live.h && f.field === host?.live.s })) : []),
    fetchThoughts: () => Promise.all([whoAmI(), fetchFaces()]).then(() => {}),
    openFields,
    newField,
    changed() {
      shareOpen?.();
      drawStatus();
      runnerLine();
    },
    tinkRows,
  };
}
