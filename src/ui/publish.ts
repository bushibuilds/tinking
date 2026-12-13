// Publishing a Field from the local app (contract section 7): the Field menu rows, the Publish
// dialog, Take down, and the link-preview picture drawn in the page.
// Built on its own into dist/publish.js (scripts/build.mjs) and served by `tinking web` at
// /publish.js. The page loads it only once the local door says the cloud is configured, so the
// page itself (and its copy inside an AI app) carries none of this. It registers one object,
// window.__tinkingPublish, and brings its own CSS.
import type { PublishReport } from "../engine/published.js";
import type { AskOptions } from "./kit.js";
import { h } from "./kit.js";
import type { TransportMode } from "./transport.js";

export interface CloudLink {
  url: string;
  listed: boolean;
  publishedAt: string;
  changed: boolean;
}
export interface CloudState {
  configured: boolean;
  handle?: string;
  /** The service's host (the local door says it), for the line about keeping the Field in the cloud. */
  host?: string;
  link?: CloudLink;
}
interface Preview {
  url: string;
  report: PublishReport;
  picture: string;
  /** The title the Field goes up under (a Field nobody named: its first heading). */
  title?: string;
}

/** What the app lends this file: no import of app.ts, so nothing here reaches into it. */
export interface PublishHost {
  mode: () => TransportMode;
  title: (field: string) => string;
  backdrop: () => string | null;
  toast: (msg: string) => void;
  row: (label: string, run: () => void, cls?: string) => HTMLButtonElement;
  ask: (o: AskOptions) => Promise<string | true | null>;
  copy: (text: string) => Promise<void>;
}

let host: PublishHost | null = null;
const known = new Map<string, CloudState>();
const listeners = new Set<() => void>();
const NOT: CloudState = { configured: false };

export function setupPublish(x: PublishHost): void {
  host = x;
}

/** The app already asked the door: keep its answer (no second request). */
export function noteCloud(field: string, s: CloudState): void {
  if (s && s.configured === true) setKnown(field, s);
}

// ---- The doors ----

/** The server's own plain sentence, else a short one of ours. */
function sentence(body: unknown, text: string, status: number): string {
  const b = body as { error?: unknown; message?: unknown } | null;
  if (b && typeof b.error === "string" && b.error.trim()) return b.error.trim();
  if (b && typeof b.message === "string" && b.message.trim()) return b.message.trim();
  const t = text.trim();
  if (t && t.length <= 300 && !t.startsWith("<") && !t.startsWith("{")) return t;
  return `The publishing service did not answer (${status}).`;
}

async function door<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Tinking on this computer did not answer. Is it still running?");
  }
  const text = await res.text().catch(() => "");
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  if (!res.ok) throw new Error(sentence(json, text, res.status));
  return json as T;
}

/** Asks the local door. Any mode but "http", or any failure: not configured, never a throw. */
export async function cloudState(field: string): Promise<CloudState> {
  if (!host || host.mode() !== "http") return NOT;
  try {
    const r = await door<CloudState>(`/api/cloud?field=${encodeURIComponent(field)}`);
    if (!r || r.configured !== true) return NOT;
    const l = r.link;
    const link = l && typeof l.url === "string" && /^https?:\/\//.test(l.url)
      ? { url: l.url, listed: l.listed === true, publishedAt: String(l.publishedAt ?? ""), changed: l.changed === true }
      : undefined;
    return { configured: true, handle: typeof r.handle === "string" ? r.handle : undefined, host: typeof r.host === "string" ? r.host : undefined, link };
  } catch {
    return NOT;
  }
}

function setKnown(field: string, s: CloudState): void {
  known.set(field, s);
  for (const f of listeners) f();
}

/** Reads the state in the background and keeps it; the menu opens from what is kept. */
export function refreshCloud(field: string): void {
  void cloudState(field).then((s) => setKnown(field, s));
}

// ---- The Field menu ----

/**
 * The publishing rows for the Field menu, from what is known now. The rows sit in one
 * `display:contents` wrapper and redraw themselves if a fresher state arrives while the menu is open.
 */
