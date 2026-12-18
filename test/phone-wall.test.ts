// A big thought of pictures on a phone (CONTRACT section 53): a wall of 110 picture Tinks, each one to three
// thousand px wide in the Field, read on a 390 by 844 screen at a density of 3, through real two-finger pinches
// (Input.dispatchTouchEvent). What an iPhone could not hold: a layer of its own for every Tink while the zoom
// changes, and every picture decoded at the width of its Tink in the Field. So, at every step:
//   - no Tink is asked to be a layer of its own;
//   - the pictures decoded on the page stay under the phone's budget (40 megapixels), whole and zoomed in;
//   - in WebKit's model (a layer kept at its own size times the density, whatever the zoom) the layers are worth at most
//     six screens, pinching and panning, at every zoom;
//   - a picture still being made small (503, as a first visit finds them) is asked for again, never whole;
//   - fingers in any order (CONTRACT section 53, third round): fixed seeds of downs, moves, ups, cancels, fingers that
//     vanish with no up, a camera jump under them, the page hidden and back, a resize; after each, no Tink is still held,
//     nothing animates, the layers stay in budget, and a fresh pan and pinch move the camera. In the view and the app.
//   - every picture is asked for at a rung of the ladder, by the size it shows; at rest the ones on the screen
//     grow to the size they show, and zoomed out again they are small again; the lightbox opens the whole file.
// The pictures are made here at the width asked (the whole file is 2400 px wide), solid colour, so they are cheap.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// WALL_PORT moves the server (and the browser's debugging port, one above it).
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.WALL_PORT) || 7944;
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

const LADDER = [240, 480, 960, 1920];
const BUDGET_MPX = 40;
const BUDGET_SCREENS = 6;
const WHOLE = 2400;
const N = 110;
const COLS = 10;
const ids = Array.from({ length: N }, (_, i) => `${String(1000000000 + i * 7919).slice(0, 10)}-p${i}.png`);
const widths = ids.map((_, i) => 1400 + ((i * 397) % 1600));
const WALL = {
  published: 1,
  name: "wall",
  title: "Wall",
  cards: ids.map((assetId, i) => ({
    id: `p${i}`,
    x: (i % COLS) * 3400,
    y: Math.floor(i / COLS) * 2800,
    w: widths[i],
    h: Math.round(widths[i]! * 0.75),
    text: `[[file:assets/${assetId}]]`,
    color: "paper",
    boxId: null,
    meta: { attachments: [{ assetId, name: `p${i}.png`, mimeType: "image/png", sizeBytes: 1000, kind: "image" }] },
  })),
  boxes: [],
  wires: [],
};
const FIELD_W = COLS * 3400;

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
/** A solid PNG, w by three quarters of w. */
function png(w: number, rgb: number[]): Buffer {
  const h = Math.round(w * 0.75);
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
  const row = Buffer.alloc(w * 3 + 1);
  for (let x = 0; x < w; x++) row.set(rgb, 1 + x * 3);
  const raw = Buffer.alloc(row.length * h);
  for (let y = 0; y < h; y++) row.copy(raw, y * row.length);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}
