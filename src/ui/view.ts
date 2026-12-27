// A shared Field (site build only). `#view=@h/s`: shown inside the link page's frame, read
// only, with a walk through it. `#import=@h/s`: Make it yours, copied into this browser's Fields.
// The engine side (fetching, the in-memory store, the copy) is in view-engine.ts; this file is
// the page side and imports nothing from the engine, so the local app's page stays as it was.
import { local } from "../../site/install.json";
import { h } from "./kit.js";
import type { RenderHandlers } from "./render.js";
import { copyTextToClipboard } from "./render.js";

export interface ViewTarget {
  h: string;
  s: string;
}

/** What the engine learned from the shared Field (filled by view-engine.ts). */
export interface ViewInfo {
  title: string;
  by: string;
  order: string[];
  failed: boolean;
  /** Portal targets that are shared Fields of the same person. */
  shared: Set<string>;
}

interface Cam {
  x: number;
  y: number;
  zoom: number;
}

/** What view mode needs from the canvas (app.ts). */
export interface ViewApi {
  camera(): Cam;
  setCamera(c: Cam): void;
  /** Draws what is in view now (after a camera move ends). */
  settle(): void;
  fit(): Cam | null;
  rect(id: string): { x: number; y: number; w: number; h: number } | null;
  cardEl(id: string): HTMLElement | null;
  toast(msg: string): void;
  /** The one Tink picked on the page, if one is. */
  picked(): string | null;
  /** Story: the thought at a chapter (the page around sends it), or now again. */
  story(state?: never): void;
}

const HANDLE = /^[a-z0-9][a-z0-9-]{1,30}$/;
export const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const NOT_HERE = "This thought is not here. It may be private, or it may have been taken down.";

function target(kind: "view" | "import"): ViewTarget | null {
  // A view link (sharing) adds `&k=<secret>` after the Field's id: read here, then taken out of the address.
  // The page around it adds `&theme=dark|light|system` (applied before first paint, template.html).
  const m = new RegExp(`^#${kind}=@([^/&]+)/([^/&]+)${kind === "view" ? "((?:&\\w+=[\\w-]*)*)" : ""}$`).exec(location.hash);
  if (!m || !HANDLE.test(m[1]!) || !SLUG.test(m[2]!)) return null;
  const q = new URLSearchParams(m[3] ?? "");
  const t = q.get("theme");
  if (t === "dark" || t === "light" || t === "system") viewTheme = t;
  // `&bar=0`: the page around draws the only bar (point 25); this frame keeps the walk pill and says what is selected.
  if (q.get("bar") === "0") viewBare = true;
  // `&pad=N`: on a phone the page's bar covers the bottom N px of this frame (it fills the screen behind the bar).
  const pd = Number(q.get("pad"));
  if (pd > 0 && pd < 400) document.documentElement.style.setProperty("--tk-pad", `${pd}px`);
  const tk = q.get("tink");
  if (tk && /^[\w.:-]{1,80}$/.test(tk)) viewTink = tk;
  const k = q.get("k");
  if (k && /^[A-Za-z0-9_-]{22,128}$/.test(k)) {
    viewSecret = k;
    history.replaceState(history.state, "", `${location.pathname}${location.search}#view=@${m[1]}/${m[2]}${viewTheme ? `&theme=${viewTheme}` : ""}${viewBare ? "&bar=0" : ""}${viewTink ? `&tink=${viewTink}` : ""}`);
  }
  return { h: m[1]!, s: m[2]! };
}
let viewSecret = "";
/** `&bar=0`: no bar of this frame's own, only the walk pill (the service's page draws the bar). */
export let viewBare = false;
/** `&tink=<card>`: the one Tink the address names; the walk starts there. */
let viewTink = "";
/** The theme the page around a shared view gave it, or "" (then this browser's own choice). */
export let viewTheme: "" | "dark" | "light" | "system" = "";
/**
 * The view link's secret, or "". It goes only to this Field's own doors on this address: the socket and the
 * reads of the Field and its files (view-engine.ts), never into the address bar, a log line or any other request.
 */
export const viewKey = () => viewSecret;

export const VIEW: ViewTarget | null = __SITE__ ? target("view") : null;
export const IMPORT: ViewTarget | null = __SITE__ && !VIEW ? target("import") : null;
/**
 * `#open=<a Field file, base64url>`: "Open in Tinking" on a docs example. Anyone can make such a link,
 * so the file arrives as any file someone hands you does (importField): every Tink a proposal.
 */