export function publishRows(field: string): HTMLElement {
  const wrap = h("div", { class: "publish-rows-menu" });
  wrap.style.display = "contents";
  const draw = () => {
    const s = known.get(field) ?? NOT;
    const had = wrap.contains(document.activeElement);
    wrap.replaceChildren(...rowsFor(field, s));
    if (had) wrap.querySelector<HTMLElement>(".menu-row")?.focus();
  };
  const onChange = () => {
    if (!wrap.isConnected) {
      listeners.delete(onChange);
      return;
    }
    draw();
  };
  draw();
  listeners.add(onChange);
  refreshCloud(field);
  return wrap;
}

/** A Field kept on this computer: one line saying it could live in the cloud instead (the service's sign-in page). */
function keepInCloud(s: CloudState): HTMLElement {
  const at = s.host && /^[a-z0-9.-]+(?::\d+)?$/i.test(s.host) ? s.host : "tinking.app";
  const scheme = /^(127\.0\.0\.1|localhost)(:|$)/.test(at) ? "http" : "https";
  return h("a", { class: "menu-foot publish-cloud", href: `${scheme}://${at}/signin`, target: "_blank", rel: "noopener noreferrer", text: "Sign in to keep this Field in the cloud" });
}

function rowsFor(field: string, s: CloudState): HTMLElement[] {
  if (!host || !s.configured) return [];
  const row = host.row;
  if (!s.link) return [row("Publish…", () => void openPublishDialog(field, s)), keepInCloud(s)];
  const url = s.link.url;
  const update = row("Update the link…", () => void openPublishDialog(field, known.get(field) ?? s));
  if (s.link.changed) {
    update.prepend(h("span", { class: "publish-dot", "aria-hidden": "true" }));
    update.setAttribute("aria-label", "Update the link… (the Field has changed since)");
  }
  return [
    row("Copy link", () => void copyLink(url)),
    update,
    row("Take down", () => void takeDown(field)),
    keepInCloud(s),
  ];
}

function copyLink(url: string): Promise<void> {
  if (!host) return Promise.resolve();
  return host.copy(url).then(
    () => host?.toast("Link copied"),
    () => host?.toast("Could not copy the link"),
  );
}

export async function takeDown(field: string): Promise<void> {
  if (!host) return;
  const yes = await host.ask({
    title: "Take this Field down?",
    message: "The link stops working at once.",
    ok: "Take it down",
    cancel: "Cancel",
    danger: true,
  });
  if (!yes) return;
  try {
    await door("/api/cloud/unpublish", { field });
    const prev = known.get(field);
    setKnown(field, { configured: true, handle: prev?.handle });
    host?.toast("Taken down.");
  } catch (e) {
    host?.toast(e instanceof Error ? e.message : String(e));
  }
  refreshCloud(field);
}

// ---- The Publish dialog ----

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function formatBytes(n: number): string {
  if (n < 1000) return `${Math.max(0, Math.round(n))} B`;
  if (n < 1_000_000) return `${Math.max(1, Math.round(n / 1000))} KB`;
  const mb = n / 1_000_000;
  return `${mb < 10 ? mb.toFixed(1).replace(/\.0$/, "") : Math.round(mb)} MB`;
}

