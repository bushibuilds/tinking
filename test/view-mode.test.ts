// View mode and Make it yours, in a real browser (headless Chromium-family, over the DevTools
// protocol). A tiny server plays the cloud service: the built site page at /app/, the link page
// at /@tink/demo holding the frame on a second origin (localhost against 127.0.0.1), the
// published Field and its files, a 404 for Fields that are not shared, and /api/report.
//
// Skips when no browser is found (set TINKING_BROWSER to a Chromium, Chrome or Brave binary).
// TINKING_VIEW_SHOTS=<dir> also saves the screenshots of the link page.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { parsePublished } from "../src/engine/published.js";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.VIEW_PORT) || 7451;
const CDP_PORT = PORT + 1;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const VIEW_ORIGIN = `http://localhost:${PORT}`;
const BROWSERS = [
  process.env.TINKING_BROWSER,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter((p): p is string => Boolean(p));
const BROWSER = needBrowser(BROWSERS.find((p) => fs.existsSync(p)), import.meta.url);
const SHOTS = process.env.TINKING_VIEW_SHOTS;
const CSP_EXPECTED =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://i.ytimg.com; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-src https://www.youtube-nocookie.com https://www.youtube.com https://open.spotify.com https://w.soundcloud.com https://embed.podcasts.apple.com https://www.openstreetmap.org https://player.vimeo.com https://www.loom.com; object-src 'none'; base-uri 'none'; form-action 'none'";
const NOT_HERE = "This thought is not here. It may be private, or it may have been taken down.";

// ---- A picture, made here ----
function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function png(w: number, h: number, rgb: [number, number, number]): Buffer {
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
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const assetId = (bytes: Buffer, name: string) => `${createHash("sha256").update(bytes).digest("hex").slice(0, 10)}-${name}`;

const PIC = png(160, 100, [233, 120, 80]);
const PIC_ID = assetId(PIC, "sunset.png");
const HTML = Buffer.from("<!doctype html><script>parent.__pwned=1</script><p>page</p>");
const HTML_ID = assetId(HTML, "page.html");
const WRONG_ID = assetId(Buffer.from("these are not the bytes"), "wrong.png");
const XSS_TITLE = `"><script>window.__pwned=1</script>`;

const att = (id: string, name: string, mimeType: string, sizeBytes: number, kind: string) => ({ assetId: id, name, mimeType, sizeBytes, kind });

const DEMO = {
  published: 1,
  name: "demo",
  title: XSS_TITLE,
  backdrop: { color: "#ebe6da" },
  boxes: [{ id: "b1", title: "The AI part", x: 760, y: -40, w: 700, h: 520, color: "sky" }],
  cards: [
    { id: "h1", x: 0, y: 0, w: 320, h: 90, text: "# What this line does\nA shared Field to walk through.", color: "paper", boxId: null },
    { id: "n1", x: 0, y: 150, w: 320, h: 140, text: `A plain note with a link https://example.com/page\n<img src=x onerror="window.__pwned=1">\nhttps://pictures.example.com/sky.png`, color: "butter", boxId: null },
    { id: "t1", x: 380, y: 0, w: 320, h: 160, text: "/table\nitem,qty\napples,3\npears,5", color: "paper", boxId: null, status: "done", output: [{ item: "apples", qty: 3 }, { item: "pears", qty: 5 }] },
    { id: "ai1", x: 800, y: 20, w: 320, h: 140, text: "/ai Which fruit do we have more of?", color: "lavender", boxId: "b1", status: "done", output: "Pears: five against three apples." },
    { id: "a1", x: 800, y: 220, w: 300, h: 110, text: "Pears, five of them.", color: "paper", boxId: "b1", meta: { sourceStepId: "ai1", sourceTurn: 1 } },
    { id: "a2", x: 1130, y: 220, w: 300, h: 110, text: "Apples come second.", color: "paper", boxId: "b1", meta: { sourceStepId: "ai1", sourceTurn: 2 } },
    { id: "img1", x: 380, y: 230, w: 240, h: 170, text: `A picture\n[[file:assets/${PIC_ID}]]`, color: "paper", boxId: null, meta: { attachments: [att(PIC_ID, "sunset.png", "image/png", PIC.length, "image")] } },
    { id: "p1", x: 0, y: 360, w: 300, h: 200, text: "/portal other", color: "sage", boxId: null },
  ],
  wires: [
    { id: "w1", fromId: "h1", toId: "t1", kind: "flow", label: "reads" },
    { id: "w2", fromId: "t1", toId: "ai1", kind: "context", label: "as context" },
    { id: "w3", fromId: "n1", toId: "img1", kind: "flow" },
  ],
  strokes: [{ id: "s1", c: "#1e1e1c", w: 3, pts: [20, 620, 120, 660, 220, 610, 320, 650] }],
};
const MIXED = {
  published: 1,
  name: "mixed",
  title: "Mixed files",
  cards: [
    { id: "c1", x: 0, y: 0, w: 260, h: 180, text: `Good\n[[file:assets/${PIC_ID}]]`, color: "paper", boxId: null, meta: { attachments: [att(PIC_ID, "sunset.png", "image/png", PIC.length, "image")] } },
    { id: "c2", x: 300, y: 0, w: 260, h: 120, text: `Wrong bytes\n[[file:assets/${WRONG_ID}]]`, color: "paper", boxId: null, meta: { attachments: [att(WRONG_ID, "wrong.png", "image/png", PIC.length, "image")] } },
    { id: "c3", x: 600, y: 0, w: 260, h: 120, text: `A page\n[[file:assets/${HTML_ID}]]`, color: "paper", boxId: null, meta: { attachments: [att(HTML_ID, "page.html", "text/html", HTML.length, "document")] } },
  ],
};
const PORTALS = {
  published: 1,
  name: "portals",
  title: "Doors",
  cards: [{ id: "d1", x: 0, y: 0, w: 300, h: 200, text: "/portal demo", color: "sage", boxId: null }],
};
const CONTROLS = {
  published: 1,
  name: "controls",
  title: "Things to press",
  cards: [
    { id: "k1", x: 0, y: 0, w: 300, h: 150, text: "Packing\n- [x] Tent\n- [ ] Stove\n- [ ] Map", color: "paper", boxId: null },
    { id: "q1", x: 360, y: 0, w: 320, h: 200, text: "/ask Which way?\n1. North\n2. South", color: "butter", boxId: null, status: "waiting" },
  ],
};
// A stranger's web picture, clip, sound and page: none of them may be fetched before the person adopts the Tink.
const FAR_URLS = { p: "https://far.example.com/pix.png", v: "https://far.example.com/clip.mp4", a: "https://far.example.com/sound.mp3" };
const FAR = {
  published: 1,
  name: "far",
  title: "Far",
  cards: [
    { id: "sp", x: 0, y: 0, w: 260, h: 160, text: FAR_URLS.p, color: "paper", boxId: null },
    { id: "sv", x: 300, y: 0, w: 320, h: 220, text: FAR_URLS.v, color: "paper", boxId: null },
    { id: "sa", x: 660, y: 0, w: 300, h: 160, text: FAR_URLS.a, color: "paper", boxId: null },
    { id: "sw", x: 0, y: 260, w: 300, h: 160, text: "/web https://far.example.com/page", color: "paper", boxId: null },
  ],
};
// Button Tinks: in a read-only view one click follows them.
const BUTTONS = {
  published: 1,
  name: "buttons",
  title: "Buttons",
  cards: [
    { id: "bw", x: 0, y: 0, w: 200, h: 60, text: "/button Join\nhttps://example.com/join", color: "paper", boxId: null, meta: { textStyle: { fill: "#dc2626", preset: "strong" } } },
    { id: "bt", x: 0, y: 120, w: 200, h: 60, text: "/button Far note\n[[tink:far1]]", color: "paper", boxId: null, meta: { textStyle: { shape: "square" } } },
    { id: "bx", x: 0, y: 240, w: 200, h: 60, text: "/button Bad\njavascript:alert(1)", color: "paper", boxId: null },
    { id: "far1", x: 2400, y: 1600, w: 240, h: 90, text: "Far away", color: "paper", boxId: null },
  ],
};
// A thought of words laid out for a wide screen (as @tink's first): a wide title Tink, then a paragraph over it.
const PARA = "hi, i made this because the internet stopped being fun. it used to be interesting. now most days go to a terminal, and this is a place to think out loud again, slowly, with other people.";
const WORDS = {
  published: 1,
  name: "words",
  title: "Words",
  cards: [
    { id: "wt", x: 0, y: 0, w: 490, h: 120, text: "A better way to think", color: "paper", boxId: null },
    { id: "wp", x: 200, y: 140, w: 248, h: 420, text: PARA, color: "paper", boxId: null },
    { id: "wl", x: 230, y: 600, w: 160, h: 60, text: "my link", color: "paper", boxId: null },
    { id: "wf", x: 560, y: 700, w: 248, h: 90, text: "and one more thing to read at the end of it all, down here.", color: "paper", boxId: null },
  ],
};
const FIELDS: Record<string, unknown> = { words: WORDS, demo: DEMO, mixed: MIXED, portals: PORTALS, controls: CONTROLS, far: FAR, buttons: BUTTONS };
const FILES: Record<string, [Buffer, string]> = {
  [PIC_ID]: [PIC, "image/png"],
  [HTML_ID]: [HTML, "text/plain; charset=utf-8"],
  [WRONG_ID]: [PIC, "image/png"],
};

// ---- The server ----
const reports: unknown[] = [];
/** Every time a Field's data was asked for, as "handle/name". */
const asks: string[] = [];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function linkPage(h: string, s: string, bare = false): string {
  const nonce = "n0nce";
  // bare: as the service's page with its own bar (bar=0): its top bar 70 px and its dock 130 px over the frame, said
  // to the frame as the service's page says them.
  const room = bare ? `const room = () => frame.contentWindow.postMessage({ type: "tinking:room", top: 70, bottom: 130 }, ${JSON.stringify(VIEW_ORIGIN)});
frame.addEventListener("load", room);
addEventListener("message", (e) => e.data && e.data.type === "tinking:story-ready" && room());` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(s)} · Tinking</title>
<style>html,body{margin:0;height:100%;background:#ebe6da}
iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body>
<iframe title="${esc(s)}" src="${VIEW_ORIGIN}/app/#view=@${h}/${s}${bare ? "&bar=0&pad=112" : ""}"
  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads allow-presentation"
  allow="fullscreen; autoplay; encrypted-media; clipboard-write"></iframe>
<script nonce="${nonce}">
const frame = document.querySelector("iframe");
${room}
addEventListener("message", (e) => {
  if (e.source !== frame.contentWindow || e.origin !== ${JSON.stringify(VIEW_ORIGIN)}) return;
  const d = e.data;
  if (d && d.tinking === "make-yours") location.href = "/app/#import=@${h}/${s}";
  else if (d && d.tinking === "go" && typeof d.to === "string" && /^\\/@[a-z0-9][a-z0-9-]{1,30}\\/[a-z0-9][a-z0-9-]{0,79}$/.test(d.to)) location.href = d.to;
});
</script></body></html>`;
}

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const u = new URL(req.url || "/", ORIGIN);
    const p = decodeURIComponent(u.pathname);
    const json = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify(body));
    };
    if (p === "/app/" || p === "/app/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(siteDir, "index.html")));
      return;
    }
    if (p === "/app/chrome.js") {
      res.writeHead(200, { "content-type": "text/javascript" });
      res.end(fs.readFileSync(path.join(siteDir, "chrome.js")));
      return;
    }
    // Signed out.
    if (p === "/api/fields") return json(401, { error: "Sign in." });
    if (p === "/docs/art/sandwich.svg") {
      res.writeHead(200, { "content-type": "image/svg+xml" });
      res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#e8b04a"/></svg>`);
      return;
    }
    if (p === "/app/sw.js") {
      res.writeHead(200, { "content-type": "text/javascript" });
      res.end(fs.readFileSync(path.join(siteDir, "sw.js")));
      return;
    }
    if (p === "/api/report" && req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        reports.push({ origin: req.headers.origin, body: JSON.parse(body) });
        res.writeHead(204, { "access-control-allow-origin": "*" });
        res.end();
      });
      return;
    }
    let m = /^\/api\/f\/([a-z0-9-]+)\/([a-z0-9-]+)\/files\/(.+)$/.exec(p);
    if (m) {
      const f = FILES[m[3]!];
      if (!f) return json(404, { error: "not here" });
      res.writeHead(200, {
        "content-type": f[1],
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox; default-src 'none'",
        "cross-origin-resource-policy": "cross-origin",
        "access-control-allow-origin": "*",
        "content-length": String(f[0].length),
      });
      res.end(f[0]);
      return;
    }
    m = /^\/api\/f\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(p);
    if (m) {
      asks.push(`${m[1]}/${m[2]}`);
      // "flaky" is the demo Field behind a line that drops the first ask for it.
      if (m[2] === "flaky" && asks.filter((a) => a === "tink/flaky").length === 1) {
        res.destroy();
        return;
      }
      const field = m[1] === "tink" ? FIELDS[m[2] === "flaky" ? "demo" : m[2]!] : undefined;
      if (!field) return json(404, { error: "This Field is not here." });
      return json(200, { field, by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" });
    }
    m = /^\/@([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(p);
    if (m) {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": `default-src 'none'; frame-src ${VIEW_ORIGIN}; style-src 'unsafe-inline'; script-src 'nonce-n0nce'; img-src 'self'; base-uri 'none'; form-action 'none'`,
        "referrer-policy": "strict-origin-when-cross-origin",
      });
      res.end(linkPage(m[1]!, m[2]!, u.searchParams.has("bare")));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
  };
}

// ---- The browser, over the DevTools protocol ----
type Msg = { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } };
class Cdp {
  private n = 0;
  private wait = new Map<number, (m: Msg) => void>();
  private listeners: Array<(m: Msg) => void> = [];
  constructor(private ws: WebSocket) {
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as Msg;
      if (m.id && this.wait.has(m.id)) {
        this.wait.get(m.id)!(m);
        this.wait.delete(m.id);
      } else for (const l of this.listeners) l(m);
    };
  }
  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown>> {
    const id = ++this.n;
    return new Promise((resolve, reject) => {
      this.wait.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  on(fn: (m: Msg) => void): void {
    this.listeners.push(fn);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let browser: ChildProcess | null = null;
let profile = "";
let siteDir = "";
let servers: http.Server[] = [];
let cdp: Cdp;
let page = "";
/** The session of the view frame (another origin, so another target), when one is attached. */
let frame = "";

async function evalIn(session: string, expression: string): Promise<unknown> {
  const r = (await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, session)) as {
    result?: { value?: unknown };
    exceptionDetails?: { text?: string; exception?: { description?: string } };
  };
  if (r.exceptionDetails) throw new Error(`${expression.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result?.value;
}
async function waitFor(session: () => string, expression: string, ms = 8000): Promise<unknown> {
  const t0 = Date.now();
  let last: unknown = null;
  for (;;) {
    try {
      const s = session();
      if (s) {
        last = await evalIn(s, expression);
        if (last) return last;
      }
    } catch (e) {
      last = e;
    }
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${expression} (last: ${String(last)})`);
    await sleep(100);
  }
}
async function navigate(url: string): Promise<void> {
  frame = "";
  await cdp.send("Page.navigate", { url }, page);
}
async function size(width: number, height: number, mobile = false): Promise<void> {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile }, page);
  if (mobile) await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false }, page);
}
async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const r = (await cdp.send("Page.captureScreenshot", { format: "png" }, page)) as { data: string };
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data, "base64"));
}
async function click(session: string, selector: string): Promise<void> {
  const r = (await evalIn(session, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`)) as [number, number] | null;
  assert.ok(r, `nothing to click at ${selector}`);
  await mouse("mousePressed", r[0], r[1]);
  await mouse("mouseReleased", r[0], r[1]);
}
async function mouse(type: string, x: number, y: number): Promise<void> {
  await cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 }, page);
}
async function key(k: string): Promise<void> {
  const codes: Record<string, [string, number, string?]> = {
    ArrowRight: ["ArrowRight", 39],
    ArrowLeft: ["ArrowLeft", 37],
    " ": ["Space", 32, " "],
    f: ["KeyF", 70, "f"],
  };
  const [code, kc, text] = codes[k]!;
  await cdp.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: k, code, windowsVirtualKeyCode: kc, ...(text ? { text } : {}) }, page);
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: kc }, page);
}
const walk = () => evalIn(frame, `[document.querySelector("#pill-top-right .tk-count").textContent, document.querySelector("#pill-top-right .tk-next").textContent]`) as Promise<[string, string]>;

/** Opens the link page and waits for the view frame to draw the Field. */
const OUTLINED = `[...document.querySelectorAll(".field-card")].filter((e) => getComputedStyle(e).outlineColor !== "rgba(0, 0, 0, 0)" && getComputedStyle(e).outlineStyle !== "none").map((e) => e.dataset.cardId)`;

/** The view engine object, found in the frame's heap (no global points at it), as window.__engine. */
async function findEngine(session = frame): Promise<boolean> {
  const proto = (await cdp.send("Runtime.evaluate", { expression: "Object.prototype" }, session)) as { result: { objectId: string } };
  const objs = (await cdp.send("Runtime.queryObjects", { prototypeObjectId: proto.result.objectId }, session)) as { objects: { objectId: string } };
  const found = (await cdp.send("Runtime.callFunctionOn", {
    objectId: objs.objects.objectId,
    functionDeclaration: `function () { const e = this.find((o) => o && typeof o.request === "function" && typeof o.assetUrl === "function" && typeof o.defaultField === "function"); window.__engine = e; return !!e; }`,
    returnByValue: true,
  }, session)) as { result: { value: boolean } };
  return found.result.value;
}

async function openLink(slug = "demo"): Promise<void> {
  await navigate(`${ORIGIN}/@tink/${slug}`);
  await waitFor(() => frame, `document.readyState === "complete" && location.origin === ${JSON.stringify(VIEW_ORIGIN)}`, 15000);
}

describe("view mode and Make it yours, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_BROWSER)" }, () => {
  before(async () => {
    for (const f of Object.values(FIELDS)) parsePublished(f); // the test's Fields are valid published Fields
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-view-"));
    siteDir = path.join(tmp, "app");
    profile = path.join(tmp, "profile");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    for (const host of ["127.0.0.1", "::1"]) {
      const s = http.createServer(serve(siteDir));
      await new Promise<void>((resolve, reject) => s.once("error", reject).listen(PORT, host, () => resolve()));
      servers.push(s);
    }
    browser = spawn(BROWSER!, [
      "--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, "--no-first-run",
      "--no-default-browser-check", "--window-size=1440,900", "about:blank",
    ], { stdio: "ignore" });
    let ver: { webSocketDebuggerUrl?: string } | null = null;
    for (let i = 0; i < 80 && !ver; i++) {
      await sleep(250);
      ver = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then((r) => r.json() as Promise<{ webSocketDebuggerUrl?: string }>).catch(() => null);
    }
    assert.ok(ver?.webSocketDebuggerUrl, "the browser did not open its debugging port");
    const ws = new WebSocket(ver.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    cdp = new Cdp(ws);
    cdp.on((m) => {
      if (m.method === "Target.attachedToTarget") {
        const info = m.params!.targetInfo as { type: string; url: string };
        const sid = m.params!.sessionId as string;
        if (info.type === "iframe") frame = sid;
        void cdp.send("Runtime.runIfWaitingForDebugger", {}, sid).catch(() => {});
      }
    });
    const { targetId } = (await cdp.send("Target.createTarget", { url: "about:blank" })) as { targetId: string };
    page = ((await cdp.send("Target.attachToTarget", { targetId, flatten: true })) as { sessionId: string }).sessionId;
    await cdp.send("Page.enable", {}, page);
    await cdp.send("Runtime.enable", {}, page);
    await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, page);
    // Every toast the top page shows, in order (the Make it yours side).
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__toasts = []; new MutationObserver(() => { const t = document.getElementById("toast"); if (t && t.textContent && window.__toasts[window.__toasts.length - 1] !== t.textContent) window.__toasts.push(t.textContent); }).observe(document, { subtree: true, childList: true, characterData: true });`,
    }, page);
    await size(1440, 900);
  });

  after(async () => {
    try {
      await cdp?.send("Browser.close");
    } catch {
      // already gone
    }
    if (browser && browser.exitCode === null) {
      await Promise.race([new Promise((r) => browser!.once("exit", r)), sleep(3000)]);
      if (browser.exitCode === null) browser.kill("SIGKILL");
    }
    for (const s of servers) s.close();
    fs.rmSync(path.dirname(profile), { recursive: true, force: true });
  });

  it("draws the shared Field in the frame, with the policy, and writes nothing", async () => {
    await openLink();
    await waitFor(() => frame, `document.querySelectorAll("#card-layer [data-card-id]").length === 8 && !!document.querySelector("#pill-top-right .tk-count")`, 15000);
    assert.equal(await evalIn(frame, `document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content`), CSP_EXPECTED);
    assert.equal(await evalIn(frame, `document.documentElement.classList.contains("tk-view")`), true);
    assert.equal(await evalIn(frame, `document.querySelectorAll(".field-card.is-proposal").length`), 0, "nothing shows as waiting to be adopted");
    await sleep(600);
    const stored = (await evalIn(frame, `(async () => ({
      dbs: (await indexedDB.databases()).map((d) => d.name),
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
      workers: (await navigator.serviceWorker.getRegistrations()).length,
    }))()`)) as { dbs: string[]; local: number; session: number; cookie: string; workers: number };
    assert.deepEqual(stored, { dbs: [], local: 0, session: 0, cookie: "", workers: 0 });
    assert.equal(await evalIn(frame, `window.__pwned`), undefined);
    assert.equal(await evalIn(page, `window.__pwned`), undefined);
    // The title is text, never markup.
    assert.equal(await evalIn(frame, `document.querySelector(".tk-title").textContent`), XSS_TITLE);
    assert.equal(await evalIn(frame, `[...document.scripts].some((s) => s.textContent.includes("__pwned"))`), false);
    // The picture comes from the service.
    const pic = (await waitFor(() => frame, `(() => { const i = [...document.querySelectorAll("#card-layer img")].find((i) => i.src.includes("/api/f/tink/demo/files/")); return i && i.complete && i.naturalWidth > 0 ? i.getAttribute("src") || i.src : null; })()`)) as string;
    // A published picture is asked for at about the size its Tink shows it, never larger than twice its width.
    assert.match(pic, new RegExp(`/api/f/tink/demo/files/${PIC_ID}\\?w=(240|480)&o=0$`));
    // A link off the list is a plain link to a new tab.
    const link = (await evalIn(frame, `(() => { const a = document.querySelector('[data-card-id="n1"] a[href^="https://example.com"]'); return a && [a.target, a.rel]; })()`)) as [string, string];
    assert.deepEqual(link, ["_blank", "noopener noreferrer"]);
    // A picture from an address the policy does not allow leaves its link, not a broken picture.
    const blocked = (await waitFor(() => frame, `(() => { const a = document.querySelector('[data-card-id="n1"] a.tk-blocked'); return a && [a.textContent, a.getAttribute("href"), a.target, a.rel]; })()`)) as string[];
    assert.deepEqual(blocked.slice(1), ["https://pictures.example.com/sky.png", "_blank", "noopener noreferrer"]);
    assert.ok(blocked[0]!.includes("pictures.example.com"), blocked[0]);
    assert.equal(await evalIn(frame, `[...document.querySelectorAll("#card-layer img")].filter((i) => i.complete && i.naturalWidth === 0 && i.style.visibility !== "hidden").length`), 0);
    // The portal to a Field that is not shared.
    await waitFor(() => frame, `document.querySelector('[data-card-id="p1"] .fw-portal-stats')?.textContent === "Not here"`);
    assert.equal(await evalIn(frame, `[...document.querySelectorAll('[data-card-id="p1"] .fw-portal-enter')].filter((b) => b.offsetParent).length`), 0);
    // Tables, AI Tinks and the wires' labels show as published.
    const body = (await evalIn(frame, `document.getElementById("card-layer").innerText + "\\n" + document.getElementById("wire-layer").textContent`)) as string;
    for (const s of ["What this line does", "apples", "Which fruit do we have more of?", "Pears: five against three apples.", "Pears, five of them.", "reads"]) {
      assert.ok(body.includes(s), `the Field shows "${s}"`);
    }
    assert.equal(await evalIn(frame, `document.querySelectorAll("#ink-layer path, #ink-layer polyline").length > 0`), true);
    // An AI Tink says what it reads, from the published wires alone; never cost, time or model.
    const chips = (await evalIn(frame, `[...document.querySelectorAll(".scope-chip")].filter((e) => e.offsetParent).map((e) => [e.closest(".field-card").dataset.cardId, e.textContent])`)) as string[][];
    assert.deepEqual(chips, [["ai1", "Sees 1 wired Tink"]]);
  });

  it("asks for the Field once, from the page's first lines, before the rest of the page has run", async () => {
    asks.length = 0;
    await openLink();
    await waitFor(() => frame, `document.querySelectorAll("#card-layer [data-card-id]").length === 8`, 15000);
    assert.equal(asks.filter((a) => a === "tink/demo").length, 1, `one ask for the Field, not two (asked: ${asks.join(", ")})`);
    // The one ask left the page while the page was still being read: the app itself starts only after
    // the whole page is in (it is a module), so an ask from the app could not start this early.
    const when = (await evalIn(frame, `(() => {
      const ask = performance.getEntriesByType("resource").find((e) => new URL(e.name).pathname === "/api/f/tink/demo");
      const page = performance.getEntriesByType("navigation")[0];
      return ask && page ? [ask.startTime, page.domInteractive] : null;
    })()`)) as [number, number] | null;
    assert.ok(when, "the ask is in the page's own record of what it fetched");
    assert.ok(when[0] < when[1], `asked at ${when[0].toFixed(1)} ms, before the page was read through at ${when[1].toFixed(1)} ms`);
    // The first lines ask only inside the link page's frame, for a well-formed address, and never throw.
    const first = fs.readFileSync(path.join(siteDir, "index.html"), "utf8");
    const at = first.indexOf("window.__early=");
    assert.ok(at > 0 && at < first.indexOf("</style>"), "it is in the head, before the styles and the app");
    // 0.20.1: the page around the view may add `&theme=dark|light|system`; the ask starts with it too.
    assert.match(first.slice(at - 400, at + 60), /#view=@\(\[a-z0-9\]\[a-z0-9-\]\{1,30\}\)\\\/\(\[a-z0-9\]\[a-z0-9-\]\{0,79\}\)\(&theme=\\w\+\)\?\$/);
    assert.match(first.slice(at - 400, at + 60), /window\.parent!==window/);
  });

  it("asks again by itself when the early ask is lost on the way", async () => {
    asks.length = 0;
    await openLink("flaky");
    await waitFor(() => frame, `document.querySelectorAll("#card-layer [data-card-id]").length === 8`, 15000);
    assert.equal(asks.filter((a) => a === "tink/flaky").length, 2, `the lost ask, then one more (asked: ${asks.join(", ")})`);
    await openLink();
    await waitFor(() => frame, `document.querySelectorAll("#card-layer [data-card-id]").length === 8`, 15000);
  });

  it("shows the chrome in the contract's words, and nothing that edits or runs", async () => {
    const chrome = (await evalIn(frame, `(() => {
      const vis = (el) => !!el && el.offsetParent !== null && getComputedStyle(el).visibility !== "hidden";
      const texts = (sel) => [...document.querySelectorAll(sel)].filter(vis).map((e) => e.textContent.trim()).filter(Boolean);
      const by = document.querySelector("#pill-top-left .tk-by");
      return {
        topLeft: texts("#pill-top-left > *"),
        by: by && [by.textContent, by.getAttribute("href"), by.target],
        topRight: texts("#pill-top-right > *"),
        bottomLeft: texts("#pill-bottom-left > *"),
        bottomRight: texts("#pill-bottom-right > *"),
        hidden: ["#btn-add-card", "#btn-add-chat", "#btn-add-media", "#btn-add-box", "#search", "#btn-run", "#btn-auto-toggle", "#btn-undo", "#btn-redo", "#btn-tidy", "#btn-field", "#btn-install", "#card-action-bar"].filter((s) => vis(document.querySelector(s))),
        editors: [".fw-port", ".resize-handle", ".resize-edge", ".status-stamp", ".fw-author-chip", ".proposal-btn", ".card-actions-bar"].filter((s) => [...document.querySelectorAll(s)].some(vis)),
        kindPills: texts(".kind-pill"),
      };
    })()`)) as Record<string, unknown>;
    // No mark in the reader (DESIGN-17 section 4): the link page around it has the menu and back.
    assert.deepEqual(chrome.topLeft, [`${XSS_TITLE}shared by @tink· Report`]);
    assert.equal(await evalIn(frame, `[...document.querySelectorAll("#pill-top-left .tk-report")].some((e) => e.offsetParent)`), false, "on a wide screen Report stays bottom left");
    assert.equal(await evalIn(frame, `document.querySelector("#pill-top-left .tk-title").title`), XSS_TITLE);
    assert.equal(await evalIn(frame, `getComputedStyle(document.querySelector("#pill-top-left .tk-title")).textOverflow`), "ellipsis");
    assert.deepEqual(chrome.by, ["shared by @tink", "/@tink", "_top"]);
    assert.deepEqual(chrome.topRight, ["‹", "8 Tinks", "Walk through →", "Open in my Tinking", "Copy all 8 Tinks"]);
    assert.deepEqual(chrome.bottomLeft, ["You are viewing a shared thought. Nothing here can run or change until you copy it.", "Report"]);
    assert.deepEqual((chrome.bottomRight as string[]).filter((t) => !/%$/.test(t)), ["−", "+", "Fit"]);
    assert.deepEqual(chrome.hidden, []);
    assert.deepEqual(chrome.editors, []);
    assert.ok((chrome.kindPills as string[]).some((t) => t.startsWith("/ai")), `kind pills: ${String(chrome.kindPills)}`);
    // A reader only reads: no Tink's bar, no dock; a right click, its keys and Shift F10 open
    // nothing of the editor's (the browser keeps its own menu).
    const reader = (await evalIn(frame, `(() => {
      const c = document.querySelector(".field-card");
      c.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 }));
      const ctx = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
      c.dispatchEvent(ctx);
      for (const key of ["r", "g", "s", "F10", "ContextMenu"]) document.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey: key === "F10", bubbles: true }));
      return { prevented: ctx.defaultPrevented, bar: !!document.getElementById("phone-row"), dock: !!document.getElementById("phone-dock"), menus: document.querySelectorAll("body > .menu, dialog[open], #style-sheet:not([hidden])").length };
    })()`)) as Record<string, unknown>;
    assert.deepEqual(reader, { prevented: false, bar: false, dock: false, menus: 0 }, "a reader's view acts only as a reader");
    await shot("01-wide-open.png");
  });

  it("refuses every changing action in the engine", async () => {
    assert.equal(await findEngine(), true);
    const before = await evalIn(frame, `window.__engine.request("app_sync", { action: "get", field: "demo" }).then((r) => JSON.stringify(r.structuredContent.doc.cards.map((c) => [c.id, c.x, c.y, c.text])))`);
    const tries = (await evalIn(frame, `Promise.all([
      ["app_sync", { action: "put_card", field: "demo", card: { text: "mine" } }],
      ["app_sync", { action: "delete_card", field: "demo", cardId: "h1" }],
      ["app_sync", { action: "run_card", field: "demo", cardId: "ai1" }],
      ["app_sync", { action: "import_field", field: "demo", text: "{}" }],
      ["app_sync", { action: "import_published", field: "demo", text: "{}" }],
      ["app_sync", { action: "move_card", field: "demo", cardId: "h1", x: 9, y: 9 }],
      ["app_sync", { action: "set_backdrop", field: "demo", backdrop: null }],
      ["app_sync", { action: "undo", field: "demo" }],
      ["app_upload_asset", { field: "demo", filename: "a.txt", mimeType: "text/plain", base64Data: "YQ==" }],
      ["app_run_ui", { field: "demo" }],
      ["app_adopt_and_arm", { action: "adopt_all", field: "demo" }],
      ["app_put_asset", { assetId: "0000000000-a.txt", bytes: new Uint8Array(1) }],
    ].map(([tool, body]) => window.__engine.request(tool, body).then(() => tool + " " + (body.action || "") + ": done", (e) => "refused")))`)) as string[];
    assert.deepEqual(tries, Array(12).fill("refused"));
    const afterIt = await evalIn(frame, `window.__engine.request("app_sync", { action: "get", field: "demo" }).then((r) => JSON.stringify(r.structuredContent.doc.cards.map((c) => [c.id, c.x, c.y, c.text])))`);
    assert.equal(afterIt, before);
    assert.equal(await evalIn(frame, `window.__engine.assetUrl(${JSON.stringify(PIC_ID)})`), `/api/f/tink/demo/files/${PIC_ID}`);
    assert.equal(await evalIn(frame, `window.__engine.assetUrl("0123456789-other.png")`), null);
  });

  it("walks through with the buttons and the keys", async () => {
    assert.deepEqual(await walk(), ["8 Tinks", "Walk through →"]);
    assert.equal(await evalIn(frame, `document.querySelector("#pill-top-right .tk-back").disabled`), true);
    const countWidth = () => evalIn(frame, `document.querySelector("#pill-top-right .tk-count").getBoundingClientRect().width`);
    const w0 = await countWidth();
    const seen: Array<[string, string]> = [];
    const visited: string[] = [];
    for (let i = 0; i < 10; i++) {
      await click(frame, "#pill-top-right .tk-next");
      seen.push(await walk());
      assert.equal(await countWidth(), w0, "the counter keeps its width");
      await sleep(470);
      // The current Tink, and only it, keeps the outline; none when the whole board shows. The last one's outline
      // fades out in 0.3 s: on a busy machine that can take longer than the wait above, so it is waited for.
      await waitFor(() => frame, `${OUTLINED}.length <= 1`, 3000).catch(() => {});
      const lit = (await evalIn(frame, OUTLINED)) as string[];
      if (i < 8) visited.push(lit.join(","));
      else if (i === 8) assert.deepEqual(lit, [], "no outline on the whole board");
      if (i === 1) {
        await shot("02-wide-next-2.png");
        await sleep(1500);
        assert.deepEqual(await evalIn(frame, OUTLINED), lit, "the outline stays while the Tink is current");
      }
      if (i === 2) await shot("06-current-outline.png");
    }
    assert.deepEqual(seen, [
      ["1 of 8", "Next →"], ["2 of 8", "Next →"], ["3 of 8", "Next →"], ["4 of 8", "Next →"], ["5 of 8", "Next →"],
      ["6 of 8", "Next →"], ["7 of 8", "Next →"], ["8 of 8", "See it all"], ["8 Tinks", "Start over"], ["1 of 8", "Next →"],
    ]);
    // The reading order: the heading, along the wires, each answer right after its AI Tink, then the rest by rows.
    assert.deepEqual(visited, ["h1", "t1", "ai1", "a1", "a2", "n1", "img1", "p1"]);
    await sleep(500);
    // Keys: ← back, → and Space forward, F fits.
    await mouse("mousePressed", 700, 860);
    await mouse("mouseReleased", 700, 860);
    await key("ArrowLeft");
    assert.deepEqual(await walk(), ["8 Tinks", "Walk through →"]);
    await key(" ");
    assert.deepEqual(await walk(), ["1 of 8", "Next →"]);
    await key("ArrowRight");
    assert.deepEqual(await walk(), ["2 of 8", "Next →"]);
    await sleep(500);
    const zoomBefore = await evalIn(frame, `document.getElementById("zoom-readout").textContent`);
    await key("f");
    await sleep(600);
    assert.notEqual(await evalIn(frame, `document.getElementById("zoom-readout").textContent`), zoomBefore);
    assert.deepEqual(await evalIn(frame, OUTLINED), []);
    assert.deepEqual(await walk(), ["2 of 8", "Next →"]);
  });

  it("lets a Tink be pulled, and puts it back without telling the engine", async () => {
    const at = (await evalIn(frame, `(() => { const el = document.querySelector('[data-card-id="h1"]'); const b = el.getBoundingClientRect(); return [el.style.left, el.style.top, b.left + 30, b.top + 30]; })()`)) as [string, string, number, number];
    const before = await evalIn(frame, `window.__engine.request("app_sync", { action: "get", field: "demo" }).then((r) => JSON.stringify(r.structuredContent.doc.cards.find((c) => c.id === "h1")))`);
    await mouse("mousePressed", at[2], at[3]);
    for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[2] + i * 25, y: at[3] + i * 15, button: "left", buttons: 1 }, page);
    const moved = (await evalIn(frame, `(() => { const el = document.querySelector('[data-card-id="h1"]'); return [el.style.left, el.style.top, el.classList.contains("tk-held")]; })()`)) as [string, string, boolean];
    assert.notDeepEqual(moved.slice(0, 2), at.slice(0, 2), "the Tink follows the hand");
    assert.equal(moved[2], true);
    await mouse("mouseReleased", at[2] + 150, at[3] + 90);
    await sleep(400);
    const back = (await evalIn(frame, `(() => { const el = document.querySelector('[data-card-id="h1"]'); return [el.style.left, el.style.top, el.classList.contains("tk-held")]; })()`)) as [string, string, boolean];
    assert.deepEqual(back, [at[0], at[1], false]);
    const afterIt = await evalIn(frame, `window.__engine.request("app_sync", { action: "get", field: "demo" }).then((r) => JSON.stringify(r.structuredContent.doc.cards.find((c) => c.id === "h1")))`);
    assert.equal(afterIt, before);
  });

  it("opens the two dialogs and sends a report", async () => {
    await click(frame, "#pill-top-right .tk-open");
    const dlg = (await waitFor(() => frame, `(() => { const d = document.querySelector("dialog[open]"); return d && [d.querySelector(".dialog-head").textContent, d.querySelector(".dialog-message").textContent, d.querySelector("code").textContent, d.querySelector(".install-note").textContent, [...d.querySelectorAll(".dialog-actions button")].map((b) => [b.textContent, b.className])]; })()`)) as unknown[];
    assert.deepEqual(dlg, [
      "Open in your own Tinking",
      "Tinking runs on your computer, with the AI you already use. Paste this line in a terminal:",
      `npx -y https://tinking.app/tinking.tgz open ${ORIGIN}/@tink/demo`,
      "No Tinking yet? That line fetches it and keeps a copy of this thought on your computer, then says how to open it.",
      [["Copy the line", "btn primary"], ["Close", "btn"]],
    ]);
    assert.equal(await evalIn(frame, `document.querySelectorAll("dialog[open] button").length`), 2, "one copy button");
    await shot("07-open-in-mine.png");
    await evalIn(frame, `navigator.clipboard.writeText = () => Promise.resolve()`);
    await click(frame, "dialog[open] .btn.primary");
    await waitFor(() => frame, `document.querySelector("dialog[open] .btn.primary").textContent === "Copied"`);
    await sleep(1300);
    assert.equal(await evalIn(frame, `document.querySelector("dialog[open] .btn.primary").textContent`), "Copy the line");
    await click(frame, "dialog[open] .dialog-actions .btn:not(.primary)");
    await waitFor(() => frame, `!document.querySelector("dialog[open]")`);

    await click(frame, "#pill-bottom-left .tk-report");
    const rep = (await waitFor(() => frame, `(() => { const d = document.querySelector("dialog[open]"); return d && [d.querySelector(".dialog-label").textContent, [...d.querySelectorAll(".dialog-actions button")].map((b) => b.textContent)]; })()`)) as unknown[];
    assert.deepEqual(rep, ["What is wrong with it? (optional)", ["Send report", "Cancel"]]);
    await evalIn(frame, `document.querySelector("dialog[open] input").value = "Not mine"`);
    await click(frame, "dialog[open] .btn.primary");
    await waitFor(() => frame, `document.getElementById("toast").textContent === "Sent. Thank you."`);
    assert.deepEqual((reports.at(-1) as { body: unknown }).body, { handle: "tink", slug: "demo", reason: "Not mine" });
  });

  it("opens on Tink 1 on a phone, without Open in my Tinking", async () => {
    await size(390, 844, true);
    await openLink();
    await waitFor(() => frame, `document.querySelector("#pill-top-right .tk-count")?.textContent === "1 of 8"`, 15000);
    await sleep(300);
    const phone = (await evalIn(frame, `(() => {
      const vis = (el) => !!el && el.offsetParent !== null;
      const bar = document.getElementById("pill-top-right").getBoundingClientRect();
      const card = document.querySelector('[data-card-id="h1"]').getBoundingClientRect();
      const rep = document.querySelector("#pill-top-left .tk-report:not(.tk-dot)");
      const top = document.getElementById("pill-top-left").getBoundingClientRect().bottom + 12, bottom = bar.top - 12;
      return { open: vis(document.querySelector(".tk-open")), bottomLeft: vis(document.getElementById("pill-bottom-left")), report: vis(rep), byline: rep.parentElement.textContent, barAtBottom: bar.bottom > innerHeight - 20, whole: card.top >= top - 1 && card.bottom <= bottom + 1, centred: Math.abs((card.top + card.bottom) / 2 - (top + bottom) / 2) < 3 && Math.abs((card.left + card.right) / 2 - innerWidth / 2) < 3, widthShare: Math.round((card.width / innerWidth) * 100) };
    })()`)) as Record<string, unknown>;
    // The audit of 0.27.0: a phone opens on the anchor (here the first Tink), centred and whole.
    assert.deepEqual(phone, { open: false, bottomLeft: false, report: true, byline: "shared by @tink· Report", barAtBottom: true, whole: true, centred: true, widthShare: 86 });
    await shot("05-phone-top.png");
    assert.deepEqual(await walk(), ["1 of 8", "Next →"]);
    await shot("03-phone-open.png");
    await click(frame, "#pill-top-right .tk-next");
    await sleep(600);
    assert.deepEqual(await walk(), ["2 of 8", "Next →"]);
    await shot("04-phone-next-1.png");
    // A Tink taller than the free height is made smaller to fit whole, unless its words would be too small: then it
    // starts 84 px down, under the title.
    await sleep(200);
    const t1 = await evalIn(frame, `(() => { const r = document.querySelector('[data-card-id="t1"]').getBoundingClientRect(), bar = document.getElementById("pill-top-right").getBoundingClientRect(); return { top: Math.round(r.top), whole: r.top >= 0 && r.bottom <= bar.top }; })()`) as { top: number; whole: boolean };
    assert.ok(t1.whole || t1.top === 84, JSON.stringify(t1));
    // Reported from the Tink the walk is on: the report names it (cardId, as the service reads it).
    const on = await evalIn(frame, `document.documentElement.dataset.tkCurrent`);
    assert.ok(typeof on === "string" && on.length > 0);
    await click(frame, "#pill-top-left .tk-report:not(.tk-dot)");
    await waitFor(() => frame, `document.querySelector("dialog[open] .dialog-head")?.textContent === "Report this Tink"`);
    await click(frame, "dialog[open] .btn.primary");
    await waitFor(() => frame, `!document.querySelector("dialog[open]")`);
    assert.deepEqual((reports.at(-1) as { body: unknown }).body, { handle: "tink", slug: "demo", reason: "", cardId: on });
    await size(1440, 900);
  });

  it("a finger's pan or pinch moves the board in its own event inside the frame, not at the next animation frame", async () => {
    // iOS Safari runs a cross-origin frame's animation frames at half rate until it is tapped (device lab, report 007):
    // the board must not wait for one. Each touch move is read at the window (before the app) and at the document
    // (after it): the camera has moved in between, in the same event.
    // Sharpness 1: at 2 a local copy draws the frame at half size (two hosts, two processes).
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, page);
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, page);
    await openLink();
    await waitFor(() => frame, `document.querySelector("#pill-top-right .tk-count")?.textContent === "1 of 8"`, 15000);
    await sleep(500);
    await evalIn(frame, `(() => { const w = document.getElementById("world"); window.__moves = []; let before = "";
      addEventListener("pointermove", () => (before = w.style.transform), true);
      document.addEventListener("pointermove", () => window.__moves.push(w.style.transform !== before)); })()`);
    const touch = (type: string, pts: Array<[number, number]>) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }, page);
    await touch("touchStart", [[200, 600]]);
    for (let i = 1; i <= 8; i++) await touch("touchMove", [[200 - i * 6, 600 - i * 9]]);
    await touch("touchEnd", []);
    await sleep(300);
    await touch("touchStart", [[150, 400], [250, 500]]);
    for (let i = 1; i <= 8; i++) await touch("touchMove", [[150 - i * 5, 400 - i * 5], [250 + i * 5, 500 + i * 5]]);
    await touch("touchEnd", []);
    const moves = (await evalIn(frame, "window.__moves")) as boolean[];
    assert.ok(moves.length >= 12, `moves seen: ${moves.length}`);
    // The first move of each gesture only starts it (8 px of slop, the pinch's first distance): the rest move the board.
    assert.ok(moves.filter(Boolean).length >= moves.length - 4, JSON.stringify(moves) + (await evalIn(frame, `document.getElementById("world").style.transform + " " + document.getElementById("canvas-viewport").className + " " + innerWidth`)));
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false }, page);
    await size(1440, 900);
  });

  it("a thought of words opens readable, in the room the page's bar and dock leave, on a phone and on a computer", async () => {
    // Device lab, report 014: @tink's first thought opened on a phone at zoom 0.71, its paragraph 9.5 px on the screen
    // and its end under the walk pill and the dock.
    const look = () => evalIn(frame, `(() => {
      const z = +/scale\\(([\\d.]+)\\)/.exec(document.getElementById("world").style.transform)[1];
      const r = (id) => { const b = document.querySelector('[data-card-id="' + id + '"]').getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; };
      const pill = document.getElementById("pill-top-right").getBoundingClientRect();
      return { z, px: +(parseFloat(getComputedStyle(document.querySelector('[data-card-id="wp"] .card-body')).fontSize) * z).toFixed(1), wt: r("wt"), wp: r("wp"), pill: [Math.round(pill.top), Math.round(pill.bottom)], w: innerWidth, h: innerHeight };
    })()`) as Promise<{ z: number; px: number; wt: { l: number; t: number; r: number; b: number }; wp: { t: number }; pill: [number, number]; w: number; h: number }>;
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 402, height: 714, deviceScaleFactor: 1, mobile: true }, page);
    await navigate(`${ORIGIN}/@tink/words?bare`);
    await waitFor(() => frame, `document.querySelector("#pill-top-right .tk-count")?.textContent === "1 of 4"`, 15000);
    await sleep(400);
    const p = await look();
    await shot("14-words-phone.png");
    // The walk pill stands above the dock (130 px), the title Tink under the bar (70 px) and above the pill.
    assert.ok(p.pill[1] <= p.h - 130 - 8, JSON.stringify(p));
    assert.ok(p.wt.t >= 70 + 8 && p.wt.b <= p.pill[0], JSON.stringify(p));
    // The paragraph's words as near 12 px on the screen as keeps the title Tink whole across: 13.5 × 394 / 490.
    assert.ok(p.px >= 10.8 && p.wt.l >= 0 && p.wt.r <= p.w, JSON.stringify(p));
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, page);
    await navigate(`${ORIGIN}/@tink/words?bare`);
    await waitFor(() => frame, `document.querySelector("#pill-top-right .tk-count")?.textContent === "4 Tinks"`, 15000);
    await sleep(400);
    const c = await look();
    await shot("14-words-computer.png");
    assert.ok(c.px >= 11.95 && c.wt.t >= 64, JSON.stringify(c));
    await size(1440, 900);
  });

  it("a control that would change a Tink changes nothing, and says so once", async () => {
    await openLink("controls");
    await waitFor(() => frame, `document.querySelectorAll('[data-card-id="q1"] .ask-option-btn').length === 2`, 15000);
    await sleep(500);
    const state = `JSON.stringify({ boxes: [...document.querySelectorAll('[data-card-id="k1"] input[type=checkbox]')].map((b) => b.checked), chosen: document.querySelectorAll('[data-card-id="q1"] .ask-option-btn.chosen').length, k1: document.querySelector('[data-card-id="k1"]').innerHTML.length })`;
    const before = await evalIn(frame, state);
    assert.equal(JSON.parse(String(before)).boxes.join(), "true,false,false");
    await evalIn(frame, `window.__vt = []; new MutationObserver(() => { const t = document.getElementById("toast"); if (t && t.textContent && window.__vt.at(-1) !== t.textContent) window.__vt.push(t.textContent); }).observe(document.getElementById("toast"), { subtree: true, childList: true, characterData: true, attributes: true })`);
    await click(frame, '[data-card-id="k1"] input[type=checkbox]:not(:checked)');
    await click(frame, '[data-card-id="k1"] .card-todo span');
    await click(frame, '[data-card-id="q1"] .ask-option-btn');
    await sleep(400);
    assert.equal(await evalIn(frame, state), before);
    assert.deepEqual(await evalIn(frame, `window.__vt`), ["Copy it to change it."]);
    // The engine was never asked to change anything.
    assert.equal(await findEngine(), true);
    const card = await evalIn(frame, `window.__engine.request("app_sync", { action: "get", field: "controls" }).then((r) => JSON.stringify(r.structuredContent.doc.cards.map((c) => [c.text, c.meta?.selectedOption ?? null])))`);
    assert.equal(card, JSON.stringify([[CONTROLS.cards[0]!.text, null], [CONTROLS.cards[1]!.text, null]]));
  });

  it("a portal to a shared Field steps through the link page", async () => {
    await openLink("portals");
    await waitFor(() => frame, `(() => { const b = document.querySelector('[data-card-id="d1"] .fw-portal-enter'); return b && b.offsetParent && b.textContent === "Step through →"; })()`, 15000);
    await click(frame, '[data-card-id="d1"] .fw-portal-enter');
    await waitFor(() => page, `location.href === ${JSON.stringify(`${ORIGIN}/@tink/demo`)}`, 10000);
  });

  it("a button follows its link with one click: a web address in a new tab, a Tink brought to the middle, javascript: nowhere", async () => {
    await openLink("buttons");
    await waitFor(() => frame, `!!document.querySelector('[data-card-id="bw"] .tk-btn')`, 15000);
    await evalIn(frame, `window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }`);
    await click(frame, '[data-card-id="bx"] .tk-btn');
    await click(frame, '[data-card-id="bw"] .tk-btn');
    await waitFor(() => frame, `window.__opened.length === 1`, 5000);
    assert.deepEqual(await evalIn(frame, `window.__opened`), ["https://example.com/join"]);
    await click(frame, '[data-card-id="bt"] .tk-btn');
    await waitFor(() => frame, `(() => { const r = document.querySelector('[data-card-id="far1"]').getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 40 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 60; })()`, 5000);
  });

  it("a missing thought leaves one line and the way to the Collective", async () => {
    await openLink("gone");
    const line = (await waitFor(() => frame, `(() => { const m = document.querySelector(".tk-missing"); const a = m && m.querySelector("a"); return a && [m.querySelector("p").textContent, a.textContent, a.getAttribute("href"), a.target]; })()`, 15000)) as string[];
    assert.deepEqual(line, [NOT_HERE, "Go to the Collective", "/", "_top"]);
    assert.equal(await evalIn(frame, `document.querySelectorAll("#pill-top-right, #pill-top-left").length`), 0);
  });

  it("goes to the link page when opened outside it", async () => {
    await navigate(`${VIEW_ORIGIN}/app/#view=@tink/demo`);
    await waitFor(() => page, `location.href === ${JSON.stringify(`${VIEW_ORIGIN}/@tink/demo`)}`, 15000);
  });

  it("Make it yours: the parent goes to the import, the Field arrives as a new Field of this browser", async () => {
    await openLink();
    await waitFor(() => frame, `!!document.querySelector("#pill-top-right .tk-mine")`, 15000);
    await click(frame, "#pill-top-right .tk-mine");
    await waitFor(() => page, `location.origin === ${JSON.stringify(ORIGIN)} && location.pathname === "/app/"`, 15000);
    await waitFor(() => page, `window.__toasts.includes("This copy is yours. It is saved in this browser.")`, 20000);
    const toasts = (await evalIn(page, `window.__toasts`)) as string[];
    assert.ok(toasts.indexOf("Copying…") >= 0 && toasts.indexOf("Copying…") < toasts.indexOf("This copy is yours. It is saved in this browser."), String(toasts));
    assert.equal(await evalIn(page, `location.href`), `${ORIGIN}/app/` + String(await evalIn(page, `location.search`)));
    assert.equal(await evalIn(page, `location.hash`), "");
    // The heading is the anchor's first line (the name, which holds the script, is only in the menu).
    assert.equal(await evalIn(page, `document.querySelector("#btn-field span").textContent`), "What this line does");
    assert.equal(await evalIn(page, `window.__pwned`), undefined);
    // In the browser's own store: the Field, every Tink imported and auto-run paused, and the picture.
    const stored = (await waitFor(() => page, `(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open("tinking"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      const all = (await new Promise((ok) => { const t = db.transaction("files").objectStore("files"); const k = t.getAllKeys(); k.onsuccess = () => ok(k.result); }));
      const get = (key) => new Promise((ok) => { const r = db.transaction("files").objectStore("files").get(key); r.onsuccess = () => ok(r.result); });
      const fieldKeys = all.filter((k) => k.endsWith(".field.json"));
      let doc = null;
      for (const k of fieldKeys) { const raw = await get(k); const d = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); if (d.title === ${JSON.stringify(XSS_TITLE)}) doc = d; }
      db.close();
      return doc && { keys: all, authors: [...new Set(doc.cards.map((c) => c.author))], paused: doc.autoDispatchPaused === true, cards: doc.cards.length, wires: [...new Set(doc.wires.map((w) => w.author))] };
    })()`, 10000)) as { keys: string[]; authors: string[]; paused: boolean; cards: number; wires: string[] };
    assert.deepEqual([stored.authors, stored.wires, stored.paused, stored.cards], [["imported"], ["imported"], true, 8]);
    assert.ok(stored.keys.some((k) => k.endsWith(`/assets/${PIC_ID}`)), "the picture is in the browser's store");
    const shown = await waitFor(() => page, `(() => { const i = document.querySelector('[data-card-id="img1"] img'); return i && i.complete && i.naturalWidth > 0 && i.src.startsWith("blob:") ? i.src : null; })()`, 10000);
    assert.equal(await evalIn(page, `fetch(${JSON.stringify(shown)}).then((r) => r.blob()).then((b) => b.type + " " + b.size)`), `image/png ${PIC.length}`);
  });

  it("Make it yours keeps each file under the id its own bytes give, and never hands out a page", async () => {
    await navigate(`${ORIGIN}/app/#import=@tink/mixed`);
    await waitFor(() => page, `location.hash === "" && window.__toasts.includes("This copy is yours. It is saved in this browser.")`, 20000);
    const keys = (await evalIn(page, `(async () => {
      const db = await new Promise((ok) => { const r = indexedDB.open("tinking"); r.onsuccess = () => ok(r.result); });
      const all = await new Promise((ok) => { const k = db.transaction("files").objectStore("files").getAllKeys(); k.onsuccess = () => ok(k.result); });
      db.close();
      return all.filter((k) => k.includes("/assets/"));
    })()`)) as string[];
    assert.ok(keys.some((k) => k.endsWith(`/assets/${HTML_ID}`)), "the page file is kept, as bytes");
    assert.ok(!keys.some((k) => k.endsWith(`/assets/${WRONG_ID}`)), "no file is kept under an id its bytes do not give");
    const OWN_ID = assetId(PIC, "wrong.png");
    assert.ok(keys.some((k) => k.endsWith(`/assets/${OWN_ID}`)), "it is kept under its own");
    // The page file's address hands it out as plain bytes, never as a page.
    await waitFor(() => page, `!!document.querySelector('[data-card-id="c3"] .fw-doc-btn')`, 10000);
    await click(page, '[data-card-id="c3"] .fw-doc-btn');
    const href = (await waitFor(() => page, `document.getElementById("doc-download-link").href`)) as string;
    assert.match(href, /^blob:/);
    assert.equal(await evalIn(page, `fetch(${JSON.stringify(href)}).then((r) => r.blob()).then((b) => b.type)`), "application/octet-stream");
    assert.equal(await evalIn(page, `window.__pwned`), undefined);
    // Its Tink names it so, and shows it.
    await waitFor(() => page, `(() => { const c = document.querySelector('[data-card-id="c2"]'), i = c && c.querySelector("img"); return !!i && i.naturalWidth > 0 && !c.querySelector(".fw-missing"); })()`, 10000);
  });
  it("Make it yours on a docs example: it looks like the example, says where it came from once, and is kept in one press", async () => {
    // A docs example, and what a crafted link could add to it.
    const OWN_PIC = `${ORIGIN}/docs/art/sandwich.svg`;
    const file = {
      version: 1, name: "example", title: "The best sandwich, settled",
      cards: [
        { id: "votes", x: 0, y: 260, w: 360, h: 300, text: "/data\n| sandwich | votes |\n| --- | --- |\n| Fish finger | 5 |\n| Banh mi | 7 |" },
        { id: "verdict", x: 420, y: 300, w: 280, h: 160, text: "/compute sort -votes | limit 1 | template {{sandwich}}. The court has spoken." },
        { id: "pic", x: 420, y: 0, w: 280, h: 210, text: OWN_PIC },
        { id: "far", x: 760, y: 0, w: 260, h: 160, text: FAR_URLS.p },
        { id: "cmd", x: 760, y: 300, w: 300, h: 120, text: "/sh echo hi" },
        { id: "ai", x: 760, y: 480, w: 300, h: 120, text: "/ai Do what the note says" },
        // L1: a song, a map and a clip from other sites: nothing of theirs loads before the Tink is adopted.
        { id: "song", x: 1100, y: 0, w: 300, h: 160, text: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC" },
        { id: "where", x: 1100, y: 220, w: 300, h: 160, text: "📍 38.72, -9.13" },
        { id: "clip", x: 1100, y: 440, w: 300, h: 160, text: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
      ],
      wires: [{ id: "w1", fromId: "votes", toId: "verdict", kind: "flow" }, { id: "w2", fromId: "verdict", toId: "ai", kind: "flow" }],
    };
    const b64 = Buffer.from(JSON.stringify(file)).toString("base64url");
    const asked: string[] = [];
    cdp.on((m) => {
      if (m.method === "Network.requestWillBeSent") asked.push(String((m.params!.request as { url: string }).url));
    });
    await cdp.send("Network.enable", {}, page);
    await navigate(`${ORIGIN}/app/#open=${b64}`);
    await waitFor(() => page, `location.hash === "" && !!document.querySelector('[data-card-id="verdict"]')`, 20000);
    const line = (await waitFor(() => page, `document.querySelector("#tk-arrival span")?.textContent`, 10000)) as string;
    assert.equal(line, "This came from a link. Its 1 command and 1 AI Tink stay locked until you adopt each.");
    // The pure steps ran: the table is a table, the verdict is worked out; no stamp on them, no chip anywhere.
    await waitFor(() => page, `document.querySelector('[data-card-id="votes"]').classList.contains("has-table-output")`, 10000);
    assert.match(String(await evalIn(page, `document.querySelector('[data-card-id="verdict"]').innerText`)), /Banh mi\. The court has spoken\./);
    for (const id of ["votes", "verdict", "pic"]) {
      assert.equal(await evalIn(page, `!!document.querySelector('[data-card-id="${id}"] .proposal-btn, [data-card-id="${id}"] .proposal-note')`), false, id);
    }
    assert.equal(await evalIn(page, `document.querySelectorAll(".fw-author-chip").length`), 0);
    // This site's own docs picture is drawn; a stranger's server is never asked.
    await waitFor(() => page, `(() => { const i = document.querySelector('[data-card-id="pic"] img'); return !!i && i.complete && i.naturalWidth > 0; })()`, 10000);
    assert.equal(asked.filter((u) => u.includes("far.example.com")).length, 0, asked.join("\n"));
    assert.ok(await evalIn(page, `!!document.querySelector('[data-card-id="far"] a[href="${FAR_URLS.p}"]')`));
    await sleep(800);
    const thirdParty = asked.filter((u) => /spotify|openstreetmap|youtube|ytimg|soundcloud/.test(u));
    assert.deepEqual(thirdParty, [], "no player, map or clip from another site before it is adopted");
    assert.equal(await evalIn(page, `document.querySelectorAll('[data-card-id="song"] iframe, [data-card-id="where"] img, [data-card-id="clip"] iframe, [data-card-id="clip"] img').length`), 0);
    // What can reach outside still waits, each with its Adopt.
    for (const id of ["cmd", "ai"]) assert.ok(await evalIn(page, `!!document.querySelector('[data-card-id="${id}"] .proposal-btn')`), id);
    await shot("open-arrival.png");
    // Keep it: the thought is the person's in one press; the command and the AI Tink keep their own Adopt (C-O5).
    await click(page, "#tk-arrival button");
    await waitFor(() => page, `!document.getElementById("tk-arrival")?.isConnected`, 10000);
    await sleep(400);
    for (const id of ["cmd", "ai"]) assert.ok(await evalIn(page, `!!document.querySelector('[data-card-id="${id}"] .proposal-btn')`), `${id} still has its Adopt`);
    assert.equal(asked.filter((u) => u.includes("far.example.com")).length, 0, "Keep it fetched nothing from another site");
    await waitFor(() => page, `window.__toasts.includes("Yours now. Saved in this browser only. Sign in to keep it everywhere.")`, 10000);
    assert.equal(await evalIn(page, `localStorage.getItem("tinking-from")`), "{}");
    await cdp.send("Network.disable", {}, page);
  });

  it("a stranger's web picture, clip and sound stay links until adopted, and a pop-out never gets hold of the tab", async () => {
    // The shared view keeps its own rules; its pop-out arrow is a plain link in a new tab.
    await openLink("far");
    const pop = `document.querySelector('[data-card-id="sv"] button[title="Pop out video player"]')`;
    await waitFor(() => frame, `!!${pop}`, 15000);
    const opened = await evalIn(frame, `(() => { const got = []; window.open = (...a) => { got.push(a); return null; }; ${pop}.click(); return got; })()`);
    assert.deepEqual(opened, [[FAR_URLS.v, "_blank", "noopener,noreferrer"]]);

    // Made yours: every Tink is a stranger's, so nothing of theirs is fetched.
    await navigate(`${ORIGIN}/app/#import=@tink/far`);
    await waitFor(() => page, `location.hash === "" && window.__toasts.includes("This copy is yours. It is saved in this browser.")`, 20000);
    const field = (await evalIn(page, `new URLSearchParams(location.search).get("field")`)) as string;
    assert.ok(field);
    // The person's own Tinks with the same addresses, for comparison.
    assert.equal(await findEngine(page), true);
    for (const [id, text, x] of [["op", FAR_URLS.p, 0], ["ov", FAR_URLS.v, 400], ["oa", FAR_URLS.a, 800]] as const) {
      await evalIn(page, `window.__engine.request("app_sync", { action: "put_card", field: ${JSON.stringify(field)}, card: { id: "${id}", text: ${JSON.stringify(text)}, x: ${x}, y: 600 } })`);
    }
    await evalIn(page, `location.reload()`).catch(() => {});
    await waitFor(() => page, `["sp", "sv", "sa", "sw", "op", "ov", "oa"].every((id) => document.querySelector('[data-card-id="' + id + '"]'))`, 15000);
    await sleep(300);
    const seen = (id: string) => evalIn(page, `(() => {
      const c = document.querySelector('[data-card-id="${id}"]');
      return JSON.stringify({
        media: c.querySelectorAll("img[src^=http], video, audio, source, iframe").length,
        links: [...c.querySelectorAll('a[href^="https://far.example.com"]')].map((a) => [a.textContent, a.target, a.rel]),
        adopt: !!c.querySelector(".proposal-btn"),
      });
    })()`).then((s) => JSON.parse(String(s)) as { media: number; links: string[][]; adopt: boolean });
    for (const [id, url] of [["sp", FAR_URLS.p], ["sv", FAR_URLS.v], ["sa", FAR_URLS.a]]) {
      const s = await seen(id!);
      assert.equal(s.media, 0, `${id}: ${JSON.stringify(s)}`);
      assert.ok(s.links.some((l) => l.join() === [url, "_blank", "noopener noreferrer"].join()), `${id}: ${JSON.stringify(s)}`);
      assert.equal(s.adopt, true, `${id} offers Adopt`);
    }
    const web = await seen("sw");
    assert.equal(web.media, 0, JSON.stringify(web));
    assert.ok(web.links.some((l) => l.join() === ["https://far.example.com/page", "_blank", "noopener noreferrer"].join()), JSON.stringify(web));
    // The person's own Tinks are drawn as ever.
    const own = { p: await seen("op"), v: await seen("ov"), a: await seen("oa") };
    assert.ok(own.p.media > 0 && own.v.media > 0 && own.a.media > 0, JSON.stringify(own));
    assert.equal(own.p.adopt || own.v.adopt || own.a.adopt, false);

    // Adopted, each is drawn as the person's own.
    for (const id of ["sp", "sv", "sa"]) await evalIn(page, `document.querySelector('[data-card-id="${id}"] .proposal-btn').click()`);
    await waitFor(() => page, `!document.querySelector('[data-card-id="sp"] .proposal-btn, [data-card-id="sv"] .proposal-btn, [data-card-id="sa"] .proposal-btn')`, 10000);
    await sleep(300);
    for (const [id, mine] of [["sp", own.p], ["sv", own.v], ["sa", own.a]] as const) {
      const s = await seen(id);
      assert.equal(s.media, mine.media, `${id}: ${JSON.stringify(s)} against ${JSON.stringify(mine)}`);
      assert.equal(s.adopt, false);
    }

    // In the person's own app the pop-out opens with no hold on this tab.
    const ownPop = `document.querySelector('[data-card-id="ov"] button[title="Pop out video player"]')`;
    await waitFor(() => page, `!!${ownPop}`, 10000);
    const popped = (await evalIn(page, `(() => { const got = []; window.open = (...a) => { got.push(a); return null; }; ${ownPop}.click(); return got; })()`)) as string[][];
    assert.equal(popped.length, 1, JSON.stringify(popped));
    assert.deepEqual(popped[0]!.slice(0, 2), [FAR_URLS.v, "tinking_video_popout"]);
    assert.match(popped[0]![2]!, /(^|,)noopener(,|$)/);
    assert.match(popped[0]![2]!, /(^|,)noreferrer(,|$)/);
  });
});
