// Sharing, the account and Your thoughts, in the app's own bars and menus, on the page of a Field
// that lives in the cloud (site build only). Built on its own into /app/chrome.js (scripts/build-site.mjs)
// and loaded only on such a page (live.ts loadChrome), so neither the local app's page nor the browser
// app's page carries any of it. It registers one object, window.__tinkingChrome, and brings its own CSS;
// everything it draws is the app's own menu, dialog and button styles.
//
// The doors (the service's CONTRACT, sections 13 and 16): GET /api/fields,
// GET /api/live/:h/:f/share, POST …/visibility, POST …/links, DELETE …/links/:role, DELETE …/members/:name,
// POST /api/live/:h (a new Field), and the account's forms (sign out, sign out everywhere, delete).
// On the browser app's page (/app/) it moves this browser's Fields into the account once the person says so
// (POST /api/live/:h with the Field file, then its files to PUT /api/live/:h/:f/files/:id), leaving a pointer
// in this browser (localStorage) so /app/?field=<id> opens the cloud Field. CONTRACT section 18.
// A view or edit link's secret exists only in the answer that made it: it is kept in this page's memory for
// as long as the page is open (to be copied again), never stored, and never shown once the page is gone.
import type { AskOptions } from "./kit.js";
import { h, ownWords } from "./kit.js";
import type { Visibility } from "./live.js";
import type { FieldDocument } from "../types.js";
import { faceOf } from "../engine/face.js";
import type { LocalEngine } from "./transport.js";

/** What the app lends this file (no import of app.ts). */
export interface ChromeHost {
  live: { h: string; s: string };
  info: {
    visibility: Visibility;
    role: string;
    me: string;
    public: boolean;
    runs?: Record<string, { s: string; name?: string; at?: number }>;
    streams?: Record<string, string>;
    runner?: { name?: string } | null;
    myRunner?: { name?: string } | null;
  };
  title: () => string;
  socialChanged?: () => void;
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
  /** Story: draw the thought at a chapter read only; with nothing, the thought now again as it was. */
  story?: (state?: { field: FieldDocument; gone?: string[]; chapter?: { cards?: string[]; bbox?: number[] | null } }) => void;
  /** A request id of this page's own, so its Undo takes back what Story brought back. */
  rid?: () => string;
  /** The camera, and a move to another (animated, at once with reduced motion). */
  cam?: (to?: { x: number; y: number; zoom: number }) => { x: number; y: number; zoom: number };
  doc?: () => FieldDocument;
  focusCard?: (id: string) => void;
  runCard?: (id: string) => void;
  cancelCard?: (id: string) => void;
  addCard?: (text: string) => void;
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
  /**
   * A thought from a link or a file was just kept. Signed in with nothing locked: onto the Desk. With a command or an
   * AI Tink still locked it stays here (the account's copy would make them the person's): adopt each, then move it.
   */
  kept(field: string, locked: number): void;
  /** A collaborator's rows about this thought, for More: Upvote, Comments, Report. */
  rows(close: () => void): HTMLElement[];
  tinkUpvote?(cardId: string, button: HTMLButtonElement): void;
  /** The thought menu's header line after "Private · 14 Tinks": the owner's computer (tap: ask it to trust this thought). */
  /** `needs`: a Tink here runs only on a computer (without one connected, the line says so only then). */
  runner(close: () => void, needs?: boolean): HTMLElement | null;
  /** Story's row (the thought menu, or a Tink's ⋯ with its id): only when the service says Story is there. */
  storyRow?(close: () => void, cardId?: string): HTMLElement[];
  openShare(): void;
  /** Copies the right link for this thought, and says which. */
  copyLink(): void;
  /** The account's thoughts, as last asked (for Search), and asking again. */
  thoughts(): Array<{ title: string; words?: string; url: string; here: boolean }>;
  fetchThoughts(): Promise<void>;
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

interface MyField { handle: string; field: string; title: string; visibility: Visibility; listed?: boolean; role: "owner" | "member"; tinks: number; updatedAt: string; url: string }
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
let me: { name: string | null; fields: MyField[] } | false | null = null;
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
    const j = await door<{ name: string | null; fields: MyField[] }>("/api/fields");
    me = j;
    if (host && j.name) host.info.me = j.name;
  } catch (e) {
    if ((e as { status?: number }).status === 401) me = false;
  }
}

// ---- small pieces ----

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
};
const VIS_WORD: Record<Visibility | "link", string> = { private: "Private", invite: "Link only", public: "Public", link: "Unlisted" };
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
  p.textContent = ownWords(e);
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
      hx.toast(ownWords(e));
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

/** False for a public thought kept off the Collective (Unlisted), from the last answer about it. */
function listed(): boolean {
  const hx = host!;
  if (hx.info.visibility !== "public") return true;
  if (lastShare) return lastShare.popular !== false;
  const mine = me ? me.fields.find((f) => f.handle === hx.live.h && f.field === hx.live.s) : null;
  return mine?.listed !== false;
}

/**
 * Who can see it. The socket says only public or not; for Link only (invite), the last answer about sharing (the owner's)
 * or the list of my thoughts (an owner's or a member's) says which.
 */
function seen(): Visibility {
  const hx = host!;
  if (hx.info.visibility === "public") return "public";
  const mine = me ? me.fields.find((f) => f.handle === hx.live.h && f.field === hx.live.s) : null;
  const v = lastShare?.visibility ?? mine?.visibility ?? hx.info.visibility;
  return v === "public" ? hx.info.visibility : v;
}

/** Beside the thought's name: its status (a chip that opens the choices) and Copy link. */
function drawStatus(): void {
  const hx = host;
  if (!hx) return;
  const at = hx.status;
  if (!hx.info.role) return void at.replaceChildren();
  document.documentElement.dataset.role = hx.info.role;
  // Someone else's thought (a collaborator's page, a member's): whose it is, and what they can do here. A member's opens
  // who else can edit and who is here now.
  if (hx.info.role === "collab" || hx.info.role === "member") {
    if (!at.querySelector(".cs-note")) {
      const link = btn("", "btn cs-link", { "aria-label": "Copy link", title: "Copy link" });
      link.append(svg(ICON.link));
      link.addEventListener("click", copyLink);
      const text = `@${hx.live.h}'s thought · you can ${hx.info.role === "collab" ? "add Tinks" : "edit"}`;
      const note = hx.info.role === "collab" ? h("span", { class: "cs-note", role: "note", title: text, text }) : btn(text, "btn cs-note", { "aria-haspopup": "dialog", title: text });
      if (hx.info.role === "member") note.addEventListener("click", () => void openWho());
      const act = makeStatusBtn();
      at.replaceChildren(note, link, act);
    }
    syncStatusBtn();
    return;
  }
  at.querySelector(".cs-note")?.parentElement?.replaceChildren();
  const v = listed() ? seen() : "link";
  const owner = hx.info.role === "owner";
  let chip = at.querySelector<HTMLButtonElement>(".cs-chip");
  let link = at.querySelector<HTMLButtonElement>(".cs-link");
  let act = at.querySelector<HTMLButtonElement>(".cs-act");
  if (!chip || !link || !act) {
    chip = btn("", "btn cs-chip", { "aria-haspopup": "dialog" });
    chip.addEventListener("click", openShare);
    link = btn("", "btn cs-link", { "aria-label": "Copy link", title: "Copy link" });
    link.append(svg(ICON.link));
    link.addEventListener("click", copyLink);
    act = makeStatusBtn();
    at.replaceChildren(chip, link, act);
  }
  syncStatusBtn();
  if (chip.dataset.vis !== v) {
    chip.dataset.vis = v;
    chip.replaceChildren(svg(ICON[v]), h("span", { text: VIS_WORD[v] }));
  }
  const words = owner ? "change who can see it" : `only @${hx.live.h} can change it`;
  chip.setAttribute("aria-label", `${VIS_WORD[v]}: ${words}`);
  chip.title = `${VIS_WORD[v]}. ${owner ? "Who can see this" : `Only @${hx.live.h} can change who sees it`}`;
}

/** One tap: the thought's address (or, while it is Link only, the view link made on this page), and what it lets others do. */
/** A member's: whose thought, that they can edit it, who else can, who is here now (the Desk's own row, asked on the press). */
async function openWho(): Promise<void> {
  const hx = host!;
  const { body } = dialog("chrome-who", `@${hx.live.h}'s thought`);
  const lines = h("div", { class: "chrome-small", role: "status", text: "…" });
  const err = errLine();
  const v = seen();
  body.append(h("p", { text: `You can edit it. ${v === "public" ? "It is public: anyone with its address can read it" : v === "invite" ? "The people who can edit it, and anyone with its view link, can open it" : "It stays private: only the people who can edit it see it"}. Only @${hx.live.h} can change that.` }), lines, err);
  const names = (l: string[]) => l.map((n) => `@${n}`).join(", ");
  try {
    type Row = { owner: string; field: string; members?: string[]; here?: string[]; hereAi?: string[] };
    const j = await door<{ shared?: { withYou?: Row[] } }>("/api/desk?f=shared");
    const r = j.shared?.withYou?.find((x) => x.owner === hx.live.h && x.field === hx.live.s);
    const others = (r?.members ?? []).filter((n) => n !== hx.live.h);
    const here = [...(r?.here ?? []).map((n) => `@${n}`), ...(r?.hereAi ?? [])];
    lines.replaceChildren(
      h("p", { text: `Can edit: @${hx.live.h} (owner)${others.length ? `, ${names(others)}` : ""}, and you.` }),
      h("p", { text: here.length ? `Here now: ${here.join(", ")}.` : "Nobody else is here now." }),
    );
  } catch (e) {
    lines.textContent = "";
    say(err, e);
  }
}

function copyLink(): void {
  const hx = host!;
  const v = seen();
  const view = v === "invite" ? fresh.view : undefined;
  // A Tink selected: its own address (/@h/<thought>/<card>), which opens the thought there with it selected.
  const card = view ? null : hx.picked?.() ?? null;
  const url = view ?? new URL(`/@${hx.live.h}/${hx.live.s}${card ? `/${enc(card)}` : ""}`, location.href).href;
  // Who else can edit is known once Who can see this was read here; until then the line names them too.
  const others = hx.info.role === "member" || (lastShare ? lastShare.members.length > 0 : true);
  const line = v === "public" ? (card ? "Link to this Tink copied." : "Link copied.")
    : view ? "View link copied. Whoever has it can read this thought."
    : v === "invite" ? "Link copied. Others need a view link: make one under Link only."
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
  invite: "Link only. Make a link to give someone.",
  private: "Private. Only you and the people who can edit can open it.",
};