export const OPEN: string | null = __SITE__ && !VIEW && !IMPORT ? (/^#open=([\w-]{8,})$/.exec(location.hash)?.[1] ?? null) : null;
/** At `#view=` with no parent window: a shared Field is only ever drawn inside the link page. */
export const VIEW_TOP = Boolean(VIEW) && window.parent === window;
export const viewInfo: ViewInfo = { title: "", by: "", order: [], failed: false, shared: new Set() };

type Importer = (t: ViewTarget) => Promise<{ text: string; title: string }>;
let importer: Importer | null = null;
export function useImporter(fn: Importer): void {
  importer = fn;
}

// Section 4 of the contract, plus https://tile.openstreetmap.org (the map Tink's tiles have no
// subdomain), https://i.ytimg.com (a YouTube Tink's poster) and https://www.loom.com (a Loom Tink's
// player). The hosts are joined to their scheme here, so the page names no other origin as text
// (scripts/build-site.mjs refuses one): a policy loads nothing.
const https = (hosts: string) => hosts.split(" ").map((x) => `https:/${"/"}${x}`).join(" ");
export const VIEW_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  `img-src 'self' data: blob: ${https("*.tile.openstreetmap.org tile.openstreetmap.org i.ytimg.com")}; ` +
  "media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; " +
  `frame-src ${https("www.youtube-nocookie.com www.youtube.com open.spotify.com w.soundcloud.com embed.podcasts.apple.com www.openstreetmap.org player.vimeo.com www.loom.com")}; ` +
  "object-src 'none'; base-uri 'none'; form-action 'none'";

const CSS = `
.tk-story #pill-top-right,.tk-story .tk-v{visibility:hidden}
.tk-view #pill-top-left>:not(.tk-v),.tk-view #pill-top-right>:not(.tk-v),.tk-view #pill-bottom-left>:not(.tk-v),
.tk-view #btn-tidy,.tk-view #card-action-bar,.tk-view #studio-popover,.tk-view #drop-overlay,.tk-view #sketch-toolbar,
.tk-view .fw-port,.tk-view .resize-handle,.tk-view .resize-edge,.tk-view .status-stamp,.tk-view .fw-author-chip,.tk-view .fw-claim-chip,
.tk-view .note-marker,.tk-view .card-actions-bar,.tk-view .card-inline-action,.tk-view .card-followup-bar,.tk-view .card-install,
.tk-view .chat-composer,.tk-view .chat-action-drop,.tk-view .chat-turn-actions,.tk-view .chat-header-controls,.tk-view .box-colors,.tk-view .box-style,
.tk-view .img-floating-tools,.tk-view .card-receipt,.tk-view .proposal-btn,.tk-view .proposal-note,
.tk-view .chat-proposal-banner,.tk-view .fw-pdf-page-quote-bar,.tk-view .chat-icon-btn,.tk-view .agent-picker-select,.tk-view .term-focus-bar,
.tk-view .fw-audio-tr-add,.tk-view .fw-audio-tr-btn,.tk-view .fw-audio-tr-actions,.tk-view .fw-portal-card[data-not-shared] .fw-portal-enter{display:none!important}
.tk-view .field-card{outline:2px solid transparent;outline-offset:3px;transition:outline-color .3s ease,transform 160ms cubic-bezier(.2,.8,.2,1),box-shadow 160ms ease}
.tk-view .field-card.tk-held{transform:scale(1.025);box-shadow:var(--shadow-float);z-index:30;cursor:grabbing}
.tk-view .tk-head{display:flex;align-items:baseline;min-width:0}
.tk-view .tk-title{font-weight:600;font-size:13px;max-width:max(120px,calc(100vw - 820px));overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 2px 0 6px}
.tk-view .tk-head :is(.tk-report,.tk-dot){display:none;font-size:12px;color:var(--text-secondary)}
.tk-view .tk-by{font-size:12px;color:var(--text-secondary);text-decoration:none;white-space:nowrap;padding:0 6px 0 2px}
.tk-view .tk-by:hover,.tk-view .tk-by:focus-visible{text-decoration:underline}
.tk-view .tk-count{display:inline-block;text-align:center;font-size:12.5px;color:var(--text-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.tk-view #pill-bottom-left .tk-v{white-space:normal}
.tk-view .tk-report{border:0;background:none;padding:2px 2px;font:inherit;color:var(--text-primary);text-decoration:underline;cursor:pointer}
.tk-bare #pill-top-left,.tk-bare #pill-bottom-left,.tk-bare #pill-bottom-right{display:none!important}
.tk-bare #pill-top-right{position:fixed;top:auto;right:auto;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));overflow:visible}
.tk-bare #pill-top-right .btn{min-width:44px;min-height:44px;justify-content:center;font-size:18px}
@media (max-width:719px){.tk-bare #pill-top-right{bottom:calc(var(--tk-pad,66px) + 12px)}.tk-bare #tinking-version{bottom:calc(var(--tk-pad,66px) + 4px)}}
.tk-missing{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;font-size:15px;color:var(--text-primary);text-align:center;padding:24px}
.tk-missing a{color:var(--text-secondary);font-size:14px}
.tk-blocked{display:flex;flex-direction:column;gap:2px;padding:10px 12px;text-decoration:none;color:var(--text-primary);font-size:13px;overflow-wrap:anywhere}
.tk-blocked span{color:var(--text-secondary);font-size:12px}
.tk-view .scope-chip{pointer-events:none;cursor:default}
.tk-view .tk-dot{padding:0 0 0 5px}
@media (pointer:coarse){.tk-view .tk-head :is(.tk-by,.tk-report){position:relative}
.tk-view .tk-head :is(.tk-by,.tk-report)::after{content:"";position:absolute;z-index:1;left:50%;top:-10px;bottom:-8px;width:max(100%,32px);height:auto;transform:translateX(-50%)}}
@media (max-width:640px){.tk-view .tk-open,.tk-view #pill-top-right .hud-sep.tk-v{display:none}
.tk-view .tk-mine{margin-left:auto}}
@media (max-width:720px){.tk-view #pill-bottom-left{display:none!important}
.tk-view .tk-head{flex-direction:column;align-items:flex-start;flex:1}
.tk-view .tk-title{max-width:calc(100vw - 90px);padding:0 6px}
.tk-view .tk-head :is(.tk-report,.tk-dot){display:inline}}
`;

/** Before anything from the Field is fetched or drawn (called by browser-engine.ts). */
export function enterView(): void {
  const root = document.documentElement;
  if (VIEW_TOP && VIEW) {
    root.style.display = "none";
    location.replace(`/@${VIEW.h}/${VIEW.s}`);
    return;
  }
  const meta = document.createElement("meta");
  meta.httpEquiv = "Content-Security-Policy";
  meta.content = VIEW_CSP;
  document.head.prepend(meta);
  root.classList.add("tk-view");
  if (viewBare) root.classList.add("tk-bare");
  document.head.append(h("style", { text: CSS }));
  // A picture the policy blocks (or that is gone) leaves its link, never a broken picture.
  document.addEventListener("error", onImageError, true);
  guardInputs();
}

function onImageError(e: Event): void {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  let u: URL | null = null;
  try {
    u = new URL(img.currentSrc || img.src, location.href);
  } catch {
    // not an address
  }
  if (!u || u.origin === location.origin || !/^https?:$/.test(u.protocol)) {
    img.style.visibility = "hidden";
    return;
  }
  // A link's own card already shows its title and domain.
  if (img.closest(".fw-unfurl-card")) {
    img.remove();
    return;
  }
  const domain = u.hostname.replace(/^www\./, "");
  const a = h("a", { class: "tk-blocked", href: u.href, target: "_blank", rel: "noopener noreferrer" }, img.alt || domain, h("span", { text: domain }));
  img.replaceWith(a);
}

const phone = () => window.innerWidth <= 640;
/** Where a Tink's top lands when it is placed at the top: under the title pill. */
const TOP_GAP = 84;
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The words of a paragraph are at least this big on the screen when a thought of words opens (report 014). */
const READ_PX = 12;
/**
 * What the page around covers of this frame, measured there: its top bar and, on a phone, its dock, in px from each
 * edge (`{ type: "tinking:room", top, bottom }`). The walk pill stands above the dock, and Tinks are placed between. -1: not told.
 */
const room = { top: -1, bottom: -1 };
let onRoom: (() => void) | null = null;
if (__SITE__ && VIEW) window.addEventListener("message", (e) => {
  const d = e.data as { type?: unknown; top?: unknown; bottom?: unknown } | null;
  const px = (v: unknown) => (typeof v === "number" && v >= 0 && v < 400 ? Math.round(v) : -1);
  if (e.source !== window.parent || e.origin !== parentOrigin() || d?.type !== "tinking:room" || px(d.top) < 0 || px(d.bottom) < 0) return;
  room.top = px(d.top);
  room.bottom = px(d.bottom);
  if (room.bottom > 0) document.documentElement.style.setProperty("--tk-pad", `${room.bottom}px`);
  onRoom?.();
});

/** cubic-bezier(.2,.8,.2,1) */
function ease(x: number): number {
  const b = (a: number, c: number, t: number) => 3 * a * t * (1 - t) * (1 - t) + 3 * c * t * t * (1 - t) + t * t * t;
  const d = (a: number, c: number, t: number) => 3 * a * (1 - t) * (1 - t) + 6 * (c - a) * t * (1 - t) + 3 * (1 - c) * t * t;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = b(0.2, 0.2, t) - x;
    if (Math.abs(err) < 1e-5) break;
    t = Math.min(1, Math.max(0, t - err / Math.max(1e-4, d(0.2, 0.2, t))));
  }
  return b(0.8, 1, t);
}

