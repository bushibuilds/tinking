// A big thought of pictures on a phone (CONTRACT section 53): a wall of 110 picture Tinks, each one to three
// thousand px wide in the Field, read on a 390 by 844 screen at a density of 3, through real two-finger pinches
// (Input.dispatchTouchEvent). What an iPhone could not hold: a layer of its own for every Tink while the zoom
// changes, and every picture decoded at the width of its Tink in the Field. So, at every step:
//   - no Tink is asked to be a layer of its own;
//   - the pictures decoded on the page stay under the phone's budget (40 megapixels), whole and zoomed in;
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
const waiting = new Map<number, (m: Msg) => void>();
function send(method: string, params: Record<string, unknown> = {}, sessionId = page): Promise<Record<string, unknown>> {
  const id = ++n;
  return new Promise((resolve, reject) => {
    waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
type Held = { cards: number; tinkLayers: number; mpx: number; widest: number; zoom: number };
const HELD = `(() => {
  let px = 0, widest = 0;
  for (const i of document.images) if (i.complete && i.naturalWidth) { px += i.naturalWidth * i.naturalHeight; widest = Math.max(widest, i.naturalWidth); }
  const tinkLayers = [...document.querySelectorAll("#card-layer > *")].filter((e) => getComputedStyle(e).willChange.includes("transform")).length;
  const z = /scale\\(([-\\d.e]+)\\)/.exec(document.getElementById("world").style.transform);
  return { cards: document.querySelectorAll(".field-card").length, tinkLayers, mpx: px / 1e6, widest, zoom: z ? +z[1] : 0 };
})()`;
const held = () => inView<Held>(HELD);
function underBudget(h: Held, when: string): void {
  assert.equal(h.tinkLayers, 0, `${when}: ${h.tinkLayers} Tinks asked to be layers of their own`);
  assert.ok(h.mpx <= BUDGET_MPX, `${when}: ${h.mpx.toFixed(1)} megapixels of pictures decoded (budget ${BUDGET_MPX})`);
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
    assert.ok(all.widest <= 480, `the whole wall: a picture ${all.widest} px wide where ${Math.round(3000 * whole * 2)} show`);

    for (let k = 0; k < 3; k++) await pinch(60, 320, `pinch in ${k + 1}`);
    await sleep(1800);
    const close = await held();
    assert.ok(close.zoom > 0.5, `zoomed in: ${close.zoom}`);
    underBudget(close, "zoomed in, at rest");
    assert.ok(close.widest >= 960, `at rest the pictures on the screen grew to the size they show (widest ${close.widest})`);

    for (let k = 0; k < 3; k++) await pinch(320, 60, `pinch out ${k + 1}`);
    await sleep(1800);
    const out = await held();
    underBudget(out, "zoomed out again, at rest");
    assert.ok(out.widest <= 480, `zoomed out again: the pictures are small again (widest ${out.widest})`);

    assert.ok(asked.length >= N, `${asked.length} pictures asked for`);
    assert.deepEqual([...new Set(asked.filter((w) => !LADDER.map(String).includes(w)))], [], "every picture asked for at a rung of the ladder");

    // A tap on a picture opens it large: the whole file.
    const spot = await inView<Pt | null>(`(() => { for (const i of document.images) { const r = i.getBoundingClientRect(); if (r.width > 20 && r.left > 0 && r.top > 80 && r.right < innerWidth && r.bottom < innerHeight - 80) return [r.left + r.width / 2, r.top + r.height / 2]; } return null; })()`);
    assert.ok(spot, "a picture on the screen");
    await fingers("touchStart", [spot]);
    await sleep(60);
    await fingers("touchEnd", []);
    await sleep(500);
    const big = await inView<string>(`document.getElementById("lightbox-img")?.getAttribute("src") || ""`);
    assert.match(big, /\/api\/f\/tink\/wall\/files\/[^?]+$/, "the lightbox has the whole file");
  });
});