const made = new Map<number, Buffer>();
const making = new Set<string>();
/** Every picture asked for: its ?w= (or "whole"). */
const asked: string[] = [];

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const u = new URL(req.url || "/", ORIGIN);
    const p = u.pathname;
    const send = (type: string, body: string | Buffer, cache = "no-store") => (res.writeHead(200, { "content-type": type, "cache-control": cache }), res.end(body));
    if (p === "/app/" || p === "/app/sw.js" || p === "/app/chrome.js") return send(p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", fs.readFileSync(path.join(siteDir, p === "/app/" ? "index.html" : p.slice(5))));
    // The link page: the shared view in a frame that fills the screen.
    if (p === "/@tink/wall") return send("text/html; charset=utf-8", `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body><iframe src="/app/#view=@tink/wall&bar=0"></iframe></body></html>`);
    if (p === "/api/f/tink/wall") return send("application/json", JSON.stringify({ field: WALL, by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" }));
    const f = /^\/api\/f\/tink\/wall\/files\/([^/]+)$/.exec(p);
    if (f && ids.includes(f[1]!)) {
      const w = u.searchParams.get("w");
      asked.push(w ?? "whole");
      // A first visit: the first ask for each small copy (from the app, &o=0) finds it still being made.
      const key = `${f[1]}@${w}`;
      if (u.searchParams.get("o") === "0" && !making.has(key)) {
        making.add(key);
        res.writeHead(503, { "content-type": "text/plain", "cache-control": "no-store", "retry-after": "2" });
        return res.end("being made");
      }
      const width = w && LADDER.includes(Number(w)) ? Number(w) : WHOLE;
      if (!made.has(width)) made.set(width, png(width, [200, 120, 80]));
      return send("image/png", made.get(width)!, "public, max-age=3600");
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
  };
}

// ---- The browser, over the DevTools protocol ----
type Msg = { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } };
let ws: WebSocket;
let n = 0;
let page = "";
const contexts = new Map<string, number>();
const waiting = new Map<number, (m: Msg) => void>();
function send(method: string, params: Record<string, unknown> = {}, sessionId = page): Promise<Record<string, unknown>> {
  const id = ++n;
  return new Promise((resolve, reject) => {
    waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function js<T>(expression: string): Promise<T> {
  const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as { result?: { value?: T }; exceptionDetails?: { text?: string; exception?: { description?: string } } };
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value as T;
}
/** An expression run inside the frame (the same origin): `window` and `document` are the frame's. */
async function inView<T>(expression: string): Promise<T> {
  const r = (await send("Runtime.evaluate", {
    expression: `((window, document) => (${expression}))(document.querySelector("iframe").contentWindow, document.querySelector("iframe").contentDocument)`,
    awaitPromise: true,
    returnByValue: true,
  })) as { result?: { value?: T }; exceptionDetails?: { text?: string; exception?: { description?: string } } };
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value as T;
}
type Pt = [number, number];
const fingers = (type: string, pts: Pt[]) => send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x: Math.round(x), y: Math.round(y), id, radiusX: 8, radiusY: 8, force: 0.5 })) });

/** What the page holds now. */
type Held = { cards: number; tinkLayers: number; mpx: number; widest: number; zoom: number; screens: number };
// The WebKit model (CONTRACT section 53): Safari keeps a layer at its OWN size times the density, whatever the zoom.
// Every element it would make a layer: the part of it on the screen, in its own coordinates, x dpr^2 x 4 bytes; plus the page.
const MODEL = `(() => {
  window.__layers = [];
  const d = devicePixelRatio, W = innerWidth, H = innerHeight;
  let bytes = W * H * d * d * 4;
  for (const el of document.querySelectorAll("body *")) {
    const c = getComputedStyle(el);
    if (c.display === "none") continue;
    const layer = /transform|opacity|filter/.test(c.willChange) || c.transform.startsWith("matrix3d") || (c.backdropFilter || "none") !== "none" || /^(VIDEO|IFRAME)$/.test(el.tagName) || c.position === "fixed" ||
      (/auto|scroll/.test(c.overflowY + c.overflowX) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) ||
      (el.getAnimations && el.getAnimations().some((a) => a.playState === "running"));
    if (!layer) continue;
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
    for (const x of [el, ...el.querySelectorAll("*")]) { const q = x.getBoundingClientRect(); if (q.width || q.height) { l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); } }
    const vw = Math.max(0, Math.min(r, W) - Math.max(l, 0)), vh = Math.max(0, Math.min(b, H) - Math.max(t, 0));
    let s = 1;
    for (let x = el; x; x = x.parentElement) { const m = getComputedStyle(x).transform; if (m !== "none") { const k = new DOMMatrix(m); s *= Math.hypot(k.a, k.b); } }
    bytes += (vw / s) * (vh / s) * d * d * 4;
    if (vw && vh) (window.__layers ||= []).push(el.tagName + "#" + el.id + "." + String(el.className.baseVal ?? el.className).slice(0, 30) + " " + ((vw / s) * (vh / s) / (W * H)).toFixed(2));
  }
  return bytes / (W * H * d * d * 4);
})()`;
const HELD = `(() => {
  let px = 0, widest = 0;
  for (const i of document.images) if (i.complete && i.naturalWidth) { px += i.naturalWidth * i.naturalHeight; widest = Math.max(widest, i.naturalWidth); }
  const tinkLayers = [...document.querySelectorAll("#card-layer > *")].filter((e) => getComputedStyle(e).willChange.includes("transform")).length;
  const z = /scale\\(([-\\d.e]+)\\)/.exec(document.getElementById("world").style.transform);
  return { cards: document.querySelectorAll(".field-card").length, tinkLayers, mpx: px / 1e6, widest, zoom: z ? +z[1] : 0, screens: ${MODEL} };
})()`;
const held = () => inView<Held>(HELD);
function underBudget(h: Held, when: string): void {
  assert.equal(h.tinkLayers, 0, `${when}: ${h.tinkLayers} Tinks asked to be layers of their own`);
  assert.ok(h.mpx <= BUDGET_MPX, `${when}: ${h.mpx.toFixed(1)} megapixels of pictures decoded (budget ${BUDGET_MPX})`);
  assert.ok(h.screens <= BUDGET_SCREENS, `${when}: layers worth ${h.screens.toFixed(1)} screens in WebKit's model (budget ${BUDGET_SCREENS})`);
}

