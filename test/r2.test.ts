// Release R2 in the app, in a real (headless) browser, on a thought that lives in the cloud: the status
// chip and Copy link where Share was, search that only searches, the mark that opens the site's
// slide-out (loaded on the first press), the Style sheet beside the editor, and a shared view on a phone.
//
// A tiny server plays the service: the site build's page at /@tink/<slug>, its /app/chrome.js, a
// stand-in /assets/menu.js that follows the shared contract (window.TinkingMenu = { open, close }),
// the sharing doors, /api/fields, and the thought's socket, answered by the app's own engine.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// R2_PORT moves the server (the browser's port is one above).
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import type { Duplex } from "node:stream";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/runtime.js";
import { toPublished } from "../src/engine/published.js";
import { handlePageRequest } from "../src/engine/page-requests.js";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.R2_PORT) || 7986;
const CDP_PORT = PORT + 1;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const BROWSER = needBrowser([
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p)), import.meta.url);
const SHOTS = process.env.R2_SHOTS || "";
// AXE_PATH=<axe.min.js> also checks the bar and the choices with axe-core (not a dependency here).
const AXE = process.env.AXE_PATH && fs.existsSync(process.env.AXE_PATH) ? process.env.AXE_PATH : "";
async function axe(within: string): Promise<Array<{ id: string; n: number }>> {
  if (!(await js("!!window.axe"))) await js(fs.readFileSync(AXE, "utf8") + ";0");
  return js(`axe.run(document.querySelector(${JSON.stringify(within)}), { resultTypes: ["violations"] }).then((r) => r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => ({ id: v.id, n: v.nodes.length })))`);
}

const note = (id: string, x: number, y: number, text: string) => ({ id, x, y, w: 240, h: 90, text, color: "paper", boxId: null });
const NOTES = [note("a", 0, 0, "Alpha note"), note("b", 300, 0, "Beta note about prices"), note("c", 0, 160, "Gamma note")];

/** A shared thought shaped as one the audit opened (/@tink/f-x3n2b): its anchor away from the top left, a link above it. */
const LUCK = {
  anchorTinkId: "a1",
  cards: [
    { id: "a1", x: 222, y: 187, w: 305, h: 126, text: "everyone says 7 is the luckiest roll, so is it?", color: "paper", boxId: null },
    { id: "d1", x: 24, y: 206, w: 162, h: 300, text: "d1 d2 total", color: "paper", boxId: null },
    { id: "c1", x: 382, y: 345, w: 255, h: 102, text: "filter total = 7", color: "paper", boxId: null },
    { id: "v1", x: 685, y: 185, w: 255, h: 112, text: "verdict: 7 really does beat every other total", color: "paper", boxId: null },
    { id: "l1", x: 392, y: -95, w: 248, h: 98, text: "a link to another thought", color: "paper", boxId: null },
  ],
};

// ---- The service, played ----
type Vis = "private" | "invite" | "public";
const state = {
  vis: "private" as Vis,
  helloVis: true,
  role: "owner",
  menu: "ok" as "ok" | "missing",
  menuLoads: 0,
  links: { view: null as null | { createdAt: string }, edit: null as null | { createdAt: string } },
  members: [] as Array<{ name: string; since: string }>,
  /** DESIGN-17 section 4: the bell's number, whether the service says Story is there, and Story's opens. */
  bell: 0,
  story: false,
  storyOpened: [] as unknown[],
  /** Invite by name (CONTRACT section 37): whether the service serves its element, and the dialog's reads of /share. */
  invite: "missing" as "ok" | "missing",
  shareReads: 0,
  /** A portal's step through (audit point 1): the thoughts made (POST /api/live/tink), or the refusal a limit gives. */
  made: [] as Array<{ title?: string; field?: { cards?: Array<{ text: string }> } }>,
  makeRefuse: "",
  /** The published form's extra Tinks (a portal, for a reader). */
  published: [] as unknown[],
  /** Every read of the published door. */
  asked: [] as string[],
};
/** What the service refuses on a live thought, as its own words (live-core.js FIELD_LIST, SAY.notHere). */
const NOT_HERE = new Set(["create_field", "duplicate_field", "delete_field", "import_field", "import_published", "field_faces", "retink_card", "list_apple_notes", "get_apple_note"]);
const socks = new Set<Duplex>();
let store: FieldStore;
let dataDir = "";

/** One WebSocket text frame, from the server (not masked). */
function frame(text: string): Buffer {
  const body = Buffer.from(text);
  const n = body.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
  return Buffer.concat([head, body]);
}
const tell = (s: Duplex, m: unknown) => s.write(frame(JSON.stringify(m)));
// helloVis false: a hello as the service sent it before claims 19 (public or not only); the page then asks its list.
const hello = () => ({ t: "hi", rev: 1, role: state.role, public: state.vis === "public", ...(state.helloVis ? { visibility: state.vis } : {}) });

function socket(req: http.IncomingMessage, s: Duplex): void {
  const key = String(req.headers["sec-websocket-key"]);
  const accept = createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socks.add(s);
  s.on("close", () => socks.delete(s));
  s.on("error", () => socks.delete(s));
  let buf = Buffer.alloc(0);
  s.on("data", (d: Buffer) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0]! & 15;
      let len = buf[1]! & 127, at = 2;
      if (len === 126) (len = buf.readUInt16BE(2)), (at = 4);
      else if (len === 127) (len = Number(buf.readBigUInt64BE(2))), (at = 10);
      const masked = (buf[1]! & 128) !== 0;
      if (buf.length < at + (masked ? 4 : 0) + len) return;
      const mask = masked ? buf.subarray(at, at + 4) : null;
      at += masked ? 4 : 0;
      const body = Buffer.from(buf.subarray(at, at + len));
      if (mask) for (let i = 0; i < body.length; i++) body[i]! ^= mask[i % 4]!;
      buf = buf.subarray(at + len);
      if (op === 8) return void s.end();
      if (op === 1) void take(s, body.toString());
    }
  });
}
async function take(s: Duplex, text: string): Promise<void> {
  const m = JSON.parse(text) as { t: string; id?: string; tool?: string; body?: Record<string, unknown> };
  if (m.t === "hi") return void tell(s, hello());
  if (m.t !== "req") return;
  const act = String((m.body?.payload as { action?: string } | undefined)?.action ?? m.body?.action ?? "");
  if (NOT_HERE.has(act)) return void tell(s, { t: "res", id: m.id, ok: false, error: "Not available on a thought that lives at tinking.app." });
  try {
    const result = await handlePageRequest(store, m.tool!, { ...m.body, field: "notes" }, { dataDir });
    tell(s, { t: "res", id: m.id, ok: true, result });
  } catch (e) {
    tell(s, { t: "res", id: m.id, ok: false, error: String(e instanceof Error ? e.message : e) });
  }
}

/** A stand-in for the service's Story (CONTRACT section 35): it says what it was opened with; the test sends the states. */
const STANDIN_STORY = `window.TinkingStory = {
  o: null,
  open(o) { this.o = o; fetch("/story-opened", { method: "POST", body: JSON.stringify({ handle: o.handle, field: o.field, ...(o.cardId ? { cardId: o.cardId } : {}) }) }); },
  isOpen() { return !!this.o; },
  close() { this.o = null; dispatchEvent(new CustomEvent("tinking:story-close")); },
  pick(id) { window.__picked = id; },
};`;

const STANDIN_MENU = `// A stand-in for the service's slide-out, as the shared contract says it behaves.
let el = null, back = null;
function close() { if (!el) return; el.remove(); el = null; back && back.focus(); }
function open(opener) {
  if (el) return;
  back = opener;
  el = document.createElement("aside");
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Menu");
  el.dataset.standin = "1";
  el.innerHTML = '<a href="/">Collective</a> <button type="button">Close</button>';
  el.querySelector("button").onclick = close;
  el.addEventListener("keydown", (e) => e.key === "Escape" && close());
  document.body.append(el);
  el.querySelector("a").focus();
}
window.TinkingMenu = { open, close };
`;

