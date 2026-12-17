// The thought view, in a real (headless) browser (the owner's points of 17 December):
// E. words: they wrap first, then the Tink grows to its longest word (up to a limit), then the word breaks;
//    never cut off at the sides, at any size, look, script or width, in the app and the shared view.
// The harness is textbtn.test.ts's (the built site at /app/, the test's thoughts at /api/f/tink/<slug>).
//
// Needs a Chromium-family browser; skipped without one. VIEW_PORT moves the server (the browser's is one
// above). VIEW_SHOTS=<dir> saves screenshots.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { createHash } from "node:crypto";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.VIEW_PORT) || 8412;
const CDP_PORT = PORT + 1;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const BROWSER = [
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p));
const SHOTS = process.env.VIEW_SHOTS || "";

// ---- E: words of every size, look and script ----
const SIZES = [10, 16, 24, 32, 48, 64, 80, 96];
const PRESETS = ["classic", "typewriter", "strong", "serif", "neon", "marker"] as const;
const SAYINGS = ["Hello there friend", "Incomprehensibilities", "https://example.com/a/long/path", "🌍🔥✨🚀🎉", "שלום עולם גדול", "Wide words wrap"];
const tink = (id: string, x: number, y: number, text: string, ts: Record<string, unknown>, more: Record<string, unknown> = {}) =>
  ({ id, x, y, w: 240, h: 80, color: "paper", boxId: null, text, ...more, meta: { textStyle: ts, ...((more.meta as object) ?? {}) } });