/** Open collaboration: whether this thought takes Tinks from others (the last answer of /people). */
let collabOn = false;
function nowLine(s: Share): string {
  const n = s.members.length;
  const editors = n ? `you and ${plural(n, "person", "people")} who can edit` : "only you";
  if (s.visibility === "public") return collabOn ? "Anyone with its address can read it; anyone signed in with a confirmed address can add Tinks and change their own." : `Anyone with its address can read it; ${n ? `you and ${plural(n, "person", "people")} who can edit` : "only you"} can change it.`;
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
    return door<Share>(`${fieldPath()}/share`).then((j) => ((s = lastShare = j), draw(), drawStatus()), (e) => say(err, e));
  };
  shareOpen = () => void load();
  dlg.addEventListener("close", () => (shareOpen = null));
  // Invite by name (CONTRACT section 37): the service's element, beside the people who can edit. Until (or unless)
  // its script loads it is an empty element of no size, so the dialog is as it was.
  const invite = document.createElement("tinking-invite");
  invite.dataset.handle = hx.live.h;
  invite.dataset.field = hx.live.s;
  invite.addEventListener("tinking-invite:change", () => void load());
  let inviteReady = !!customElements.get("tinking-invite");
  if (!inviteReady) {
    if (!document.querySelector('script[src="/assets/invite.js"]')) document.head.append(h("script", { type: "module", src: "/assets/invite.js" }));
    void customElements.whenDefined("tinking-invite").then(() => ((inviteReady = true), dlg.open && draw()));
  }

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

  // Public (CONTRACT 68, as the Collective's composer, section 65): how to hear when someone uses the work (only on a
  // person's first two public thoughts, as GET /api/hear says) and Show someone; the service's /assets/warm.js.
  const warm = h("div", { class: "dialog-section" });
  const warmUp = () => {
    const w = (window as unknown as { TinkingWarm?: { mount(el: HTMLElement, o: { field: string }): void } }).TinkingWarm;
    if (w) return w.mount(warm, { field: hx.live.s });
    if (!document.querySelector('script[src="/assets/warm.js"]')) document.head.append(Object.assign(h("script", { src: "/assets/warm.js" }), { onload: warmUp }));
  };

  const OPTS: Array<[Visibility, string, string]> = [
    ["private", "Private", "Only you, and people you let edit."],
    ["invite", "Link only", "Only people you give a link to."],
    ["public", "Public", "Anyone. It can show on the Collective."],
  ];

  function draw(): void {
    if (!s) return;
    const sv = s;
    const focusWas = (document.activeElement as HTMLElement | null)?.dataset?.k;
    const group = h("div", { class: "chrome-vis", role: "radiogroup", "aria-label": "Who can see it" });
    // Public means on the Collective. A public thought kept off it (popular off) is Unlisted: anyone with the
    // address, not listed. That third choice shows only while it is the setting (DESIGN-17 section 4).
    const now: Visibility | "link" = sv.visibility === "public" && !sv.popular ? "link" : sv.visibility;
    const opts: Array<[Visibility | "link", string, string]> = now === "link" ? [...OPTS, ["link", "Unlisted", "Anyone with its address. Not on the Collective."]] : OPTS;
    for (const [v, name, what] of opts) {
      const b = h("button", { type: "button", class: "seg-btn chrome-opt", role: "radio", "aria-checked": String(now === v), "data-k": `vis-${v}` },
        h("span", { class: "chrome-opt-n", text: name }), h("span", { class: "chrome-opt-w", text: what }));
      b.tabIndex = now === v ? 0 : -1;
      b.addEventListener("click", () => {
        if (now === v || v === "link") return;
        const go = () => void act(() => post(`${fieldPath()}/visibility`, { visibility: v, ...(v === "public" ? { popular: true } : {}) }), () => hx.toast(DONE[v]));
        if (v === "invite") return go();
        if (now === "link" && v === "public") return go();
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
      const stop = btn("Revoke link", "btn", { "data-k": `stop-${role}` });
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
    if (sv.visibility === "invite" || sv.members.length || inviteReady) {
      const list = h("div", { class: "chrome-members", role: "list", "aria-label": "People who can edit" });
      for (const m of sv.members) {
        const rm = btn("Remove", "btn", { "aria-label": `Remove @${m.name}`, "data-k": `rm-${m.name}` });
        rm.addEventListener("click", () => void act(() => door(`${fieldPath()}/members/${enc(m.name)}`, { method: "DELETE" }).then(() => hx.toast(`@${m.name} can no longer edit this thought.`))));
        list.append(h("div", { class: "chrome-member", role: "listitem" }, h("span", { class: "chrome-member-n", text: `@${m.name}` }), h("span", { class: "chrome-small", text: `since ${day(m.since)}` }), rm));
      }
      if (!sv.members.length) list.append(h("p", { class: "chrome-small", text: sv.visibility !== "invite" ? "Nobody yet." : "Nobody yet. Whoever opens the can-edit link and signs in is listed here." }));
      parts.push(h("div", { class: "dialog-section" }, h("span", { class: "dialog-label", text: `People who can edit (${sv.members.length} of ${sv.maxMembers})` }), list, invite));
    }
    if (now === "public" && hx.info.role === "owner") warmUp(), parts.push(warm);
    if (sv.visibility === "public" && sv.hidden) parts.push(h("p", { class: "chrome-small", text: "Tinking has taken it off the Collective. It stays public at its address." }));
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
      bl.addEventListener("click", () => void block(x.name).then((done) => done && again(), (e) => host!.toast(ownWords(e))));
      list.append(h("div", { class: "chrome-member", role: "listitem" }, h("span", { class: "chrome-member-n", text: `@${x.name}` }), h("span", { class: "chrome-small", text: `${plural(x.tinks, "Tink")} here` }), rm, bl));
    }
    sec.append(h("span", { class: "dialog-label", text: `People who added Tinks (${p.people.length})` }), list);
  }
  const waiting = p.list ?? [];
  if (waiting.length) {
    const list = h("div", { class: "chrome-members", role: "list", "aria-label": "Pending contributions" });
    const base = `/api/collective/contributions/${enc(host!.live.h)}/${enc(host!.live.s)}`;
    for (const c of waiting) {
      const yes = btn("Approve", "btn primary");
      yes.addEventListener("click", () => void act(() => post(`${base}/${enc(c.id)}/adopt`, {})));
      const no = btn("Dismiss", "btn");
      no.addEventListener("click", () => void act(() => post(`${base}/${enc(c.id)}/dismiss`, {})));
      list.append(h("div", { class: "chrome-member chrome-wait", role: "listitem" },
        h("span", { class: "chrome-member-n", text: `@${c.contributorHandle}` }), h("span", { class: "chrome-small chrome-wait-t", text: String(c.payload?.text ?? "").slice(0, 120) }), yes, no));
    }
    sec.append(h("span", { class: "dialog-label", text: `Pending contributions (${waiting.length})` }), list);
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
function tinkUpvote(cardId: string, button: HTMLButtonElement): void {
  const hx = host;
  if (!hx?.info.public || !button.isConnected) return;
  const target = `${socialDoor("field")}?cardId=${enc(cardId)}`;
  const read = async () => {
    const s = await door<Social>(target);
    return Boolean(s.viewer?.upvoted ?? s.viewer?.liked);
  };
  let current: Promise<boolean | null> | null = read().catch(() => null);
  const reflect = (up: boolean) => {
    button.setAttribute("aria-pressed", String(up));
    button.setAttribute("aria-label", up ? "Remove upvote" : "Upvote this Tink");
  };
  reflect(false);
  void current.then((up) => { if (up !== null) reflect(up); });
  button.addEventListener("click", async () => {
    if (button.disabled || !hx.info.public) return;
    button.disabled = true;
    try {
      const before = (await current) ?? await read();
      const r = await door<{ upvoted?: boolean; liked?: boolean }>(socialDoor("upvote"), {
        method: before ? "DELETE" : "POST", body: JSON.stringify({ cardId }),
      });
      const after = Boolean(r.upvoted ?? r.liked);
      current = Promise.resolve(after);
      reflect(after);
    } catch (e) {
      current = null;
      hx.toast(e instanceof Error ? e.message : String(e));
    } finally {
      button.disabled = false;
    }
  });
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
    row(`${up ? "Upvoted" : "Upvote"} · ${n}`, () => void door(socialDoor("upvote"), { method: up ? "DELETE" : "POST", body: "{}" }).then(fetchSocial, (e) => hx.toast(ownWords(e)))),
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
  let sending = false;
  const send = () => {
    const t = input.value.trim();
    if (!t || sending) return;
    sending = true;
    go.disabled = true;
    err.hidden = true;
    void post(socialDoor("comments"), { body: t })
      .then(() => ((input.value = ""), fetchSocial()))
      .then(draw, (e) => say(err, e))
      .finally(() => { sending = false; go.disabled = false; });
  };
  go.addEventListener("click", send);
  input.addEventListener("keydown", (e) => e.key === "Enter" && !e.isComposing && send());
  body.append(list, err, h("div", { class: "chrome-row" }, input, go));
  draw();
  input.focus();
  void fetchSocial().then(draw);
}
function openReport(): void {
  const { body, close } = dialog("chrome-report", "Report");
  const text = h("textarea", { class: "dialog-input", maxlength: "500", "aria-label": "What is wrong with it? (optional)", placeholder: "What is wrong with it? (optional)" });
  const go = btn("Send report", "btn primary");
  const err = errLine();
  const picked = host!.picked?.() ?? "";
  let sending = false;
  go.addEventListener("click", () => {
    if (sending) return;
    sending = true;
    go.disabled = true;
    err.hidden = true;
    void post("/api/report", { handle: host!.live.h, slug: host!.live.s, reason: text.value.trim().slice(0, 500), ...(picked ? { cardId: picked } : {}) })
      .then(() => (close(), host!.toast("Thank you. The report was sent.")), (e) => say(err, e))
      .finally(() => { sending = false; go.disabled = false; });
  });
  body.append(h("p", { class: "chrome-small", text: picked ? "This reports the Tink you selected." : "This reports the whole thought." }), text, err, go);
  text.focus();
}

/** The owner's rows in a collaborator's Tink's ⋯. */
function tinkRows(card: TinkRef, close: () => void): HTMLElement[] {
  const hx = host;
  const name = card.meta?.collaborator;
  if (!hx || hx.info.role !== "owner" || !name || card.author !== `agent:${name}`) return [];
  const row = (label: string, run: () => Promise<unknown>, cls = "") => hx.row(label, () => {
    close();
    run().catch((e) => hx.toast(ownWords(e)));
  }, cls);
  return [
    h("div", { class: "menu-sep", role: "separator" }),
    h("div", { class: "menu-label", text: `Added by @${name}` }),
    row("Remove", () => removeAll(name, card.id), "danger"),
    row(`Remove all by @${name} here`, () => removeAll(name), "danger"),
    row(`Block @${name}`, () => block(name), "danger"),
  ];
}

// ---- Its own CSS, added once ----
const CSS = `.tk-lf{display:grid;gap:6px;padding:10px 12px;border:1px solid var(--border-strong);border-radius:10px;color:var(--text-primary);text-decoration:none}
.tk-lf img{width:100%;max-height:240px;object-fit:cover}
.tk-lf b{color:var(--text-primary);font:var(--ts-weight,600) var(--ts-size,17px)/1.3 var(--ts-font,inherit)}
.tk-lf small,.tk-ph{font:12px var(--font-mono);color:var(--text-muted)}
.tk-ph{position:absolute;width:240px;height:90px;display:grid;place-items:center;border:1.5px dashed var(--border-strong);border-radius:11px}
.chrome-story-out{pointer-events:none;animation:chrome-story-out .16s forwards}@keyframes chrome-story-out{to{opacity:0}}
html.tks-on :is(#pill-top-left,#pill-top-right,#pill-bottom-left,#pill-bottom-right,.corner-pill,#focus-banner,#sketch-toolbar,#studio-popover,#wire-pill,#tinking-version,.tk-v){visibility:hidden}
.tkm-btn{position:relative;width:44px;height:44px;flex:none;display:inline-flex;align-items:center;justify-content:center;padding:0;border-radius:50%;border:1px solid var(--chrome-border);background:var(--chrome-bg);color:var(--ink);cursor:pointer;font:700 16px/1 var(--font-mono)}
.tkm-btn img{position:absolute;inset:0;width:100%;height:100%;border-radius:50%;object-fit:cover}
.tkm-btn:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.chrome-has-news{position:relative}
.chrome-has-news::after{content:"";position:absolute;top:2px;right:2px;width:9px;height:9px;border-radius:50%;background:var(--text-primary,currentColor);box-shadow:0 0 0 2px var(--ground,#000);pointer-events:none}
#cloud-status{display:inline-flex;align-items:center;gap:2px;flex-shrink:0}
#cloud-status:empty{display:none}
#cloud-status .btn{display:inline-flex;align-items:center;gap:6px;height:34px;min-height:34px;border:0}
#cloud-status svg{width:15px;height:15px;flex-shrink:0}
.cs-chip{padding:0 12px 0 10px;border-radius:999px;font:600 12px var(--font-mono);background:linear-gradient(var(--cs-bg) 0 0),var(--chrome-bg)!important;color:var(--cs-ink)!important}
#pill-top-left .cs-link{width:44px;padding:0!important;justify-content:center}
.cs-chip[data-vis=private]{--cs-bg:rgba(22,101,52,.12);--cs-ink:#166534}
.cs-chip[data-vis=public]{--cs-bg:rgba(225,29,72,.12);--cs-ink:#be123c}
.cs-chip:is([data-vis=invite],[data-vis=link]){--cs-bg:var(--chrome-hover);--cs-ink:var(--ink)}
:root[data-theme=dark] .cs-chip[data-vis=private]{--cs-bg:rgba(34,197,94,.16);--cs-ink:#86efac}
:root[data-theme=dark] .cs-chip[data-vis=public]{--cs-bg:rgba(255,46,76,.18);--cs-ink:#fda4af}
.cs-chip:hover{filter:brightness(1.08)}
html.phone #cloud-status .btn{height:44px;min-height:44px}
@media (max-width:480px){html.phone .cs-chip{width:44px;padding:0;justify-content:center}html.phone .cs-chip span{display:none}html.phone .cs-act:not(.is-running):not(.is-error){width:44px;padding:0;justify-content:center}html.phone .cs-act:not(.is-running):not(.is-error) .cs-act-lbl,html.phone .cs-act:not(.is-running):not(.is-error) .cs-act-dot{display:none}html.phone .cs-act:not(.is-running):not(.is-error) svg{display:block}}
.cs-act svg{display:none;width:15px;height:15px;flex-shrink:0}
dialog.chrome-dialog{max-width:min(480px,calc(100vw - 24px));max-height:calc(100dvh - 24px)}
.menu>.menu-list{flex-shrink:0;max-height:min(300px,35vh)}
.chrome-dialog .btn{min-height:36px;padding:6px 12px}
.chrome-dialog .chrome-x{min-height:30px;padding:3px 10px;font-weight:600}
.chrome-row{display:flex;gap:8px;align-items:center}
.chrome-row .dialog-input{flex:1;min-width:0}
.chrome-acts{display:flex;flex-wrap:wrap;gap:8px}
.chrome-vis{display:flex;flex-direction:column;gap:6px}
.chrome-opt{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;padding:10px 14px;border-radius:14px;border-color:var(--chrome-border);line-height:1.3}
.chrome-opt[aria-checked="true"]{border-color:var(--ink);background:var(--chrome-hover);color:var(--ink)}
.chrome-opt-n{font-weight:700}
.chrome-opt-w,.chrome-small,.chrome-field-m{font:400 12px/1.4 var(--font-sans);color:var(--ink-soft);white-space:normal}
.chrome-opt[aria-checked="true"] .chrome-opt-w{color:inherit}
.chrome-now{margin:0;font-size:13px;line-height:1.45}
.chrome-note{margin:0;padding:9px 11px;border-radius:9px;background:var(--wash-peach);border:1px solid var(--wash-peach-border);font-size:13px;line-height:1.45}
.chrome-note[hidden]{display:none}
.chrome-small{margin:0}
.cs-note{display:inline-flex;align-items:center;min-height:34px;padding:4px 12px;border-radius:999px;border:1px solid var(--chrome-border);background:var(--chrome-bg);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);font:600 12px/1.25 var(--font-mono);color:var(--ink);max-width:min(56vw,340px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button.cs-note{cursor:pointer}
.cs-act{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:4px 11px;border-radius:999px;border:1px solid var(--chrome-border);background:var(--chrome-bg);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);font:600 12px/1.2 var(--font-mono);color:var(--ink);cursor:pointer;white-space:nowrap}
.cs-act:hover{background:var(--chrome-hover)}
.cs-act-dot{width:7px;height:7px;border-radius:50%;background:var(--ink-soft);flex-shrink:0}
.cs-act.is-running .cs-act-dot{background:var(--accent,#3b82f6);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent,#3b82f6) 25%,transparent);animation:cs-pulse 1.3s ease-in-out infinite}
.cs-act.is-error .cs-act-dot{background:var(--danger,#ef4444)}
@keyframes cs-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.cs-drawer-bg{position:fixed;inset:0;z-index:2147482960;background:rgba(0,0,0,.28);display:flex;justify-content:flex-end}
.cs-drawer{width:min(410px,100vw);height:100%;display:flex;flex-direction:column;background:var(--bg-elevated,var(--chrome-bg));color:var(--ink);border-left:1px solid var(--chrome-border);box-shadow:-12px 0 36px rgba(0,0,0,.24);font-family:var(--font-sans)}
.cs-dr-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:calc(14px + env(safe-area-inset-top,0px)) 16px 10px;border-bottom:1px solid var(--chrome-border)}
.cs-dr-title{font:700 14px/1.2 var(--font-sans);margin:0}
.cs-dr-comp{font:500 11px/1.2 var(--font-mono);color:var(--ink-soft);display:inline-flex;align-items:center;gap:5px;padding:2px 0;border:0;background:none;cursor:pointer;text-align:left}
.cs-dr-comp:hover{color:var(--ink)}
.cs-dr-comp i{width:7px;height:7px;border-radius:50%;display:inline-block;background:var(--ink-soft);flex-shrink:0}
.cs-dr-comp.on i{background:var(--success,#22c55e)}
.cs-dr-tabs{display:flex;gap:4px;padding:8px 16px;border-bottom:1px solid var(--chrome-border)}
.cs-dr-tab{flex:1;padding:6px 10px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--ink-soft);font:600 12px/1.2 var(--font-mono);cursor:pointer}
.cs-dr-tab.active{background:var(--chrome-hover);border-color:var(--chrome-border);color:var(--ink)}
.cs-dr-body{flex:1;overflow:auto;padding:12px 16px calc(24px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:14px}
.cs-kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
@media (max-width:360px){.cs-kpi-grid{grid-template-columns:repeat(2,1fr)}}
.cs-kpi{padding:8px 6px;border-radius:10px;border:1px solid var(--chrome-border);background:var(--bg-subtle,transparent);text-align:center}
.cs-kpi b{display:block;font:700 16px/1.15 var(--font-mono)}
.cs-kpi span{font:500 10px/1.2 var(--font-mono);color:var(--ink-soft);text-transform:uppercase;letter-spacing:.03em}
.cs-sec-h{font:700 11px/1.2 var(--font-mono);text-transform:uppercase;letter-spacing:.06em;color:var(--ink-soft);margin:2px 0 6px}
.cs-item{padding:10px 11px;border-radius:10px;border:1px solid var(--chrome-border);background:var(--bg-subtle,transparent);display:flex;flex-direction:column;gap:5px;margin-bottom:7px}
.cs-item.is-err{border-color:color-mix(in srgb,var(--danger,#ef4444) 45%,transparent)}
.cs-item.is-run{border-color:color-mix(in srgb,var(--accent,#3b82f6) 50%,transparent)}
.cs-item-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.cs-item-name{font:650 12.5px/1.3 var(--font-sans);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}
.cs-item-meta{font:500 11px/1.3 var(--font-mono);color:var(--ink-soft);display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.cs-item-snip{font:400 11.5px/1.4 var(--font-mono);color:var(--ink-soft);white-space:pre-wrap;word-break:break-word;max-height:54px;overflow:hidden}
.cs-item-err{font:500 11.5px/1.4 var(--font-mono);color:var(--danger,#ef4444);word-break:break-word}
.cs-item-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}
.cs-mini-btn{padding:3px 9px;border-radius:7px;border:1px solid var(--chrome-border);background:transparent;color:var(--ink);font:600 11px/1.3 var(--font-mono);cursor:pointer}
.cs-mini-btn:hover{background:var(--chrome-hover)}
.cs-mini-btn.danger{color:var(--danger,#ef4444);border-color:color-mix(in srgb,var(--danger,#ef4444) 45%,transparent)}
.cs-mini-btn.primary{background:var(--ink);color:var(--void,#fff);border-color:var(--ink)}
@media (max-width:719px){.cs-note{min-height:40px;padding:3px 10px;letter-spacing:-.2px;font-size:11px;max-width:calc(100vw - 132px);min-width:0;display:block;line-height:32px}#cloud-status:has(.cs-note){flex-shrink:1;min-width:0}#cloud-status .cs-note + .cs-link{display:none}html:has(#cloud-status .cs-note) #btn-field{display:none}}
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
.chrome-field-t{font-family:var(--ts-font,inherit);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chrome-field-m{font-weight:400}
.chrome-dialog a:not(.btn){color:var(--accent-text)}
.menu>:is(.menu-label,.menu-sep){flex-shrink:0}
html.tk-member :is(.proposal-btn,#btn-adopt-all,#act-adopt,#wire-arm-btn,.chat-action-drop,[data-action=chat-clear]){display:none!important}
html.phone .chrome-dialog :is(.btn,.seg-btn,.chrome-check,.dialog-input),html.phone .chrome-dialog .chrome-x{min-height:44px}
html.phone .chrome-dialog a:not(.btn){display:inline-flex;align-items:center;min-height:44px}
.chrome-runner{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:0;border:0;background:none;font:inherit;color:inherit;text-decoration:underline dotted;text-underline-offset:3px;cursor:pointer}
.chrome-runner i{width:7px;height:7px;border-radius:50%;flex:none;background:var(--text-muted)}
.chrome-runner.on i{background:#2e9d5b}
a.card-mention{text-decoration:none;cursor:pointer;border-radius:5px;padding:0 3px;margin:0 -1px;transition:background .12s ease}
a.card-mention:hover{background:color-mix(in srgb,var(--accent-text) 16%,transparent);text-decoration:underline;text-underline-offset:2px}
.tk-mcard{position:fixed;z-index:2147482960;display:flex;align-items:center;gap:10px;min-width:210px;max-width:280px;padding:10px 12px;border-radius:14px;background:var(--bg-surface);border:1px solid var(--border-strong);box-shadow:0 12px 32px rgba(0,0,0,.38);color:var(--text-primary);font:500 13px/1.3 var(--font-sans);pointer-events:auto;text-decoration:none;transition:opacity .12s ease}
.tk-mcard:hover{border-color:var(--accent-text)}
.tk-mav{width:36px;height:36px;border-radius:50%;flex:none;display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--accent-text) 18%,var(--bg-subtle));color:var(--accent-text);font:700 14px/1 var(--font-mono);overflow:hidden;border:1px solid var(--border-subtle)}
.tk-mav img{width:100%;height:100%;object-fit:cover;display:block}
.tk-mmeta{min-width:0;flex:1;display:flex;flex-direction:column;gap:1px}
.tk-mmeta b{font:650 13.5px/1.25 var(--font-sans);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tk-mmeta span{font:500 11.5px/1.25 var(--font-mono);color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tk-mgo{font:600 11px/1 var(--font-mono);color:var(--accent-text);flex:none}
.tk-msug{position:fixed;z-index:2147482970;min-width:220px;max-width:min(300px,calc(100vw - 20px));max-height:220px;overflow:auto;padding:4px;border-radius:12px;background:var(--bg-surface);border:1px solid var(--border-strong);box-shadow:0 12px 32px rgba(0,0,0,.42);display:flex;flex-direction:column;gap:2px}
.tk-msug-item{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:8px;background:transparent;color:var(--text-primary);cursor:pointer;text-align:left;font:500 12.5px/1.2 var(--font-sans)}
.tk-msug-item:hover,.tk-msug-item.active{background:var(--bg-subtle)}
.tk-msug-item .tk-mav{width:24px;height:24px;font-size:11px}
.tk-studio-rich{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px;align-items:center}
.tk-studio-rich:empty{display:none}
.tk-rchip{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:3px 7px 3px 6px;border-radius:999px;font:500 12px/1.2 var(--font-sans);border:1px solid var(--border-subtle);background:var(--bg-subtle);color:var(--text-primary)}
.tk-rchip.is-user{border-color:color-mix(in srgb,var(--accent-text) 32%,transparent);background:color-mix(in srgb,var(--accent-text) 12%,transparent);color:var(--accent-text)}
.tk-rchip.is-tink{border-color:color-mix(in srgb,var(--accent-text) 28%,transparent);background:color-mix(in srgb,var(--accent-text) 10%,var(--bg-subtle))}
.tk-rchip .tk-mav{width:18px;height:18px;font-size:9.5px;border:0}
.tk-rchip-lbl{max-width:190px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tk-rchip-x{border:0;background:none;color:var(--text-muted);cursor:pointer;padding:0 2px;font:700 13px/1 var(--font-mono);border-radius:4px}
.tk-rchip-x:hover{color:var(--text-primary);background:color-mix(in srgb,var(--text-primary) 10%,transparent)}
.tk-side-btn{position:fixed;left:16px;bottom:max(76px,calc(64px + env(safe-area-inset-bottom,0px)));z-index:2147482940;display:inline-flex;align-items:center;gap:7px;min-height:38px;padding:0 14px;border-radius:999px;border:1px solid var(--border-strong);background:color-mix(in srgb,var(--bg-surface) 92%,transparent);backdrop-filter:blur(12px);color:var(--text-primary);font:600 12.5px/1 var(--font-mono);cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.28);transition:border-color .15s,color .15s,transform .15s,opacity .15s}
.tk-side-btn:hover{border-color:var(--accent-text);color:var(--accent-text);transform:translateY(-1px)}
.tk-side-btn .cs-act-dot{background:var(--text-muted)}
.tk-side-btn.is-online .cs-act-dot{background:var(--success,#22c55e)}
.tk-side-drawer{position:fixed;left:16px;bottom:max(122px,calc(110px + env(safe-area-inset-bottom,0px)));z-index:2147482950;width:min(430px,calc(100vw - 24px));height:min(580px,calc(100dvh - 144px));display:flex;flex-direction:column;border-radius:18px;border:1px solid var(--border-strong);background:color-mix(in srgb,var(--bg-surface) 96%,transparent);backdrop-filter:blur(18px);box-shadow:0 20px 54px rgba(0,0,0,.44);overflow:hidden;color:var(--text-primary);font:450 13.5px/1.55 var(--font-sans)}
.tk-side-drawer[hidden]{display:none}
.tk-side-hd{display:flex;align-items:center;gap:8px;padding:10px 12px 10px 14px;border-bottom:1px solid var(--border-subtle);background:color-mix(in srgb,var(--bg-subtle) 55%,transparent)}
.tk-side-title{display:flex;align-items:center;gap:6px;flex:1;min-width:0}
.tk-side-title b{font:650 13px/1.2 var(--font-mono);white-space:nowrap}
.tk-side-badge{font:600 10px/1 var(--font-mono);letter-spacing:.04em;text-transform:uppercase;padding:3px 7px;border-radius:999px;background:color-mix(in srgb,var(--accent-text) 14%,transparent);color:var(--accent-text)}
.tk-side-pill{display:inline-flex;align-items:center;gap:5px;max-width:190px;padding:5px 10px;border-radius:999px;border:1px solid var(--border-subtle);background:var(--bg-subtle);color:var(--text-secondary);font:600 11.5px/1 var(--font-mono);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:border-color .15s,color .15s}
.tk-side-pill:hover,.tk-side-pill[aria-expanded="true"]{border-color:var(--accent-text);color:var(--text-primary)}
.tk-side-close{width:32px;height:32px;flex:none;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:8px;background:transparent;color:var(--text-secondary);font:600 18px/1 var(--font-mono);cursor:pointer}
.tk-side-close:hover{color:var(--text-primary);background:var(--bg-subtle)}
.tk-side-cfg{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:9px 14px;border-bottom:1px solid var(--border-subtle);background:color-mix(in srgb,var(--bg-subtle) 80%,transparent)}
.tk-side-cfg[hidden]{display:none}
.tk-side-cfg select{flex:1;min-width:120px;font:500 11.5px/1.2 var(--font-mono);padding:5px 8px;border-radius:8px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--text-primary)}
.tk-side-cfg .tk-side-clr{padding:5px 9px;border-radius:8px;border:1px solid var(--border-subtle);background:transparent;color:var(--text-secondary);font:600 11px/1 var(--font-mono);cursor:pointer}
.tk-side-cfg .tk-side-clr:hover{border-color:var(--danger);color:var(--danger)}
.tk-side-log{flex:1;min-height:0;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:14px;overscroll-behavior:contain}
.tk-side-empty{margin:auto 0;text-align:center;padding:24px 14px;color:var(--text-secondary);font-size:13px;line-height:1.55;display:flex;flex-direction:column;align-items:center;gap:8px}
.tk-side-empty strong{display:block;color:var(--text-primary);font:650 14px/1.3 var(--font-mono)}
.tk-side-empty code{font:500 12px/1.3 var(--font-mono);padding:2px 6px;border-radius:5px;background:var(--bg-subtle);color:var(--text-primary);border:1px solid var(--border-subtle)}
.tk-side-empty-acts{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-top:4px}
.tk-side-turn{display:flex;flex-direction:column;gap:4px}
.tk-side-turn.u{align-items:flex-end}
.tk-side-turn.a{align-items:flex-start}
.tk-side-who{font:600 11px/1 var(--font-mono);color:var(--text-secondary);padding:0 2px}
.tk-side-msg{overflow-wrap:anywhere;font-size:13.5px;line-height:1.58}
.tk-side-msg.u{max-width:84%;padding:9px 13px;border-radius:16px 16px 4px 16px;white-space:pre-wrap;background:color-mix(in srgb,var(--accent-text) 16%,var(--bg-subtle));border:1px solid color-mix(in srgb,var(--accent-text) 28%,transparent);color:var(--text-primary)}
.tk-side-msg.a{width:100%;padding:2px;color:var(--text-primary)}
.tk-side-msg.e{align-self:stretch;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-radius:12px;color:var(--danger);background:var(--danger-soft);border:1px solid color-mix(in srgb,var(--danger) 35%,transparent);font-size:12.5px}
.tk-side-acts{display:flex;gap:6px;margin-top:2px;flex-wrap:wrap}
.tk-side-acts button{border:1px solid transparent;background:transparent;color:var(--text-secondary);font:600 11px/1 var(--font-mono);cursor:pointer;padding:4px 8px;border-radius:7px;min-width:5.5ch}
.tk-side-acts button:hover{color:var(--text-primary);background:var(--bg-subtle);border-color:var(--border-subtle)}
.tk-side-acts button.is-add{color:var(--accent-text)}
.tk-side-acts button.is-add:hover{background:var(--accent-soft);border-color:color-mix(in srgb,var(--accent) 30%,transparent)}
.tk-side-think{display:inline-flex;align-items:center;gap:7px;font:600 12px/1.2 var(--font-mono);color:var(--text-secondary);padding:6px 0}
.tk-side-dot{width:7px;height:7px;border-radius:50%;background:var(--accent);animation:tkPulse 1.2s ease-in-out infinite}
@keyframes tkPulse{0%,100%{opacity:.35;transform:scale(.85)}50%{opacity:1;transform:scale(1.15)}}
.tk-side-foot{display:flex;align-items:flex-end;gap:8px;padding:10px 12px;border-top:1px solid var(--border-subtle);background:color-mix(in srgb,var(--bg-subtle) 45%,transparent)}
.tk-side-foot textarea{flex:1;min-height:38px;max-height:110px;resize:none;padding:9px 13px;border-radius:18px;border:1px solid var(--border-subtle);background:var(--bg-subtle);color:var(--text-primary);font:450 13.5px/1.38 var(--font-sans);outline:none}
.tk-side-foot textarea:focus{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
.tk-side-foot button{width:36px;height:36px;flex:0 0 36px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;border:0;background:var(--accent);color:var(--on-accent,#fff);font:700 16px/1 var(--font-sans);cursor:pointer;transition:opacity .15s,transform .15s}
.tk-side-foot button:hover:not([disabled]){transform:scale(1.05)}
.tk-side-foot button[disabled]{opacity:.45;cursor:default}
.tk-side-foot button.tk-side-mic{position:relative;background:transparent;color:var(--text-secondary);border:1px solid var(--border-strong)}
.tk-side-foot button.tk-side-mic:hover:not([disabled]){border-color:var(--accent);color:var(--accent-text)}
.tk-side-foot button.tk-side-mic.recording{background:var(--danger);border-color:var(--danger);color:var(--on-accent,#fff)}
.tk-side-foot button.tk-side-mic.recording::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:2px solid var(--danger);pointer-events:none;animation:chatMicPulse 1.35s ease-out infinite}
@media (prefers-reduced-motion:reduce){.tk-side-foot button.tk-side-mic.recording::after,.tk-side-dot,.cs-act.is-running .cs-act-dot{animation:none}}
:is(.tk-side-btn,.tk-side-pill,.tk-side-close,.tk-side-acts button,.tk-side-foot button,.cs-dr-tab,.cs-mini-btn,.cs-act,.cs-dr-comp):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media (max-width:719px){
.tk-side-btn{left:12px;bottom:calc(122px + var(--sb,env(safe-area-inset-bottom,0px)));min-height:44px;padding:0 15px}
body.tk-side-open .tk-side-btn{opacity:0;pointer-events:none}
.tk-side-drawer{left:12px;right:12px;width:auto;max-width:calc(100vw - 24px);bottom:calc(12px + var(--kb,0px) + var(--sb,env(safe-area-inset-bottom,0px)));height:min(560px,calc(var(--vvh,100dvh) - 24px - var(--st,env(safe-area-inset-top,0px)) - var(--sb,env(safe-area-inset-bottom,0px))));max-height:calc(var(--vvh,100dvh) - 24px - var(--st,env(safe-area-inset-top,0px)))}
.tk-side-foot{padding-bottom:max(10px,env(safe-area-inset-bottom,0px))}
.tk-side-foot textarea{font-size:16px}
}
@media (max-width:719px),(pointer:coarse){
.chrome-dialog :is(.btn,.seg-btn,.chrome-check,.dialog-input),.chrome-dialog .chrome-x{min-height:44px}
.chrome-dialog a:not(.btn){display:inline-flex;align-items:center;min-height:44px}
.tk-side-close,.tk-side-foot button{width:44px;height:44px;flex:0 0 44px}
.tk-side-pill,.tk-side-cfg select,.tk-side-cfg .tk-side-clr,.tk-side-acts button,.tk-msug-item,.cs-dr-tab,.cs-mini-btn{min-height:44px;padding-left:11px;padding-right:11px}
.cs-dr-head .btn{min-width:44px;min-height:44px}
}`;

/**
 * The thought menu's header, for its owner: which computer runs its Tinks that need one (the owner's runner,
 * the app's src/cli/runner.ts), or that none is connected. Tapped while one is: ask it to trust this thought.
 * The page never talks to that computer itself.
 */
function runner(close: () => void, needs = true): HTMLElement | null {
  const hx = host;
  if (!hx || hx.info.role !== "owner") return null;
  const r = (hx.info as ChromeHost["info"] & { runner?: RunnerShown | null }).runner ?? null;
  if (!r && !needs) return null;
  const [text, title] = runnerWords(r);
  const b = btn("", `chrome-runner${r ? " on" : ""}`, { title });
  b.append(h("i"), text);
  b.addEventListener("click", () => {
    close();
    if (r) askTrust();
    else openRunnerHelp();
  });
  return b;
}

type RunnerShown = { name: string; trust?: string; until?: number | null };
/**
 * What the owner's computer says it does here, as it told the service (display only: the computer decides).
 * "AI Tinks run without asking on …" or "Runs without asking on …" when it trusts this Field.
 */
function runnerWords(r: RunnerShown | null): [string, string] {
  if (!r) return ["Needs your computer", "AI and command Tinks run on your own computer. Click for setup."];
  const until = typeof r.until === "number" ? ` until ${new Date(r.until).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "";
  if (r.trust === "field-all" || r.trust === "all-all") return [`Runs without asking on ${r.name}`, `Your computer runs AI and command Tinks here automatically${until}. Turn it off on your computer with: tinking runner trust --off`];
  if (r.trust === "field-ai" || r.trust === "all-ai") return [`AI Tinks run without asking on ${r.name}`, `Your computer runs AI Tinks here automatically${until}; commands still ask you first. Turn it off on your computer with: tinking runner trust --off`];
  return [`Runs on ${r.name}`, "Your computer runs AI and command Tinks here, asking your approval each time."];
}

function openRunnerHelp(): void {
  const hx = host!;
  if (document.querySelector("dialog.chrome-runner-help")) return;
  const { body, close } = dialog("chrome-runner-help", "Connect your computer");
  const check = btn("Check connection", "btn");
  check.addEventListener("click", () => {
    check.disabled = true;
    check.textContent = "Checking…";
    void fetchMyRunner().then((r) => {
      if (r) {
        hx.toast(`Connected to ${r.name}.`);
        close();
      } else {
        hx.toast("Still not connected. Start Tinking on your computer, then try again.");
        check.disabled = false;
        check.textContent = "Check connection";
      }
    });
  });
  body.append(
    h("p", { class: "chrome-now", text: "AI and command Tinks run privately on your own computer — never on our servers." }),
    h("p", { class: "chrome-small", text: "Open Tinking on your computer and turn on Run my cloud Tinks, or run this in a terminal:" }),
    copyField("tinking runner on", "Command to connect your computer"),
    h("div", { class: "chrome-acts" }, check),
  );
}

/**
 * The owner's runner line, tapped: ask the owner's computer to trust this Field. Only a request: the
 * computer shows it, and only there is it answered (what may run, and how long, chosen there).
 */
function askTrust(): void {
  const hx = host!;
  void hx.ask({
    title: "Let your computer run Tinks automatically?",
    message: "This sends a request to your computer. There, you can choose whether AI or command Tinks in this thought run without asking each time, and for how long. Nothing changes until you approve it there.",
    ok: "Send request",
  }).then((yes) => {
    if (yes) void post(`${fieldPath()}/trust-ask`, {}).then(() => hx.toast("Request sent. Approve it on your computer in Tinking (or run: tinking runner pending)."), (e: Error) => hx.toast(ownWords(e)));
  });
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
/** Where a browser thought went; `missing`: the files that did not go up (the browser copy still has them). */
type Where = Record<string, { h: string; f: string; missing?: string[] }>;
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
  if (was && was.h === name) return [
    row("In your account: open it", () => location.assign(`/@${enc(was.h)}/${enc(was.f)}`)),
    ...(was.missing?.length ? [row(`Send ${was.missing.length === 1 ? "the missing file" : "the missing files"} again`, () => void sendAgain(field))] : []),
  ];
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
    return ownWords(e);
  }
  const missed = await sendFiles(name, made.field, filesOf(doc));
  const now = docOf(field);
  if (missed.length || !now || now.revision !== doc.revision) {
    // Not a move: the browser copy stays (nothing is lost), and its menu opens the copy in the account.
    write(KEPT, { ...read<Where>(KEPT, {}), [field]: { h: name, f: made.field, ...(missed.length ? { missing: missed } : {}) } });
    return missed.length ? `kept:${missed.length}` : "kept:0";
  }
  write(MOVED, { ...read<Where>(MOVED, {}), [field]: { h: name, f: made.field } });
  await k.engine.request("app_sync", { action: "delete_field", field });
  return "moved";
}

/** Puts these files of this browser into the cloud thought, each tried three times; returns the ones that did not go up. */
async function sendFiles(name: string, to: string, ids: string[]): Promise<string[]> {
  const missed: string[] = [];
  for (const id of ids) {
    for (let t = 0; ; t++) {
      try {
        const url = keepHost!.assetUrl(id);
        if (!url) throw new Error("not here");
        const blob = await (await fetch(url)).blob();
        const buf = await blob.arrayBuffer();
        const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
        const r = await fetch(`/api/live/${enc(name)}/${enc(to)}/files/${enc(id)}`, { method: "PUT", body: buf, headers: { "content-type": blob.type || "application/octet-stream", "x-sha256": sha } });
        if (!r.ok) throw new Error(String(r.status));
        break;
      } catch {
        if (t === 2) {
          missed.push(id);
          break;
        }
        await new Promise((r) => setTimeout(r, 800 * (t + 1)));
      }
    }
  }
  return missed;
}

/** Which files did not go up, as a person knows them: "the picture “Beach day”", "a sound". */
function missingWords(field: string, ids: string[]): string {
  const doc = docOf(field);
  const names = ids.slice(0, 3).map((id) => {
    const card = doc?.cards.find((c) => c.meta?.attachments?.some((a) => a.assetId === id));
    const face = faceOf(card ? { ...card, meta: { ...card.meta, attachments: card.meta!.attachments!.filter((a) => a.assetId === id) } } : null);
    const what = { picture: "picture", sound: "sound", video: "clip" }[face.kind as string] ?? "file";
    return face.words && face.words.toLowerCase() !== what ? `the ${what} “${face.words}”` : `a ${what}`;
  });
  return names.join(", ") + (ids.length > 3 ? ` and ${ids.length - 3} more` : "");
}

/** Its files that did not go up, sent again from this browser's copy. */
async function sendAgain(field: string): Promise<void> {
  const k = keepHost!, was = read<Where>(KEPT, {})[field];
  if (!was?.missing?.length) return;
  k.toast("Sending them again…");
  const left = await sendFiles(was.h, was.f, was.missing);
  write(KEPT, { ...read<Where>(KEPT, {}), [field]: { h: was.h, f: was.f, ...(left.length ? { missing: left } : {}) } });
  k.toast(left.length ? `Still not sent: ${missingWords(field, left)}. They stay in this browser's copy; try again later from this menu.` : "Every file is in your account now.");
}

/** The ones that can move now: this browser's own Fields with something in them, not moved or kept already. */
function movable(): Array<{ field: string; tinks: number }> {
  const k = keepHost!;
  const moved = read<Where>(MOVED, {}), kept = read<Where>(KEPT, {}), from = read<Record<string, string>>("tinking-from", {});
  const out: Array<{ field: string; tinks: number }> = [];
  for (const field of k.engine.fields?.() ?? []) {
    // "hello": the old first-visit thought some browsers still keep; it never goes into an account.
    // A thought from a link or a file moves only once the person keeps it (its arrival line).
    if (field === "hello" || moved[field] || kept[field] || from[field]) continue;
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
  const keptFields: string[] = [];
  try {
    for (const { field } of todo) {
      const r = await moveOne(name, field);
      if (r === "moved") movedN++;
      else if (r.startsWith("kept:")) (keptN++, r !== "kept:0" && keptFields.push(field));
    }
  } finally {
    moving = false;
  }
  const parts = [
    movedN ? `Moved ${plural(movedN, "thought")} into your account.` : "",
    keptN ? `${plural(keptN, "thought")} copied, but not every file came along. ${keptFields.map(keptLine).join(" ")}` : "",
  ].filter(Boolean);
  if (parts.length) k.toast(parts.join(" "));
  const there = read<Where>(MOVED, {})[current];
  // The open Field moved: it opens in the account. Else the page reads its Fields again (the list changed).
  window.setTimeout(() => (there ? location.replace(`/@${enc(there.h)}/${enc(there.f)}`) : movedN && location.reload()), parts.length ? 2500 : 0);
}

/** What did not go up, plainly: which files, that this browser's copy still has them, and where to try again. */
function keptLine(field: string): string {
  const ids = read<Where>(KEPT, {})[field]?.missing ?? [];
  return `In your account, but ${missingWords(field, ids)} did not go up. This browser's copy still has ${ids.length === 1 ? "it" : "them"}: open it here and choose Send ${ids.length === 1 ? "the missing file" : "the missing files"} again in its menu (its name, at the top).`;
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
  if (r.startsWith("kept:")) return k.toast(r === "kept:0" ? "It changed while it moved: the browser copy stays, and a copy is in your account." : keptLine(field));
  k.toast(r);
}

function cloudNew(): boolean {
  const k = keepHost;
  const name = signedIn();
  if (!k || !name || localStorage.getItem(ANSWER(name)) !== "yes") return false;
  void post<{ url: string; field: string }>(`/api/live/${enc(name)}`, {}).then((made) => {
    newThought(made.field);
    location.assign(`/@${enc(name)}/${enc(made.field)}`);
  }, (e) => k.toast(ownWords(e)));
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

// ---- the avatar (DESIGN-17 section 4): first in the top bar, it opens the service's slide-out ----

/**
 * The person's picture (GET /api/menu, the slide-out's own answer), else the first letter; ≡ signed out.
 * It opens the service's slide-out (/assets/menu.js, window.TinkingMenu), loaded on the first press. Without
 * it the button goes home.
 */
function drawAvatar(): void {
  const bar = document.getElementById("pill-top-left");
  if (!bar || document.querySelector("[data-tinking-avatar]")) return;
  const b = btn("", "tkm-btn", { "data-tinking-avatar": "", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-label": "Menu" });
  b.addEventListener("click", () => {
    void menuJs().then(() => (window as unknown as { TinkingMenu?: { open(b: HTMLElement): void } }).TinkingMenu?.open(b), () => {
      if (navigator.onLine) location.assign("/");
      else (host ?? keepHost)?.toast("The menu needs a connection.");
    });
  });
  bar.prepend(b);
  drawNews();
  void door<{ signedIn?: boolean; handle?: string | null; name?: string; avatar?: string | null }>("/api/menu").then((m) => {
    if (!m.signedIn) return void (b.textContent = "≡");
    const name = m.name || m.handle || "";
    b.textContent = name.slice(0, 1).toUpperCase();
    if (m.handle) Object.assign(b.dataset, { me: m.handle, name });
    if (m.avatar) {
      b.dataset.avatar = m.avatar;
      const img = h("img", { src: m.avatar, alt: "" });
      img.onerror = () => img.remove();
      b.append(img);
    }
  }, () => (b.textContent = "≡"));
}
let menuLoad: Promise<unknown> | null = null;
const script = (src: string) => new Promise((done, fail) => {
  const el = h("script", { type: "module", src });
  el.onload = done;
  el.onerror = fail;
  document.head.append(el);
});
function menuJs(): Promise<unknown> {
  return (menuLoad ??= script("/assets/menu.js").catch((e) => ((menuLoad = null), Promise.reject(e))));
}

/**
 * Story (DESIGN-17 section 5): the thought menu's row, and a Tink's "Its story". The service says it is there
 * (`story: true` in GET /api/fields); a public thought's story is anyone's. Its scrubber is the service's
 * /assets/story.js (window.TinkingStory); this page draws each chapter (host.story), read only, and keeps out of its
 * way: no key, paste, drop or press reaches the thought, and Undo after Bring it back is this page's own.
 */
interface StoryApi { open(o: object): void; close(): void; isOpen(): boolean }
const storyApi = () => (window as unknown as { TinkingStory?: StoryApi }).TinkingStory;
let storyWired = false;
function storyRow(close: () => void, cardId?: string): HTMLElement[] {
  const hx = host;
  if (!hx || !((me && (me as { story?: boolean }).story) || hx.info.public)) return [];
  return [hx.row(cardId ? "Its history" : "History", () => {
    const opener = document.activeElement;
    close();
    void script("/assets/story.js").then(() => {
      wireStory(hx);
      storyApi()?.open({ handle: hx.live.h, field: hx.live.s, cardId, opener: opener instanceof HTMLElement && opener.isConnected ? opener : document.getElementById("btn-field"), rid: hx.rid, onUndo: hx.undo });
    }, () => hx.toast("History needs a connection."));
  })];
}
const STORY_EDITS = ".card-install button, .card-todo, .ask-option-btn, .card-followup-send, .chat-send-btn, .chat-action-btn, [data-edit-card], .card-inline-action, .proposal-btn, .fw-audio-tr-btn, .fw-audio-tr-add, .term-focus-input";
// ---- Story's frame: the story fits between Story's top line and its caption, once; a large one follows its chapters ----
type Box4 = [number, number, number, number]; // x0, y0, x1, y1, in the thought
type Cam = { x: number; y: number; zoom: number };
/** Under this the Tinks cannot be read: the frame gives way to the chapter's own Tinks. */
const READABLE = 0.35;
let frame: Box4 | null = null;
let framed = false;
let whole = false;
const grow = (a: Box4 | null, b: Box4 | null): Box4 | null => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
function boundsOf(els: HTMLElement[]): Box4 | null {
  let u: Box4 | null = null;
  for (const el of els) {
    const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
    if (Number.isFinite(x) && Number.isFinite(y)) u = grow(u, [x, y, x + el.offsetWidth, y + el.offsetHeight]);
  }
  return u;
}
/** The boxes of Tinks from the chapter's own data: drawn or not (only Tinks near the view are drawn), the drawn
 *  height when there is one. */
function boundsOfCards(cards: Array<{ id: string; x: number; y: number; w?: number; h?: number }>, ids?: string[]): Box4 | null {
  let u: Box4 | null = null;
  for (const c of cards) {
    if (ids && !ids.includes(c.id)) continue;
    const el = document.querySelector<HTMLElement>(`#world .field-card[data-card-id="${window.CSS.escape(c.id)}"]`);
    u = grow(u, [c.x, c.y, c.x + (el?.offsetWidth || c.w || 240), c.y + (el?.offsetHeight || c.h || 100)]);
  }
  return u;
}
const drawn = (ids?: string[]) =>
  [...document.querySelectorAll<HTMLElement>("#world .field-card[data-card-id], #world .field-box")].filter((el) => !ids || ids.includes(el.dataset.cardId ?? ""));
/** The free area on screen: under Story's top line, above its caption (room for two lines kept), inside the sides. */
function freeArea(): { l: number; t: number; r: number; b: number } {
  const top = document.querySelector(".tks-top")?.getBoundingClientRect();
  const cap = document.querySelector(".tks-cap")?.getBoundingClientRect();
  return { l: 16, t: (top?.bottom ?? 60) + 12, r: window.innerWidth - 16, b: (cap ? Math.min(cap.top, cap.bottom - 64) : window.innerHeight - 200) - 12 };
}
function fitIn(u: Box4, a: ReturnType<typeof freeArea>, zoom?: number): Cam {
  const v = document.getElementById("canvas-viewport")!.getBoundingClientRect();
  const z = zoom ?? Math.min(1, (a.r - a.l) / Math.max(1, u[2] - u[0]), (a.b - a.t) / Math.max(1, u[3] - u[1]));
  return { zoom: z, x: (a.l + a.r) / 2 - v.left - ((u[0] + u[2]) / 2) * z, y: (a.t + a.b) / 2 - v.top - ((u[1] + u[3]) / 2) * z };
}
function shows(u: Box4, c: Cam, a: ReturnType<typeof freeArea>): boolean {
  const v = document.getElementById("canvas-viewport")!.getBoundingClientRect();
  return v.left + c.x + u[0] * c.zoom >= a.l - 1 && v.left + c.x + u[2] * c.zoom <= a.r + 1 && v.top + c.y + u[1] * c.zoom >= a.t - 1 && v.top + c.y + u[3] * c.zoom <= a.b + 1;
}
/** After a chapter is drawn: frame the story once (again only if a chapter reaches outside it); move for the chapter's
 *  own Tinks only when they are out of sight or too small to read. A pan or pinch is left alone until the next chapter. */
function place(hx: ChromeHost, cards: Array<{ id: string; x: number; y: number; w?: number; h?: number }>, ids: string[]): void {
  if (!hx.cam || !storyApi()?.isOpen()) return;
  const a = freeArea();
  const grown = grow(frame, boundsOfCards(cards));
  const reframe = !framed || String(grown) !== String(frame);
  frame = grown;
  framed = true;
  let to: Cam | null = null;
  if (reframe && frame) {
    const f = fitIn(frame, a);
    whole = f.zoom >= READABLE;
    if (whole) to = f;
  }
  const c = to ?? hx.cam();
  const ring = boundsOfCards(cards, ids);
  if (ring && (!shows(ring, c, a) || (!whole && c.zoom < READABLE))) {
    const most = fitIn(ring, a).zoom;
    to = fitIn(ring, a, c.zoom >= READABLE && c.zoom <= most ? c.zoom : most);
  }
  if (to) hx.cam(to);
}

function wireStory(hx: ChromeHost): void {
  if (storyWired) return;
  storyWired = true;
  const on = () => !!storyApi()?.isOpen();
  window.addEventListener("tinking:story-open", (e) => {
    const b = (e as CustomEvent<{ bbox?: number[] | null }>).detail.bbox;
    frame = grow(boundsOf(drawn()), b && b.length === 4 ? [b[0]!, b[1]!, b[0]! + b[2]!, b[1]! + b[3]!] : null);
    framed = false;
  });
  window.addEventListener("tinking:story-state", (e) => {
    const d = (e as CustomEvent).detail;
    hx.story?.(d);
    requestAnimationFrame(() => requestAnimationFrame(() => place(hx, d?.field?.cards ?? [], d?.chapter?.cards ?? [])));
  });
  window.addEventListener("tinking:story-close", () => hx.story?.());
  // Nothing reaches the thought while a chapter is shown: no paste, no drop, no double-click, no control in a Tink.
  const stop = (e: Event) => {
    if (!on()) return;
    const t = e.target as Element | null;
    if (e.type === "click" && !t?.closest?.(`#card-layer :is(${STORY_EDITS})`)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of ["paste", "drop", "dragover", "dblclick", "click", "contextmenu"]) window.addEventListener(type, stop, true);
  // A Tink gone in the chapter after this one fades away where it was (the renderer has already let it go).
  const layer = document.getElementById("card-layer");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (layer) new MutationObserver((list) => {
    if (!on() || still.matches) return;
    for (const m of list) for (const n of m.removedNodes) {
      if (!(n instanceof HTMLElement) || !n.classList.contains("field-card") || !n.dataset.cardId || layer.querySelector(`[data-card-id="${window.CSS.escape(n.dataset.cardId)}"]`)) continue;
      const ghost = n.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-card-id");
      ghost.setAttribute("aria-hidden", "true");
      ghost.classList.add("chrome-story-out");
      layer.append(ghost);
      window.setTimeout(() => ghost.remove(), 180);
    }
  }).observe(layer, { childList: true });
  // A tap on a faded Tink (gone now) offers Bring it back for it.
  layer?.addEventListener("pointerup", (e) => {
    const id = (e.target as Element).closest?.<HTMLElement>(".field-card")?.dataset.cardId;
    if (on() && id) (storyApi() as StoryApi & { pick?(id: string): void })?.pick?.(id);
  });
}

// ---- the Desk's touches and the avatar's dot (the service's CONTRACT section 33) ----

/** The bell's number (GET /api/bell: the person's own choice of what counts), as last asked. */
let news = 0;
let newsAt = 0;
/**
 * The avatar's dot: on the element marked data-tinking-avatar (drawAvatar), with its
 * label saying how many. Never a number in a thought: only the dot.
 */
function drawNews(): void {
  const el = document.querySelector<HTMLElement>("[data-tinking-avatar]");
  if (!el) return;
  el.classList.toggle("chrome-has-news", news > 0);
  el.setAttribute("aria-label", news ? `Menu, ${news} new ${news === 1 ? "notification" : "notifications"}` : "Menu");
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

// ---- Rich @mentions (hover card, clickable profile, autocomplete) & rich Tink-input chips ----
type PersonHit = { name: string; displayName?: string; avatar?: string | null };
const personCache = new Map<string, PersonHit | null>();
const MENTION_IGNORE = new Set(["ai", "claude", "ollama", "agy", "gemini", "codex", "me", "here", "everyone"]);
let richMentionsWired = false;

async function fetchPeople(q: string): Promise<PersonHit[]> {
  try {
    const r = await fetch(`/api/people/suggest?q=${enc(q)}`, { credentials: "same-origin", headers: { accept: "application/json" } });
    if (!r.ok) return [];
    const j = (await r.json()) as { people?: PersonHit[] };
    const list = Array.isArray(j.people) ? j.people : [];
    for (const p of list) personCache.set(p.name.toLowerCase(), p);
    return list;
  } catch {
    return [];
  }
}

async function lookupPerson(handle: string): Promise<PersonHit | null> {
  const k = handle.toLowerCase();
  if (personCache.has(k)) return personCache.get(k) ?? null;
  const list = await fetchPeople(k);
  const exact = list.find((p) => p.name.toLowerCase() === k) ?? null;
  personCache.set(k, exact);
  return exact;
}

function avatarEl(handle: string, avatar?: string | null): HTMLElement {
  const av = h("span", { class: "tk-mav", text: handle.slice(0, 1).toUpperCase() });
  if (avatar) {
    const img = h("img", { src: avatar, alt: "" });
    img.onerror = () => img.remove();
    av.textContent = "";
    av.append(img);
  }
  return av;
}

function wireRichMentions(): void {
  if (richMentionsWired) return;
  richMentionsWired = true;

  // 1) Hover profile card + click-through on any .card-mention
  let cardEl: HTMLElement | null = null;
  let hideTimer: number | null = null;
  let hoverHandle = "";
  const cancelHide = () => { if (hideTimer !== null) { window.clearTimeout(hideTimer); hideTimer = null; } };
  const closeCard = () => { cancelHide(); cardEl?.remove(); cardEl = null; hoverHandle = ""; };
  const scheduleHide = () => { cancelHide(); hideTimer = window.setTimeout(closeCard, 200); };

  const showCard = (anchor: HTMLElement, rawHandle: string) => {
    const handle = rawHandle.replace(/^@/, "").toLowerCase();
    if (!handle || MENTION_IGNORE.has(handle)) return;
    cancelHide();
    if (cardEl && hoverHandle === handle) return;
    closeCard();
    hoverHandle = handle;
    const build = (p: PersonHit | null) => {
      if (hoverHandle !== handle) return;
      cardEl?.remove();
      const a = h("a", { class: "tk-mcard", href: `/@${enc(handle)}` });
      const title = p?.displayName && p.displayName.toLowerCase() !== handle ? p.displayName : `@${handle}`;
      const sub = p?.displayName && p.displayName.toLowerCase() !== handle ? `@${handle}` : "Tinking profile";
      a.append(avatarEl(handle, p?.avatar), h("span", { class: "tk-mmeta" }, h("b", { text: title }), h("span", { text: sub })), h("span", { class: "tk-mgo", text: "Profile ›" }));
      a.addEventListener("pointerenter", cancelHide);
      a.addEventListener("pointerleave", scheduleHide);
      document.body.append(a);
      const r = anchor.getBoundingClientRect();
      const cw = a.offsetWidth || 230, ch = a.offsetHeight || 58;
      const left = Math.max(10, Math.min(window.innerWidth - cw - 10, r.left));
      const top = r.top > ch + 14 ? r.top - ch - 8 : Math.min(window.innerHeight - ch - 10, r.bottom + 8);
      a.style.left = `${Math.round(left)}px`;
      a.style.top = `${Math.round(top)}px`;
      cardEl = a;
    };
    const cached = personCache.get(handle);
    if (cached !== undefined) build(cached);
    else {
      build(null);
      void lookupPerson(handle).then((p) => { if (p) build(p); });
    }
  };

  document.addEventListener("pointerover", (e) => {
    const m = (e.target as Element | null)?.closest?.<HTMLElement>("a.card-mention[data-mention], .tk-rchip.is-user[data-mention]");
    if (m?.dataset.mention) showCard(m, m.dataset.mention);
  });
  document.addEventListener("pointerout", (e) => {
    const m = (e.target as Element | null)?.closest?.<HTMLElement>("a.card-mention[data-mention], .tk-rchip.is-user[data-mention]");
    if (m) scheduleHide();
  });
  document.addEventListener("click", (e) => {
    const m = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a.card-mention[data-mention]");
    if (!m) return;
    e.stopPropagation();
    closeCard();
  }, true);
  document.addEventListener("pointerdown", (e) => {
    if (cardEl && !cardEl.contains(e.target as Node)) closeCard();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && cardEl) closeCard();
  });

  // 2) Rich @handle autocomplete in #studio-textarea and .chat-input
  let sugEl: HTMLElement | null = null;
  let sugTarget: HTMLTextAreaElement | HTMLInputElement | null = null;
  let sugItems: PersonHit[] = [];
  let sugIdx = 0;
  let sugStart = -1;
  let sugTimer: number | null = null;
  const closeSug = () => { sugEl?.remove(); sugEl = null; sugItems = []; sugIdx = 0; sugStart = -1; };
  const applySug = (p: PersonHit) => {
    if (!sugTarget || sugStart < 0) return;
    const pos = sugTarget.selectionStart ?? sugTarget.value.length;
    const before = sugTarget.value.slice(0, sugStart);
    const after = sugTarget.value.slice(pos);
    const ins = `@${p.name} `;
    sugTarget.value = before + ins + after;
    const nextPos = before.length + ins.length;
    sugTarget.setSelectionRange(nextPos, nextPos);
    sugTarget.dispatchEvent(new Event("input", { bubbles: true }));
    sugTarget.focus();
    closeSug();
  };
  const renderSug = () => {
    if (!sugTarget || !sugItems.length) { closeSug(); return; }
    if (!sugEl) { sugEl = h("div", { class: "tk-msug", role: "listbox", "aria-label": "Mention suggestions" }); document.body.append(sugEl); }
    sugEl.replaceChildren(...sugItems.map((p, i) => {
      const b = h("button", { type: "button", class: `tk-msug-item${i === sugIdx ? " active" : ""}`, role: "option", "aria-selected": String(i === sugIdx) });
      const nm = p.displayName && p.displayName.toLowerCase() !== p.name.toLowerCase() ? p.displayName : `@${p.name}`;
      const sub = p.displayName && p.displayName.toLowerCase() !== p.name.toLowerCase() ? `@${p.name}` : "";
      b.append(avatarEl(p.name, p.avatar), h("span", { class: "tk-mmeta" }, h("b", { text: nm }), ...(sub ? [h("span", { text: sub })] : [])));
      b.addEventListener("pointerdown", (ev) => { ev.preventDefault(); applySug(p); });
      return b;
    }));
    const r = sugTarget.getBoundingClientRect();
    const w = Math.min(300, window.innerWidth - 20);
    const hgt = Math.min(220, sugItems.length * 44 + 12);
    const top = r.bottom + hgt + 12 < window.innerHeight ? r.bottom + 6 : Math.max(10, r.top - hgt - 6);
    sugEl.style.left = `${Math.round(Math.max(10, Math.min(window.innerWidth - w - 10, r.left)))}px`;
    sugEl.style.top = `${Math.round(top)}px`;
  };
  const checkSug = (el: HTMLTextAreaElement | HTMLInputElement) => {
    const pos = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, pos);
    const m = before.match(/(?:^|[\s(])@([a-z0-9-]{0,30})$/i);
    if (!m) { closeSug(); return; }
    sugTarget = el;
    sugStart = pos - m[1]!.length - 1;
    const q = m[1]!.toLowerCase();
    if (sugTimer !== null) window.clearTimeout(sugTimer);
    sugTimer = window.setTimeout(() => {
      void fetchPeople(q).then((list) => {
        if (sugTarget !== el) return;
        sugItems = list.slice(0, 6);
        sugIdx = 0;
        renderSug();
      });
    }, 90);
  };

  // 3) Rich token chip bar in #studio-popover for [[tink:id|label]] & @handles
  const studioTa = document.getElementById("studio-textarea") as HTMLTextAreaElement | null;
  const studioPop = document.getElementById("studio-popover");
  let chipBar: HTMLElement | null = null;
  const syncStudioChips = () => {
    if (!studioTa || !studioPop) return;
    if (!chipBar) {
      chipBar = h("div", { class: "tk-studio-rich", "aria-label": "Tagged Tinks and mentions" });
      studioTa.parentElement?.insertBefore(chipBar, studioTa);
    }
    const text = studioTa.value || "";
    const chips: HTMLElement[] = [];
    const seenTinks = new Set<string>();
    for (const m of text.matchAll(/\[\[tink:([A-Za-z0-9_.:-]+)\|([^\]]+)\]\]/g)) {
      const full = m[0], id = m[1]!, label = m[2]!.trim();
      if (seenTinks.has(id)) continue;
      seenTinks.add(id);
      const chip = h("span", { class: "tk-rchip is-tink", title: `Linked Tink: ${label}` });
      const x = h("button", { type: "button", class: "tk-rchip-x", "aria-label": `Remove ${label}`, text: "×" });
      x.addEventListener("click", (ev) => {
        ev.preventDefault();
        studioTa.value = studioTa.value.split(full).join("").replace(/  +/g, " ").trimStart();
        studioTa.dispatchEvent(new Event("input", { bubbles: true }));
        studioTa.focus();
      });
      chip.append(h("span", { text: "↗" }), h("span", { class: "tk-rchip-lbl", text: label }), x);
      chips.push(chip);
    }
    const seenUsers = new Set<string>();
    // Strip [[tink:...]] before scanning @mentions so mentions inside linked labels aren't duplicated
    const bare = text.replace(/\[\[tink:[^\]]+\]\]/g, " ");
    for (const m of bare.matchAll(/(?:^|[\s(])@([a-z0-9][a-z0-9-]{1,30})\b/gi)) {
      const handle = m[1]!.toLowerCase();
      if (MENTION_IGNORE.has(handle) || seenUsers.has(handle)) continue;
      seenUsers.add(handle);
      const cached = personCache.get(handle);
      const chip = h("span", { class: "tk-rchip is-user", "data-mention": handle });
      const x = h("button", { type: "button", class: "tk-rchip-x", "aria-label": `Remove @${handle}`, text: "×" });
      x.addEventListener("click", (ev) => {
        ev.preventDefault();
        studioTa.value = studioTa.value.replace(new RegExp(`(^|[\\s(])@${handle}\\b\\s?`, "gi"), "$1").trimStart();
        studioTa.dispatchEvent(new Event("input", { bubbles: true }));
        studioTa.focus();
      });
      chip.append(avatarEl(handle, cached?.avatar), h("span", { class: "tk-rchip-lbl", text: `@${handle}` }), x);
      chips.push(chip);
      if (cached === undefined) void lookupPerson(handle).then((p) => { if (p) syncStudioChips(); });
    }
    chipBar.replaceChildren(...chips);
  };

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement) {
      if (t.id === "studio-textarea" || t.classList.contains("chat-input")) checkSug(t);
      if (t.id === "studio-textarea") syncStudioChips();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (!sugEl || !sugItems.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); sugIdx = (sugIdx + 1) % sugItems.length; renderSug(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sugIdx = (sugIdx - 1 + sugItems.length) % sugItems.length; renderSug(); }
    else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); applySug(sugItems[sugIdx]!); }
    else if (e.key === "Escape") { e.preventDefault(); closeSug(); }
  }, true);
  document.addEventListener("focusout", () => window.setTimeout(() => { if (!sugEl?.contains(document.activeElement)) closeSug(); }, 120));
  if (studioPop) new MutationObserver(() => { if (studioPop.classList.contains("open")) syncStudioChips(); else closeSug(); }).observe(studioPop, { attributes: true, attributeFilter: ["class"] });
}

async function notifyMentions(cardId: string, nextText: string, prevText = ""): Promise<void> {
  const hx = host;
  if (!hx || !hx.info.role) return;
  const scan = (s: string) => {
    const out = new Set<string>();
    for (const m of s.replace(/\[\[tink:[^\]]+\]\]/g, " ").matchAll(/(?:^|[\s(])@([a-z0-9][a-z0-9-]{1,30})\b/gi)) {
      const u = m[1]!.toLowerCase();
      if (!MENTION_IGNORE.has(u)) out.add(u);
    }
    return [...out];
  };
  const prev = new Set(scan(prevText));
  const myHandle = hx.info.me || (hx.info.role === "owner" ? hx.live.h : "");
  const added = scan(nextText).filter((u) => !prev.has(u) && u !== myHandle);
  if (!added.length) return;
  try {
    const base = fieldPath();
    const j = await post<{ notified?: string[]; needsShare?: string[] }>(`${base}/mentions`, {
      cardId,
      handles: added.slice(0, 10),
      excerpt: nextText.replace(/\s+/g, " ").trim().slice(0, 140),
    });
    if (j.notified?.length) hx.toast(`Notified ${j.notified.map((x) => `@${x}`).join(", ")}`);
    if (j.needsShare?.length) {
      const list = j.needsShare.map((x) => `@${x}`).join(", ");
      if (hx.info.role === "owner") {
        const yes = await hx.ask({
          title: `Share with ${list}?`,
          message: `This thought is private, so ${list} can't see your mention yet. Invite ${list} to edit?`,
          ok: `Invite ${list}`,
          cancel: "Not now",
        });
        if (yes) {
          for (const name of j.needsShare) await post(`${base}/invites`, { name }).catch(() => {});
          hx.toast(`Invited ${list}`);
        }
      } else {
        hx.toast(`${list} isn't in this private thought yet.`);
      }
    }
  } catch { /* best effort */ }
}

// ---- Personal AI Side-Chat (runs on the viewer/member's own Mac runner on ANY shared or public Field) ----
let sideChatWired = false;
type MyRunnerInfo = { name: string; since: number; ai?: Array<{ id: string; name: string; defaultModel: string; models: Array<{ id: string; label: string }> }> };
let myRunnerCache: MyRunnerInfo | null = null;

let sideChatSync: (() => void) | null = null;
async function fetchMyRunner(): Promise<MyRunnerInfo | null> {
  try {
    const r = await fetch("/api/runner/me", { credentials: "same-origin", cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { runner?: MyRunnerInfo | null };
    myRunnerCache = j.runner ?? null;
    if (host) {
      (host.info as ChromeHost["info"] & { myRunner?: MyRunnerInfo | null }).myRunner = myRunnerCache;
      host.socialChanged?.();
    }
    sideChatSync?.();
    return myRunnerCache;
  } catch {
    return null;
  }
}

function renderSideMd(raw: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const inline = (s: string) =>
    esc(s)
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
  const blocks: string[] = [];
  const parts = String(raw || "").split(/(```[\s\S]*?```)/g);
  for (const part of parts) {
    if (part.startsWith("```") && part.endsWith("```")) {
      const code = part.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
      blocks.push(`<div class="chat-code-block"><pre><code>${esc(code)}</code></pre></div>`);
      continue;
    }
    const lines = part.split("\n");
    let ul: string[] = [];
    let ol: string[] = [];
    let para: string[] = [];
    const flush = () => {
      if (para.length) { blocks.push(`<p>${inline(para.join("<br>"))}</p>`); para = []; }
      if (ul.length) { blocks.push(`<ul>${ul.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`); ul = []; }
      if (ol.length) { blocks.push(`<ol>${ol.map((x) => `<li>${inline(x)}</li>`).join("")}</ol>`); ol = []; }
    };
    const isTblRule = (l: string) => {
      const cells = l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|");
      return cells.length > 1 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
    };
    const parseTblRow = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => inline(c.trim()));
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i]!.trim();
      if (!t) { flush(); continue; }
      if (/^---+$/.test(t)) { flush(); blocks.push("<hr>"); continue; }
      if (t.includes("|") && i + 1 < lines.length && isTblRule(lines[i + 1]!)) {
        flush();
        const head = parseTblRow(t);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i]!.trim().includes("|") && lines[i]!.trim() !== "") {
          rows.push(parseTblRow(lines[i]!));
          i++;
        }
        i--;
        blocks.push(`<div class="chat-table-wrap"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
        continue;
      }
      const hm = /^(#{1,3})\s+(.+)$/.exec(t);
      if (hm) { flush(); const lvl = hm[1]!.length; blocks.push(`<h${lvl}>${inline(hm[2]!)}</h${lvl}>`); continue; }
      const um = /^[-*•]\s+(.+)$/.exec(t);
      if (um) { if (para.length || ol.length) flush(); ul.push(um[1]!); continue; }
      const om = /^\d+[.)]\s+(.+)$/.exec(t);
      if (om) { if (para.length || ul.length) flush(); ol.push(om[1]!); continue; }
      if (ul.length || ol.length) flush();
      para.push(t);
    }
    flush();
  }
  return blocks.join("");
}

function wireSideChat(): void {
  if (sideChatWired || !host) return;
  // Offer the private Ask your AI drawer whenever viewing someone else's shared or public Field.
  if (host.info.role === "owner") return;
  sideChatWired = true;
  const PREF_KEY = "tinking:side-ai";
  const readPref = (): { harness: string; model: string } => {
    try {
      const j = JSON.parse(localStorage.getItem(PREF_KEY) || "null") as { harness?: string; model?: string } | null;
      return { harness: typeof j?.harness === "string" ? j.harness : "", model: typeof j?.model === "string" ? j.model : "" };
    } catch { return { harness: "", model: "" }; }
  };
  const savePref = (harness: string, model: string) => {
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ harness, model })); } catch {}
  };
  let pref = readPref();
  const msgs: Array<{ role: "user" | "assistant" | "error"; text: string; model?: string }> = [];
  let busy = false;
  let pinnedBottom = true;
  let lastPrompt = "";
  let thinkStart = 0;
  let thinkStage = "";
  let thinkTick: number | null = null;
  let thinkSpan: HTMLElement | null = null;

  const fabDot = h("span", { class: "cs-act-dot", "aria-hidden": "true" });
  const fab = h("button", {
    type: "button",
    class: "tk-side-btn",
    title: "Private AI chat on your own computer",
    "aria-expanded": "false",
    "aria-controls": "tk-side-drawer",
  }, fabDot, h("span", { text: "✦ Ask your AI" })) as HTMLButtonElement;
  const drawer = h("div", { id: "tk-side-drawer", class: "tk-side-drawer", role: "dialog", "aria-label": "Ask your AI", hidden: "" });
  const pill = h("button", { type: "button", class: "tk-side-pill", "aria-expanded": "false", title: "Choose AI model (saved automatically)" }) as HTMLButtonElement;
  const closeB = h("button", { type: "button", class: "tk-side-close", "aria-label": "Close Ask your AI", text: "×" }) as HTMLButtonElement;
  const cfg = h("div", { class: "tk-side-cfg", hidden: "" });
  const hSel = h("select", { "aria-label": "AI provider" }) as HTMLSelectElement;
  const mSel = h("select", { "aria-label": "Model" }) as HTMLSelectElement;
  const clrB = h("button", { type: "button", class: "tk-side-clr", text: "Clear chat" }) as HTMLButtonElement;
  cfg.append(hSel, mSel, clrB);
  const log = h("div", { class: "tk-side-log", "aria-live": "polite" });
  const DEFAULT_PH = "Ask your AI about this thought…";
  const ta = h("textarea", { rows: "1", placeholder: DEFAULT_PH, "aria-label": "Message for your AI" }) as HTMLTextAreaElement;
  const sendB = h("button", { type: "button", "aria-label": "Send message", text: "↑" }) as HTMLButtonElement;
  const SpeechRec = (globalThis as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown }).SpeechRecognition
    || (globalThis as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
  let sideRec: { stop?: () => void } | null = null;
  let sideMicBtn: HTMLButtonElement | null = null;
  const stopSideMic = () => {
    if (!sideRec) return;
    const r = sideRec;
    sideRec = null;
    ta.placeholder = DEFAULT_PH;
    sideMicBtn?.classList.remove("recording");
    sideMicBtn?.setAttribute("aria-pressed", "false");
    try { r.stop?.(); } catch {}
  };
  const footNodes: Node[] = [ta];
  if (SpeechRec) {
    sideMicBtn = h("button", { type: "button", class: "tk-side-mic", title: "Voice dictation", "aria-label": "Voice dictation", "aria-pressed": "false" }) as HTMLButtonElement;
    sideMicBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="21"/><line x1="8" y1="21" x2="16" y2="21"/></svg>`;
    sideMicBtn.addEventListener("click", () => {
      if (sideRec) { stopSideMic(); ta.focus(); return; }
      try {
        const rec = new SpeechRec() as {
          continuous: boolean;
          interimResults: boolean;
          lang: string;
          onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }> }) => void) | null;
          onerror: ((ev: { error?: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        };
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || "en-US";
        const base = ta.value.trimEnd();
        sideRec = rec;
        ta.placeholder = "Listening…";
        sideMicBtn!.classList.add("recording");
        sideMicBtn!.setAttribute("aria-pressed", "true");
        rec.onresult = (ev) => {
          if (sideRec !== rec) return;
          let fin = "", inter = "";
          for (let i = 0; i < ev.results.length; i++) {
            const res = ev.results[i];
            const txt = res?.[0]?.transcript || "";
            if (res?.isFinal) fin += txt + " "; else inter += txt;
          }
          const spoken = [fin.trim(), inter.trim()].filter(Boolean).join(" ").trim();
          ta.value = [base, spoken].filter(Boolean).join(" ");
          ta.dispatchEvent(new Event("input"));
        };
        rec.onerror = (ev) => {
          stopSideMic();
          const code = ev?.error || "";
          if (code === "not-allowed" || code === "service-not-allowed") host?.toast("Microphone access was blocked.");
          else if (code === "no-speech") host?.toast("Didn't hear anything — try again.");
        };
        rec.onend = () => { if (sideRec === rec) { stopSideMic(); ta.focus(); } };
        rec.start();
      } catch { stopSideMic(); }
    });
    footNodes.push(sideMicBtn);
  }
  footNodes.push(sendB);
  sendB.addEventListener("click", () => stopSideMic(), true);
  const titleWrap = h("div", { class: "tk-side-title" }, h("b", { text: "✦ Your AI" }), h("span", { class: "tk-side-badge", text: "private" }));
  drawer.append(h("div", { class: "tk-side-hd" }, titleWrap, pill, closeB), cfg, log, h("div", { class: "tk-side-foot" }, ...footNodes));

  log.addEventListener("scroll", () => {
    pinnedBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
  });

  const modelLabel = (raw?: string): string => {
    const ai = myRunnerCache?.ai ?? [];
    const target = raw || pref.model;
    for (const a of ai) {
      const found = a.models.find((m) => m.id === target);
      if (found?.label) return found.label.replace(/\s*\(.*\)\s*$/, "").trim() || found.label;
    }
    return target ? target.replace(/^claude-/, "").slice(0, 26) : "your AI";
  };

  const syncSendState = () => {
    const online = Boolean(myRunnerCache);
    fab.classList.toggle("is-online", online);
    fab.title = online ? `Private AI chat on ${myRunnerCache!.name}` : "Ask your AI (computer offline)";
    sendB.disabled = busy || !online;
    sendB.title = online ? "Send (Enter)" : "Connect your computer to chat";
  };

  const syncModels = () => {
    const ai = myRunnerCache?.ai ?? [];
    hSel.replaceChildren();
    mSel.replaceChildren();
    syncSendState();
    if (!ai.length) {
      pill.textContent = myRunnerCache ? "✦ Default AI ▾" : "Offline ▾";
      hSel.append(h("option", { value: "", text: myRunnerCache ? "Default AI" : "Computer offline" }));
      mSel.append(h("option", { value: "", text: "Default" }));
      return;
    }
    let activeH = ai.find((a) => a.id === pref.harness) ?? ai[0]!;
    let activeM = activeH.models.find((m) => m.id === pref.model) ?? activeH.models.find((m) => m.id === activeH.defaultModel) ?? activeH.models[0];
    pref = { harness: activeH.id, model: activeM?.id || activeH.defaultModel || "" };
    for (const a of ai) {
      const opt = h("option", { value: a.id, text: a.name }) as HTMLOptionElement;
      if (a.id === activeH.id) opt.selected = true;
      hSel.append(opt);
    }
    for (const m of activeH.models) {
      const opt = h("option", { value: m.id, text: m.label || m.id }) as HTMLOptionElement;
      if (m.id === pref.model) opt.selected = true;
      mSel.append(opt);
    }
    const shortM = (activeM?.label || pref.model || activeH.name).replace(/\s*\(.*\)\s*$/, "").replace(/^claude-/, "").slice(0, 22);
    pill.textContent = `✦ ${shortM} ▾`;
  };
  sideChatSync = () => {
    syncModels();
    if (!drawer.hidden && !msgs.length) renderLog(busy);
  };

  const setOpen = (open: boolean) => {
    if (!open) {
      stopSideMic();
      cfg.hidden = true;
      pill.setAttribute("aria-expanded", "false");
    }
    drawer.hidden = !open;
    fab.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("tk-side-open", open);
    if (open) {
      syncModels();
      renderLog(busy);
      void fetchMyRunner().then(() => { syncModels(); renderLog(busy); });
      ta.focus();
    } else {
      fab.focus();
    }
  };

  hSel.addEventListener("change", () => {
    const ai = myRunnerCache?.ai ?? [];
    const nextH = ai.find((a) => a.id === hSel.value);
    if (!nextH) return;
    pref = { harness: nextH.id, model: nextH.defaultModel || nextH.models[0]?.id || "" };
    savePref(pref.harness, pref.model);
    syncModels();
  });
  mSel.addEventListener("change", () => {
    pref = { harness: hSel.value || pref.harness, model: mSel.value };
    savePref(pref.harness, pref.model);
    syncModels();
  });
  pill.addEventListener("click", () => {
    const show = cfg.hidden;
    cfg.hidden = !show;
    pill.setAttribute("aria-expanded", String(show));
  });
  clrB.addEventListener("click", () => {
    msgs.length = 0;
    lastPrompt = "";
    cfg.hidden = true;
    pill.setAttribute("aria-expanded", "false");
    renderLog(busy);
  });

  const formatThinking = () => {
    const sec = Math.max(0, Math.floor((Date.now() - thinkStart) / 1000));
    const t = sec >= 2 ? ` (${sec}s)` : "";
    if (thinkStage === "queued") return `Waiting for ${myRunnerCache?.name || "your computer"}…${t}`;
    if (sec >= 10 && myRunnerCache?.name) return `Working on ${myRunnerCache.name} with ${modelLabel()}…${t}`;
    return `Thinking with ${modelLabel()}…${t}`;
  };

  const stopThinkTimer = () => {
    if (thinkTick !== null) { window.clearInterval(thinkTick); thinkTick = null; }
    thinkSpan = null;
  };

  const renderLog = (thinking = false) => {
    const kids: HTMLElement[] = [];
    const canAddTink = Boolean(host?.addCard && (host.info.role === "member" || host.info.role === "collab"));
    if (!msgs.length && !thinking) {
      const empty = h("div", { class: "tk-side-empty" });
      if (myRunnerCache) {
        empty.append(
          h("strong", { text: `Running privately on ${myRunnerCache.name}` }),
          h("span", { text: "Ask anything about this thought. Only you see this chat — nothing is posted to the board unless you add it." }),
        );
      } else {
        const copyCmd = h("button", { type: "button", class: "cs-mini-btn", text: "Copy command" }) as HTMLButtonElement;
        copyCmd.addEventListener("click", () => {
          void host!.copy("tinking runner on").then(
            () => { copyCmd.textContent = "Copied"; window.setTimeout(() => { copyCmd.textContent = "Copy command"; }, 1400); },
            () => host!.toast("Could not copy command"),
          );
        });
        const checkBtn = h("button", { type: "button", class: "cs-mini-btn primary", text: "Check again" }) as HTMLButtonElement;
        checkBtn.addEventListener("click", () => {
          checkBtn.disabled = true;
          checkBtn.textContent = "Checking…";
          void fetchMyRunner().then((r) => {
            syncModels();
            renderLog(busy);
            if (r) host!.toast(`Connected to ${r.name}`);
            else host!.toast("Your computer is still offline.");
          });
        });
        empty.append(
          h("strong", { text: "Your computer is offline" }),
          h("span", {}, "Open Tinking on your computer (or run ", h("code", { text: "tinking runner on" }), ") to chat privately with your AI."),
          h("div", { class: "tk-side-empty-acts" }, copyCmd, checkBtn),
        );
      }
      kids.push(empty);
    }
    for (const m of msgs) {
      if (m.role === "error") {
        const box = h("div", { class: "tk-side-msg e", role: "alert" }, h("span", { text: m.text }));
        if (lastPrompt && !busy) {
          const retryB = h("button", { type: "button", class: "cs-mini-btn", text: "Retry" });
          retryB.addEventListener("click", () => void send(lastPrompt));
          box.append(retryB);
        }
        kids.push(box);
        continue;
      }
      if (m.role === "user") {
        kids.push(h("div", { class: "tk-side-turn u" }, h("div", { class: "tk-side-msg u", text: m.text })));
      } else {
        const turn = h("div", { class: "tk-side-turn a" });
        turn.append(h("div", { class: "tk-side-who", text: `✦ ${modelLabel(m.model)}` }));
        const body = h("div", { class: "tk-side-msg a chat-md" });
        body.innerHTML = renderSideMd(m.text);
        const copyB = h("button", { type: "button", text: "Copy" }) as HTMLButtonElement;
        copyB.addEventListener("click", () => {
          void host!.copy(m.text).then(
            () => {
              copyB.textContent = "Copied";
              window.setTimeout(() => { copyB.textContent = "Copy"; }, 1400);
            },
            () => host!.toast("Could not copy answer"),
          );
        });
        const actButtons: HTMLElement[] = [copyB];
        if (canAddTink) {
          const addB = h("button", { type: "button", class: "is-add", text: "+ Add as Tink" }) as HTMLButtonElement;
          addB.addEventListener("click", () => {
            addB.disabled = true;
            host!.addCard?.(m.text);
            addB.textContent = "Added ✓";
            window.setTimeout(() => { addB.disabled = false; addB.textContent = "+ Add as Tink"; }, 1600);
          });
          actButtons.push(addB);
        }
        turn.append(body, h("div", { class: "tk-side-acts" }, ...actButtons));
        kids.push(turn);
      }
    }
    thinkSpan = null;
    if (thinking) {
      thinkSpan = h("span", { text: formatThinking() });
      kids.push(h("div", { class: "tk-side-think", role: "status" }, h("span", { class: "tk-side-dot", "aria-hidden": "true" }), thinkSpan));
    }
    log.replaceChildren(...kids);
    if (pinnedBottom) log.scrollTop = log.scrollHeight;
  };

  const fieldContext = (): string => {
    const cards = [...document.querySelectorAll<HTMLElement>("#world .field-card[data-card-id]")];
    return cards.map((el) => el.innerText.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 120).join("\n---\n").slice(0, 100_000);
  };

  const clearErrors = () => {
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i]!.role === "error") msgs.splice(i, 1);
    }
  };

  const send = async (overrideText?: string) => {
    const isRetry = typeof overrideText === "string";
    const text = (overrideText ?? ta.value).trim();
    if (!text || busy || !host) return;
    stopSideMic();
    clearErrors();
    if (!myRunnerCache) await fetchMyRunner();
    syncModels();
    if (!myRunnerCache) {
      lastPrompt = text;
      msgs.push({ role: "error", text: "Your computer is offline. Start Tinking on your computer (or run tinking runner on), then retry." });
      renderLog(false);
      return;
    }
    busy = true;
    lastPrompt = text;
    thinkStart = Date.now();
    thinkStage = "queued";
    syncSendState();
    if (!isRetry) {
      ta.value = "";
      ta.style.height = "auto";
    }
    pinnedBottom = true;
    const history = msgs.filter((x) => x.role !== "error").slice(-10);
    // Avoid duplicating the user message on immediate retry if the last turn is already this prompt.
    if (!isRetry || msgs[msgs.length - 1]?.role !== "user" || msgs[msgs.length - 1]?.text !== text) {
      msgs.push({ role: "user", text });
    }
    renderLog(true);
    stopThinkTimer();
    thinkTick = window.setInterval(() => {
      if (thinkSpan) thinkSpan.textContent = formatThinking();
    }, 1000);
    try {
      const asked = await post<{ id: string }>("/api/side-chat/ask", {
        handle: host.live.h,
        field: host.live.s,
        message: text,
        context: fieldContext(),
        history,
        harness: pref.harness || "",
        model: pref.model || "",
      });
      const deadline = Date.now() + 180_000;
      let done = false;
      while (Date.now() < deadline) {
        await new Promise((r) => window.setTimeout(r, 700));
        const r = await fetch(`/api/side-chat/status?id=${enc(asked.id)}`, { credentials: "same-origin", cache: "no-store" });
        if (!r.ok) break;
        const st = (await r.json()) as { status?: string; reply?: string; error?: string; model?: string };
        if (st.status === "running" && thinkStage !== "running") {
          thinkStage = "running";
          if (thinkSpan) thinkSpan.textContent = formatThinking();
        }
        if (st.status === "done") {
          msgs.push({ role: "assistant", text: st.reply || "(empty reply)", model: st.model || pref.model });
          done = true;
          break;
        }
        if (st.status === "error") {
          msgs.push({ role: "error", text: st.error || "Could not finish the reply." });
          done = true;
          break;
        }
      }
      if (!done) msgs.push({ role: "error", text: "Timed out waiting for your computer. Check that Tinking is running there and retry." });
    } catch (e) {
      msgs.push({ role: "error", text: ownWords(e) });
    } finally {
      busy = false;
      stopThinkTimer();
      syncSendState();
      renderLog(false);
    }
  };

  fab.addEventListener("click", () => setOpen(drawer.hidden));
  closeB.addEventListener("click", () => setOpen(false));
  sendB.addEventListener("click", () => void send());
  ta.addEventListener("input", () => {
    ta.style.height = "auto";
    ta.style.height = `${Math.min(110, ta.scrollHeight)}px`;
  });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void send();
    }
  });
  drawer.addEventListener("keydown", (e) => e.stopPropagation());
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || drawer.hidden) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (sideRec) { stopSideMic(); ta.focus(); }
    else if (!cfg.hidden) { cfg.hidden = true; pill.setAttribute("aria-expanded", "false"); pill.focus(); }
    else setOpen(false);
  }, true);
  syncModels();
  document.body.append(fab, drawer);
}

