// Release R3 in the app, in a real (headless) browser: thoughts known by their anchor's face (the thought
// menu, Search, the top bar), New thought without a name, Re-tink between this browser's thoughts and Re-tink
// here, the placing state (the soft ring, the bar, Undo and Done, one drag, the arrows), links to one Tink
// (?tink=, /@h/<thought>/<card>, Copy link to this Tink, Copy link with a Tink selected), the "Re-tinked from
// @x" chip, and the shared view with bar=0 (the walk pill only, and the two messages with the page around it).
//
// A tiny server plays the service: the site build's page at /app/ (this browser's thoughts, seeded by
// #import=) and at /@tink/notes (a cloud thought over a socket answered by the app's own engine), a stand-in
// /assets/retink.js, DELETE /api/retink/:id, /api/me/thoughts, and a page that frames a shared view.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// R3_PORT moves the server (the browser's port is one above). R3_SHOTS=<dir> keeps screenshots.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import type { Duplex } from "node:stream";
import * as os from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { FieldStore } from "../src/engine/runtime.js";
import { handlePageRequest } from "../src/engine/page-requests.js";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.R3_PORT) || 7996;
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
const SHOTS = process.env.R3_SHOTS || "";
const AXE = process.env.AXE_PATH && fs.existsSync(process.env.AXE_PATH) ? process.env.AXE_PATH : "";

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function png(w: number, h: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([(x * 3) % 256, (y * 2) % 256, 160], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const PIC = png(120, 90);
const PIC_ID = `${createHash("sha256").update(PIC).digest("hex").slice(0, 10)}-ascetic-user-interfaces-.png`;
const picMeta = { attachments: [{ assetId: PIC_ID, name: "ascetic-user-interfaces-.png", mimeType: "image/png", sizeBytes: PIC.length, kind: "image", createdAt: "2026-12-01T00:00:00.000Z" }] };

const note = (id: string, x: number, y: number, text: string, extra: Record<string, unknown> = {}) => ({ id, x, y, w: 240, h: 90, text, color: "paper", boxId: null, createdAt: `2026-12-0${id.length}T00:00:00.000Z`, ...extra });
const FIELDS: Record<string, { cards: Array<{ id: string }> } & Record<string, unknown>> = {
  moths: { published: 1, name: "moths", title: "Old moth name", cards: [note("m1", 0, 0, `[[file:assets/${PIC_ID}]]`, { meta: picMeta, createdAt: "2026-11-01T00:00:00.000Z" }), note("m2", 320, 0, "Moths come to the light")], boxes: [], wires: [] },
  cities: { published: 1, name: "cities", title: "Cities", cards: [note("c1", 0, 0, "# Cities that remember", { createdAt: "2026-11-01T00:00:00.000Z" }), note("c2", 0, 160, "bus stops as memory: people wait where they always waited"), note("c3", 320, 160, "timetables lie, crowds don't")], boxes: [], wires: [] },
};
// The cloud thought: an anchor, two more, a picture, a copy of someone else's Tink, and a copy just placed (d).
const NOTES = [
  note("a", 0, 0, "Alpha note", { createdAt: "2026-11-01T00:00:00.000Z" }),
  note("b", 320, 0, "Beta note about prices"),
  note("c", 0, 170, "Gamma note"),
  note("p", 320, 170, `[[file:assets/${PIC_ID}]]`, { meta: picMeta }),
  note("r", 640, 0, "my bus comes every 10m. why do i literally always wait 14?", { meta: { provenance: { originHandle: "ana", originField: "f-0a1b2c3d4e", originCardId: "t-9", forkedFromHandle: "ana", forkedFromField: "f-0a1b2c3d4e" } } }),
  note("d", 2600, 1900, "A Tink just re-tinked here"),
];

// ---- The service, played ----
const state = { signedIn: false, retinkDeleted: [] as string[], retinkOpened: [] as unknown[], vis: "private" as "private" | "public", srcOpen: true, retinked: [] as unknown[] };
const socks = new Set<Duplex>();
let store: FieldStore;
let dataDir = "";

function frame(text: string): Buffer {
  const body = Buffer.from(text);
  const n = body.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
  return Buffer.concat([head, body]);
}
const tell = (s: Duplex, m: unknown) => s.write(frame(JSON.stringify(m)));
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
  if (m.t === "hi") return void tell(s, { t: "hi", rev: 1, role: "owner", public: state.vis === "public", visibility: state.vis });
  if (m.t !== "req") return;
  try {
    const result = await handlePageRequest(store, m.tool!, { ...m.body, field: "notes" }, { dataDir });
    tell(s, { t: "res", id: m.id, ok: true, result });
  } catch (e) {
    tell(s, { t: "res", id: m.id, ok: false, error: String(e instanceof Error ? e.message : e) });
  }
}

const STANDIN_RETINK = `window.TinkingRetink = { open(o) { window.__retink = { handle: o.handle, field: o.field, cardId: o.cardId, opener: !!o.opener, ...(o.view ? { view: o.view } : {}) }; fetch("/api/test/retink-opened", { method: "POST", body: JSON.stringify(window.__retink) }); }, pick(o) { window.__pick = o; } };`;
const STANDIN_MENU = `window.TinkingMenu = { open() {}, close() {} };`;
const FRAME_PAGE = (hash: string) => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{margin:0;height:100%;background:#000}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body><iframe id="view" src="/app/${hash}"></iframe><script>window.__msgs=[];addEventListener("message",function(e){if(e.source===document.getElementById("view").contentWindow)window.__msgs.push({origin:e.origin,data:e.data})});</script></body></html>`;

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const u = new URL(req.url || "/", ORIGIN);
    const p = u.pathname;
    const send = (code: number, type: string, body: string | Buffer) => (res.writeHead(code, { "content-type": type, "cache-control": "no-store" }), res.end(body));
    const json = (v: unknown, code = 200) => send(code, "application/json", JSON.stringify(v));
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      if (/^\/@tink\/notes(\/[\w.:-]+)?$/.test(p)) return send(200, "text/html; charset=utf-8", fs.readFileSync(path.join(siteDir, "index.html")));
      if (p === "/app/" || p === "/app/sw.js" || p === "/app/chrome.js") return send(200, p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", fs.readFileSync(path.join(siteDir, p === "/app/" ? "index.html" : p.slice(5))));
      if (p === "/assets/retink.js") return send(200, "text/javascript", STANDIN_RETINK);
      // Paths (the service's CONTRACT section 30): the copy "r" lives in two more places; "a" went into three.
      // Section 43: "r" came from @ana's Tink t-9, which this reader may see (o), unless the test says otherwise.
      if (p === "/api/paths/marks") return json({ n: { r: 2, a: 3 }, o: state.srcOpen ? { r: "@ana/f-0a1b2c3d4e/t-9" } : {} });
      if (p.startsWith("/@ana/")) return send(200, "text/html; charset=utf-8", "<!DOCTYPE html><title>Ana</title><p id=ana>Ana's thought</p>");
      if (p === "/api/retink" && req.method === "POST") {
        state.retinked.push(JSON.parse(body));
        return json({ id: "rt-9", placed: { handle: "tink", field: "notes", cardId: "x1" } });
      }
      if (p === "/assets/menu.js") return send(200, "text/javascript", STANDIN_MENU);
      if (p === "/api/test/retink-opened") return state.retinkOpened.push(JSON.parse(body)), json({});
      // Where a re-tink began: a page of the service that keeps the Back trail.
      if (p === "/from") return send(200, "text/html; charset=utf-8", `<!DOCTYPE html><title>From</title><p id=from>From</p><script>sessionStorage.setItem("tinking:trail",JSON.stringify([{url:"/from"}]))</script>`);
      if (p === "/") return send(200, "text/html; charset=utf-8", "<!DOCTYPE html><title>Collective</title><p id=home>Home</p>");
      const view = /^\/@tink\/view-notes$/.exec(p);
      if (view) return send(200, "text/html; charset=utf-8", FRAME_PAGE(`#view=@tink/notes${u.searchParams.get("bar") === "0" ? "&bar=0" : ""}`));
      const del = /^\/api\/retink\/([\w-]+)$/.exec(p);
      if (del && req.method === "DELETE") {
        state.retinkDeleted.push(del[1]!);
        store.deleteCard("notes", "d");
        return json({ ok: true });
      }
      const pub = /^\/api\/f\/tink\/([a-z0-9-]+)$/.exec(p);
      if (pub && FIELDS[pub[1]!]) return json({ field: FIELDS[pub[1]!], by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" });
      if (p === "/api/f/tink/notes") return json({ field: { published: 1, name: "notes", title: "Notes", cards: NOTES.slice(0, 3), boxes: [], wires: [] }, by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" });
      if (p.endsWith(`/files/${PIC_ID}`)) return send(200, "image/png", PIC);
      if (p === "/api/fields") {
        if (!state.signedIn) return json({ error: "Sign in first." }, 401);
        return json({
          name: "tink",
          account: { name: "tink", email: null, plan: false, tinks: 9, limit: null, used: { fields: 2, bytes: 0 }, limits: null },
          fields: [
            { handle: "tink", field: "notes", title: "Notes", visibility: state.vis, role: "owner", tinks: 6, updatedAt: "2026-12-15T00:00:00Z", url: "/@tink/notes" },
            { handle: "tink", field: "f-1a2b3c4d5e", title: "Old moth name", visibility: "private", role: "owner", tinks: 2, updatedAt: "2026-12-14T00:00:00Z", url: "/@tink/f-1a2b3c4d5e" },
          ],
        });
      }
      if (p === "/api/me/thoughts") {
        return json({ thoughts: [
          { handle: "tink", field: "notes", visibility: state.vis, tinksCount: 6, face: { kind: "text", words: "Alpha note" } },
          { handle: "tink", field: "f-1a2b3c4d5e", visibility: "private", tinksCount: 2, face: { kind: "picture", words: "ascetic user interfaces", mediaUrl: `/api/live/tink/f-1a2b3c4d5e/files/${PIC_ID}` } },
        ] });
      }
      if (p === "/api/live/tink/notes/share") return json({ visibility: state.vis, public: state.vis === "public", popular: false, hidden: false, links: { view: null, edit: null }, members: [], maxMembers: 5, plan: true, url: `${ORIGIN}/@tink/notes` });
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
let phone = false;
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
async function js<T = unknown>(expression: string, contextId?: number): Promise<T> {
  const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) })) as { result?: { value?: T }; exceptionDetails?: { text?: string; exception?: { description?: string } } };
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
async function press(at: Pt): Promise<void> {
  if (phone) {
    const pt = { x: Math.round(at[0]), y: Math.round(at[1]), id: 0, radiusX: 8, radiusY: 8, force: 0.5 };
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt] });
    await sleep(50);
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(350);
    return;
  }
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  await sleep(250);
}
/** One drag: a finger moves at once (no long press), or the mouse. */
async function drag(from: Pt, to: Pt): Promise<void> {
  const steps = 8;
  if (phone) {
    const pt = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y), id: 0, radiusX: 8, radiusY: 8, force: 0.5 });
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(...from)] });
    await sleep(40);
    for (let i = 1; i <= steps; i++) {
      await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps)] });
      await sleep(16);
    }
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from[0], y: from[1] });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: from[0], y: from[1], button: "left", buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from[0] + ((to[0] - from[0]) * i) / steps, y: from[1] + ((to[1] - from[1]) * i) / steps, button: "left", buttons: 1 });
      await sleep(16);
    }
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to[0], y: to[1], button: "left", buttons: 0, clickCount: 1 });
  }
  await sleep(400);
}
async function key(k: string, code: string, vk: number, modifiers = 0): Promise<void> {
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(150);
}
async function spot(sel: string, text = ""): Promise<Pt> {
  const r = await js<{ at: Pt; top: boolean } | null>(`(() => {
    const t = ${JSON.stringify(text)};
    const el = t ? [...document.querySelectorAll(${JSON.stringify(sel)} + " button")].find((b) => b.textContent.trim() === t && b.getBoundingClientRect().width > 0) : document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    el.scrollIntoView({ block: "nearest" });
    const b = el.getBoundingClientRect();
    const at = [b.left + b.width / 2, b.top + b.height / 2];
    const hit = document.elementFromPoint(at[0], at[1]);
    return { at, top: !!hit && (hit === el || el.contains(hit)) };
  })()`);
  assert.ok(r, `no ${text || sel}`);
  assert.ok(r.top, `${text || sel} is covered or off screen: ${await js(`(() => { const e = document.elementFromPoint(${r.at[0]}, ${r.at[1]}); return e ? e.outerHTML.slice(0, 200) : "nothing"; })()`)}`);
  return r.at;
}
const card = (id: string) => `document.querySelector('.field-card[data-card-id="${id}"]')`;
const cardWith = (text: string) => `[...document.querySelectorAll(".field-card")].find((c) => c.textContent.includes(${JSON.stringify(text)}))`;
const middle = (el: string) => js<Pt>(`(() => { const r = ${el}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(24, r.height / 2)]; })()`);
const heading = () => js<string>(`document.querySelector("#btn-field span").textContent`);
const toast = () => js<string>(`document.getElementById("toast").textContent`);
// A row's name: its words, or its label where the words are short (the core row's "Deeper" is "Go deeper").
const MENU_ROWS = `[...document.querySelectorAll("body > .menu .menu-row")].map((e) => (e.closest(".menu-core") && e.getAttribute("aria-label")) || e.textContent.trim())`;
/** Every word a person can be shown or hear, searched for a file token, a hash-named file or a path. */
const RAW_WORDS = `(() => {
  const out = [], re = /\\[\\[file:|[0-9a-f]{10}-[\\w-]+\\.(png|gif|jpe?g)|assets\\//;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = w.nextNode()); ) if (!t.parentElement.closest("script,style") && re.test(t.nodeValue)) out.push(t.nodeValue.trim().slice(0, 90));
  for (const el of document.querySelectorAll("[aria-label],[title],[placeholder],[alt]"))
    for (const a of ["aria-label", "title", "placeholder", "alt"]) { const v = el.getAttribute(a); if (v && re.test(v)) out.push(a + ": " + v.slice(0, 90)); }
  return out;
})()`;
async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  await sleep(350);
  const { data } = (await send("Page.captureScreenshot", { format: "png" })) as { data: string };
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}
async function axe(within: string): Promise<Array<{ id: string; n: number }>> {
  if (!(await js("!!window.axe"))) await js(fs.readFileSync(AXE, "utf8") + ";0");
  return js(`axe.run(document.querySelector(${JSON.stringify(within)}), { resultTypes: ["violations"] }).then((r) => r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => ({ id: v.id, n: v.nodes.length })))`);
}