const words = [
  ...SIZES.flatMap((size, r) => PRESETS.map((preset, c) => tink(`w-${size}-${preset}`, c * 1000, r * 1400, SAYINGS[c]!, { size, preset }))),
  tink("w-label", 0, 12000, "Labelwordthatislong", { size: 56, bg: "solid" }),
  tink("w-button", 1000, 12000, "/button Enormous\nhttps://example.com", { size: 48, shape: "pill" }),
  // Sized by hand: it keeps its width while its words fit, and grows only for a word that cannot.
  { ...tink("w-hand", 2000, 12000, "Short words fit here", { size: 16 }), w: 180, meta: { userResized: true, textStyle: { size: 16 } } },
  { ...tink("w-hand-big", 3000, 12000, "Narrowness", { size: 40 }), w: 150, meta: { userResized: true, textStyle: { size: 40 } } },
  tink("w-plain", 4000, 12000, "A plain Tink with plain words keeps the width it always had.", {}),
];
// ---- J: wires to every side, straight, curved and bent round a Tink in the way ----
const spot = (id: string, x: number, y: number, text = id) => ({ id, x, y, w: 200, h: 70, color: "paper", boxId: null, text });
const wire = (id: string, fromId: string, toId: string, more: Record<string, unknown> = {}) => ({ id, fromId, toId, kind: "flow", label: "", author: "user", armedHash: null, ...more });
const hub = [spot("h", 600, 400, "Hub"), spot("n", 600, 0), spot("e", 1200, 380), spot("s", 640, 900), spot("w", 0, 460), spot("far", 1500, 1200), spot("block", 1000, 760, "In the way")];
const wires = [
  wire("to-n", "h", "n"), wire("to-e", "h", "e"), wire("to-s", "h", "s"), wire("to-w", "h", "w"),
  wire("from-n", "n", "h", { fromSide: "right", toSide: "top" }), wire("curve", "w", "far", { fromSide: "bottom", toSide: "left" }),
  wire("bent", "h", "far"), wire("back", "e", "h", { kind: "yes" }),
];
// ---- K: faces in search, and files that never arrived ----
function png(w: number, h: number): Buffer {
  const crc = (buf: Buffer) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4), sum = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]);
    len.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, sum]);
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
const PIC_ID = `${createHash("sha256").update(PIC).digest("hex").slice(0, 10)}-image.png`;
const GONE_ID = "0123456789-image.png", GONE_SOUND = "abcdef0123-recording.webm";
const att = (assetId: string, name: string, mimeType: string, kind: string) => ({ assetId, name, mimeType, sizeBytes: 1000, kind, createdAt: "2026-12-13T00:00:00.000Z" });
const faces = [
  { ...spot("k-pic", 0, 0, `image.png\n[[file:assets/${PIC_ID}]]`), h: 210, meta: { attachments: [att(PIC_ID, "image.png", "image/png", "image")] } },
  { ...spot("k-words", 400, 0, `Beach day\n[[file:assets/${PIC_ID}]]`), h: 210, meta: { attachments: [att(PIC_ID, "image.png", "image/png", "image")] } },
  { ...spot("k-gone", 0, 400, `[[file:assets/${GONE_ID}]]`), h: 210, meta: { attachments: [att(GONE_ID, "image.png", "image/png", "image")] } },
  { ...spot("k-sound", 400, 400, `Morning birds\n[[file:assets/${GONE_SOUND}]]`), meta: { attachments: [att(GONE_SOUND, "recording.webm", "audio/webm", "audio")] } },
];
const FILES: Record<string, Buffer> = { [PIC_ID]: PIC };
const FIELDS: Record<string, { cards: unknown[] } & Record<string, unknown>> = {
  faces: { published: 1, name: "faces", title: "Faces", cards: faces, boxes: [], wires: [] },
  words: { published: 1, name: "words", title: "Words", cards: words, boxes: [], wires: [] },
  wires: { published: 1, name: "wires", title: "Wires", cards: hub, boxes: [], wires },
};

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const p = new URL(req.url || "/", ORIGIN).pathname;
    if (p === "/app/" || p === "/app/sw.js") {
      res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(siteDir, p.endsWith(".js") ? "sw.js" : "index.html")));
      return;
    }
    const m = /^\/api\/f\/tink\/([a-z0-9-]+)$/.exec(p);
    if (m && FIELDS[m[1]!]) {
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify({ field: FIELDS[m[1]!], by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" }));
      return;
    }
    if (p.startsWith("/frame/")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><title>frame</title><iframe src="/app/#view=@tink/${p.slice(7)}" style="width:1200px;height:760px;border:0"></iframe>`);
      return;
    }
    const fm = /^\/api\/f\/tink\/[a-z0-9-]+\/files\/([^/]+)$/.exec(p);
    if (fm && FILES[decodeURIComponent(fm[1]!)]) {
      res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*" });
      res.end(FILES[decodeURIComponent(fm[1]!)]);
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
  };
}

type Msg = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string } };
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
async function click(at: Pt, count = 1): Promise<void> {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
  for (let c = 1; c <= count; c++) {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: c });
    }
  }
  await sleep(300);
}
/** The middle of the visible button with these words inside `within`. */
async function spotText(within: string, text: string): Promise<Pt> {
  const at = await js<Pt | null>(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(within)} + " button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0);
    if (!el) return null;
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const b = el.getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  })()`);
  assert.ok(at, `no "${text}" in ${within}`);
  return at;
}
const buttonAt = (id: string) => js<Pt>(`(() => { const b = document.querySelector('[data-card-id="${id}"] .tk-btn').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  const { data } = (await send("Page.captureScreenshot", { format: "png" })) as { data: string };
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}

async function openApp(slug: string, width: number, height: number, { phone = false, theme = "" } = {}): Promise<void> {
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
  if (theme) await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("tinking:theme",${JSON.stringify(theme)})}catch(e){}` });
  // A web address a button opens is noted, not opened.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__opened=[];window.open=(u)=>{window.__opened.push(String(u));return null}` });
  await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/${slug}` });
  await until(`document.querySelectorAll(".field-card").length === ${FIELDS[slug]!.cards.length}`, `the ${slug} thought`);
  await sleep(600);
}
/** Fit everything on screen (the zoom cluster's Fit). */
async function fit(): Promise<void> {
  await js(`document.getElementById("btn-fit").click()`);
  await sleep(700);
}

/** Every Tink's words: where each word's boxes fall against its Tink's sides, and whether a word broke over lines. */
const WORDS_JS = `(() => {
  const out = {};
  for (const c of document.querySelectorAll(".field-card")) {
    const cr = c.getBoundingClientRect(), z = cr.width / c.offsetWidth;
    let left = 0, right = 0;
    const broken = [];
    const walk = document.createTreeWalker(c.querySelector(".tk-btn") || c.querySelector(".card-body") || c, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode()); ) {
      for (const m of n.data.matchAll(/\\S+/g)) {
        const r = document.createRange();
        r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const rs = [...r.getClientRects()].filter((x) => x.width > 0);
        for (const x of rs) { left = Math.max(left, (cr.left - x.left) / z); right = Math.max(right, (x.right - cr.right) / z); }
        if (new Set(rs.map((x) => Math.round(x.top))).size > 1) broken.push(m[0]);
      }
    }
    out[c.dataset.cardId] = { left: Math.round(left), right: Math.round(right), broken, w: c.offsetWidth };
  }
  return out;
})()`;
type Words = Record<string, { left: number; right: number; broken: string[]; w: number }>;

function checkWords(got: Words, where: string): void {
  for (const c of words) {
    const g = got[c.id];
    assert.ok(g, `${where}: ${c.id} is drawn`);
    assert.ok(g.left <= 1 && g.right <= 1, `${where}: ${c.id}'s words stay inside it (${g.left} px out on the left, ${g.right} on the right)`);
    // A word breaks only once the Tink is as wide as it may grow.
    // A link in small words breaks where it must, as it always has (a Tink full of long links does not widen).
    const size = (c.meta as { textStyle?: { size?: number } }).textStyle?.size ?? 13.5;
    const broken = g.broken.filter((x) => !(size < 17 && /^[a-z]+:/i.test(x)));
    if (broken.length) assert.ok(g.w >= 640, `${where}: ${c.id} broke ${broken.join(", ")} at ${g.w} px wide`);
  }
}

