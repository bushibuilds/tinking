// Eyes (the service's CONTRACT section 57) in real browsers: the site page's reporter (src/ui/eyes.ts). A tiny server
// plays the site: the built page at /app/, a link page at /@tink/eyes whose frame (another site: localhost against
// 127.0.0.1) holds the shared view with a link's secret in its fragment, the published Field, and /api/oops, which
// keeps every body it is sent. In each browser, from the app page and from the link page: an uncaught error, an
// unhandled rejection and the visit's timing each arrive once, with only the fields the service reads and the stack's
// top frame alone; the same error again, a second press and leaving the page send nothing more; offline, nothing is
// sent and the page goes on working, and the next error after it is sent.
//
// Chrome: TINKING_TEST_BROWSER (a Chromium-family browser, driven over the DevTools protocol), as the other browser
// tests. WebKit: TINKING_WEBKIT (a WebKit build's launcher) and TINKING_PLAYWRIGHT (playwright's index.mjs); without
// them that half is skipped, loudly. EYES_PORT moves the server (and Chrome's debugging port, one above it).
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { needBrowser } from "./support/loud-skip.js";
import { VERSION } from "../src/constants.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.EYES_PORT) || 7980;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const VIEW_ORIGIN = `http://localhost:${PORT}`;
const SECRET = "Zq7Wv2Lr9Tx4Ns8Kp3Hd6Fb1Jc5Mg0Ya2Ue7Io4Pl9";
const CHROME = needBrowser([process.env.TINKING_TEST_BROWSER || "", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => p && fs.existsSync(p)), import.meta.url);
const WEBKIT = process.env.TINKING_WEBKIT && process.env.TINKING_PLAYWRIGHT && fs.existsSync(process.env.TINKING_WEBKIT) ? process.env.TINKING_WEBKIT : "";
if (!WEBKIT) fs.writeSync(2, `\nWEBKIT TESTS SKIPPED in eyes.test: set TINKING_WEBKIT and TINKING_PLAYWRIGHT to run them.\n\n`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const FIELD = {
  published: 1, name: "eyes", title: "Eyes",
  cards: [
    { id: "a", x: 0, y: 0, w: 260, h: 90, text: "First note", color: "paper", boxId: null },
    { id: "b", x: 320, y: 0, w: 260, h: 90, text: "Second note", color: "sky", boxId: null },
  ],
  boxes: [], wires: [],
};

// ---- The server ----
type Beacon = { host: string; body: Record<string, unknown>; raw: string; cookie: string };
const beacons: Beacon[] = [];
function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const p = new URL(req.url || "/", ORIGIN).pathname;
    if (p === "/api/oops") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        let body: Record<string, unknown> = {};
        try { body = JSON.parse(raw); } catch { body = { unreadable: raw }; }
        beacons.push({ host: String(req.headers.host), body, raw, cookie: String(req.headers.cookie || "") });
        res.writeHead(204, { "cache-control": "no-store" });
        res.end();
      });
      return;
    }
    if (p === "/app/" || p === "/app/sw.js" || p === "/app/chrome.js") {
      res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(siteDir, p === "/app/" ? "index.html" : p.slice(5))));
      return;
    }
    // A script of the page's own, so the errors it makes have a frame with a place in both browsers (code a driver runs
    // has none in WebKit).
    if (p === "/eyes-throw.js") {
      res.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
      res.end("window.eyesThrow = function (m) { setTimeout(function () { throw new Error(m); }, 0); };\nwindow.eyesReject = function (m) { Promise.reject(new Error(m)); };\n");
      return;
    }
    if (p === "/api/f/tink/eyes") {
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify({ field: FIELD, by: "tink", listed: false, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" }));
      return;
    }
    if (p === "/@tink/eyes") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "set-cookie": "tk-test=a-cookie-value; Path=/" });
      res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>html,body{margin:0;height:100%}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head>