const STANDIN_INVITE = `// A stand-in for the service's Invite by name element (CONTRACT section 37).
customElements.define("tinking-invite", class extends HTMLElement {
  connectedCallback() {
    if (this.firstChild) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn";
    b.textContent = "Invite @bo (" + this.dataset.handle + "/" + this.dataset.field + ")";
    b.onclick = () => fetch("/invite-standin", { method: "POST" }).then(() => this.dispatchEvent(new CustomEvent("tinking-invite:change", { bubbles: true })));
    this.append(b);
  }
});
`;

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const u = new URL(req.url || "/", ORIGIN);
    const p = u.pathname;
    if (p.startsWith("/api/f/")) state.asked.push(p);
    const send = (code: number, type: string, body: string | Buffer) => (res.writeHead(code, { "content-type": type, "cache-control": "no-store" }), res.end(body));
    const json = (v: unknown, code = 200) => send(code, "application/json", JSON.stringify(v));
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      if (p === "/api/live/tink" && req.method === "POST") {
        if (state.makeRefuse) return json({ error: state.makeRefuse }, 402);
        const sent = JSON.parse(body || "{}");
        // As the service keeps it (live-doors.js keptDocument): the published form of the whole document.
        try {
          toPublished(sent.field);
        } catch (e) {
          return json({ error: e instanceof Error ? e.message : "This thought cannot be kept." }, 413);
        }
        state.made.push(sent);
        return json({ url: `${ORIGIN}/@tink/made-${state.made.length}`, field: `made-${state.made.length}` });
      }
      if (p === "/@tink/notes" || p === "/@tink/other" || /^\/@tink\/made-\d+$/.test(p)) return send(200, "text/html; charset=utf-8", fs.readFileSync(path.join(siteDir, "index.html")));
      if (p === "/app/" || p === "/app/sw.js" || p === "/app/chrome.js") return send(200, p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", fs.readFileSync(path.join(siteDir, p === "/app/" ? "index.html" : p.slice(5))));
      if (p === "/assets/menu.js") {
        state.menuLoads++;
        return state.menu === "ok" ? send(200, "text/javascript", STANDIN_MENU) : send(404, "text/plain", "not here");
      }
      if (p === "/") return send(200, "text/html; charset=utf-8", "<!DOCTYPE html><title>Collective</title><p id=home>Home</p>");
      // A shared view, as the service's link page holds it.
      const view = /^\/@tink\/view-([a-z0-9-]+)$/.exec(p);
      if (view) return send(200, "text/html; charset=utf-8", `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;background:#000}iframe{position:fixed;top:env(safe-area-inset-top,0px);left:env(safe-area-inset-left,0px);width:calc(100% - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));height:calc(100% - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));border:0}iframe.late{width:1px;height:1px}</style></head><body><script>window.__sel=[];addEventListener("message",(e)=>e.data&&e.data.type==="tinking:select"&&__sel.push(e.data.cardId))</script><iframe id="view"${u.searchParams.has("late") ? ' class="late"' : ""} src="/app/#view=@tink/${view[1]}${u.searchParams.has("bare") ? "&bar=0" : ""}"></iframe><script>setTimeout(function(){document.getElementById("view").className=""},2500)</script></body></html>`);
      if (p === "/api/f/tink/luck") return json({ field: { published: 1, name: "luck", title: "Luck", ...LUCK, boxes: [], wires: [] }, by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" });
      if (p === "/api/f/tink/notes") return json({ field: { published: 1, name: "notes", title: "Notes", cards: [...NOTES, ...state.published], boxes: [], wires: [] }, by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" });
      if (p === "/api/menu") return json({ signedIn: true, handle: "tink", name: "Tink", avatar: null, bell: state.bell });
      if (p === "/api/bell") return json({ n: state.bell });
      if (p === "/assets/story.js") return send(200, "text/javascript", STANDIN_STORY);
      if (p === "/assets/invite.js") return state.invite === "ok" ? send(200, "text/javascript", STANDIN_INVITE) : send(404, "text/plain", "not here");
      if (p === "/invite-standin" && req.method === "POST") return (state.members.push({ name: "bo", since: "2026-12-17T00:00:00Z" }), json({}));
      if (p === "/story-opened") return (state.storyOpened.push(JSON.parse(body || "null")), json({}));
      if (p === "/api/fields") {
        return json({
          ...(state.story ? { story: true } : {}),
          name: "tink",
          account: { name: "tink", email: null, plan: false, tinks: 4, limit: null, used: { fields: 2, bytes: 0 }, limits: null },
          fields: [
            { handle: "tink", field: "notes", title: "Notes", visibility: state.vis, role: "owner", tinks: 3, updatedAt: "2026-12-15T00:00:00Z", url: "/@tink/notes" },
            { handle: "tink", field: "other", title: "Pricing ideas", visibility: "private", role: "owner", tinks: 1, updatedAt: "2026-12-15T00:00:00Z", url: "/@tink/other" },
          ],
        });
      }
      const base = "/api/live/tink/notes/";
      if (p === `${base}share`) {
        state.shareReads++;
        return json({ visibility: state.vis, public: state.vis === "public", popular: true, hidden: false, links: state.links, members: state.members, maxMembers: 5, plan: true, url: `${ORIGIN}/@tink/notes` });
      }
      if (p === `${base}visibility` && req.method === "POST") {
        const b = JSON.parse(body || "{}") as { visibility?: Vis };
        if (b.visibility) state.vis = b.visibility;
        for (const s of socks) tell(s, { t: "vis", public: state.vis === "public", visibility: state.vis });
        return json({ public: state.vis === "public", visibility: state.vis, popular: true });
      }
      if (p === `${base}links` && req.method === "POST") {
        const role = (JSON.parse(body || "{}") as { role: "view" | "edit" }).role;
        state.links[role] = { createdAt: "2026-12-15T00:00:00Z" };
        return json({ url: `${ORIGIN}/@tink/notes?k=${role}-secret` });
      }
      send(404, "application/json", '{"error":"not here"}');
    });
  };
}

// ---- The browser, over the DevTools protocol ----
type Msg = { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } };
type Pt = [number, number];
let ws: WebSocket;
let n = 0;
let browser: ChildProcess | null = null;
let server: http.Server | null = null;
let tmp = "";
let page = "";
let pageTarget = "";
const errors: string[] = [];
const waiting = new Map<number, (m: Msg) => void>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function send(method: string, params: Record<string, unknown> = {}, sessionId = page): Promise<Record<string, unknown>> {
  const id = ++n;
  return new Promise((resolve, reject) => {
    waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}
async function js<T = unknown>(expression: string): Promise<T> {
  const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as { result?: { value?: T }; exceptionDetails?: { text?: string; exception?: { description?: string } } };
  if (r.exceptionDetails) throw new Error(`${expression.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result?.value as T;
}
async function until<T>(expression: string, what: string, ms = 15000): Promise<T> {
  const t0 = Date.now();
  let last: unknown = null;
  for (;;) {
    try {
      last = await js<T>(expression);
      if (last) return last as T;
    } catch (e) {
      last = e;
    }
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what} (last: ${String(last)})`);
    await sleep(80);
  }
}
async function click(at: Pt): Promise<void> {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  await sleep(250);
}
async function tap(at: Pt): Promise<void> {
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at[0], y: at[1] }] });
  await sleep(60);
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(300);
}
async function key(k: string, code: string, vk: number, modifiers = 0, text = ""): Promise<void> {
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  if (text) await send("Input.dispatchKeyEvent", { type: "char", key: k, text, modifiers });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(200);
}
const escape = () => key("Escape", "Escape", 27);
async function spotText(within: string, text: string): Promise<Pt> {
  const r = await js<Pt | null>(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(within)} + " button, " + ${JSON.stringify(within)} + " [role=option]")].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0);
    if (!el) return null;
    el.scrollIntoView({ block: "nearest" });
    const b = el.getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  })()`);
  assert.ok(r, `no "${text}" in ${within}`);
  return r;
}
const spot = (sel: string) => js<Pt>(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
const cardAt = (id: string) => js<Pt>(`(() => { const r = document.querySelector('.field-card[data-card-id="${id}"]').getBoundingClientRect(); return [r.left + Math.min(40, r.width / 2), r.top + 20]; })()`);
const toast = () => js<string>(`document.getElementById("toast").textContent`);
const SIZES = [[1280, 800, false], [390, 844, true], [320, 640, true]] as const;

async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  const { data } = (await send("Page.captureScreenshot", { format: "png" })) as { data: string };
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}

async function newPage(width: number, height: number, phone: boolean, theme = "dark"): Promise<void> {
  const old = pageTarget;
  const { targetId } = (await send("Target.createTarget", { url: "about:blank" }, "")) as { targetId: string };
  pageTarget = targetId;
  page = ((await send("Target.attachToTarget", { targetId, flatten: true }, "")) as { sessionId: string }).sessionId;
  await send("Page.enable");
  await send("Runtime.enable");
  if (old) await send("Target.closeTarget", { targetId: old }, "");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
  await send("Emulation.setTouchEmulationEnabled", { enabled: phone, maxTouchPoints: phone ? 5 : 1 });
  await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
  // What is copied is kept where the test can read it.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("tinking:theme",${JSON.stringify(theme)})}catch(e){}window.__copied=[];if(navigator.clipboard)navigator.clipboard.writeText=(t)=>(window.__copied.push(t),Promise.resolve());` });
}
async function openThought(width: number, height: number, { phone = false, theme = "dark", role = "owner", vis = "private" as Vis, helloVis = true } = {}): Promise<void> {
  state.role = role;
  state.vis = vis;
  state.helloVis = helloVis;
  state.links = { view: null, edit: null };
  state.members = [];
  await newPage(width, height, phone, theme);
  await send("Page.navigate", { url: `${ORIGIN}/@tink/notes` });
  await until(`document.querySelectorAll(".field-card").length === 3`, "the thought");
  await until(`!!document.querySelector("#cloud-status :is(.cs-chip, .cs-note)")`, "the status chip (a member's: the line)");
  await sleep(300);
}