// ---- Thought Activity & History slideout drawer ----
let statusDrawerBg: HTMLElement | null = null;
let statusDrawerTab: "status" | "history" = "status";
let statusDrawerTimer: number | null = null;
let statusDrawerKeyCleanup: (() => void) | null = null;
let statusPrevFocus: HTMLElement | null = null;
let statusHistoryCache: { chapters: Array<{ n: number; who?: string; ai?: string; what?: string; at?: number }>; canRestore?: boolean; canFork?: boolean; line?: string } | null = null;

function relAgo(ms?: number | string | null): string {
  const t = typeof ms === "number" ? ms : typeof ms === "string" ? Date.parse(ms) : NaN;
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const hr = Math.floor(m / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function humanStatus(status: string | undefined, lr?: { s: string }): string {
  if (lr?.s === "waiting") return "Waiting for approval";
  if (lr?.s === "asked") return "Queued";
  if (lr?.s === "running") return "Running";
  switch (status) {
    case "running": return "Running";
    case "queued": return "Queued";
    case "ran": return "Done";
    case "stale": return "Out of date";
    case "error": return "Stopped with error";
    case "blocked_trust": return "Needs adoption";
    case "blocked_permission": return "Needs permission";
    case "waiting_dep": return "Waiting";
    case "waiting_ask": return "Needs your answer";
    case "canceled": return "Canceled";
    case "skipped": return "Skipped";
    default: return "Done";
  }
}

function cardLabel(c: { text: string; id: string }): string {
  const first = (c.text || "").trim().split("\n")[0]?.trim() || c.id;
  return first.replace(/^#+\s*/, "").slice(0, 68);
}

function computeStatusCounts(): { running: number; errors: number; scheduled: number; ran: number } {
  const hx = host;
  const doc = hx?.doc?.();
  const runs = hx?.info.runs ?? {};
  let running = 0, errors = 0, scheduled = 0, ran = 0;
  for (const c of doc?.cards ?? []) {
    const lr = runs[c.id];
    const isRun = c.status === "running" || c.status === "queued" || Boolean(lr && (lr.s === "running" || lr.s === "asked" || lr.s === "waiting"));
    const isTrig = /^\s*\/(?:every|trigger|cron)(?:\s|$)/i.test(c.text);
    if (isRun) running++;
    if (c.status === "error" || c.status === "blocked_permission" || c.status === "blocked_trust") errors++;
    if (isTrig) scheduled++;
    if (c.status === "ran" || c.lastRunAt) ran++;
  }
  return { running, errors, scheduled, ran };
}

function makeStatusBtn(): HTMLButtonElement {
  const b = btn("", "btn cs-act", { "aria-haspopup": "dialog", title: "Activity & History" });
  b.addEventListener("click", () => openStatusDrawer("status"));
  return b;
}

const ACT_ICON = '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>';
function syncStatusBtn(): void {
  const b = host?.status.querySelector<HTMLButtonElement>(".cs-act");
  if (!b) return;
  const { running, errors } = computeStatusCounts();
  b.classList.toggle("is-running", running > 0);
  b.classList.toggle("is-error", running === 0 && errors > 0);
  const label = running > 0 ? `${running} running` : errors > 0 ? plural(errors, "issue") : "Activity";
  b.setAttribute("aria-label", `Activity & History: ${label}`);
  b.replaceChildren(h("span", { class: "cs-act-dot", "aria-hidden": "true" }), svg(ACT_ICON), h("span", { class: "cs-act-lbl", text: label }));
  if (statusDrawerBg && statusDrawerTab === "status") renderStatusTabBody();
}

function closeStatusDrawer(): void {
  if (statusDrawerTimer !== null) { window.clearInterval(statusDrawerTimer); statusDrawerTimer = null; }
  statusDrawerKeyCleanup?.();
  statusDrawerKeyCleanup = null;
  statusDrawerBg?.remove();
  statusDrawerBg = null;
  statusPrevFocus?.focus?.();
  statusPrevFocus = null;
}

function renderStatusTabBody(): void {
  const body = statusDrawerBg?.querySelector<HTMLElement>(".cs-dr-body");
  const hx = host;
  if (!body || !hx) return;
  const doc = hx.doc?.();
  const runs = hx.info.runs ?? {};
  const streams = hx.info.streams ?? {};
  const cards = doc?.cards ?? [];
  const counts = computeStatusCounts();

  const runningCards = cards.filter((c) => {
    const lr = runs[c.id];
    return c.status === "running" || c.status === "queued" || Boolean(lr && (lr.s === "running" || lr.s === "asked" || lr.s === "waiting"));
  });
  const errorCards = cards.filter((c) => c.status === "error" || c.status === "blocked_permission" || c.status === "blocked_trust");
  const trigCards = cards.filter((c) => /^\s*\/(?:every|trigger|cron)(?:\s|$)/i.test(c.text));
  const recentCards = cards
    .filter((c) => c.status === "ran" || c.lastRunAt)
    .sort((a, b) => Date.parse(b.lastRunAt || b.updatedAt || "") - Date.parse(a.lastRunAt || a.updatedAt || ""))
    .slice(0, 18);

  const kpis = h("div", { class: "cs-kpi-grid", "aria-label": "Run summary" },
    h("div", { class: "cs-kpi" }, h("b", { text: String(counts.running) }), h("span", { text: "Running" })),
    h("div", { class: "cs-kpi" }, h("b", { text: String(counts.errors) }), h("span", { text: "Issues" })),
    h("div", { class: "cs-kpi" }, h("b", { text: String(counts.scheduled) }), h("span", { text: "Scheduled" })),
    h("div", { class: "cs-kpi" }, h("b", { text: String(counts.ran) }), h("span", { text: "Done" })),
  );

  const frag = document.createDocumentFragment();
  frag.append(kpis);

  const makeCardItem = (c: FieldDocument["cards"][number], mode: "run" | "err" | "trig" | "ran") => {
    const item = h("div", { class: `cs-item${mode === "err" ? " is-err" : mode === "run" ? " is-run" : ""}` });
    const lr = runs[c.id];
    const model = c.meta?.receipt?.model || c.meta?.sourceModel || "";
    const dur = c.meta?.receipt?.durationMs ? `${(c.meta.receipt.durationMs / 1000).toFixed(1)}s` : "";
    const statusText = mode === "trig"
      ? (/\[[^\]]*\bpaused\b[^\]]*\]/i.test(c.text.split("\n")[0] || "") ? "Paused" : "Active")
      : humanStatus(c.status, mode === "run" ? lr : undefined);
    item.append(
      h("div", { class: "cs-item-top" },
        h("span", { class: "cs-item-name", title: cardLabel(c), text: cardLabel(c) }),
        h("span", { class: "cs-item-meta", text: statusText }),
      ),
      h("div", { class: "cs-item-meta", text: [model, dur, c.lastRunAt ? relAgo(c.lastRunAt) : "", c.meta?.runCount ? `${c.meta.runCount}×` : ""].filter(Boolean).join(" · ") }),
    );
    if (mode === "run" && streams[c.id]) {
      item.append(h("div", { class: "cs-item-snip", text: streams[c.id]!.trim().slice(-200) }));
    } else if (mode === "err" && c.lastError) {
      item.append(h("div", { class: "cs-item-err", text: c.lastError.slice(0, 220) }));
    } else if (mode === "trig" && c.meta?.trigger?.nextFireAt) {
      item.append(h("div", { class: "cs-item-meta", text: `Next run: ${new Date(c.meta.trigger.nextFireAt).toLocaleTimeString()}` }));
    } else if (mode === "ran" && typeof c.lastOutput === "string" && c.lastOutput.trim()) {
      item.append(h("div", { class: "cs-item-snip", text: c.lastOutput.trim().slice(0, 140) }));
    }
    const acts = h("div", { class: "cs-item-acts" });
    const jump = h("button", { type: "button", class: "cs-mini-btn", text: "Go to Tink" });
    jump.addEventListener("click", () => { hx.focusCard?.(c.id); if (window.innerWidth < 720) closeStatusDrawer(); });
    acts.append(jump);
    if (mode === "run" && hx.cancelCard) {
      const stop = h("button", { type: "button", class: "cs-mini-btn danger", text: "Stop" });
      stop.addEventListener("click", () => hx.cancelCard?.(c.id));
      acts.append(stop);
    } else if (hx.runCard && hx.info.role === "owner") {
      const runBtn = h("button", { type: "button", class: "cs-mini-btn", text: mode === "trig" ? "Run now" : "Re-run" });
      runBtn.addEventListener("click", () => hx.runCard?.(c.id));
      acts.append(runBtn);
    }
    item.append(acts);
    return item;
  };

  if (runningCards.length) {
    const sec = h("div", {}, h("div", { class: "cs-sec-h", text: `Running now (${runningCards.length})` }));
    for (const c of runningCards) sec.append(makeCardItem(c, "run"));
    frag.append(sec);
  }
  if (errorCards.length) {
    const sec = h("div", {}, h("div", { class: "cs-sec-h", text: `Needs attention (${errorCards.length})` }));
    for (const c of errorCards) sec.append(makeCardItem(c, "err"));
    frag.append(sec);
  }
  if (trigCards.length) {
    const sec = h("div", {}, h("div", { class: "cs-sec-h", text: `Scheduled (${trigCards.length})` }));
    for (const c of trigCards) sec.append(makeCardItem(c, "trig"));
    frag.append(sec);
  }
  if (recentCards.length) {
    const sec = h("div", {}, h("div", { class: "cs-sec-h", text: `Recent runs (${recentCards.length})` }));
    for (const c of recentCards) sec.append(makeCardItem(c, "ran"));
    frag.append(sec);
  }
  if (!runningCards.length && !errorCards.length && !trigCards.length && !recentCards.length) {
    frag.append(h("p", { class: "chrome-small", text: "No runs on this thought yet. Run an AI, chat, command, or scheduled Tink to see live activity here." }));
  }
  body.replaceChildren(frag);
}

async function renderHistoryTabBody(force = false): Promise<void> {
  const body = statusDrawerBg?.querySelector<HTMLElement>(".cs-dr-body");
  const hx = host;
  if (!body || !hx) return;
  const base = `/api/live/${encodeURIComponent(hx.live.h)}/${encodeURIComponent(hx.live.s)}/story`;
  if (!statusHistoryCache || force) {
    body.replaceChildren(h("p", { class: "chrome-small", role: "status", text: "Loading history…" }));
    try {
      const r = await fetch(`${base}?limit=40`, { credentials: "same-origin" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      statusHistoryCache = await r.json();
    } catch {
      const retry = h("button", { type: "button", class: "cs-mini-btn", text: "Try again" });
      retry.addEventListener("click", () => void renderHistoryTabBody(true));
      body.replaceChildren(
        h("p", { class: "chrome-small", role: "alert", text: "Could not load History right now. Check your connection and try again." }),
        h("div", { class: "cs-item-acts" }, retry),
      );
      return;
    }
  }
  const data = statusHistoryCache!;
  const frag = document.createDocumentFragment();
  const topActs = h("div", { class: "cs-item-acts" });
  const refBtn = h("button", { type: "button", class: "cs-mini-btn", text: "Refresh" });
  refBtn.addEventListener("click", () => void renderHistoryTabBody(true));
  const scrubBtn = h("button", { type: "button", class: "cs-mini-btn primary", text: "Visual timeline" });
  scrubBtn.addEventListener("click", () => {
    closeStatusDrawer();
    void script("/assets/story.js").then(() => {
      wireStory(hx);
      storyApi()?.open({ handle: hx.live.h, field: hx.live.s, rid: hx.rid, onUndo: hx.undo });
    }, () => hx.toast("History needs a connection."));
  });
  topActs.append(scrubBtn, refBtn);
  frag.append(topActs);
  if (data.line) frag.append(h("p", { class: "chrome-small", text: data.line }));

  const list = [...(data.chapters || [])].reverse();
  if (!list.length) {
    frag.append(h("p", { class: "chrome-small", text: "No saved history yet. Snapshots appear here automatically as this thought changes." }));
  }
  for (const ch of list) {
    const item = h("div", { class: "cs-item" });
    const who = ch.ai ? `${ch.ai}${ch.who ? ` for @${ch.who}` : ""}` : ch.who ? `@${ch.who}` : "Unknown";
    item.append(
      h("div", { class: "cs-item-top" },
        h("span", { class: "cs-item-name", text: ch.what || `Snapshot #${ch.n}` }),
        h("span", { class: "cs-item-meta", text: relAgo(ch.at) }),
      ),
      h("div", { class: "cs-item-meta", text: `${who} · #${ch.n}` }),
    );
    const acts = h("div", { class: "cs-item-acts" });
    const prevBtn = h("button", { type: "button", class: "cs-mini-btn", text: "Preview", "aria-label": `Preview snapshot #${ch.n}` });
    prevBtn.addEventListener("click", () => {
      closeStatusDrawer();
      void script("/assets/story.js").then(() => {
        wireStory(hx);
        storyApi()?.open({ handle: hx.live.h, field: hx.live.s, rid: hx.rid, onUndo: hx.undo });
        setTimeout(() => (window as unknown as { TinkingStory?: { go?: (n: number) => void } }).TinkingStory?.go?.(ch.n), 350);
      });
    });
    acts.append(prevBtn);

    if (data.canRestore) {
      const restBtn = h("button", { type: "button", class: "cs-mini-btn danger", text: "Restore", "aria-label": `Restore snapshot #${ch.n}` }) as HTMLButtonElement;
      let armed = false;
      let armTimer: number | null = null;
      const disarm = () => {
        armed = false;
        if (armTimer !== null) { window.clearTimeout(armTimer); armTimer = null; }
        restBtn.textContent = "Restore";
      };
      restBtn.addEventListener("click", async () => {
        if (!armed) {
          armed = true;
          restBtn.textContent = "Confirm restore";
          armTimer = window.setTimeout(disarm, 4000);
          return;
        }
        if (armTimer !== null) { window.clearTimeout(armTimer); armTimer = null; }
        restBtn.disabled = true;
        restBtn.textContent = "Restoring…";
        try {
          const res = await fetch(`${base}/${ch.n}/restore`, {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ rid: hx.rid?.() || "" }),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          hx.toast(`Restored to snapshot #${ch.n} (Undo available).`);
          void renderHistoryTabBody(true);
        } catch {
          hx.toast("Could not restore that snapshot.");
          restBtn.disabled = false;
          disarm();
        }
      });
      acts.append(restBtn);
    }

    if (data.canFork) {
      const forkBtn = h("button", { type: "button", class: "cs-mini-btn", text: "Make a copy", "aria-label": `Make a personal copy from snapshot #${ch.n}` }) as HTMLButtonElement;
      forkBtn.addEventListener("click", async () => {
        forkBtn.disabled = true;
        forkBtn.textContent = "Copying…";
        try {
          const res = await fetch(`${base}/${ch.n}/fork`, {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: "{}",
          });
          const out = await res.json().catch(() => null) as { url?: string } | null;
          if (!res.ok || !out?.url) throw new Error("Copy failed");
          hx.toast("Created a new private copy.");
          window.open(out.url, "_blank", "noopener");
        } catch {
          hx.toast("Could not create a copy from that snapshot.");
        } finally {
          forkBtn.disabled = false;
          forkBtn.textContent = "Make a copy";
        }
      });
      acts.append(forkBtn);
    }
    item.append(acts);
    frag.append(item);
  }
  body.replaceChildren(frag);
}

function openStatusDrawer(tab: "status" | "history" = "status"): void {
  const hx = host;
  if (!hx) return;
  statusDrawerTab = tab;
  if (!statusDrawerBg) {
    statusPrevFocus = document.activeElement as HTMLElement | null;
    const bg = h("div", { class: "cs-drawer-bg" });
    const drawer = h("aside", { class: "cs-drawer", role: "dialog", "aria-modal": "true", "aria-labelledby": "cs-dr-t" });
    const runnerObj = hx.info.role === "member" ? (hx.info.myRunner || hx.info.runner) : hx.info.runner;
    const comp = h("button", {
      type: "button",
      class: `cs-dr-comp${runnerObj ? " on" : ""}`,
      title: runnerObj ? "Connected computer — click to manage trust" : "Computer offline — click for setup",
    }, h("i", { "aria-hidden": "true" }), h("span", { text: runnerObj?.name ? `Connected: ${runnerObj.name}` : "Computer offline · Connect" }));
    comp.addEventListener("click", () => {
      closeStatusDrawer();
      if (runnerObj && hx.info.role === "owner") askTrust();
      else openRunnerHelp();
    });
    const closeBtn = btn("✕", "btn", { "aria-label": "Close Activity & History" });
    closeBtn.addEventListener("click", closeStatusDrawer);
    const head = h("div", { class: "cs-dr-head" }, h("div", {}, h("h2", { id: "cs-dr-t", class: "cs-dr-title", text: "Activity & History" }), comp), closeBtn);

    const tStatus = h("button", { type: "button", id: "cs-tab-status", class: "cs-dr-tab", role: "tab", "aria-selected": "false", text: "Activity" }) as HTMLButtonElement;
    const tHist = h("button", { type: "button", id: "cs-tab-history", class: "cs-dr-tab", role: "tab", "aria-selected": "false", text: "History" }) as HTMLButtonElement;
    const body = h("div", { class: "cs-dr-body", role: "tabpanel" });
    const setTab = (next: "status" | "history") => {
      statusDrawerTab = next;
      const isS = next === "status";
      tStatus.classList.toggle("active", isS);
      tHist.classList.toggle("active", !isS);
      tStatus.setAttribute("aria-selected", String(isS));
      tHist.setAttribute("aria-selected", String(!isS));
      tStatus.tabIndex = isS ? 0 : -1;
      tHist.tabIndex = !isS ? 0 : -1;
      body.setAttribute("aria-labelledby", isS ? "cs-tab-status" : "cs-tab-history");
      if (isS) renderStatusTabBody();
      else void renderHistoryTabBody(true);
    };
    tStatus.addEventListener("click", () => setTab("status"));
    tHist.addEventListener("click", () => setTab("history"));
    const tabs = h("div", { class: "cs-dr-tabs", role: "tablist", "aria-label": "Activity sections" }, tStatus, tHist);
    tabs.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const next = statusDrawerTab === "status" ? "history" : "status";
      setTab(next);
      (next === "status" ? tStatus : tHist).focus();
    });
    drawer.append(head, tabs, body);
    drawer.addEventListener("keydown", (e) => e.stopPropagation());
    bg.append(drawer);
    bg.addEventListener("click", (e) => { if (e.target === bg) closeStatusDrawer(); });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && statusDrawerBg) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeStatusDrawer();
      }
    };
    window.addEventListener("keydown", onKey, true);
    statusDrawerKeyCleanup = () => window.removeEventListener("keydown", onKey, true);
    document.body.append(bg);
    statusDrawerBg = bg;
    statusDrawerTimer = window.setInterval(() => {
      syncStatusBtn();
    }, 1500);
    setTab(tab);
    (tab === "status" ? tStatus : tHist).focus();
  } else {
    const tStatus = statusDrawerBg.querySelector<HTMLButtonElement>("#cs-tab-status");
    const tHist = statusDrawerBg.querySelector<HTMLButtonElement>("#cs-tab-history");
    const isS = tab === "status";
    tStatus?.classList.toggle("active", isS);
    tHist?.classList.toggle("active", !isS);
    tStatus?.setAttribute("aria-selected", String(isS));
    tHist?.setAttribute("aria-selected", String(!isS));
    if (isS) renderStatusTabBody();
    else void renderHistoryTabBody(true);
  }
}