/** One finger from a to b: a pan, with what the page held halfway. */
async function pan(a: Pt, b: Pt, when: string): Promise<void> {
  await fingers("touchStart", [a]);
  for (let i = 1; i <= 16; i++) {
    await fingers("touchMove", [[a[0] + ((b[0] - a[0]) * i) / 16, a[1] + ((b[1] - a[1]) * i) / 16]]);
    await sleep(20);
    if (i === 8) underBudget(await held(), `${when}, finger down`);
  }
  await fingers("touchEnd", []);
}

/** Two fingers about the middle of the screen, from d0 apart to d1; what the page held with them still down. */
async function pinch(d0: number, d1: number, when: string): Promise<void> {
  const at = (d: number): Pt[] => [[195 - d / 2, 420], [195 + d / 2, 420]];
  await fingers("touchStart", [at(d0)[0]!]);
  await sleep(30);
  await fingers("touchStart", at(d0));
  for (let i = 1; i <= 16; i++) {
    await fingers("touchMove", at(d0 + ((d1 - d0) * i) / 16));
    await sleep(20);
    if (i === 12) underBudget(await held(), `${when}, fingers down`);
  }
  await fingers("touchEnd", [at(d1)[0]!]);
  await sleep(30);
  await fingers("touchEnd", []);
}