/** Each wire's head and line end, in the canvas's own units, against the Tink it reaches. */
const HEADS_JS = `((toOf) => {
  const out = {};
  for (const g of document.querySelectorAll("#wire-layer .wire-group")) {
    const line = g.querySelector(".wire-path"), head = g.querySelector(".wire-arrow");
    const n = head.getAttribute("d").match(/-?[\\d.]+/g).map(Number);
    const L = line.getTotalLength(), e = line.getPointAtLength(L), e0 = line.getPointAtLength(Math.max(0, L - 6));
    const to = document.querySelector('[data-card-id="' + toOf[g.dataset.wireId] + '"]');
    out[g.dataset.wireId] = { tri: [[n[0], n[1]], [n[2], n[3]], [n[4], n[5]]], end: [e.x, e.y], before: [e0.x, e0.y], width: parseFloat(getComputedStyle(line).strokeWidth),
      card: [parseFloat(to.style.left), parseFloat(to.style.top), to.offsetWidth, to.offsetHeight] };
  }
  return out;
})(${JSON.stringify(Object.fromEntries(wires.map((w) => [w.id, w.toId])))})`;
type Head = { tri: number[][]; end: number[]; before: number[]; width: number; card: number[] };
function checkHeads(got: Record<string, Head>, where: string): void {
  assert.deepEqual(Object.keys(got).sort(), wires.map((w) => w.id).sort(), `${where}: every wire drawn`);
  for (const [id, h] of Object.entries(got)) {
    const [t, b1, b2] = h.tri as [number[], number[], number[]];
    // The line ends inside the head, clear of its sides by more than half the line's thickness.
    const side = (p: number[], q: number[]) => {
      const len = Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!);
      return ((q[0]! - p[0]!) * (h.end[1]! - p[1]!) - (q[1]! - p[1]!) * (h.end[0]! - p[0]!)) / len;
    };
    const ds = [side(t, b1), side(b1, b2), side(b2, t)];
    const inside = ds.every((d) => d > 0) || ds.every((d) => d < 0);
    assert.ok(inside, `${where}: ${id}'s line ends inside its head`);
    assert.ok(Math.min(Math.abs(ds[0]!), Math.abs(ds[2]!)) > h.width / 2, `${where}: ${id}'s line (${h.width} thick) shows nowhere beside its head (${ds.map((d) => d.toFixed(1))})`);
    // The line arrives along the head's axis.
    const ax = [t[0]! - (b1[0]! + b2[0]!) / 2, t[1]! - (b1[1]! + b2[1]!) / 2], dl = [h.end[0]! - h.before[0]!, h.end[1]! - h.before[1]!];
    const cos = (ax[0]! * dl[0]! + ax[1]! * dl[1]!) / (Math.hypot(ax[0]!, ax[1]!) * Math.hypot(dl[0]!, dl[1]!));
    assert.ok(cos > 0.99, `${where}: ${id}'s head points the way its line goes (${cos.toFixed(3)})`);
    // The tip touches the Tink: on it, within 4 of its edge.
    const [x, y, w, hh] = h.card as [number, number, number, number];
    const inX = t[0]! >= x - 0.5 && t[0]! <= x + w + 0.5, inY = t[1]! >= y - 0.5 && t[1]! <= y + hh + 0.5;
    const edge = Math.min(Math.abs(t[0]! - x), Math.abs(t[0]! - x - w), Math.abs(t[1]! - y), Math.abs(t[1]! - y - hh));
    assert.ok(inX && inY && edge <= 4, `${where}: ${id}'s tip touches its Tink (${t.map((v) => v.toFixed(1))} against ${h.card})`);
  }
}