export function registerChrome(): void {
  if (window.__tinkingChrome) return;
  const style = document.createElement("style");
  style.textContent = CSS.replace(/\n/g, "");
  document.head.append(style);
  const api: ChromeApi & { notifyMentions: typeof notifyMentions } = {
    setup(x) {
      host = x;
      void whoAmI().then(() => (drawStatus(), x.socialChanged?.()));
      void fetchMyRunner();
      watchDesk();
      if (x.info.role === "collab") void fetchSocial();
      drawStatus();
      drawAvatar();
      wireRichMentions();
      wireSideChat();
    },
    setupKeep(x) {
      keepHost = x;
      drawAvatar();
      void whoAmI().then(moveAll);
    },
    keepRows,
    accountRows,
    cloudNew,
    created,
    openMoved,
    kept: (field, locked) => void whoAmI().then(() => {
      const name = signedIn();
      if (name && !locked) return moveNow(name, field);
      keepHost?.toast(name ? "Yours now, in this browser." : `Yours now. ${SIGNED_OUT_LINE}`);
    }),
    rows: (close) => visitRows((label, run) => host!.row(label, () => (close(), run()))),
    tinkUpvote,
    runner,
    storyRow,
    openShare,
    copyLink,
    thoughts: () => (me ? me.fields.map((f) => ({ title: wordsOf(f), words: f.title, url: f.url, here: f.handle === host?.live.h && f.field === host?.live.s })) : []),
    fetchThoughts: () => Promise.all([whoAmI(), fetchFaces()]).then(() => {}),
    newField,
    changed() {
      shareOpen?.();
      drawStatus();
    },
    tinkRows,
    notifyMentions,
  };
  window.__tinkingChrome = api;
}