// One fuzzed sequence (check false) or the check after it (check true), run inside the page that holds the Field.
// Synthetic pointer events, as the Field hears fingers; a synthetic pointer cannot be captured, so capture is a no-op.
const FUZZ = `async ([seed, check]) => {
  for (const k of ["setPointerCapture", "releasePointerCapture"]) Element.prototype[k] = function () {};
  let a = seed >>> 0;
  const R = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  const vp = document.getElementById("canvas-viewport");
  const ev = (type, p) => {
    const t = (p.target && p.target.isConnected ? p.target : document.elementFromPoint(p.x, p.y)) || vp;
    t.dispatchEvent(new PointerEvent(type, { pointerId: p.id, pointerType: "touch", isPrimary: !!p.primary, clientX: p.x, clientY: p.y, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1, bubbles: true, cancelable: true, composed: true }));
  };
  const cam = () => { const m = /translate(?:3d)?\\(([-\\d.e]+)px, ([-\\d.e]+)px[^)]*\\) scale\\(([-\\d.e]+)\\)/.exec(document.getElementById("world").style.transform); return { x: +m[1], y: +m[2], z: +m[3] }; };
  const spot = () => {
    const r = R();
    const els = r < 0.35 ? [...document.querySelectorAll(".field-card img")] : r < 0.65 ? [...document.querySelectorAll(".field-card")] : [];
    const vis = els.map((e) => e.getBoundingClientRect()).filter((b) => b.width > 3 && b.right > 0 && b.bottom > 0 && b.left < innerWidth && b.top < innerHeight);
    if (!vis.length) return { x: 10 + R() * (innerWidth - 20), y: 60 + R() * (innerHeight - 160) };
    const b = vis[Math.floor(R() * vis.length)];
    return { x: Math.max(1, b.left) + Math.min(b.width, innerWidth) * (0.2 + 0.6 * R()), y: Math.max(1, b.top) + Math.min(b.height, innerHeight) * (0.2 + 0.6 * R()) };
  };
  if (!check) {
    const down = [];
    let id = 10 + Math.floor(R() * 1000);
    for (let i = 0, n = 6 + Math.floor(R() * 14); i < n; i++) {
      const r = R();
      if ((r < 0.28 && down.length < 3) || !down.length) {
        const p = { ...spot(), id: id++, primary: down.length === 0 && R() < 0.9 };
        p.target = document.elementFromPoint(p.x, p.y);
        down.push(p);
        ev("pointerdown", p);
      } else if (r < 0.55) {
        const far = R() < 0.4;
        for (let s = 0; s < 3 + Math.floor(R() * 6); s++) {
          for (const p of down) { p.x += (R() - 0.5) * (far ? 80 : 12); p.y += (R() - 0.5) * (far ? 80 : 12); ev("pointermove", p); }
          await wait(8);
        }
      } else if (r < 0.7) ev("pointerup", down.splice(Math.floor(R() * down.length), 1)[0]);
      else if (r < 0.76) { const p = down.splice(Math.floor(R() * down.length), 1)[0]; ev("pointercancel", p); ev("lostpointercapture", p); }
      else if (r < 0.82) down.splice(Math.floor(R() * down.length), 1); // gone, and nothing said
      else if (r < 0.86) { const z = [0.02, 0.3, 0.47, 0.5, 0.84, 0.86, 0.99, 1.01, 1.6][Math.floor(R() * 9)]; window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: 100 - 12000 * z, y: 300 - 12000 * z, zoom: z } })); }
      else if (r < 0.9) {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("pagehide"));
        await wait(30);
        Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      } else if (r < 0.93) window.dispatchEvent(new Event("resize"));
      else await wait(150 + R() * 500);
      await wait(R() * 20);
    }
    // The browser's own word that no finger is down (what a real phone sends when the last one lifts)
    document.dispatchEvent(new TouchEvent("touchend", { bubbles: true }));
    await wait(450);
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    return { held: document.querySelectorAll(".tk-held, .tk-lift").length, vp: vp.className.replace(/\\b(flat|far)\\b/g, "").trim(), cards: document.getElementById("card-layer").className.replace(/\\b(flat|far)\\b/g, "").trim() };
  }
  const c0 = cam();
  const at = { x: innerWidth * 0.3, y: innerHeight * 0.45 };
  const p = { ...at, id: 5000 + seed, primary: true };
  ev("pointerdown", p);
  for (let i = 1; i <= 10; i++) { p.x = at.x + i * 12; p.y = at.y + i * 7; ev("pointermove", p); await wait(16); }
  ev("pointerup", p);
  await wait(250); await frames();
  const c1 = cam();
  const zin = c1.z < 1, d0 = zin ? 60 : 240, d1 = zin ? 240 : 60, mx = innerWidth / 2, my = innerHeight / 2;
  const f1 = { x: mx - d0 / 2, y: my, id: 6000 + seed, primary: true }, f2 = { x: mx + d0 / 2, y: my, id: 6001 + seed };
  ev("pointerdown", f1); ev("pointerdown", f2);
  for (let i = 1; i <= 10; i++) { const d = d0 + ((d1 - d0) * i) / 10; f1.x = mx - d / 2; f2.x = mx + d / 2; ev("pointermove", f1); ev("pointermove", f2); await wait(16); }
  ev("pointerup", f2); ev("pointerup", f1);
  await wait(250); await frames();
  const c2 = cam();
  return { panned: Math.hypot(c1.x - c0.x, c1.y - c0.y) > 30, pinched: Math.abs(Math.log(c2.z / c1.z)) > 0.25 };
}`;

