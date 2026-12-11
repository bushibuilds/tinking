// A finger on a phone, in a real (headless) browser. Every touch is a real one, sent through the
// browser's own touch handling (Input.dispatchTouchEvent), never a pointer event made by a script:
// only real touches meet the browser's own scrolling, which is what most of this is about.
// A tiny server plays the site: the built page at /app/, a shared Field's link page at /@tink/<slug>
// (the frame on localhost against 127.0.0.1), and the published Field at /api/f/tink/<slug>.
// The app opens the test's Field through Make it yours (#import=), so every test starts the same.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// TOUCH_SITE_DIR=<folder> runs it against a site page built elsewhere (to see the old page fail).
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = 7970;
const CDP_PORT = 7971;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const VIEW_ORIGIN = `http://localhost:${PORT}`;
const BROWSER = [
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p));

const LONG = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of a long note.`).join("\n");
const TOUCH = {
  published: 1,
  name: "touch",
  title: "Touch",
  cards: [
    { id: "n1", x: 0, y: 0, w: 260, h: 90, text: "A short note\nwith two lines", color: "paper", boxId: null },
    { id: "t1", x: 0, y: 140, w: 260, h: 160, text: "/table\nitem,qty\napples,3\npears,5", color: "paper", boxId: null, status: "done", output: [{ item: "apples", qty: 3 }, { item: "pears", qty: 5 }] },
    { id: "k1", x: 0, y: 360, w: 260, h: 120, text: "Packing\n- [ ] Tent\n- [ ] Stove", color: "paper", boxId: null },
    { id: "n2", x: 0, y: 540, w: 260, h: 300, text: LONG, color: "paper", boxId: null },
  ],
  boxes: [],
  wires: [],
};
const FIELDS: Record<string, unknown> = { touch: TOUCH };

// What a fine pointer measured on the page before this work (1280x800, mouse): nothing may change.
const FINE_BEFORE = {
  topLeft: [10, 10, 628, 42],
  topRight: [958, 10, 312, 40],
  button: 30,
  checklist: [260, 106],
  checkbox: [15, 15],
  editor: [350, 227],
  swatch: [22, 22],
  save: 30,
};

// ---- The server ----
function linkPage(s: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>html,body{margin:0;height:100%}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head>
<body><iframe title="${s}" src="${VIEW_ORIGIN}/app/#view=@tink/${s}" sandbox="allow-scripts allow-same-origin allow-popups"></iframe></body></html>`;
}
function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const p = new URL(req.url || "/", ORIGIN).pathname;
    if (p === "/app/" || p === "/app/sw.js") {
      res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(siteDir, p.endsWith(".js") ? "sw.js" : "index.html")));
      return;
    }
    let m = /^\/api\/f\/tink\/([a-z0-9-]+)$/.exec(p);
    if (m && FIELDS[m[1]!]) {
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify({ field: FIELDS[m[1]!], by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" }));
      return;
    }
    m = /^\/@tink\/([a-z0-9-]+)$/.exec(p);
    if (m) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(linkPage(m[1]!));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
  };
}

// ---- The browser, over the DevTools protocol ----
type Msg = { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } };
let ws: WebSocket;
let n = 0;
const waiting = new Map<number, (m: Msg) => void>();
function send(method: string, params: Record<string, unknown> = {}, sessionId = page): Promise<Record<string, unknown>> {
  const id = ++n;
  return new Promise((resolve, reject) => {
    waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let browser: ChildProcess | null = null;
let tmp = "";
let server: http.Server | null = null;
let page = "";
let pageTarget = "";
/** The session of the shared view's frame (another origin, so another target). */
let frame = "";
const errors: string[] = [];

async function js<T = unknown>(expression: string, session = page): Promise<T> {
  const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, session)) as {
    result?: { value?: T };
    exceptionDetails?: { text?: string; exception?: { description?: string } };
  };
  if (r.exceptionDetails) throw new Error(`${expression.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result?.value as T;
}
async function until<T>(expression: string, what: string, session = () => page, ms = 15000): Promise<T> {
  const t0 = Date.now();
  let last: unknown = null;
  for (;;) {
    try {
      const s = session();
      if (s) {
        last = await js<T>(expression, s);
        if (last) return last as T;
      }
    } catch (e) {
      last = e;
    }
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what} (last: ${String(last)})`);
    await sleep(80);
  }
}

