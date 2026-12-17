// Pasting a Tink link is a re-tink (the service's CONTRACT section 39), in a real (headless) browser, and a Tinking
// link drawn as the face of what it points at. A tiny server plays the service: the site build's page at /@tink/notes
// (a cloud thought over a socket answered by the app's own engine), POST /api/retink (a copy put in the thought and
// pushed to the page, as the object does), GET /api/retink (the face Re-tink's sheet shows), DELETE /api/retink/:id.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// PASTE_PORT moves the server (the browser's port is one above). PASTE_SHOTS=<dir> keeps screenshots.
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
import { handlePageRequest } from "../src/engine/page-requests.js";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.PASTE_PORT) || 7986;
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
const SHOTS = process.env.PASTE_SHOTS || "";
const AXE = "";

const note = (id: string, x: number, y: number, text: string, extra: Record<string, unknown> = {}) => ({ id, x, y, w: 240, h: 90, text, color: "paper", boxId: null, createdAt: "2026-12-01T00:00:00.000Z", ...extra });
const NOTES = [note("a", 0, 0, "Alpha note"), note("b", 320, 0, "Beta note"), note("d", 0, 170, "A door", { meta: { deep: "f-0deep0000" } })];
// What the service may show: ann's public Tink m1 (its anchor too). Anything else (private, gone) is one 404.
const FACES: Record<string, { face: Record<string, unknown>; tinksCount: number; text: string }> = {
  "ann/f-moths/m1": { face: { kind: "text", words: "Moths come to the light", textStyle: { font: "serif" } }, tinksCount: 2, text: "Moths come to the light" },
  "ann/f-moths/": { face: { kind: "text", words: "Moths come to the light" }, tinksCount: 2, text: "Moths come to the light" },
  "ann/f-moths/m2": { face: { kind: "text", words: "but why the porch light" }, tinksCount: 2, text: "but why the porch light" },
};
const state = { posts: [] as Array<Record<string, unknown>>, deleted: [] as string[], made: new Map<string, string>(), rev: 1, slow: 0 };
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
  if (m.t === "hi") return void tell(s, { t: "hi", rev: state.rev, role: "owner", public: false, visibility: "private" });
  if (m.t !== "req") return;
  try {
    const result = await handlePageRequest(store, m.tool!, { ...m.body, field: "notes" }, { dataDir });
    tell(s, { t: "res", id: m.id, ok: true, result });
  } catch (e) {
    tell(s, { t: "res", id: m.id, ok: false, error: String(e instanceof Error ? e.message : e) });
  }
}
/** As the object does after a change made by the Worker: the page is sent the thought again. */
async function push(): Promise<void> {
  const r = (await handlePageRequest(store, "app_sync", { action: "get", field: "notes" }, { dataDir })) as { structuredContent: unknown };
  state.rev++;
  for (const s of socks) tell(s, { t: "snap", rev: state.rev, snapshot: r.structuredContent });
}

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const u = new URL(req.url || "/", ORIGIN);
    const p = u.pathname;
    const send = (code: number, type: string, body: string | Buffer) => (res.writeHead(code, { "content-type": type, "cache-control": "no-store" }), res.end(body));
    const json = (v: unknown, code = 200) => send(code, "application/json", JSON.stringify(v));
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", async () => {
      if (/^\/@tink\/notes$/.test(p)) return send(200, "text/html; charset=utf-8", fs.readFileSync(path.join(siteDir, "index.html")));
      if (p === "/app/" || p === "/app/sw.js" || p === "/app/chrome.js") return send(200, p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", fs.readFileSync(path.join(siteDir, p === "/app/" ? "index.html" : p.slice(5))));
      if (p === "/assets/menu.js") return send(200, "text/javascript", "window.TinkingMenu = { open() {}, close() {} };");
      if (p === "/api/retink" && req.method === "GET") {
        const f = FACES[`${u.searchParams.get("handle")}/${u.searchParams.get("field")}/${u.searchParams.get("cardId") ?? ""}`];
        return f ? json({ face: f.face, tinksCount: f.tinksCount }) : json({ error: "This Tink is no longer public." }, 404);
      }
      if (p === "/api/retink" && req.method === "POST") {
        const b = JSON.parse(body) as { from: { handle: string; field: string; cardId?: string }; to: { handle: string; field: string }; x?: number; y?: number };
        state.posts.push(b);
        if (state.slow) await new Promise((r) => setTimeout(r, state.slow));
        const f = FACES[`${b.from.handle}/${b.from.field}/${b.from.cardId ?? ""}`];
        if (!f) return json({ error: "This Tink is no longer public." }, 404);
        const made = store.putCard("notes", { text: f.text, x: b.x, y: b.y, author: "imported", meta: { provenance: { originHandle: b.from.handle, forkedFromHandle: b.from.handle } } } as never) as { id: string };
        const id = `rt-${state.posts.length}`;
        state.made.set(id, made.id);
        await push();
        return json({ id, kind: "place", url: `/@tink/notes?placed=${made.id}&retink=${id}`, placed: { handle: "tink", field: "notes", cardId: made.id } });
      }
      const del = /^\/api\/retink\/([\w-]+)$/.exec(p);
      if (del && req.method === "DELETE") {
        state.deleted.push(del[1]!);
        store.deleteCard("notes", state.made.get(del[1]!)!);
        await push();
        return json({ ok: true });
      }
      if (p === "/api/fields") return json({ name: "tink", account: { name: "tink", email: null, plan: false, tinks: 3, limit: null, used: { fields: 1, bytes: 0 }, limits: null }, fields: [] });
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
const MENU_ROWS = `[...document.querySelectorAll("body > .menu .menu-row")].map((e) => e.textContent.trim())`;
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

/** Pastes text where the page is (the Field, or the focused text field), as the system's paste does. */
const paste = (text: string, into = "window") => js(`(() => { const dt = new DataTransfer(); dt.setData("text/plain", ${JSON.stringify(text)}); (${into === "window" ? "window" : `document.querySelector(${JSON.stringify(into)})`}).dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
const texts = () => js<string[]>(`[...document.querySelectorAll(".field-card")].map((c) => c.textContent.trim())`);
const count = () => js<number>(`document.querySelectorAll(".field-card").length`);
const bar = () => js<string[] | null>(`(() => { const b = document.getElementById("tk-placing"); return b ? [...b.querySelectorAll("button")].map((x) => x.textContent) : null; })()`);
const LINK = `${ORIGIN}/@ann/f-moths/m1`;

describe("Pasting a Tink link", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-paste-"));
    const siteDir = path.join(tmp, "app");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    dataDir = path.join(tmp, "data");
    fs.mkdirSync(path.join(dataDir, "fields"), { recursive: true });
    fs.mkdirSync(path.join(dataDir, "assets"), { recursive: true });
    server = http.createServer(serve(siteDir));
    server.on("upgrade", (req, s) => (req.url?.startsWith("/api/live/tink/notes/socket") ? socket(req, s) : s.destroy()));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
    const busy = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then(() => true, () => false);
    assert.equal(busy, false, `port ${CDP_PORT} is taken by another browser: set PASTE_PORT`);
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

  async function openCloud(width: number, height: number, asPhone = false, theme = "dark"): Promise<void> {
    fs.writeFileSync(path.join(dataDir, "fields/notes.field.json"), JSON.stringify({ name: "notes", title: "Notes", cards: NOTES, boxes: [], wires: [] }));
    store = new FieldStore(dataDir);
    state.posts = [];
    state.deleted = [];
    await newPage(width, height, asPhone, theme);
    await send("Page.navigate", { url: `${ORIGIN}/@tink/notes` });
    await until(`document.querySelectorAll(".field-card").length === ${NOTES.length}`, "the cloud thought");
    await sleep(500);
  }

  it("1. a Tink's link pasted on the Field is a re-tink through POST /api/retink: a placeholder, the copy, Undo and Keep as a link", async () => {
    for (const [w, h, asPhone] of [[390, 844, true], [320, 640, true], [1280, 800, false]] as const) {
      await openCloud(w, h, asPhone);
      state.slow = 600;
      await paste(LINK);
      await until(`!!document.querySelector(".tk-ph")`, "the quiet placeholder");
      await shot(`placeholder-${w}`);
      state.slow = 0;
      await until(`document.querySelectorAll(".field-card").length === 4`, "the copy");
      await until(`!document.querySelector(".tk-ph") && !!document.getElementById("tk-placing")`, "the placing bar");
      assert.deepEqual(state.posts.map((b) => [b.from, b.to]), [[{ handle: "ann", field: "f-moths", cardId: "m1" }, { kind: "thought", handle: "tink", field: "notes" }]], "the one door, into this thought");
      assert.ok((await texts()).some((t) => t.includes("Moths come to the light")), "the Tink's words, not its address");
      assert.equal((await texts()).some((t) => t.includes("/@ann/")), false, "no plain link");
      assert.deepEqual(await bar(), ["Undo", "Keep as a link", "Done"]);
      await shot(`placed-${w}`);
      // Keep as a link: the copy goes (Undo's door) and the link stays, drawn as the Tink's face.
      await js(`[...document.querySelectorAll("#tk-placing button")].find((b) => b.textContent === "Keep as a link").click()`);
      await until(`!document.getElementById("tk-placing") && [...document.querySelectorAll(".field-card")].some((c) => c.querySelector(".tk-lf"))`, "the link, as a face");
      assert.deepEqual(state.deleted, ["rt-1"]);
      assert.equal(await count(), 4);
      assert.equal(await js(`document.querySelector(".tk-lf b").textContent`), "Moths come to the light");
      assert.equal(await js(`document.querySelector(".tk-lf small").textContent`), "@ann · 2 Tinks");
      assert.equal(await js(`getComputedStyle(document.querySelector(".tk-lf")).borderStyle`), "solid", "styled by the site's own sheet");
      await shot(`kept-link-${w}`);
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("2. Undo; several links at once; a thought's link brings its anchor", async () => {
    await openCloud(390, 844, true);
    await paste(`${LINK}\n${ORIGIN}/@ann/f-moths/m2 ${ORIGIN}/@ann/f-moths`);
    await until(`document.querySelectorAll(".field-card").length === 6 && !!document.getElementById("tk-placing")`, "three copies");
    assert.deepEqual(state.posts.map((b) => (b.from as { cardId?: string }).cardId ?? ""), ["m1", "m2", ""]);
    await js(`[...document.querySelectorAll("#tk-placing button")].find((b) => b.textContent === "Undo").click()`);
    await until(`document.querySelectorAll(".field-card").length === 3`, "all three undone");
    assert.deepEqual(state.deleted, ["rt-1", "rt-2", "rt-3"]);
    assert.equal(await js(`document.getElementById("toast").textContent`), "Re-tink undone");
    assert.deepEqual(errors, [], "no page errors");
  });

  it("3. edge cases: this thought, a thought inside it, gone or private, a profile, words being written, a new empty Tink", async () => {
    await openCloud(1280, 800);
    // This thought's own Tink, and the thought behind its door: already here, shown, nothing made.
    await paste(`${ORIGIN}/@tink/notes/b`);
    await until(`document.getElementById("toast").textContent === "That Tink is already in this thought."`, "already here");
    await paste(`${ORIGIN}/@tink/f-0deep0000`);
    await sleep(300);
    assert.equal(await count(), 3);
    assert.equal(state.posts.length, 0, "nothing asked of the service");
    // Gone, or private (one answer): it stays a link, with a plain line.
    await paste(`${ORIGIN}/@ann/f-secret/s1`);
    await until(`document.querySelectorAll(".field-card").length === 4`, "the link");
    assert.equal(await js(`document.getElementById("toast").textContent`), "It stays a link: it can't be re-tinked.");
    assert.ok((await texts()).includes(`${ORIGIN}/@ann/f-secret/s1`), "the plain link, no face");
    // A profile: a link card that says whose, never a re-tink (nothing selected: a link pasted on a selected Tink joins it).
    await press([1000, 600]);
    assert.equal(await js(`document.querySelectorAll(".field-card.selected").length`), 0);
    const before = state.posts.length;
    await paste(`${ORIGIN}/@ann`);
    await until(`[...document.querySelectorAll(".tk-lf b")].some((b) => b.textContent === "@ann")`, "the profile's card");
    assert.equal(state.posts.length, before, "a profile is not re-tinked");
    await shot("edges-1280");
    // In the middle of writing a Tink's words, the link stays words.
    await openCloud(1280, 800);
    await js(`document.getElementById("canvas-viewport").dispatchEvent(new MouseEvent("dblclick", { clientX: 1000, clientY: 600, bubbles: true }))`);
    await until(`document.activeElement && document.activeElement.id === "studio-textarea"`, "a new Tink being written");
    await js(`document.getElementById("studio-textarea").value = "read this "`);
    await paste(LINK, "#studio-textarea");
    await sleep(400);
    assert.equal(state.posts.length, 0, "words being written stay words");
    await js(`document.getElementById("studio-textarea").value = ""`);
    // A new, empty Tink given only the link: the re-tink, in its place.
    await paste(LINK, "#studio-textarea");
    await until(`document.querySelectorAll(".field-card").length === 4 && !!document.getElementById("tk-placing")`, "the re-tink from the new Tink");
    assert.equal(state.posts.length, 1);
    assert.equal(await js(`document.activeElement && document.activeElement.id === "studio-textarea"`), false, "the empty Tink is gone");
    assert.deepEqual(errors, [], "no page errors");
  });
});