/** The fuzzer in the page that holds the Field (in the view, the frame): seeds from..from+n, each followed by its check. */
async function fuzzFingers(where: "view" | "app", from: number, n: number): Promise<void> {
  let contextId: number | undefined;
  if (where === "view") {
    const tree = (await send("Page.getFrameTree")) as { frameTree: { childFrames?: Array<{ frame: { id: string } }> } };
    contextId = contexts.get(tree.frameTree.childFrames?.[0]?.frame.id ?? "");
    assert.ok(contextId, "the frame's script world");
  }
  const run = async (arg: [number, boolean]) => {
    const r = (await send("Runtime.evaluate", { expression: `(${FUZZ})(${JSON.stringify(arg)})`, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) })) as { result?: { value?: Record<string, unknown> }; exceptionDetails?: { text?: string; exception?: { description?: string } } };
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value;
  };
  for (let seed = from; seed < from + n; seed++) {
    const after = await run([seed, false]);
    assert.deepEqual(after, { held: 0, vp: "", cards: "" }, `seed ${seed} (${where}): a Tink still held or a mode left on after the fingers`);
    const h = where === "view" ? await held() : await js<Held>(HELD);
    if (h.screens > BUDGET_SCREENS) {
      const why = where === "view" ? await inView<string[]>("window.__layers") : await js<string[]>("window.__layers");
      assert.fail(`seed ${seed} (${where}): layers worth ${h.screens.toFixed(1)} screens: ${why.join(", ")} at zoom ${h.zoom}`);
    }
    const moved = await run([seed, true]);
    assert.deepEqual(moved, { panned: true, pinched: true }, `seed ${seed} (${where}): a fresh pan and pinch must move the camera`);
  }
}