type Pt = [number, number];
const point = ([x, y]: Pt, id: number) => ({ x: Math.round(x), y: Math.round(y), id, radiusX: 8, radiusY: 8, force: 0.5 });
/** The fingers down now, in order; a finger left out of a touchEnd has lifted. */
const fingers = (type: string, pts: Pt[]) => send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(point) });
async function drag(from: Pt, to: Pt, { lift = true, steps = 16 } = {}): Promise<void> {
  await fingers("touchStart", [from]);
  for (let i = 1; i <= steps; i++) {
    await sleep(16);
    await fingers("touchMove", [[from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]]);
  }
  if (lift) await fingers("touchEnd", []);
  await sleep(120);
}
async function tap(at: Pt): Promise<void> {
  await fingers("touchStart", [at]);
  await sleep(50);
  await fingers("touchEnd", []);
  await sleep(350);
}
/** Two fingers from a0,b0 to a1,b1. The first lands a moment before the second. Both stay down unless lift. */
async function two(a0: Pt, b0: Pt, a1: Pt, b1: Pt, { lift = true, steps = 16 } = {}): Promise<void> {
  const at = (p: Pt, q: Pt, k: number): Pt => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  await fingers("touchStart", [a0]);
  await sleep(30);
  await fingers("touchStart", [a0, b0]);
  for (let i = 1; i <= steps; i++) {
    await sleep(20);
    await fingers("touchMove", [at(a0, a1, i / steps), at(b0, b1, i / steps)]);
  }
  if (lift) {
    await fingers("touchEnd", [a1]);
    await sleep(30);
    await fingers("touchEnd", []);
  }
  await sleep(200);
}
async function click(at: Pt): Promise<void> {
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  }
  await sleep(300);
}

/** The middle of an element, after scrolling its bar so it shows; fails when something else is on top. */
async function spot(selector: string, session = page): Promise<Pt> {
  const r = await js<{ at: Pt; top: boolean } | null>(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const b = el.getBoundingClientRect();
    const at = [b.left + b.width / 2, b.top + b.height / 2];
    const hit = document.elementFromPoint(at[0], at[1]);
    return { at, top: !!hit && (hit === el || el.contains(hit)) };
  })()`, session);
  assert.ok(r, `nothing at ${selector}`);
  assert.ok(r.top, `${selector} is covered or off screen`);
  return r.at;
}

/** A Tink's box on screen, found by its text. */
const RECT = (text: string) => `(() => { const c = [...document.querySelectorAll(".field-card")].find((c) => c.textContent.includes(${JSON.stringify(text)})); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, id: c.dataset.cardId }; })()`;
type Rect = { x: number; y: number; w: number; h: number; id: string };
const rect = (text: string, session = page) => js<Rect>(RECT(text), session);
/** Where a point in the Tink's text is: inside its first line of words. */
const textSpot = (text: string, session = page) =>
  js<Pt>(`(() => { const c = [...document.querySelectorAll(".field-card")].find((c) => c.textContent.includes(${JSON.stringify(text)})); const l = c.querySelector(".card-line"); const r = l.getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; })()`, session);
const CAMERA = `(() => { const m = /translate3d\\(([-\\d.e]+)px, ([-\\d.e]+)px[^)]*\\) scale\\(([-\\d.e]+)\\)/.exec(document.getElementById("world").style.transform); return { x: +m[1], y: +m[2], k: +m[3] }; })()`;
const camera = (session = page) => js<{ x: number; y: number; k: number }>(CAMERA, session);
async function setCamera(x: number, y: number, zoom: number, session = page): Promise<void> {
  await js(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: ${x}, y: ${y}, zoom: ${zoom} } }))`, session);
  await sleep(250);
}
const SELECTED = `document.querySelectorAll(".field-card.selected").length`;
const CANCELS = `(() => { if (!window.__cancels) { window.__cancels = 0; window.addEventListener("pointercancel", () => window.__cancels++, true); } return window.__cancels; })()`;