const bare = (url: string) => url.replace(/^https?:\/\//, "");
function hostOf(url: string): string {
  try {
    return new URL(url).host || "tinking.app";
  } catch {
    return "tinking.app";
  }
}
function handleOf(url: string, s: CloudState): string {
  return s.handle || /\/@([a-z0-9][a-z0-9-]{1,30})\//.exec(url)?.[1] || "tink";
}

function sizeRow(text: string, size?: string): HTMLElement {
  return h("div", { class: "publish-row" }, h("span", { text }), size ? h("span", { class: "publish-size", text: size }) : null);
}

function goesUp(r: PublishReport): HTMLElement[] {
  const tw = r.wires > 0
    ? `${plural(r.tinks, "Tink", "Tinks")} and ${plural(r.wires, "wire", "wires")}, as they look now`
    : `${plural(r.tinks, "Tink", "Tinks")}, as ${r.tinks === 1 ? "it looks" : "they look"} now`;
  const n = r.files.length;
  const rows = [
    sizeRow(tw, formatBytes(r.docBytes)),
    n === 0 ? sizeRow("No pictures or files") : sizeRow(n === 1 ? "1 picture or file" : `${n} pictures and files`, formatBytes(r.fileBytes)),
  ];
  if (r.tables > 0) rows.push(sizeRow(r.tables === 1 ? "1 table, with its last results" : `${r.tables} tables, with their last results`));
  if (r.chats > 0) rows.push(sizeRow(r.chats === 1 ? "1 chat, with its messages" : `${r.chats} chats, with their messages`));
  return rows;
}

function staysHere(r: PublishReport): HTMLElement[] {
  const c = r.commandOutputsLeftOut;
  return [
    sizeRow("Run history, costs and AI sessions"),
    c > 0 ? sizeRow(`What ${plural(c, "command Tink", "command Tinks")} printed`) : null,
    (r.derivedOutputsLeftOut ?? 0) > 0 ? sizeRow(`What ${plural(r.derivedOutputsLeftOut, "Tink", "Tinks")} made from that`) : null,
    sizeRow("Every other Field"),
  ].filter((x): x is HTMLElement => x !== null);
}

/** The first words of a Tink, on one line, at most 60 characters. */
export function firstWords(s: string): string {
  const one = String(s).replace(/\s+/g, " ").trim();
  return one.length > 60 ? `${one.slice(0, 59)}…` : one;
}

function warningBlocks(r: PublishReport): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const kind of ["path", "key"] as const) {
    const ws = r.warnings.filter((w) => w.kind === kind);
    if (ws.length === 0) continue;
    const n = ws.length;
    const head = kind === "path"
      ? `${plural(n, "Tink", "Tinks")} ${n === 1 ? "names" : "name"} a folder on your computer`
      : `${plural(n, "Tink", "Tinks")} ${n === 1 ? "holds" : "hold"} something that looks like a key`;
    const box = h("div", { class: "publish-warn", role: "note" }, h("div", { class: "publish-warn-head", text: head }));
    for (const w of ws.slice(0, 5)) box.append(h("div", { class: "publish-warn-line", text: firstWords(w.first) || "(empty)" }));
    if (n > 5) box.append(h("div", { class: "publish-warn-line", text: `and ${n - 5} more` }));
    out.push(box);
  }
  return out;
}

function linkSection(url: string): HTMLElement {
  const input = h("input", { class: "dialog-input publish-link", type: "text", readonly: "", "aria-label": "The link", autocomplete: "off", spellcheck: "false" });
  input.value = bare(url);
  input.addEventListener("focus", () => input.select());
  return h("label", { class: "dialog-section" }, h("span", { class: "dialog-label", text: "The link" }), input);
}

let opening = false;

/** Asks for the preview first (a local answer), then opens the dialog with it. */
export async function openPublishDialog(field: string, state: CloudState): Promise<void> {
  if (!host || opening || document.querySelector("dialog.publish-dialog")) return;
  opening = true;
  let preview: Preview;
  try {
    preview = await door<Preview>("/api/cloud/preview", { field });
    if (!preview || typeof preview.url !== "string" || !preview.report) throw new Error("The publishing service did not answer.");
  } catch (e) {
    host.toast(e instanceof Error ? e.message : String(e));
    return;
  } finally {
    opening = false;
  }
  showDialog(field, state, preview);
}