describe("the thought view, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-thought-view-"));
    const siteDir = path.join(tmp, "app");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    server = http.createServer(serve(siteDir));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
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
    await new Promise((r) => (server ? server.close(r) : r(null)));
    fs.rmSync(tmp, { recursive: true, force: true });
  });


  it("E1. words wrap, then the Tink grows to its longest word, then the word breaks: never cut off at the sides", async () => {
    for (const [w, h, phone] of [[1280, 800, false], [390, 844, true], [320, 640, true]] as const) {
      await openApp("words", w, h, { phone });
      await fit();
      const got = await js<Words>(WORDS_JS);
      checkWords(got, `${w}x${h}`);
      // Grown only as far as needed: a big word grew its Tink; small words left it as it was.
      assert.equal(got["w-10-classic"]!.w, 240, "small words leave the Tink as it was");
      const big = got["w-96-classic"]!;
      assert.ok(big.w > 240 && big.w < 640 && big.broken.length === 0, `big words wrap, and the Tink grows only to the longest (${big.w})`);
      assert.equal(got["w-hand"]!.w, 180, "sized by hand, it keeps its width while its words fit");
      assert.ok(got["w-hand-big"]!.w > 150 && got["w-hand-big"]!.broken.length === 0, `sized by hand, it grows for a word that cannot fit (${got["w-hand-big"]!.w})`);
      assert.equal(got["w-plain"]!.w, 240, "a plain Tink keeps its width");
      await shot(`E-words-${w}`);
    }
  });

  it("J. a wire's line ends inside its head and the tip touches the Tink: every side, curve, zoom and thickness", async () => {
    await openApp("wires", 1280, 800);
    await fit();
    checkHeads(await js(HEADS_JS), "fit");
    for (const z of ["btn-zoom-in", "btn-zoom-in", "btn-zoom-in", "btn-zoom-out", "btn-zoom-out", "btn-zoom-out", "btn-zoom-out", "btn-zoom-out"]) {
      await js(`document.getElementById(${JSON.stringify(z)}).click()`);
      await sleep(250);
      checkHeads(await js(HEADS_JS), z);
    }
    // Thicker when selected: still inside.
    await js(`document.querySelectorAll("#wire-layer .wire-group").forEach((g) => g.classList.add("selected"))`);
    checkHeads(await js(HEADS_JS), "selected");
    await shot("J-wires");
  });

  it("K1. search shows a picture small with its words, never a file name nobody chose", async () => {
    await openApp("faces", 1280, 800);
    const rowsFor = async (q: string) => {
      await js(`(() => { document.getElementById("btn-search").click(); const i = document.querySelector(".palette-input"); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event("input")); })()`);
      await until(`document.querySelectorAll(".palette-row").length > 0`, `results for ${q}`);
      await sleep(400);
      const rows = await js<Array<{ text: string; pic: boolean; mark: string }>>(`[...document.querySelectorAll(".palette-row")].map((r) => { const i = r.querySelector("img"); return { text: r.textContent, pic: Boolean(i && i.complete && i.naturalWidth > 0), mark: r.querySelector(".tk-face-m")?.textContent ?? "" }; })`);
      await shot(`K-search-${q}`);
      await js(`document.querySelector("dialog.palette").close()`);
      await sleep(300);
      return rows;
    };
    const beach = await rowsFor("beach");
    assert.deepEqual(beach.map((r) => [r.text, r.pic]), [["Beach day", true]], "a picture small, with its words");
    const pic = await rowsFor("image");
    assert.ok(pic.length >= 1, "the picture Tink is found");
    for (const r of pic) assert.doesNotMatch(r.text, /\.png|image/i, `no file name nobody chose (${r.text})`);
    assert.ok(pic.some((r) => r.text === "Picture" && r.pic), `a picture with no words of its own reads Picture (${JSON.stringify(pic)})`);
    const bird = await rowsFor("birds");
    assert.deepEqual(bird.map((r) => [r.text.replace(r.mark, ""), r.mark]), [["Morning birds", "♪"]], "a sound has its own small face");
  });

  it("K2. a file the Tink names that never arrived: a calm state; Add it again for the owner, a quiet face for a visitor", async () => {
    await openApp("faces", 1280, 800);
    await until(`document.querySelectorAll(".fw-gone").length === 2`, "two files that did not arrive");
    const said = await js<string[]>(`[...document.querySelectorAll(".fw-gone")].map((g) => g.closest(".field-card").dataset.cardId + ": " + g.textContent)`);
    assert.deepEqual(said.sort(), ["k-gone: This picture didn't arrive.Add it again", "k-sound: This sound didn't arrive.Add it again"]);
    assert.equal(await js(`document.querySelectorAll('[data-card-id="k-gone"] img').length`), 0, "no broken picture");
    await fit();
    await shot("K-gone-owner");
    // A visitor: the shared view.
    await send("Page.navigate", { url: `${ORIGIN}/frame/faces` });
    const inView = (x: string) => `(() => { const document = window.frames[0]?.document; if (!document) return null; return ${x}; })()`;
    await until(inView(`document.querySelectorAll(".field-card").length === ${faces.length} && document.querySelectorAll(".fw-gone").length === 2`), "the shared view");
    assert.equal(await js(inView(`[...document.querySelectorAll(".fw-gone")].map((g) => g.textContent).join("")`)), "", "a quiet empty face, no words, no button");
    assert.equal(await js(inView(`document.querySelectorAll('[data-card-id="k-gone"] img').length`)), 0, "no broken picture for a visitor either");
  });

  it("E2. after a resize and a new text size, the words still fit; nothing moved", async () => {
    await openApp("words", 1280, 800);
    const at = await js<string>(`[...document.querySelectorAll(".field-card")].map((c) => c.style.left + c.style.top).join()`);
    await send("Emulation.setDeviceMetricsOverride", { width: 700, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(600);
    await fit();
    checkWords(await js<Words>(WORDS_JS), "700x900");
    assert.equal(await js<string>(`[...document.querySelectorAll(".field-card")].map((c) => c.style.left + c.style.top).join()`), at, "no Tink moved");
  });
});