async function newPage(width: number, height: number, asPhone: boolean, theme = "dark"): Promise<void> {
  phone = asPhone;
  const old = pageTarget;
  const { targetId } = (await send("Target.createTarget", { url: "about:blank" }, "")) as { targetId: string };
  pageTarget = targetId;
  page = ((await send("Target.attachToTarget", { targetId, flatten: true }, "")) as { sessionId: string }).sessionId;
  await send("Page.enable");
  await send("Runtime.enable");
  if (old) await send("Target.closeTarget", { targetId: old }, "");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: asPhone ? 2 : 1, mobile: asPhone });
  await send("Emulation.setTouchEmulationEnabled", { enabled: asPhone, maxTouchPoints: asPhone ? 5 : 1 });
  await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("tinking:theme",${JSON.stringify(theme)})}catch(e){}window.__copied=[];if(navigator.clipboard)navigator.clipboard.writeText=(t)=>(window.__copied.push(t),Promise.resolve());` });
}
/** This browser's thoughts: moths (a picture anchor, once named "Old moth name"), then cities, which stays open. */
async function openBrowserThoughts(width: number, height: number, asPhone = false, theme = "dark"): Promise<void> {
  state.signedIn = false;
  await newPage(width, height, asPhone, theme);
  for (const slug of ["moths", "cities"]) {
    await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/${slug}` });
    await until(`document.querySelectorAll(".field-card").length === ${FIELDS[slug]!.cards.length} && !!${cardWith(slug === "moths" ? "Moths come" : "Cities that")}`, `the ${slug} thought`);
    await sleep(400);
  }
}
const fieldOf = () => js<string>(`new URL(location.href).searchParams.get("field")`);
/** A Tink's menu: a desk's right click on it, a phone's ⋯ over it. */
async function openTinkMenu(id: string): Promise<string[]> {
  const at = await middle(card(id));
  if (phone) {
    await press(at);
    await press(await spot("#phone-row button:last-child"));
  } else {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "right", buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 });
    await sleep(250);
  }
  await until(`!!document.querySelector("body > .menu .menu-row")`, `the menu of ${id}`);
  return js<string[]>(MENU_ROWS);
}
async function pick(row: string): Promise<void> {
  await js(`[...document.querySelectorAll("body > .menu .menu-row")].find((e) => ((e.closest(".menu-core") && e.getAttribute("aria-label")) || e.textContent.trim()) === ${JSON.stringify(row)}).click()`);
  await sleep(300);
}
const placingBar = () => js<{ text: string; buttons: string[]; box: number[] } | null>(`(() => { const b = document.getElementById("tk-placing"); if (!b) return null; const r = b.getBoundingClientRect(); return { text: b.querySelector("p").textContent, buttons: [...b.querySelectorAll("button")].map((x) => x.textContent), box: [r.left, r.top, r.right, r.bottom] }; })()`);
const selected = (id: string) => js<boolean>(`${card(id)}?.classList.contains("selected") || ${card(id)}?.classList.contains("is-selected")`);
const ringed = (id: string) => js<string>(`getComputedStyle(${card(id)}).outlineStyle + " " + getComputedStyle(${card(id)}).outlineWidth`);
const onScreen = (id: string) => js<boolean>(`(() => { const r = ${card(id)}.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`);