function showDialog(field: string, state: CloudState, p: Preview): void {
  const hx = host!;
  const isUpdate = Boolean(state.link);
  const title = isUpdate ? "Update the link" : "Publish this Field";
  const url = p.url;
  const site = hostOf(url);
  const prevFocus = document.activeElement as HTMLElement | null;
  const dlg = h("dialog", { class: "fw-dialog publish-dialog", "aria-label": title });
  const form = h("form", { method: "dialog" });
  const body = h("div", { class: "dialog-body" });
  const check = h("input", { type: "checkbox" });
  check.checked = isUpdate ? state.link!.listed : false;
  const err = h("p", { class: "publish-error", role: "alert" });
  err.hidden = true;
  const ok = h("button", { class: "btn primary", type: "submit", value: "ok", text: isUpdate ? "Update" : "Publish" });
  const cancel = h("button", { class: "btn", type: "button", text: "Cancel" });
  const r = p.report;
  body.append(
    h("p", { class: "dialog-message", text: "Anyone with the link can look at it. They cannot change yours, and nothing in it can run for them." }),
    linkSection(url),
    h("div", { class: "dialog-section" }, h("span", { class: "dialog-label", text: "What goes up" }), h("div", { class: "publish-rows" }, ...goesUp(r))),
    h("div", { class: "dialog-section" }, h("span", { class: "dialog-label", text: "What stays on this computer" }), h("div", { class: "publish-rows" }, ...staysHere(r))),
    ...warningBlocks(r),
    h("label", { class: "publish-check" }, check, h("span", { text: `Also put it on the shelf at ${site}/shelf` })),
    h("p", { class: "publish-small", text: "You can update it or take it down at any time from the Field menu." }),
    err,
    // Publish first in the DOM so Enter submits it; CSS shows it on the right.
    h("div", { class: "dialog-actions" }, ok, cancel),
  );
  form.append(h("div", { class: "dialog-head" }, h("span", { text: title })), body);
  dlg.append(form);
  document.body.append(dlg);

  let busy = false;
  let done = false;
  cancel.addEventListener("click", () => dlg.close());
  dlg.addEventListener("cancel", (e) => {
    if (busy) e.preventDefault();
  });
  dlg.addEventListener("keydown", (e) => {
    e.stopPropagation();
    // Enter publishes from anywhere in the form but a button (a button presses itself).
    if (e.key === "Enter" && !done && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      form.requestSubmit(ok);
    }
  });
  dlg.addEventListener("close", () => {
    dlg.remove();
    prevFocus?.focus?.();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (busy || done) return;
    busy = true;
    ok.disabled = true;
    cancel.disabled = true;
    ok.textContent = isUpdate ? "Updating…" : "Publishing…";
    err.hidden = true;
    void send().then(
      (link) => {
        busy = false;
        done = true;
        showDone(link);
      },
      (e2: unknown) => {
        busy = false;
        ok.disabled = false;
        cancel.disabled = false;
        ok.textContent = isUpdate ? "Update" : "Publish";
        err.textContent = e2 instanceof Error ? e2.message : String(e2);
        err.hidden = false;
        ok.focus();
      },
    );
  });

  async function send(): Promise<string> {
    const listed = check.checked;
    const png = typeof p.picture === "string" && p.picture
      ? await drawPreviewPng(p.picture, (typeof p.title === "string" && p.title.trim()) || hx.title(field), handleOf(url, state), hx.backdrop() || undefined, site).catch(() => null)
      : null;
    const reply = await door<{ url?: unknown }>("/api/cloud/publish", { field, listed, ...(png ? { picturePng: png } : {}) });
    const link = typeof reply?.url === "string" ? reply.url : url;
    setKnown(field, { configured: true, handle: handleOf(link, state), link: { url: link, listed, publishedAt: new Date().toISOString(), changed: false } });
    refreshCloud(field);
    return link;
  }

  function showDone(link: string): void {
    const copy = h("button", { class: "btn primary", type: "button", text: "Copy link" });
    const open = h("button", { class: "btn", type: "button", text: "Open" });
    const fin = h("button", { class: "btn", type: "button", text: "Done" });
    copy.addEventListener("click", () => void copyLink(link));
    open.addEventListener("click", () => void window.open(link, "_blank", "noopener,noreferrer"));
    fin.addEventListener("click", () => dlg.close());
    body.replaceChildren(
      h("p", { class: "publish-done", text: isUpdate ? "Updated." : "Published." }),
      linkSection(link),
      h("div", { class: "dialog-actions" }, copy, open, fin),
    );
    copy.focus();
  }

  dlg.showModal();
  ok.focus();
}

// ---- The link-preview picture ----

const W = 1200;
const H = 630;

function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (g.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The picture of the Field could not be read."));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).replace(/^data:[^,]*,/, ""));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(b);
  });
}