/** Runs `frame(eased)` for `ms` on the contract's curve; one at a time per key. */
const tweens = new Map<string, number>();
export function tween(key: string, ms: number, frame: (e: number) => void, done?: () => void): void {
  cancelAnimationFrame(tweens.get(key) ?? 0);
  if (reduced()) {
    frame(1);
    done?.();
    return;
  }
  const t0 = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / ms);
    frame(ease(p));
    if (p < 1) tweens.set(key, requestAnimationFrame(step));
    else {
      tweens.delete(key);
      done?.();
    }
  };
  tweens.set(key, requestAnimationFrame(step));
}

export function stopTween(key: string): void {
  cancelAnimationFrame(tweens.get(key) ?? 0);
  tweens.delete(key);
}

/** Everything that would change the Field does nothing; links open in a new tab; portals go through the link page. */
export function lockHandlers(hd: RenderHandlers): void {
  const no = () => {};
  const k = hd as unknown as Record<string, unknown>;
  for (const name of [
    "onToggleTodo", "onAdoptCard", "onAnswerAsk", "onSendAgentCard", "onFocusTermSubmit", "onDeleteBox", "onSetBox",
    "onCancelCard", "onRunCard", "onResetSession", "onFollowUp", "onAgentSpecChange", "onChatSend",
    "onChatDropCard", "onChatClear", "onChatFocus", "onChatEditTitle", "onToggleImageFrame", "onDropAgentAnswer",
    "onSaveAudioTranscript", "onCreatePdfQuoteCard", "onAddLinkedPdf", "onInstall",
  ]) k[name] = no;
  delete hd.onAddAgain;
  hd.onEnterField = (to) => {
    if (!VIEW || !viewInfo.shared.has(to)) return;
    window.parent.postMessage({ tinking: "go", to: to.startsWith("@") ? `/${to}` : `/@${VIEW.h}/${to}` }, parentOrigin() || "*");
  };
  hd.onOpenLink = (url) => {
    let u: URL;
    try {
      u = new URL(url, location.href);
    } catch {
      return;
    }
    if (/^(https?|mailto):$/.test(u.protocol)) window.open(u.href, "_blank", "noopener,noreferrer");
  };
  hd.onOpenVideoPopout = hd.onOpenLink;
}