/** A new tab for each start: a browser's touch state never carries over from one test to the next. */
async function newTab(): Promise<void> {
  const old = pageTarget;
  const { targetId } = (await send("Target.createTarget", { url: "about:blank" }, "")) as { targetId: string };
  pageTarget = targetId;
  page = ((await send("Target.attachToTarget", { targetId, flatten: true }, "")) as { sessionId: string }).sessionId;
  frame = "";
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  if (old) await send("Target.closeTarget", { targetId: old }, "");
}
async function size(width: number, height: number, touch: boolean): Promise<void> {
  await newTab();
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: touch ? 2 : 1, mobile: touch });
  await send("Emulation.setTouchEmulationEnabled", { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
}
/** The app on its own Field, in a clean browser at this size. */
async function openApp(width: number, height: number, touch = true): Promise<void> {
  await size(width, height, touch);
  await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
  await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/touch` });
  await until(`document.querySelectorAll(".field-card").length === 4 && !!document.querySelector(".field-card .card-todo")`, "the test Field");
  await sleep(500);
  await js(CANCELS);
}
/** The shared view of the test Field, inside its link page. */
async function openView(width: number, height: number): Promise<void> {
  await size(width, height, true);
  frame = "";
  await send("Page.navigate", { url: `${ORIGIN}/@tink/touch` });
  await until(`document.querySelectorAll(".field-card").length === 4 && !!document.querySelector("#pill-top-right .tk-count")`, "the shared Field", () => frame);
  await sleep(900);
  await js(CANCELS, frame);
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(1)} against ${b.toFixed(1)}`);

describe("touch on a phone, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-touch-"));
    let siteDir = process.env.TOUCH_SITE_DIR || "";
    if (!siteDir) {
      siteDir = path.join(tmp, "app");
      const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
      assert.equal(built.status, 0, built.stderr);
    }
    server = http.createServer(serve(siteDir));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
    browser = spawn(BROWSER!, [
      "--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(tmp, "profile")}`, "--no-first-run",
      "--no-default-browser-check", "--window-size=1280,900", "about:blank",
    ], { stdio: "ignore" });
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
      if (m.method === "Target.attachedToTarget") {
        const info = m.params!.targetInfo as { type: string };
        const sid = m.params!.sessionId as string;
        if (info.type === "iframe") frame = sid;
        void send("Runtime.runIfWaitingForDebugger", {}, sid).catch(() => {});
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
    if (browser && browser.exitCode === null) {
      await Promise.race([new Promise((r) => browser!.once("exit", r)), sleep(3000)]);
      if (browser.exitCode === null) browser.kill("SIGKILL");
    }
    server?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("1. a finger on a short note's text moves the Tink with it, and the browser never takes the touch", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 1);
    const before = await rect("A short note");
    const from = await textSpot("A short note");
    await drag(from, [from[0], from[1] + 200]);
    const moved = await rect("A short note");
    near(moved.y - before.y, 200, 2, "the Tink moved down");
    near(moved.x, before.x, 2, "and not sideways");
    assert.equal(await js(CANCELS), 0, "no pointercancel");

    // In the shared view: the Tink follows the finger, then goes home.
    await openView(390, 844);
    await setCamera(40, 120, 1, frame);
    const home = await rect("A short note", frame);
    const at = await textSpot("A short note", frame);
    await drag(at, [at[0], at[1] + 200], { lift: false });
    const held = await rect("A short note", frame);
    await fingers("touchEnd", []);
    near(held.y - home.y, 200, 3, "the Tink followed the finger");
    await sleep(700);
    const back = await rect("A short note", frame);
    near(back.y, home.y, 2, "it went home");
    assert.equal(await js(CANCELS, frame), 0, "no pointercancel in the shared view");
  });

  it("2. a finger on a long note that overflows scrolls its text and leaves the Tink where it is", async () => {
    await openApp(390, 844);
    await setCamera(40, 150 - 540, 1);
    const before = await rect("Line 1 of a long note");
    const scroller = `[...document.querySelectorAll(".is-scrollable-text")].find((e) => e.textContent.includes("Line 1 of a long note"))`;
    assert.ok(await js(`(() => { const s = ${scroller}; return s.scrollHeight > s.clientHeight + 1; })()`), "the long note overflows");
    await drag([before.x + 100, before.y + 200], [before.x + 100, before.y + 60]);
    await sleep(400);
    const after = await rect("Line 1 of a long note");
    near(after.y, before.y, 1, "the Tink stayed");
    assert.ok((await js<number>(`${scroller}.scrollTop`)) > 40, "the text scrolled");
  });

  it("3. a finger on a table that does not overflow moves its Tink", async () => {
    await openApp(390, 844);
    await setCamera(40, 120 - 140, 1);
    const before = await rect("apples");
    const cell = await js<Pt>(`(() => { const td = [...document.querySelectorAll(".fw-table-scroll td")].find((d) => d.textContent.trim() === "apples"); const s = td.closest(".fw-table-scroll"); if (s.scrollHeight > s.clientHeight + 1 || s.scrollWidth > s.clientWidth + 1) return null; const r = td.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    assert.ok(cell, "a table that does not overflow");
    await drag(cell, [cell[0], cell[1] + 200]);
    const after = await rect("apples");
    near(after.y - before.y, 200, 2, "the table's Tink moved");
    assert.equal(await js(CANCELS), 0, "no pointercancel");
  });

  it("4. when the browser cancels a move, the Tink goes back, nothing is saved, and the next tap does nothing", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 1);
    const a0 = await rect("A short note");
    const b0 = await rect("Packing");
    const wires = await js<number>(`document.querySelectorAll(".wire-path").length`);
    const from = await textSpot("A short note");
    await drag(from, [from[0] + 30, from[1] + 160], { lift: false });
    await fingers("touchCancel", []);
    await sleep(300);
    const a1 = await rect("A short note");
    near(a1.y, a0.y, 1, "the Tink is back (y)");
    near(a1.x, a0.x, 1, "the Tink is back (x)");
    assert.equal(await js(`document.querySelectorAll("#canvas-viewport.is-dragging, #canvas-viewport.panning, .tk-held").length`), 0, "no drag left behind");
    await tap([b0.x + 120, b0.y + 12]);
    const a2 = await rect("A short note");
    const b2 = await rect("Packing");
    near(a2.y, a0.y, 1, "the tap moved nothing (first Tink)");
    near(b2.y, b0.y, 1, "the tap moved nothing (the tapped Tink)");
    assert.equal(await js<number>(`document.querySelectorAll(".wire-path").length`), wires, "the tap wired nothing");
    // Nothing was saved: drawn again from what the browser keeps, the two Tinks are as far apart as before.
    await send("Page.reload");
    await until(`document.querySelectorAll(".field-card").length === 4`, "the Field after a reload");
    await sleep(500);
    const a3 = await rect("A short note");
    const b3 = await rect("Packing");
    const k = (await camera()).k;
    near((b3.y - a3.y) / k, (b0.y - a0.y) / 1, 1, "saved positions");
  });

  it("5. a pinch zooms about the point between the fingers, from the Field or from a Tink, and selects nothing", async () => {
    const pinchOnce = async (session: () => string, start: "field" | "tink") => {
      await setCamera(40, 120, 0.5, session());
      const c0 = await camera(session());
      const a0 = await rect("A short note", session());
      let mid: Pt = [195, 600];
      let f0: Pt = [mid[0] - 40, mid[1]];
      let g0: Pt = [mid[0] + 40, mid[1]];
      if (start === "tink") {
        f0 = await textSpot("A short note", session());
        g0 = [f0[0] + 80, f0[1]];
        mid = [f0[0] + 40, f0[1]];
      }
      const w = { x: (mid[0] - c0.x) / c0.k, y: (mid[1] - c0.y) / c0.k };
      await two(f0, g0, [mid[0] - 120, mid[1]], [mid[0] + 120, mid[1]]);
      const c1 = await camera(session());
      const want = Math.min(c0.k * 3, 2.2);
      assert.ok(Math.abs(c1.k / want - 1) <= 0.05, `zoom ${c1.k} against ${want} (${start}, ${session() === page ? "app" : "view"})`);
      near(c1.x + w.x * c1.k, mid[0], 3, "the point under the fingers stayed (x)");
      near(c1.y + w.y * c1.k, mid[1], 3, "the point under the fingers stayed (y)");
      assert.equal(await js(SELECTED, session()), 0, "nothing selected");
      const a1 = await js<{ l: string; t: string }>(`(() => { const c = [...document.querySelectorAll(".field-card")].find((c) => c.textContent.includes("A short note")); return { l: c.style.left, t: c.style.top }; })()`, session());
      assert.deepEqual(a1, { l: "0px", t: "0px" }, "the Tink did not move");
      void a0;
    };
    await openView(390, 844);
    await pinchOnce(() => frame, "field");
    await pinchOnce(() => frame, "tink");
    await openApp(390, 844);
    await pinchOnce(() => page, "field");
    await pinchOnce(() => page, "tink");
    assert.equal(await js(`document.getElementById("studio-popover").classList.contains("open")`), false, "no editor opened");
  });

  it("6. two fingers moved together move the Field and keep the zoom", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 0.6);
    const c0 = await camera();
    await two([150, 600], [250, 600], [150, 480], [250, 480]);
    const c1 = await camera();
    near(c1.y - c0.y, -120, 1, "the Field moved up 120");
    near(c1.x, c0.x, 1, "and not sideways");
    assert.equal(c1.k, c0.k, "the zoom is the same");
  });

  it("7. after a pinch the finger still down does nothing, and lifting it is not a tap", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 0.5);
    const cards = await js<number>(`document.querySelectorAll(".field-card").length`);
    await two([150, 650], [230, 650], [110, 650], [270, 650], { lift: false });
    await fingers("touchEnd", [[110, 650]]);
    await sleep(100);
    const c0 = await camera();
    for (let i = 1; i <= 10; i++) {
      await fingers("touchMove", [[110 + i * 10, 650 - i * 8]]);
      await sleep(16);
    }
    const c1 = await camera();
    assert.deepEqual(c1, c0, "the finger left down moved nothing");
    await fingers("touchEnd", []);
    await sleep(80);
    // A quick second tap where the finger lifted would make a double tap if the lift counted as a tap.
    await tap([210, 570]);
    await sleep(400);
    assert.equal(await js<number>(`document.querySelectorAll(".field-card").length`), cards, "no new Tink");
    assert.equal(await js(SELECTED), 0, "no selection");
    assert.equal(await js(`document.getElementById("studio-popover").classList.contains("open")`), false, "no editor");
  });

  it("8. with a keyboard open, the editor's Save button and the whole slash menu are in view", async () => {
    for (const [w, h, kb] of [[390, 844, 336], [375, 667, 260]] as const) {
      await openApp(w, h);
      await tap(await spot("#btn-add-card"));
      await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
      await send("Input.insertText", { text: "/" });
      await until(`!!document.querySelector("#studio-popover .slash-menu")`, "the slash menu");
      await js(`(() => { const vv = window.visualViewport; Object.defineProperty(vv, "height", { configurable: true, get: () => innerHeight - ${kb} }); vv.dispatchEvent(new Event("resize")); })()`);
      await sleep(200);
      const r = await js<{ save: number[]; slash: number[]; seen: number }>(`(() => { const b = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.top, r.bottom]; }; return { save: b("#studio-save"), slash: b("#studio-popover .slash-menu"), seen: innerHeight - ${kb} }; })()`);
      for (const [what, [top, bottom]] of [["Save", r.save], ["slash menu", r.slash]] as const) {
        assert.ok(top >= 0 && bottom <= r.seen, `${what} at ${top}..${bottom}, the visible part ends at ${r.seen} (${w}x${h})`);
      }
    }
  });

  it("9. on a short screen the Install dialog scrolls to its last control, its Close always in view", async () => {
    for (const [w, h] of [[375, 667], [320, 568]] as const) {
      await openApp(w, h);
      await tap(await spot("#btn-install"));
      await until(`!!document.querySelector("dialog.install-dialog[open]")`, "the Install dialog");
      const D = `document.querySelector("dialog.install-dialog")`;
      assert.ok(await js(`${D}.scrollHeight > ${D}.clientHeight + 1`), "the dialog is taller than the screen here");
      const check = async (label: string) => {
        const r = await js<{ close: number[]; dlg: number[]; vh: number }>(`(() => { const d = ${D}; const c = [...d.querySelectorAll(".dialog-head button")].find((b) => b.textContent === "Close").getBoundingClientRect(); const r = d.getBoundingClientRect(); return { close: [c.top, c.bottom], dlg: [r.top, r.bottom], vh: innerHeight }; })()`);
        assert.ok(r.close[0] >= Math.max(0, r.dlg[0]) - 1 && r.close[1] <= Math.min(r.vh, r.dlg[1]) + 1, `Close is off screen ${label} (${w}x${h}): ${JSON.stringify(r)}`);
      };
      await check("at the top");
      for (let i = 0; i < 8; i++) {
        const box = await js<number[]>(`(() => { const r = ${D}.getBoundingClientRect(); return [r.left + r.width / 2, Math.min(innerHeight, r.bottom)]; })()`);
        await drag([box[0]!, box[1]! - 40], [box[0]!, box[1]! - 260], { steps: 10 });
        await sleep(300);
        await check(`after swipe ${i + 1}`);
      }
      const last = await js<{ ctl: number[]; dlg: number[] }>(`(() => { const d = ${D}; const all = d.querySelectorAll("button, a, input"); const c = all[all.length - 1].getBoundingClientRect(); const r = d.getBoundingClientRect(); return { ctl: [c.top, c.bottom], dlg: [r.top, r.bottom] }; })()`);
      assert.ok(last.ctl[0] >= last.dlg[0] && last.ctl[1] <= last.dlg[1] + 1, `the last control is not reached (${w}x${h}): ${JSON.stringify(last)}`);
      await tap(await spot("dialog.install-dialog .dialog-head button"));
      await until(`!document.querySelector("dialog.install-dialog")`, "the dialog to close");
    }
  });

  it("10. on a coarse pointer held sideways, the controls are big enough and a near tap ticks a checklist box", async () => {
    await openApp(844, 390);
    assert.equal(await js(`matchMedia("(pointer: coarse)").matches`), true, "the page sees a coarse pointer");
    const bars = await js<Array<[string, number]>>(`[...document.querySelectorAll("#pill-top-left button.btn, #pill-top-right button.btn")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => [b.textContent.trim(), b.getBoundingClientRect().height])`);
    assert.ok(bars.length > 3, "the bars have buttons");
    for (const [label, hgt] of bars) assert.ok(hgt >= 44, `${label} is ${hgt} px high`);

    await tap(await spot("#btn-add-sketch"));
    await until(`document.getElementById("sketch-toolbar").classList.contains("open")`, "the sketch toolbar");
    const sk = await js<Array<[string, number, number]>>(`[...document.querySelectorAll("#sketch-toolbar button")].map((b) => { const r = b.getBoundingClientRect(); return [b.title || b.textContent, r.width, r.height]; })`);
    for (const [label, bw, bh] of sk) assert.ok(bw >= 40 && bh >= 40, `${label} takes ${bw}x${bh}`);
    await tap(await spot("#sketch-toolbar .fw-sketch-btn.done"));

    await tap(await spot("#btn-add-card"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    const dots = await js<Array<[number, number]>>(`[...document.querySelectorAll("#studio-swatches .swatch")].map((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height])`);
    assert.ok(dots.length >= 6, "the colour dots");
    for (const [dw, dh] of dots) assert.ok(dw >= 40 && dh >= 40, `a colour dot takes ${dw}x${dh}`);
    await tap(await spot("#studio-cancel"));

    await setCamera(300, 60 - 360, 1);
    const box = await js<number[]>(`(() => { const r = document.querySelector(".field-card .card-todo input").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await tap([box[0]! - 12, box[1]!]);
    await until(`document.querySelector(".field-card .card-todo input").checked`, "the box to be ticked", () => page, 3000);
  });

  it("11. at 390 px wide, + Chat drops a chat whose left edge is on screen", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 1);
    await tap(await spot("#btn-add-chat"));
    const left = await until<number>(`(() => { const c = document.querySelector(".field-card.kind-chat"); return c ? c.getBoundingClientRect().left + 0.001 : null; })()`, "the chat Tink");
    assert.ok(left >= 0, `the chat's left edge is at ${left.toFixed(1)}`);
  });

  it("12. the Apple Notes dialog closes on a tap on its ✕, and its paste button adds a Tink", async () => {
    await openApp(390, 844);
    const open = async () => {
      await tap(await spot("#btn-add-media"));
      await until(`!!document.querySelector("#media-dialog[open]")`, "the file dialog");
      await tap(await spot("#media-apple-notes-btn"));
      await until(`!!document.querySelector("#apple-notes-dialog[open]")`, "the Apple Notes dialog");
    };
    await open();
    await tap(await spot("#apple-notes-dialog .dialog-head button"));
    await until(`!document.querySelector("#apple-notes-dialog")`, "the dialog to close", () => page, 3000);

    await open();
    const before = errors.length;
    await js(`document.querySelector(".fw-anote-paste-area").value = "Shopping\\nmilk and bread"`);
    await tap(await spot("#apple-notes-dialog .dialog-body .btn.primary:not(.hidden)"));
    await until(`[...document.querySelectorAll(".field-card")].some((c) => c.textContent.includes("milk and bread"))`, "the pasted note");
    assert.deepEqual(errors.slice(before), [], "no error on the page");
  });

  it("13. on a fine pointer, the bars, a checklist Tink and the editor measure as before", async () => {
    await openApp(1280, 800, false);
    assert.equal(await js(`matchMedia("(pointer: coarse)").matches`), false, "the page sees a fine pointer");
    await setCamera(300, 100 - 360, 1);
    const box = (sel: string) => `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })()`;
    const k = await rect("Packing");
    const m1 = {
      topLeft: await js(box("#pill-top-left")),
      topRight: await js(box("#pill-top-right")),
      button: await js(`Math.round(document.querySelector("#btn-add-card").getBoundingClientRect().height)`),
      checklist: [Math.round(k.w), Math.round(k.h)],
      checkbox: await js(`(() => { const r = document.querySelector(".field-card .card-todo input").getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`),
    };
    await click(await spot("#btn-add-card"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    const ed = await js<number[]>(box("#studio-popover"));
    const m2 = {
      editor: [ed[2], ed[3]],
      swatch: await js(`(() => { const r = document.querySelector("#studio-swatches .swatch").getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`),
      save: await js(`Math.round(document.getElementById("studio-save").getBoundingClientRect().height)`),
    };
    assert.deepEqual({ ...m1, ...m2 }, FINE_BEFORE);
  });
});