describe("R3 in the app", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-r3-"));
    const siteDir = path.join(tmp, "app");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    dataDir = path.join(tmp, "data");
    fs.mkdirSync(path.join(dataDir, "fields"), { recursive: true });
    fs.mkdirSync(path.join(dataDir, "assets"), { recursive: true });
    fs.writeFileSync(path.join(dataDir, "assets", PIC_ID), PIC);
    server = http.createServer(serve(siteDir));
    server.on("upgrade", (req, s) => (req.url?.startsWith("/api/live/tink/notes/socket") ? socket(req, s) : s.destroy()));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
    const busy = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then(() => true, () => false);
    assert.equal(busy, false, `port ${CDP_PORT} is taken by another browser: set R3_PORT`);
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

  /** The cloud thought, fresh each time (its six Tinks), at `path`. */
  async function openCloud(width: number, height: number, at: string, { asPhone = false, theme = "dark", from = "" } = {}): Promise<void> {
    fs.writeFileSync(path.join(dataDir, "fields/notes.field.json"), JSON.stringify({ name: "notes", title: "Notes", cards: NOTES, boxes: [], wires: [] }));
    store = new FieldStore(dataDir);
    state.signedIn = true;
    await newPage(width, height, asPhone, theme);
    if (from) {
      await send("Page.navigate", { url: `${ORIGIN}${from}` });
      await until(`!!document.getElementById("from")`, "the page it began on");
    }
    await send("Page.navigate", { url: `${ORIGIN}${at}` });
    await until(`document.querySelectorAll(".field-card").length === ${NOTES.length}`, "the cloud thought");
    await sleep(500);
  }

  it("1. thoughts by their faces: the top bar, the thought menu (no Rename) and Search; old titles only search", async () => {
    for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true], [320, 640, true]] as const) {
      for (const theme of ["dark", "light"]) {
        await openBrowserThoughts(w, h, asPhone, theme);
        assert.equal(await heading(), "Cities that remember", "the anchor's face, not the title Cities");
        await press(await spot("#btn-field"));
        await until(`[...document.querySelectorAll("body > .menu .tk-face-w")].some((e) => e.textContent === "ascetic user interfaces")`, "the faces in the menu");
        const rows = await js<string[]>(MENU_ROWS);
        assert.ok(rows.includes("Cities that remember") && rows.includes("ascetic user interfaces"), `faces: ${rows}`);
        assert.equal(rows.some((r) => /^(Old moth name|Cities|moths|cities|Rename)$/.test(r)), false, `no title, id or Rename: ${rows}`);
        assert.equal(await js(`!!document.querySelector("body > .menu .menu-row img.tk-face-p")`), true, "the picture's small copy");
        assert.match(await js<string>(`[...document.querySelectorAll("body > .menu .menu-row")].find((r) => r.textContent.includes("ascetic")).getAttribute("aria-label")`), /^Picture: ascetic user interfaces, 2 Tinks$/);
        assert.deepEqual(await js(RAW_WORDS), [], "no file token, hash or path");
        await shot(`menu-${w}-${theme}`);
        if (AXE && theme === "dark") assert.deepEqual(await axe("body > .menu"), [], `the menu (${w})`);
        // The picture thought opens by its face; its heading is its face, with the small copy.
        await js(`[...document.querySelectorAll("body > .menu .menu-row")].find((r) => r.textContent.includes("ascetic")).click()`);
        await until(`document.querySelector("#btn-field span").textContent === "ascetic user interfaces"`, "the picture heading");
        assert.equal(await js(`!!document.querySelector("#btn-field img.tk-face-p")`), true, "the heading shows the picture");
        assert.deepEqual(await js(RAW_WORDS), [], "no file token on the board either (alt text)");
        await shot(`picture-heading-${w}-${theme}`);
      }
    }
    // Search: an old title still finds its thought, shown by its face.
    await openBrowserThoughts(1280, 800);
    await press(await spot("#search-input"));
    await send("Input.insertText", { text: "old moth" });
    await until(`[...document.querySelectorAll(".palette-row")].some((r) => r.textContent.includes("ascetic user interfaces"))`, "the old title finds the face");
    assert.equal(await js(`[...document.querySelectorAll(".palette-row")].some((r) => r.textContent.includes("Old moth name"))`), false, "the title is not shown");
    await shot("search-old-title");
    assert.deepEqual(errors, [], "no page errors");
  });

  it("2. New thought asks no name and opens with the cursor in its first Tink", async () => {
    for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true]] as const) {
      await openBrowserThoughts(w, h, asPhone);
      await press(await spot("#btn-field"));
      await until(`!!document.querySelector("body > .menu .menu-row")`, "the menu");
      await pick("New thought");
      await until(`/^f-[0-9a-f]{10}$/.test(new URL(location.href).searchParams.get("field") || "")`, "the new thought's f- id");
      assert.equal(await js(`!!document.querySelector("dialog[open]")`), false, "nothing is asked");
      await until(`document.activeElement && document.activeElement.tagName === "TEXTAREA"`, "the cursor in the first Tink");
      assert.equal(await js(`document.querySelectorAll(".field-card").length`), 0);
      assert.equal(await heading(), "Empty thought");
      await shot(`new-thought-${w}`);
      await send("Input.insertText", { text: "First words" });
      await key("Enter", "Enter", 13, process.platform === "darwin" ? 4 : 2);
      await until(`document.querySelector("#btn-field span").textContent === "First words"`, "its face is its first words");
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("3. Re-tink… into another of this browser's thoughts: picked by face, placed, selected, ringed; Undo, then Done", async () => {
    for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true], [320, 640, true]] as const) {
      await openBrowserThoughts(w, h, asPhone);
      const cities = await fieldOf();
      const rows = await openTinkMenu("c2");
      assert.ok(rows.includes("Re-tink") && rows.includes("Copy link"), `${rows}`);
      assert.equal(rows.some((r) => /Copy to another|Fork|Pull|Git/.test(r)), false, `${rows}`);
      await pick("Re-tink");
      await until(`[...document.querySelectorAll("dialog[open] .tk-face-w")].some((e) => e.textContent === "ascetic user interfaces")`, "the thoughts by face");
      assert.equal(await js(`document.querySelector("dialog[open] .dialog-head span").textContent`), "Re-tink into which thought?");
      assert.equal(await js(`[...document.querySelectorAll("dialog[open] .tk-face-w")].some((e) => e.textContent === "Cities that remember")`), false, "not the thought it is in");
      await shot(`retink-picker-${w}`);
      if (AXE && !asPhone) assert.deepEqual(await axe("dialog[open]"), [], "the picker");
      await js(`[...document.querySelectorAll("dialog[open] .menu-row")].find((r) => r.textContent.includes("ascetic")).click()`);
      await until(`!!document.getElementById("tk-placing")`, "the placing bar");
      assert.notEqual(await fieldOf(), cities, "the thought it went into is open");
      const bar = (await placingBar())!;
      assert.equal(bar.text, "⇄Re-tinked here. Drag it where it belongs.");
      assert.deepEqual(bar.buttons, ["Undo", "Done"]);
      assert.ok(bar.box[0]! >= 0 && bar.box[2]! <= w && bar.box[3]! <= h, `the bar is on screen (${bar.box})`);
      const copy = await js<string>(`${cardWith("bus stops as memory")}.dataset.cardId`);
      assert.ok(await onScreen(copy), "the copy is where it can be seen");
      assert.ok(await selected(copy), "and selected");
      assert.match(await ringed(copy), /^solid 2px$/, "with the ring");
      await shot(`placing-${w}`);
      // Undo: the copy goes, and Back is where it began.
      await press(await spot("#tk-placing", "Undo"));
      await until(`new URL(location.href).searchParams.get("field") === ${JSON.stringify(cities)} && !document.getElementById("tk-placing")`, "back in cities");
      await until(`!!${cardWith("bus stops as memory")}`, "the cities thought");
      await sleep(300);
      // Again, then Done keeps it.
      await openTinkMenu("c2");
      await pick("Re-tink");
      await until(`[...document.querySelectorAll("dialog[open] .menu-row")].some((r) => r.textContent.includes("ascetic"))`, "the picker again");
      await js(`[...document.querySelectorAll("dialog[open] .menu-row")].find((r) => r.textContent.includes("ascetic")).click()`);
      await until(`!!document.getElementById("tk-placing")`, "the placing bar again");
      await press(await spot("#tk-placing", "Done"));
      assert.equal(await js(`!!document.getElementById("tk-placing")`), false, "Done closes the bar");
      assert.equal(await js(`!!${cardWith("bus stops as memory")}`), true, "and keeps the copy");
      assert.equal(await js(`document.querySelectorAll(".field-card").length`), 3, "moths' two and the copy");
      // The copy that went away with Undo is gone from moths for good.
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("4. Re-tink here (P): one of your Tinks lands here; one drag moves it, the arrows too; Escape is Done", async () => {
    for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true]] as const) {
      await openBrowserThoughts(w, h, asPhone);
      if (asPhone) {
        await press(await spot("#phone-dock", "Create"));
        await press(await spot("#phone-types", "Re-tink"));
      } else {
        await js(`document.activeElement && document.activeElement.blur()`);
        await send("Input.dispatchKeyEvent", { type: "keyDown", key: "p", code: "KeyP", windowsVirtualKeyCode: 80, text: "p" });
        await send("Input.dispatchKeyEvent", { type: "keyUp", key: "p", code: "KeyP", windowsVirtualKeyCode: 80 });
      }
      await until(`document.querySelector("dialog[open] .dialog-head span")?.textContent === "Re-tink a Tink here"`, "Re-tink a Tink here");
      if (asPhone) await press(await spot("dialog[open] input"));
      await send("Input.insertText", { text: "moths come" });
      await until(`[...document.querySelectorAll("dialog[open] .menu-row")].some((r) => r.textContent.includes("Moths come to the light"))`, "the Tink found");
      assert.match(await js<string>(`document.querySelector("dialog[open] .menu-row").textContent`), /Moths come to the light.*ascetic user interfaces/);
      await shot(`retink-here-${w}`);
      await js(`document.querySelector("dialog[open] .menu-row").click()`);
      await until(`!!document.getElementById("tk-placing") && !!${cardWith("Moths come")}`, "placed here");
      const id = await js<string>(`${cardWith("Moths come")}.dataset.cardId`);
      assert.ok(await selected(id), "selected");
      assert.ok(await onScreen(id), "on screen");
      // One drag moves it (no long press on a phone).
      const before = await js<number[]>(`(() => { const r = ${card(id)}.getBoundingClientRect(); return [r.left, r.top]; })()`);
      const at = await middle(card(id));
      await drag(at, [at[0] - 60, at[1] + 50]);
      const after = await js<number[]>(`(() => { const r = ${card(id)}.getBoundingClientRect(); return [r.left, r.top]; })()`);
      assert.ok(Math.abs(after[0]! - before[0]! + 60) < 8 && Math.abs(after[1]! - before[1]! - 50) < 8, `moved by the drag: ${before} → ${after}`);
      assert.equal(await js(`!!document.getElementById("tk-placing")`), true, "the bar stays while it is moved");
      // The arrows: 8 px, Shift 40 px (in the Field's own units).
      const x0 = await js<number>(`${card(id)}.offsetLeft`);
      await js(`document.querySelector("#tk-placing .btn.primary").focus()`);
      await key("ArrowRight", "ArrowRight", 39);
      await key("ArrowRight", "ArrowRight", 39, 8);
      await until(`${card(id)}.offsetLeft === ${x0 + 48}`, "moved 8 then 40");
      await key("Escape", "Escape", 27);
      assert.equal(await js(`!!document.getElementById("tk-placing")`), false, "Escape is Done");
      assert.ok(await selected(id), "it stays selected where it is");
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("4b. a save that lands while a Tink is carried never puts it back: it stays where it is put down", async () => {
    await openBrowserThoughts(1280, 800);
    const n = await js<number>(`document.querySelectorAll(".field-card").length`);
    await openTinkMenu("c1");
    await pick("Duplicate");
    await until(`document.querySelectorAll(".field-card").length === ${n + 1}`, "the copy");
    const at = await middle(card("c3"));
    const left = () => js<number>(`${card("c3")}.getBoundingClientRect().left`);
    const was = await left();
    const mouse = (type: string, x: number, buttons: number) => send("Input.dispatchMouseEvent", { type, x, y: at[1], button: "left", buttons, clickCount: 1 });
    await mouse("mousePressed", at[0], 1);
    for (const d of [20, 40, 60]) await mouse("mouseMoved", at[0] + d, 1);
    // The whole thought comes back from the store mid-drag (an Undo of the copy), then the hand lets go.
    await key("z", "KeyZ", 90, 2);
    await until(`document.querySelectorAll(".field-card").length === ${n}`, "the copy undone");
    await mouse("mouseReleased", at[0] + 60, 0);
    await sleep(900);
    assert.ok(Math.abs((await left()) - was - 60) < 8, `put down where it was let go: ${was} → ${await left()}`);
  });

  it("4c. Re-tink here is a wall of faces (this computer): the newest first with nothing typed, its kinds, its words; the keyboard waits on a phone", async () => {
    for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true], [320, 640, true]] as const) {
      for (const theme of ["dark", "light"]) {
        await openBrowserThoughts(w, h, asPhone, theme);
        if (asPhone) {
          await press(await spot("#phone-dock", "Create"));
          await press(await spot("#phone-types", "Re-tink"));
        } else await key("p", "KeyP", 80);
        // cities (this thought, changed last), moths, and the hello thought this browser began with.
        const all = await until<number>(`document.querySelectorAll("dialog[open] .tk-wall .menu-row").length >= 5 && document.querySelectorAll("dialog[open] .tk-wall .menu-row").length`, "the wall, nothing typed");
        const rows = await js<string[]>(`[...document.querySelectorAll("dialog[open] .tk-wall .menu-row")].map((r) => r.textContent)`);
        assert.deepEqual(rows.slice(0, 3).map((r) => /In this thought$/.test(r)), [true, true, true], `this thought's Tinks first: ${rows}`);
        assert.ok(rows.some((r) => /^ascetic user interfaces/.test(r)), `the picture by its face: ${rows}`);
        assert.equal(await js(`!!document.querySelector("dialog[open] .tk-wall img.tk-face-p")`), true, "as it looks: the picture's small copy");
        assert.deepEqual(await js(`[...document.querySelectorAll("dialog[open] .tk-kinds button")].map((b) => b.textContent)`), ["All", "Words", "Pictures"], "only the kinds there are");
        if (asPhone) assert.equal(await js(`document.activeElement === document.querySelector("dialog[open] input")`), false, "no keyboard by itself");
        else assert.equal(await js(`document.activeElement === document.querySelector("dialog[open] input")`), true, "with a mouse: the words go straight in");
        assert.deepEqual(await js(RAW_WORDS), [], "no file token, hash or path");
        await shot(`retink-wall-${w}-${theme}`);
        await press(await spot("dialog[open] .tk-kinds", "Pictures"));
        assert.deepEqual(await js(`[...document.querySelectorAll("dialog[open] .tk-wall .menu-row")].map((r) => r.querySelector(".tk-face-w").textContent)`), ["ascetic user interfaces"]);
        await press(await spot("dialog[open] .tk-kinds", "All"));
        await press(await spot("dialog[open] input"));
        await send("Input.insertText", { text: "photo" });
        await until(`[...document.querySelectorAll("dialog[open] .tk-wall .menu-row")].map((r) => r.querySelector(".tk-face-w").textContent).join() === "ascetic user interfaces"`, "“photo” finds the picture");
        await send("Input.insertText", { text: "s of nothing" });
        await until(`document.querySelector("dialog[open] .menu-empty")?.textContent === "Nothing matches “photos of nothing”."`, "nothing found, said");
        await press(await spot("dialog[open] .tk-wall .menu-row"));
        assert.equal(await js(`document.querySelectorAll("dialog[open] .tk-wall .menu-row").length`), all, "the way out: all again");
        if (w === 1280 && theme === "dark") {
          // The words, then a tap: it lands here.
          await send("Input.insertText", { text: "bus stops" });
          await until(`document.querySelectorAll("dialog[open] .tk-wall .menu-row").length === 1`, "found by its words");
          await key("ArrowDown", "ArrowDown", 40);
          assert.match(await js<string>(`document.activeElement.textContent`), /^bus stops as memory/, "the arrows reach the faces");
          await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
          await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
          await until(`!!document.getElementById("tk-placing") && document.querySelectorAll(".field-card").length === 4`, "placed here");
          await key("Escape", "Escape", 27);
        } else await key("Escape", "Escape", 27);
      }
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("4d. on tinking.app, Re-tink here is the service's wall: asked for at once; a pick lands here in the placing state; a pasted link is read by the page's reader", async () => {
    for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true]] as const) {
      await openCloud(w, h, "/@tink/notes", { asPhone });
      await js(`window.__pick = null`);
      if (asPhone) {
        await press(await spot("#phone-dock", "Create"));
        await press(await spot("#phone-types", "Re-tink"));
      } else {
        await js(`document.activeElement && document.activeElement.blur()`);
        await key("p", "KeyP", 80);
      }
      await until(`!!window.__pick`, "the service's wall");
      assert.equal(await js(`!!document.querySelector("dialog[open]")`), false, "no picker of the page's own");
      assert.deepEqual(await js(`[window.__pick.handle, window.__pick.field, typeof window.__pick.pick]`), ["tink", "notes", "function"]);
      assert.deepEqual(await js(`window.__pick.parse("https://tinking.app/@ana/f-0a1b2c3d4e/t-9")`), { url: "https://tinking.app/@ana/f-0a1b2c3d4e/t-9", h: "ana", f: "f-0a1b2c3d4e", c: "t-9" });
      // A Tink of this thought: a copy lands here, placed.
      await js(`window.__pick.pick({ handle: "tink", field: "notes", cardId: "c" })`);
      await until(`!!document.getElementById("tk-placing") && [...document.querySelectorAll(".field-card")].filter((c) => c.textContent.includes("Gamma note")).length === 2`, "the copy, placed");
      await key("Escape", "Escape", 27);
      // Someone else's: the service is asked to re-tink it here.
      state.retinked = [];
      await js(`window.__pick.pick({ handle: "ana", field: "f-0a1b2c3d4e", cardId: "t-9" })`);
      for (let i = 0; i < 40 && !state.retinked.length; i++) await sleep(100);
      assert.deepEqual(state.retinked, [{ from: { handle: "ana", field: "f-0a1b2c3d4e", cardId: "t-9" }, to: { kind: "thought", handle: "tink", field: "notes" } }]);
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("4e. Open on a re-tinked Tink goes into the thought it came from, on that Tink, as a deep Tink's Open; Back comes here; none when it may not be seen", async () => {
    // At 1280: the Tink's own Open, and the ⋯ menu's.
    await openCloud(1280, 800, "/@tink/notes", { from: "/from" });
    await until(`!!${card("r")}.querySelector("[data-source-open]")`, "Open on the re-tinked Tink");
    assert.equal(await js(`!!${card("c")}.querySelector("[data-source-open], .deep-open")`), false, "not on a Tink that came from nowhere");
    assert.equal(await js(`${card("r")}.querySelector("[data-source-open]").getAttribute("aria-label")`), "Open where it came from");
    assert.equal(await js(`${card("r")}.querySelector(".fw-prov-chip").textContent`), "Re-tinked from @ana · 2 more", "the chip stays");
    await shot("source-open-1280");
    const rows = await openTinkMenu("r");
    assert.ok(rows.includes("Go deeper"), `${rows}`);
    await pick("More ›");
    assert.ok((await js<string[]>(MENU_ROWS)).includes("Open where it came from"), "Open where it came from, behind More ›");
    await key("Escape", "Escape", 27);
    // Moved somewhere first: Back must come to this spot, not to where the thought opens.
    await drag([1100, 700], [900, 560]);
    const where = () => js<number[]>(`(() => { const r = ${card("r")}.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })()`);
    const was = await where();
    await press(await spot(`.field-card[data-card-id="r"] [data-source-open]`));
    await until(`location.pathname === "/@ana/f-0a1b2c3d4e/t-9" && !!document.getElementById("ana")`, "the thought it came from, on its Tink");
    await js(`history.back()`);
    await until(`location.pathname === "/@tink/notes" && document.querySelectorAll(".field-card").length === ${NOTES.length}`, "Back: here again");
    await sleep(800);
    const now = await where();
    assert.ok(Math.abs(now[0]! - was[0]!) < 4 && Math.abs(now[1]! - was[1]!) < 4, `at the same spot: ${was} → ${now}`);
    // On a phone: the dock's Open, with the Tink selected (its own address flies to it).
    await openCloud(390, 844, "/@tink/notes/r", { asPhone: true });
    await until(`!!${card("r")}.querySelector("[data-source-open]") && ${card("r")}.classList.contains("selected")`, "the marks, the Tink selected");
    await shot("source-open-390");
    await press(await spot("#phone-row", "Open"));
    await until(`location.pathname === "/@ana/f-0a1b2c3d4e/t-9"`, "the dock's Open goes there");
    // Not to be seen (private, gone, held, blocked: the service says nothing): no Open anywhere.
    state.srcOpen = false;
    try {
      for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true]] as const) {
        await openCloud(w, h, "/@tink/notes/r", { asPhone });
        await until(`${card("r")}.querySelector(".fw-prov-chip")?.textContent === "Re-tinked from @ana · 2 more" && ${card("r")}.classList.contains("selected")`, "the marks");
        await sleep(300);
        assert.equal(await js(`!!${card("r")}.querySelector("[data-source-open]")`), false);
        if (asPhone) assert.equal(await js(`[...document.querySelectorAll("#phone-row button")].some((b) => b.textContent === "Open" && b.getBoundingClientRect().width > 0)`), false, "no Open in the dock");
        else assert.equal((await openTinkMenu("r")).includes("Open"), false, "no Open in the menu");
      }
    } finally {
      state.srcOpen = true;
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("4f. this computer: Open on a re-tinked Tink goes into the thought it came from, on that Tink; Back comes back to the same spot", async () => {
    await openBrowserThoughts(1280, 800);
    const cities = await fieldOf();
    await openTinkMenu("c2");
    await pick("Re-tink");
    await until(`[...document.querySelectorAll("dialog[open] .menu-row")].some((r) => r.textContent.includes("ascetic"))`, "the picker");
    await js(`[...document.querySelectorAll("dialog[open] .menu-row")].find((r) => r.textContent.includes("ascetic")).click()`);
    await until(`!!document.getElementById("tk-placing")`, "placed in moths");
    await press(await spot("#tk-placing", "Done"));
    const moths = await fieldOf();
    const copy = await js<string>(`${cardWith("bus stops as memory")}.dataset.cardId`);
    await until(`!!${card(copy)}.querySelector("[data-source-open]")`, "Open on the copy");
    await sleep(400);
    const where = () => js<number[]>(`(() => { const r = ${card(copy)}.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })()`);
    const was = await where();
    await press(await spot(`.field-card[data-card-id="${copy}"] [data-source-open]`));
    await until(`new URL(location.href).searchParams.get("field") === ${JSON.stringify(cities)} && ${card("c2")}?.classList.contains("selected")`, "cities, on the Tink it came from");
    await sleep(500);
    assert.ok(await onScreen("c2"), "in view");
    await js(`history.back()`);
    await until(`new URL(location.href).searchParams.get("field") === ${JSON.stringify(moths)} && !!${card(copy)}`, "Back comes back");
    await sleep(600);
    const now = await where();
    assert.ok(Math.abs(now[0]! - was[0]!) < 4 && Math.abs(now[1]! - was[1]!) < 4, `at the same spot: ${was} → ${now}`);
    assert.deepEqual(errors, [], "no page errors");
  });

  it("5. a link to one Tink: ?tink= flies to it and selects it; Copy link to this Tink copies it", async () => {
    await openBrowserThoughts(1280, 800);
    const cities = await fieldOf();
    await openTinkMenu("c3");
    await pick("Copy link");
    const link = await js<string>(`window.__copied.pop()`);
    assert.equal(new URL(link).searchParams.get("tink"), "c3");
    assert.equal(new URL(link).searchParams.get("field"), cities);
    assert.equal(await toast(), "Link to this Tink copied.");
    // Opened again, from far away: it is brought into view and selected.
    await send("Page.navigate", { url: `${ORIGIN}/` });
    await until(`!!document.getElementById("home")`, "away");
    await js(`localStorage.setItem("tinking:cam:" + ${JSON.stringify(cities)}, JSON.stringify({ x: -4000, y: -4000, zoom: 1 }))`);
    await send("Page.navigate", { url: link });
    await until(`!!${card("c3")} && ${card("c3")}.classList.contains("selected")`, "the Tink selected");
    await sleep(500);
    assert.ok(await onScreen("c3"), "and in view");
    assert.deepEqual(errors, [], "no page errors");
  });

  it("6. on tinking.app: ?placed=&retink= places the copy; Undo asks the service to undo it and goes Back", async () => {
    for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true], [320, 640, true]] as const) {
      for (const theme of ["dark", "light"]) {
        state.retinkDeleted = [];
        await openCloud(w, h, "/@tink/notes?placed=d&retink=rt-1", { asPhone, theme, from: "/from" });
        await until(`!!document.getElementById("tk-placing")`, "the placing bar");
        assert.equal(await js(`location.search`), "", "the address no longer places it (a reload does not)");
        await until(`(() => { const r = ${card("d")}.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })()`, "the camera eased to the copy, far off at first");
        assert.ok(await selected("d"));
        assert.equal(await js(`document.activeElement.textContent`), "Done", "the keyboard is on Done");
        await shot(`cloud-placing-${w}-${theme}`);
        if (AXE && theme === "dark") assert.deepEqual(await axe("#tk-placing"), [], `the bar (${w})`);
        if (w === 1280 && theme === "dark") {
          // Enter is Done (on Done, as on the board).
          await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
          await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
          await sleep(200);
          assert.equal(await js(`!!document.getElementById("tk-placing")`), false, "Enter is Done");
          continue;
        }
        await press(await spot("#tk-placing", "Undo"));
        await until(`!!document.getElementById("from")`, "Back to where the re-tink began");
        assert.deepEqual(state.retinkDeleted, ["rt-1"], "DELETE /api/retink/rt-1");
      }
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("7. on tinking.app: /@h/<thought>/<card> selects it; Copy link copies the Tink's link when one is selected; Re-tink… opens the sheet", async () => {
    await openCloud(1280, 800, "/@tink/notes/c");
    await until(`${card("c")}.classList.contains("selected")`, "the Tink the address names");
    await until(`!!document.querySelector("#cloud-status .cs-link")`, "Copy link");
    await press(await spot("#cloud-status .cs-link"));
    assert.equal(await js(`window.__copied.pop()`), `${ORIGIN}/@tink/notes/c`);
    assert.equal(await toast(), "Link copied. Only you can open it.");
    // Nothing selected: the thought's own address.
    await press([1200, 700]);
    await js(`document.activeElement && document.activeElement.blur()`);
    await key("Escape", "Escape", 27);
    await until(`!document.querySelector(".field-card.selected")`, "nothing selected");
    await press(await spot("#cloud-status .cs-link"));
    assert.equal(await js(`window.__copied.pop()`), `${ORIGIN}/@tink/notes`);
    // A Tink's ⋯: Re-tink… opens the service's sheet for that Tink.
    state.retinkOpened = [];
    await openTinkMenu("b");
    await pick("Re-tink");
    await until(`!!window.__retink`, "the sheet");
    assert.deepEqual(await js(`window.__retink`), { handle: "tink", field: "notes", cardId: "b", opener: true });
    await key("Escape", "Escape", 27);
    await openTinkMenu("b");
    await pick("Copy link");
    assert.equal(await js(`window.__copied.pop()`), `${ORIGIN}/@tink/notes/b`);
    assert.deepEqual(errors, [], "no page errors");
  });

  it("8. the chip on a copy reads Re-tinked from @name · n more and opens its paths; a Tink that went on says so; no file token or hash anywhere", async () => {
    await openCloud(1280, 800, "/@tink/notes");
    await until(`${card("a")}.querySelector(".fw-prov-chip")?.textContent === "Re-tinked into 3"`, "the marks");
    const chip = await js<string>(`${card("r")}.querySelector(".fw-prov-chip").textContent`);
    assert.equal(chip, "Re-tinked from @ana · 2 more");
    assert.deepEqual(await js(RAW_WORDS), [], "no file token, hash or path on the board");
    assert.equal(await js(`${card("p")}.querySelector("img").alt`), "ascetic user interfaces");
    await shot("chip");
    await js(`${card("r")}.querySelector(".fw-prov-chip").click()`);
    await until(`window.__retink?.view === "paths"`, "the paths");
    assert.deepEqual(await js(`window.__retink`), { handle: "tink", field: "notes", cardId: "r", opener: true, view: "paths" });
    // Go deeper's first Tink: a thought's anchor copied from its owner's own Tink says nothing of where it came from;
    // the same copy anywhere else still says it.
    await key("Escape", "Escape", 27);
    const own = { originHandle: "tink", originField: "older", originCardId: "x1", forkedFromHandle: "tink", forkedFromField: "older" };
    const sync = async (body: Record<string, unknown>, rev: number) => {
      const r = (await handlePageRequest(store, "app_sync", { field: "notes", ...body }, { dataDir })) as { structuredContent: unknown };
      for (const k of socks) tell(k, { t: "snap", rev, snapshot: r.structuredContent });
    };
    await sync({ action: "put_card", card: note("o1", 1000, 600, "Deeper, as its first Tink", { meta: { provenance: own } }) }, 91);
    await sync({ action: "put_card", card: note("o2", 1300, 600, "A copy of one's own Tink", { meta: { provenance: own } }) }, 92);
    await sync({ action: "set_anchor", cardId: "o1" }, 93);
    await until(`!!${card("o2")}?.querySelector(".fw-prov-chip") && ${card("o1")}?.classList.contains("is-anchor")`, "the own copies, one the anchor");
    assert.equal(await js(`${card("o2")}.querySelector(".fw-prov-chip").textContent`), "Re-tinked from @tink", "a copy of one's own elsewhere says so");
    assert.equal(await js(`!!${card("o1")}.querySelector(".fw-prov-chip")`), false, "the anchor copied from the owner's own (Go deeper): no Re-tinked from");
    await sync({ action: "set_anchor" }, 94);
    await sync({ action: "delete_card", cardId: "o1" }, 95);
    await sync({ action: "delete_card", cardId: "o2" }, 96);
    assert.deepEqual(errors, [], "no page errors");
  });

  it("9. the shared view with bar=0: no bar of its own, the walk pill, and the two messages; without it, as before", async () => {
    for (const [w, h, asPhone] of [[1280, 800, false], [390, 844, true], [320, 640, true]] as const) {
      await newPage(w, h, asPhone);
      await send("Page.navigate", { url: `${ORIGIN}/@tink/view-notes?bar=0` });
      await sleep(400);
      const frames = (await send("Page.getFrameTree")) as { frameTree: { childFrames?: Array<{ frame: { id: string } }> } };
      const frameId = frames.frameTree.childFrames![0]!.frame.id;
      const { executionContextId: ctx } = (await send("Page.createIsolatedWorld", { frameId, worldName: "test" })) as { executionContextId: number };
      const inFrame = <T>(e: string) => js<T>(e, ctx);
      const t0 = Date.now();
      while (!(await inFrame<boolean>(`document.querySelectorAll(".field-card").length === 3 && !!document.querySelector(".tk-count")`).catch(() => false))) {
        assert.ok(Date.now() - t0 < 15000, "the shared view");
        await sleep(100);
      }
      await sleep(400);
      const look = await inFrame<{ tl: boolean; bl: boolean; br: boolean; pill: string[]; box: number[]; title: boolean }>(`(() => {
        const seen = (id) => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0; };
        const tr = document.getElementById("pill-top-right"), r = tr.getBoundingClientRect();
        return { tl: seen("pill-top-left"), bl: seen("pill-bottom-left"), br: seen("pill-bottom-right"), pill: [...tr.querySelectorAll("button, .tk-count")].filter((e) => e.getBoundingClientRect().width).map((e) => e.textContent), box: [r.left, r.top, r.right, r.bottom], title: !!document.querySelector(".tk-title") && document.querySelector(".tk-title").getBoundingClientRect().width > 0 };
      })()`);
      assert.equal(look.tl, false, "no bar at the top");
      assert.equal(look.bl, false, "no notice at the bottom");
      assert.equal(look.br, false, "no zoom pill: only the walk (a pinch or the wheel still zooms)");
      assert.equal(look.title, false, "no second title");
      assert.ok(look.pill.length === 3 && look.pill[0] === "‹" && look.pill[2] === "›" && /^(3 Tinks|\d of 3)$/.test(look.pill[1]!), `only the walk: ${look.pill}`);
      assert.ok(look.box[3]! <= h && look.box[1]! > h / 2 && Math.abs((look.box[0]! + look.box[2]!) / 2 - w / 2) < 2, `at the bottom, in the middle (${look.box})`);
      await shot(`view-bare-${w}`);
      // A tap on a Tink: the page around is told, at its own origin only.
      // A Tink in sight that is not the current one; on a phone, which opens on the anchor centred and whole (audit of
      // 0.27.0) with none chosen, that anchor itself when no other is in sight.
      const [tap, at] = await inFrame<[string, Pt]>(`(() => {
        const cards = [...document.querySelectorAll(".field-card")];
        const cur = document.documentElement.dataset.tkCurrent;
        for (const c of [...cards.filter((c) => c.dataset.cardId !== cur), ...cards.filter((c) => c.dataset.cardId === cur)]) {
          const r = c.getBoundingClientRect(), p = [r.left + r.width / 2, r.top + 20];
          if (p[0] > 0 && p[0] < innerWidth && p[1] > 0 && p[1] < innerHeight * 0.6 && c.contains(document.elementFromPoint(p[0], p[1]))) return [c.dataset.cardId, p];
        }
        return null;
      })()`);
      await press(at);
      await until(`window.__msgs.some((m) => m.data && m.data.type === "tinking:select" && m.data.cardId === ${JSON.stringify(tap)})`, `tinking:select ${tap}`);
      assert.ok((await js<Array<{ origin: string }>>(`window.__msgs`)).every((m) => m.origin === ORIGIN), "from the frame's own origin");
      // The page asks for a Tink: the frame goes there and says so.
      await js(`document.getElementById("view").contentWindow.postMessage({ type: "tinking:goto", cardId: "c" }, "*")`);
      await until(`window.__msgs.some((m) => m.data.cardId === "c")`, "goto c, then select c");
      assert.equal(await inFrame(`document.documentElement.dataset.tkCurrent`), "c");
      // A message of another shape, or from elsewhere, is ignored.
      await js(`document.getElementById("view").contentWindow.postMessage({ type: "tinking:goto", cardId: 5 }, "*")`);
      await sleep(200);
      assert.equal(await inFrame(`document.documentElement.dataset.tkCurrent`), "c");
      await js(`document.getElementById("view").contentWindow.postMessage({ type: "tinking:goto", cardId: null }, "*")`);
      await until(`window.__msgs.some((m) => m.data.cardId === null)`, "none selected");
    }
    // Without bar=0: the bar as before (the title, the walk and its words), and no messages.
    await newPage(1280, 800, false);
    await send("Page.navigate", { url: `${ORIGIN}/@tink/view-notes` });
    await sleep(400);
    const frames = (await send("Page.getFrameTree")) as { frameTree: { childFrames?: Array<{ frame: { id: string } }> } };
    const { executionContextId: ctx } = (await send("Page.createIsolatedWorld", { frameId: frames.frameTree.childFrames![0]!.frame.id, worldName: "test2" })) as { executionContextId: number };
    const t0 = Date.now();
    while (!(await js<boolean>(`!!document.querySelector(".tk-title")`, ctx).catch(() => false))) {
      assert.ok(Date.now() - t0 < 15000, "the old bar");
      await sleep(100);
    }
    assert.match(await js<string>(`document.getElementById("pill-top-right").textContent`, ctx), /Walk through →.*Open in my Tinking.*Copy all 3 Tinks/);
    assert.deepEqual(await js(`window.__msgs.filter((m) => m.data && m.data.type === "tinking:select")`), []);
    assert.deepEqual(errors, [], "no page errors");
  });
});