/** The address of the app the link was opened from: the link page's origin when the frame knows it. */
function linkOrigin(): string {
  try {
    const u = new URL(document.referrer);
    if (/^https?:$/.test(u.protocol)) return u.origin;
  } catch {
    // no referrer
  }
  return location.origin;
}

function dialog(title: string, body: Node[], actions: HTMLButtonElement[]): HTMLDialogElement {
  const prev = document.activeElement as HTMLElement | null;
  const dlg = h("dialog", { class: "fw-dialog ask-dialog", "aria-label": title },
    h("div", { class: "dialog-head" }, h("span", { text: title })),
    h("div", { class: "dialog-body" }, ...body, h("div", { class: "dialog-actions" }, ...actions)),
  );
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  dlg.addEventListener("close", () => {
    dlg.remove();
    prev?.focus?.();
  });
  document.body.append(dlg);
  dlg.showModal();
  actions[0]?.focus();
  return dlg;
}

const btn = (text: string, cls = "btn") => h("button", { type: "button", class: cls, text });

function openInMine(t: ViewTarget): void {
  const pkg = /npx -y (\S+)/.exec(local.command)?.[1] ?? "https://tinking.app/tinking.tgz";
  const line = `npx -y ${pkg} open ${linkOrigin()}/@${t.h}/${t.s}`;
  const copy = (b: HTMLButtonElement, label: string) => () =>
    void copyTextToClipboard(line).then(() => {
      b.textContent = "Copied";
      window.setTimeout(() => (b.textContent = label), 1200);
    });
  const main = btn("Copy the line", "btn primary");
  main.addEventListener("click", copy(main, "Copy the line"));
  const close = btn("Close");
  const dlg = dialog(
    "Open in your own Tinking",
    [
      h("p", { class: "dialog-message", text: "Tinking runs on your computer, with the AI you already use. Paste this line in a terminal:" }),
      h("div", { class: "install-line" }, h("code", { text: line })),
      h("p", { class: "install-note", text: "No Tinking yet? That line fetches it and keeps a copy of this thought on your computer, then says how to open it." }),
    ],
    [main, close],
  );
  close.addEventListener("click", () => dlg.close());
}

function report(t: ViewTarget, api: ViewApi): void {
  // From a Tink (the one picked, else the one the walk is on): the report names it.
  // The Tink the thought opens on is not chosen: then the report is of the thought, as Re-tink is.
  const id = api.picked() || (document.documentElement.dataset.tkChosen ? document.documentElement.dataset.tkCurrent : "");
  // Only an id the service takes (else the whole report would be refused).
  const cardId = id && /^[\w.:-]{1,128}$/.test(id) ? id : undefined;
  const input = h("input", { class: "dialog-input", type: "text", maxlength: "500", autocomplete: "off" });
  const err = h("p", { class: "dialog-error", role: "alert" });
  err.hidden = true;
  const send = btn("Send report", "btn primary");
  const cancel = btn("Cancel");
  const dlg = dialog(
    cardId ? "Report this Tink" : "Report",
    [h("label", { class: "dialog-section" }, h("span", { class: "dialog-label", text: "What is wrong with it? (optional)" }), input), err],
    [send, cancel],
  );
  input.focus();
  cancel.addEventListener("click", () => dlg.close());
  const go = async () => {
    send.disabled = true;
    err.hidden = true;
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        credentials: "omit",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle: t.h, slug: t.s, reason: input.value.trim().slice(0, 500), cardId }),
      });
      if (!res.ok) throw new Error(String(res.status));
      dlg.close();
      api.toast("Sent. Thank you.");
    } catch {
      err.textContent = "The report did not go through. Try again in a while.";
      err.hidden = false;
      send.disabled = false;
    }
  };
  send.addEventListener("click", () => void go());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void go();
    }
  });
}

/** The one line a Field that cannot be read leaves. */
export function showViewMissing(): void {
  for (const id of ["pill-top-left", "pill-top-right", "pill-bottom-left", "pill-bottom-right", "boot-loader"]) {
    document.getElementById(id)?.remove();
  }
  document.body.append(h("div", { class: "tk-missing", role: "alert" },
    h("p", { text: NOT_HERE }),
    h("a", { href: "/", target: "_top", text: "Go to the Collective" }),
  ));
}