describe("R2 in the app, on a cloud thought", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-r2-"));
    const siteDir = path.join(tmp, "app");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    dataDir = path.join(tmp, "data");
    fs.mkdirSync(path.join(dataDir, "fields"), { recursive: true });
    fs.writeFileSync(path.join(dataDir, "fields/notes.field.json"), JSON.stringify({ name: "notes", title: "Notes", cards: NOTES, boxes: [], wires: [] }));
    store = new FieldStore(dataDir);
    server = http.createServer(serve(siteDir));
    server.on("upgrade", (req, s) => (req.url?.startsWith("/api/live/tink/notes/socket") ? socket(req, s) : s.destroy()));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
    const busy = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then(() => true, () => false);
    assert.equal(busy, false, `port ${CDP_PORT} is taken by another browser: set R2_PORT`);
    browser = spawn(BROWSER!, ["--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(tmp, "profile")}`, "--no-first-run", "--no-default-browser-check", "--window-size=1280,900", "about:blank"], { stdio: "ignore" });
    let ver: { webSocketDebuggerUrl?: string } | null = null;
    for (let i = 0; i < 80 && !ver; i++) {
      await sleep(250);
      ver = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then((r) => r.json() as Promise<{ webSocketDebuggerUrl?: string }>).catch(() => null);
    }
    assert.ok(ver?.webSocketDebuggerUrl, "the browser did not open its debugging port");
    ws = new WebSocket(ver.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as Msg;
      if (m.id && waiting.has(m.id)) {
        waiting.get(m.id)!(m);
        waiting.delete(m.id);
        return;
      }
      if (m.method === "Runtime.exceptionThrown") {
        const d = (m.params as { exceptionDetails?: { exception?: { description?: string }; text?: string } }).exceptionDetails;
        errors.push(d?.exception?.description ?? d?.text ?? "error");
      }
    };
  });

  after(async () => {
    try {
      await send("Browser.close", {}, "");
    } catch {
      // already gone
    }
    if (browser && browser.exitCode === null) await Promise.race([new Promise((r) => browser!.once("exit", r)), sleep(3000)]);
    ws?.close();
    for (const s of socks) s.destroy();
    await new Promise((r) => (server ? server.close(r) : r(null)));
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("1. where Share was: the status chip, and Copy link that copies the right link and says so", async () => {
    for (const [w, h, phone] of SIZES) {
      for (const theme of ["dark", "light"]) {
        await openThought(w, h, { phone, theme });
        const press = (p: Pt) => (phone ? tap(p) : click(p));
        assert.equal(await js(`document.getElementById("btn-share")`), null, "no Share button");
        assert.deepEqual(await js(`[...document.querySelectorAll("#pill-top-left button")].map((b) => b.textContent.trim()).filter((t) => /Share/.test(t))`), [], "no Share in the bar");
        const chip = await js<{ text: string; vis: string; label: string; box: number[]; link: number[]; label2: string }>(`(() => { const c = document.querySelector(".cs-chip"), l = document.querySelector(".cs-link"), a = c.getBoundingClientRect(), b = l.getBoundingClientRect(); return { text: c.textContent, vis: c.dataset.vis, label: c.getAttribute("aria-label"), box: [a.left, a.right, a.width, a.height], link: [b.left, b.right, b.width, b.height], label2: l.getAttribute("aria-label") }; })()`);
        assert.equal(chip.text, "Private");
        assert.equal(chip.vis, "private");
        assert.equal(chip.label, "Private: change who can see it");
        assert.equal(chip.label2, "Copy link");
        assert.ok(chip.box[1]! <= w && chip.link[1]! <= w, `the chip and the link are on the screen (${chip.box} ${chip.link})`);
        if (phone) assert.ok(chip.box[3]! >= 44 && chip.link[2]! >= 44 && chip.link[3]! >= 44, `44px targets (${chip.box} ${chip.link})`);
        await shot(`chip-${w}-${theme}`);
        // One tap copies the thought's address, and says who can open it.
        await press(await spot(".cs-link"));
        assert.deepEqual(await js(`window.__copied`), [`${ORIGIN}/@tink/notes`]);
        assert.equal(await toast(), "Link copied. Only you and the people who can edit can open it.", "who else can edit is not known yet here");
        assert.equal(state.vis, "private", "copying never changes who can see it");
      }
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("2. the chip opens the choices; Public and Private are said plainly and asked first; Invite keeps links and members", async () => {
    for (const [w, h, phone] of SIZES) {
      await openThought(w, h, { phone });
      const press = (p: Pt) => (phone ? tap(p) : click(p));
      await press(await spot(".cs-chip"));
      await until(`!!document.querySelector("dialog.chrome-share[open] .chrome-opt")`, "the choices");
      assert.equal(await js(`document.querySelector("dialog.chrome-share .dialog-head span").textContent`), "Who can see this");
      assert.deepEqual(await js(`[...document.querySelectorAll("dialog.chrome-share .chrome-opt-n")].map((e) => e.textContent)`), ["Private", "Link only", "Public"], "invite reads as Link only (DESIGN-17 section 4, as the Desk says it)");
      await shot(`choices-${w}`);
      if (AXE) {
        assert.deepEqual(await axe("#pill-top-left"), [], `the bar (${w})`);
        assert.deepEqual(await axe("dialog.chrome-share"), [], `the choices (${w})`);
      }
      // Public, by accident: asked, and nothing changes on No.
      await press(await spot('[data-k="vis-public"]'));
      await until(`[...document.querySelectorAll("dialog[open]")].some((d) => d.textContent.includes("Make it public?"))`, "the question");
      assert.match(await js<string>(`[...document.querySelectorAll("dialog[open]")].pop().textContent`), /Anyone with its address can read it, and it can show on the Collective\./);
      await shot(`ask-public-${w}`);
      await escape();
      await sleep(300);
      assert.equal(state.vis, "private", "No: still private");
      assert.equal(await js(`!!document.querySelector("dialog.chrome-share[open]")`), true, "the choices stay open");
      // Yes.
      await press(await spot('[data-k="vis-public"]'));
      await until(`[...document.querySelectorAll("dialog[open]")].some((d) => d.textContent.includes("Make it public?"))`, "the question again");
      await press(await spotText("dialog[open]:last-of-type", "Make it public"));
      await until(`document.querySelector(".cs-chip").dataset.vis === "public"`, "the chip says Public");
      assert.equal(state.vis, "public");
      assert.equal(await js(`document.querySelector(".cs-chip").textContent`), "Public");
      assert.equal(await toast(), "Public. Anyone with its address can read it.");
      await until(`document.querySelector('[data-k="vis-public"]').getAttribute("aria-checked") === "true"`, "the choice follows");
      // Invite: at once; its links and people are there.
      await press(await spot('[data-k="vis-invite"]'));
      await until(`document.querySelector(".cs-chip").dataset.vis === "invite"`, "Invite");
      await until(`!!document.querySelector('[data-k="new-view"]')`, "the view link's button");
      await press(await spot('[data-k="new-view"]'));
      await until(`!!document.querySelector("dialog.chrome-share .chrome-link")`, "the new view link");
      assert.match(await js<string>(`document.querySelector("dialog.chrome-share").textContent`), /People who can edit/);
      assert.equal(await js(`!!document.querySelector('[data-k="role-edit"]')`), true, "the edit link is there too");
      // Back to Private: asked, in its own words.
      await press(await spot('[data-k="vis-private"]'));
      await until(`[...document.querySelectorAll("dialog[open]")].some((d) => d.textContent.includes("Make it private?"))`, "the question");
      assert.match(await js<string>(`[...document.querySelectorAll("dialog[open]")].pop().textContent`), /Its view and edit links stop working\./);
      await press(await spotText("dialog[open]:last-of-type", "Make it private"));
      await until(`document.querySelector(".cs-chip").dataset.vis === "private"`, "Private again");
      await escape();
      await until(`!document.querySelector("dialog.chrome-share[open]")`, "closed");
      assert.equal(await js(`document.activeElement.classList.contains("cs-chip")`), true, "the focus is back on the chip");
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("3. Copy link: Public says so; Invite copies the view link made here; a member cannot change who sees it", async () => {
    await openThought(1280, 800, { vis: "public" });
    await click(await spot(".cs-link"));
    assert.equal(await toast(), "Link copied.");
    assert.equal(await js(`window.__copied[0]`), `${ORIGIN}/@tink/notes`);
    await openThought(1280, 800, { vis: "invite" });
    await click(await spot(".cs-link"));
    assert.equal(await toast(), "Link copied. Others need a view link: make one under Link only.");
    await click(await spot(".cs-chip"));
    await until(`!!document.querySelector('[data-k="new-view"]')`, "the view link's button");
    await click(await spot('[data-k="new-view"]'));
    await until(`!!document.querySelector("dialog.chrome-share .chrome-link")`, "the new view link");
    await escape();
    await click(await spot(".cs-link"));
    assert.equal(await js(`window.__copied.pop()`), `${ORIGIN}/@tink/notes?k=view-secret`);
    assert.equal(await toast(), "View link copied. Whoever has it can read this thought.");
    // DESIGN-17 section 4: the chip and 🔗 are the one place for them; More has neither.
    await click(await spotText("#phone-dock", "More"));
    const rows = await js<string[]>(`[...document.querySelectorAll("body > .menu button")].map((b) => b.textContent)`);
    assert.ok(!rows.includes("Who can see this…") && !rows.includes("Copy link"), rows.join(", "));
    assert.ok(!rows.some((r) => /^Share/.test(r)), "no Share row");
    await escape();
    // A member: the line says whose thought it is and that they can edit; pressed, who can edit (never the share dialog).
    await openThought(1280, 800, { role: "member" });
    assert.equal(await js(`document.querySelector(".cs-note").textContent`), "@tink's thought · you can edit");
    await click(await spot(".cs-note"));
    assert.equal(await js(`!!document.querySelector("dialog.chrome-share")`), false);
    assert.match(await js<string>(`document.querySelector("dialog.chrome-who").textContent`), /You can edit it\. It stays private: only the people who can edit it see it\. Only @tink can change that\./);
    await js(`document.querySelector("dialog.chrome-who .chrome-x").click()`);
    await click(await spot(".cs-link"));
    assert.equal(await toast(), "Link copied. Only you and the people who can edit can open it.");
    // Claims 19, T7: a member of a Link only or a public thought is told the truth, never "stays private".
    for (const [vis, line] of [["invite", /You can edit it\. The people who can edit it, and anyone with its view link, can open it\. Only @tink can change that\./], ["public", /You can edit it\. It is public: anyone with its address can read it\. Only @tink can change that\./]] as const) {
      await openThought(1280, 800, { role: "member", vis });
      await click(await spot(".cs-note"));
      const said = await js<string>(`document.querySelector("dialog.chrome-who").textContent`);
      assert.match(said, line);
      assert.doesNotMatch(said, /stays private/);
      await js(`document.querySelector("dialog.chrome-who .chrome-x").click()`);
    }
    // Claims 19, T6: a Link only thought opened fresh, its hello saying only "not public": Copy link still says who can open it.
    await openThought(1280, 800, { vis: "invite", helloVis: false });
    await click(await spot(".cs-link"));
    assert.equal(await toast(), "Link copied. Others need a view link: make one under Link only.");
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("4. search is an input in the top bar, as X's: a glass, \"Search\"; its results a panel under it that only searches; Cmd K, / and ? still work", async () => {
    /** The input, its form and its panel, where they are. */
    const where = () => js<{ focus: boolean; exp: string; input: number[]; pop: number[] | null; glass: boolean; role: string; ph: string; say: string }>(`(() => {
      const i = document.getElementById("search-input"), f = i.closest("[role=search]"), p = document.getElementById("palette-list");
      const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
      return { focus: document.activeElement === i, exp: i.getAttribute("aria-expanded"), input: r(f), pop: p.getClientRects().length ? r(p) : null, glass: !!f.querySelector("svg"), role: f.getAttribute("role") + "/" + i.getAttribute("role") + "/" + p.getAttribute("role") + "/" + i.getAttribute("aria-controls"), ph: i.placeholder, say: document.getElementById("search-say").textContent };
    })()`);
    for (const [w, h, phone] of [SIZES[0], SIZES[1]]) {
      await openThought(w, h, { phone });
      const press = (p: Pt) => (phone ? tap(p) : click(p));
      const rest = await where();
      assert.equal(rest.ph, "Search");
      assert.equal(rest.role, "search/combobox/listbox/palette-list", "a search landmark, a combobox and its listbox");
      assert.equal(rest.pop, null, "no panel until it is pressed");
      assert.equal(rest.exp, "false");
      if (phone) await press(await spotText("#phone-dock", "Search"));
      else await key("k", "KeyK", 75, 2);
      await until(`document.activeElement?.id === "search-input"`, "the cursor in the search");
      const open = await where();
      assert.ok(open.glass, "a magnifying glass");
      assert.equal(open.exp, "true");
      assert.ok(open.pop, "the panel is open");
      // The panel hangs from the input: under it, its edges on the input's.
      assert.ok(open.pop![1]! >= open.input[3]! && open.pop![1]! - open.input[3]! <= 12, `the panel under the input (${JSON.stringify(open)})`);
      assert.ok(Math.abs(open.pop![0]! - open.input[0]!) <= 1 && Math.abs(open.pop![2]! - open.input[2]!) <= 1, `the panel as wide as the input (${JSON.stringify(open)})`);
      if (phone) assert.ok(open.input[1]! <= 20 && open.input[0]! <= 12 && open.pop![3]! <= h, `a phone's search at the top, the results under it (${JSON.stringify(open)})`);
      else assert.ok(open.input[2]! - open.input[0]! > rest.input[2]! - rest.input[0]!, `it grows when pressed (${JSON.stringify([rest.input, open.input])})`);
      // Opened empty: the latest Tinks, as they look.
      assert.equal(await js(`document.querySelector(".palette-section").textContent`), "Latest");
      assert.ok(await js(`document.querySelectorAll(".palette-row .pal-mini").length >= 3`), "the latest Tinks with their faces");
      await send("Input.insertText", { text: "note" });
      await until(`document.querySelectorAll(".palette-row").length === 3`, "three Tinks");
      assert.deepEqual(await js(`[...document.querySelectorAll(".palette-section")].map((s) => s.textContent)`), ["In this thought"]);
      await until(`document.getElementById("search-say").textContent === "3 in this thought"`, "the count said");
      await shot(`search-${w}`);
      // The arrows glide to each Tink and select it, the list kept open; the Tink seen beside the list.
      if (!phone) {
        await key("ArrowDown", "ArrowDown", 40);
        await sleep(400);
        const peek = await js<{ open: boolean; sel: string[]; card: number[]; pal: number[]; act: string }>(`(() => { const sel = [...document.querySelectorAll(".field-card.selected")].map((c) => c.dataset.cardId); const id = sel[0]; const c = id && document.querySelector('.field-card[data-card-id="' + id + '"]').getBoundingClientRect(); const p = document.getElementById("palette-list").getBoundingClientRect(); return { open: p.height > 0, sel, card: c ? [c.top, c.bottom] : [], pal: [p.top, p.bottom], act: document.getElementById("search-input").getAttribute("aria-activedescendant") }; })()`);
        assert.ok(peek.open && peek.sel.length === 1 && peek.act === "pal-1", `the second Tink selected, the list open (${JSON.stringify(peek)})`);
        assert.ok(peek.card[1]! <= peek.pal[0]! + 1 || peek.card[0]! >= peek.pal[1]! - 1, `the Tink is seen beside the list, not under it (${JSON.stringify(peek)})`);
      }
      // Thoughts by name (the account's), never an action.
      await js(`(() => { const i = document.getElementById("search-input"); i.value = ""; i.dispatchEvent(new Event("input")); })()`);
      await send("Input.insertText", { text: "pric" });
      await until(`[...document.querySelectorAll(".palette-section")].map((s) => s.textContent).join() === "In this thought,Other thoughts"`, "both groups");
      assert.deepEqual(await js(`[...document.querySelectorAll(".palette-row")].map((r) => (r.querySelector(".palette-label > .tk-face-w") ?? r.querySelector(".palette-label")).textContent)`), ["Beta note about prices", "Pricing ideas"]);
      assert.deepEqual(await js(`[...document.querySelectorAll(".palette-row mark")].map((m) => m.textContent)`), ["pric"], "the words searched for are marked");
      assert.equal(await js(`document.getElementById("search-say").textContent`), "1 in this thought, 1 in other thoughts");
      for (const word of ["new", "theme", "box", "connect", "portal", "apple", "tidy"]) {
        await js(`(() => { const i = document.getElementById("search-input"); i.value = ${JSON.stringify(word)}; i.dispatchEvent(new Event("input")); })()`);
        await sleep(350);
        // Nothing found: said with the words, and only a Tink of them offered.
        assert.deepEqual(await js(`[...document.querySelectorAll(".palette-row")].map((r) => r.textContent)`), [`Make a Tink of “${word}”`], `"${word}" finds no action`);
        assert.equal(await js(`document.querySelector(".palette-list .menu-empty").textContent`), `Nothing matches “${word}”.`);
      }
      // A press elsewhere closes it and keeps the view.
      if (!phone) {
        const cam = await js(`document.getElementById("world").style.transform`);
        await click([w / 2, h - 140]);
        assert.deepEqual(await where().then((x) => [x.pop, x.exp, x.focus]), [null, "false", false], "a press elsewhere closes it");
        assert.equal(await js(`document.getElementById("world").style.transform`), cam, "the view kept");
        await key("/", "Slash", 191, 0, "/");
        await until(`document.activeElement?.id === "search-input" && document.getElementById("palette-list").getClientRects().length > 0`, "/ puts the cursor in the search");
        assert.equal(await js(`document.getElementById("search-input").value`), "tidy", "the words kept, as X keeps them");
      }
      // Going there: the Tink is in view and selected; the panel closes.
      await js(`(() => { const i = document.getElementById("search-input"); i.value = "gamma"; i.dispatchEvent(new Event("input")); })()`);
      await until(`document.querySelectorAll(".palette-row").length === 1`, "Gamma");
      if (phone) await press(await spot(".palette-row"));
      else await key("Enter", "Enter", 13, 0, "\r");
      await until(`!document.getElementById("palette-list").getClientRects().length`, "closed");
      await until(`document.querySelector('.field-card[data-card-id="c"]').classList.contains("selected")`, "Gamma selected");
      if (phone) assert.equal(await js(`document.getElementById("search").getClientRects().length`), 0, "a phone's top bar is back");
    }
    // "?" lists the keys; More has them on a desk.
    await openThought(1280, 800);
    await key("?", "Slash", 191, 8, "?");
    await until(`!!document.querySelector("dialog.shortcuts[open]")`, "the shortcuts");
    const keys = await js<string[]>(`[...document.querySelectorAll("dialog.shortcuts kbd")].map((k) => k.textContent)`);
    for (const k of ["N", "C", "P", "D", "B", "W", "F", "L", "Shift T", "?"]) assert.ok(keys.includes(k), `${k} is listed`);
    await escape();
    await click(await spotText("#phone-dock", "More"));
    await click(await spotText("body > .menu", "Keyboard shortcuts"));
    await until(`!!document.querySelector("dialog.shortcuts[open]")`, "the shortcuts from More");
    await escape();
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("5. every action has one home (DESIGN-17 section 4)", async () => {
    await openThought(1280, 800);
    await click(await spotText("#phone-dock", "More"));
    const more = await js<string[]>(`[...document.querySelectorAll("body > .menu button")].map((b) => b.textContent)`);
    assert.ok(more.includes("Keyboard shortcuts"), `More has Keyboard shortcuts (${more.join(", ")})`);
    // The Create row and keys make Tinks; the chip, 🔗 and the thought menu hold the rest; the slide-out has Theme, Docs and Connect AI.
    for (const r of ["Chat", "Re-tink a Tink here…", "File or link", "Voice note", "Sketch", "Box", "Who can see this…", "Copy link", "Light", "Docs", "Connect AI", "Background"]) assert.ok(!more.includes(r), `More has no ${r} (${more.join(", ")})`);
    await escape();
    await click(await spot("#btn-field"));
    const menu = await js<string[]>(`[...document.querySelectorAll("body > .menu button")].map((b) => b.textContent)`);
    for (const r of ["Background", "Download", "Delete this thought…"]) assert.ok(menu.includes(r), `the thought menu has ${r} (${menu.join(", ")})`);
    for (const r of ["Who can see this…", "Portal to another thought…", "Your thoughts", "About Tinking", "Light", "Rename"]) assert.ok(!menu.includes(r), `the thought menu has no ${r} (${menu.join(", ")})`);
    await escape();
    assert.equal(await js(`!!document.getElementById("card-action-bar") || !!document.getElementById("btn-install") || !!document.getElementById("media-3d-tink-btn") || !!document.getElementById("phone-more")`), false, "no floating bar, no Connect AI pill, no .glb row, no top ⋯");
  });

  it("6. the avatar opens the site's slide-out, loaded on the first press; without it, the avatar goes home", async () => {
    for (const [w, h, phone] of SIZES) {
      state.menu = "ok";
      state.menuLoads = 0;
      await openThought(w, h, { phone });
      const press = (p: Pt) => (phone ? tap(p) : click(p));
      assert.equal(state.menuLoads, 0, "not loaded before the press");
      assert.equal(await js(`document.querySelector("[data-tinking-avatar]").getAttribute("aria-label")`), "Menu");
      await press(await spot("[data-tinking-avatar]"));
      await until(`!!document.querySelector("aside[data-standin]")`, "the slide-out");
      assert.equal(state.menuLoads, 1);
      assert.equal(await js(`!!document.querySelector(".chrome-menu, body > .menu")`), false, "no other menu");
      await key("Escape", "Escape", 27);
      assert.equal(await js(`document.activeElement.hasAttribute("data-tinking-avatar")`), true, "the focus comes back to the avatar");
      await press(await spot("[data-tinking-avatar]"));
      await until(`!!document.querySelector("aside[data-standin]")`, "the slide-out again");
      assert.equal(state.menuLoads, 1, "loaded once");
      await js(`window.TinkingMenu.close()`);
    }
    state.menu = "missing";
    await openThought(390, 844, { phone: true });
    await tap(await spot("[data-tinking-avatar]"));
    await until(`location.pathname === "/" && !!document.getElementById("home")`, "home");
    state.menu = "ok";
  });

  it("7. on a desk the Style sheet sits beside the editor, clear of its text box", async () => {
    for (const [w, h] of [[1280, 800], [1024, 700]] as const) {
      await openThought(w, h);
      await click(await cardAt("b"));
      // A desk's Tink: Enter edits it (its bar holds the core acts).
      for (const type of ["rawKeyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
      await click(await spot("#studio-style"));
      await until(`!document.getElementById("style-sheet").hidden`, "the sheet");
      const [a, b] = await js<number[][]>(`[document.getElementById("style-sheet"), document.getElementById("studio-textarea")].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })`);
      const overlap = a![0]! < b![2]! && a![2]! > b![0]! && a![1]! < b![3]! && a![3]! > b![1]!;
      assert.equal(overlap, false, `the sheet ${a} clear of the text box ${b} (${w})`);
      assert.ok(a![0]! >= 0 && a![2]! <= w && a![1]! >= 0 && a![3]! <= h, `on the screen (${a})`);
      await shot(`style-${w}`);
      await escape();
    }
  });

  it("8. a shared view on a phone shows its Tinks in sight", async () => {
    // Also when the frame only gets its size after the thought has opened (a slow page around it).
    for (const [w, h, late] of [[390, 844, ""], [320, 640, ""], [390, 844, "?late=1"]] as const) {
      await newPage(w, h, true);
      await send("Page.navigate", { url: `${ORIGIN}/@tink/view-notes${late}` });
      if (late) await sleep(2500);
      const F = `document.getElementById("view").contentDocument`;
      await until(`${F}?.querySelectorAll(".field-card").length === 3`, "the shared view");
      await sleep(800);
      const seen = await js<number>(`(() => { const d = ${F}, W = d.defaultView.innerWidth, H = d.defaultView.innerHeight; return [...d.querySelectorAll(".field-card")].filter((c) => { const r = c.getBoundingClientRect(); return r.width > 20 && r.right > 0 && r.left < W && r.bottom > 0 && r.top < H; }).length; })()`);
      assert.equal(await js(`${F}.defaultView.innerWidth`), w, "the frame is the phone's width");
      await shot(`view-${w}${late ? "-late" : ""}`);
      assert.ok(seen >= 1, `a Tink is in sight (${seen})`);
    }
  });

  it("9. DESIGN-17 section 4: the top bar is avatar, ←, face ▾, chip, 🔗, then Search on a desk; the avatar's dot says how many; focus goes in that order", async () => {
    for (const [w, h, phone] of [...SIZES, [1024, 768, false] as const]) {
      state.bell = 3;
      await openThought(w, h, { phone });
      await until(`document.querySelector("[data-tinking-avatar]")?.classList.contains("chrome-has-news")`, "the dot");
      const seen = await js<string[]>(`[...document.querySelectorAll("#pill-top-left button")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.hasAttribute("data-tinking-avatar") ? "avatar" : b.id === "btn-up" ? "←" : b.id === "btn-field" ? "face" : b.classList.contains("cs-chip") ? "chip" : b.classList.contains("cs-link") ? "🔗" : b.id === "btn-search" ? "Search" : b.textContent)`);
      assert.deepEqual(seen, ["avatar", "←", "face", "chip", "🔗"], `the top bar (${w})`);
      // On a desk the search input follows, whole, as wide as it can be without pushing the name or the chip off.
      const srch = await js<number[]>(`(() => { const f = document.getElementById("search"), b = f.getBoundingClientRect(); return f.getClientRects().length ? [b.left, b.right, b.height, document.querySelector(".cs-link").getBoundingClientRect().right, document.getElementById("btn-field").scrollWidth - document.getElementById("btn-field").clientWidth] : []; })()`);
      if (phone) assert.deepEqual(srch, [], "a phone's search is the dock's");
      else assert.ok(srch[0]! >= srch[3]! && srch[1]! <= w - 8 && srch[2]! >= 44 && srch[1]! - srch[0]! >= 200 && srch[4]! <= 0, `the search input after 🔗, 200 px or more, the name whole (${srch}, ${w})`);
      assert.equal(await js(`document.querySelector("[data-tinking-avatar]").getAttribute("aria-label")`), "Menu, 3 new notifications");
      assert.equal(await js(`document.querySelector("[data-tinking-avatar]").textContent`), "T", "the first letter without a picture");
      // Each at finger size on a phone, all inside the screen, none over another.
      const r = await js<number[][]>(`[...document.querySelectorAll("#pill-top-left button")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.right, r.height, r.width]; })`);
      for (const [l, rt, hh] of r) assert.ok(l! >= 0 && rt! <= w && hh! >= 44, `a top bar button at ${l}..${rt}, ${hh} high (${w})`);
      for (let i = 1; i < r.length; i++) assert.ok(r[i]![0]! >= r[i - 1]![1]!, `no overlap (${w})`);
      if (!phone) {
        await js(`document.activeElement?.blur()`);
        const order: string[] = [];
        for (let i = 0; i < 6; i++) {
          await key("Tab", "Tab", 9);
          order.push(await js<string>(`(() => { const b = document.activeElement; return b.hasAttribute("data-tinking-avatar") ? "avatar" : b.id === "btn-up" ? "←" : b.id === "btn-field" ? "face" : b.classList.contains("cs-chip") ? "chip" : b.classList.contains("cs-link") ? "🔗" : b.id === "search-input" ? "Search" : b.tagName; })()`));
        }
        assert.deepEqual(order, ["avatar", "←", "face", "chip", "🔗", "Search"], "the focus order");
      }
      await shot(`top-${w}`);
    }
    state.bell = 0;
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("10. DESIGN-17 section 4: every moved row is in its new place and does its thing; nothing is lost", async () => {
    for (const [w, h, phone] of [SIZES[0], SIZES[1]]) {
      await openThought(w, h, { phone });
      const press = (p: Pt) => (phone ? tap(p) : click(p));
      const rows = () => js<string[]>(`[...document.querySelectorAll("body > .menu button")].map((b) => b.textContent)`);
      // The thought menu: the header (face, words, who can see it · how many Tinks · the computer), then its rows.
      await press(await spot("#btn-field"));
      await until(`!!document.querySelector("body > .menu .menu-head")`, "the thought menu's header");
      assert.match(await js<string>(`document.querySelector(".menu-head").textContent`), /Alpha note.*Private · 3 Tinks$/, "notes only: no line about a computer");
      assert.deepEqual((await rows()).filter((r) => !/computer/.test(r)), ["Background", "Download", "Hide my hand", "Delete this thought…"], `the thought menu (${w})`);
      if (phone) {
        const m = await js<number[]>(`(() => { const r = document.querySelector("body > .menu").getBoundingClientRect(); return [r.left, r.right, r.bottom]; })()`);
        assert.deepEqual(m.map(Math.round), [0, w, h], "a bottom sheet on a phone");
      } else assert.equal(await js(`Math.round(document.querySelector("body > .menu").getBoundingClientRect().width)`), 320, "a 320 px popover on a desk");
      // Background › opens its own sheet; ‹ goes back.
      await press(await spotText("body > .menu", "Background"));
      await until(`!!document.querySelector("body > .menu .menu-backdrop")`, "the Background sheet");
      // The sheet says Background once (its ‹ row), not again over the colours.
      assert.equal(await js(`[...document.querySelectorAll("body > .menu *")].filter((e) => e.children.length === 0 && e.textContent.trim() === "Background" && e.getBoundingClientRect().width > 0).length`), 1, "Background, once");
      await press(await spotText("body > .menu", "Background"));
      await until(`!!document.querySelector("body > .menu .menu-head")`, "back to the menu");
      // The runner line, once a Tink here needs a computer: tapped while nothing is connected, it says what to do.
      await escape();
      const put = (await handlePageRequest(store, "app_sync", { action: "put_card", field: "notes", card: { id: "ai1", text: "/ai say hello", x: 600, y: 400 } }, { dataDir })) as { structuredContent: unknown };
      for (const k of socks) tell(k, { t: "snap", rev: 70, snapshot: put.structuredContent });
      await until(`!!document.querySelector('.field-card[data-card-id="ai1"]')`, "a Tink that needs a computer");
      await press(await spot("#btn-field"));
      await until(`/Needs your computer/.test(document.querySelector("body > .menu .menu-head")?.textContent ?? "")`, "the runner line");
      await press(await spot(".menu-head .chrome-runner"));
      assert.match(await toast(), /tinking runner on/);
      const gone = (await handlePageRequest(store, "app_sync", { action: "delete_card", field: "notes", cardId: "ai1" }, { dataDir })) as { structuredContent: unknown };
      for (const k of socks) tell(k, { t: "snap", rev: 71, snapshot: gone.structuredContent });
      await until(`!document.querySelector('.field-card[data-card-id="ai1"]')`, "back to notes only");
      // More: the counts, then what the bars do not show; no account rows, Theme, Docs, New rows or sharing.
      await press(await spotText("#phone-dock", "More"));
      const more = await rows();
      assert.deepEqual(more, phone ? ["Redo", "Tidy", "Fit everything"] : ["Tidy", "Keyboard shortcuts"], `More (${w})`);
      await escape();
      // A Tink's ⋯: a phone's leads with the core acts; a desk's bar has them, its ⋯ the rest.
      await press(await cardAt("a"));
      if (phone) await tap(await spot("#phone-row button[aria-label='More for this Tink']"));
      else await click(await spotText("#phone-row", "⋯"));
      const tink = await rows();
      const rest = ["Edit", "Copy link", "Duplicate", "More ›", "Delete"];
      assert.deepEqual(tink, phone ? ["Re-tink", "Deeper", "Wire", "Style", ...rest] : rest, `the Tink's ⋯ (${w})`);
      for (const r of ["Adopt", "Its story", "Copy text"]) assert.ok(!tink.includes(r), `no ${r} in the Tink's ⋯ (${tink})`);
      await press(await spotText("body > .menu", "More ›"));
      assert.ok((await rows()).includes("Lock"), "Lock behind More ›");
      await escape();
      // Portal is a kind: Create's ⋯ opens the slash list, where it is.
      await press(await spot("#canvas-viewport"));
      await press(await spotText("#phone-dock", "Create"));
      if (!phone) await click(await spotText("#phone-types", "⋯"));
      else await tap(await spotText("#phone-types", "⋯"));
      // On a phone at tinking.app the kinds are the service's sheet (/assets/make.js, tested there): here it is asked for.
      if (phone) await until(`!!document.querySelector('script[src="/assets/make.js"]')`, "the kinds sheet asked for");
      else await until(`[...document.querySelectorAll(".slash-menu *")].some((e) => e.children.length === 0 && e.textContent.trim().replace("/", "").startsWith("portal"))`, "Portal in the slash list");
      await escape();
      await escape();
      if (phone) assert.ok((await js<string[]>(`[...document.querySelectorAll("#phone-types button")].map((b) => b.textContent)`)).includes("Box"), "a phone's Box is a kind");
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("10b. the owner's rows on a collaborator's Tink come last, after Delete, all of them red", async () => {
    await openThought(1280, 800);
    await until(`window.__tinkingChrome?.thoughts().length > 0`, "chrome.ts and who is signed in");
    store.putCard("notes", { id: "co", text: "Bo's idea", x: 640, y: 200, author: "agent:bo", meta: { collaborator: "bo" } });
    const got = (await handlePageRequest(store, "app_sync", { action: "get", field: "notes" }, { dataDir })) as { structuredContent: unknown };
    for (const k of socks) tell(k, { t: "snap", rev: 80, snapshot: got.structuredContent });
    await until(`!!document.querySelector('.field-card[data-card-id="co"]')`, "the collaborator's Tink");
    const at = await cardAt("co");
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "right", buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 });
    await until(`!!document.querySelector("body > .menu .menu-row")`, "its menu");
    const items = await js<Array<[string, boolean]>>(`[...document.querySelectorAll("body > .menu > *")].map((e) => [e.classList.contains("menu-sep") ? "—" : e.textContent.trim(), e.classList.contains("danger")])`);
    const at0 = items.findIndex(([t]) => t === "Delete");
    const tail = items.slice(at0).filter(([t]) => t !== "—" && t !== "All keys");
    assert.deepEqual(tail.map(([t]) => t), ["Delete", "Added by @bo", "Remove", "Remove all by @bo here", "Block @bo"], `last, after Delete (${items.map(([t]) => t)})`);
    assert.deepEqual(tail.filter(([t]) => t !== "Added by @bo").map(([, red]) => red), [true, true, true, true], "each one red");
    await escape();
    store.deleteCard("notes", "co");
    const back = (await handlePageRequest(store, "app_sync", { action: "get", field: "notes" }, { dataDir })) as { structuredContent: unknown };
    for (const k of socks) tell(k, { t: "snap", rev: 81, snapshot: back.structuredContent });
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("11. Story's row and Its story show only when the service says Story is there, and open its scrubber", async () => {
    state.story = true;
    state.storyOpened = [];
    await openThought(1280, 800);
    await until(`window.__tinkingChrome?.thoughts().length > 0`, "chrome.ts and who is signed in");
    await click(await spot("#btn-field"));
    await until(`[...document.querySelectorAll("body > .menu button")].some((b) => b.textContent === "Story")`, "Story in the thought menu");
    await click(await spotText("body > .menu", "Story"));
    await click(await cardAt("b"));
    await click(await spotText("#phone-row", "⋯"));
    await click(await spotText("body > .menu", "More ›"));
    await click(await spotText("body > .menu", "Its story"));
    const t0 = Date.now();
    while (state.storyOpened.length < 2 && Date.now() - t0 < 5000) await sleep(100);
    assert.deepEqual(state.storyOpened, [{ handle: "tink", field: "notes" }, { handle: "tink", field: "notes", cardId: "b" }]);
    state.story = false;
  });

  it("13. Story's seam: a chapter is drawn read only by the app's own renderer; changes wait; closing returns to now exactly", async () => {
    state.story = true;
    await openThought(1280, 800);
    await until(`window.__tinkingChrome?.thoughts().length > 0`, "chrome.ts and who is signed in");
    await click(await cardAt("a"));
    await until(`document.querySelector('.field-card[data-card-id="a"]').classList.contains("selected")`, "a selected");
    const cam = await js<string>(`document.getElementById("world").style.transform`);
    await click(await spot("#btn-field"));
    await until(`[...document.querySelectorAll("body > .menu button")].some((b) => b.textContent === "Story")`, "Story in the thought menu");
    await click(await spotText("body > .menu", "Story"));
    await until(`window.TinkingStory?.isOpen()`, "Story open");
    // The page names its changes for Bring it back as its own (so its Undo takes them back) and hands over its Undo.
    const o = await js<{ rid: string; rid2: string; undo: string }>(`({ rid: TinkingStory.o.rid(), rid2: TinkingStory.o.rid(), undo: typeof TinkingStory.o.onUndo })`);
    assert.match(o.rid, /^[\w.:-]+-\d+$/, o.rid);
    assert.notEqual(o.rid, o.rid2, "each change its own id");
    assert.equal(o.rid.replace(/\d+$/, ""), o.rid2.replace(/\d+$/, ""), "under the page's own prefix");
    assert.equal(o.undo, "function");
    // A chapter: Alpha moved, and a Tink that is gone now.
    const chapter = { name: "notes", title: "Notes", cards: [{ ...NOTES[0], x: 40 }, { ...NOTES[1], id: "gone1", text: "An old Tink", x: 320, y: 220 }], boxes: [], wires: [] };
    await js(`dispatchEvent(new CustomEvent("tinking:story-state", { detail: ${JSON.stringify({ field: chapter, gone: ["gone1"], chapter: { cards: ["gone1"], bbox: [320, 220, 240, 90] } })} }))`);
    const ids = `[...document.querySelectorAll("#card-layer .field-card")].map((e) => e.dataset.cardId).sort().join()`;
    await until(`${ids} === "a,gone1"`, "the chapter, drawn by the app");
    await sleep(400);
    assert.equal(await js(`document.querySelectorAll(".field-card.selected").length`), 0, "nothing selected in a chapter");
    assert.ok(Number(await js(`getComputedStyle(document.querySelector('[data-card-id="gone1"]')).opacity`)) < 0.6, "a Tink gone now is faded");
    assert.notEqual(await js(`getComputedStyle(document.querySelector('[data-card-id="gone1"]')).boxShadow`), "none", "the chapter's Tink is ringed");
    assert.equal(await js(`getComputedStyle(document.querySelector('[data-card-id="a"]')).boxShadow`), "none", "the others are not");
    assert.equal(await js(`getComputedStyle(document.getElementById("pill-top-left")).visibility`), "hidden", "the page's bars give way");
    // Nothing reaches the thought: a paste, a drop, a double-click on the Field.
    await js(`(() => { const d = new DataTransfer(); d.setData("text/plain", "pasted words"); document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); })()`);
    await js(`document.getElementById("canvas-viewport").dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, clientX: 900, clientY: 600 }))`);
    await sleep(600);
    assert.equal(await js(ids), "a,gone1", "no Tink made");
    assert.equal(await js(`!!document.querySelector(".field-card.is-editing, .field-card textarea")`), false, "no editor opened");
    // A change from elsewhere waits while the chapter is shown.
    const r = (await handlePageRequest(store, "app_sync", { action: "put_card", field: "notes", card: { id: "else", text: "From elsewhere", x: 600, y: 300 } }, { dataDir })) as { structuredContent: unknown };
    for (const s of socks) tell(s, { t: "snap", rev: 90, snapshot: r.structuredContent });
    await sleep(700);
    assert.equal(await js(ids), "a,gone1", "the change waits");
    // Closing: the thought now, with the change; the selection and the camera as they were.
    await js(`TinkingStory.close()`);
    await until(`${ids} === "a,b,c,else"`, "now again, with the change that waited");
    await sleep(300);
    assert.equal(await js(`document.querySelector('.field-card[data-card-id="a"]').classList.contains("selected")`), true, "the selection as it was");
    assert.equal(await js(`document.getElementById("world").style.transform`), cam, "the camera as it was");
    assert.equal(await js(`getComputedStyle(document.getElementById("pill-top-left")).visibility`), "visible", "the bars are back");
    await handlePageRequest(store, "app_sync", { action: "delete_card", field: "notes", cardId: "else" }, { dataDir });
    state.story = false;
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("14. Story in a shared view: the frame says it can draw a story, draws each state its parent sends, and is now again on null", async () => {
    await newPage(390, 844, true);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `if (window.top === window) addEventListener("message", (e) => (window.__said = window.__said || []).push(e.data))` });
    await send("Page.navigate", { url: `${ORIGIN}/@tink/view-notes` });
    const F = `document.getElementById("view").contentDocument`;
    const ids = `[...${F}.querySelectorAll("#card-layer .field-card")].map((e) => e.dataset.cardId).sort().join()`;
    await until(`${F}?.querySelectorAll(".field-card").length === 3`, "the shared view");
    await until(`(window.__said || []).some((m) => m && m.type === "tinking:story-ready")`, "the frame says it can draw a story");
    const chapter = { name: "notes", title: "Notes", cards: [{ ...NOTES[2], x: 0, y: 0 }], boxes: [], wires: [] };
    const post = (state: unknown) => js(`document.getElementById("view").contentWindow.postMessage(${JSON.stringify({ type: "tinking:story", state })}, location.origin)`);
    await post({ field: chapter, gone: [], chapter: { cards: ["c"], bbox: null } });
    await until(`${ids} === "c"`, "the chapter in the frame");
    // From anywhere but its parent: nothing.
    // (Run in the frame itself, so the message's source is the frame, not its parent.)
    const tree = (await send("Page.getFrameTree")) as { frameTree: { childFrames?: Array<{ frame: { id: string } }> } };
    const world = (await send("Page.createIsolatedWorld", { frameId: tree.frameTree.childFrames![0]!.frame.id })) as { executionContextId: number };
    await send("Runtime.evaluate", { contextId: world.executionContextId, expression: `postMessage(${JSON.stringify({ type: "tinking:story", state: { field: { ...chapter, cards: [] } } })}, location.origin)` });
    await sleep(400);
    assert.equal(await js(ids), "c", "only its parent's states");
    await shot("story-view-390");
    await post(null);
    await until(`${ids} === "a,b,c"`, "now again");
    // An empty story draws nothing here, but its panel lies over the frame: the walk pill gives way all the same.
    const pill = `getComputedStyle(${F}.getElementById("pill-top-right")).visibility`;
    assert.equal(await js(pill), "visible", "the walk pill, before");
    await post({ empty: true });
    await until(`${pill} === "hidden"`, "the walk pill hides under an empty story");
    assert.equal(await js(ids), "a,b,c", "an empty story changes nothing drawn");
    await post(null);
    await until(`${pill} === "visible"`, "and is back when it closes");
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("13. a portal to a thought not made yet: the owner's step through makes it, points the portal at it and opens it; Back returns; anyone else, and a limit, is told what is the case", async () => {
    const portal = async (put: boolean) => {
      await handlePageRequest(store, "app_sync", put
        ? { action: "put_card", field: "notes", card: { id: "p", text: "[[field:zebra-plans]]", x: 0, y: 320, w: 260, h: 340, color: "sage", boxId: null } }
        : { action: "delete_card", field: "notes", cardId: "p" }, { dataDir });
    };
    const open = async (role: string, phone = true) => {
      state.role = role;
      state.vis = "private";
      await newPage(390, 844, phone, "dark");
      await send("Page.navigate", { url: `${ORIGIN}/@tink/notes` });
      await until(`!!document.querySelector('.field-card[data-card-id="p"] .fw-portal-stats')`, "the portal");
      await sleep(600);
    };
    const line = () => js<string>(`document.querySelector('.field-card[data-card-id="p"] .fw-portal-stats').textContent`);
    const step = () => js(`document.querySelector('.field-card[data-card-id="p"] .fw-portal-enter').click()`);
    await portal(true);
    try {
      state.made = [];
      // Someone else (a member): the line says who can make it; stepping through says so too, and makes nothing.
      await open("member");
      assert.equal(await line(), "Not made yet · only @tink can make it");
      await step();
      assert.equal(await until<string>(`document.getElementById("toast").textContent`, "the toast"), "This thought is not made yet. Only @tink can make it.");
      assert.equal(state.made.length, 0);
      // The owner at a limit: the service's own words.
      state.makeRefuse = "You have 3 thoughts, the most on the free plan.";
      await open("owner");
      assert.equal(await line(), "Not made yet · step through to make it");
      await step();
      // After the service's answer (a round trip), not at once.
      assert.equal(await until<string>(`document.getElementById("toast").textContent`, "the service's words"), "You have 3 thoughts, the most on the free plan.");
      state.makeRefuse = "";
      // The owner: made (theirs, with the portal's words as its first Tink), pointed at, opened; Back comes back.
      await step();
      await until(`location.pathname === "/@tink/made-1"`, "the new thought opened");
      assert.equal(state.made.length, 1);
      assert.equal(state.made[0]!.title, "Zebra plans");
      assert.equal(state.made[0]!.field?.cards?.[0]?.text, "Zebra plans");
      assert.equal(store.loadReadOnly("notes").cards.find((c) => c.id === "p")?.text, "[[field:@tink/made-1]]", "the portal points at it");
      await js(`history.back()`);
      await until(`location.pathname === "/@tink/notes"`, "Back");
      // A reader of the shared view: the Tink says it is not there, with no way through.
      state.published = [{ id: "p", x: 0, y: 320, w: 260, h: 340, text: "[[field:zebra-plans]]", color: "sage", boxId: null }];
      await newPage(390, 844, true, "dark");
      await send("Page.navigate", { url: `${ORIGIN}/@tink/view-notes` });
      const F = `document.getElementById("view").contentDocument`;
      await until(`!!${F}?.querySelector('.field-card[data-card-id="p"] .fw-portal-stats')`, "the reader's portal");
      await sleep(500);
      assert.equal(await js(`${F}.querySelector('.field-card[data-card-id="p"] .fw-portal-stats').textContent`), "Not here");
      assert.equal(await js(`[...${F}.querySelectorAll('.field-card[data-card-id="p"] .fw-portal-enter')].filter((b) => b.getBoundingClientRect().width > 0).length`), 0, "no way through for a reader");
    } finally {
      state.published = [];
      state.made = [];
      await portal(false);
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("15. the owner's Tinks that go into their own private thought: what the list of their thoughts says, and the published door is never asked", async () => {
    await handlePageRequest(store, "app_sync", { action: "put_card", field: "notes", card: { id: "p", text: "[[field:@tink/other]]", x: 0, y: 320, w: 260, h: 340, color: "sage", boxId: null } }, { dataDir });
    await handlePageRequest(store, "app_sync", { action: "put_card", field: "notes", card: { id: "q", text: "Deeper", x: 320, y: 320, w: 240, h: 90, color: "paper", boxId: null, meta: { deep: "@tink/other" } } }, { dataDir });
    try {
      state.asked = [];
      state.role = "owner";
      state.vis = "private";
      await newPage(1280, 800, false, "dark");
      await send("Page.navigate", { url: `${ORIGIN}/@tink/notes` });
      await until(`document.querySelector('.field-card[data-card-id="p"] .fw-portal-stats')?.textContent === "1 Tink"`, "the portal says what the list says");
      await sleep(1500);
      assert.deepEqual(state.asked.filter((x) => x.includes("/other")), [], "the published door is not asked for a private thought");
    } finally {
      for (const id of ["p", "q"]) await handlePageRequest(store, "app_sync", { action: "delete_card", field: "notes", cardId: id }, { dataDir });
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("16. a re-tinked Tink lands on free room near the view's middle, never on top of another", async () => {
    for (const [w, h, phone] of SIZES) {
      // The service put it where another Tink is (as a re-tink with no place does).
      const doc = store.loadReadOnly("notes");
      const placedOn = doc.cards.find((c) => c.id === "b")!;
      store.save({ ...doc, cards: [...doc.cards, { ...placedOn, id: "r", text: "Re-tinked words", author: "imported" }], revision: (doc.revision ?? 0) + 1 } as typeof doc, false);
      try {
        state.role = "owner";
        await newPage(w, h, phone, "dark");
        await send("Page.navigate", { url: `${ORIGIN}/@tink/notes?placed=r&retink=rt1` });
        await until(`!!document.getElementById("tk-placing")`, "the placing bar");
        await sleep(900);
        const got = await js<{ over: string[]; dx: number; dy: number; inView: boolean }>(`(() => {
          const r = document.querySelector('.field-card[data-card-id="r"]').getBoundingClientRect();
          const over = [...document.querySelectorAll(".field-card")].filter((c) => c.dataset.cardId !== "r").filter((c) => { const o = c.getBoundingClientRect(); return o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top; }).map((c) => c.dataset.cardId);
          return { over, dx: Math.round((r.left + r.right) / 2 - innerWidth / 2), dy: Math.round((r.top + r.bottom) / 2 - innerHeight / 2), inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
        })()`);
        assert.deepEqual(got.over, [], `on top of no other Tink (${w})`);
        assert.ok(got.inView, `in view (${w}: ${JSON.stringify(got)})`);
        assert.ok(Math.abs(got.dx) < w * 0.45 && Math.abs(got.dy) < h * 0.45, `near the middle (${w}: ${JSON.stringify(got)})`);
        // Where it landed is kept.
        await sleep(600);
        const kept = store.loadReadOnly("notes").cards.find((c) => c.id === "r")!;
        assert.ok(kept.x !== placedOn.x || kept.y !== placedOn.y, "its new place is saved");
      } finally {
        await handlePageRequest(store, "app_sync", { action: "delete_card", field: "notes", cardId: "r" }, { dataDir });
      }
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("14. a phone reader opens a shared thought on its anchor, centred and whole; the walk starts there; the page around is told no Tink until one is chosen", async () => {
    for (const [w, h] of [[390, 844], [320, 640]] as const) {
      await newPage(w, h, true);
      await send("Page.navigate", { url: `${ORIGIN}/@tink/view-luck?bare=1` });
      const F = `document.getElementById("view").contentDocument`;
      await until(`${F}?.querySelectorAll(".field-card").length === 5`, "the shared view");
      await sleep(1200);
      assert.equal(await js(`${F}.documentElement.dataset.tkCurrent`), "a1", `the walk is on the anchor (${w})`);
      assert.match(await js<string>(`${F}.querySelector(".tk-count").textContent`), /^1 of 5$/, "1 of n is the anchor");
      const r = await js<{ l: number; r: number; t: number; b: number; W: number; H: number }>(`(() => { const d = ${F}, b = d.querySelector('.field-card[data-card-id="a1"]').getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, W: d.defaultView.innerWidth, H: d.defaultView.innerHeight }; })()`);
      assert.ok(r.l >= 0 && r.r <= r.W, `whole across (${JSON.stringify(r)})`);
      assert.ok(r.t >= 0 && r.b <= r.H, `whole up and down (${JSON.stringify(r)})`);
      assert.ok(Math.abs((r.l + r.r) / 2 - r.W / 2) < 3, `centred (${JSON.stringify(r)})`);
      // Re-tink on the page around acts on the thought: no Tink was chosen.
      assert.ok((await js<Array<string | null>>(`window.__sel`)).every((x) => x === null), "no Tink told as chosen");
      const outlined = () => js<string[]>(`[...${F}.querySelectorAll(".field-card")].filter((c) => getComputedStyle(c).outlineStyle !== "none" && getComputedStyle(c).outlineColor !== "rgba(0, 0, 0, 0)" && parseFloat(getComputedStyle(c).outlineWidth) > 0).map((c) => c.dataset.cardId)`);
      const lit0 = await outlined();
      assert.equal(await js(`${F}.documentElement.dataset.tkChosen`), "", "no Tink chosen, so a report is of the thought");
      // A Tink the person walks to is chosen.
      await js(`${F}.querySelector(".tk-next, [aria-label='Next']")?.click()`);
      await sleep(600);
      const sel = await js<Array<string | null>>(`window.__sel`);
      assert.ok(sel.length > 0 && typeof sel.at(-1) === "string" && sel.at(-1) !== "a1", `the next Tink is told (${JSON.stringify(sel)})`);
      const lit1 = await outlined();
      assert.ok(!lit0.includes("a1") && lit1.includes(String(sel.at(-1))) && !lit1.includes("a1"), `only a chosen Tink has the outline (${lit0} -> ${lit1})`);
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("12. Invite by name: the service's element sits under the people who can edit, at every visibility; its change reloads them; without it the dialog is as it was", async () => {
    const people = `[...document.querySelectorAll("dialog.chrome-share .dialog-label")].some((e) => e.textContent.startsWith("People who can edit"))`;
    // No element from the service: a public thought with nobody else has no people part, and nothing empty.
    state.invite = "missing";
    state.members = [];
    await openThought(1280, 800, { vis: "public" });
    await click(await spot(".cs-chip"));
    await until(`!!document.querySelector("dialog.chrome-share[open] .chrome-opt")`, "the choices");
    await sleep(600);
    assert.equal(await js(people), false, "no people part without the element");
    assert.equal(await js(`[...document.querySelectorAll("dialog.chrome-share tinking-invite")].filter((e) => e.getBoundingClientRect().height > 0).length`), 0, "no empty gap");
    // The element served: under the people, for the owner, at Public, Private and Link only alike.
    state.invite = "ok";
    for (const [w, h, phone] of SIZES) {
      for (const vis of ["public", "private", "invite"] as const) {
        state.members = [];
        await openThought(w, h, { phone, vis });
        await (phone ? tap : click)(await spot(".cs-chip"));
        await until(`!!document.querySelector("dialog.chrome-share[open] tinking-invite button")`, `the element (${vis}, ${w})`);
        assert.equal(await js(people), true, `beside the people who can edit (${vis})`);
        assert.equal(await js(`document.querySelector("dialog.chrome-share tinking-invite button").textContent`), "Invite @bo (tink/notes)", "it is told whose thought");
        assert.equal(await js(`document.querySelector("dialog.chrome-share tinking-invite").previousElementSibling.classList.contains("chrome-members")`), true, "right under the list");
        if (vis === "public") await shot(`invite-${w}`);
      }
      // Its change: /share is read again and the list shows the new person.
      const reads = state.shareReads;
      await (phone ? tap : click)(await spot("dialog.chrome-share tinking-invite button"));
      await until(`[...document.querySelectorAll("dialog.chrome-share .chrome-member-n")].some((e) => e.textContent === "@bo")`, "@bo listed");
      assert.ok(state.shareReads > reads, "read again");
    }
    state.invite = "missing";
    state.members = [];
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("17. a table's only column of numbers sits where its heading does; two and ten columns keep numbers to the right", async () => {
    const col = (n: number, rows: number[][]) => `/data\n| ${Array.from({ length: n }, (_, i) => `c${i + 1}`).join(" | ")} |\n| ${Array(n).fill("---").join(" | ")} |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`;
    const TABLES = [
      { id: "t1", text: col(1, [[5], [120], [3000]]), x: 0, y: 320 },
      { id: "t2", text: "/data\n| item | qty |\n| --- | --- |\n| apple | 5 |\n| pear | 120 |", x: 300, y: 320 },
      { id: "t10", text: col(10, [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]]), x: 0, y: 560 },
    ];
    for (const [w, h, phone] of [[390, 844, true], [1440, 900, false]] as const) {
      await openThought(w, h, { phone });
      for (const t of TABLES) store.putCard("notes", { ...t, w: 260, h: 200 });
      await store.run("notes", { cwd: dataDir });
      const got = (await handlePageRequest(store, "app_sync", { action: "get", field: "notes" }, { dataDir })) as { structuredContent: unknown };
      for (const k of socks) tell(k, { t: "snap", rev: 90, snapshot: got.structuredContent });
      await until(`["t1", "t2", "t10"].every((id) => document.querySelector('.field-card[data-card-id="' + id + '"] .fw-mini-table td'))`, "the three tables");
      const look = (id: string) => js<{ align: string[]; num: boolean[]; gap: number }>(`(() => {
        const t = document.querySelector('.field-card[data-card-id="${id}"] .fw-mini-table');
        const cells = [...t.querySelectorAll("tbody tr:first-child td")];
        const first = t.querySelector("tbody tr:first-child td");
        const r = document.createRange(); r.selectNodeContents(first);
        return { align: cells.map((c) => getComputedStyle(c).textAlign), num: cells.map((c) => c.classList.contains("num")), gap: r.getBoundingClientRect().left - first.getBoundingClientRect().left };
      })()`);
      await shot(`r2-17-tables-${w}`);
      const one = await look("t1");
      assert.notEqual(one.align[0], "right", `${w}: the only column is not set to the right`);
      assert.ok(one.gap < 20, `${w}: its numbers start under its heading (${one.gap}px in)`);
      const two = await look("t2");
      assert.ok(two.align[0] !== "right" && two.align[1] === "right", `${w}: two columns: words to the left, numbers to the right (${two.align})`);
      const ten = await look("t10");
      assert.ok(ten.align.length >= 3 && ten.align.every((a) => a === "right"), `${w}: ten columns of numbers: each to the right (${ten.align})`);
      for (const t of TABLES) store.deleteCard("notes", t.id);
      const back = (await handlePageRequest(store, "app_sync", { action: "get", field: "notes" }, { dataDir })) as { structuredContent: unknown };
      for (const k of socks) tell(k, { t: "snap", rev: 91, snapshot: back.structuredContent });
    }
    assert.deepEqual(errors, [], "no error on the page");
  });
});