<body><iframe title="eyes" src="${VIEW_ORIGIN}/app/#view=@tink/eyes&k=${SECRET}" sandbox="allow-scripts allow-same-origin allow-popups"></iframe></body></html>`);
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
  };
}

// ---- One way to drive either browser ----
interface Driver {
  open(url: string, frame: boolean): Promise<void>;
  /** Runs an expression where the page under test is (the top page, or the link page's frame). */
  run<T>(expr: string): Promise<T>;
  click(x: number, y: number): Promise<void>;
  offline(on: boolean): Promise<void>;
  /** Leaves the page (pagehide). */
  leave(): Promise<void>;
  close(): Promise<void>;
}

/** Chrome over the DevTools protocol. */
async function chrome(tmp: string): Promise<Driver> {
  const cdpPort = PORT + 1;
  const proc: ChildProcess = spawn(CHROME!, ["--headless=new", `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${path.join(tmp, "chrome")}`, "--no-first-run", "--no-default-browser-check", "--window-size=1280,900", "about:blank"], { stdio: "ignore" });
  let ver: { webSocketDebuggerUrl?: string } | null = null;
  for (let i = 0; i < 80 && !ver; i++) {
    await sleep(250);
    ver = await fetch(`http://127.0.0.1:${cdpPort}/json/version`).then((r) => r.json() as Promise<{ webSocketDebuggerUrl?: string }>).catch(() => null);
  }
  assert.ok(ver?.webSocketDebuggerUrl, "Chrome did not open its debugging port");
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0, page = "", frame = "", inFrame = false;
  const waiting = new Map<number, (m: { result?: Record<string, unknown>; error?: { message: string } }) => void>();
  const send = (method: string, params: Record<string, unknown> = {}, session = page): Promise<Record<string, unknown>> => new Promise((resolve, reject) => {
    const n = ++id;
    waiting.set(n, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
    ws.send(JSON.stringify({ id: n, method, params, ...(session ? { sessionId: session } : {}) }));
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)!(m); waiting.delete(m.id); return; }
    if (m.method === "Target.attachedToTarget") {
      if (m.params.targetInfo.type === "iframe") frame = m.params.sessionId;
      void send("Runtime.runIfWaitingForDebugger", {}, m.params.sessionId).catch(() => {});
    }
  };
  let target = "";
  const run = async <T>(expr: string): Promise<T> => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }, inFrame ? frame : page) as { result?: { value?: T }; exceptionDetails?: unknown };
    if (r.exceptionDetails) throw new Error(`in the page: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
    return r.result?.value as T;
  };
  return {
    async open(url, wantFrame) {
      if (target) await send("Target.closeTarget", { targetId: target }, "");
      target = ((await send("Target.createTarget", { url: "about:blank" }, "")) as { targetId: string }).targetId;
      page = ((await send("Target.attachToTarget", { targetId: target, flatten: true }, "")) as { sessionId: string }).sessionId;
      frame = "";
      inFrame = wantFrame;
      await send("Page.enable");
      await send("Runtime.enable");
      await send("Network.enable");
      await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
      await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
      await send("Page.navigate", { url });
      for (let i = 0; i < 120 && wantFrame && !frame; i++) await sleep(100);
      if (wantFrame) { assert.ok(frame, "the link page's frame"); await send("Runtime.enable", {}, frame); await send("Network.enable", {}, frame); }
    },
    run,
    async click(x, y) {
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    },
    async offline(on) {
      for (const s of [page, frame].filter(Boolean)) await send("Network.emulateNetworkConditions", { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, s);
    },
    async leave() { await send("Page.navigate", { url: "about:blank" }); await sleep(300); },
    async close() { try { ws.close(); } catch {} proc.kill("SIGTERM"); await sleep(300); },
  };
}

/** WebKit through playwright. */
async function webkit(): Promise<Driver> {
  const pw = (await import(process.env.TINKING_PLAYWRIGHT!)) as { webkit: { launch(o: object): Promise<any> } };
  const b = await pw.webkit.launch({ executablePath: WEBKIT });
  let ctx: any = null, page: any = null, frame: any = null;
  return {
    async open(url, wantFrame) {
      if (ctx) await ctx.close();
      ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
      page = await ctx.newPage();
      await page.goto(url);
      frame = null;
      for (let i = 0; i < 120 && wantFrame && !frame; i++) { frame = page.frames().find((f: any) => f.url().startsWith(VIEW_ORIGIN)) || null; if (!frame) await sleep(100); }
      if (wantFrame) assert.ok(frame, "the link page's frame");
    },
    run: (expr) => (frame || page).evaluate(expr),
    async click(x, y) { await page.mouse.click(x, y); },
    async offline(on) { await ctx.setOffline(on); },
    async leave() { await page.goto("about:blank"); await sleep(300); },
    async close() { await b.close(); },
  };
}

// ---- What the page under test does ----
const READY = `document.querySelectorAll(".field-card").length === 2`;
async function until(d: Driver, expr: string, what: string): Promise<void> {
  for (let i = 0; i < 150; i++) {
    if (await d.run<boolean>(expr).catch(() => false)) return;
    await sleep(100);
  }
  assert.fail(`waited for ${what}`);
}
/** An uncaught error from a timer, and an unhandled rejection, made in the page's own world. */
const THROW = (m: string) => `window.eyesThrow(${JSON.stringify(m)}), true`;
const REJECT = (m: string) => `window.eyesReject(${JSON.stringify(m)}), true`;
const HELPERS = `new Promise((ok) => { if (window.eyesThrow) return ok(true); const s = document.createElement("script"); s.src = "/eyes-throw.js"; s.onload = () => ok(true); document.head.append(s); })`;
async function settle(n: number): Promise<void> {
  for (let i = 0; i < 30 && beacons.length < n; i++) await sleep(100);
  await sleep(600); // anything late, or twice, arrives meanwhile
}
const ALLOWED_ERROR = ["m", "s", "t", "v"];
const ALLOWED_TIMING = ["d", "i", "k", "p", "s", "v"];

function checkClean(b: Beacon, surface: string): void {
  assert.equal(b.body.s, surface);
  assert.equal(b.body.v, VERSION);
  assert.equal(b.cookie, "", "no cookie goes with a report");
  assert.ok(!b.raw.includes(SECRET) && !b.raw.includes("#view") && !b.raw.includes("k="), `nothing of the address or its secret: ${b.raw}`);
  if (b.body.k === "t") {
    assert.deepEqual(Object.keys(b.body).filter((k) => b.body[k] !== undefined).sort(), ALLOWED_TIMING.filter((k) => b.body[k] !== undefined));
    assert.ok(typeof b.body.p === "number" && b.body.p > 0 && b.body.p < 60_000, `paint ${b.body.p}`);
    assert.ok(typeof b.body.i === "number" && b.body.i >= 0 && b.body.i < 10_000, `input ${b.body.i}`);
    assert.equal(b.body.d, "computer");
  } else {
    assert.deepEqual(Object.keys(b.body).sort(), ALLOWED_ERROR.filter((k) => k in b.body));
    assert.ok(typeof b.body.m === "string");
    const t = String(b.body.t ?? "");
    assert.ok(!t.includes("\n"), `the top frame alone: ${t}`);
    assert.match(t, /:\d+:\d+\)?$/, `a frame: ${t}`);
  }
}

async function journey(d: Driver, url: string, frame: boolean, surface: string, tag: string): Promise<void> {
  beacons.length = 0;
  await d.open(url, frame);
  await until(d, READY, `${surface}: the thought`);
  await d.run(HELPERS);
  await sleep(400);
  await d.run(THROW(`uncaught ${tag}`));
  await d.run(THROW(`uncaught ${tag}`)); // the same again: not sent twice
  await d.run(REJECT(`rejected ${tag}`));
  await d.click(640, 600);
  await d.click(660, 620); // a second press: no second timing
  await settle(3);
  await d.leave(); // pagehide: the timing went already
  await sleep(500);
  const got = beacons.map((b) => (b.body.k === "t" ? "timing" : String(b.body.m).replace(/^Uncaught (Error: )?|^Error: /, "")));
  assert.deepEqual(got.sort(), [`rejected ${tag}`, "timing", `uncaught ${tag}`].sort(), `${surface}: each once (${JSON.stringify(beacons.map((b) => b.raw))})`);
  for (const b of beacons) checkClean(b, surface);
  assert.ok(beacons.every((b) => b.host === new URL(frame ? VIEW_ORIGIN : ORIGIN).host), "sent to the page's own address");
}

async function offline(d: Driver, url: string, frame: boolean, surface: string, tag: string): Promise<void> {
  beacons.length = 0;
  await d.open(url, frame);
  await until(d, READY, `${surface}: the thought`);
  await d.run(HELPERS);
  await sleep(400);
  await d.offline(true);
  await d.run(THROW(`offline ${tag}`));
  await d.run(REJECT(`offline rejected ${tag}`));
  await d.click(640, 600);
  await sleep(1200);
  await d.offline(false);
  await sleep(1200);
  assert.deepEqual(beacons.map((b) => b.raw), [], `${surface}: nothing sent offline, nor later`);
  // Nothing broke: the page still answers, and the next error is sent.
  assert.equal(await d.run<boolean>(READY), true);
  await d.run(THROW(`back online ${tag}`));
  await settle(1);
  assert.deepEqual(beacons.map((b) => String(b.body.m).replace(/^Uncaught (Error: )?|^Error: /, "")), [`back online ${tag}`]);
  checkClean(beacons[0]!, surface);
}

let server: http.Server | null = null;
let tmp = "";
describe("the site page's reporter in real browsers", { skip: CHROME || WEBKIT ? false : "no browser (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-eyes-"));
    const siteDir = process.env.EYES_SITE_DIR || path.join(tmp, "app");
    if (!process.env.EYES_SITE_DIR) {
      const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
      assert.equal(built.status, 0, built.stderr);
    }
    server = http.createServer(serve(siteDir));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
  });
  after(async () => {
    await new Promise((r) => server?.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  for (const [name, make] of [["Chrome", CHROME ? () => chrome(tmp) : null], ["WebKit", WEBKIT ? () => webkit() : null]] as const) {
    it(`${name}: from the app page and from a link page, an error, a rejection and the timing arrive once each, clean; offline nothing is sent and nothing breaks`, { skip: make ? false : `no ${name}` }, async () => {
      const d = await make!();
      try {
        await journey(d, `${ORIGIN}/app/#import=@tink/eyes`, false, "app", `${name} app`);
        await journey(d, `${ORIGIN}/@tink/eyes`, true, "link", `${name} link`);
        await offline(d, `${ORIGIN}/app/#import=@tink/eyes`, false, "app", `${name} app`);
        await offline(d, `${ORIGIN}/@tink/eyes`, true, "link", `${name} link`);
      } finally {
        await d.close();
      }
    });
  }
});