/** The chrome and the walk. Called once the Field is drawn. */
export function startView(t: ViewTarget, api: ViewApi): void {
  const info = viewInfo;
  say = api.toast;
  if (waiting) (say(waiting), (waiting = null));
  const v = <T extends HTMLElement>(el: T): T => (el.classList.add("tk-v"), el);

  // Top left: the title, shared by @h (the link page around it has the menu and back).
  const tl = document.getElementById("pill-top-left")!;
  tl.setAttribute("aria-label", "Shared thought");
  // On a phone the title has its own line, and Report goes beside the byline.
  const repTop = h("button", { type: "button", class: "tk-report", text: "Report" });
  repTop.addEventListener("click", () => report(t, api));
  tl.append(v(h("div", { class: "tk-head" },
    h("span", { class: "tk-title", text: info.title || t.s, title: info.title || t.s }),
    h("span", null,
      h("a", { class: "tk-by", href: `/@${info.by || t.h}`, target: "_top", text: `shared by @${info.by || t.h}` }),
      h("span", { class: "tk-dot", text: "· ", "aria-hidden": "true" }),
      repTop,
    ),
  )));

  // Top right: ‹ · 1 of 8 · Next → | Open in my Tinking · Copy all N Tinks (with bar=0: only ‹ 1 of 8 ›, at the bottom)
  const tr = document.getElementById("pill-top-right")!;
  tr.setAttribute("aria-label", "Walk through");
  const back = v(btn("‹", "btn tk-back"));
  back.setAttribute("aria-label", viewBare ? "Previous Tink" : "Back");
  const count = v(h("span", { class: "tk-count", "aria-live": "polite" }));
  const next = v(btn(viewBare ? "›" : "Next →", "btn tk-next"));
  if (viewBare) next.setAttribute("aria-label", "Next Tink");
  const open = v(btn("Open in my Tinking", "btn tk-open"));
  const mine = v(btn(`Copy all ${info.order.length} Tinks`, "btn primary tk-mine"));
  // A view link's Field is not public: it cannot be copied by its address, so neither is offered.
  tr.append(back, count, next, ...(viewSecret || viewBare ? [] : [v(h("span", { class: "hud-sep", "aria-hidden": "true" })), open, mine]));
  open.addEventListener("click", () => openInMine(t));
  mine.addEventListener("click", () => window.parent.postMessage({ tinking: "make-yours" }, parentOrigin() || "*"));

  // Bottom left: what this is, and Report.
  const bl = document.getElementById("pill-bottom-left")!;
  bl.setAttribute("role", "note");
  bl.removeAttribute("aria-live");
  const rep = h("button", { type: "button", class: "tk-report", text: "Report" });
  rep.addEventListener("click", () => report(t, api));
  bl.append(v(h("span", { class: "tk-say", text: viewSecret ? "You are viewing a thought shared with you by its link. Nothing here can run or change." : "You are viewing a shared thought. Nothing here can run or change until you copy it." })), v(rep));

  // The walk: -1 the whole board, 0..n-1 a Tink, n the whole board after the last.
  const order = info.order.filter((id) => api.rect(id));
  const n = order.length;
  const total = `${n} Tink${n === 1 ? "" : "s"}`;
  count.style.minWidth = `${Math.max(total.length, `${n} of ${n}`.length) + 1}ch`;
  let at = -1;
  // The current Tink keeps its outline (a rule by id, so it survives the Tink being drawn again).
  const mark = h("style");
  document.head.append(mark);
  // With bar=0 the page around is told which Tink is selected (the walk's, or one tapped), only at its own origin.
  const parent = viewBare ? parentOrigin() : "";
  // Only a Tink the person chose (tapped, or walked to) is told: the one the thought opens on is not, so the page's
  // Re-tink acts on the whole thought until then.
  let told: string | null = null;
  // Where the chosen Tink is seen, in px of this frame (`{ type: "tinking:box", cardId, box: { x, y, w, h } | null }`,
  // null when it is not drawn), told while a hand, a wheel or a glide moves the view: the page around puts its
  // upvote and Re-tink beside it on a phone. Told only when it changed.
  let boxKey = "";
  let boxUntil = 0;
  let boxOn = false;
  const boxTick = () => {
    boxOn = false;
    if (!told) return;
    const r = api.cardEl(told)?.getBoundingClientRect();
    const box = r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null;
    const k = JSON.stringify(box);
    if (k !== boxKey) (boxKey = k), window.parent.postMessage({ type: "tinking:box", cardId: told, box }, parent);
    if (performance.now() < boxUntil) (boxOn = true), requestAnimationFrame(boxTick);
  };
  const boxWake = () => {
    boxUntil = performance.now() + 800;
    if (!boxOn && told) (boxOn = true), requestAnimationFrame(boxTick);
  };
  if (parent) for (const t of ["pointermove", "pointerup", "wheel", "resize"]) window.addEventListener(t, boxWake, { capture: true, passive: true });
  const current = (id: string | null, chosen = true) => {
    const tell = chosen ? id : null;
    if (parent && told !== tell) window.parent.postMessage({ type: "tinking:select", cardId: tell }, parent);
    if (told !== tell) boxKey = "";
    told = tell;
    if (parent) boxWake();
    document.documentElement.dataset.tkChosen = tell ? "1" : "";
    document.documentElement.dataset.tkCurrent = id ?? "";
    // The outline says a Tink is chosen: the one the thought opens on has none.
    mark.textContent = tell ? `.tk-view .field-card[data-card-id="${window.CSS.escape(tell)}"]{outline-color:var(--accent)}` : "";
  };

  const paint = () => {
    count.textContent = at < 0 || at >= n ? total : `${at + 1} of ${n}`;
    if (!viewBare) next.textContent = at < 0 ? "Walk through →" : at >= n ? "Start over" : at === n - 1 ? "See it all" : "Next →";
    back.disabled = at < 0;
    next.disabled = n === 0;
  };

  const area = () => {
    const top = viewBare ? (room.top >= 0 ? room.top + 8 : 72) : (tl.getBoundingClientRect().bottom || 50) + 12;
    const bar = tr.getBoundingClientRect();
    const bottom = phone() || viewBare ? (bar.top || window.innerHeight - 60) - 12 : window.innerHeight - 56;
    return { top, bottom };
  };

  const cameraFor = (id: string): Cam | null => {
    const r = api.rect(id);
    if (!r) return null;
    const vw = window.innerWidth;
    const { top, bottom } = area();
    const availH = Math.max(120, bottom - top);
    // As wide as most of the screen, and whole: a Tink taller than the room left is made smaller to fit, unless
    // that would make its words too small to read; then its top comes first, under the title.
    const across = phone() ? (0.86 * vw) / r.w : Math.min(1, (0.86 * vw) / r.w);
    const whole = Math.min(across, (0.94 * availH) / r.h);
    const fits = whole >= across * 0.6;
    const zoom = Math.max(0.05, Math.min(2.2, fits ? whole : across));
    const atTop = !fits;
    return {
      x: vw / 2 - (r.x + r.w / 2) * zoom,
      y: atTop ? Math.max(TOP_GAP, top) - r.y * zoom : top + availH / 2 - (r.y + r.h / 2) * zoom,
      zoom,
    };
  };

  const glide = (to: Cam, done?: () => void) => {
    const from = api.camera();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // The point at the centre of the screen moves in a straight line while the zoom changes evenly.
    const c0 = { x: (vw / 2 - from.x) / from.zoom, y: (vh / 2 - from.y) / from.zoom };
    const c1 = { x: (vw / 2 - to.x) / to.zoom, y: (vh / 2 - to.y) / to.zoom };
    tween("camera", 420, (e) => {
      const zoom = from.zoom * Math.pow(to.zoom / from.zoom, e);
      const cx = c0.x + (c1.x - c0.x) * e;
      const cy = c0.y + (c1.y - c0.y) * e;
      api.setCamera(e === 1 ? to : { x: vw / 2 - cx * zoom, y: vh / 2 - cy * zoom, zoom });
    }, () => {
      api.settle();
      done?.();
    });
  };

  // The opening view, in a thought mostly of words: when a paragraph in sight would be smaller than READ_PX on the
  // screen, the zoom that makes it READ_PX, or as near as keeps what it opens on whole across (4 px each side); that
  // centred across, its top at the top of the room.
  const readable = (to: Cam, id: string | null): Cam => {
    const vw = window.innerWidth;
    const { top, bottom } = area();
    let words = 0;
    let other = 0;
    let small = Infinity;
    for (const cid of order) {
      const el = api.cardEl(cid);
      const r = api.rect(cid);
      if (!el || !r) continue;
      // Words: a plain Tink's lines, and nothing drawn in it.
      const body = el.classList.contains("kind-idea") && el.querySelector(".card-line") ? el.querySelector<HTMLElement>(".card-body") : null;
      if (!body || el.querySelector("img, video, iframe, canvas, audio")) {
        other++;
        continue;
      }
      words++;
      const l = to.x + r.x * to.zoom;
      const t = to.y + r.y * to.zoom;
      if (l > vw || l + r.w * to.zoom < 0 || t > bottom || t + r.h * to.zoom < top || (body.textContent ?? "").trim().length < 40) continue;
      small = Math.min(small, Number.parseFloat(getComputedStyle(body).fontSize) || 13.5);
    }
    if (words <= other || !(small * to.zoom < READ_PX - 0.05)) return to;
    const rs = (id ? [id] : order).map((o) => api.rect(o)).filter((r): r is NonNullable<typeof r> => Boolean(r));
    const x0 = Math.min(...rs.map((r) => r.x));
    const x1 = Math.max(...rs.map((r) => r.x + r.w));
    const y0 = Math.min(...rs.map((r) => r.y));
    const zoom = Math.min(2.2, READ_PX / small, (vw - 8) / Math.max(1, x1 - x0));
    if (zoom <= to.zoom) return to;
    return { zoom, x: vw / 2 - ((x0 + x1) / 2) * zoom, y: top + 12 - y0 * zoom };
  };

  const show = (i: number, jump = false, chosen = true, opening = false) => {
    at = Math.max(-1, Math.min(n, i));
    paint();
    const id = at >= 0 && at < n ? order[at]! : null;
    current(id, chosen);
    const fit = id ? cameraFor(id) : api.fit();
    const to = fit && opening ? readable(fit, id) : fit;
    if (!to) return;
    if (jump) {
      api.setCamera(to);
      api.settle();
      return;
    }
    glide(to);
  };
  const forward = () => n > 0 && show(at >= n ? 0 : at + 1);
  const backward = () => at >= 0 && show(at - 1);
  next.addEventListener("click", forward);
  back.addEventListener("click", backward);

  const fitNow = () => {
    current(null);
    const to = api.fit();
    if (to) glide(to);
  };
  onWalkKey = (key) => {
    if (key === "next") forward();
    else if (key === "back") backward();
    else fitNow();
  };
  // A hand on the Field stops a glide at once.
  let moved = false;
  const stopGlide = () => ((moved = true), stopTween("camera"));
  document.getElementById("canvas-viewport")?.addEventListener("pointerdown", stopGlide, true);
  document.getElementById("canvas-viewport")?.addEventListener("wheel", stopGlide, { capture: true, passive: true });
  // The frame can get its size only after the thought opened (a slow page around it): until the reader
  // moves the Field, a new size places the same Tink (or the whole thought) again, so it stays in sight.
  window.addEventListener("resize", () => moved || show(at, true, told !== null, true));
  // The page around measured what it covers: the same again, in the room it leaves.
  onRoom = () => moved || show(at, true, told !== null, true);

  if (viewBare) {
    // A tap on a Tink selects it (its outline), and the walk goes on from there; on the Field, nothing is selected.
    // The Tink is read at the press: the Field captures the pointer, so the release lands on the Field.
    let down: { x: number; y: number; id: string | null } | null = null;
    const vp = document.getElementById("canvas-viewport");
    vp?.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY, id: (e.target as Element).closest?.<HTMLElement>(".field-card")?.dataset.cardId ?? null }), true);
    vp?.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const id = down.id;
      at = id ? order.indexOf(id) : -1;
      paint();
      current(id);
    }, true);
    // The page around asks for one Tink (or none: the whole thought).
    window.addEventListener("message", (e) => {
      const d = e.data as { type?: unknown; cardId?: unknown } | null;
      if (!parent || e.origin !== parent || e.source !== window.parent || d?.type !== "tinking:goto" || !(d.cardId === null || (typeof d.cardId === "string" && api.rect(d.cardId)))) return;
      const id = d.cardId as string | null;
      const i = id ? order.indexOf(id) : -1;
      if (i >= 0 || !id) return show(i);
      at = -1;
      paint();
      current(id);
      const to = cameraFor(id);
      if (to) glide(to);
    });
  }
  // Story: the page around (its own /assets/story.js) sends the thought at a chapter to draw here, then none: now again.
  const from = parentOrigin();
  let storyAt: number | null = null;
  let storyChosen = false;
  window.addEventListener("message", (e) => {
    const d = e.data as { type?: unknown; state?: { field?: { cards?: unknown } } | null } | null;
    if (!(from && e.origin === from && e.source === window.parent && d?.type === "tinking:story")) return;
    const on = Array.isArray(d.state?.field?.cards);
    // Any story open (an empty one too, which sends no thought to draw) lies over this frame: the walk pill gives way.
    document.documentElement.classList.toggle("tk-story", !!d.state);
    // A story starts with the whole thought in sight (framed first, so the chapter is already in view); closed, the
    // walk is where it was.
    if (on && storyAt === null) (storyAt = at), (storyChosen = told !== null), show(-1, true, false);
    api.story((on ? d.state : undefined) as never);
    if (!on && storyAt !== null) show(storyAt, true, storyChosen), (storyAt = null);
  });
  // The page around may offer Story only when this frame can draw it.
  if (from) window.parent.postMessage({ type: "tinking:story-ready" }, from);
  // The address may name one Tink (/@h/<thought>/<card>, passed on as &tink=): the walk starts there.
  const first = viewTink && order.indexOf(viewTink);
  // Otherwise a phone opens on the anchor (the walk's first), centred and whole; a wide screen sees it all.
  if (typeof first === "number" && first >= 0) show(first, true, true, true);
  else if (phone() && n > 0) show(0, true, false, true);
  else show(-1, true, false, true);
}