describe("a wall of pictures on a phone, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  let browser: ChildProcess | null = null;
  let server: http.Server | null = null;
  let tmp = "";
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-wall-"));
    const siteDir = path.join(tmp, "app");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    server = http.createServer(serve(siteDir));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
    const busy = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then(() => true, () => false);
    assert.equal(busy, false, `port ${CDP_PORT} is taken by another browser: set WALL_PORT`);
    browser = spawn(BROWSER!, ["--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(tmp, "profile")}`, "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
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
      }
      // Each frame's own page script world, to run code there whatever the frame's policy says (eval is not allowed).
      if (m.method === "Runtime.executionContextCreated") {
        const c = (m.params as { context: { id: number; auxData?: { frameId?: string; isDefault?: boolean } } }).context;
        if (c.auxData?.isDefault && c.auxData.frameId) contexts.set(c.auxData.frameId, c.id);
      }
    };
    const { targetId } = (await send("Target.createTarget", { url: "about:blank" }, "")) as { targetId: string };
    page = ((await send("Target.attachToTarget", { targetId, flatten: true }, "")) as { sessionId: string }).sessionId;
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  });
  after(async () => {
    try {
      await send("Browser.close", {}, "");
    } catch {
      // already gone
    }
    if (browser && browser.exitCode === null) {
      await Promise.race([new Promise((r) => browser!.once("exit", r)), sleep(3000)]);
      if (browser.exitCode === null) browser.kill("SIGKILL");
    }
    server?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("pinched in and out, whole and close: no Tink is a layer of its own, and the pictures stay small enough to hold", async () => {
    await send("Page.navigate", { url: `${ORIGIN}/@tink/wall` });
    for (let i = 0; i < 150; i++) {
      if ((await inView<number>(`document.querySelectorAll(".field-card").length`).catch(() => 0)) === N) break;
      await sleep(100);
    }
    assert.equal((await held()).cards, N, "the whole wall is on the board");
    // The whole wall on the screen.
    const whole = 360 / FIELD_W;
    await inView(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: 15, y: 120, zoom: ${whole} } }))`);
    await sleep(1500);
    const all = await held();
    underBudget(all, "the whole wall");
    await pan([100, 300], [300, 600], "the whole wall, panned");
    assert.ok(all.widest <= 480, `the whole wall: a picture ${all.widest} px wide where ${Math.round(3000 * whole * 2)} show`);

    for (let k = 0; k < 3; k++) await pinch(60, 320, `pinch in ${k + 1}`);
    // Where the fingers came apart there may be only the gap between Tinks: a Tink in the middle, at that zoom.
    const z = (await held()).zoom;
    const c = WALL.cards[44]!;
    await inView(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: ${195} - ${c.x + c.w / 2} * ${z}, y: ${422} - ${c.y + c.h / 2} * ${z}, zoom: ${z} } }))`);
    await sleep(4000); // the rest pass, a first "being made", and the ask again
    const close = await held();
    assert.ok(close.zoom > 0.5, `zoomed in: ${close.zoom}`);
    assert.ok(close.widest >= 960, `at rest the pictures on the screen grew to the size they show (widest ${close.widest})`);
    underBudget(close, "zoomed in, at rest");
    await pan([300, 600], [80, 250], "zoomed in, panned");
    await sleep(600);

    for (let k = 0; k < 3; k++) await pinch(320, 60, `pinch out ${k + 1}`);
    await sleep(4000); // the rest pass, a first "being made", and the ask again
    const out = await held();
    underBudget(out, "zoomed out again, at rest");
    assert.ok(out.widest <= 480, `zoomed out again: the pictures are small again (widest ${out.widest})`);

    assert.ok(asked.length >= N, `${asked.length} pictures asked for`);
    assert.deepEqual([...new Set(asked.filter((w) => !LADDER.map(String).includes(w)))], [], "every picture asked for at a rung of the ladder, never whole");
    assert.ok(making.size >= N, "each picture was first found still being made");
    assert.equal(await inView<number>(`[...document.images].filter((i) => i.dataset.ps && !(i.complete && i.naturalWidth)).length`), 0, "and every one arrived when asked again");

    // A tap on a picture opens it large: the whole file.
    const spot = await inView<Pt | null>(`(() => { for (const i of document.images) { const r = i.getBoundingClientRect(); if (r.width > 20 && r.left > 0 && r.top > 80 && r.right < innerWidth && r.bottom < innerHeight - 80) return [r.left + r.width / 2, r.top + r.height / 2]; } return null; })()`);
    assert.ok(spot, "a picture on the screen");
    await fingers("touchStart", [spot]);
    await sleep(60);
    await fingers("touchEnd", []);
    await sleep(500);
    const big = await inView<string>(`document.getElementById("lightbox-img")?.getAttribute("src") || ""`);
    assert.match(big, /\/api\/f\/tink\/wall\/files\/[^?]+$/, "the lightbox has the whole file");
    // A finger that pans or pinches on it closes it too (nothing there moves, so it would feel stuck).
    await fingers("touchStart", [[200, 400]]);
    for (let i = 1; i <= 8; i++) (await fingers("touchMove", [[200 + i * 10, 400]]), await sleep(16));
    await fingers("touchEnd", []);
    await sleep(300);
    assert.equal(await inView<boolean>(`document.getElementById("lightbox-dialog").open`), false, "a pan on the lightbox closes it");
  });

  it("fingers in any order never leave the shared view stuck (fixed seeds)", async () => {
    await send("Page.navigate", { url: `${ORIGIN}/@tink/wall` });
    for (let i = 0; i < 150; i++) {
      if ((await inView<number>(`document.querySelectorAll(".field-card").length`).catch(() => 0)) === N) break;
      await sleep(100);
    }
    await sleep(1500);
    await fuzzFingers("view", 1, 40);
    // and real fingers still move it
    const c0 = await inView<string>(`document.getElementById("world").style.transform`);
    await pan([120, 400], [260, 520], "real fingers after the fuzz");
    await sleep(200);
    assert.notEqual(await inView<string>(`document.getElementById("world").style.transform`), c0);
  });

  it("fingers in any order never leave the app stuck (fixed seeds)", async () => {
    await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/wall` });
    for (let i = 0; i < 300; i++) {
      if ((await js<number>(`document.querySelectorAll(".field-card").length`).catch(() => 0)) > 20) break;
      await sleep(100);
    }
    await sleep(1500);
    await fuzzFingers("app", 101, 40);
  });
});