/**
 * The 1200×630 link-preview picture as base64 PNG: the backdrop, the board fitted in the upper
 * 500 px with a 60 px margin, the title over `shared by @h · host`. Null when anything fails, or
 * when even the 0.75-scale drawing is over 600 KB: publishing then goes without a picture.
 */
export async function drawPreviewPng(svg: string, title: string, handle: string, backdrop = "#f6f5f1", site = "tinking.app"): Promise<string | null> {
  try {
    const img = await loadSvg(svg);
    const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    for (const scale of [1, 0.75]) {
      const c = document.createElement("canvas");
      c.width = Math.round(W * scale);
      c.height = Math.round(H * scale);
      const g = c.getContext("2d");
      if (!g) return null;
      g.scale(scale, scale);
      g.fillStyle = /^#[0-9a-f]{3,8}$|^rgba?\([\d\s.,%]+\)$/i.test(backdrop) ? backdrop : "#f6f5f1";
      g.fillRect(0, 0, W, H);
      const iw = img.naturalWidth || 800;
      const ih = img.naturalHeight || 600;
      const k = Math.min((W - 120) / iw, (500 - 120) / ih);
      const dw = iw * k;
      const dh = ih * k;
      g.drawImage(img, (W - dw) / 2, 60 + (380 - dh) / 2, dw, dh);
      g.textBaseline = "alphabetic";
      g.fillStyle = "#111";
      g.font = `700 44px ${font}`;
      g.fillText(fit(g, title, W - 120), 60, 552);
      g.fillStyle = "#55554f";
      g.font = `400 22px ${font}`;
      g.fillText(fit(g, `shared by @${handle} · ${site}`, W - 120), 60, 590);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
      if (blob && blob.size <= 600_000) return await blobToBase64(blob);
    }
    return null;
  } catch {
    return null;
  }
}

// ---- Its own CSS, added once ----
const CSS = `dialog.publish-dialog{max-width:min(460px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow-y:auto}
.publish-dialog .btn{min-height:38px;padding:6px 14px;font-size:13px}
.publish-dialog .dialog-actions{flex-wrap:wrap}
.publish-rows{display:flex;flex-direction:column;gap:4px;font-size:13px}
.publish-row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.publish-size{color:var(--text-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.publish-warn,.publish-error{margin:0;padding:9px 11px;border-radius:9px;background:var(--wash-peach);border:1px solid var(--wash-peach-border);font-size:13px;line-height:1.45;overflow-wrap:anywhere}
.publish-warn{display:flex;flex-direction:column;gap:2px}
.publish-warn-head{font-weight:650}
.publish-warn-line{color:var(--text-secondary);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.publish-check{display:flex;align-items:flex-start;gap:9px;font-size:13px;cursor:pointer;padding:2px 0}
.publish-check input{width:16px;height:16px;margin:1px 0 0;flex-shrink:0;accent-color:var(--accent);cursor:pointer}
.publish-small{margin:0;font-size:12px;color:var(--text-muted)}
.publish-done{margin:0;font-size:15px;font-weight:700}
.publish-cloud{display:block;color:var(--accent-text);text-decoration:underline}
.publish-dot{display:inline-block;width:7px;height:7px;margin-right:7px;border-radius:50%;background:var(--accent);vertical-align:1px}`;

/** What the page calls: window.__tinkingPublish (see the few lines in app.ts). */
export interface PublishApi {
  setup: (x: PublishHost) => void;
  note: (field: string, s: CloudState) => void;
  rows: (field: string) => HTMLElement;
}

declare global {
  interface Window {
    __tinkingPublish?: PublishApi;
  }
}

/** Runs when dist/publish.js loads (the entry is this file); harmless when imported elsewhere. */
export function registerPublish(): void {
  if (window.__tinkingPublish) return;
  const style = document.createElement("style");
  style.id = "publish-css";
  style.textContent = CSS.replace(/\n/g, "");
  document.head.append(style);
  window.__tinkingPublish = { setup: setupPublish, note: noteCloud, rows: publishRows };
  // Signed in: the runner's switch and its "Waiting for your yes" list, in their own file (dist/runner.js).
  const runner = document.createElement("script");
  runner.src = "/runner.js";
  document.head.append(runner);
}