/** The origin of the page this frame is shown in, or "" when it cannot be known (then nothing is told). */
/** The page around the view frame, when the browser says (else "": then any, as the frame's own headers allow). */
export function parentOrigin(): string {
  const a = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins?.[0];
  if (a && a !== "null") return a;
  try {
    return document.referrer ? new URL(document.referrer).origin : "";
  } catch {
    return "";
  }
}

/** Controls inside a Tink that would change or run it: they do nothing in a shared Field. */
const EDITS = ".card-todo, .ask-option-btn, .card-followup-send, .chat-send-btn, .chat-action-btn[data-action=chat-drop-msg], [data-edit-card], .card-inline-action, .proposal-btn, .fw-audio-tr-btn, .fw-audio-tr-add, .term-focus-input";
let say: ((m: string) => void) | null = null;
/** A line said before the view was ready waits for it. */
let waiting: string | null = null;
/** One plain line for the reader (a live Field that stopped following its changes says why). */
export const viewSay = (m: string) => (say ? say(m) : (waiting = m));
let said = false;

let onWalkKey: ((key: "next" | "back" | "fit") => void) | null = null;
const inDialog = (t: EventTarget | null) => Boolean((t as HTMLElement | null)?.closest?.("dialog, input, textarea, select"));

/** Nothing reaches the Field from outside or from a key: no paste, no drop, no double-click to add, no shortcuts. */
function guardInputs(): void {
  const stop = (e: Event) => {
    if (inDialog(e.target)) return;
    e.stopImmediatePropagation();
    if (e.type === "dblclick") return;
    e.preventDefault();
    if (e instanceof DragEvent && e.dataTransfer) e.dataTransfer.dropEffect = "none";
  };
  for (const type of ["paste", "drop", "dragover", "dragenter", "dblclick"]) window.addEventListener(type, stop, true);
  // A press on a control that would change the Tink: nothing changes on screen, and the first
  // one of the visit says why.
  document.addEventListener("click", (e) => {
    const t = e.target as Element | null;
    if (!t?.closest?.("#card-layer, #box-layer") || !t.closest(EDITS)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!said && say) {
      said = true;
      say(viewBare ? "Re-tink it to change it." : "Copy it to change it.");
    }
  }, true);
  window.addEventListener("keydown", (e) => {
    if (inDialog(e.target)) return;
    // Zoom keys stay the app's; every other key the app knows would change something.
    if ((e.metaKey || e.ctrlKey) && !e.altKey && ["=", "+", "-", "_", "0"].includes(e.key)) return;
    if (e.key === "Tab" || e.key === "Escape") return;
    e.stopImmediatePropagation();
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const onControl = Boolean((e.target as HTMLElement | null)?.closest?.("button, a"));
    const key = e.key === "ArrowRight" || (e.key === " " && !onControl) ? "next" : e.key === "ArrowLeft" ? "back" : e.key === "f" || e.key === "F" ? "fit" : null;
    if (!key) return;
    e.preventDefault();
    onWalkKey?.(key);
  }, true);
}

/** Make it yours, the receiving side: copies the shared Field into this browser as a new Field. */
/** Opens `#open=`'s Field as a new Field of this browser; its id, or null. */
export async function runOpen(
  b64: string,
  call: (payload: { action: "import_field"; field: string; text: string; to: string }) => Promise<Record<string, unknown>>,
  toast: (m: string) => void,
): Promise<string | null> {
  let id: string | null = null;
  try {
    const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
    const text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const reply = await call({ action: "import_field", field: "main", text, to: "Example" });
    if (typeof reply.refused === "string") toast(reply.refused);
    else {
      id = typeof reply.field === "string" ? reply.field : null;
      // The arrival line says the rest (arrival).
      if (id) markFrom(id, "link");
    }
  } catch {
    toast("That link does not hold a thought.");
  }
  history.replaceState(history.state, "", location.pathname + location.search);
  return id;
}

export async function runImport(
  t: ViewTarget,
  call: (payload: { action: "import_published"; field: string; text: string; to: string }) => Promise<Record<string, unknown>>,
  toast: (m: string) => void,
): Promise<string | null> {
  let id: string | null = null;
  toast("Copying…");
  try {
    if (!importer) throw new Error("no importer");
    const { text, title } = await importer(t);
    const reply = await call({ action: "import_published", field: "main", text, to: title });
    if (typeof reply.refused === "string") toast(reply.refused);
    else {
      id = typeof reply.field === "string" ? reply.field : null;
      toast("This copy is yours. It is saved in this browser.");
    }
  } catch {
    toast(NOT_HERE);
  }
  history.replaceState(history.state, "", location.pathname + location.search);
  return id;
}

// ---------- A thought from a link or a file: one line on arrival, and Keep it ----------

/** This browser's thoughts that came from a link or a file and were not kept yet: { field: "link" | "file" }. */
export const FROM = "tinking-from";
const fromAll = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(FROM) || "{}") ?? {};
  } catch {
    return {};
  }
};
export function markFrom(field: string, kind: "link" | "file" | null): void {
  const all = fromAll();
  if (kind) all[field] = kind;
  else delete all[field];
  try {
    localStorage.setItem(FROM, JSON.stringify(all));
  } catch {
    // Storage unavailable: the line goes with the page.
  }
}

const ARRIVAL_CSS = `#tk-arrival{position:fixed;z-index:45;top:calc(62px + var(--st,0px));left:50%;transform:translateX(-50%);width:max-content;max-width:min(560px,calc(100vw - 16px));box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:6px 6px 6px 16px;background:var(--chrome-bg);border:1px solid var(--chrome-border);border-radius:24px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:var(--shadow-float);color:var(--text-primary);font:500 13px/1.4 var(--font-mono)}
#tk-arrival button{flex:none;min-height:44px;padding:0 18px;border:0;border-radius:22px;background:var(--ink);color:var(--void);font:700 13px var(--font-mono);cursor:pointer}
#tk-arrival button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
@media (max-width:720px){#tk-arrival{top:auto;bottom:calc(72px + var(--sb,0px));margin-bottom:var(--kb,0px)}}`;
let arrivalEl: HTMLElement | null = null;

/** Some of a kind, in words: "1 command", "2 AI Tinks". */
const some = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? "" : "s"}`] : []);

/**
 * The line a thought from a link or a file shows until it is kept: where it came from, what of it reaches outside
 * (its commands, AI Tinks and tables read from a file: Keep it leaves each with its own Adopt), and Keep it.
 */
export function arrival(
  field: string,
  snap: { doc: { cards: Array<{ id: string; author: string }> }; cardTrust: Record<string, string>; parsed: Record<string, { kind: string } | undefined> },
  keep: (locked: number) => void,
): void {
  const kind = fromAll()[field];
  if (!kind) return void arrivalEl?.remove();
  const n = { shell: 0, ai: 0, data: 0 };
  for (const c of snap.doc.cards) {
    const t = snap.cardTrust[c.id];
    if (c.author !== "imported" || (t !== "proposal" && t !== "changed_since_adopted")) continue;
    const k = snap.parsed[c.id]?.kind;
    n[k === "shell" ? "shell" : k === "agent" || k === "chat" ? "ai" : "data"]++;
  }
  const runs = [...some(n.shell, "command"), ...some(n.ai, "AI Tink"), ...some(n.data, "table read from a file")];
  const locked = n.shell + n.ai + n.data;
  const text = `This came from a ${kind}.${locked ? ` Its ${runs.join(" and ")} ${locked === 1 ? "stays locked until you adopt it" : "stay locked until you adopt each"}.` : ""}`;
  if (!arrivalEl) {
    document.head.append(h("style", { text: ARRIVAL_CSS }));
    arrivalEl = h("div", { id: "tk-arrival", role: "status" }, h("span"), h("button", { type: "button", text: "Keep it" }));
    arrivalEl.lastElementChild!.addEventListener("click", () => keep(Number(arrivalEl!.dataset.locked)));
  }
  arrivalEl.firstElementChild!.textContent = text;
  arrivalEl.dataset.locked = String(locked);
  if (!arrivalEl.isConnected) document.body.append(arrivalEl);
}
